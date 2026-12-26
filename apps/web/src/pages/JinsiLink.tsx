import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FilePlus2, Search, Trash2 } from 'lucide-react';
import { parseAmount, toDecimalString } from '@pa/core';
import { api, post } from '../lib/api';
import { useSession } from '../lib/session';
import { useFmt } from '../lib/prefs';
import { Badge, Button, Card, cx, Empty, ErrorBox, Field, Input, Modal, PageTitle, Spinner, Textarea } from '../components/ui';

type Acc = { code: string; activityNo: string; nameNe: string; nameEn: string } | null;
interface Req {
  id: string; sourceNo: number; orderNo: number | null; dateAd: string; vendorName: string; vendorPan: string; billNo: string; amount: string;
  description: string; expenseCode: string; activityNo: string; vatIncluded: boolean; state: 'PENDING' | 'IN_PROGRESS' | 'PAID' | 'WITHDRAWN';
  voucher: { id: string; status: string; number: number | null } | null; fund: { source: string; nature: string; nameNe: string; nameEn: string } | null; account: Acc;
}
interface Status {
  heads: { fundId: string; accountId: string; approved: string; reserved: string; spent: string; available: string; account: Acc }[];
  reservations: { id: string; fundId: string; sourceNo: number; amount: string; used: string; held: string; status: string; description: string; releasedBy: string | null; releaseReason: string | null; account: Acc }[];
}

const TONE = { PENDING: 'warn', IN_PROGRESS: 'primary', PAID: 'success', WITHDRAWN: 'neutral' } as const;

/**
 * जिन्सी खाता ↔ लेखा. Jinsi does the order, receipt and भुक्तानी सिफारिस; an approved order holds budget (रोक्का).
 * Here the accountant makes the payment voucher from a सिफारिस; that voucher is posted like any other, and only
 * then is budget spent and the bank paid.
 */
export default function JinsiLinkPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<'requests' | 'budget'>(params.get('tab') === 'budget' ? 'budget' : 'requests');
  useEffect(() => setTab(params.get('tab') === 'budget' ? 'budget' : 'requests'), [params]); // a notice can link here with ?tab=budget
  return (
    <div>
      <PageTitle>{t('jinsiLink.title')}</PageTitle>
      <div className="no-print mb-4 flex gap-1 border-b border-border">
        {(['requests', 'budget'] as const).map((k) => (
          <button key={k} onClick={() => setTab(k)} className={cx('-mb-px border-b-2 px-3 py-2 text-sm', tab === k ? 'border-primary font-medium text-primary' : 'border-transparent text-subtle hover:text-fg')}>
            {t(`jinsiLink.tab.${k}`)}
          </button>
        ))}
      </div>
      {tab === 'requests' ? <Requests /> : <BudgetStatus />}
    </div>
  );
}

type Filter = 'ALL' | Req['state'];
const FILTERS: Filter[] = ['ALL', 'PENDING', 'IN_PROGRESS', 'PAID', 'WITHDRAWN'];
/** Only a सिफारिस without a live voucher can be deleted (the server checks again). */
const deletable = (r: Req) => r.state === 'PENDING' || r.state === 'WITHDRAWN';

function Requests() {
  const { t } = useTranslation();
  const { can } = useSession();
  const { money, digits, name } = useFmt();
  const nav = useNavigate();
  const list = useQuery({ queryKey: ['payment-requests'], queryFn: () => api<Req[]>('/payment-requests') });
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [filter, setFilter] = useState<Filter>('ALL');
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const [reason, setReason] = useState('');
  const [delErr, setDelErr] = useState<unknown>(null);
  const [deleting, setDeleting] = useState(false);
  const all = list.data ?? [];
  const words = search.trim().toLowerCase();
  const shown = all.filter(
    (r) =>
      (filter === 'ALL' || r.state === filter) &&
      (!words || [r.sourceNo, r.orderNo ?? '', r.vendorName, r.vendorPan, r.billNo, r.description, r.expenseCode].join(' ').toLowerCase().includes(words)),
  );
  const count = (f: Filter) => (f === 'ALL' ? all.length : all.filter((r) => r.state === f).length);
  const sum = (rows: Req[]) => toDecimalString(rows.reduce((s, r) => s + parseAmount(r.amount), 0n));
  const chosen = all.filter((r) => picked.has(r.id));
  const pickable = shown.filter(deletable);
  const allPicked = pickable.length > 0 && pickable.every((r) => picked.has(r.id));
  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setPicked((s) => { const n = new Set(s); pickable.forEach((r) => (allPicked ? n.delete(r.id) : n.add(r.id))); return n; });
  const doDelete = async () => {
    setDeleting(true);
    setDelErr(null);
    try {
      await post('/payment-requests/delete', { ids: chosen.map((r) => r.id), reason });
      setConfirm(false);
      setReason('');
      setPicked(new Set());
      await list.refetch();
    } catch (e) {
      setDelErr(e);
    } finally {
      setDeleting(false);
    }
  };
  const base = (r: Req) => `/f/${r.fund!.source.toLowerCase()}/${r.fund!.nature.toLowerCase()}`;
  const make = async (r: Req) => {
    setBusy(r.id);
    setErr(null);
    try {
      const v = await post<{ id: string }>(`/payment-requests/${r.id}/voucher`);
      nav(`${base(r)}/vouchers/${v.id}/edit`);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(null);
    }
  };
  if (list.isLoading) return <Spinner />;
  const pending = all.filter((r) => r.state === 'PENDING');
  return (
    <div className="space-y-3">
      <p className="text-sm text-subtle">{t('jinsiLink.requestsHint')}</p>
      <ErrorBox error={err} />
      {!all.length ? (
        <Empty>{t('jinsiLink.noRequests')}</Empty>
      ) : (
        <>
          {pending.length > 0 && (
            <div className="rounded-md border border-warn/40 bg-warn-soft px-3 py-2 text-sm">
              {t('jinsiLink.pendingSummary', { n: digits(pending.length), amount: money(sum(pending)) })}
            </div>
          )}
          <div className="no-print flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1" role="tablist">
              {FILTERS.map((f) => (
                <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
                  className={cx('rounded-full border px-3 py-1 text-sm', filter === f ? 'border-primary bg-primary text-white' : 'border-border text-subtle hover:text-fg')}>
                  {f === 'ALL' ? t('common.all') : t(`jinsiLink.st.${f}`)} <span className="opacity-75">({digits(count(f))})</span>
                </button>
              ))}
            </div>
            <div className="relative ml-auto w-full max-w-xs">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
              <Input className="pl-8" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('jinsiLink.searchHint')} aria-label={t('jinsiLink.searchHint')} />
            </div>
          </div>
          {can.admin && chosen.length > 0 && (
            <div className="no-print flex flex-wrap items-center gap-3 rounded-md border border-border bg-muted/50 px-3 py-2 text-sm">
              <span>{t('jinsiLink.picked', { n: digits(chosen.length), amount: money(sum(chosen)) })}</span>
              <Button size="sm" variant="secondary" className="!border-danger/50 !text-danger hover:!bg-danger-soft" onClick={() => (setConfirm(true), setDelErr(null))}>
                <Trash2 className="h-4 w-4" /> {t('jinsiLink.deletePicked')}
              </Button>
              <button className="text-subtle underline-offset-2 hover:underline" onClick={() => setPicked(new Set())}>{t('jinsiLink.clearPick')}</button>
            </div>
          )}
          {!shown.length ? (
            <Empty />
          ) : (
            <Card className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs text-subtle">
                  <tr>
                    {can.admin && (
                      <th className="w-8 px-3 py-2">
                        <input type="checkbox" className="h-4 w-4 accent-primary" checked={allPicked} disabled={!pickable.length} onChange={toggleAll} aria-label={t('jinsiLink.pickAll')} title={t('jinsiLink.pickAll')} />
                      </th>
                    )}
                    <th className="px-3 py-2">{t('jinsiLink.no')}</th>
                    <th className="px-3 py-2">{t('jinsiLink.vendor')}</th>
                    <th className="px-3 py-2">{t('jinsiLink.head')}</th>
                    <th className="px-3 py-2 text-right">{t('jinsiLink.amount')}</th>
                    <th className="px-3 py-2">{t('jinsiLink.state')}</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id} className={cx('border-t border-border align-top', picked.has(r.id) && 'bg-primary-soft/40')}>
                      {can.admin && (
                        <td className="px-3 py-2">
                          <input type="checkbox" className="h-4 w-4 accent-primary" checked={picked.has(r.id)} disabled={!deletable(r)} onChange={() => toggle(r.id)}
                            aria-label={`${t('jinsiLink.no')} ${r.sourceNo}`} title={deletable(r) ? '' : t('jinsiLink.cannotDelete')} />
                        </td>
                      )}
                      <td className="px-3 py-2">
                        <div className="font-medium">{digits(r.sourceNo)}</div>
                        {r.orderNo && <div className="text-xs text-subtle">{t('jinsiLink.order')} {digits(r.orderNo)}</div>}
                      </td>
                      <td className="px-3 py-2">
                        <div>{r.vendorName}</div>
                        <div className="text-xs text-subtle">{[r.vendorPan && `PAN ${digits(r.vendorPan)}`, r.billNo && `${t('jinsiLink.bill')} ${digits(r.billNo)}`, r.description].filter(Boolean).join(' · ')}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div>{r.fund ? name(r.fund) : ''}</div>
                        <div className="text-xs text-subtle">{r.account ? `${digits(r.account.code)} ${name(r.account)}` : <span className="text-danger">{digits(r.expenseCode)} — {t('jinsiLink.headMissing')}</span>}</div>
                      </td>
                      <td className="px-3 py-2 text-right font-medium">{money(r.amount)}</td>
                      <td className="px-3 py-2">
                        <Badge tone={TONE[r.state]}>{t(`jinsiLink.st.${r.state}`)}</Badge>
                        {r.voucher?.number && <div className="mt-1 text-xs text-subtle">{t('jinsiLink.voucherNo')} {digits(r.voucher.number)}</div>}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {r.state === 'PENDING' && can.write && (
                          <Button size="sm" busy={busy === r.id} disabled={!r.account || !!busy} onClick={() => make(r)}>
                            <FilePlus2 className="h-4 w-4" /> {t('jinsiLink.makeVoucher')}
                          </Button>
                        )}
                        {r.voucher && r.fund && (
                          <Button size="sm" variant="secondary" onClick={() => nav(`${base(r)}/vouchers/${r.voucher!.id}`)}>
                            {t('jinsiLink.openVoucher')}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border font-medium">
                    {can.admin && <td />}
                    <td className="px-3 py-2" colSpan={3}>{t('common.total')} ({digits(shown.length)})</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(sum(shown))}</td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </Card>
          )}
        </>
      )}
      <Modal open={confirm} onClose={() => setConfirm(false)} title={t('jinsiLink.deleteTitle', { n: digits(chosen.length) })}>
        <div className="space-y-4">
          <p className="text-sm text-subtle">{t('jinsiLink.deleteHelp')}</p>
          <ul className="max-h-48 overflow-y-auto rounded-md border border-border px-3 py-2 text-sm">
            {chosen.map((r) => (
              <li key={r.id} className="flex justify-between gap-3">
                <span>{t('jinsiLink.no')} {digits(r.sourceNo)} — {r.vendorName}</span>
                <span className="tabular-nums">{money(r.amount)}</span>
              </li>
            ))}
          </ul>
          <Field label={t('jinsiLink.reason')} required>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder={t('jinsiLink.deleteReasonHint')} />
          </Field>
          <ErrorBox error={delErr} />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setConfirm(false)}>{t('common.cancel')}</Button>
            <Button variant="danger" busy={deleting} disabled={reason.trim().length < 5 || !chosen.length} onClick={doDelete}>
              <Trash2 className="h-4 w-4" /> {t('jinsiLink.deletePicked')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function BudgetStatus() {
  const { t } = useTranslation();
  const { fy, meta, can } = useSession();
  const { money, digits, name } = useFmt();
  const q = useQuery({ queryKey: ['budget-status', fy?.id], queryFn: () => api<Status>(`/budget-status?fy=${fy!.id}`), enabled: !!fy });
  const [release, setRelease] = useState<Status['reservations'][number] | null>(null);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  if (!fy || q.isLoading) return <Spinner />;
  const data = q.data ?? { heads: [], reservations: [] };
  const fundName = (id: string) => name(meta?.funds.find((f) => f.id === id));
  const doRelease = async () => {
    setBusy(true);
    setErr(null);
    try {
      await post(`/budget-reservations/${release!.id}/release`, { reason });
      setRelease(null);
      setReason('');
      await q.refetch();
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };
  const num = (s: string) => <td className={cx('px-3 py-2 text-right tabular-nums', s.startsWith('-') && 'text-danger')}>{money(s)}</td>;
  return (
    <div className="space-y-6">
      <p className="text-sm text-subtle">{t('jinsiLink.budgetHint')}</p>
      {!data.heads.length ? (
        <Empty />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-subtle">
              <tr>
                <th className="px-3 py-2">{t('jinsiLink.fund')}</th>
                <th className="px-3 py-2">{t('jinsiLink.head')}</th>
                <th className="px-3 py-2 text-right">{t('jinsiLink.approved')}</th>
                <th className="px-3 py-2 text-right">{t('jinsiLink.reserved')}</th>
                <th className="px-3 py-2 text-right">{t('jinsiLink.spent')}</th>
                <th className="px-3 py-2 text-right">{t('jinsiLink.available')}</th>
              </tr>
            </thead>
            <tbody>
              {data.heads.map((h) => (
                <tr key={h.fundId + h.accountId} className="border-t border-border">
                  <td className="px-3 py-2">{fundName(h.fundId)}</td>
                  <td className="px-3 py-2">{h.account ? `${digits(h.account.code)} ${name(h.account)}` : ''}</td>
                  {num(h.approved)}
                  {num(h.reserved)}
                  {num(h.spent)}
                  {num(h.available)}
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <div>
        <h2 className="mb-2 font-semibold">{t('jinsiLink.reservations')}</h2>
        {!data.reservations.length ? (
          <Empty />
        ) : (
          <Card className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left text-xs text-subtle">
                <tr>
                  <th className="px-3 py-2">{t('jinsiLink.order')}</th>
                  <th className="px-3 py-2">{t('jinsiLink.head')}</th>
                  <th className="px-3 py-2 text-right">{t('jinsiLink.reserved')}</th>
                  <th className="px-3 py-2 text-right">{t('jinsiLink.used')}</th>
                  <th className="px-3 py-2 text-right">{t('jinsiLink.held')}</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {data.reservations.map((r) => (
                  <tr key={r.id} className="border-t border-border align-top">
                    <td className="px-3 py-2">
                      <div className="font-medium">{digits(r.sourceNo)}</div>
                      <div className="text-xs text-subtle">{digits(r.description)}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div>{fundName(r.fundId)}</div>
                      <div className="text-xs text-subtle">{r.account ? `${digits(r.account.code)} ${name(r.account)}` : ''}</div>
                    </td>
                    {num(r.amount)}
                    {num(r.used)}
                    {num(r.held)}
                    <td className="px-3 py-2 text-right">
                      {r.status === 'OPEN' ? (
                        can.admin && (
                          <Button size="sm" variant="secondary" onClick={() => (setRelease(r), setReason(''), setErr(null))}>
                            {t('jinsiLink.release')}
                          </Button>
                        )
                      ) : (
                        <span className="text-xs text-subtle" title={r.releaseReason ?? ''}>
                          {t('jinsiLink.released')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
      </div>
      <Modal open={!!release} onClose={() => setRelease(null)} title={`${t('jinsiLink.release')} — ${t('jinsiLink.order')} ${release ? digits(release.sourceNo) : ''}`}>
        <div className="space-y-4">
          <p className="text-sm text-subtle">{t('jinsiLink.releaseHint', { amount: release ? money(release.held) : '' })}</p>
          <Field label={t('jinsiLink.reason')} required>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
          </Field>
          <ErrorBox error={err} />
          <div className="flex justify-end">
            <Button busy={busy} disabled={reason.trim().length < 5} onClick={doRelease}>
              {t('jinsiLink.release')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
