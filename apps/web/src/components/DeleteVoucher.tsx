import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { api, post } from '../lib/api';
import { useSession } from '../lib/session';
import { useFmt } from '../lib/prefs';
import { Badge, Button, ErrorBox, Field, Input, Modal, Spinner, Textarea } from './ui';

interface Item { id: string; fundId: string; number: number | null; dateBs: string; status: string; narration: string; totalAmount: string }

/**
 * मेटाउनुहोस् (main admin): the voucher, with any voucher that cannot stand without it (tax deposit, reversal,
 * advance ↔ settlement), goes to the recycle bin with the reason. It leaves every book at once, and can be put back
 * from Settings → recycle bin.
 */
export function DeleteVoucher({ id, back, className }: { id: string; back: string; className?: string }) {
  const { t } = useTranslation();
  const { can, meta } = useSession();
  const { digits, money, name } = useFmt();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const list = useQuery({ queryKey: ['delete-preview', id], queryFn: () => api<Item[]>(`/recycle-bin/voucher/${id}`), enabled: open });
  if (!can.admin) return null;
  const close = () => (setOpen(false), setReason(''), setPassword(''), setErr(null));
  const remove = async () => {
    setBusy(true);
    setErr(null);
    try {
      await post(`/recycle-bin/voucher/${id}`, { reason, password });
      await qc.invalidateQueries();
      close();
      nav(back);
    } catch (x) {
      setErr(x);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      {/* Outlined, not filled: a quiet button beside the everyday ones; the dialog asks before anything happens. */}
      <Button type="button" variant="secondary" className={`!border-danger/50 !text-danger hover:!bg-danger-soft ${className ?? ""}`} onClick={() => setOpen(true)}>
        <Trash2 className="h-4 w-4" /> {t('deleteVoucher.button')}
      </Button>
      <Modal open={open} onClose={close} title={t('deleteVoucher.title')} wide>
        <div className="space-y-4">
          <p className="text-sm text-subtle">{t('deleteVoucher.help')}</p>
          {list.error ? <ErrorBox error={list.error} /> : !list.data ? <Spinner /> : (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted text-left text-subtle">
                  <tr>
                    <th className="px-3 py-2">{t('admin.fund')}</th>
                    <th className="whitespace-nowrap px-3 py-2">{t('admin.binNumber')}</th>
                    <th className="px-3 py-2">{t('common.date')}</th>
                    <th className="px-3 py-2">{t('voucher.narration')}</th>
                    <th className="px-3 py-2">{t('common.status')}</th>
                    <th className="px-3 py-2 text-right">{t('common.amount')}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.map((v) => (
                    <tr key={v.id} className="border-t border-border">
                      <td className="px-3 py-2">{name(meta?.funds.find((f) => f.id === v.fundId))}</td>
                      <td className="px-3 py-2">{v.number === null ? '—' : digits(v.number)}</td>
                      <td className="whitespace-nowrap px-3 py-2">{digits(v.dateBs)}</td>
                      <td className="px-3 py-2">{v.narration}</td>
                      <td className="px-3 py-2"><Badge>{t(`status.${v.status}`)}</Badge></td>
                      <td className="px-3 py-2 text-right tabular-nums">{money(v.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {list.data && list.data.length > 1 && <p className="text-sm font-medium text-warn">{t('deleteVoucher.together', { n: digits(list.data.length) })}</p>}
          <Field required label={t('deleteVoucher.reason')} hint={t('deleteVoucher.reasonHint')}>
            <Textarea autoFocus rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <Field required label={t('admin.freshPassword')}>
            <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <ErrorBox error={err} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={close}>
              {t('common.close')}
            </Button>
            <Button type="button" variant="danger" busy={busy} disabled={!list.data || reason.trim().length < 5 || !password} onClick={remove}>
              <Trash2 className="h-4 w-4" /> {t('deleteVoucher.confirm')}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
