import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Printer, Wallet } from 'lucide-react';
import { parseAmount } from '@pa/core';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { useFmt } from '../lib/prefs';
import type { Account, Money } from '../lib/types';
import { CONTINGENCY_CODE, usesContingency } from '../components/Contingency';
import type { HeadName } from '../components/HeadNames';
import { FundCrumb, useFund } from '../components/Layout';
import { Button, Card, cx, ErrorBox, PageTitle, Spinner } from '../components/ui';
import { logPrint, PrintFooter, range, RangeFilter, ReportHeader } from './Reports';

interface Entry { lineId: string; voucherId: string; number: number; dateBs: string; chequeNo: string; heads: HeadName[]; narration: string; debit: Money; credit: Money; balance: Money }
interface Data { ledgers: { opening: Money; entries: Entry[]; totals: { debit: Money; credit: Money }; closing: Money }[] }

/**
 * कन्टिन्जेन्सी खाता (सहायक खाता), as the office keeps it: डेबिट is what was kept back from each work, क्रेडिट what was
 * spent, बाँकी what is left to spend. In the double-entry books the same money is a liability, so there the sides are
 * the other way round; only the presentation is turned here, the figures are the ledger's own.
 */
export function ContingencyLedger() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { fund, base } = useFund();
  const { fy, can } = useSession();
  const { digits, money, paisa, name } = useFmt();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const accounts = useQuery({ queryKey: ['accounts'], queryFn: () => api<Account[]>('/accounts') });
  const acc = accounts.data?.find((a) => a.code === CONTINGENCY_CODE);
  const q = useQuery({
    queryKey: ['general-ledger', fund.id, 'contingency', acc?.id, fy?.id, from, to],
    queryFn: () => api<Data>(`/reports/general-ledger/${fund.id}?fy=${fy!.id}&account=${acc!.id}${range(from, to)}`),
    enabled: !!fy && !!acc,
  });
  if (!usesContingency(fund)) return <Navigate to={base} replace />;
  if (accounts.error || q.error) return <ErrorBox error={accounts.error ?? q.error} />;
  if (!accounts.data || (acc && !q.data)) return <Spinner />;
  const d = q.data?.ledgers[0];
  const left = (m?: Money) => -parseAmount(m ?? '0'); // DR − CR in the books → what is left here
  const blank = (m: Money) => (parseAmount(m) === 0n ? '' : money(m));
  const opening = left(d?.opening);
  const closing = left(d?.closing);
  const kept = d?.totals.credit ?? '0';
  const spent = d?.totals.debit ?? '0';
  return (
    <div>
      <FundCrumb page={t('nav.contingency')} />
      <PageTitle
        actions={
          <>
            {can.write && acc && (
              <Button onClick={() => nav(`${base}/vouchers/new?mode=CONTINGENCY`)}>
                <Wallet className="h-4 w-4" /> {t('contingency.spend')}
              </Button>
            )}
            <Button variant="secondary" onClick={() => logPrint('ContingencyLedger', fund.id)}>
              <Printer className="h-4 w-4" /> {t('common.print')}
            </Button>
          </>
        }
      >
        {t('nav.contingency')} — {name(fund)}
      </PageTitle>
      <RangeFilter from={from} to={to} setFrom={setFrom} setTo={setTo} />
      <div className="no-print mb-4 grid gap-3 sm:grid-cols-3">
        {([[t('contingency.kept'), parseAmount(kept), ''], [t('contingency.spent'), parseAmount(spent), ''], [t('contingency.left'), closing, closing < 0n ? 'text-danger' : 'text-success']] as const).map(([k, v, c]) => (
          <Card key={k} className="p-4">
            <div className="text-sm text-subtle">{k}</div>
            <div className={cx('text-lg font-semibold tabular-nums', c)}>रु. {paisa(v)}</div>
          </Card>
        ))}
      </div>
      <Card className="print-sheet landscape p-4">
        <ReportHeader title={t('contingency.subsidiary')} sub={from || to ? `${digits(from || fy!.startBs)} – ${digits(to || fy!.endBs)}` : undefined} />
        <div className="mb-2 font-semibold">{t('contingency.accountName')}</div>
        <div className="overflow-x-auto">
          <table className="form-table w-full min-w-[1000px]">
            <thead>
              <tr>
                <th className="w-12">{t('rp.sn')}</th>
                <th>{t('common.date')}</th>
                <th>{t('contingency.voucherNo')}</th>
                <th>{t('contingency.reference')}</th>
                <th>{t('contingency.particulars')}</th>
                <th className="w-32">{t('cashBook.debit')}</th>
                <th className="w-32">{t('cashBook.credit')}</th>
                <th className="w-32">{t('cashBook.balance')}</th>
                <th className="w-28">{t('contingency.remarks')}</th>
              </tr>
            </thead>
            <tbody>
              {opening !== 0n && (
                <tr className="font-semibold">
                  <td />
                  <td className="whitespace-nowrap">{digits(from || fy!.startBs)}</td>
                  <td colSpan={2} />
                  <td>{t(from ? 'contingency.before' : 'contingency.opening')}</td>
                  <td className="num">{opening > 0n ? paisa(opening) : ''}</td>
                  <td className="num">{opening < 0n ? paisa(-opening) : ''}</td>
                  <td className="num">{paisa(opening)}</td>
                  <td />
                </tr>
              )}
              {(d?.entries ?? []).map((e, i) => {
                const isKept = parseAmount(e.credit) > 0n;
                const works = e.heads.map((h) => name(h)).join(', ');
                return (
                  <tr key={e.lineId}>
                    <td className="text-center">{digits(i + 1)}</td>
                    <td className="whitespace-nowrap">{digits(e.dateBs)}</td>
                    <td className="text-center">
                      <Link className="text-primary hover:underline print:text-inherit" to={`${base}/vouchers/${e.voucherId}`}>
                        {digits(e.number)}
                      </Link>
                    </td>
                    <td>{digits(e.chequeNo)}</td>
                    {/* Money kept back is named by its work; money spent by what it was spent on. */}
                    <td title={e.narration}>{digits(isKept ? works || e.narration : e.narration)}</td>
                    <td className="num">{blank(e.credit)}</td>
                    <td className="num">{blank(e.debit)}</td>
                    <td className="num font-medium">{paisa(left(e.balance))}</td>
                    <td />
                  </tr>
                );
              })}
              {!d?.entries.length && (
                <tr>
                  <td colSpan={9} className="py-6 text-center text-subtle">
                    {t('contingency.empty')}
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="total-row">
                <td colSpan={5}>{t('common.total')}</td>
                <td className="num">{paisa(parseAmount(kept) + (opening > 0n ? opening : 0n))}</td>
                <td className="num">{paisa(parseAmount(spent) + (opening < 0n ? -opening : 0n))}</td>
                <td className="num">{paisa(closing)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        <PrintFooter />
      </Card>
    </div>
  );
}
