"use client";
import { useRef, useState, useTransition } from "react";
import type { DocType } from "@prisma/client";
import { docAction } from "@/actions";
import type { Action, ActionInput } from "@/lib/services/documents";
import { todayIso } from "@/lib/dates";
import { L, tr } from "@/lib/i18n";
import { BsDate } from "./bs-date";
import { Alert, Button, inputClass } from "./ui";

const TEXT = (): Record<Action, { label: string; variant: "default" | "success" | "danger" | "outline"; needsNote?: boolean; help?: string }> => ({
  store: { label: tr("मौज्दात जाँच"), variant: "default", help: tr("माग गरिएको सामान मौज्दातमा छ कि बजारबाट खरिद गर्नुपर्छ, छान्नुहोस्।") },
  recommend: { label: L.recommend, variant: "default" },
  finance: { label: L.confirmBudget, variant: "default", help: tr("उल्लेखित शीर्षकमा भुक्तानी दिन बजेट बाँकी रहेको पुष्टि हुन्छ।") },
  approve: { label: L.approve, variant: "success", help: tr("स्वीकृत भएपछि कागजात लक हुन्छ र खातामा चढाउनुपर्ने प्रविष्टि स्वतः चढ्छ। त्यसपछि सच्याउन उल्टो प्रविष्टि मात्र गर्न मिल्छ।") },
  return: { label: L.returnDoc, variant: "outline", needsNote: true, help: tr("कागजात मस्यौदामा फर्किन्छ र तयार गर्नेले सच्याउन सक्छ।") },
  cancel: { label: L.cancelDoc, variant: "danger", needsNote: true, help: tr("रद्द भएको कागजातको नम्बर रेकर्डमा रहन्छ, पुनः प्रयोग हुँदैन।") },
  reverse: { label: L.reverse, variant: "danger", needsNote: true, help: tr("मूल प्रविष्टि यथावत् रहन्छ र खातामा उत्तिकै ऋणात्मक प्रविष्टि थपिन्छ।") },
});
const DECISIONS = () => [["BUY", tr("बजारबाट खरिद गर्नुपर्ने")], ["IN_STOCK", tr("मौज्दातमा रहेको")]] as const;

export function DocActions({ type, id, actions }: { type: DocType; id: string; actions: Action[] }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [act, setAct] = useState<Action>("approve");
  const [input, setInput] = useState<ActionInput>({});
  const [error, setError] = useState("");
  const [busy, go] = useTransition();
  const t = TEXT()[act];
  const open = (a: Action) => { setAct(a); setInput(a === "reverse" ? { date: todayIso() } : {}); setError(""); dlg.current?.showModal(); };
  const submit = () => go(async () => {
    const r = await docAction(type, id, act, input);
    if (r.ok) dlg.current?.close(); else setError(r.error);
  });
  return (
    <>
      {actions.map((a) => <Button key={a} variant={TEXT()[a].variant} onClick={() => open(a)}>{TEXT()[a].label}</Button>)}
      <dialog ref={dlg} aria-labelledby="act-title" className="no-print m-auto w-[min(30rem,92vw)] rounded-lg border border-line p-5 text-ink backdrop:bg-black/40">
        <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <h2 id="act-title" className="mb-1 text-lg font-semibold">{t.label}</h2>
          {t.help && <p className="mb-4 text-muted">{t.help}</p>}
          {error && <Alert tone="red">{error}</Alert>}
          {act === "store" && (
            <fieldset className="mb-4 space-y-2">
              <legend className="sr-only">{t.label}</legend>
              {DECISIONS().map(([k, label]) => (
                <label key={k} className="flex items-center gap-2"><input type="radio" name="decision" className="size-4 accent-primary" checked={input.decision === k} onChange={() => setInput({ ...input, decision: k })} />{label}</label>
              ))}
            </fieldset>
          )}
          {act === "reverse" && (
            <div className="mb-3"><span className="mb-1 block text-sm font-medium">{tr("उल्टो प्रविष्टिको मिति *")}</span>
              <BsDate label={tr("उल्टो प्रविष्टिको मिति")} value={input.date} onChange={(date) => setInput((i) => ({ ...i, date }))} /></div>
          )}
          <label className="block">
            <span className="mb-1 block text-sm font-medium">{t.needsNote ? `${L.reason} *` : L.remarks}</span>
            <textarea rows={3} maxLength={500} className={`${inputClass} h-auto py-2`} value={input.note ?? ""} onChange={(e) => setInput({ ...input, note: e.target.value })} />
          </label>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => dlg.current?.close()}>{tr("बन्द गर्नुहोस्")}</Button>
            <Button type="submit" variant={t.variant === "outline" ? "default" : t.variant} disabled={busy}>{t.label}</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
