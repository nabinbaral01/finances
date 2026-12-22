import Link from "next/link";
import type { FiscalYear, Office } from "@prisma/client";
import { fyLabel } from "@/lib/dates";
import type { Fmt } from "@/lib/format";
import { NE } from "@/lib/i18n";
import { D } from "@/lib/ledger/math";
import { refOf, type getLedger, type LedgerRow } from "@/lib/reports";
import { Blank, fill, Idx, KV, Sheet, Sign } from "./sheet";

type Data = NonNullable<Awaited<ReturnType<typeof getLedger>>>;
type P = { data: Data; office: Office; fy: FiscalYear; fmt: Fmt };

function cells(f: Fmt) {
  const trio = (q: any, r: any, a: any, show = true) => show && !D(q).isZero()
    ? <><td className="num">{f.qty(q)}</td><td className="num">{f.rate(r)}</td><td className="num">{f.money(a)}</td></>
    : <><td /><td /><td /></>;
  const balance = (r: { balanceQty: any; balanceRate: any; balanceAmount: any }) => <><td className="num">{f.qty(r.balanceQty)}</td><td className="num">{f.rate(r.balanceRate)}</td><td className="num">{f.money(r.balanceAmount)}</td></>;
  const ref = (r: LedgerRow) => r.href ? <Link href={r.href} className="text-primary underline print:text-black print:no-underline">{f.n(refOf(r))}</Link> : f.n(refOf(r));
  const tot = (v: any, money = false) => <td className="num">{money ? f.money(v) : f.qty(v)}</td>;
  return { trio, balance, ref, tot };
}
const Trio = ({ last = "रकम" }: { last?: string }) => <><th>परिमाण</th><th>दर</th><th>{last}</th></>;
const Foot = ({ f }: { f: Fmt }) => <div className="mt-5 flex justify-between px-10"><Sign fmt={f} label="तयार गर्ने" /><Sign fmt={f} label="प्रमाणित गर्ने" /></div>;

/** म.ले.प. फाराम नं. ४०७ */
export function ConsumableLedger({ data, office, fy, fmt: f }: P) {
  const { trio, balance, ref, tot } = cells(f), { item, rows, brought: b, totals: t, last } = data;
  return (
    <Sheet office={office} formKey="LEDGER_CONSUMABLE" title="जिन्सी मालसामान खाता (खर्च भएर जाने)" orientation="landscape">
      <div className="mb-2 flex justify-between">
        <div><KV k="जिन्सी मालसामानको नाम">{item.name}</KV><KV k="एकाइ">{item.unit}</KV><KV k="स्पेसिफिकेसन">{item.spec}</KV></div>
        <div><KV k="आर्थिक वर्ष">{f.n(fyLabel(fy.startYear))}</KV><KV k="सङ्केत नं.">{item.code}</KV></div>
      </div>
      <table className="grid-table ledger">
        <thead>
          <tr><th rowSpan={2}>मिति</th><th rowSpan={2}>दाखिला/ निकासा/ हस्तान्तरण फाराम नं.</th><th colSpan={3}>गत आ.व.को बाँकी (अ.ल्या.)</th><th colSpan={3}>स्टोर दाखिला (आम्दानी)</th><th colSpan={3}>निकासा (खर्च)</th><th colSpan={3}>बाँकी</th><th rowSpan={2}>कैफियत</th></tr>
          <tr><Trio /><Trio /><Trio /><Trio /></tr>
        </thead>
        <tbody>
          <Idx f={f} cells={["1", "2", "3", "4", "5=3x4", "6", "7", "8=6x7", "9", "10", "11=9x10", "12=3+6-9", "13", "14=5+8-11", "15"]} />
          {b && <tr><td /><td>अघिल्लो बाँकी</td><td colSpan={9} />{balance(b)}<td /></tr>}
          {fill(rows, 6).map((r, i) => r ? (
            <tr key={r.id} className={r.isReversal ? "text-red-800 print:text-black" : ""}>
              <td className="c whitespace-nowrap">{f.date(r.date)}</td><td className="whitespace-nowrap">{ref(r)}</td>
              {trio(r.inQty, r.inRate, r.inAmount, r.isOpening)}{trio(r.inQty, r.inRate, r.inAmount, !r.isOpening)}{trio(r.outQty, r.outRate, r.outAmount)}{balance(r)}
              <td>{f.n([r.party, r.remarks].filter(Boolean).join(", "))}</td>
            </tr>
          ) : <Blank key={i} n={15} />)}
          <tr className="font-semibold"><td colSpan={2} className="c">जम्मा</td>{tot(t.openQty)}<td />{tot(t.openAmount, true)}{tot(t.inQty)}<td />{tot(t.inAmount, true)}{tot(t.outQty)}<td />{tot(t.outAmount, true)}{tot(last?.balanceQty ?? 0)}<td />{tot(last?.balanceAmount ?? 0, true)}<td /></tr>
        </tbody>
      </table>
      <Foot f={f} />
    </Sheet>
  );
}

/** म.ले.प. फाराम नं. ४०८ */
export function AssetLedger({ data, office, fy, fmt: f }: P) {
  const { trio, balance, ref, tot } = cells(f), { item, rows, brought: b, totals: t, last } = data;
  return (
    <Sheet office={office} formKey="LEDGER_ASSET" title="सम्पत्ति खाता (खर्च भएर नजाने)" orientation="landscape">
      <div className="mb-2 flex justify-between">
        <div><KV k="सम्पत्तिको नाम">{item.name}</KV><KV k="एकाइ">{item.unit}</KV></div>
        <div><KV k="सङ्केत नं.">{item.code}</KV><KV k="आर्थिक वर्ष">{f.n(fyLabel(fy.startYear))}</KV></div>
      </div>
      <table className="grid-table ledger">
        <thead>
          <tr><th rowSpan={2}>मिति</th><th rowSpan={2}>दाखिला/ हस्तान्तरण/ निसर्ग नं.</th><th colSpan={6}>सम्पत्तिको</th><th colSpan={3}>आम्दानी</th><th colSpan={3}>हस्तान्तरण/निसर्ग (लिलाम बिक्री/मिनाहा)</th><th colSpan={3}>बाँकी</th><th rowSpan={2}>कैफियत</th></tr>
          <tr><th>स्पेसिफिकेसन</th><th>मोडल</th><th>पहिचान नं.</th><th>उत्पादन गर्ने देश वा कम्पनीको नाम</th><th>अनुमानित आयु</th><th>प्राप्तिको स्रोत</th><th>परिमाण</th><th>प्रति एकाइ दर (अन्य खर्च समेतको आधारमा)</th><th>जम्मा परल मूल्य</th><Trio last="जम्मा परल मूल्य" /><Trio last="जम्मा परल मूल्य" /></tr>
        </thead>
        <tbody>
          <Idx f={f} cells={["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11=9x10", "12", "13", "14=12x13", "15=9-12", "16", "17=11-14", "18"]} />
          {b && <tr><td /><td colSpan={13}>अघिल्लो बाँकी</td>{balance(b)}<td /></tr>}
          {fill(rows, 6).map((r, i) => r ? (
            <tr key={r.id} className={r.isReversal ? "text-red-800 print:text-black" : ""}>
              <td className="c whitespace-nowrap">{f.date(r.date)}</td><td>{ref(r)}</td><td>{r.spec}</td><td>{r.model}</td><td>{r.idNos}</td><td>{r.manufacturer}</td><td className="c">{f.n(r.lifeYears)}</td><td>{r.receiptSource && NE.sources[r.receiptSource]}</td>
              {trio(r.inQty, r.inRate, r.inAmount)}{trio(r.outQty, r.outRate, r.outAmount)}{balance(r)}
              <td>{f.n([r.party, r.remarks].filter(Boolean).join(", "))}</td>
            </tr>
          ) : <Blank key={i} n={18} />)}
          <tr className="font-semibold"><td colSpan={8} className="c">जम्मा</td>{tot(t.allInQty)}<td />{tot(t.allInAmount, true)}{tot(t.outQty)}<td />{tot(t.outAmount, true)}{tot(last?.balanceQty ?? 0)}<td />{tot(last?.balanceAmount ?? 0, true)}<td /></tr>
        </tbody>
      </table>
      <Foot f={f} />
    </Sheet>
  );
}
