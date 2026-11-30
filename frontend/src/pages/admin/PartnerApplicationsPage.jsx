import React, { useEffect, useState } from 'react';
import { listPartnerApplications, markPartnerApplicationContacted } from '../../api/partnerApplications.api';
import { notifyPartnerApplicationsChanged } from '../../hooks/useNewPartnerApplications';
import { useLanguage } from '../../i18n/LanguageContext';

// "Become Partner" applications sent from the landing page form (LV#35). "Contacted" moves an
// application to the expandable "Contacted Partner applications" section.
const fmtDateTime = v => (v ? new Date(v).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const fullName = a => [a.first_name, a.last_name, a.father_name].filter(Boolean).join(' ');
const whatsappUrl = mobile => `https://wa.me/994${String(mobile).replace(/^0/, '')}`;

// Same options as the landing page form
const HEARD_FROM_LABELS = {
  friend: 'A friend told me',
  booklet: 'Booklet',
  hedef_call: 'Call from Hədəf',
  social_media: 'Social media',
  my_child: 'My child',
};

export default function PartnerApplicationsPage() {
  const { t, tError } = useLanguage();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [contactedOpen, setContactedOpen] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = () => {
    setLoading(true);
    listPartnerApplications()
      .then(res => { setItems(res.data.data); setError(''); })
      .catch(err => setError(tError(err, 'Failed to load applications')))
      .finally(() => setLoading(false));
    notifyPartnerApplicationsChanged();
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleContacted = async app => {
    setBusyId(app.id);
    setError('');
    try {
      const res = await markPartnerApplicationContacted(app.id);
      setItems(list => list.map(a => (a.id === app.id ? { ...a, ...res.data.data } : a)));
      notifyPartnerApplicationsChanged();
    } catch (err) {
      setError(tError(err, 'Failed to update the application'));
      load();
    } finally {
      setBusyId(null);
    }
  };

  const pending = items.filter(a => a.status === 'new');
  const contacted = items.filter(a => a.status === 'contacted');

  return (
    <div>
      <div className="toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1rem' }}>
        <h2 style={{ margin: 0 }}>{t('Partnership Applications')}</h2>
        <button type="button" onClick={load} style={secondaryBtn}>{t('Refresh')}</button>
      </div>

      {error && <div style={{ background: '#fef2f2', color: '#dc2626', padding: '0.75rem', borderRadius: 6, marginBottom: '1rem' }}>{error}</div>}

      {loading ? (
        <p style={{ color: '#94a3b8' }}>{t('Loading...')}</p>
      ) : (
        <>
          <h3 style={h3Style}>{t('New applications ({n})', { n: pending.length })}</h3>
          {pending.length === 0 ? (
            <p style={{ color: '#94a3b8' }}>{t('No new applications.')}</p>
          ) : (
            <ApplicationsTable rows={pending} t={t} action={a => (
              <button type="button" onClick={() => handleContacted(a)} disabled={busyId === a.id}
                style={{ ...primaryBtn, opacity: busyId === a.id ? 0.7 : 1, cursor: busyId === a.id ? 'not-allowed' : 'pointer' }}>
                {t('Contacted')}
              </button>
            )} />
          )}

          <div style={{ marginTop: '2rem', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }}>
            <button type="button" onClick={() => setContactedOpen(o => !o)} aria-expanded={contactedOpen}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'none', border: 'none', padding: '0.85rem 1rem', cursor: 'pointer', fontSize: '1rem', fontWeight: 600, color: '#334155', textAlign: 'left' }}>
              <span aria-hidden="true" style={{ display: 'inline-block', transition: 'transform .15s ease', transform: contactedOpen ? 'rotate(90deg)' : 'none' }}>▶</span>
              {t('Contacted Partner applications ({n})', { n: contacted.length })}
            </button>
            {contactedOpen && (
              <div style={{ padding: '0 1rem 1rem' }}>
                {contacted.length === 0 ? (
                  <p style={{ color: '#94a3b8', margin: 0 }}>{t('No contacted applications yet.')}</p>
                ) : (
                  <ApplicationsTable rows={contacted} t={t} contactedColumns />
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function ApplicationsTable({ rows, t, action, contactedColumns = false }) {
  return (
    <div className="table-scroll" style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ background: '#f8fafc' }}>
            <th style={th} className="hide-mobile">{t('Applied At')}</th>
            <th style={th}>{t('Full Name')}</th>
            <th style={th}>{t('Mobile')}</th>
            <th style={th}>{t('Contact by')}</th>
            <th style={th} className="hide-mobile">{t('Lives in')}</th>
            <th style={th} className="hide-mobile">{t('Heard about us')}</th>
            {contactedColumns && <th style={th}>{t('Contacted At')}</th>}
            {contactedColumns && <th style={th} className="hide-mobile">{t('Contacted By')}</th>}
            {action && <th style={th} />}
          </tr>
        </thead>
        <tbody>
          {rows.map(a => (
            <tr key={a.id} style={{ borderTop: '1px solid #e2e8f0' }}>
              <td style={{ ...td, whiteSpace: 'nowrap' }} className="hide-mobile">{fmtDateTime(a.created_at)}</td>
              <td style={td} className="wrap-text">{fullName(a)}</td>
              <td style={{ ...td, whiteSpace: 'nowrap' }}>
                <a href={whatsappUrl(a.mobile_number)} target="_blank" rel="noopener noreferrer" title={t('Open in WhatsApp')} style={{ color: '#16a34a', textDecoration: 'none', fontWeight: 500 }}>
                  {a.mobile_number}
                </a>
              </td>
              <td style={td} className="wrap-text">
                {a.contact_method === 'call' ? t('Call') : 'WhatsApp'}
                {a.contact_method === 'call' && a.call_time && <div style={{ fontSize: '0.78rem', color: '#64748b' }}>{a.call_time}</div>}
              </td>
              <td style={td} className="hide-mobile wrap-text">{a.address}</td>
              <td style={td} className="hide-mobile">{t(HEARD_FROM_LABELS[a.heard_from] || a.heard_from)}</td>
              {contactedColumns && <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmtDateTime(a.contacted_at)}</td>}
              {contactedColumns && <td style={td} className="hide-mobile wrap-text">{a.contacted_by_name || '—'}</td>}
              {action && <td style={{ ...td, whiteSpace: 'nowrap' }}>{action(a)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const th = { padding: '0.65rem 1rem', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', textAlign: 'left' };
const td = { padding: '0.65rem 1rem', fontSize: '0.875rem', color: '#1e293b' };
const h3Style = { margin: '0 0 0.75rem', fontSize: '1.05rem', color: '#334155' };
const primaryBtn = { background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, padding: '0.45rem 0.9rem', fontSize: '0.85rem', fontWeight: 600 };
const secondaryBtn = { background: '#fff', color: '#334155', border: '1px solid #cbd5e1', borderRadius: 6, padding: '0.5rem 0.9rem', fontSize: '0.9rem', cursor: 'pointer' };
