import React, { useEffect, useState } from 'react';
import { getWhatsAppStatus, listMarketingRecipients, sendMarketing } from '../../api/whatsapp.api';
import { useLanguage } from '../../i18n/LanguageContext';

// Same names as marketingTemplates in backend/src/config/whatsapp.js
const TEMPLATES = [{ value: 'new_year_congrat', label: 'New Year greeting', image: '/whatsapp/new_year_congrat.png' }];
const MAX_PER_REQUEST = 500; // same as the server

// 994501234567 → 050 123 45 67
const localPhone = (p) => `0${p.slice(3, 5)} ${p.slice(5, 8)} ${p.slice(8, 10)} ${p.slice(10)}`;

// Why a number can't get the message (again), or null
const skipReason = (r) => {
  if (r.already_sent) return 'Already sent';
  return ['queued', 'sending'].includes(r.message_status) ? 'Already in the queue' : null;
};
const isFailed = (r) => !skipReason(r) && r.message_status === 'failed';

/**
 * "Marketing over WP" on admin/students (LV#125): choose a message and the numbers that get
 * it, then add them to the queue. Lists only numbers that agreed to WhatsApp messages.
 * `params`: the search and filters of the page.
 */
export default function MarketingModal({ params, onClose }) {
  const { t, tError } = useLanguage();
  const [template, setTemplate] = useState(TEMPLATES[0].value);
  const [rows, setRows] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [counts, setCounts] = useState(null);

  useEffect(() => { getWhatsAppStatus().then(res => setStatus(res.data.data)).catch(() => {}); }, []);
  useEffect(() => {
    let current = true;
    setRows(null);
    setError('');
    listMarketingRecipients({ ...params, template })
      .then(res => {
        if (!current) return;
        setRows(res.data.data);
        // Failed messages are ticked only by hand, some of them may have been delivered
        setSelected(new Set(res.data.data.filter(r => !skipReason(r) && !isFailed(r)).map(r => r.phone)));
      })
      .catch(err => { if (current) { setRows([]); setError(tError(err, 'Failed to load')); } });
    return () => { current = false; };
  }, [template]);

  const allowed = (rows || []).filter(r => !skipReason(r));
  const chosen = allowed.filter(r => selected.has(r.phone));
  const image = TEMPLATES.find(x => x.value === template).image;

  const toggle = (phone) => setSelected(prev => {
    const next = new Set(prev);
    if (!next.delete(phone)) next.add(phone);
    return next;
  });

  const handleSend = async () => {
    setSaving(true);
    setError('');
    const phones = chosen.map(r => r.phone);
    const total = {};
    try {
      for (let i = 0; i < phones.length; i += MAX_PER_REQUEST) {
        const res = await sendMarketing(template, phones.slice(i, i + MAX_PER_REQUEST));
        Object.entries(res.data.data.counts).forEach(([k, n]) => { total[k] = (total[k] || 0) + n; });
      }
      setCounts(total);
    } catch (err) {
      setError(tError(err, 'Failed to send the WhatsApp message'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}
      onClick={e => { if (e.target === e.currentTarget && !saving) onClose(); }}>
      <div className="modal-card" style={{ '--modal-w': '560px', background: '#fff', borderRadius: 12, padding: '1.75rem', width: 'min(560px, calc(100vw - 24px))', maxHeight: '90vh', overflowY: 'auto', boxSizing: 'border-box', boxShadow: '0 8px 32px rgba(0,0,0,0.18)' }}>
        <h3 style={{ margin: '0 0 0.25rem' }}>{t('Marketing over WP')}</h3>
        {counts ? (
          <>
            <p style={{ fontSize: '0.9rem', color: '#374151' }}>
              {t('Added to the queue: {queued} · Not sent: {not_sent} · Skipped: {skipped} · Failed: {failed}', {
                queued: counts.queued || 0, not_sent: counts.not_sent || 0, skipped: counts.skipped || 0, failed: counts.failed || 0,
              })}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button onClick={onClose} style={cancelBtn}>{t('Close')}</button>
            </div>
          </>
        ) : (
          <>
            <p style={{ margin: '0 0 1rem', color: '#64748b', fontSize: '0.875rem' }}>
              {t('Only numbers that agreed to WhatsApp messages, from the students that match the search and filters on the page. Each number gets the message once.')}
            </p>
            {status && !(status.enabled && status.configured) && (
              <p style={{ margin: '0 0 1rem', color: '#92400e', fontSize: '0.875rem' }}>
                {t(status.enabled ? 'WhatsApp is not configured on this server (token or phone number id missing).' : 'WhatsApp sending is off on this server: messages are only logged.')}
              </p>
            )}
            <label style={{ display: 'block', fontWeight: 500, fontSize: '0.875rem', marginBottom: '0.75rem', color: '#374151' }}>
              {t('Message type')}
              <select value={template} disabled={saving} onChange={e => setTemplate(e.target.value)}
                style={{ display: 'block', width: '100%', marginTop: '0.3rem', padding: '0.45rem 0.6rem', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.875rem', background: '#fff' }}>
                {TEMPLATES.map(x => <option key={x.value} value={x.value}>{t(x.label)}</option>)}
              </select>
            </label>
            <img src={image} alt={t('Picture in the message')} style={{ display: 'block', maxWidth: '100%', maxHeight: 140, borderRadius: 8, marginBottom: '1rem' }} />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <button onClick={() => setSelected(new Set(allowed.map(r => r.phone)))} disabled={saving || !allowed.length} style={smallBtn}>{t('Select all')}</button>
              <button onClick={() => setSelected(new Set())} disabled={saving || !chosen.length} style={smallBtn}>{t('Clear selection')}</button>
            </div>
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, maxHeight: '35vh', overflowY: 'auto' }}>
              {!rows && <div style={emptyStyle}>{t('Loading...')}</div>}
              {rows && !rows.length && !error && <div style={emptyStyle}>{t('No students with WhatsApp consent')}</div>}
              {(rows || []).map(r => {
                const reason = skipReason(r);
                return (
                  <label key={r.phone} className="wa-send-row" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.45rem 0.75rem', borderBottom: '1px solid #f1f5f9', cursor: reason ? 'default' : 'pointer', opacity: reason ? 0.65 : 1, fontSize: '0.875rem' }}>
                    <input type="checkbox" checked={!reason && selected.has(r.phone)} disabled={!!reason || saving} onChange={() => toggle(r.phone)} style={{ flexShrink: 0 }} />
                    <span style={{ minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>
                      <span style={{ fontWeight: 600 }}>{r.students}</span>
                      <span style={{ display: 'block', color: '#64748b', fontSize: '0.8rem' }}>{localPhone(r.phone)}</span>
                      {isFailed(r) && <span style={{ display: 'block', color: '#dc2626', fontSize: '0.8rem' }}>{t('Failed')}{r.message_error ? `: ${t(r.message_error)}` : ''}</span>}
                    </span>
                    {reason && <span style={{ color: '#64748b', fontSize: '0.8rem', textAlign: 'right', maxWidth: '45%' }}>{t(reason)}</span>}
                  </label>
                );
              })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.25rem 1rem', margin: '0.75rem 0 1rem', fontSize: '0.875rem', color: '#475569' }}>
              <strong style={{ color: '#15803d' }}>{t('Will receive: {n}', { n: chosen.length })}</strong>
              <span>{t('Not selected: {n}', { n: allowed.length - chosen.length })}</span>
              <span>{t('Skipped: {n}', { n: (rows || []).length - allowed.length })}</span>
            </div>
            {error && <div style={{ marginBottom: '1rem', color: '#dc2626', fontSize: '0.875rem' }}>{error}</div>}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button onClick={onClose} disabled={saving} style={cancelBtn}>{t('Cancel')}</button>
              <button onClick={handleSend} disabled={saving || !chosen.length}
                style={{ padding: '0.5rem 1.5rem', background: chosen.length ? '#16a34a' : '#e2e8f0', color: chosen.length ? '#fff' : '#64748b', border: 'none', borderRadius: 6, cursor: saving || !chosen.length ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1, fontWeight: 600 }}>
                {saving ? t('Saving...') : t('Add to queue ({n})', { n: chosen.length })}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const smallBtn = { padding: '0.3rem 0.75rem', background: '#f1f5f9', color: '#475569', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 };
const cancelBtn = { padding: '0.5rem 1.25rem', background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' };
const emptyStyle = { padding: '0.75rem', fontSize: '0.875rem', color: '#94a3b8' };
