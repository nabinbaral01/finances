"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { ItemType } from "@prisma/client";
import { addUnit, assignAssets, changePassword, closeYear, deleteUnit, saveInspection, saveItem, saveOffice, saveUser, startInspection, type Result } from "@/actions";
import { toLatin } from "@/lib/format";
import { L } from "@/lib/i18n";
import { D } from "@/lib/ledger/math";
import { isUnitName, type Unit as UnitRow } from "@/lib/units";
import { BsDate } from "./bs-date";
import { Combo } from "./combo";
import { useFmt } from "./prefs";
import { Alert, Button, Input, Labeled, Select, TableWrap, tableClass } from "./ui";

/** Shared save state: one pending flag, one message. */
function useSave() {
  const [msg, setMsg] = useState<Result | null>(null);
  const [busy, go] = useTransition();
  const run = (fn: () => Promise<Result>, done?: (id?: string) => void) => go(async () => {
    const r = await fn();
    setMsg(r);
    if (r.ok) done?.(r.id);
  });
  const note = msg && (msg.ok ? <Alert tone="green">सुरक्षित भयो।</Alert> : <Alert tone="red">{msg.error}</Alert>);
  return { run, busy, note };
}
const values = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
const Check = ({ name, label, on }: { name: string; label: string; on: boolean }) => <label className="flex items-center gap-2 self-end pb-2"><input type="checkbox" name={name} defaultChecked={on} className="size-4 accent-primary" />{label}</label>;
const grid = "grid gap-x-4 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-3";
const TYPES = { CONSUMABLE: L.kharcha, NON_CONSUMABLE: L.khapne };

const OTHER = "अन्य";
export function UnitField({ initial, units }: { initial: string; units: UnitRow[] }) {
  const [pick, setPick] = useState(!initial || units.some(([u]) => u === initial) ? initial : OTHER);
  const [own, setOwn] = useState(pick === OTHER ? initial : "");
  const [error, setError] = useState("");
  const other = pick === OTHER;
  const options = [...units.map(([id, sub]) => ({ id, label: id, sub })), { id: OTHER, label: OTHER, sub: "other — एक पटकका लागि आफैं लेख्नुहोस्", fixed: true }];
  const add = async (name: string) => { const r = await addUnit(name); setError(r.ok ? "" : r.error); if (r.ok) setPick(name); return r.ok; };
  const remove = async (name: string) => {
    if (!window.confirm(`"${name}" एकाइ सूचीबाट हटाउने? यो एकाइ भएका पुराना सामानमा असर पर्दैन।`)) return;
    const r = await deleteUnit(name);
    setError(r.ok ? "" : r.error);
    if (r.ok && pick === name) setPick("");
  };
  return (
    <div>
      <span className="mb-1 block text-sm font-medium">{L.unit}<span className="text-red-700"> *</span></span>
      <Combo label={L.unit} placeholder="एकाइ छान्नुहोस्…" hint="एकाइ खोज्नुहोस् वा नयाँ लेख्नुहोस्" options={options} value={pick} onChange={setPick} canAdd={isUnitName} onAdd={add} addLabel="नयाँ एकाइ थप्नुहोस्" onDelete={remove} />
      {other && <Input className="mt-2" aria-label="अन्य एकाइ" placeholder="एकाइको नाम लेख्नुहोस्" required maxLength={50} value={own} onChange={(e) => setOwn(e.target.value)}
        pattern={own === initial ? undefined : ".*[^0-9०-९.,\\s].*"} title="एकाइको नाम लेख्नुहोस्, सङ्ख्या मात्र होइन" />}
      <input type="hidden" name="unit" value={other ? own : pick} />
      {error && <p role="alert" className="mt-1 text-sm text-red-700">{error}</p>}
    </div>
  );
}

export function ItemForm({ item, categories, units }: { item: any; categories: string[]; units: UnitRow[] }) {
  const { run, busy, note } = useSave(), router = useRouter();
  return (
    <form onSubmit={(e) => { const v = values(e); run(() => saveItem(item?.id ?? null, { ...v, reorderLevel: toLatin(v.reorderLevel), active: v.active === "on" }), () => router.push("/items")); }}>
      {note}
      <div className={grid}>
        <Labeled label={L.code} required><Input name="code" required defaultValue={item?.code} /></Labeled>
        <Labeled label={L.itemName} required><Input name="name" required defaultValue={item?.name} /></Labeled>
        <Labeled label={L.type} required><Select name="type" options={TYPES} defaultValue={item?.type ?? "CONSUMABLE"} /></Labeled>
        <UnitField initial={item?.unit ?? ""} units={units} />
        <Labeled label={L.spec}><Input name="spec" defaultValue={item?.spec ?? ""} /></Labeled>
        <Labeled label={L.category}><Input name="category" defaultValue={item?.category ?? ""} list="cats" /></Labeled>
        <Labeled label="न्यूनतम मौज्दात" hint="बाँकी यति वा यसभन्दा कम भएमा सूचना देखिन्छ"><Input name="reorderLevel" inputMode="decimal" defaultValue={item?.reorderLevel ?? ""} /></Labeled>
        <Check name="active" label="प्रयोगमा छ" on={item?.active ?? true} />
      </div>
      <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
      <Button type="submit" className="mt-6" disabled={busy}>{L.save}</Button>
    </form>
  );
}

export function UserForm({ user }: { user: any }) {
  const { run, busy, note } = useSave(), router = useRouter();
  return (
    <form onSubmit={(e) => { const v = values(e); run(() => saveUser(user?.id ?? null, { ...v, active: v.active === "on" }), () => router.push("/users")); }}>
      {note}
      <div className={grid}>
        <Labeled label={L.name} required><Input name="name" required defaultValue={user?.name} /></Labeled>
        <Labeled label={L.email} required><Input name="email" type="email" required defaultValue={user?.email} autoComplete="off" /></Labeled>
        <Labeled label="भूमिका" required><Select name="role" options={L.roles} defaultValue={user?.role ?? "REQUESTER"} /></Labeled>
        <Labeled label={L.post}><Input name="post" defaultValue={user?.post ?? ""} /></Labeled>
        <Labeled label={L.department}><Input name="department" defaultValue={user?.department ?? ""} /></Labeled>
        <Labeled label={user ? "नयाँ पासवर्ड" : L.password} required={!user} hint={user ? "नबदल्ने भए खाली छोड्नुहोस्" : "कम्तीमा १० अक्षर"}><Input name="password" type="password" required={!user} autoComplete="new-password" /></Labeled>
        <Check name="active" label="सक्रिय" on={user?.active ?? true} />
      </div>
      <Button type="submit" className="mt-6" disabled={busy}>{L.save}</Button>
    </form>
  );
}

export function PasswordForm() {
  const { run, busy, note } = useSave();
  return (
    <form className="max-w-sm space-y-4" onSubmit={(e) => { const form = e.currentTarget, v = values(e); run(() => changePassword(v.current, v.next), () => form.reset()); }}>
      {note}
      <Labeled label="हालको पासवर्ड" required><Input name="current" type="password" required autoComplete="current-password" /></Labeled>
      <Labeled label="नयाँ पासवर्ड" required hint="कम्तीमा १० अक्षर"><Input name="next" type="password" required minLength={10} autoComplete="new-password" /></Labeled>
      <Button type="submit" disabled={busy}>{L.save}</Button>
    </form>
  );
}

export function OfficeForm({ office, formNumbers }: { office: any; formNumbers: [key: string, label: string, value: string][] }) {
  const { run, busy, note } = useSave();
  const [logo, setLogo] = useState<string | null>(office.logo);
  return (
    <form onSubmit={(e) => {
      const v = values(e);
      run(() => saveOffice({ ...v, logo, vatRate: toLatin(v.vatRate), includeVatInCost: v.includeVatInCost === "yes", formNumbers: Object.fromEntries(formNumbers.map(([k]) => [k, v[`no_${k}`] ?? ""])) }), () => window.scrollTo({ top: 0, behavior: "smooth" }));
    }}>
      {note}
      <h2 className="mb-3 text-lg font-semibold">कार्यालय</h2>
      <div className={grid}>
        <Labeled label="कार्यालयको नाम" required><Input name="name" required defaultValue={office.name} /></Labeled>
        <Labeled label="तह"><Select name="level" options={L.levels} defaultValue={office.level} /></Labeled>
        <Labeled label="मन्त्रालय / विभाग"><Input name="ministry" defaultValue={office.ministry ?? ""} /></Labeled>
        <Labeled label="कार्यालय कोड नं." required><Input name="code" required defaultValue={office.code} /></Labeled>
        <Labeled label={L.address}><Input name="address" defaultValue={office.address ?? ""} /></Labeled>
        <Labeled label={L.pan}><Input name="pan" defaultValue={office.pan ?? ""} /></Labeled>
        <Labeled label={L.phone}><Input name="phone" defaultValue={office.phone ?? ""} /></Labeled>
        <div>
          <Labeled label="छाप / लोगो" hint="PNG, JPG वा WebP, ३०० KB भन्दा सानो"><input type="file" accept="image/png,image/jpeg,image/webp" className="block w-full text-sm" onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const r = new FileReader();
            r.onload = () => setLogo(String(r.result));
            r.readAsDataURL(file);
          }} /></Labeled>
          {logo && <div className="mt-2 flex items-center gap-3"><img src={logo} alt="हालको छाप" className="h-14 object-contain" /><Button size="sm" variant="outline" onClick={() => setLogo(null)}>{L.removeRow}</Button></div>}
        </div>
      </div>
      <h2 className="mb-1 mt-8 text-lg font-semibold">लेखा नीति</h2>
      <p className="mb-3 text-muted">परिवर्तन गरेपछि स्वीकृत हुने कागजातमा मात्र लागू हुन्छ। निकासा दरको विधि आर्थिक वर्षको सुरुमा, कारोबार हुनुअघि मात्र बदल्न मिल्छ।</p>
      <div className={grid}>
        <Labeled label="मू.अ.क. परल मूल्यमा" hint="कार्यालयले मू.अ.क. फिर्ता दाबी गर्न सक्ने भए मात्र ‘नसमेट्ने’ छान्नुहोस्"><Select name="includeVatInCost" options={{ yes: "समेट्ने", no: "नसमेट्ने" }} defaultValue={office.includeVatInCost ? "yes" : "no"} /></Labeled>
        <Labeled label="निकासा दरको विधि"><Select name="issueMethod" options={L.issueMethods} defaultValue={office.issueMethod} /></Labeled>
        <Labeled label="मू.अ.क. दर (%)"><Input name="vatRate" inputMode="decimal" defaultValue={office.vatRate} /></Labeled>
      </div>
      <h2 className="mb-1 mt-8 text-lg font-semibold">म.ले.प. फाराम नं.</h2>
      <p className="mb-3 text-muted">प्रिन्टको दायाँ माथि देखिने नम्बर। खाली छोडे देखिँदैन।</p>
      <div className="grid gap-x-4 gap-y-3.5 sm:grid-cols-3 lg:grid-cols-5">{formNumbers.map(([k, label, v]) => <Labeled key={k} label={label}><Input name={`no_${k}`} defaultValue={v} /></Labeled>)}</div>
      <Button type="submit" className="mt-6" disabled={busy}>{L.save}</Button>
    </form>
  );
}

export function CloseYear({ label, ended, pending }: { label: string; ended: boolean; pending: { title: string; no: number }[] }) {
  const { run, busy, note } = useSave(), f = useFmt();
  const ready = ended && !pending.length;
  return (
    <div>
      {note}
      <p className="mb-3 max-w-2xl text-muted">बन्द गरेपछि आ.व. {label} मा कुनै प्रविष्टि गर्न मिल्दैन। हरेक सामानको बाँकी परिमाण, दर र रकम नयाँ आर्थिक वर्षको पहिलो पङ्क्तिमा सर्छ। यो काम उल्टाउन मिल्दैन।</p>
      <ul className="mb-4 space-y-1">
        <li>{ended ? "✓" : "✗"} असार मसान्त सकिएको {!ended && "— अझै बाँकी छ"}</li>
        <li>{pending.length ? "✗" : "✓"} सबै कागजात टुङ्गिएको {pending.length > 0 && `— ${f.n(pending.length)} बाँकी: ${pending.slice(0, 6).map((p) => `${p.title} ${f.n(p.no)}`).join(", ")}`}</li>
      </ul>
      <Button variant="danger" disabled={!ready || busy} onClick={() => { if (window.confirm(`आ.व. ${label} बन्द गर्ने? यो काम उल्टाउन मिल्दैन।`)) run(closeYear); }}>आ.व. {label} बन्द गर्नुहोस्</Button>
    </div>
  );
}

export type Unit = { id: string; idNo: string; name: string; itemId: string; model: string | null; holder: string | null; department: string | null; location: string | null; condition: string };
/** Give units to an employee, take them back, or record a new location/condition. */
export function CustodyForm({ units, preset, initial, requisitionId, back }: { units: Unit[]; preset: string[]; initial: Partial<Unit> & { date: string }; requisitionId?: string; back: string }) {
  const { run, busy, note } = useSave(), router = useRouter(), f = useFmt();
  const [picked, setPicked] = useState(new Set(preset)), [date, setDate] = useState(initial.date);
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  return (
    <form onSubmit={(e) => { const v = values(e); run(() => assignAssets([...picked], { ...v, date, requisitionId }), () => router.push(back)); }}>
      {note}
      {units.length > 1 && (
        <TableWrap><table className={tableClass}><thead><tr><th className="w-10" /><th>{L.idNo}</th><th>{L.itemName}</th><th>{L.model}</th><th>{L.condition}</th></tr></thead>
          <tbody>{units.map((u) => <tr key={u.id}><td><input type="checkbox" aria-label={u.idNo} className="size-4 accent-primary" checked={picked.has(u.id)} onChange={() => toggle(u.id)} /></td><td>{u.idNo}</td><td>{u.name}</td><td>{u.model}</td><td>{L.conditions[u.condition as "WORKING"]}</td></tr>)}</tbody></table></TableWrap>
      )}
      {units.length > 1 && <p className="my-3 text-muted">{f.n(picked.size)} छानिएको</p>}
      <div className={grid}>
        <Labeled label={L.holder} required={!!requisitionId} hint={requisitionId ? undefined : "स्टोरमा फिर्ता लिएको भए खाली छोड्नुहोस्"}><Input name="holder" required={!!requisitionId} defaultValue={initial.holder ?? ""} /></Labeled>
        <Labeled label={L.department}><Input name="department" defaultValue={initial.department ?? ""} /></Labeled>
        <Labeled label={L.location}><Input name="location" defaultValue={initial.location ?? ""} /></Labeled>
        <Labeled label={L.condition}><Select name="condition" options={L.conditions} defaultValue={initial.condition ?? "WORKING"} /></Labeled>
        <div><span className="mb-1 block text-sm font-medium">{L.date} *</span><BsDate label={L.date} value={date} onChange={setDate} /></div>
        <Labeled label={L.remarks}><Input name="remarks" /></Labeled>
      </div>
      <Button type="submit" className="mt-5" disabled={busy || !picked.size}>{L.save}</Button>
    </form>
  );
}

export function NewInspection({ today }: { today: string }) {
  const { run, busy, note } = useSave(), router = useRouter();
  const [type, setType] = useState<ItemType>("CONSUMABLE"), [date, setDate] = useState(today);
  return (
    <div className="mb-6">{note}
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(() => startInspection(type, date), (id) => router.push(`/inspection/${id}`)); }}>
        <Labeled label={L.type} className="w-44"><Select options={TYPES} value={type} onChange={(e) => setType(e.target.value as ItemType)} /></Labeled>
        <div className="w-44"><span className="mb-1 block text-sm font-medium">निरीक्षण मिति</span><BsDate label="निरीक्षण मिति" value={date} onChange={setDate} /></div>
        <Button type="submit" disabled={busy}>निरीक्षण सुरु गर्नुहोस्</Button>
      </form>
    </div>
  );
}

export type CountRow = { id: string; code: string; name: string; idNo: string | null; unit: string; ledgerQty: string; countedQty: string; condition: string | null; remarks: string };
export function CountForm({ id, initial }: { id: string; initial: CountRow[] }) {
  const { run, busy, note } = useSave(), f = useFmt();
  const [rows, setRows] = useState(initial);
  const put = (rid: string, p: Partial<CountRow>) => setRows((rs) => rs.map((r) => (r.id === rid ? { ...r, ...p } : r)));
  const save = (final: boolean) => run(() => saveInspection(id, rows.map(({ id, countedQty, condition, remarks }) => ({ id, countedQty, condition, remarks })), final));
  const diff = (r: CountRow) => (/^\d+(\.\d+)?$/.test(r.countedQty) ? D(r.countedQty).minus(D(r.ledgerQty)) : null);
  return (
    <div className="no-print mb-6">{note}
      <TableWrap><table className={tableClass}>
        <thead><tr><th>{L.code}</th><th>{L.itemName}</th><th>{L.idNo}</th><th className="text-right">खाता अनुसार</th><th>भौतिक परिमाण</th><th className="text-right">फरक</th><th>{L.condition}</th><th>{L.remarks}</th></tr></thead>
        <tbody>{rows.map((r) => { const d = diff(r); return (
          <tr key={r.id}><td>{r.code}</td><td>{r.name}</td><td>{r.idNo}</td><td className="text-right">{f.qty(r.ledgerQty)} {r.unit}</td>
            <td><Input aria-label={`भौतिक परिमाण ${r.name} ${r.idNo ?? ""}`} className="w-28 text-right" inputMode="decimal" value={r.countedQty} onChange={(e) => put(r.id, { countedQty: toLatin(e.target.value) })} /></td>
            <td className={`text-right ${d && !d.isZero() ? "font-semibold text-red-700" : ""}`}>{d && f.qty(d)}</td>
            <td><Select aria-label={`${L.condition} ${r.name}`} className="w-36" blank="—" options={L.conditions} value={r.condition ?? ""} onChange={(e) => put(r.id, { condition: e.target.value || null })} /></td>
            <td><Input aria-label={`${L.remarks} ${r.name}`} className="min-w-36" value={r.remarks} onChange={(e) => put(r.id, { remarks: e.target.value })} /></td></tr>
        ); })}</tbody>
      </table></TableWrap>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => setRows((rs) => rs.map((r) => (r.countedQty ? r : { ...r, countedQty: String(Number(r.ledgerQty)) })))}>खाली पङ्क्तिमा खाता बमोजिम भर्नुहोस्</Button>
        <Button disabled={busy} onClick={() => save(false)}>{L.save}</Button>
        <Button variant="success" disabled={busy} onClick={() => { if (window.confirm("निरीक्षण अन्तिम गर्ने? त्यसपछि बदल्न मिल्दैन।")) save(true); }}>अन्तिम गर्नुहोस्</Button>
      </div>
    </div>
  );
}
