import Link from "next/link";
import { Alert, Badge, Empty, PageHead, TableWrap, tableClass } from "@/components/ui";
import { staffCtx } from "@/lib/context";
import { db } from "@/lib/db";
import { lekhaBudgetReport } from "@/lib/lekha";
import { tr } from "@/lib/i18n";

/**
 * बजेट स्थिति from the Lekha system: what the office may still order. Jinsi sees the budget (स्वीकृत, रोक्का,
 * खर्च, बाँकी), never the bank. रोक्का is held when a खरिद आदेश is approved and turns into खर्च when the
 * accountant's payment voucher is approved.
 */
export default async function BudgetPage() {
  const { fmt, office } = await staffCtx();
  const r = await lekhaBudgetReport(new Date());
  const orders = r ? await db.purchaseOrder.findMany({ where: { officeId: office.id, id: { in: r.holds.map((h) => h.sourceId) } }, select: { id: true, itemType: true } }) : [];
  const href = (id: string) => { const o = orders.find((x) => x.id === id); return o ? `/${o.itemType === "CONSUMABLE" ? "kharcha" : "khapne"}/kharid-adesh/${id}` : null; };
  const money = (v: string) => fmt.money(v);
  return (
    <>
      <PageHead crumbs={[[tr("बजेट स्थिति")]]} title={tr("बजेट स्थिति")} />
      {!r ? <Alert>{tr("लेखा प्रणालीमा आजको मितिको आर्थिक वर्ष छैन।")}</Alert> : <>
        <p className="mb-4 text-muted">{tr("लेखा प्रणालीको आ.व.")} {fmt.n(r.fyCode)}  {tr("को बजेट। बाँकी = स्वीकृत − रोक्का − खर्च। खरिद आदेश स्वीकृत हुँदा रकम रोक्का हुन्छ, र लेखा शाखाको भुक्तानी भौचर स्वीकृत भएपछि खर्चमा सर्छ।")}</p>
        {!r.heads.length ? <Empty /> : <TableWrap><table className={tableClass}>
          <thead><tr><th>{tr("कोष")}</th><th>{tr("खर्च शीर्षक")}</th><th className="text-right">{tr("स्वीकृत बजेट")}</th><th className="text-right">{tr("रोक्का")}</th><th className="text-right">{tr("खर्च")}</th><th className="text-right">{tr("बाँकी")}</th></tr></thead>
          <tbody>{r.heads.map((h) => (
            <tr key={`${h.fundId}${h.code}${h.activityNo}`}>
              <td>{h.fund}</td><td>{fmt.n(h.code)} {h.name}{h.activityNo && <span className="text-muted">  {tr("(क्रि.")} {fmt.n(h.activityNo)})</span>}</td>
              <td className="text-right">{money(h.approved)}</td><td className="text-right">{money(h.reserved)}</td><td className="text-right">{money(h.spent)}</td>
              <td className={`text-right font-medium ${h.available.startsWith("-") ? "text-red-700" : ""}`}>{money(h.available)}</td>
            </tr>
          ))}</tbody>
        </table></TableWrap>}
        <h2 className="mb-2 mt-8 text-lg font-semibold">{tr("खरिद आदेशको बजेट रोक्का")}</h2>
        {!r.holds.length ? <Empty /> : <TableWrap><table className={tableClass}>
          <thead><tr><th>{tr("खरिद आदेश नं.")}</th><th>{tr("कोष")}</th><th>{tr("खर्च शीर्षक")}</th><th className="text-right">{tr("रोक्का रकम")}</th><th>{tr("अवस्था")}</th></tr></thead>
          <tbody>{r.holds.map((h) => {
            const to = href(h.sourceId);
            return (
              <tr key={h.sourceId}>
                <td>{to ? <Link className="font-medium text-primary hover:underline" href={to}>{fmt.n(h.sourceNo)}</Link> : fmt.n(h.sourceNo)}</td>
                <td>{h.fund}</td><td>{fmt.n(h.code)} {h.name}</td><td className="text-right">{money(h.amount)}</td>
                <td><Badge className={h.status === "OPEN" ? "bg-amber-100 text-amber-900" : "bg-slate-200"}>{h.status === "OPEN" ? tr("रोक्का") : tr("फुकुवा")}</Badge></td>
              </tr>
            );
          })}</tbody>
        </table></TableWrap>}
      </>}
    </>
  );
}
