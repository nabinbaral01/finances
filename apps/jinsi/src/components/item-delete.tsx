"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteItems, itemDeletePreview, type ItemDeletePlan } from "@/actions";
import { tr } from "@/lib/i18n";
import { useFmt } from "./prefs";
import { Alert, Button, Input, Labeled } from "./ui";

/** Item list rows carry plain checkboxes named "pick" (PickAll / PickRow from ./recycle). */
const picks = () => [...document.querySelectorAll<HTMLInputElement>("input[name=pick]")];

function List({ rows }: { rows: ItemDeletePlan["remove"] }) {
  return <ul className="mb-3 max-h-40 overflow-y-auto rounded-md border border-line px-3 py-2 text-sm">{rows.map((r) => <li key={r.id}><span className="text-muted">{r.code}</span> — {r.name}</li>)}</ul>;
}

/** Shows what will be deleted and what can only be made inactive, then asks for the password. */
function Dialog({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null), f = useFmt();
  const [plan, setPlan] = useState<ItemDeletePlan | null>(null), [error, setError] = useState(""), [password, setPassword] = useState(""), [busy, go] = useTransition();
  const load = async () => { const r = await itemDeletePreview(ids); if (r.ok) setPlan(r.plan); else setError(r.error); };
  useEffect(() => { if (!dlg.current?.open) dlg.current?.showModal(); load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = () => go(async () => {
    setError("");
    const r = await deleteItems(ids, password);
    if (r.ok) onDone(); else setError(r.error);
  });
  return (
    <dialog ref={dlg} onClose={onClose} aria-labelledby="item-del-title" className="no-print m-auto w-[min(40rem,94vw)] rounded-lg border border-line p-5 text-ink backdrop:bg-black/40">
      <form onSubmit={(e) => { e.preventDefault(); if (plan) submit(); }}>
        <h2 id="item-del-title" className="mb-2 text-lg font-semibold">{tr("सामान मेटाउने")}</h2>
        {error && <Alert tone="red">{error}</Alert>}
        {!plan && !error && <p className="py-6 text-muted">{tr("सूची तयार हुँदैछ…")}</p>}
        {plan && <>
          {plan.remove.length > 0 && <><p className="mb-1 font-medium">{tr("{0} वटा सामान सूचीबाट सधैँका लागि मेटिन्छन्:", f.n(plan.remove.length))}</p><List rows={plan.remove} /></>}
          {plan.deactivate.length > 0 && <><p className="mb-1 font-medium">{tr("{0} वटा सामान खाता, कागजात वा रिसाइकल बिनका कागजातमा प्रयोग भएकाले मेटिँदैनन्, निष्क्रिय मात्र हुन्छन्:", f.n(plan.deactivate.length))}</p>
            <p className="mb-1 text-sm text-muted">{tr("निष्क्रिय सामान नयाँ फाराममा देखिँदैन; पुराना खाता र प्रतिवेदन जस्ताको तस्तै रहन्छन्। सामानको पेज खोलेर फेरि सक्रिय गर्न सकिन्छ।")}</p><List rows={plan.deactivate} /></>}
          <Labeled label={tr("तपाईंको पासवर्ड")} required className="mb-3 max-w-xs"><Input type="password" autoComplete="current-password" required autoFocus value={password} onChange={(e) => setPassword(e.target.value)} /></Labeled>
        </>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => dlg.current?.close()}>{tr("बन्द गर्नुहोस्")}</Button>
          <Button type="submit" className="bg-red-700 text-white hover:bg-red-800" disabled={!plan || busy || !password}>{busy ? tr("मेटाउँदैछ…") : tr("मेटाउनुहोस्")}</Button>
        </div>
      </form>
    </dialog>
  );
}

export function DeleteItems() {
  const [n, setN] = useState(0), [ids, setIds] = useState<string[] | null>(null), f = useFmt(), router = useRouter();
  const chosen = () => picks().filter((x) => x.checked).map((x) => x.value);
  useEffect(() => { const h = () => setN(chosen().length); document.addEventListener("picked", h); return () => document.removeEventListener("picked", h); }); // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    {n > 0 && <Button variant="danger" onClick={() => setIds(chosen())}><Trash2 />{f.n(n)}  {tr("छानिएका मेटाउनुहोस्")}</Button>}
    {ids && <Dialog ids={ids} onClose={() => setIds(null)} onDone={() => { setIds(null); picks().forEach((x) => { x.checked = false; }); setN(0); router.refresh(); }} />}
  </>;
}
