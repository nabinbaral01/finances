"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, X } from "lucide-react";
import { deleteBheti, saveBheti } from "@/actions";
import { tr } from "@/lib/i18n";
import type { BhetiInput, BhetiLine } from "@/lib/bheti";
import { BsDate } from "./bs-date";
import { Alert, Button, Input, Labeled, TableWrap, tableClass } from "./ui";


const DateField = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => (
  <div><span className="mb-1 block text-sm font-medium">{label}<span className="text-red-700"> *</span></span><BsDate label={label} value={value} onChange={onChange} required /></div>
);

export function BhetiForm({ id, initial }: { id: string | null; initial: BhetiInput }) {
  const router = useRouter(), [busy, go] = useTransition();
  const [v, setV] = useState(initial), [error, setError] = useState("");
  const put = (p: Partial<BhetiInput>) => setV((x) => ({ ...x, ...p }));
  const line = (i: number, p: Partial<BhetiLine>) => put({ lines: v.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const submit = () => go(async () => {
    setError("");
    const r = await saveBheti(id, v);
    if (r.ok) router.push(`/bheti/${r.id}`); else setError(r.error);
  });
  return (
    <form className="max-w-5xl space-y-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {error && <Alert tone="red">{error}</Alert>}
      <section>
        <h2 className="mb-2 font-semibold">{tr("भण्डारण अवधि")}</h2>
        <p className="mb-3 text-sm text-muted">{tr("भेटी तथा सुन चाँदी प्रहरी चौकीमा जम्मा गरी भण्डारण गरिएको अवधि।")}</p>
        <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-3">
          <DateField label={tr("मिति देखि")} value={v.fromDate} onChange={(x) => put({ fromDate: x })} />
          <DateField label={tr("मिति सम्म")} value={v.toDate} onChange={(x) => put({ toDate: x })} />
          <DateField label={tr("भरपाई मिति (इति संवत)")} value={v.date} onChange={(x) => put({ date: x })} />
        </div>
      </section>
      <section className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
        <Labeled label={tr("बुझाउने प्रहरीको नाम")} required><Input required maxLength={200} value={v.policeName} onChange={(e) => put({ policeName: e.target.value })} placeholder={tr("जस्तै: प्र.ह. ...")} /></Labeled>
        <Labeled label={tr("बुझिलिने कर्मचारीको नाम")} required><Input required maxLength={200} value={v.staffName} onChange={(e) => put({ staffName: e.target.value })} /></Labeled>
      </section>
      <section>
        <h2 className="mb-2 font-semibold">{tr("बुझेको विवरण")}</h2>
        <TableWrap><table className={tableClass}>
          <thead><tr><th className="w-12">{tr("सि.नं.")}</th><th>{tr("विवरण")}</th><th>{tr("संख्या")}</th><th>{tr("कैफियत")}</th><th className="w-10" /></tr></thead>
          <tbody>{v.lines.map((l, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td><Input aria-label={tr("विवरण {0}", i + 1)} maxLength={200} value={l.description} onChange={(e) => line(i, { description: e.target.value })} /></td>
              <td><Input aria-label={tr("संख्या {0}", i + 1)} maxLength={200} value={l.quantity} onChange={(e) => line(i, { quantity: e.target.value })} placeholder={tr("जस्तै: ५ बोरा")} /></td>
              <td><Input aria-label={tr("कैफियत {0}", i + 1)} maxLength={300} value={l.remarks} onChange={(e) => line(i, { remarks: e.target.value })} /></td>
              <td><button type="button" className="grid size-8 place-items-center rounded text-muted hover:bg-canvas hover:text-red-700 disabled:opacity-30" disabled={v.lines.length < 2} aria-label={tr("पङ्क्ति हटाउनुहोस्")} onClick={() => put({ lines: v.lines.filter((_, j) => j !== i) })}><X className="size-4" /></button></td>
            </tr>
          ))}</tbody>
        </table></TableWrap>
        <Button variant="outline" className="mt-2" disabled={v.lines.length >= 30} onClick={() => put({ lines: [...v.lines, { description: "", quantity: "", remarks: "" }] })}><Plus />{tr("पङ्क्ति थप्नुहोस्")}</Button>
      </section>
      <Labeled label={tr("टिप्पणी (छापिँदैन)")}><textarea className="min-h-20 w-full rounded-md border border-line bg-white p-2.5 focus-visible:border-primary" maxLength={1000} value={v.note} onChange={(e) => put({ note: e.target.value })} /></Labeled>
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>{busy ? tr("सुरक्षित हुँदैछ…") : tr("सुरक्षित गर्नुहोस्")}</Button>
        <Button variant="outline" onClick={() => router.back()}>{tr("रद्द गर्नुहोस्")}</Button>
      </div>
    </form>
  );
}

/** Admin only: asks for the password, then removes the receipt (the audit log keeps a copy). */
export function DeleteBheti({ id, label }: { id: string; label: string }) {
  const router = useRouter(), dlg = useRef<HTMLDialogElement>(null), [busy, go] = useTransition();
  const [open, setOpen] = useState(false), [password, setPassword] = useState(""), [error, setError] = useState("");
  useEffect(() => { if (open && !dlg.current?.open) dlg.current?.showModal(); }, [open]);
  const submit = () => go(async () => {
    setError("");
    const r = await deleteBheti(id, password);
    if (r.ok) { dlg.current?.close(); router.push("/bheti"); } else setError(r.error);
  });
  return <>
    <Button variant="danger" onClick={() => { setPassword(""); setError(""); setOpen(true); }}><Trash2 />{tr("मेटाउनुहोस्")}</Button>
    {open && <dialog ref={dlg} onClose={() => setOpen(false)} aria-labelledby="bheti-del-title" className="no-print m-auto w-[min(32rem,94vw)] rounded-lg border border-line p-5 text-ink backdrop:bg-black/40">
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <h2 id="bheti-del-title" className="mb-2 text-lg font-semibold">{tr("भरपाई मेटाउने")}</h2>
        <p className="mb-3">{tr("{0} सधैँका लागि मेटिन्छ। फिर्ता ल्याउन मिल्दैन।", label)}</p>
        {error && <Alert tone="red">{error}</Alert>}
        <Labeled label={tr("तपाईंको पासवर्ड")} required className="mb-3 max-w-xs"><Input type="password" autoComplete="current-password" required autoFocus value={password} onChange={(e) => setPassword(e.target.value)} /></Labeled>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => dlg.current?.close()}>{tr("बन्द गर्नुहोस्")}</Button>
          <Button type="submit" className="bg-red-700 text-white hover:bg-red-800" disabled={busy || !password}>{busy ? tr("मेटाउँदैछ…") : tr("मेटाउनुहोस्")}</Button>
        </div>
      </form>
    </dialog>}
  </>;
}
