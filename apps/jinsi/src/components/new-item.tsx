"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import type { ItemType } from "@prisma/client";
import { saveItem } from "@/actions";
import { L, tr } from "@/lib/i18n";
import type { Unit } from "@/lib/units";
import { UnitField } from "./admin-forms";
import { Alert, Button, Input, Labeled } from "./ui";

/** Adds an item to सामान सूची without leaving the form being filled in. Rendered only while open. */
export function NewItemDialog({ name, code, itemType, units, onSaved, onClose }: {
  name: string; code: string; itemType: ItemType; units: Unit[]; onSaved: (item: { id: string; spec: string }) => void; onClose: () => void;
}) {
  const dlg = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState(""), [busy, go] = useTransition();
  useEffect(() => { if (!dlg.current?.open) dlg.current?.showModal(); }, []);
  return (
    <dialog ref={dlg} onClose={onClose} aria-labelledby="new-item-title" className="no-print m-auto w-[min(34rem,92vw)] rounded-lg border border-line p-5 text-ink backdrop:bg-black/40">
      <form onSubmit={(e) => {
        e.preventDefault();
        const v = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        go(async () => {
          const r = await saveItem(null, { ...v, type: itemType, active: true });
          if (r.ok) onSaved({ id: r.id!, spec: v.spec.trim() }); else setError(r.error);
        });
      }}>
        <h2 id="new-item-title" className="text-lg font-semibold">{tr("नयाँ सामान थप्नुहोस्")}</h2>
        <p className="mb-4 text-muted">{L.type}: {itemType === "CONSUMABLE" ? L.kharcha : L.khapne}{tr("। यो सामान सूचीमा पनि थपिन्छ।")}</p>
        {error && <Alert tone="red">{error}</Alert>}
        <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-2">
          <Labeled label={L.itemName} required className="sm:col-span-2"><Input name="name" required maxLength={200} defaultValue={name} autoFocus /></Labeled>
          <Labeled label={L.code} required><Input name="code" required maxLength={50} defaultValue={code} /></Labeled>
          <UnitField initial="" units={units} />
          <Labeled label={L.spec} className="sm:col-span-2"><Input name="spec" maxLength={300} /></Labeled>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => dlg.current?.close()}>{tr("बन्द गर्नुहोस्")}</Button>
          <Button type="submit" disabled={busy}>{L.save}</Button>
        </div>
      </form>
    </dialog>
  );
}
