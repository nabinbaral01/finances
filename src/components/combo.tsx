"use client";
import { useMemo, useRef, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { ChevronsUpDown, Plus, Trash2 } from "lucide-react";
import { toLatin } from "@/lib/format";
import { cn } from "@/lib/utils";
import { inputClass } from "./ui";

export type Option = { id: string; label: string; sub?: string; fixed?: boolean };
const norm = (s: string) => toLatin(s).toLowerCase();

/**
 * Searchable dropdown with full keyboard support: type, ↑/↓, Enter.
 * With onAdd, a search that names nothing in the list can be added to it; with onDelete, each option (unless fixed) gets a bin.
 */
export function Combo({ options, value, onChange, label, placeholder = "छान्नुहोस्…", hint = "नाम वा सङ्केत नं. खोज्नुहोस्", canAdd, onAdd, onDelete }: { options: Option[]; value: string; onChange: (id: string) => void; label: string; placeholder?: string;
  hint?: string; canAdd?: (name: string) => boolean; onAdd?: (name: string) => Promise<boolean>; onDelete?: (id: string) => void }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(""), [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const cur = options.find((o) => o.id === value);
  const shown = useMemo(() => options.filter((o) => norm(`${o.label} ${o.sub ?? ""}`).includes(norm(q.trim()))).slice(0, 80), [options, q]);
  const pick = (o?: Option) => { if (o) { onChange(o.id); setOpen(false); } };
  const name = q.trim().replace(/\s+/g, " "), [busy, setBusy] = useState(false);
  const addable = !!onAdd && !!name && (canAdd?.(name) ?? true) && !options.some((o) => norm(o.label) === norm(name));
  const add = async () => { if (busy) return; setBusy(true); const ok = await onAdd!(name).finally(() => setBusy(false)); if (ok) setOpen(false); };
  const step = (n: number) => { const i = Math.max(0, Math.min(shown.length - 1, at + n)); setAt(i); list.current?.children[i]?.scrollIntoView({ block: "nearest" }); };
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); setQ(""); setAt(0); }}>
      <Popover.Trigger type="button" aria-label={label} className={cn(inputClass, "flex items-center justify-between gap-1 text-left")}>
        <span className={cn("truncate", !cur && "text-slate-500")}>{cur?.label ?? placeholder}</span><ChevronsUpDown className="size-3.5 shrink-0 text-muted" aria-hidden />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={4} className="z-50 w-80 rounded-md border border-line bg-white p-2 shadow-lg">
          <input autoFocus value={q} aria-label="खोज्नुहोस्" placeholder={hint} className={inputClass} role="combobox" aria-expanded aria-controls="combo-list"
            onChange={(e) => { setQ(e.target.value); setAt(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); step(1); } else if (e.key === "ArrowUp") { e.preventDefault(); step(-1); }
              else if (e.key === "Enter") { e.preventDefault(); if (!shown.length && addable) add(); else pick(shown[at]); }
            }} />
          <div ref={list} id="combo-list" role="listbox" className="mt-1 max-h-64 overflow-y-auto">
            {shown.map((o, i) => (
              <div key={o.id} role="presentation" className={cn("flex items-center rounded", i === at && "bg-primary-soft")} onMouseEnter={() => setAt(i)}>
              <button type="button" role="option" aria-selected={i === at} tabIndex={-1} onClick={() => pick(o)} className="block min-w-0 flex-1 rounded px-2 py-1.5 text-left">
                <span className="block">{o.label}</span>{o.sub && <span className="block text-xs text-muted">{o.sub}</span>}
              </button>
              {onDelete && !o.fixed && <button type="button" aria-label={`${o.label} हटाउनुहोस्`} title="सूचीबाट हटाउनुहोस्" onClick={() => onDelete(o.id)} className="mr-1 grid size-8 shrink-0 place-items-center rounded text-muted hover:bg-red-50 hover:text-red-700"><Trash2 className="size-4" aria-hidden /></button>}
              </div>
            ))}
            {!shown.length && !addable && <p className="px-2 py-3 text-sm text-muted">केही भेटिएन।</p>}
          </div>
          {addable && <button type="button" disabled={busy} onClick={add} className="mt-1 flex w-full items-center gap-2 rounded border-t border-line px-2 py-2 text-left font-medium text-primary hover:bg-primary-soft"><Plus className="size-4 shrink-0" aria-hidden /><span className="truncate">“{name}” थप्नुहोस्</span></button>}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
