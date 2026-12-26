"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { DocType, ItemType } from "@prisma/client";
import { Plus, Trash2 } from "lucide-react";
import { saveDoc } from "@/actions";
import { DOCS, docHref, type Col, type Field } from "@/lib/docs/config";
import { daysBetween } from "@/lib/dates";
import { toLatin } from "@/lib/format";
import { L, tr } from "@/lib/i18n";
import { D, docTotals } from "@/lib/ledger/math";
import type { Unit } from "@/lib/units";
import { BsDate } from "./bs-date";
import { Combo } from "./combo";
import { NewItemDialog } from "./new-item";
import { useFmt } from "./prefs";
import { Alert, Button, Input, Labeled, Select } from "./ui";
import { cn } from "@/lib/utils";

export type FormItem = { id: string; code: string; name: string; unit: string; spec: string | null; stock: string };
export type FormUnit = { id: string; idNo: string; name: string; model: string | null; cost: string; holder: string | null };
export type FormSupplier = { name: string; address: string | null; pan: string | null; phone: string | null };
type Row = Record<string, any> & { key: number };
const numeric = (v: unknown) => /^\d+(\.\d*)?$/.test(String(v ?? "").trim());
const FOCUSABLE = "input:not([type=hidden]),select,button[type=button]:not([tabindex='-1']),button[type=submit]";

/** Budget from the Lekha system (lib/lekha.ts lekhaBudget): funds, heads with बाँकी per fund, sub-heads. */
export type FormBudget = { funds: { id: string; name: string; nature: string }[]; heads: { code: string; activityNo: string; name: string; nature: string | null; available: Record<string, string> }[]; subheads: { code: string; name: string }[]; fyCode: string | null };

export function DocForm({ type, itemType, id, initial, items, units, suppliers, vatRate, unitNames, nextCode, canAddItem, budget = null }: {
  type: DocType; itemType: ItemType; id: string | null; initial: any; items: FormItem[]; units: FormUnit[]; suppliers: FormSupplier[]; vatRate: string; unitNames: Unit[]; nextCode: string; canAddItem: boolean;
  budget?: FormBudget | null;
}) {
  const cfg = DOCS[type], f = useFmt(), router = useRouter();
  const [head, setHead] = useState<any>(() => { const { lines, ...h } = initial; return h; });
  const [rows, setRows] = useState<Row[]>(() => (initial.lines?.length ? initial.lines : [{}]).map((l: any, i: number) => ({ ...l, key: i })));
  const [error, setError] = useState("");
  const [adding, setAdding] = useState<{ row: number; name: string } | null>(null);
  // A new item has no stock to give out, and a receipt may only hold what its order lists.
  const mayAdd = canAddItem && (type === "REQUISITION" || type === "PURCHASE_ORDER" || (type === "RECEIPT" && !initial.purchaseOrderId));
  const [busy, go] = useTransition();
  const cols = cfg.cols.filter((c) => !c.only || c.only === itemType);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const itemOptions = useMemo(() => items.map((i) => ({ id: i.id, label: i.name, sub: [i.code, i.unit, i.spec].filter(Boolean).join(" · ") })), [items]);
  const unitOptions = useMemo(() => units.map((u) => ({ id: u.id, label: `${u.idNo} — ${u.name}`, sub: [u.model, `${L.rate} ${f.money(u.cost)}`, u.holder].filter(Boolean).join(" · ") })), [units, f]);

  const put = (k: string, v: any) => setHead((h: any) => ({ ...h, [k]: v }));
  const putRow = (key: number, patch: object) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const amountOf = (r: Row) => (numeric(r.qty) && numeric(r.rate) ? D(r.qty).mul(D(r.rate)).toDecimalPlaces(2) : D(0));
  const priced = cols.some((c) => c.name === "rate");
  const hasVat = head.vatApplicable && (type === "PURCHASE_ORDER" || head.source === "PURCHASE");
  const totals = docTotals(
    type === "PAYMENT" ? rows.map((r) => (numeric(r.amount) ? r.amount : 0)) : rows.map(amountOf),
    hasVat ? vatRate : 0, numeric(head.otherCost) ? head.otherCost : 0,
  );
  const late = type === "RECEIPT" && head.date && head.receivedDate && daysBetween(head.receivedDate, head.date) > 7;

  /*
   * Required fields (marked *) still empty: after a save is tried they turn red and are named in the message,
   * and nothing is sent. The server checks the same again.
   */
  const [tried, setTried] = useState(false);
  const empty = (v: unknown) => v == null || String(v).trim() === "";
  const shownFields = cfg.fields.filter((x) => !x.showIf || x.showIf(head));
  const missingField = (x: Field) => !!x.required && x.kind !== "checkbox" && empty(head[x.name]);
  const missingCell = (c: Col, r: Row) => !!c.required && empty(r[c.name]);
  const isMissing = (name: string) => tried && shownFields.some((x) => x.name === name && missingField(x));
  const submit = () => go(async () => {
    setError("");
    setTried(true);
    const gaps = [
      ...shownFields.filter(missingField).map((x) => x.label),
      ...cols.flatMap((c) => rows.flatMap((r, i) => (missingCell(c, r) ? [tr("{0} (पङ्क्ति {1})", c.label, f.n(i + 1))] : []))),
    ];
    if (gaps.length) {
      setError(tr("रातो चिन्ह लागेका ठाउँ भर्नुहोस्: {0}", gaps.join(", ")));
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const r = await saveDoc(type, itemType, id, { ...head, lines: rows.map(({ key, ...l }) => l) });
    if (r.ok) router.push(docHref(type, itemType, r.id!));
    else { setError(r.error); window.scrollTo({ top: 0, behavior: "smooth" }); }
  });

  const chooseSupplier = (k: string, name: string) => {
    const s = type === "PURCHASE_ORDER" ? suppliers.find((v) => v.name === name) : undefined;
    setHead((h: any) => ({ ...h, [k]: name, ...(s && { supplierAddress: s.address ?? "", supplierPan: s.pan ?? "", supplierPhone: s.phone ?? "" }) }));
  };
  /*
   * बजेट (from the Lekha system): कोष is one of Lekha's four funds. खर्च शीर्षक lists the heads that fund may pay
   * (पूँजीगत/चालु), each with its बाँकी बजेट (स्वीकृत − रोक्का − खर्च); picking one fills its क्रियाकलाप नं.
   * A number typed in the search can still be kept. Approving the खरिद आदेश checks and holds the budget.
   */
  const latin = (v: unknown) => toLatin(String(v ?? "")).trim();
  const fund = budget?.funds.find((x) => x.id === head.lekhaFundId);
  const headOptions = useMemo(() => {
    // Heads with budget left come first; those with nothing left (बाँकी ०) go to the end, each group in code order.
    const empty = (h: FormBudget["heads"][number]) => fund !== undefined && !(Number(h.available[fund.id] ?? 0) > 0);
    const o = (budget?.heads ?? []).filter((h) => !fund || !h.nature || h.nature === fund.nature).sort((a, b) => Number(empty(a)) - Number(empty(b))).map((h) => {
      const left = fund ? h.available[fund.id] : undefined;
      return { id: `${h.code}|${h.activityNo}`, label: `${h.code} — ${h.name}`, sub: [h.activityNo && tr("क्रियाकलाप नं. {0}", h.activityNo), left !== undefined && tr("बाँकी {0}", f.money(left))].filter(Boolean).join(" · ") || undefined };
    });
    const cur = `${latin(head.expenseHead)}|${latin(head.activityNo)}`;
    return head.expenseHead && !o.some((x) => x.id === cur) ? [{ id: cur, label: String(head.expenseHead), sub: tr("यो कोषको बजेट शीर्षकमा छैन") }, ...o] : o;
  }, [budget, fund, head.expenseHead, head.activityNo, f]);
  const subheadOptions = useMemo(() => {
    const o = (budget?.subheads ?? []).map((s) => ({ id: s.code, label: `${s.code} — ${s.name}` }));
    return head.budgetSubhead && !o.some((x) => x.id === latin(head.budgetSubhead)) ? [{ id: latin(head.budgetSubhead), label: String(head.budgetSubhead), sub: tr("लेखाको सूचीमा छैन") }, ...o] : o;
  }, [budget, head.budgetSubhead]);
  const pickHead = (id: string) => { const [code, activityNo = ""] = id.split("|"); setHead((h: any) => ({ ...h, expenseHead: code, activityNo })); };
  /** A head of the other nature cannot be paid from the new fund: it is cleared. */
  const pickFund = (id: string) => setHead((h: any) => {
    const nf = budget?.funds.find((x) => x.id === id), cur = budget?.heads.find((x) => x.code === latin(h.expenseHead) && x.activityNo === latin(h.activityNo));
    return { ...h, lekhaFundId: id, ...(nf && cur?.nature && cur.nature !== nf.nature && { expenseHead: "", activityNo: "" }) };
  });
  const chosen = budget?.heads.find((x) => x.code === latin(head.expenseHead) && x.activityNo === latin(head.activityNo));
  const left = fund && chosen ? chosen.available[fund.id] : undefined;
  const budgetPicker = (x: Field) => {
    if (x.name === "lekhaFundId") return (
      <Labeled key={x.name} label={x.label} required={x.required} hint={budget?.fyCode ? tr("लेखा आ.व. {0}", f.n(budget.fyCode)) : tr("लेखामा यो आर्थिक वर्ष छैन")}>
        <Select options={Object.fromEntries(budget!.funds.map((x) => [x.id, x.name]))} blank={tr("कोष छान्नुहोस्")} value={head.lekhaFundId ?? ""} onChange={(e) => pickFund(e.target.value)} />
      </Labeled>
    );
    const isHead = x.name === "expenseHead";
    const options = isHead ? headOptions : subheadOptions;
    const value = isHead ? (head.expenseHead ? `${latin(head.expenseHead)}|${latin(head.activityNo)}` : "") : latin(head.budgetSubhead);
    return (
      <div key={x.name}>
        <span className="mb-1 block text-sm font-medium">{x.label}{x.required && <span className="text-red-700"> *</span>}</span>
        <Combo label={x.label} options={options} value={value} placeholder={isHead && !fund ? tr("पहिले कोष छान्नुहोस्…") : tr("लेखाको बजेट शीर्षकबाट छान्नुहोस्…")} hint={tr("नम्बर वा नामले खोज्नुहोस्")}
          onChange={(id) => (isHead ? pickHead(id) : put(x.name, id))}
          onCreate={(typed) => put(x.name, latin(typed))} createLabel={tr("खोजेको नम्बर नै राख्नुहोस्")} />
        {isHead && left !== undefined && (
          <p className={cn("mt-1 text-xs", type === "PURCHASE_ORDER" && D(left).lt(totals.grand) ? "font-medium text-red-700" : "text-muted")}>
            {tr("बाँकी बजेट")} {f.money(left)}{type === "PURCHASE_ORDER" && D(left).lt(totals.grand) && tr(" — यो आदेश ({0}) का लागि पुग्दैन", f.money(totals.grand))}
          </p>
        )}
      </div>
    );
  };
  /** A field, outlined red when it is required, still empty, and a save was tried. */
  const field = (x: Field) => {
    const el = fieldBox(x);
    return el && <div key={x.name} className={cn("contents", isMissing(x.name) && "field-missing")}>{el}</div>;
  };
  const fieldBox = (x: Field) => {
    if (budget && (x.name === "lekhaFundId" || (x.name === "expenseHead" && budget.heads.length) || (x.name === "budgetSubhead" && budget.subheads.length))) return budgetPicker(x);
    if (x.name === "lekhaFundId") return null;
    if (x.kind === "checkbox") return (
      <label key={x.name} className="flex items-center gap-2 self-end pb-2">
        <input type="checkbox" className="size-4 accent-primary" checked={!!head[x.name]} onChange={(e) => put(x.name, e.target.checked)} />{x.label}
      </label>
    );
    if (x.kind === "date") return (
      <div key={x.name}>
        <span className="mb-1 block text-sm font-medium">{x.label}{x.required && <span className="text-red-700"> *</span>}</span>
        <BsDate label={x.label} value={head[x.name]} onChange={(v) => put(x.name, v)} />
      </div>
    );
    return (
      <Labeled key={x.name} label={x.label} required={x.required} hint={x.hint}>
        {x.kind === "select" ? <Select options={x.options!} blank="" value={head[x.name] ?? ""} onChange={(e) => put(x.name, e.target.value)} />
          : x.kind === "supplier" ? <Input list="suppliers" value={head[x.name] ?? ""} onChange={(e) => chooseSupplier(x.name, e.target.value)} />
          : <Input inputMode={x.kind === "number" ? "decimal" : undefined} value={head[x.name] ?? ""} onChange={(e) => put(x.name, x.kind === "number" ? toLatin(e.target.value) : e.target.value)} />}
      </Labeled>
    );
  };

  const cell = (c: Col, r: Row, n: number) => {
    const it = byId.get(r.itemId), label = tr("{0}, पङ्क्ति {1}", c.label, n);
    switch (c.kind) {
      case "item": return (
        <>
          <Combo label={label} options={itemOptions} value={r.itemId ?? ""} onChange={(v) => putRow(r.key, { itemId: v, spec: byId.get(v)?.spec ?? "" })}
            onCreate={mayAdd ? (name) => setAdding({ row: r.key, name }) : undefined} createLabel={tr("नयाँ सामान थप्नुहोस्")} />
          {it && <span className="mt-0.5 block text-xs text-muted">{L.code} {it.code}</span>}
        </>
      );
      case "unit": return <Combo label={label} options={unitOptions} value={r.assetUnitId ?? ""} onChange={(v) => putRow(r.key, { assetUnitId: v })} />;
      case "info": return <span className="flex h-9 items-center">{it && (c.name === "unit" ? it.unit : f.qty(it.stock))}</span>;
      case "computed": return <span className="flex h-9 items-center justify-end">{f.money(amountOf(r))}</span>;
      case "select": return <Select aria-label={label} options={c.options!} value={r[c.name] ?? "WORKING"} onChange={(e) => putRow(r.key, { [c.name]: e.target.value })} />;
      case "date": return <BsDate label={label} value={r[c.name]} onChange={(v) => putRow(r.key, { [c.name]: v })} />;
      case "number": {
        const over = !!(c.name === "qty" && cols.some((x) => x.name === "stock") && it && numeric(r.qty) && D(r.qty).gt(D(it.stock)));
        return (
          <>
            <Input aria-label={label} aria-invalid={over || undefined} inputMode="decimal" className={over ? "border-red-500 text-right" : "text-right"} value={r[c.name] ?? ""} onChange={(e) => putRow(r.key, { [c.name]: toLatin(e.target.value) })} />
            {over && <span className="text-xs text-red-700">{tr("मौज्दात अपुग")}</span>}
          </>
        );
      }
      default: return <Input aria-label={label} value={r[c.name] ?? ""} onChange={(e) => putRow(r.key, { [c.name]: e.target.value })} />;
    }
  };

  // Enter moves to the next cell instead of submitting a half-filled form.
  const onKeyDown = (e: React.KeyboardEvent<HTMLFormElement>) => {
    const t = e.target as HTMLElement;
    if (e.key !== "Enter" || e.defaultPrevented || !e.currentTarget.contains(t) || !/^(INPUT|SELECT)$/.test(t.tagName)) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
    all[all.indexOf(t) + 1]?.focus();
  };

  return (
    <>
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} onKeyDown={onKeyDown}>
      {error && <Alert tone="red">{error}</Alert>}
      {late && <Alert>{tr("सामान प्राप्त भएको ७ दिनभन्दा बढी भइसकेको छ। ढिलाइको कारण कैफियतमा उल्लेख गर्नुहोस्।")}</Alert>}
      <section className="mb-6 grid gap-x-4 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {cfg.fields.filter((x) => !x.showIf || x.showIf(head)).map(field)}
        <Labeled label={L.remarks} className="sm:col-span-2"><Input value={head.remarks ?? ""} onChange={(e) => put("remarks", e.target.value)} /></Labeled>
      </section>
      <datalist id="suppliers">{suppliers.map((s) => <option key={s.name} value={s.name} />)}</datalist>
      <div className="overflow-x-auto rounded-md border border-line">
        <table className="w-full min-w-max border-collapse [&_td]:border [&_td]:border-line [&_td]:p-1.5 [&_td]:align-top [&_th]:border [&_th]:border-line [&_th]:bg-canvas [&_th]:px-2 [&_th]:py-2 [&_th]:text-left [&_th]:text-sm [&_th]:font-semibold">
          <thead><tr>
            <th className="w-12">{L.sn}</th>
            {cols.map((c) => <th key={c.name} style={{ minWidth: c.width }}>{c.label}{c.required && <span className="text-red-700"> *</span>}</th>)}
            <th className="w-10"><span className="sr-only">{L.removeRow}</span></th>
          </tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={r.key}>
              <td className="pt-3! text-center">{f.n(i + 1)}</td>
              {cols.map((c) => <td key={c.name} className={tried && missingCell(c, r) ? "field-missing" : undefined}>{cell(c, r, i + 1)}</td>)}
              <td><Button variant="ghost" size="icon" aria-label={`${L.removeRow} ${i + 1}`} disabled={rows.length === 1} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Trash2 /></Button></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <Button variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, { key: Math.max(...rs.map((r) => r.key)) + 1 }])}><Plus />{L.addRow}</Button>
        {(priced || type === "PAYMENT") && (
          <dl className="grid min-w-72 grid-cols-[1fr_auto] gap-x-8 gap-y-1 text-right" aria-live="polite">
            <dt>{L.subtotal}</dt><dd>{f.money(totals.subtotal)}</dd>
            {priced && hasVat && <><dt>{L.vat} ({f.n(Number(vatRate))}%)</dt><dd>{f.money(totals.vat)}</dd></>}
            {type === "RECEIPT" && <><dt>{L.otherCost}</dt><dd>{f.money(totals.other)}</dd></>}
            {priced && <><dt className="font-semibold">{L.grandTotal}</dt><dd className="font-semibold">{f.money(totals.grand)}</dd></>}
          </dl>
        )}
      </div>
      <div className="mt-6 flex gap-2 border-t border-line pt-4">
        <Button type="submit" disabled={busy}>{busy ? tr("सुरक्षित हुँदैछ…") : L.save}</Button>
        <Button variant="outline" onClick={() => router.back()}>{L.cancel}</Button>
      </div>
    </form>
    {adding && <NewItemDialog name={adding.name} code={nextCode} itemType={itemType} units={unitNames} onClose={() => setAdding(null)}
      onSaved={({ id: itemId, spec }) => { putRow(adding.row, { itemId, spec }); setAdding(null); }} />}
    </>
  );
}
