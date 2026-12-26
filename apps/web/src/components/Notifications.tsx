import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Inbox } from 'lucide-react';
import { adToBs } from '@pa/core';
import { api, post } from '../lib/api';
import { useFmt } from '../lib/prefs';
import { cx } from './ui';

interface Notice { id: string; kind: string; data: Record<string, string | number | null>; refId: string; createdAt: string }

/**
 * Inbox in the top bar: notices from Jinsi Khata (a भुक्तानी सिफारिस arrived or was withdrawn, a खरिद आदेश held or
 * freed budget), with the unread count. Checks every minute; opening the list marks them read for this user.
 */
export function NotificationBell() {
  const { t } = useTranslation();
  const { paisa, digits } = useFmt();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ unread: number; items: Notice[] }>('/notifications'), refetchInterval: 60_000 });
  const [open, setOpen] = useState(false);
  const [fresh, setFresh] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  const unread = q.data?.unread ?? 0;
  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) setFresh(unread);
    if (next && unread) {
      await post('/notifications/seen').catch(() => undefined);
      qc.setQueryData(['notifications'], (d: { unread: number; items: Notice[] } | undefined) => (d ? { ...d, unread: 0 } : d));
    }
  };
  const text = (n: Notice) => {
    const d = n.data;
    const amount = d.amount != null ? paisa(BigInt(String(d.amount))) : '';
    return t(`notif.${n.kind}`, { no: digits(String(d.no ?? '')), order: d.order != null ? digits(String(d.order)) : '', vendor: d.vendor ?? '', amount, head: d.head ? digits(String(d.head)) : '', reason: d.reason ?? '', defaultValue: n.kind });
  };
  const items = q.data?.items ?? [];
  return (
    <div ref={box} className="relative">
      <button onClick={toggle} title={t('notif.title')} aria-label={t('notif.title')} aria-expanded={open} className="relative grid h-8 w-8 place-items-center rounded-md border border-border hover:bg-muted">
        <Inbox className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 grid min-w-[1.25rem] place-items-center rounded-full bg-danger px-1 text-[11px] font-semibold leading-5 text-white">{unread > 9 ? '9+' : digits(String(unread))}</span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 w-[min(24rem,92vw)] rounded-md border border-border bg-surface text-left shadow-lg">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <span className="text-sm font-semibold">{t('notif.title')}</span>
            <Link to="/jinsi-link" onClick={() => setOpen(false)} className="text-xs text-primary hover:underline">{t('notif.all')}</Link>
          </div>
          {!items.length ? (
            <p className="px-3 py-6 text-center text-sm text-subtle">{t('notif.none')}</p>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {items.map((n, i) => (
                <li key={n.id} className={cx('border-b border-border text-sm last:border-0', i < fresh && 'bg-primary-soft/50')}>
                  <Link to={n.kind.startsWith('PO_') ? '/jinsi-link?tab=budget' : '/jinsi-link'} onClick={() => setOpen(false)} className="block px-3 py-2 hover:bg-muted">
                    <span className="block">{text(n)}</span>
                    <span className="mt-0.5 block text-xs text-subtle">{digits(adToBs(n.createdAt.slice(0, 10)))} {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
