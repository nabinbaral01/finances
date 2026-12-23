"use client";
import { useEffect, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { adToBs, adToBsParts, BS_MONTHS, bsToAd, dateOf, daysInBsMonth, todayIso } from "@/lib/dates";
import { toLatin } from "@/lib/format";
import { cn } from "@/lib/utils";
import { inputClass } from "./ui";
import { useFmt } from "./prefs";
import { tr } from "@/lib/i18n";

const DAYS = ["आ", "सो", "मं", "बु", "बि", "शु", "श"]; // Nepali calendar: weekday letters stay Nepali

/** BS date box: type २०८३-०९-०२ (or 2083-9-2) or pick from the calendar. Value is an AD ISO string. */
export function BsDate({ value, onChange, name, required, className, label }: { value?: string | null; onChange?: (iso: string) => void; name?: string; required?: boolean; className?: string; label?: string }) {
  const f = useFmt();
  const [iso, setIso] = useState(value?.slice(0, 10) ?? "");
  const [text, setText] = useState(() => f.n(adToBs(value)));
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(() => adToBsParts(value || todayIso()));
  useEffect(() => { setIso(value?.slice(0, 10) ?? ""); setText(f.n(adToBs(value))); }, [value, f]);

  const set = (v: string) => { setIso(v); setText(f.n(adToBs(v))); onChange?.(v); };
  const commit = () => {
    if (!text.trim()) return set("");
    const [y, m, d] = toLatin(text).split(/[-/.]/).map(Number);
    const ad = bsToAd(y, m, d);
    if (ad) set(ad); else setText(f.n(adToBs(iso)));
  };
  const move = (n: number) => setView((v) => { const t = v.y * 12 + v.m - 1 + n; return { ...v, y: Math.min(2089, Math.max(2000, Math.floor(t / 12))), m: (t % 12) + 1 }; });
  const first = bsToAd(view.y, view.m, 1)!;
  const sel = iso ? adToBsParts(iso) : null, now = adToBsParts(todayIso());
  return (
    <Popover.Root open={open} onOpenChange={(o) => { setOpen(o); if (o) setView(adToBsParts(iso || todayIso())); }}>
      <div className={cn("relative", className)}>
        <input className={cn(inputClass, "pr-8")} value={text} required={required} aria-label={label} placeholder={tr("साल-महिना-गते")} inputMode="numeric"
          onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }} />
        {name && <input type="hidden" name={name} value={iso} />}
        <Popover.Trigger type="button" tabIndex={-1} aria-label={tr("पात्रो खोल्नुहोस्")} className="absolute right-1 top-1 grid size-7 place-items-center rounded text-muted hover:bg-canvas"><CalendarDays className="size-4" /></Popover.Trigger>
      </div>
      <Popover.Portal>
        <Popover.Content align="start" sideOffset={4} className="z-50 w-72 rounded-md border border-line bg-white p-3 shadow-lg">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => move(-1)} aria-label={tr("अघिल्लो महिना")} className="rounded p-1 hover:bg-canvas"><ChevronLeft className="size-4" /></button>
            <span className="font-medium">{BS_MONTHS[view.m - 1]} {f.n(view.y)}</span>
            <button type="button" onClick={() => move(1)} aria-label={tr("अर्को महिना")} className="rounded p-1 hover:bg-canvas"><ChevronRight className="size-4" /></button>
          </div>
          <div className="grid grid-cols-7 text-center text-sm">
            {DAYS.map((d) => <span key={d} className="py-1 text-muted">{d}</span>)}
            {Array.from({ length: dateOf(first).getUTCDay() }, (_, i) => <span key={`b${i}`} />)}
            {Array.from({ length: daysInBsMonth(view.y, view.m) }, (_, i) => i + 1).map((d) => {
              const is = (p: typeof now | null) => p?.y === view.y && p.m === view.m && p.d === d;
              return <button key={d} type="button" onClick={() => { set(bsToAd(view.y, view.m, d)!); setOpen(false); }}
                className={cn("rounded py-1 hover:bg-primary-soft", is(now) && "font-bold text-primary", is(sel) && "bg-primary text-white hover:bg-primary")}>{f.n(d)}</button>;
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
