import { ReactNode, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Printer } from 'lucide-react';
import { parseAmount } from '@pa/core';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { useFmt } from '../lib/prefs';
import type { Money, Nature } from '../lib/types';
import { FundCrumb, useFund } from '../components/Layout';
import { Button, Card, cx, ErrorBox, PageTitle, Spinner } from '../components/ui';
import { logPrint, PrintFooter, range, RangeFilter, ReportHeader } from './Reports';

interface Item { accountId: string; kind: string; nameNe: string; nameEn: string; amount: Money }
interface Data {
  opening: { bank: Money; cash: Money };
  income: Item[];
  otherReceipts: Item[];
  expenses: { nature: Nature; items: Item[]; total: Money }[];
  expenseTotal: Money;
  otherPayments: Item[];
  closing: { bank: Money; cash: Money };
  totalReceipts: Money;
  totalPayments: Money;
  budgets: { nature: Nature; amount: Money }[];
}
interface Line { sn?: number; text: ReactNode; amount?: Money; strong?: boolean }

/** प्राप्ति तथा भुक्तानी हिसाब: the office's two-sided sheet for आन्तरिक or अनुदान, made from the vouchers. */
export function ReceiptsPayments() {
  const { t } = useTranslation();
  const { fund } = useFund();
  const { fy, meta } = useSession();
  const { digits, money, paisa, name } = useFmt();
  const [scope, setScope] = useState<'BOTH' | Nature>('BOTH');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const src = fund.source;
  const q = useQuery({
    queryKey: ['receipts-payments', src, scope, fy?.id, from, to],
    queryFn: () => api<Data>(`/reports/receipts-payments/${src}?fy=${fy!.id}${scope === 'BOTH' ? '' : `&nature=${scope}`}${range(from, to)}`),
    enabled: !!fy,
  });
  const d = q.data;
  const zero = (m: Money) => parseAmount(m) === 0n;
  const other = (i: Item) => (i.kind === 'TDS_PAYABLE' || i.kind === 'ADVANCE' ? t(`rp.${i.kind}_${d!.otherReceipts.includes(i) ? 'in' : 'out'}`) : name(i));

  const left: Line[] = [];
  const right: Line[] = [];
  if (d) {
    const add = (side: Line[], text: ReactNode, amount: Money) => side.push({ sn: side.filter((l) => l.sn).length + 1, text, amount });
    add(left, t('rp.opening'), d.opening.bank);
    if (!zero(d.opening.cash)) add(left, t('rp.openingCash'), d.opening.cash);
    for (const i of d.income) add(left, name(i), i.amount);
    for (const i of d.otherReceipts) add(left, other(i), i.amount);

    for (const g of d.expenses) {
      right.push({ text: t(`rp.${g.nature}`), strong: true });
      g.items.forEach((i, k) => right.push({ sn: k + 1, text: name(i), amount: i.amount }));
      right.push({ text: t(`rp.${g.nature}_total`), amount: g.total, strong: true });
    }
    if (d.expenses.length > 1) right.push({ text: t('rp.expenseTotal'), amount: d.expenseTotal, strong: true });
    for (const i of d.otherPayments) right.push({ text: other(i), amount: i.amount });
    right.push({ text: t('rp.closing'), amount: d.closing.bank, strong: true });
    if (!zero(d.closing.cash)) right.push({ text: t('rp.closingCash'), amount: d.closing.cash, strong: true });
  }
  const balanced = d && d.totalReceipts === d.totalPayments;
  const cells = (l?: Line) => (
    <>
      <td className="text-center">{l?.sn ? digits(l.sn) : ''}</td>
      <td className={cx(l?.strong && 'font-semibold')}>{l?.text}</td>
      <td className={cx('num', l?.strong && 'font-semibold')}>{l?.amount === undefined ? '' : money(l.amount)}</td>
    </>
  );
  return (
    <div>
      <FundCrumb page={t('nav.reports')} />
      <PageTitle
        actions={
          <Button variant="secondary" onClick={() => logPrint('ReceiptsPayments', src)}>
            <Printer className="h-4 w-4" /> {t('common.print')}
          </Button>
        }
      >
        {t('rp.title')}
      </PageTitle>
      <div className="no-print mb-4 flex flex-wrap gap-1 rounded-lg bg-muted p-1 sm:w-fit">
        {(['BOTH', 'RECURRENT', 'CAPITAL'] as const).map((s) => (
          <button key={s} type="button" onClick={() => setScope(s)} className={cx('rounded-md px-4 py-2 text-sm font-medium', scope === s ? 'bg-surface shadow-sm' : 'text-subtle')}>
            {t(`nav.${src}`)} — {s === 'BOTH' ? t('cashBook.merged') : t(`nav.${s}`)}
          </button>
        ))}
      </div>
      <RangeFilter from={from} to={to} setFrom={setFrom} setTo={setTo} />
      {q.error ? <ErrorBox error={q.error} /> : !d ? <Spinner /> : (
        <Card className="print-sheet p-4">
          <ReportHeader title={t('rp.title')} sub={from || to ? `${digits(from || fy!.startBs)} – ${digits(to || fy!.endBs)}` : undefined} />
          <div className="mb-2 font-semibold">
            {t(`nav.${src}`)} {t('rp.side')} {scope !== 'BOTH' && `(${t(`nav.${scope}`)})`}
          </div>
          <div className="overflow-x-auto">
            <table className="form-table w-full min-w-[820px]">
              <thead>
                <tr>
                  <th colSpan={3}>{t('rp.receipts')}</th>
                  <th colSpan={3}>{t('rp.payments')}</th>
                </tr>
                <tr>
                  {[0, 1].map((k) => [
                    <th key={`s${k}`} className="w-12">{t('rp.sn')}</th>,
                    <th key={`d${k}`}>{t('rp.particulars')}</th>,
                    <th key={`a${k}`} className="w-40">{t('rp.amount')}</th>,
                  ])}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: Math.max(left.length, right.length) }).map((_, i) => (
                  <tr key={i}>
                    {cells(left[i])}
                    {cells(right[i])}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="total-row text-base print:text-[12px]">
                  <td />
                  <td>{t('rp.totalReceipts')}</td>
                  <td className="num">{money(d.totalReceipts)}</td>
                  <td />
                  <td>{t('rp.totalPayments')}</td>
                  <td className="num">{money(d.totalPayments)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div className={cx('no-print mt-2 text-sm font-medium', balanced ? 'text-success' : 'text-danger')}>{balanced ? `✓ ${t('rp.balanced')}` : t('rp.notBalanced')}</div>
          <div className="mt-5 space-y-1 font-medium">
            {d.budgets.map((b) => (
              <div key={b.nature}>{t('rp.budget', { fy: digits(fy!.code), source: t(`nav.${src}`), nature: t(`rp.${b.nature}`), amount: money(b.amount) })}</div>
            ))}
            {d.budgets.length > 1 && <div>{t('rp.budgetTotal', { fy: digits(fy!.code), amount: paisa(d.budgets.reduce((s, b) => s + parseAmount(b.amount), 0n)) })}</div>}
          </div>
          <div className="mt-14 grid break-inside-avoid grid-cols-2 gap-16 text-center">
            {([[meta?.org.accountsHeadPost || t('cashBook.accountsHead'), meta?.org.accountsHeadName], [meta?.org.officeHeadPost || t('cashBook.officeHead'), meta?.org.officeHeadName]] as const).map(([post, who], i) => (
              <div key={i} className="border-t border-fg/60 pt-1">
                <div className="font-semibold">{post}</div>
                <div>{who}</div>
              </div>
            ))}
          </div>
          <PrintFooter />
        </Card>
      )}
    </div>
  );
}
