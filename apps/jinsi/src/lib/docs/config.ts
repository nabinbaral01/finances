/** One registry describes every form, so lists, entry screens and workflow share code. */
import type { DocType, ItemType, Role } from "@prisma/client";
import { L, lang, type Lang } from "../i18n";

export type Kind = "khapne" | "kharcha";
export const KIND_TYPE: Record<Kind, ItemType> = { khapne: "NON_CONSUMABLE", kharcha: "CONSUMABLE" };
export const kindOf = (t: ItemType): Kind => (t === "CONSUMABLE" ? "kharcha" : "khapne");
export const isKind = (k: string): k is Kind => k === "khapne" || k === "kharcha";

export type Field = {
  name: string; label: string;
  kind: "text" | "date" | "number" | "select" | "checkbox" | "supplier";
  options?: Record<string, string>; required?: boolean; hint?: string;
  showIf?: (doc: any) => boolean;
};
export type Col = {
  name: string; label: string;
  kind: "item" | "unit" | "text" | "number" | "select" | "date" | "computed" | "info";
  options?: Record<string, string>; only?: ItemType; width?: string; required?: boolean;
};
export type DocConfig = {
  type: DocType; slug: string; title: string;
  delegate: "requisition" | "purchaseOrder" | "receipt" | "issue" | "transfer" | "disposal" | "paymentRecommendation";
  creators: Role[]; fields: Field[]; cols: Col[]; only?: ItemType; party: (d: any) => string;
};

/** Labels are read when the registry is built, once per screen language (see DOCS below). */
function build(): Record<DocType, DocConfig> {
const item: Col = { name: "itemId", label: L.itemName, kind: "item", required: true, width: "16rem" };
const unit: Col = { name: "unit", label: L.unit, kind: "info", width: "5rem" };
const spec: Col = { name: "spec", label: L.spec, kind: "text", width: "11rem" };
const model: Col = { name: "model", label: L.model, kind: "text", width: "8rem" };
const qty: Col = { name: "qty", label: L.qty, kind: "number", required: true, width: "6rem" };
const stock: Col = { name: "stock", label: L.inStock, kind: "info", width: "6rem" };
const rate: Col = { name: "rate", label: L.rateExVat, kind: "number", required: true, width: "8rem" };
const amount: Col = { name: "amount", label: L.amount, kind: "computed", width: "8rem" };
const remarks: Col = { name: "remarks", label: L.remarks, kind: "text", width: "9rem" };
const date: Field = { name: "date", label: L.date, kind: "date", required: true };
const decision: Field[] = [
  { name: "decisionNo", label: L.decisionNo, kind: "text", required: true },
  { name: "decisionDate", label: L.decisionDate, kind: "date", required: true },
];
const budget: Field[] = [
  // कोष: one of the Lekha system's four funds; its options come from Lekha (doc-form.tsx).
  { name: "lekhaFundId", label: "कोष", kind: "select", required: true },
  { name: "budgetSubhead", label: L.budgetSubhead, kind: "text", required: true },
  { name: "expenseHead", label: L.expenseHead, kind: "text", required: true },
  { name: "activityNo", label: L.activityNo, kind: "text" },
];
const assetUnit: Col = { name: "assetUnitId", label: L.idNo, kind: "unit", only: "NON_CONSUMABLE", required: true, width: "20rem" };
const consumable = (c: Col): Col => ({ ...c, only: "CONSUMABLE" });

  return {
  REQUISITION: {
    type: "REQUISITION", slug: "maag", title: L.requisition, delegate: "requisition", creators: ["REQUESTER", "STOREKEEPER", "ADMIN"],
    fields: [date, { name: "department", label: L.department, kind: "text" }, { name: "purpose", label: L.purpose, kind: "text", required: true }],
    cols: [item, spec, unit, qty, remarks], party: (d) => d.preparedBy?.name ?? "",
  },
  PURCHASE_ORDER: {
    type: "PURCHASE_ORDER", slug: "kharid-adesh", title: L.purchaseOrder, delegate: "purchaseOrder", creators: ["STOREKEEPER", "ADMIN"],
    fields: [
      date, { name: "supplierName", label: L.supplier, kind: "supplier", required: true },
      { name: "supplierAddress", label: L.address, kind: "text" }, { name: "supplierPan", label: L.pan, kind: "text" },
      { name: "supplierPhone", label: L.phone, kind: "text" },
      { name: "decisionNo", label: L.purchaseDecisionNo, kind: "text" }, { name: "decisionDate", label: L.decisionDate, kind: "date" },
      ...budget, { name: "deliveryDate", label: L.deliveryDate, kind: "date" },
      { name: "vatApplicable", label: L.vatApplicable, kind: "checkbox" },
    ],
    cols: [item, spec, model, unit, qty, rate, amount, remarks], party: (d) => d.supplierName,
  },
  RECEIPT: {
    type: "RECEIPT", slug: "dakhila", title: L.receipt, delegate: "receipt", creators: ["STOREKEEPER", "ADMIN"],
    fields: [
      date, { name: "receivedDate", label: L.receivedDate, kind: "date", required: true },
      { name: "source", label: L.source, kind: "select", options: L.sources, required: true },
      { name: "supplierName", label: L.giver, kind: "supplier", showIf: (d) => d.source !== "OPENING" },
      { name: "billNo", label: L.billNo, kind: "text", showIf: (d) => d.source === "PURCHASE" },
      { name: "billDate", label: L.billDate, kind: "date", showIf: (d) => d.source === "PURCHASE" },
      { name: "otherCost", label: L.otherCost, kind: "number", hint: L.otherCostHint },
      { name: "vatApplicable", label: L.vatApplicable, kind: "checkbox", showIf: (d) => d.source === "PURCHASE" },
    ],
    cols: [
      item, spec, model,
      { name: "idNos", label: L.idNosInput, kind: "text", only: "NON_CONSUMABLE", width: "12rem" },
      { name: "manufacturer", label: L.manufacturer, kind: "text", only: "NON_CONSUMABLE", width: "9rem" },
      { name: "lifeYears", label: L.lifeYears, kind: "number", only: "NON_CONSUMABLE", width: "6rem" },
      unit, qty, rate, amount,
      { name: "condition", label: L.condition, kind: "select", options: L.conditions, width: "9rem" }, remarks,
    ],
    party: (d) => d.supplierName || L.sources[d.source as keyof typeof L.sources],
  },
  ISSUE: {
    type: "ISSUE", slug: "nikasa", title: L.issue, delegate: "issue", creators: ["STOREKEEPER", "ADMIN"], only: "CONSUMABLE",
    fields: [date, { name: "receiverName", label: L.receiver, kind: "text", required: true }, { name: "department", label: L.department, kind: "text" }],
    cols: [item, spec, unit, stock, qty, remarks], party: (d) => d.receiverName,
  },
  TRANSFER: {
    type: "TRANSFER", slug: "hastantaran", title: L.transfer, delegate: "transfer", creators: ["STOREKEEPER", "ADMIN"],
    fields: [date, { name: "toOffice", label: L.toOffice, kind: "text", required: true }, ...decision],
    cols: [assetUnit, consumable(item), consumable(spec), consumable(unit), consumable(stock), consumable(qty), remarks],
    party: (d) => d.toOffice,
  },
  DISPOSAL: {
    type: "DISPOSAL", slug: "nisarga", title: L.disposal, delegate: "disposal", creators: ["STOREKEEPER", "ADMIN"], only: "NON_CONSUMABLE",
    fields: [
      date, { name: "method", label: L.method, kind: "select", options: L.methods, required: true }, ...decision,
      { name: "buyer", label: L.buyer, kind: "text", showIf: (d) => d.method === "AUCTION" },
    ],
    cols: [assetUnit, { name: "saleAmount", label: L.saleAmount, kind: "number", width: "9rem" }, remarks],
    party: (d) => L.methods[d.method as keyof typeof L.methods],
  },
  PAYMENT: {
    type: "PAYMENT", slug: "bhuktani", title: L.payment, delegate: "paymentRecommendation", creators: ["STOREKEEPER", "FINANCE", "ADMIN"],
    fields: [date, { name: "department", label: L.department, kind: "text" }, ...budget, { name: "componentNo", label: L.componentNo, kind: "text" }],
    cols: [
      { name: "description", label: L.txnDescription, kind: "text", required: true, width: "18rem" },
      { name: "documents", label: L.supportingDocs, kind: "text", width: "16rem" },
      { name: "amount", label: L.txnAmount, kind: "number", required: true, width: "9rem" },
      { name: "decisionMaker", label: L.decisionMaker, kind: "text", width: "12rem" },
      { name: "decisionDate", label: L.decisionDate, kind: "date", width: "9rem" },
    ],
    party: (d) => d.receipt?.supplierName ?? "",
  },
  };
}

const built: Partial<Record<Lang, Record<DocType, DocConfig>>> = {};
const docs = () => (built[lang()] ??= build());
/** Every form, with titles and labels in the current screen language. */
export const DOCS: Record<DocType, DocConfig> = new Proxy({} as Record<DocType, DocConfig>, {
  get: (_t, k) => docs()[k as DocType],
  has: (_t, k) => k in docs(),
  ownKeys: () => Reflect.ownKeys(docs()),
  getOwnPropertyDescriptor: (_t, k) => ({ enumerable: true, configurable: true, value: docs()[k as DocType] }),
});
export const docBySlug = (slug: string) => Object.values(DOCS).find((d) => d.slug === slug);
export const docHref = (type: DocType, itemType: ItemType, id: string) => `/${kindOf(itemType)}/${DOCS[type].slug}/${id}`;

/** Default printed form numbers, taken from the paper copies; editable in settings. */
export const DEFAULT_FORM_NUMBERS: Record<string, string> = {
  REQUISITION: "४०१", PURCHASE_ORDER: "४०२", RECEIPT: "४०३", ISSUE: "४०४", TRANSFER: "४०६",
  LEDGER_CONSUMABLE: "४०७", LEDGER_ASSET: "४०८", PAYMENT: "२०२", DISPOSAL: "", INSPECTION: "",
};
export const formNo = (office: { formNumbers: unknown }, key: string) =>
  ((office.formNumbers as Record<string, string>) ?? {})[key] ?? DEFAULT_FORM_NUMBERS[key] ?? "";
