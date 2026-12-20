import type { Office } from "@prisma/client";
import { formNo } from "@/lib/docs/config";
import type { Fmt } from "@/lib/format";
import { NE } from "@/lib/i18n";

export type Person = { name: string; post: string | null } | null | undefined;

/** A4 page with the common header of every म.ले.प. form. */
export function Sheet({ office, formKey, title, orientation, children, stamp }: {
  office: Office; formKey: string; title: string; orientation: "portrait" | "landscape"; children: React.ReactNode; stamp?: string | null;
}) {
  const no = formNo(office, formKey);
  return (
    <div className="sheet-scroll overflow-x-auto rounded-md border border-line bg-canvas p-3 sm:p-5">
      <style>{`@page { size: A4 ${orientation}; margin: 10mm; }`}</style>
      <article className={`sheet ${orientation} relative`} lang="ne">
        {stamp && <div aria-hidden className="pointer-events-none absolute left-1/2 top-24 -translate-x-1/2 -rotate-12 border-4 border-red-700 px-6 py-1 text-3xl font-bold text-red-700 opacity-35">{stamp}</div>}
        <header className="mb-3 grid grid-cols-[1fr_2fr_1fr] items-start">
          {office.logo
            ? <img src={office.logo} alt="कार्यालयको छाप" className="h-20 w-fit max-w-32 object-contain" />
            : <div className="w-28 border border-neutral-400 px-2 py-2 text-center text-[10px] leading-4">नेपाल सरकार/<br />प्रदेश सरकार/<br />स्थानीय सरकारको छाप</div>}
          <div className="text-center font-semibold leading-6">
            <p>{NE.levels[office.level]}</p>
            {office.ministry && <p>{office.ministry}</p>}
            <p className="text-[14px]">{office.name}</p>
            <p>कार्यालय कोड नं.: {office.code}</p>
            <h2 className="mt-2 text-[16px]">{title}</h2>
          </div>
          <p className="text-right">{no && <>म.ले.प. फाराम नं. {no}</>}</p>
        </header>
        {children}
      </article>
    </div>
  );
}

export const KV = ({ k, children }: { k: string; children?: React.ReactNode }) => <p><span className="font-semibold">{k}:</span> {children}</p>;

/** Signature block: the dotted line stays for the pen; name, post and date come from the workflow. */
export function Sign({ label, who, date, fmt, name, children }: { label: string; who?: Person; date?: Date | string | null; fmt: Fmt; name?: string | null; children?: React.ReactNode }) {
  return (
    <div className="avoid leading-6">
      <p className="font-semibold">{label}:……………</p>
      <p>नाम: {who?.name ?? name}</p>
      <p>पद: {who?.post}</p>
      <p>मिति: {who || name ? fmt.date(date) : ""}</p>
      {children}
    </div>
  );
}
export const fill = <T,>(rows: T[], min = 5): (T | null)[] => [...rows, ...Array(Math.max(0, min - rows.length)).fill(null)];
export const Idx = ({ cells, f }: { cells: string[]; f: Fmt }) => <tr className="idx">{cells.map((c, i) => <td key={i}>{f.n(c)}</td>)}</tr>;
export const Blank = ({ n }: { n: number }) => <tr>{Array.from({ length: n }, (_, i) => <td key={i} />)}</tr>;
