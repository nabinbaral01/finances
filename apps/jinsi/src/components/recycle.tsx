"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { DocType } from "@prisma/client";
import { RotateCcw, Trash2 } from "lucide-react";
import { binDelete, binPreview, binRestore, type BinPreview, type BinRow } from "@/actions";
import { L, tr } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useFmt } from "./prefs";
import { Alert, Button, Input, Labeled, TableWrap, tableClass } from "./ui";

function Rows({ rows, linked }: { rows: BinRow[]; linked?: Set<string> }) {
  const f = useFmt();
  return <>{rows.map((r) => (
    <tr key={r.docId}><td>{r.title}{linked?.has(r.docId) && <span className="block text-xs text-red-700">{tr("जोडिएको — सँगै जान्छ")}</span>}</td><td>{r.no && f.n(r.no)}</td><td className="whitespace-nowrap">{f.date(r.date)}</td><td className="max-w-64">{r.description}</td><td className="text-right">{r.amount && f.money(r.amount)}</td></tr>
  ))}</>;
}
const Head = ({ first }: { first?: React.ReactNode }) => <thead><tr>{first}<th>{tr("फाराम")}</th><th>{L.no}</th><th>{L.date}</th><th>{tr("विवरण")}</th><th className="text-right">{tr("रकम")}</th></tr></thead>;

/** Shows exactly what will go before anything is deleted. `docs` is read when the button is pressed. */
function DeleteDialog({ docs, onClose, onDone }: { docs: { type: DocType; id: string }[] | "all"; onClose: () => void; onDone: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null), f = useFmt(), all = docs === "all";
  const [p, setP] = useState<BinPreview | null>(null), [error, setError] = useState(""), [password, setPassword] = useState(""), [busy, go] = useTransition();
  const sel = all ? { all: true as const } : { docs };
  const load = async () => { const r = await binPreview(sel); if (r.ok) setP(r.preview); else { setP(null); setError(r.error); } };
  useEffect(() => { if (!dlg.current?.open) dlg.current?.showModal(); load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = () => go(async () => {
    setError("");
    const r = await binDelete(sel, p!.token, password);
    if (r.ok) onDone(); else { setError(r.error); await load(); }
  });
  const linked = new Set(p?.linked);
  return (
    <dialog ref={dlg} onClose={onClose} aria-labelledby="bin-title" className="no-print m-auto w-[min(52rem,94vw)] rounded-lg border border-line p-5 text-ink backdrop:bg-black/40">
      <form onSubmit={(e) => { e.preventDefault(); if (p) submit(); }}>
        <h2 id="bin-title" className="mb-2 text-lg font-semibold">{all ? tr("सबै कागजात मेटाउने") : tr("रिसाइकल बिनमा सार्ने")}</h2>
        {error && <Alert tone="red">{error}</Alert>}
        {!p && !error && <p className="py-6 text-muted">{tr("सूची तयार हुँदैछ…")}</p>}
        {p && <>
          <p className="mb-2 font-medium">{f.n(p.records.length)}  {tr("वटा कागजात रिसाइकल बिनमा जान्छन्")}{linked.size > 0 && tr(" (तीमध्ये {0} जोडिएका)", f.n(linked.size))}{tr("।")}</p>
          {linked.size > 0 && <p className="mb-2 text-muted">{tr("जोडिएका कागजात छानिएकोमा आधारित छन् वा त्यसको मौज्दात प्रयोग गरेका छन्, त्यसैले सँगै जान्छन्।")}</p>}
          <div className="max-h-64 overflow-y-auto"><TableWrap><table className={cn(tableClass, "text-sm")}><Head /><tbody><Rows rows={p.records} linked={linked} /></tbody></table></TableWrap></div>
          <ul className="my-3 list-disc space-y-0.5 pl-5 text-muted">
            <li>{tr("खाता, मौज्दात र प्रतिवेदनबाट यी तुरुन्तै हट्छन्।")}</li>
            <li>{tr("सामान सूची, आपूर्तिकर्ता, प्रयोगकर्ता, सेटिङ र बन्द आर्थिक वर्ष बदलिँदैनन्।")}</li>
            {all && <li>{tr("शुरु मौज्दात (अ.ल्या.) का दाखिला रहन्छन्। कागजात नम्बर फेरि सुरुदेखि चल्छ।")}</li>}
            <li>{tr("पछि रिसाइकल बिनबाट पुनःस्थापना गर्न सकिन्छ।")}</li>
          </ul>
          {all && <Labeled label={tr("तपाईंको पासवर्ड")} required className="mb-3 max-w-xs"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Labeled>}
        </>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => dlg.current?.close()}>{tr("बन्द गर्नुहोस्")}</Button>
          <Button type="submit" className="bg-red-700 text-white hover:bg-red-800" disabled={!p || busy || (all && !password)}>{busy ? tr("मेटाउँदैछ…") : tr("मेटाउनुहोस्")}</Button>
        </div>
      </form>
    </dialog>
  );
}

export function DeleteDoc({ type, id, back }: { type: DocType; id: string; back: string }) {
  const [open, setOpen] = useState(false), router = useRouter();
  return <><Button variant="danger" onClick={() => setOpen(true)}><Trash2 />{tr("मेटाउनुहोस्")}</Button>{open && <DeleteDialog docs={[{ type, id }]} onClose={() => setOpen(false)} onDone={() => router.push(back)} />}</>;
}
export function DeleteAll() {
  const [open, setOpen] = useState(false), router = useRouter();
  return <><Button className="bg-red-700 text-white hover:bg-red-800" onClick={() => setOpen(true)}><Trash2 />{tr("सबै कागजात मेटाउनुहोस्")}</Button>{open && <DeleteDialog docs="all" onClose={() => setOpen(false)} onDone={() => router.push("/recycle-bin")} />}</>;
}

/** The list pages are server-rendered; their row checkboxes are plain inputs named "pick". */
const picks = () => [...document.querySelectorAll<HTMLInputElement>("input[name=pick]")];
export function PickAll() {
  return <input type="checkbox" aria-label={tr("सबै छान्नुहोस्")} className="size-4 accent-primary" onChange={(e) => { picks().forEach((x) => { x.checked = e.target.checked; }); document.dispatchEvent(new Event("picked")); }} />;
}
export function PickRow({ id, label }: { id: string; label: string }) {
  return <input type="checkbox" name="pick" value={id} aria-label={label} className="size-4 accent-primary" onChange={() => document.dispatchEvent(new Event("picked"))} />;
}
export function DeletePicked({ type }: { type: DocType }) {
  const [n, setN] = useState(0), [docs, setDocs] = useState<{ type: DocType; id: string }[] | null>(null), f = useFmt(), router = useRouter();
  const chosen = () => picks().filter((x) => x.checked).map((x) => ({ type, id: x.value }));
  useEffect(() => { const h = () => setN(chosen().length); document.addEventListener("picked", h); return () => document.removeEventListener("picked", h); }); // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    {n > 0 && <Button variant="danger" onClick={() => setDocs(chosen())}><Trash2 />{f.n(n)}  {tr("छानिएका मेटाउनुहोस्")}</Button>}
    {docs && <DeleteDialog docs={docs} onClose={() => setDocs(null)} onDone={() => { setDocs(null); picks().forEach((x) => { x.checked = false; }); setN(0); router.refresh(); }} />}
  </>;
}

export function RestorePanel({ batchId, rows }: { batchId: string; rows: BinRow[] }) {
  const [on, setOn] = useState(new Set<string>()), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [busy, go] = useTransition(), f = useFmt(), router = useRouter();
  const size = new Map<number, number>();
  rows.forEach((r) => size.set(r.group, (size.get(r.group) ?? 0) + 1));
  const toggle = (r: BinRow) => setOn((s) => { const n = new Set(s), add = !n.has(r.docId); rows.filter((x) => x.group === r.group).forEach((x) => (add ? n.add(x.docId) : n.delete(x.docId))); return n; });
  const run = (ids: string[] | null) => {
    if (!window.confirm(tr("{0} वटा कागजात पुनःस्थापना गर्ने?", f.n(ids?.length ?? rows.length)))) return;
    go(async () => {
      const r = await binRestore(batchId, ids);
      if (!r.ok) { setMsg({ ok: false, text: r.error }); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      const text = tr("{0} वटा कागजात पुनःस्थापना भयो।{1}", f.n(r.count), r.renumbered.length ? ` नयाँ नम्बर: ${r.renumbered.join(", ")}` : "");
      if (r.left) { setOn(new Set()); setMsg({ ok: true, text }); router.refresh(); } else router.push(`/recycle-bin?done=${encodeURIComponent(text)}`);
    });
  };
  return (
    <div>
      {msg && <Alert tone={msg.ok ? "green" : "red"}>{msg.text}</Alert>}
      <div className="mb-4 flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => run(null)}><RotateCcw />{tr("सबै पुनःस्थापना (")}{f.n(rows.length)})</Button>
        <Button variant="outline" disabled={busy || !on.size} onClick={() => run([...on])}><RotateCcw />{tr("छानेर पुनःस्थापना")}{on.size > 0 && ` (${f.n(on.size)})`}</Button>
      </div>
      <p className="mb-3 text-muted">{tr("आपसमा जोडिएका कागजात सँगै छानिन्छन् र सँगै फर्किन्छन्। छानेर पुनःस्थापना गर्दा पुरानो नम्बर खाली भए त्यही रहन्छ, नत्र अर्को खाली नम्बर पाउँछ।")}</p>
      <TableWrap><table className={tableClass}>
        <Head first={<th className="w-10"><input type="checkbox" aria-label={tr("सबै छान्नुहोस्")} className="size-4 accent-primary" checked={on.size === rows.length} onChange={(e) => setOn(new Set(e.target.checked ? rows.map((r) => r.docId) : []))} /></th>} />
        <tbody>{rows.map((r) => (
          <tr key={r.docId}><td><input type="checkbox" aria-label={`${r.title} ${r.no ?? ""}`} className="size-4 accent-primary" checked={on.has(r.docId)} onChange={() => toggle(r)} /></td>
            <td>{r.title}{size.get(r.group)! > 1 && <span className="block text-xs text-muted">{tr("समूह")} {f.n(r.group)}</span>}</td><td>{r.no && f.n(r.no)}</td><td className="whitespace-nowrap">{f.date(r.date)}</td><td>{r.description}</td><td className="text-right">{r.amount && f.money(r.amount)}</td></tr>
        ))}</tbody>
      </table></TableWrap>
    </div>
  );
}
