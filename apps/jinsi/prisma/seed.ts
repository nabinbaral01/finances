/**
 * Demo data: one office, a user per role, 15 items and one full cycle for each kind.
 * Refuses to run on a database that already has an office.
 */
import bcrypt from "bcryptjs";
import type { DocType, ItemType, Role } from "@prisma/client";
import { db } from "../src/lib/db";
import { createFy, assignUnits } from "../src/lib/services/admin";
import { runAction, saveDocument } from "../src/lib/services/documents";
import { dateOf, fyStartYearOf, isoOf, todayIso } from "../src/lib/dates";

const PASSWORD = process.env.SEED_PASSWORD ?? "Jinsi@12345";

async function main() {
  if (await db.office.count()) throw new Error("Database already has data; the demo seed was not applied.");
  const today = todayIso();
  const office = await db.office.create({ data: {
    name: "नमुना नगरपालिका, नगर कार्यपालिकाको कार्यालय", level: "LOCAL", ministry: "सङ्घीय मामिला तथा सामान्य प्रशासन मन्त्रालय", code: "८०१२३४५६७", address: "नमुनानगर-१", pan: "३००००००००", phone: "०१-५५५५५५५" } });
  const fy = await createFy(db, office.id, fyStartYearOf(today));
  // Spread the demo over the days that have already passed in this fiscal year.
  const passed = Math.max(0, Math.round((+dateOf(today) - +fy.startDate) / 86400000));
  const day = (n: number) => isoOf(new Date(+fy.startDate + Math.min(n, passed) * 86400000));

  const hash = await bcrypt.hash(PASSWORD, 10);
  const people: [Role, string, string, string, string][] = [
    ["ADMIN", "admin", "सुरेश अधिकारी", "सूचना प्रविधि अधिकृत", "प्रशासन शाखा"], ["STOREKEEPER", "store", "गीता थापा", "स्टोरकिपर", "जिन्सी शाखा"],
    ["REQUESTER", "staff", "रमेश श्रेष्ठ", "सहायक", "योजना शाखा"], ["RECOMMENDER", "recommend", "सविता गुरुङ", "शाखा अधिकृत", "प्रशासन शाखा"],
    ["APPROVER", "approve", "हरि प्रसाद शर्मा", "प्रमुख प्रशासकीय अधिकृत", ""], ["FINANCE", "finance", "कमला पौडेल", "लेखा अधिकृत", "आर्थिक प्रशासन शाखा"], ["AUDITOR", "audit", "दिपक कार्की", "लेखापरीक्षक", ""],
  ];
  const u = {} as Record<Role, { id: string; role: Role; officeId: string; name: string }>;
  for (const [role, mail, name, post, department] of people) {
    const x = await db.user.create({ data: { officeId: office.id, role, name, email: `${mail}@jinsi.local`, passwordHash: hash, post, department } });
    u[role] = { id: x.id, role, officeId: office.id, name };
  }
  const C: ItemType = "CONSUMABLE", N: ItemType = "NON_CONSUMABLE";
  const items: [string, string, ItemType, string, string, string, string?][] = [
    ["ख-१०१", "फोटोकपी कागज A4", C, "रिम", "८० GSM", "मसलन्द", "20"], ["ख-१०२", "डटपेन (नीलो)", C, "थान", "०.७ मि.मि.", "मसलन्द", "50"], ["ख-१०३", "फाइल कभर", C, "थान", "कार्डबोर्ड", "मसलन्द", "30"],
    ["ख-१०४", "प्रिन्टर टोनर", C, "थान", "१२A", "मसलन्द", "3"], ["ख-१०५", "स्टेपलर पिन", C, "बट्टा", "२४/६", "मसलन्द"], ["ख-२०१", "पेट्रोल", C, "लिटर", "", "इन्धन"], ["ख-२०२", "डिजेल", C, "लिटर", "", "इन्धन"],
    ["ख-३०१", "फिनेल", C, "लिटर", "", "सरसफाइ", "5"], ["ख-३०२", "कुचो", C, "थान", "", "सरसफाइ"],
    ["स-१०१", "कार्यालय कुर्सी", N, "थान", "घुम्ने, हाते", "फर्निचर"], ["स-१०२", "कार्यालय टेबुल", N, "थान", "४×२.५ फिट", "फर्निचर"], ["स-१०३", "दराज", N, "थान", "स्टिल", "फर्निचर"],
    ["स-२०१", "ल्यापटप", N, "थान", "i5, 16GB, 512GB SSD", "कम्प्युटर"], ["स-२०२", "लेजर प्रिन्टर", N, "थान", "A4, नेटवर्क", "कम्प्युटर"], ["स-३०१", "मोटरसाइकल", N, "थान", "१५० सी.सी.", "सवारी साधन"],
  ];
  const id: Record<string, string> = {};
  for (const [code, name, type, unit, spec, category, reorderLevel] of items)
    id[code] = (await db.item.create({ data: { officeId: office.id, code, name, type, unit, spec: spec || null, category, reorderLevel } })).id;

  async function doc(type: DocType, t: ItemType, input: any, decision?: "BUY" | "IN_STOCK") {
    const by = type === "REQUISITION" ? u.REQUESTER : u.STOREKEEPER;
    const d = await saveDocument(by, type, t, null, input);
    if (decision) await runAction(u.STOREKEEPER, type, d, "store", { decision });
    await runAction(u.RECOMMENDER, type, d, "recommend");
    if (type === "PURCHASE_ORDER") await runAction(u.FINANCE, type, d, "finance");
    await runAction(u.APPROVER, type, d, "approve");
    return d;
  }
  const L = (code: string, qty: number, rate?: number, more: object = {}) => ({ itemId: id[code], spec: items.find((i) => i[0] === code)?.[4] || null, qty, ...(rate == null ? {} : { rate }), ...more });
  const budget = { budgetSubhead: "८०१०१००११०१", expenseHead: "२२३११", activityNo: "११.३.१०.१" };
  const supplier = { supplierName: "हिमाल स्टेसनर्स एण्ड सप्लायर्स", supplierAddress: "नमुनानगर-३", supplierPan: "६०१२३४५६७", supplierPhone: "९८४१००००००" };

  // खर्च हुने: opening balance, then माग → खरिद आदेश → दाखिला → निकासा → भुक्तानी सिफारिस
  await doc("RECEIPT", C, { date: day(0), receivedDate: day(0), source: "OPENING", lines: [L("ख-१०१", 10, 450), L("ख-१०२", 40, 12), L("ख-३०१", 4, 180)] });
  const m1 = await doc("REQUISITION", C, { date: day(5), department: "योजना शाखा", purpose: "दैनिक कार्यालय प्रयोजन", lines: [L("ख-१०१", 15), L("ख-१०२", 25), L("ख-१०४", 2)] }, "BUY");
  const po1 = await doc("PURCHASE_ORDER", C, { date: day(8), ...supplier, ...budget, requisitionId: m1, decisionNo: "१२", decisionDate: day(7), deliveryDate: day(18), vatApplicable: true,
    lines: [L("ख-१०१", 50, 480), L("ख-१०२", 100, 13), L("ख-१०४", 5, 3200)] });
  const r1 = await doc("RECEIPT", C, { date: day(14), receivedDate: day(13), source: "PURCHASE", purchaseOrderId: po1, supplierName: supplier.supplierName, billNo: "५६७", billDate: day(13), vatApplicable: true, otherCost: 500,
    lines: [L("ख-१०१", 50, 480), L("ख-१०२", 100, 13), L("ख-१०४", 5, 3200)] });
  await doc("ISSUE", C, { date: day(16), requisitionId: m1, receiverName: "रमेश श्रेष्ठ", department: "योजना शाखा", lines: [L("ख-१०१", 15), L("ख-१०२", 25), L("ख-१०४", 2)] });
  await doc("PAYMENT", C, { date: day(18), receiptId: r1, department: "जिन्सी शाखा", ...budget, componentNo: "१", lines: [{ description: "मसलन्द सामान खरिद", documents: "बिल नं. ५६७, दाखिला प्रतिवेदन, खरिद आदेश", amount: "47169", decisionMaker: "हरि प्रसाद शर्मा", decisionDate: day(7) }] });

  // खप्ने: the same cycle, ending with custody
  const m2 = await doc("REQUISITION", N, { date: day(20), department: "योजना शाखा", purpose: "नयाँ कर्मचारीका लागि", lines: [L("स-२०१", 2), L("स-१०१", 4)] }, "BUY");
  const po2 = await doc("PURCHASE_ORDER", N, { date: day(24), ...supplier, supplierName: "एभरेस्ट ट्रेड कन्सर्न", supplierPan: "६०९८७६५४३", ...budget, expenseHead: "३११२२", requisitionId: m2, decisionNo: "१८", decisionDate: day(23), deliveryDate: day(40), vatApplicable: true,
    lines: [L("स-२०१", 2, 85000, { model: "Latitude 5440" }), L("स-१०१", 4, 7500, { model: "EC-21" })] });
  await doc("RECEIPT", N, { date: day(35), receivedDate: day(33), source: "PURCHASE", purchaseOrderId: po2, supplierName: "एभरेस्ट ट्रेड कन्सर्न", billNo: "१०२", billDate: day(33), vatApplicable: true, otherCost: 1000,
    lines: [L("स-२०१", 2, 85000, { model: "Latitude 5440", manufacturer: "Dell, चीन", lifeYears: 5 }), L("स-१०१", 4, 7500, { model: "EC-21", manufacturer: "नेपाल", lifeYears: 10 })] });
  const unit = await db.assetUnit.findFirstOrThrow({ where: { officeId: office.id, itemId: id["स-२०१"] }, orderBy: { idNo: "asc" } });
  await assignUnits(u.STOREKEEPER, [unit.id], { holder: "रमेश श्रेष्ठ", department: "योजना शाखा", location: "कोठा नं. २०४", condition: "WORKING", date: day(36), remarks: null, requisitionId: m2 });

  // One document left waiting, so the approval buttons have something to act on.
  await saveDocument(u.REQUESTER, "REQUISITION", C, null, { date: day(40), department: "योजना शाखा", purpose: "बैठक सामग्री", lines: [L("ख-१०३", 10), L("ख-१०१", 5)] });
  console.log(`Seeded. Sign in as store@jinsi.local (or admin, staff, recommend, finance, approve, audit) / ${PASSWORD}`);
}
main().catch((e) => { console.error(e.message ?? e); process.exitCode = 1; }).finally(() => db.$disconnect());
