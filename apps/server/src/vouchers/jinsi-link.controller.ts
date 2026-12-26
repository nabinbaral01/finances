import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { adToBs, isValidPan, todayBs } from '@pa/core';
import { Actor, CurrentActor, Roles } from '../common/actor';
import { parse } from '../common/zod';
import { Conflict, NotFound } from '../common/errors';
import { PrismaService } from '../prisma.service';
import { AuditService } from '../audit/audit.service';
import { VouchersService } from './vouchers.service';
import { notifyJinsi } from '../notifications/notifications.controller';

/**
 * जिन्सी खाता ↔ लेखा. Jinsi Khata (apps/jinsi) does the माग, खरिद आदेश, दाखिला, stock and भुक्तानी सिफारिस.
 * When an order is approved there it holds budget (BudgetReservation); an approved भुक्तानी सिफारिस arrives
 * here as a PaymentRequest. It moves no money: the accountant checks it and makes the payment voucher, which
 * is posted like any other (books, budget, bank). Only then does the bank go down.
 */
@Controller()
export class JinsiLinkController {
  constructor(private readonly prisma: PrismaService, private readonly vouchers: VouchersService, private readonly audit: AuditService) {}

  /** भुक्तानी सिफारिस from Jinsi, newest first, with the voucher made from each (if any). */
  @Get('payment-requests')
  async requests(@CurrentActor() a: Actor) {
    const reqs = await this.prisma.paymentRequest.findMany({ where: { orgId: a.orgId }, orderBy: [{ createdAt: 'desc' }], take: 500 });
    const ids = reqs.map((r) => r.id);
    const [vouchers, funds, accounts] = await Promise.all([
      this.prisma.voucher.findMany({ where: { paymentRequestId: { in: ids }, status: { not: 'CANCELLED' } }, select: { id: true, paymentRequestId: true, status: true, number: true } }),
      this.prisma.fund.findMany({ where: { orgId: a.orgId } }),
      this.prisma.ledgerAccount.findMany({ where: { id: { in: reqs.map((r) => r.accountId ?? '') } }, select: { id: true, code: true, activityNo: true, nameNe: true, nameEn: true } }),
    ]);
    const fund = new Map(funds.map((f) => [f.id, f])), acc = new Map(accounts.map((x) => [x.id, x]));
    return reqs.map((r) => {
      const v = vouchers.find((x) => x.paymentRequestId === r.id) ?? null;
      const state = r.status === 'WITHDRAWN' ? 'WITHDRAWN' : !v ? 'PENDING' : v.status === 'APPROVED' ? 'PAID' : 'IN_PROGRESS';
      const f = fund.get(r.fundId);
      return { ...r, state, voucher: v, fund: f ? { id: f.id, source: f.source, nature: f.nature, nameNe: f.nameNe, nameEn: f.nameEn } : null, account: r.accountId ? acc.get(r.accountId) ?? null : null };
    });
  }

  /**
   * Makes the payment voucher (a draft, for the accountant to check and finalise) from a भुक्तानी सिफारिस:
   * expense head, payee (found by PAN or name, or added), bill and amount are filled in from Jinsi.
   */
  @Roles('SUPER_ADMIN', 'ACCOUNTANT')
  @Post('payment-requests/:id/voucher')
  async makeVoucher(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string) {
    const r = await this.prisma.paymentRequest.findFirst({ where: { id, orgId: a.orgId } });
    if (!r) throw NotFound();
    if (r.status !== 'PENDING') throw Conflict('PAYMENT_REQUEST_WITHDRAWN');
    if (!r.accountId) throw Conflict('PAYMENT_REQUEST_NO_HEAD', { code: `${r.expenseCode}${r.activityNo ? ` / ${r.activityNo}` : ''}` });

    const pan = isValidPan(r.vendorPan) ? r.vendorPan : '';
    const payee = await this.prisma.$transaction(async (tx) => {
      const found =
        (pan && (await tx.payee.findFirst({ where: { orgId: a.orgId, pan, active: true } }))) ||
        (await tx.payee.findFirst({ where: { orgId: a.orgId, active: true, name: { equals: r.vendorName.trim(), mode: 'insensitive' } } }));
      if (found) return found;
      const p = await tx.payee.create({ data: { orgId: a.orgId, name: r.vendorName.trim(), pan, vatRegistered: !!pan && r.vatIncluded, payeeType: 'FIRM' } });
      await this.audit.record(tx, a, 'CREATE', 'Payee', p.id, undefined, { ...p, from: `जिन्सी भुक्तानी सिफारिस नं. ${r.sourceNo}` });
      return p;
    });
    const rules = await this.prisma.taxRule.findMany({ where: { orgId: a.orgId, active: true }, select: { code: true } });
    const has = (c?: string | null) => !!c && rules.some((x) => x.code === c);
    const taxCode = [payee.defaultTaxCode, payee.vatRegistered ? 'VAT_SUPPLIER' : 'NON_VAT_FIRM'].find(has) ?? rules[0]?.code ?? 'VAT_SUPPLIER';
    // Dated today when today is in an open fiscal year, else on the सिफारिस date; the accountant can change it in the draft.
    const today = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00Z`);
    const open = await this.prisma.fiscalYear.findFirst({ where: { orgId: a.orgId, closed: false, startAd: { lte: today }, endAd: { gte: today } } });
    const v = await this.vouchers.create(
      a,
      r.fundId,
      {
        type: 'NORMAL',
        dateBs: open ? todayBs() : adToBs(r.dateAd.toISOString().slice(0, 10)),
        mode: 'PAYMENT',
        narration: `${r.description || 'जिन्सी सामान खरिद'} भुक्तानी (जिन्सी भुक्तानी सिफारिस नं. ${r.sourceNo}${r.orderNo ? `, खरिद आदेश नं. ${r.orderNo}` : ''})`,
        payment: {
          activityNo: r.activityNo,
          expenseAccountId: r.accountId,
          paymentMethod: payee.accountNo ? 'EFT' : 'CHEQUE', // EFT needs the payee's bank account
          payees: [{ payeeId: payee.id, billNo: r.billNo || undefined, gross: r.amount, vatIncluded: r.vatIncluded && payee.vatRegistered, contingency: false, noTax: false, taxCode }],
        },
      } as Parameters<VouchersService['create']>[2],
      { paymentRequestId: r.id },
    );
    await notifyJinsi(this.prisma, a.orgId, 'PR_VOUCHER_MADE', r.sourceId, { no: r.sourceNo, order: r.orderNo, vendor: r.vendorName, amount: r.amount.toString() });
    const fund = await this.prisma.fund.findUniqueOrThrow({ where: { id: r.fundId } });
    return { id: v.id, fund: { source: fund.source, nature: fund.nature } };
  }

  /**
   * Deletes भुक्तानी सिफारिस that no voucher was made from (withdrawn by Jinsi, or not to be paid), with a reason.
   * One that has a voucher (not cancelled) stays: the voucher must be cancelled or deleted first. Jinsi is not
   * changed; its page then shows no payment status for the सिफारिस. Each one goes whole into the audit log.
   */
  @Roles('SUPER_ADMIN')
  @Post('payment-requests/delete')
  async remove(@CurrentActor() a: Actor, @Body() body: unknown) {
    const { ids, reason } = parse(z.object({ ids: z.array(z.string().uuid()).min(1).max(500), reason: z.string().trim().min(5).max(500) }), body);
    return this.prisma.$transaction(async (tx) => {
      const reqs = await tx.paymentRequest.findMany({ where: { id: { in: ids }, orgId: a.orgId } });
      if (reqs.length !== new Set(ids).size) throw NotFound();
      const linked = await tx.voucher.findMany({ where: { paymentRequestId: { in: ids }, status: { not: 'CANCELLED' } }, select: { paymentRequestId: true } });
      if (linked.length) {
        const nos = reqs.filter((r) => linked.some((v) => v.paymentRequestId === r.id)).map((r) => r.sourceNo).sort((x, y) => x - y);
        throw Conflict('PAYMENT_REQUEST_DELETE_HAS_VOUCHER', { nos: nos.join(', ') });
      }
      const { count } = await tx.paymentRequest.deleteMany({ where: { id: { in: ids }, orgId: a.orgId } });
      for (const r of reqs) {
        await this.audit.record(tx, a, 'DELETE', 'PaymentRequest', r.id, r, { reason });
        await notifyJinsi(tx, a.orgId, 'PR_DELETED', r.sourceId, { no: r.sourceNo, order: r.orderNo, vendor: r.vendorName, amount: r.amount.toString(), reason });
      }
      return { count };
    });
  }

  /** बजेट स्वीकृत / रोक्का / खर्च / बाँकी per fund and head ("BudgetStatus" view), plus every रोक्का of the year. */
  @Get('budget-status')
  async status(@CurrentActor() a: Actor, @Query() q: unknown) {
    const { fy } = parse(z.object({ fy: z.string().uuid() }), q);
    if (!(await this.prisma.fiscalYear.findFirst({ where: { id: fy, orgId: a.orgId } }))) throw NotFound();
    const rows = await this.prisma.$queryRaw<{ fundId: string; accountId: string; approved: bigint; reserved: bigint; spent: bigint; available: bigint }[]>`
      SELECT "fundId", "accountId", "approved", "reserved", "spent", "available" FROM "BudgetStatus" WHERE "fiscalYearId" = ${fy}`;
    const reservations = await this.prisma.$queryRaw<{ id: string; fundId: string; accountId: string; amount: bigint; used: bigint; status: string; sourceNo: number; description: string; createdBy: string; createdAt: Date; releasedAt: Date | null; releasedBy: string | null; releaseReason: string | null }[]>`
      SELECT r.*, COALESCE((SELECT SUM(CASE WHEN l.side = 'DR' THEN l.amount ELSE -l.amount END)
        FROM "PaymentRequest" q JOIN "Voucher" v ON v."paymentRequestId" = q.id AND v.status = 'APPROVED'
        JOIN "VoucherLine" l ON l."voucherId" = v.id AND l."accountId" = r."accountId" WHERE q."reservationId" = r.id), 0)::bigint AS used
      FROM "BudgetReservation" r WHERE r."orgId" = ${a.orgId} AND r."fiscalYearId" = ${fy} ORDER BY r."createdAt" DESC`;
    const accounts = await this.prisma.ledgerAccount.findMany({
      where: { id: { in: [...new Set([...rows, ...reservations].map((r) => r.accountId))] } },
      select: { id: true, code: true, activityNo: true, nameNe: true, nameEn: true, sortOrder: true },
    });
    const held = (r: (typeof reservations)[number]) => (r.status === 'OPEN' && BigInt(r.amount) > BigInt(r.used) ? BigInt(r.amount) - BigInt(r.used) : 0n);
    return {
      heads: rows.map((r) => ({ ...r, account: accounts.find((x) => x.id === r.accountId) ?? null })),
      reservations: reservations.map((r) => ({ ...r, held: held(r), account: accounts.find((x) => x.id === r.accountId) ?? null })),
    };
  }

  /** Frees what is left of a रोक्का (e.g. the order will not be paid in full). The Jinsi order itself is not changed. */
  @Roles('SUPER_ADMIN')
  @Post('budget-reservations/:id/release')
  async release(@CurrentActor() a: Actor, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const { reason } = parse(z.object({ reason: z.string().trim().min(5).max(500) }), body);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'approve:' + a.orgId}))`;
      const before = await tx.budgetReservation.findFirst({ where: { id, orgId: a.orgId } });
      if (!before) throw NotFound();
      if (before.status !== 'OPEN') throw Conflict('RESERVATION_NOT_OPEN');
      const after = await tx.budgetReservation.update({ where: { id }, data: { status: 'RELEASED', releasedAt: new Date(), releasedBy: a.fullName || a.username, releaseReason: reason } });
      await this.audit.record(tx, a, 'RELEASE', 'BudgetReservation', id, before, after);
      await notifyJinsi(tx, a.orgId, 'PO_HOLD_RELEASED', before.sourceId, { no: before.sourceNo, amount: before.amount.toString(), reason });
      return after;
    });
  }
}
