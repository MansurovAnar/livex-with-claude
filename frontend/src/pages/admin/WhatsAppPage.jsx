import React, { useEffect, useRef, useState } from 'react';
import {
  getWhatsAppStatus, listWhatsAppMessages, listWhatsAppConsents, setWhatsAppConsent,
  getWhatsAppQueue, pauseWhatsAppQueue, resumeWhatsAppQueue, cancelWhatsAppQueue,
} from '../../api/whatsapp.api';
import { useLanguage } from '../../i18n/LanguageContext';

// LV#114: WhatsApp message log with delivery statuses, and the consent of each number
const MESSAGE_STATUSES = {
  queued: { label: 'In queue', color: '#7c3aed' },
  sending: { label: 'Sending', color: '#2563eb' },
  accepted: { label: 'Accepted', color: '#2563eb' },
  sent: { label: 'Sent', color: '#2563eb' },
  delivered: { label: 'Delivered', color: '#16a34a' },
  read: { label: 'Read', color: '#15803d' },
  failed: { label: 'Failed', color: '#dc2626' },
  not_sent: { label: 'Not sent', color: '#92400e' },
  skipped: { label: 'Skipped', color: '#64748b' },
  cancelled: { label: 'Cancelled', color: '#64748b' },
  received: { label: 'Received', color: '#7e22ce' },
};
const CONSENT_STATUSES = {
  pending: { label: 'Asked', color: '#64748b' },
  opted_in: { label: 'Agreed', color: '#16a34a' },
  opted_out: { label: 'Declined', color: '#dc2626' },
};
const SOURCES = { whatsapp: 'WhatsApp', web_form: 'Website form', admin: 'Admin' };
const PAGE_SIZE = 25;
const QUEUE_REFRESH_MS = 5000;

const fmt = (v) => (v ? new Date(v).toLocaleString() : null);
const dash = <span style={{ color: '#cbd5e1' }}>—</span>;
// 994501234567 → 050 123 45 67
const localPhone = (p) => (/^994\d{9}$/.test(p || '') ? `0${p.slice(3, 5)} ${p.slice(5, 8)} ${p.slice(8, 10)} ${p.slice(10)}` : p);

export default function WhatsAppPage() {
  const { t } = useLanguage();
  const [tab, setTab] = useState('messages');
  const [status, setStatus] = useState(null);

  useEffect(() => { getWhatsAppStatus().then(res => setStatus(res.data.data)).catch(() => {}); }, []);

  return (
    <div>
      <h2 style={{ marginTop: 0 }}>WhatsApp</h2>
      {status && (!status.enabled || !status.configured) && (
        <div className="wrap-text" style={{ background: '#fffbeb', border: '1px solid #fde68a', color: '#92400e', borderRadius: 8, padding: '0.6rem 1rem', marginBottom: '1rem', fontSize: '0.875rem' }}>
          {!status.enabled
            ? t('WhatsApp sending is off on this server: messages are only logged.')
            : t('WhatsApp is not configured on this server (token or phone number id missing).')}
        </div>
      )}
      <div className="wrap-mobile" style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
        {[['messages', 'Messages'], ['consents', 'Consent']].map(([key, label]) => (
          <button key={key} onClick={() => setTab(key)}
            style={{ padding: '0.5rem 1rem', borderRadius: 6, border: '1px solid', borderColor: tab === key ? '#2563eb' : '#e2e8f0', background: tab === key ? '#2563eb' : '#fff', color: tab === key ? '#fff' : '#475569', cursor: 'pointer', fontWeight: 600 }}>
            {t(label)}
          </button>
        ))}
      </div>
      {tab === 'messages' ? <MessagesTab /> : <ConsentsTab />}
    </div>
  );
}

function StatusBadge({ map, value }) {
  const { t } = useLanguage();
  const s = map[value] || { label: value, color: '#64748b' };
  return (
    <span style={{ color: s.color, border: `1px solid ${s.color}`, borderRadius: 12, padding: '0.1rem 0.55rem', fontSize: '0.75rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
      {t(s.label)}
    </span>
  );
}

function Pager({ page, total, onPage }) {
  const { t } = useLanguage();
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const btn = (disabled) => ({ padding: '0.4rem 0.9rem', border: '1px solid #e2e8f0', borderRadius: 6, background: '#f1f5f9', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1, color: '#475569' });
  return (
    <div className="wrap-mobile" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', marginTop: '0.75rem' }}>
      <span style={{ fontSize: '0.85rem', color: '#64748b' }}>{t('Page {p} of {n} · {count} total', { p: page, n: pages, count: total })}</span>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button disabled={page <= 1} onClick={() => onPage(page - 1)} style={btn(page <= 1)}>{t('Prev')}</button>
        <button disabled={page >= pages} onClick={() => onPage(page + 1)} style={btn(page >= pages)}>{t('Next')}</button>
      </div>
    </div>
  );
}

// Loads one page of a list; reloads when the filters change
function useList(fetcher, filters) {
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const key = JSON.stringify(filters);

  // quiet: keep showing the current rows while loading
  const load = (p = page, quiet = false) => {
    if (!quiet) setLoading(true);
    setError('');
    fetcher({ ...filters, page: p, limit: PAGE_SIZE })
      .then(res => { setRows(res.data.data); setTotal(res.data.meta.total); setPage(p); })
      .catch(() => setError('Failed to load'))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(1); }, [key]);
  return { rows, total, page, loading, error, load };
}

// Bulk messages waiting to be sent (LV#116). `onProgress` runs when the number of waiting
// messages changes, so the log below can follow.
function QueuePanel({ onProgress }) {
  const { t, tError } = useLanguage();
  const [queue, setQueue] = useState(null);
  const [busy, setBusy] = useState(false);
  const waitingRef = useRef(null);
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;

  const show = (data) => {
    setQueue(data);
    if (waitingRef.current !== null && waitingRef.current !== data.waiting) onProgressRef.current();
    waitingRef.current = data.waiting;
  };
  useEffect(() => {
    const refresh = () => getWhatsAppQueue().then(res => show(res.data.data)).catch(() => {});
    refresh();
    const timer = setInterval(refresh, QUEUE_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const run = async (action, question) => {
    if (question && !window.confirm(question)) return;
    setBusy(true);
    try {
      const res = await action();
      show(res.data.data);
    } catch (err) {
      window.alert(tError(err, 'Failed to save'));
    } finally {
      setBusy(false);
    }
  };

  if (!queue) return null;
  const hour = (h) => `${String(h).padStart(2, '0')}:00`;
  const hours = { from: hour(queue.send_hours.from), to: hour(queue.send_hours.to) };
  let state;
  if (!queue.enabled) state = { text: t('Sending is off'), color: '#92400e' };
  else if (queue.paused && queue.resume_at) state = { text: t('Slowed down by WhatsApp, continues at {time}', { time: fmt(queue.resume_at) }), color: '#92400e' };
  else if (queue.paused) state = { text: queue.paused_by_name ? t('Paused by {name}', { name: queue.paused_by_name }) : t('Paused because of an error'), color: '#dc2626' };
  else if (!queue.waiting) state = { text: t('Queue is empty'), color: '#64748b' };
  else if (!queue.within_send_hours) state = { text: t('Waiting for the sending hours ({from}–{to}, Baku)', hours), color: '#92400e' };
  else if (queue.sent_24h >= queue.daily_limit) state = { text: t('Daily limit reached, continues when it frees up'), color: '#92400e' };
  else state = { text: t('Sending...'), color: '#16a34a' };

  return (
    <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.75rem 1rem', marginBottom: '1rem' }}>
      <div className="toolbar" style={{ display: 'flex', gap: '0.5rem 1.25rem', alignItems: 'center', flexWrap: 'wrap', fontSize: '0.875rem', color: '#374151' }}>
        <strong>{t('Send queue')}</strong>
        <span className="wrap-text" style={{ color: state.color, fontWeight: 600 }}>{state.text}</span>
        <span>{t('Waiting: {n}', { n: queue.waiting })}</span>
        <span>{t('Numbers in the last 24 hours: {n} / {limit}', { n: queue.sent_24h, limit: queue.daily_limit })}</span>
        <span>{t('Sending hours: {from}–{to} (Baku)', hours)}</span>
        {queue.paused
          ? <button disabled={busy} onClick={() => run(resumeWhatsAppQueue)} style={{ ...primaryBtn, background: '#16a34a' }}>{t('Resume')}</button>
          : <button disabled={busy} onClick={() => run(pauseWhatsAppQueue)} style={secondaryBtn}>{t('Pause')}</button>}
        {queue.waiting > 0 && (
          <button disabled={busy} onClick={() => run(cancelWhatsAppQueue, t('Remove all {n} waiting messages from the queue?', { n: queue.waiting }))}
            style={{ ...secondaryBtn, color: '#dc2626' }}>
            {t('Cancel waiting messages')}
          </button>
        )}
      </div>
      {queue.reason && <div className="wrap-text" style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: '#dc2626' }}>{queue.reason}</div>}
    </div>
  );
}

function MessagesTab() {
  const { t } = useLanguage();
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '', direction: '' });
  const { rows, total, page, loading, error, load } = useList(listWhatsAppMessages, filters);

  return (
    <>
      <QueuePanel onProgress={() => load(page, true)} />
      <div className="toolbar" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '1rem' }}>
        <input value={searchInput} onChange={e => setSearchInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && setFilters(f => ({ ...f, search: searchInput.trim() }))}
          placeholder={t('Search by student, exam or phone...')}
          style={{ ...inputStyle, flex: 1, minWidth: 220 }} />
        <button onClick={() => setFilters(f => ({ ...f, search: searchInput.trim() }))} style={primaryBtn}>{t('Search')}</button>
        <select value={filters.direction} onChange={e => setFilters(f => ({ ...f, direction: e.target.value }))} aria-label={t('Direction')} style={inputStyle}>
          <option value="">{t('Sent and received')}</option>
          <option value="out">{t('Sent by LIVEX')}</option>
          <option value="in">{t('Replies')}</option>
        </select>
        <select value={filters.status} onChange={e => setFilters(f => ({ ...f, status: e.target.value }))} aria-label={t('Status')} style={inputStyle}>
          <option value="">{t('All statuses')}</option>
          {Object.entries(MESSAGE_STATUSES).map(([k, s]) => <option key={k} value={k}>{t(s.label)}</option>)}
        </select>
        <button onClick={() => load(page)} style={secondaryBtn}>{t('Refresh')}</button>
      </div>
      {error && <p style={{ color: '#dc2626' }}>{t(error)}</p>}
      <div className="table-scroll" style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
              {['Time', 'Phone', 'Student', 'Exam', 'Message', 'Status', 'Details', 'Sent By'].map(h => (
                <th key={h} className={['Exam', 'Sent By'].includes(h) ? 'hide-mobile' : undefined} style={th}>{t(h)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} style={emptyCell}>{t('Loading...')}</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} style={emptyCell}>{t('No messages yet.')}</td></tr>
            ) : rows.map(m => (
              <tr key={m.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmt(m.created_at)}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>{localPhone(m.phone)}</td>
                <td className="wrap-text" style={td}>{m.student_name ? `${m.student_name} (${m.student_number})` : dash}</td>
                <td className="hide-mobile wrap-text" style={td}>{m.exam_title || dash}</td>
                <td className="wrap-text" style={{ ...td, minWidth: 140 }}>
                  {m.direction === 'in'
                    ? <span>↩ {m.body}</span>
                    : <code style={{ fontSize: '0.8rem' }}>{m.template}</code>}
                </td>
                <td style={td}>
                  <span title={fmt(m.status_at) || undefined}><StatusBadge map={MESSAGE_STATUSES} value={m.status} /></span>
                </td>
                <td className="wrap-text" style={{ ...td, minWidth: 160, color: m.status === 'failed' ? '#dc2626' : '#475569', fontSize: '0.8rem' }}>{m.error ? t(m.error) : dash}</td>
                <td className="hide-mobile" style={td}>{m.sent_by_name || dash}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={total} onPage={load} />
    </>
  );
}

function ConsentsTab() {
  const { t, tError } = useLanguage();
  const [searchInput, setSearchInput] = useState('');
  const [filters, setFilters] = useState({ search: '', status: '' });
  const { rows, total, page, loading, error, load } = useList(listWhatsAppConsents, filters);
  const [phone, setPhone] = useState('');
  const [savingKey, setSavingKey] = useState(null);

  const change = async (number, value) => {
    const question = value === 'opted_in'
      ? t('Mark {phone} as agreed to WhatsApp messages?', { phone: localPhone(number) })
      : t('Mark {phone} as declined? No WhatsApp messages will be sent to it.', { phone: localPhone(number) });
    if (!window.confirm(question)) return;
    setSavingKey(`${number}:${value}`);
    try {
      await setWhatsAppConsent(number, value);
      if (number === phone.trim()) setPhone('');
      load(page);
    } catch (err) {
      window.alert(tError(err, 'Failed to save'));
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <>
      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.75rem 1rem', marginBottom: '1rem' }}>
        <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#374151', marginBottom: '0.5rem' }}>{t('Set consent by hand')}</div>
        <div className="toolbar" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <input value={phone} onChange={e => setPhone(e.target.value)} placeholder="050 123 45 67" inputMode="tel" style={{ ...inputStyle, width: 200 }} />
          <button disabled={!phone.trim() || savingKey !== null} onClick={() => change(phone.trim(), 'opted_in')} style={{ ...primaryBtn, background: '#16a34a' }}>{t('Mark as agreed')}</button>
          <button disabled={!phone.trim() || savingKey !== null} onClick={() => change(phone.trim(), 'opted_out')} style={{ ...primaryBtn, background: '#dc2626' }}>{t('Mark as declined')}</button>
        </div>
      </div>
      <div className="toolbar" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '1rem' }}>
        <input value={searchInput} onChange={e => setSearchInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && setFilters(f => ({ ...f, search: searchInput.trim() }))}
          placeholder={t('Search by student or phone...')}
          style={{ ...inputStyle, flex: 1, minWidth: 220 }} />
        <button onClick={() => setFilters(f => ({ ...f, search: searchInput.trim() }))} style={primaryBtn}>{t('Search')}</button>
        <select value={filters.status} onChange={e => setFilters(f => ({ ...f, status: e.target.value }))} aria-label={t('Status')} style={inputStyle}>
          <option value="">{t('All statuses')}</option>
          {Object.entries(CONSENT_STATUSES).map(([k, s]) => <option key={k} value={k}>{t(s.label)}</option>)}
        </select>
      </div>
      {error && <p style={{ color: '#dc2626' }}>{t(error)}</p>}
      <div className="table-scroll" style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
              {['Phone', 'Students', 'Status', 'Source', 'Asked At', 'Agreed At', 'Declined At', 'Changed By', ''].map(h => (
                <th key={h} className={['Asked At', 'Changed By'].includes(h) ? 'hide-mobile' : undefined} style={th}>{t(h)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} style={emptyCell}>{t('Loading...')}</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={9} style={emptyCell}>{t('No numbers yet.')}</td></tr>
            ) : rows.map(c => (
              <tr key={c.phone} style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>{localPhone(c.phone)}</td>
                <td className="wrap-text" style={{ ...td, minWidth: 160 }}>{c.students || dash}</td>
                <td style={td}><StatusBadge map={CONSENT_STATUSES} value={c.status} /></td>
                <td style={td}>{t(SOURCES[c.source] || c.source)}</td>
                <td className="hide-mobile" style={{ ...td, whiteSpace: 'nowrap' }}>{fmt(c.requested_at) || dash}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmt(c.opted_in_at) || dash}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmt(c.opted_out_at) || dash}</td>
                <td className="hide-mobile" style={td}>{c.updated_by_name || dash}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>
                  {c.status !== 'opted_in' && (
                    <button disabled={savingKey !== null} onClick={() => change(c.phone, 'opted_in')} style={rowBtn('#16a34a')}>{t('Mark as agreed')}</button>
                  )}
                  {c.status !== 'opted_out' && (
                    <button disabled={savingKey !== null} onClick={() => change(c.phone, 'opted_out')} style={rowBtn('#dc2626')}>{t('Mark as declined')}</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={total} onPage={load} />
    </>
  );
}

const th = { padding: '0.65rem 1rem', textAlign: 'left', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap' };
const td = { padding: '0.65rem 1rem', fontSize: '0.875rem', color: '#1e293b', verticalAlign: 'top' };
const emptyCell = { padding: '2rem', textAlign: 'center', color: '#94a3b8' };
const inputStyle = { padding: '0.5rem 0.75rem', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.9rem', background: '#fff' };
const primaryBtn = { padding: '0.5rem 1rem', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 600 };
const secondaryBtn = { padding: '0.5rem 1rem', background: '#f1f5f9', color: '#475569', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' };
const rowBtn = (color) => ({ background: '#fff', color, border: `1px solid ${color}`, borderRadius: 6, padding: '0.25rem 0.6rem', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600, marginRight: '0.4rem' });
