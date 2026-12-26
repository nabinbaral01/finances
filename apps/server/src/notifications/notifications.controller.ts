import { Controller, Get, Post } from '@nestjs/common';
import { Actor, AllowAuditorWrite, CurrentActor } from '../common/actor';
import { PrismaService, type Tx } from '../prisma.service';

/**
 * Notices between Lekha and Jinsi Khata (one database, table "Notification"). Each side writes for the other:
 * Jinsi (apps/jinsi/src/lib/lekha.ts) when a भुक्तानी सिफारिस arrives or is withdrawn and when a खरिद आदेश holds
 * or frees budget; Lekha (here, notifyJinsi) when it makes, pays, cancels or deletes the voucher of a सिफारिस,
 * deletes a सिफारिस or frees a रोक्का. Each side shows its own in its top bar, in its own language.
 */
export type JinsiNoticeKind = 'PR_VOUCHER_MADE' | 'PR_PAID' | 'PR_VOUCHER_CANCELLED' | 'PR_VOUCHER_DELETED' | 'PR_DELETED' | 'PO_HOLD_RELEASED';

/** A notice for Jinsi Khata about one of its documents (refId: the भुक्तानी सिफारिस or खरिद आदेश id there). */
export async function notifyJinsi(tx: Tx, orgId: string, kind: JinsiNoticeKind, refId: string, data: Record<string, string | number | null>) {
  await tx.notification.create({ data: { orgId, audience: 'JINSI', kind, refId, data } });
}

/** Notices about the सिफारिस behind these vouchers (only vouchers made from one). */
export async function notifyJinsiForVouchers(tx: Tx, orgId: string, kind: JinsiNoticeKind, vouchers: { paymentRequestId: string | null; number?: number | null; totalAmount?: bigint }[], extra: Record<string, string> = {}) {
  const linked = vouchers.filter((v) => v.paymentRequestId);
  if (!linked.length) return;
  const reqs = await tx.paymentRequest.findMany({ where: { id: { in: linked.map((v) => v.paymentRequestId!) }, orgId } });
  for (const v of linked) {
    const r = reqs.find((x) => x.id === v.paymentRequestId);
    if (!r) continue;
    await notifyJinsi(tx, orgId, kind, r.sourceId, { no: r.sourceNo, order: r.orderNo, vendor: r.vendorName, voucherNo: v.number ?? null, amount: (v.totalAmount ?? r.amount).toString(), ...extra });
  }
}

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  /** The newest Lekha notices and how many came after this user last opened the list. */
  @Get()
  async list(@CurrentActor() a: Actor) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: a.userId }, select: { notifSeenAt: true } });
    const where = { orgId: a.orgId, audience: 'LEKHA' };
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, take: 30 }),
      this.prisma.notification.count({ where: { ...where, ...(user.notifSeenAt ? { createdAt: { gt: user.notifSeenAt } } : {}) } }),
    ]);
    return { unread, seenAt: user.notifSeenAt, items: items.map(({ id, kind, data, refId, createdAt }) => ({ id, kind, data, refId, createdAt })) };
  }

  /** Opening the list marks everything up to now as read (for this user only). Changes no books, so the auditor may too. */
  @AllowAuditorWrite()
  @Post('seen')
  async seen(@CurrentActor() a: Actor) {
    await this.prisma.user.update({ where: { id: a.userId }, data: { notifSeenAt: new Date() } });
    return { ok: true };
  }
}
