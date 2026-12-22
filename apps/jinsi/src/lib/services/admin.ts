/** Year-end close, office policy, asset custody and physical verification. */
import type { AssetCondition, ItemType } from "@prisma/client";
import { officeTx, type Tx } from "../db";
import { AppError } from "../errors";
import { dateOf, fyLabel, fyRange, isoOf, todayIso } from "../dates";
import { unitsOf, type Unit } from "../units";
import { toDev } from "../format";
import { D } from "../ledger/math";
import { DOCS } from "../docs/config";
import { audit, openFyFor, table, type Actor } from "./documents";
import { revalueLots } from "./posting";

const must = (c: unknown, m: string) => { if (!c) throw new AppError(m); };
const onlyAdmin = (u: Actor) => must(u.role === "ADMIN", "यो काम एडमिनले मात्र गर्न सक्छ।");

export async function createFy(tx: Tx, officeId: string, startYear: number) {
  const r = fyRange(startYear);
  return tx.fiscalYear.create({ data: { officeId, startYear, startDate: dateOf(r.start), endDate: dateOf(r.end) } });
}

export async function pendingInFy(tx: Tx, fyId: string) {
  const out: { title: string; no: number; type: string }[] = [];
  for (const cfg of Object.values(DOCS))
    for (const d of await table(tx, cfg.type).findMany({ where: { fyId, status: { in: ["DRAFT", "RECOMMENDED"] } }, select: { no: true } }))
      out.push({ title: cfg.title, no: d.no, type: cfg.type });
  return out;
}

/** Lock the open year and carry every closing balance into the next year's first row. */
export async function closeFiscalYear(user: Actor, today = todayIso()) {
  onlyAdmin(user);
  return officeTx(user.officeId, async (tx) => {
    const fy = await tx.fiscalYear.findFirst({ where: { officeId: user.officeId, status: "OPEN" } });
    if (!fy) throw new AppError("कुनै आर्थिक वर्ष खुला छैन।");
    must(today > isoOf(fy.endDate), `आर्थिक वर्ष ${toDev(fyLabel(fy.startYear))} असार मसान्तपछि मात्र बन्द गर्न मिल्छ।`);
    const pending = await pendingInFy(tx, fy.id);
    must(!pending.length, `${toDev(pending.length)} वटा कागजात टुङ्गो लागेका छैनन् (जस्तै ${pending[0]?.title} नं. ${toDev(pending[0]?.no ?? "")})। पहिले स्वीकृत वा रद्द गर्नुहोस्।`);

    await tx.fiscalYear.update({ where: { id: fy.id }, data: { status: "CLOSED", closedAt: new Date() } });
    const next = await createFy(tx, user.officeId, fy.startYear + 1);
    let carried = 0;
    for (const it of await tx.item.findMany({ where: { officeId: user.officeId }, orderBy: { code: "asc" } })) {
      const last = await tx.ledgerEntry.findFirst({ where: { itemId: it.id, fyId: fy.id }, orderBy: [{ date: "desc" }, { seq: "desc" }] });
      if (!last || D(last.balanceQty).isZero()) continue;
      const b = { qty: last.balanceQty, rate: last.balanceRate, amount: last.balanceAmount };
      await tx.ledgerEntry.create({ data: {
        officeId: user.officeId, fyId: next.id, itemId: it.id, date: next.startDate, source: "OPENING", isOpening: true, spec: it.spec,
        inQty: b.qty, inRate: b.rate, inAmount: b.amount, balanceQty: b.qty, balanceRate: b.rate, balanceAmount: b.amount,
        remarks: `आ.व. ${fyLabel(fy.startYear)} बाट सारिएको`,
      } });
      carried++;
    }
    await audit(tx, user, "YEAR_CLOSE", "FISCAL_YEAR", fy.id, fyLabel(fy.startYear), { status: "OPEN" }, { status: "CLOSED", next: fyLabel(next.startYear), itemsCarried: carried });
    return { closed: fy.startYear, next: next.startYear, carried };
  });
}

export async function updateOffice(user: Actor, data: any) {
  onlyAdmin(user);
  return officeTx(user.officeId, async (tx) => {
    const old = await tx.office.findUniqueOrThrow({ where: { id: user.officeId } });
    if (data.issueMethod && data.issueMethod !== old.issueMethod) {
      const fy = await tx.fiscalYear.findFirst({ where: { officeId: user.officeId, status: "OPEN" } });
      const used = await tx.ledgerEntry.count({ where: { fyId: fy?.id, item: { type: "CONSUMABLE" }, source: { not: "OPENING" } } });
      must(!used, "यो आर्थिक वर्षमा कारोबार भइसकेकाले निकासा दरको विधि बदल्न मिल्दैन। अर्को आर्थिक वर्षको सुरुमा बदल्नुहोस्।");
      if (fy) await revalueLots(tx, user.officeId, fy.id);
    }
    const next = await tx.office.update({ where: { id: old.id }, data });
    const hide = (o: typeof old) => ({ ...o, logo: o.logo ? "(छवि)" : null });
    await audit(tx, user, "UPDATE", "OFFICE", old.id, null, hide(old), hide(next));
  });
}

/** The office's list of units for the item form. Items keep their own unit text, so a removal never touches them. */
export async function changeUnits(user: Actor, change: (units: Unit[]) => Unit[]) {
  must(user.role === "ADMIN" || user.role === "STOREKEEPER", "तपाईंलाई एकाइको सूची बदल्ने अधिकार छैन।");
  return officeTx(user.officeId, async (tx) => {
    const old = unitsOf(await tx.office.findUniqueOrThrow({ where: { id: user.officeId } })), next = change(old);
    await tx.office.update({ where: { id: user.officeId }, data: { unitNames: next } });
    const names = (a: Unit[], b: Unit[]) => a.filter(([x]) => !b.some(([y]) => y === x)).map(([x]) => x).join(", ");
    await audit(tx, user, "UPDATE", "OFFICE", user.officeId, null, { unit: names(old, next) }, { unit: names(next, old) });
  });
}

export type Custody = { holder: string | null; department: string | null; location: string | null; condition: AssetCondition; date: string; remarks: string | null; requisitionId?: string | null };
/** जिम्मा दिने / फिर्ता लिने. Ownership does not change, so nothing posts to the ledger. */
export async function assignUnits(user: Actor, unitIds: string[], c: Custody) {
  must(user.role === "STOREKEEPER" || user.role === "ADMIN", "स्टोरकिपर वा एडमिनले मात्र जिम्मा परिवर्तन गर्न सक्छ।");
  must(unitIds.length, "कम्तीमा एउटा सम्पत्ति छान्नुहोस्।");
  must(/^\d{4}-\d{2}-\d{2}$/.test(c.date), "मिति भर्नुहोस्।");
  return officeTx(user.officeId, async (tx) => {
    const { date, remarks, requisitionId, ...state } = c;
    await openFyFor(tx, user.officeId, dateOf(date));
    const units = await tx.assetUnit.findMany({ where: { id: { in: unitIds }, officeId: user.officeId } });
    must(units.length === new Set(unitIds).size && units.every((u) => u.status === "ACTIVE"), "छानिएको सम्पत्ति कार्यालयको मौज्दातमा छैन।");
    must(units.every((u) => isoOf(u.postedDate) <= date), "जिम्मा दिने मिति दाखिला मितिभन्दा अघिको हुन सक्दैन।");
    if (requisitionId) {
      must(state.holder, "जिम्मा लिने कर्मचारीको नाम भर्नुहोस्।");
      const r = await tx.requisition.findFirst({ where: { id: requisitionId, officeId: user.officeId, status: "APPROVED", itemType: "NON_CONSUMABLE" }, include: { lines: true, assignments: { include: { assetUnit: true } } } });
      if (!r) throw new AppError("माग फाराम स्वीकृत अवस्थामा छैन।");
      for (const itemId of new Set(units.map((u) => u.itemId))) {
        const asked = r.lines.filter((l) => l.itemId === itemId).reduce((a, l) => a + Number(l.qty), 0);
        const given = r.assignments.filter((a) => a.assetUnit.itemId === itemId).length + units.filter((u) => u.itemId === itemId).length;
        must(given <= asked, `माग गरिएको परिमाण (${toDev(asked)}) भन्दा बढी सामान जिम्मा दिन मिल्दैन।`);
      }
      must(units.every((u) => !u.holder), "छानिएको सम्पत्ति अर्को कर्मचारीको जिम्मामा छ। पहिले फिर्ता लिनुहोस्।");
    }
    for (const u of units) {
      await tx.assetUnit.update({ where: { id: u.id }, data: state });
      await tx.assetAssignment.create({ data: { assetUnitId: u.id, requisitionId, date: dateOf(date), remarks, userId: user.id, ...state } });
      const { holder, department, location, condition } = u;
      await audit(tx, user, "CUSTODY", "ASSET_UNIT", u.id, u.idNo, { holder, department, location, condition }, { ...state, date });
    }
  });
}

/** Snapshot today's ledger quantities so they can be compared with a physical count. */
export async function startInspection(user: Actor, itemType: ItemType, date: string) {
  must(user.role === "STOREKEEPER" || user.role === "ADMIN", "तपाईंलाई निरीक्षण सुरु गर्ने अधिकार छैन।");
  return officeTx(user.officeId, async (tx) => {
    const fy = await openFyFor(tx, user.officeId, dateOf(date));
    const at = dateOf(date);
    const lines: any[] = [];
    if (itemType === "CONSUMABLE") {
      for (const it of await tx.item.findMany({ where: { officeId: user.officeId, type: itemType }, orderBy: { code: "asc" } })) {
        const last = await tx.ledgerEntry.findFirst({ where: { itemId: it.id, fyId: fy.id, date: { lte: at } }, orderBy: [{ date: "desc" }, { seq: "desc" }] });
        if (last) lines.push({ itemId: it.id, ledgerQty: last.balanceQty, ledgerAmount: last.balanceAmount });
      }
    } else {
      const units = await tx.assetUnit.findMany({ where: { officeId: user.officeId, status: "ACTIVE", postedDate: { lte: at } }, orderBy: [{ item: { code: "asc" } }, { idNo: "asc" }] });
      for (const u of units) lines.push({ itemId: u.itemId, assetUnitId: u.id, ledgerQty: 1, ledgerAmount: u.cost, condition: u.condition });
    }
    must(lines.length, "निरीक्षण गर्न कुनै मौज्दात छैन।");
    const ins = await tx.inspection.create({ data: {
      officeId: user.officeId, fyId: fy.id, itemType, date: at, createdById: user.id,
      lines: { createMany: { data: lines.map((l, i) => ({ ...l, sn: i + 1 })) } },
    } });
    await audit(tx, user, "CREATE", "INSPECTION", ins.id, null, undefined, { itemType, date, lines: lines.length });
    return ins.id;
  });
}

export async function saveInspection(user: Actor, id: string, rows: { id: string; countedQty: string | null; condition: AssetCondition | null; remarks: string | null }[], finalize: boolean) {
  must(user.role === "STOREKEEPER" || user.role === "ADMIN", "तपाईंलाई निरीक्षण भर्ने अधिकार छैन।");
  return officeTx(user.officeId, async (tx) => {
    const ins = await tx.inspection.findFirst({ where: { id, officeId: user.officeId }, include: { lines: true } });
    if (!ins) throw new AppError("निरीक्षण भेटिएन।");
    must(!ins.finalizedAt, "यो निरीक्षण अन्तिम भइसकेको छ।");
    const known = new Set(ins.lines.map((l) => l.id));
    for (const r of rows) {
      must(known.has(r.id), "निरीक्षणको पङ्क्ति मिलेन।");
      must(!r.countedQty || /^\d{1,11}(\.\d{1,3})?$/.test(r.countedQty), "भौतिक परिमाण मिलेन।");
      await tx.inspectionLine.update({ where: { id: r.id }, data: { countedQty: r.countedQty || null, condition: r.condition, remarks: r.remarks?.slice(0, 500) || null } });
    }
    if (finalize) {
      must(!(await tx.inspectionLine.count({ where: { inspectionId: id, countedQty: null } })), "सबै सामानको भौतिक परिमाण भरेपछि मात्र अन्तिम गर्न मिल्छ।");
      await tx.inspection.update({ where: { id }, data: { finalizedAt: new Date() } });
    }
    await audit(tx, user, finalize ? "FINALIZE" : "UPDATE", "INSPECTION", id, null, undefined, { rows: rows.length });
  });
}
