import { z } from "zod";
import type { DocType } from "@prisma/client";

const text = z.string().trim().max(500).nullish().transform((v) => v || null);
const longText = z.string().trim().max(5000).nullish().transform((v) => v || null);
const req = (label: string) => z.string({ error: `${label} भर्नुहोस्।` }).trim().min(1, `${label} भर्नुहोस्।`).max(500);
const date = (label: string) =>
  z.string({ error: `${label} भर्नुहोस्।` }).regex(/^\d{4}-\d{2}-\d{2}$/, `${label} मिलेन।`).transform((s) => new Date(`${s}T00:00:00Z`));
/** Blank, null or missing -> null; anything else must satisfy the schema. */
const blankable = <T extends z.ZodType>(schema: T) => z.union([z.literal(""), schema]).nullish().transform((v) => (v === "" || v == null ? null : v));
const optDate = blankable(date("मिति"));
const num = (label: string, dp: number, min: "pos" | "zero") =>
  z.union([z.string(), z.number()], { error: `${label} भर्नुहोस्।` })
    .transform((v) => String(v).trim())
    .refine((v) => new RegExp(`^\\d{1,11}(\\.\\d{1,${dp}})?$`).test(v), `${label} मिलेन (बढीमा ${dp} दशमलव)।`)
    .refine((v) => min === "zero" || Number(v) > 0, `${label} शून्यभन्दा बढी हुनुपर्छ।`);
const optNum = (label: string, dp: number) => blankable(num(label, dp, "zero"));
const optYears = blankable(z.coerce.number({ error: "अनुमानित आयु मिलेन।" }).int("अनुमानित आयु पूरा वर्षमा लेख्नुहोस्।").min(0).max(200));
const bool = z.boolean().default(false);
const lines = <T extends z.ZodRawShape>(shape: T) =>
  z.array(z.object(shape)).min(1, "कम्तीमा एउटा पङ्क्ति थप्नुहोस्।").max(200, "बढीमा २०० पङ्क्ति राख्न सकिन्छ।");

const itemLine = { itemId: req("सामान"), spec: text, qty: num("परिमाण", 3, "pos"), remarks: text };
const base = { date: date("मिति"), remarks: text };
// कोष and खर्च शीर्षक are needed to hold the budget and to pay: required (marked * on the form).
// बजेट उपशीर्षक नं. is no longer asked on the form; older documents keep theirs (printed forms show a blank to fill by hand).
const budget = { lekhaFundId: req("कोष"), budgetSubhead: text, expenseHead: req("खर्च शीर्षक नं."), activityNo: text };
const decision = { decisionNo: req("निर्णय नं."), decisionDate: date("निर्णय मिति") };

export const SCHEMAS = {
  REQUISITION: z.object({ ...base, department: text, purpose: req("प्रयोजन"), lines: lines(itemLine) }),
  PURCHASE_ORDER: z.object({
    ...base, ...budget, requisitionId: text, supplierName: req("आपूर्तिकर्ताको नाम"), supplierAddress: text, supplierPan: text, supplierPhone: text,
    decisionNo: text, decisionDate: optDate, deliveryDate: optDate, vatApplicable: bool,
    lines: lines({ ...itemLine, model: text, rate: num("दर", 2, "pos") }),
  }),
  RECEIPT: z.object({
    ...base, purchaseOrderId: text,
    source: z.enum(["PURCHASE", "TRANSFER_IN", "GRANT", "DONATION", "OTHER", "OPENING"], { error: "प्राप्तिको स्रोत छान्नुहोस्।" }),
    supplierName: text, billNo: text, billDate: optDate, receivedDate: date("सामान प्राप्त मिति"), otherCost: optNum("अन्य खर्च", 2), vatApplicable: bool,
    lines: lines({
      ...itemLine, model: text, idNos: longText, manufacturer: text, lifeYears: optYears,
      condition: z.enum(["WORKING", "NEEDS_REPAIR", "DAMAGED", "TO_AUCTION"]).default("WORKING"), rate: num("दर", 2, "zero"),
    }),
  }),
  ISSUE: z.object({ ...base, requisitionId: req("माग फाराम"), receiverName: req("मालसामान बुझिलिने"), department: text, lines: lines(itemLine) }),
  TRANSFER: z.object({
    ...base, ...decision, toOffice: req("प्राप्त गर्ने कार्यालय"),
    lines: lines({ assetUnitId: text, itemId: text, spec: text, qty: optNum("परिमाण", 3), remarks: text }),
  }),
  DISPOSAL: z.object({
    ...base, ...decision, method: z.enum(["AUCTION", "WRITE_OFF"], { error: "निसर्गको तरिका छान्नुहोस्।" }), buyer: text,
    lines: lines({ assetUnitId: req("सम्पत्ति"), saleAmount: optNum("बिक्री रकम", 2), remarks: text }),
  }),
  PAYMENT: z.object({
    ...base, ...budget, receiptId: req("दाखिला"), department: text, componentNo: text,
    lines: lines({ description: req("कारोबारको विवरण"), documents: text, amount: num("रकम", 2, "pos"), decisionMaker: text, decisionDate: optDate }),
  }),
} satisfies Record<DocType, z.ZodType>;
