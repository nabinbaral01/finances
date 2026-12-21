import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Printer, Save } from 'lucide-react';
import { BS_MONTHS_NE, toDecimalString, toDevanagariDigits, todayBs } from '@pa/core';
import { api, put } from '../lib/api';
import { useSession } from '../lib/session';
import { BankFields } from './BankFields';
import { BsDateInput } from './BsDateInput';
import { Button, Card, ErrorBox, Field, Input, Select, Spinner, Textarea } from './ui';

export interface LetterRow { id: string; name: string; accountNo: string; bankName: string; bankBranch: string; net: bigint }
interface Letter { refNo: string; dispatchNo: string; dateBs: string; bankName: string; bankBranch: string; subject: string; body: string; only: string; total: boolean; signName: string; signPost: string }

const N = toDevanagariDigits; // an official letter is in Nepali digits whatever the screen shows
/** 48202.00 → ४८२०२, 15500.50 → १५५००.५०: plain figures, as banks are given them. */
export const plain = (v: bigint) => N(toDecimalString(v).replace(/\.00$/, ''));
const bodyFor = (month: string) => `प्रस्तुत विषयमा यस कार्यालयका तपशिलका कर्मचारीहरुको ${month} महिनाको तलब निम्न खातामा निम्नानुसारले जम्मा गरिदिन हुन अनुरोध गर्दछु ।`;

/** तलब जम्मा सम्बन्धमा: the letter asking the bank to pay a month's salaries into each worker's account. */
export function SalaryLetter({ y, m, rows, write }: { y: number; m: number; rows: LetterRow[]; write: boolean }) {
  const { t } = useTranslation();
  const { meta, fy } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['salary', 'letter', y, m], queryFn: () => api<{ saved: Letter | null; last: { m: number; data: Letter } | null }>(`/salary/letter?y=${y}&m=${m}`) });
  const [f, setF] = useState<Letter | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const month = BS_MONTHS_NE[m - 1];

  useEffect(() => setF(null), [y, m]);
  useEffect(() => {
    if (!q.data || f) return;
    if (q.data.saved) return setF(q.data.saved);
    // A new month starts from the last letter: same bank, wording and signatory; its own month, date and dispatch number.
    const last = q.data.last;
    const count = new Map<string, number>();
    for (const r of rows) if (r.bankName) count.set(r.bankName, (count.get(r.bankName) ?? 0) + 1);
    const bankName = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    const start: Letter = {
      refNo: N((fy?.code ?? '').slice(1).replace('/', '।')), dispatchNo: '', dateBs: todayBs(), bankName, bankBranch: rows.find((r) => r.bankName === bankName)?.bankBranch ?? '',
      subject: 'तलब जम्मा सम्बन्धमा ।', body: bodyFor(month), only: '', total: true, signName: meta?.org.officeHeadName ?? '', signPost: meta?.org.officeHeadPost ?? '',
    };
    setF(last ? { ...last.data, refNo: start.refNo, dispatchNo: '', dateBs: start.dateBs, body: last.data.body.replace(BS_MONTHS_NE[last.m - 1], month) } : start);
  }, [q.data, f]); // eslint-disable-line react-hooks/exhaustive-deps

  if (q.error) return <ErrorBox error={q.error} />;
  if (!f) return <Spinner />;
  const set = (p: Partial<Letter>) => (setSaved(false), setF({ ...f, ...p }));
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await put('/salary/letter', { y, m, data: f });
      await qc.invalidateQueries({ queryKey: ['salary', 'letter'] });
      setSaved(true);
      return true;
    } catch (x) {
      setErr(x);
      return false;
    } finally {
      setBusy(false);
    }
  };
  // What is sent to the bank is kept, so the same letter can be printed again.
  const print = async () => {
    if (write && !(await save())) return;
    window.print();
  };
  const wanted = rows.filter((r) => !f.only || r.bankName === f.only);
  const list = wanted.filter((r) => r.accountNo.trim() && r.net > 0n);
  const without = wanted.filter((r) => !r.accountNo.trim() && r.net > 0n);
  const banks = [...new Set(rows.map((r) => r.bankName).filter(Boolean))];
  const date = N(f.dateBs.replace(/\./g, '/'));
  const org = meta?.org;

  return (
    <div className="space-y-4">
      <Card className="no-print grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <BankFields bankName={f.bankName} bankBranch={f.bankBranch} onChange={set} />
        <Field label={t('common.date')}>
          <BsDateInput value={f.dateBs} onChange={(dateBs) => set({ dateBs })} />
        </Field>
        <Field label={t('letter.who')}>
          <Select value={f.only} onChange={(e) => set({ only: e.target.value })}>
            <option value="">{t('letter.everyone')}</option>
            {banks.map((b) => (
              <option key={b} value={b}>
                {t('letter.onlyBank', { bank: b })}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="प.सं.">
          <Input value={f.refNo} onChange={(e) => set({ refNo: e.target.value })} />
        </Field>
        <Field label="च.नं.">
          <Input value={f.dispatchNo} onChange={(e) => set({ dispatchNo: e.target.value })} />
        </Field>
        <Field label={t('letter.signName')}>
          <Input value={f.signName} onChange={(e) => set({ signName: e.target.value })} />
        </Field>
        <Field label={t('letter.signPost')}>
          <Input value={f.signPost} onChange={(e) => set({ signPost: e.target.value })} />
        </Field>
        <Field label={t('letter.subject')} className="sm:col-span-2">
          <Input value={f.subject} onChange={(e) => set({ subject: e.target.value })} />
        </Field>
        <Field label={t('letter.body')} className="sm:col-span-2">
          <Textarea value={f.body} onChange={(e) => set({ body: e.target.value })} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4" checked={f.total} onChange={(e) => set({ total: e.target.checked })} /> {t('letter.showTotal')}
        </label>
        <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-1 lg:col-span-3">
          {saved && <span className="text-sm text-success">✓ {t('letter.saved')}</span>}
          {write && (
            <Button variant="secondary" busy={busy} onClick={save}>
              <Save className="h-4 w-4" /> {t('common.save')}
            </Button>
          )}
          <Button disabled={!list.length} onClick={print}>
            <Printer className="h-4 w-4" /> {t('letter.print')}
          </Button>
        </div>
        {without.length > 0 && <p className="text-sm text-danger sm:col-span-2 lg:col-span-4">{t('letter.noAccount', { names: without.map((r) => r.name).join(', ') })}</p>}
        {!rows.length && <p className="text-sm text-warn sm:col-span-2 lg:col-span-4">{t('letter.noSalary', { month })}</p>}
        <div className="sm:col-span-2 lg:col-span-4">
          <ErrorBox error={err} />
        </div>
      </Card>

      <Card lang="ne" className="print-sheet mx-auto max-w-[900px] px-8 py-8 text-[15px] leading-relaxed sm:px-12 print:text-[13px]">
        {/* Letterhead */}
        <div className="relative min-h-28 border-b-4 border-double border-[#d9485a] pb-2 text-center text-[#cf3346] print:min-h-24">
          {org?.logo && <img src={org.logo} alt="" className="absolute left-0 top-0 h-20 w-20 object-contain" />}
          <div className="text-3xl font-bold leading-tight print:text-[27px]">{org?.nameNe}</div>
          <div className="text-2xl font-bold leading-tight print:text-[21px]">{org?.districtNe}</div>
          <div className="text-right font-semibold">(कोशी प्रदेश, नेपाल)</div>
          <div className="mt-1 flex items-end justify-between text-left text-fg">
            <div className="font-medium">
              <div className={org?.logo ? 'pt-2' : ''}>प.सं. {N(f.refNo)}</div>
              <div>च.नं. {N(f.dispatchNo)}</div>
            </div>
            <div className="font-semibold">मितिः- {date}</div>
          </div>
        </div>

        <div className="mt-5">
          <div>श्री {f.bankName || '....................'}</div>
          {f.bankBranch && <div>{f.bankBranch} {/शाखा\s*$/.test(f.bankBranch) ? '' : 'शाखा'}</div>}
        </div>
        <div className="my-5 text-center font-bold">विषय : {f.subject}</div>
        <p className="whitespace-pre-line text-justify">{N(f.body)}</p>
        <div className="mb-3">निम्न</div>

        <div className="overflow-x-auto">
          <table className="form-table w-full min-w-[640px]">
            <thead>
              <tr>
                <th className="w-12">क्र.सं.</th>
                <th>कर्मचारीहरुको नामावली</th>
                <th>खाता नं.</th>
                <th>तलब</th>
                <th>बैंकको नाम</th>
                <th>शाखा</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r, i) => (
                <tr key={r.id}>
                  <td className="text-center">{N(i + 1 + '')}</td>
                  <td>{r.name}</td>
                  <td className="whitespace-nowrap tabular-nums">{N(r.accountNo)}</td>
                  <td className="num">{plain(r.net)}</td>
                  <td className="text-[0.85em]">{r.bankName}</td>
                  <td className="text-[0.85em]">{r.bankBranch}</td>
                </tr>
              ))}
              {!list.length && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-subtle">—</td>
                </tr>
              )}
            </tbody>
            {f.total && list.length > 0 && (
              <tfoot>
                <tr className="total-row">
                  <td colSpan={3} className="text-right">जम्मा</td>
                  <td className="num">{plain(list.reduce((s, r) => s + r.net, 0n))}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="mt-16 flex break-inside-avoid justify-end">
          <div className="min-w-48 text-center">
            <div className="mb-1 border-t border-dotted border-fg" />
            <div className="font-semibold">{f.signName}</div>
            <div>{f.signPost}</div>
          </div>
        </div>
      </Card>
    </div>
  );
}
