import type { DocType, Office } from "@prisma/client";
import { fyLabel, todayIso } from "@/lib/dates";
import type { Fmt } from "@/lib/format";
import { NE } from "@/lib/i18n";
import { D, docTotals, sum } from "@/lib/ledger/math";
import { Blank, fill, Idx, KV, Sheet, Sign } from "./sheet";

/** What actually left the store, one row per lot or unit, read back from the ledger. */
export type OutRow = { lineId: string | null; qty: any; rate: any; amount: any };
type P = { doc: any; office: Office; fmt: Fmt; out: OutRow[]; issue?: any };

/** Approval timestamps are instants; show the calendar day in Nepal. */
const day = (d: Date | null | undefined) => (d ? todayIso(d) : null);
const condition = (c?: string | null) => (c ? NE.conditions[c as keyof typeof NE.conditions] : "");
const dotted = (v?: string | null) => v || "…………";
const Heads = ({ of }: { of: string[] }) => <>{of.map((h) => <th key={h}>{h}</th>)}</>;
const Three = ({ doc, f }: { doc: any; f: Fmt }) => (
  <div className="boxed mt-3 grid grid-cols-3">
    <Sign fmt={f} label="तयार गर्ने" who={doc.preparedBy} date={doc.date} />
    <Sign fmt={f} label="सिफारिस गर्ने" who={doc.recommendedBy} date={day(doc.recommendedAt)} />
    <Sign fmt={f} label="स्वीकृत गर्ने" who={doc.approvedBy} date={day(doc.approvedAt)} />
  </div>
);
const fy = (doc: any, f: Fmt) => <KV k="आर्थिक वर्ष">{f.n(fyLabel(doc.fy.startYear))}</KV>;

function Requisition({ doc, fmt: f, issue }: P) {
  const box = (on: boolean) => <span className="ml-2 inline-block size-3.5 border border-black text-center text-[11px] leading-3">{on ? "✓" : ""}</span>;
  return (
    <>
      <div className="mb-2 ml-auto w-fit">{fy(doc, f)}<KV k="माग फाराम नं.">{f.n(doc.no)}</KV><KV k="मिति">{f.date(doc.date)}</KV></div>
      <table className="grid-table">
        <thead>
          <tr><th rowSpan={2}>क्र.सं.</th><th rowSpan={2}>सामानको नाम</th><th rowSpan={2}>स्पेसिफिकेसन</th><th colSpan={2}>माग गरिएको</th><th rowSpan={2}>कैफियत</th></tr>
          <tr><th>एकाइ</th><th>परिमाण</th></tr>
        </thead>
        <tbody>
          <Idx f={f} cells={["1", "2", "3", "4", "5", "6"]} />
          {fill(doc.lines).map((l: any, i) => l ? (
            <tr key={i}><td className="c">{f.n(l.sn)}</td><td>{l.item.name}</td><td>{l.spec}</td><td className="c">{l.item.unit}</td><td className="num">{f.qty(l.qty)}</td><td>{l.remarks}</td></tr>
          ) : <Blank key={i} n={6} />)}
        </tbody>
      </table>
      <div className="mt-4 grid grid-cols-3 gap-x-6 gap-y-5">
        <Sign fmt={f} label="माग गर्ने" who={doc.preparedBy} date={doc.date}><p>प्रयोजन: {doc.purpose}</p></Sign>
        <Sign fmt={f} label="सिफारिस गर्ने" who={doc.recommendedBy} date={day(doc.recommendedAt)} />
        <div className="avoid leading-6">
          <p className="font-semibold">स्टोरकिपरले भर्ने</p>
          <p>क) बजारबाट खरिद गर्नुपर्ने{box(doc.storeDecision === "BUY")}</p>
          <p>ख) मौज्दातमा रहेको{box(doc.storeDecision === "IN_STOCK")}</p>
          <p className="font-semibold">स्टोरकिपरको दस्तखत:…………</p>
          <p>नाम: {doc.storeBy?.name}</p>
        </div>
        <Sign fmt={f} label="मालसामान बुझिलिने" name={issue?.receiverName} date={issue?.date} />
        <Sign fmt={f} label="खर्च निकासा खातामा चढाउने" who={issue?.preparedBy} date={day(issue?.approvedAt)} />
        <Sign fmt={f} label="स्वीकृत गर्ने" who={doc.approvedBy} date={day(doc.approvedAt)} />
      </div>
      <p className="mt-5"><span className="font-semibold underline">उद्देश्य</span><br />कार्यालयमा अधिकार प्राप्त अधिकारीले आदेश दिए बमोजिम स्टोरमा सम्पत्ति तथा जिन्सी मालसामानको माग र जारी गर्ने पहिचान गर्ने, सोसम्बन्धी नियन्त्रण र वैधानिकता सुनिश्चित गर्ने, मौज्दात नभएको जिन्सी तथा सम्पत्ति खरिद गर्ने।</p>
    </>
  );
}

function PurchaseOrder({ doc, office, fmt: f }: P) {
  const t = docTotals(doc.lines.map((l: any) => l.amount), doc.vatApplicable ? doc.vatRate : 0);
  const total = (label: string, v: any, bold = true) => <tr><td colSpan={8} className={bold ? "c font-semibold" : "c"}>{label}</td><td className={bold ? "num font-semibold" : "num"}>{f.money(v)}</td><td /></tr>;
  return (
    <>
      <div className="mb-2 flex justify-between gap-6">
        <div><KV k="श्री (आदेश गरिएको व्यक्ति/फर्म/निकायको नाम)">{doc.supplierName}</KV><KV k="ठेगाना">{doc.supplierAddress}</KV><KV k="स्थायी लेखा (PAN/VAT) नम्बर">{f.n(doc.supplierPan)}</KV><KV k="फोन नं.">{f.n(doc.supplierPhone)}</KV></div>
        <div>{fy(doc, f)}<KV k="खरिद आदेश नं.">{f.n(doc.no)}</KV><KV k="खरिद आदेश मिति">{f.date(doc.date)}</KV><KV k="खरिद सम्बन्धी निर्णय नं.">{f.n(doc.decisionNo)}</KV><KV k="निर्णय मिति">{f.date(doc.decisionDate)}</KV></div>
      </div>
      <table className="grid-table">
        <thead>
          <tr><th rowSpan={2}>क्र.सं.</th><th colSpan={6}>सम्पत्ति तथा जिन्सी मालसामानको</th><th colSpan={2}>मूल्य (मू.अ.क. बाहेक)</th><th rowSpan={2}>कैफियत</th></tr>
          <tr><Heads of={["सङ्केत नं.", "नाम", "स्पेसिफिकेसन", "मोडल", "एकाइ", "परिमाण", "दर", "जम्मा"]} /></tr>
        </thead>
        <tbody>
          <Idx f={f} cells={["1", "2", "3", "4", "5", "6", "7", "8", "9=7x8", "10"]} />
          {fill(doc.lines, 4).map((l: any, i) => l ? (
            <tr key={i}><td className="c">{f.n(l.sn)}</td><td>{l.item.code}</td><td>{l.item.name}</td><td>{l.spec}</td><td>{l.model}</td><td className="c">{l.item.unit}</td><td className="num">{f.qty(l.qty)}</td><td className="num">{f.money(l.rate)}</td><td className="num">{f.money(l.amount)}</td><td>{l.remarks}</td></tr>
          ) : <Blank key={i} n={10} />)}
          {total("जम्मा रकम", t.subtotal)}
          {total(`मू.अ.क. (${f.n(Number(doc.vatApplicable ? doc.vatRate : 0))}%)`, t.vat, false)}
          {total("कुल जम्मा", t.grand)}
        </tbody>
      </table>
      <div className="boxed mt-2 grid grid-cols-2">
        <Sign fmt={f} label="तयार गर्ने" who={doc.preparedBy} date={doc.date} />
        <Sign fmt={f} label="सिफारिस गर्ने" who={doc.recommendedBy} date={day(doc.recommendedAt)} />
      </div>
      <div className="boxed mt-2">
        <p>उल्लेखित सामानहरू बजेट उपशीर्षक नं. {dotted(f.n(doc.budgetSubhead))} को खर्च शीर्षक नं. {dotted(f.n(doc.expenseHead))} को क्रियाकलाप नं. {dotted(f.n(doc.activityNo))} बाट भुक्तानी दिन बजेट बाँकी रहेको देखिन्छ।</p>
        <div className="mt-1 grid grid-cols-2">
          <Sign fmt={f} label="आर्थिक प्रशासन शाखा" who={doc.financeBy} date={day(doc.financeAt)} />
          <Sign fmt={f} label="स्वीकृत गर्ने" who={doc.approvedBy} date={day(doc.approvedAt)} />
        </div>
      </div>
      <div className="boxed avoid mt-2 leading-6">
        <p>माथि उल्लेखित सामानहरू मिति {dotted(f.date(doc.deliveryDate))} भित्र {office.name}मा बुझाई बिल पेस गर्नेछु भनी सहीछाप गर्ने:</p>
        <p>व्यक्ति/फर्म/निकायको नाम: {doc.supplierName}</p>
        <div className="flex justify-between pr-40"><p>दस्तखत:</p><p>छाप:</p></div>
        <p>मिति:</p>
      </div>
    </>
  );
}

function Receipt({ doc, fmt: f }: P) {
  const t = docTotals(doc.lines.map((l: any) => l.amount), doc.vatApplicable ? doc.vatRate : 0, doc.otherCost);
  const extra = D(doc.otherCost).gt(0);
  const total = (label: string, v: any) => <tr><td colSpan={9} className="c font-semibold">{label}</td><td className="num font-semibold">{f.money(v)}</td><td colSpan={2} /></tr>;
  return (
    <>
      <div className="mb-2 flex justify-between gap-6">
        <div>
          <KV k="प्राप्तिको स्रोत">{NE.sources[doc.source as keyof typeof NE.sources]}</KV><KV k="आपूर्तिकर्ता / दिने निकाय">{doc.supplierName}</KV>
          {doc.purchaseOrder && <KV k="खरिद आदेश नं.">{f.n(doc.purchaseOrder.no)} ({f.date(doc.purchaseOrder.date)})</KV>}
          <KV k="बिल नं.">{f.n(doc.billNo)} {doc.billDate && `(${f.date(doc.billDate)})`}</KV>
        </div>
        <div>{fy(doc, f)}<KV k="दाखिला प्रतिवेदन नं.">{f.n(doc.no)}</KV><KV k="दाखिला मिति">{f.date(doc.date)}</KV></div>
      </div>
      <table className="grid-table">
        <thead><tr><Heads of={["क्र.सं.", "सङ्केत नं.", "नाम", "स्पेसिफिकेसन", "मोडल", "पहिचान नं.", "एकाइ", "परिमाण", "दर", "जम्मा मूल्य", "प्राप्त मिति", "भौतिक अवस्था"]} /></tr></thead>
        <tbody>
          <Idx f={f} cells={["1", "2", "3", "4", "5", "6", "7", "8", "9", "10=8x9", "11", "12"]} />
          {fill(doc.lines, 4).map((l: any, i) => l ? (
            <tr key={i}><td className="c">{f.n(l.sn)}</td><td>{l.item.code}</td><td>{l.item.name}</td><td>{l.spec}</td><td>{l.model}</td><td className="max-w-40 break-words">{l.unitNos ?? l.idNos}</td><td className="c">{l.item.unit}</td><td className="num">{f.qty(l.qty)}</td><td className="num">{f.money(l.rate)}</td><td className="num">{f.money(l.amount)}</td><td className="c whitespace-nowrap">{f.date(doc.receivedDate)}</td><td className="c">{condition(l.condition)}</td></tr>
          ) : <Blank key={i} n={12} />)}
          {total("जम्मा रकम", t.subtotal)}
          {doc.vatApplicable && total(`मू.अ.क. (${f.n(Number(doc.vatRate))}%)`, t.vat)}
          {extra && total("अन्य खर्च (ढुवानी आदि)", t.other)}
          {(doc.vatApplicable || extra) && total("कुल जम्मा", t.grand)}
        </tbody>
      </table>
      {doc.lines.some((l: any) => l.costRate) && (
        <p className="mt-2">खातामा चढेको प्रति एकाइ परल दर ({doc.vatInCost ? "मू.अ.क. र अन्य खर्च समेत" : "मू.अ.क. बाहेक, अन्य खर्च समेत"}): {doc.lines.map((l: any) => `${l.item.name} — ${f.rate(l.costRate)}`).join("; ")}</p>
      )}
      {doc.remarks && <p className="mt-1">कैफियत: {doc.remarks}</p>}
      <Three doc={doc} f={f} />
    </>
  );
}

/** Replace each entered line by the rows the ledger recorded for it, once posted. */
function expand(doc: any, out: OutRow[]) {
  const rows = doc.lines.flatMap((l: any) => {
    const hit = out.filter((o) => o.lineId === l.id);
    if (hit.length) return hit.map((o) => ({ ...l, qty: o.qty, rate: o.rate, amount: o.amount }));
    return [{ ...l, rate: l.assetUnit?.cost, amount: l.assetUnit?.cost }];
  });
  return { rows, total: rows.some((r: any) => r.amount != null) ? sum(rows.map((r: any) => r.amount ?? 0)) : null };
}

function Issue({ doc, fmt: f, out }: P) {
  const { rows, total } = expand(doc, out);
  return (
    <>
      <div className="mb-2 flex justify-between">
        <div>{fy(doc, f)}<KV k="खर्च निकासा गरिएका माग फाराम नं.">{f.n(doc.requisition.no)}</KV></div>
        <div><KV k="खर्च निकासा फाराम नं.">{f.n(doc.no)}</KV><KV k="मिति">{f.date(doc.date)}</KV></div>
      </div>
      <table className="grid-table">
        <thead>
          <tr><th rowSpan={2}>क्र.सं.</th><th colSpan={6}>खर्च भएर जाने जिन्सी मालसामानको निकासा गरिएको</th><th rowSpan={2}>जम्मा रकम</th><th rowSpan={2}>कैफियत</th></tr>
          <tr><Heads of={["नाम", "सङ्केत नम्बर", "स्पेसिफिकेसन", "एकाइ", "परिमाण", "दर"]} /></tr>
        </thead>
        <tbody>
          <Idx f={f} cells={["1", "2", "3", "4", "5", "6", "7", "8=6x7", "9"]} />
          {fill(rows, 4).map((l: any, i) => l ? (
            <tr key={i}><td className="c">{f.n(i + 1)}</td><td>{l.item.name}</td><td>{l.item.code}</td><td>{l.spec}</td><td className="c">{l.item.unit}</td><td className="num">{f.qty(l.qty)}</td><td className="num">{f.rate(l.rate)}</td><td className="num">{f.money(l.amount)}</td><td>{l.remarks}</td></tr>
          ) : <Blank key={i} n={9} />)}
          <tr><td colSpan={7} className="c font-semibold">जम्मा रकम</td><td className="num font-semibold">{f.money(total)}</td><td /></tr>
        </tbody>
      </table>
      <p className="mt-2">मालसामान बुझिलिने: {doc.receiverName}{doc.department && `, ${doc.department}`}</p>
      <Three doc={doc} f={f} />
    </>
  );
}

function Transfer({ doc, fmt: f, out }: P) {
  const { rows, total } = expand(doc, out);
  return (
    <>
      <div className="mb-2 flex justify-between gap-6">
        <div>
          <p>यस कार्यालयबाट तपसिल अनुसारको सम्पत्ति तथा जिन्सी मालसामान हस्तान्तरण गरिएको छ।</p>
          <KV k="निर्णय नं.">{f.n(doc.decisionNo)}</KV><KV k="निर्णय मिति">{f.date(doc.decisionDate)}</KV><KV k="प्राप्त गर्ने कार्यालयको नाम">{doc.toOffice}</KV>
          <KV k="सम्पत्ति तथा जिन्सी मालसामानको प्रकार">{doc.itemType === "CONSUMABLE" ? "जिन्सी मालसामान (खर्च भएर जाने)" : "सम्पत्ति (खर्च भएर नजाने)"}</KV>
        </div>
        <div className="whitespace-nowrap"><KV k="हस्तान्तरण गरिएको मिति">{f.date(doc.date)}</KV><KV k="हस्तान्तरण फाराम नं.">{f.n(doc.no)}</KV>{fy(doc, f)}</div>
      </div>
      <table className="grid-table">
        <thead>
          <tr><th rowSpan={2}>क्र.सं.</th><th colSpan={11}>सम्पत्ति तथा जिन्सी मालसामानको</th></tr>
          <tr><Heads of={["सङ्केत नं.", "नाम", "स्पेसिफिकेसन", "मोडल", "पहिचान नं.", "एकाइ", "परिमाण", "दर", "जम्मा मूल्य", "शुरु प्राप्त मिति", "भौतिक अवस्था"]} /></tr>
        </thead>
        <tbody>
          <Idx f={f} cells={["1", "2", "3", "4", "5", "6", "7", "8", "9", "10=8x9", "11", "12"]} />
          {fill(rows, 4).map((l: any, i) => l ? (
            <tr key={i}><td className="c">{f.n(i + 1)}</td><td>{l.item.code}</td><td>{l.item.name}</td><td>{l.spec}</td><td>{l.assetUnit?.model}</td><td>{l.assetUnit?.idNo}</td><td className="c">{l.item.unit}</td><td className="num">{f.qty(l.qty)}</td><td className="num">{f.rate(l.rate)}</td><td className="num">{f.money(l.amount)}</td><td className="c">{f.date(l.assetUnit?.receivedDate)}</td><td className="c">{condition(l.assetUnit?.condition)}</td></tr>
          ) : <Blank key={i} n={12} />)}
          <tr><td colSpan={9} className="c font-semibold">जम्मा रकम</td><td className="num font-semibold">{f.money(total)}</td><td colSpan={2} /></tr>
        </tbody>
      </table>
      <div className="avoid mt-3 grid grid-cols-2 border border-black">
        <div className="border-r border-black p-2">
          <p className="font-semibold">सम्पत्ति तथा जिन्सी मालसामान हस्तान्तरण गर्ने कार्यालयले भर्ने:</p>
          <div className="grid grid-cols-2"><Sign fmt={f} label="तयार गर्ने" who={doc.preparedBy} date={doc.date} /><Sign fmt={f} label="स्वीकृत गर्ने" who={doc.approvedBy} date={day(doc.approvedAt)} /></div>
          <p className="mt-2">कार्यालयको छाप:</p>
        </div>
        <div className="p-2">
          <p className="font-semibold">सम्पत्ति तथा जिन्सी मालसामान बुझिलिने कार्यालयले भर्ने:</p>
          <div className="grid grid-cols-2"><Sign fmt={f} label="तयार गर्ने" /><Sign fmt={f} label="स्वीकृत गर्ने" /></div>
          <p className="mt-2">कार्यालयको छाप:</p>
        </div>
      </div>
    </>
  );
}

function Disposal({ doc, fmt: f, out }: P) {
  const { rows, total } = expand(doc, out);
  return (
    <>
      <div className="mb-2 flex justify-between">
        <div><KV k="निसर्गको तरिका">{NE.methods[doc.method as keyof typeof NE.methods]}</KV><KV k="निर्णय नं.">{f.n(doc.decisionNo)}</KV><KV k="निर्णय मिति">{f.date(doc.decisionDate)}</KV>{doc.buyer && <KV k="खरिदकर्ता">{doc.buyer}</KV>}</div>
        <div>{fy(doc, f)}<KV k="निसर्ग नं.">{f.n(doc.no)}</KV><KV k="मिति">{f.date(doc.date)}</KV></div>
      </div>
      <table className="grid-table">
        <thead><tr><Heads of={["क्र.सं.", "सङ्केत नं.", "नाम", "स्पेसिफिकेसन", "पहिचान नं.", "शुरु प्राप्त मिति", "भौतिक अवस्था", "परल मूल्य", "बिक्री रकम", "कैफियत"]} /></tr></thead>
        <tbody>
          <Idx f={f} cells={["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]} />
          {fill(rows, 4).map((l: any, i) => l ? (
            <tr key={i}><td className="c">{f.n(i + 1)}</td><td>{l.item.code}</td><td>{l.item.name}</td><td>{l.spec}</td><td>{l.assetUnit.idNo}</td><td className="c">{f.date(l.assetUnit.receivedDate)}</td><td className="c">{condition(l.assetUnit.condition)}</td><td className="num">{f.money(l.amount)}</td><td className="num">{f.money(l.saleAmount)}</td><td>{l.remarks}</td></tr>
          ) : <Blank key={i} n={10} />)}
          <tr><td colSpan={7} className="c font-semibold">जम्मा</td><td className="num font-semibold">{f.money(total)}</td><td className="num font-semibold">{f.money(sum(doc.lines.map((l: any) => l.saleAmount ?? 0)))}</td><td /></tr>
        </tbody>
      </table>
      <Three doc={doc} f={f} />
    </>
  );
}

function Payment({ doc, fmt: f }: P) {
  return (
    <>
      <div className="mb-2 flex justify-between">
        <div><p>श्री आर्थिक प्रशासन शाखा</p><p>देहायको कारोबारको भुक्तानी तथा लेखाङ्कनका लागि सिफारिस गरिएको छ।</p></div>
        <div>{fy(doc, f)}<KV k="सिफारिस नं.">{f.n(doc.no)}</KV></div>
      </div>
      <table className="grid-table">
        <thead><tr><Heads of={["क्र.स.", "कारोबारको विवरण", "पुष्ट्याइँ गर्ने कागजातको विवरण", "कारोबार रकम", "निर्णय गर्ने पदाधिकारीको नाम", "निर्णय मिति"]} /></tr></thead>
        <tbody>
          <Idx f={f} cells={["1", "2", "3", "4", "5", "6"]} />
          {fill(doc.lines, 3).map((l: any, i) => l ? (
            <tr key={i}><td className="c">{f.n(l.sn)}</td><td>{l.description}</td><td>{l.documents}</td><td className="num">{f.money(l.amount)}</td><td>{l.decisionMaker}</td><td className="c">{f.date(l.decisionDate)}</td></tr>
          ) : <Blank key={i} n={6} />)}
          <tr><td colSpan={3} className="c font-semibold">जम्मा</td><td className="num font-semibold">{f.money(sum(doc.lines.map((l: any) => l.amount)))}</td><td colSpan={2} /></tr>
        </tbody>
      </table>
      <p className="mt-2">उपरोक्त कारोबारको भुक्तानीको लागि ब.उ.शी.नं. {dotted(f.n(doc.budgetSubhead))} खर्च शीर्षक नं. {dotted(f.n(doc.expenseHead))} क्रियाकलाप नम्बर {dotted(f.n(doc.activityNo))} र कम्पोनेन्ट नम्बर {dotted(f.n(doc.componentNo))} बाट भुक्तानी गर्न सिफारिस गर्दछु।</p>
      <div className="mt-6 grid grid-cols-2 gap-10">
        <div className="avoid leading-6"><p className="font-semibold">आर्थिक प्रशासन शाखा:……………</p><p>प्राप्त गर्ने वा बुझिलिनेको नाम:</p><p>पद:</p><p>मिति:</p></div>
        <div className="avoid leading-6">
          <p className="font-semibold">सिफारिस गर्ने:……………</p><p>पदाधिकारी/कर्मचारीको नाम: {doc.recommendedBy?.name}</p><p>पद: {doc.recommendedBy?.post}</p><p>सम्बद्ध शाखा/महाशाखा: {doc.department}</p><p>मिति: {f.date(day(doc.recommendedAt))}</p>
          {doc.approvedBy && <div className="mt-4"><Sign fmt={f} label="स्वीकृत गर्ने" who={doc.approvedBy} date={day(doc.approvedAt)} /></div>}
        </div>
      </div>
    </>
  );
}

const PAPER: Record<DocType, { title: string; o: "portrait" | "landscape"; C: (p: P) => React.ReactNode }> = {
  REQUISITION: { title: "माग फाराम", o: "portrait", C: Requisition },
  PURCHASE_ORDER: { title: "खरिद आदेश", o: "portrait", C: PurchaseOrder },
  RECEIPT: { title: "दाखिला प्रतिवेदन", o: "landscape", C: Receipt },
  ISSUE: { title: "खर्च निकासा फाराम", o: "portrait", C: Issue },
  TRANSFER: { title: "हस्तान्तरण फाराम", o: "landscape", C: Transfer },
  DISPOSAL: { title: "सम्पत्ति निसर्ग (लिलाम बिक्री/मिनाहा) विवरण", o: "landscape", C: Disposal },
  PAYMENT: { title: "भुक्तानी कारोबारको सिफारिस पत्र", o: "portrait", C: Payment },
};
export function PaperDoc({ type, ...p }: P & { type: DocType }) {
  const { title, o, C } = PAPER[type];
  const stamp = p.doc.status === "APPROVED" ? null : NE.statuses[p.doc.status as keyof typeof NE.statuses];
  return <Sheet office={p.office} formKey={type} title={title} orientation={o} stamp={stamp}><C {...p} /></Sheet>;
}
