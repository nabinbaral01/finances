import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { FilePlus2 } from 'lucide-react';
import { api, post } from '../lib/api';
import { useSession } from '../lib/session';
import { useFmt } from '../lib/prefs';
import { Badge, Button, Card, cx, Empty, ErrorBox, Field, Modal, PageTitle, Spinner, Textarea } from '../components/ui';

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
  const [tab, setTab] = useState<'requests' | 'budget'>('requests');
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

function Requests() {
  const { t } = useTranslation();
  const { can } = useSession();
  const { money, digits, name } = useFmt();
  const nav = useNavigate();
  const list = useQuery({ queryKey: ['payment-requests'], queryFn: () => api<Req[]>('/payment-requests') });
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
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
  const rows = list.data ?? [];
  return (
    <div className="space-y-3">
      <p className="text-sm text-subtle">{t('jinsiLink.requestsHint')}</p>
      <ErrorBox error={err} />
      {!rows.length ? (
        <Empty>{t('jinsiLink.noRequests')}</Empty>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-subtle">
              <tr>
                <th className="px-3 py-2">{t('jinsiLink.no')}</th>
                <th className="px-3 py-2">{t('jinsiLink.vendor')}</th>
                <th className="px-3 py-2">{t('jinsiLink.head')}</th>
                <th className="px-3 py-2 text-right">{t('jinsiLink.amount')}</th>
                <th className="px-3 py-2">{t('jinsiLink.state')}</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border align-top">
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
          </table>
        </Card>
      )}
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
