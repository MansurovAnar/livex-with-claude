import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listRemovalApplications, approveRemovalApplication, rejectRemovalApplication } from '../../api/removalApplications.api';
import { notifyRemovalApplicationsChanged } from '../../hooks/usePendingRemovalApplications';
import { useLanguage } from '../../i18n/LanguageContext';

// Partners' applications to remove a student from an exam (LV#102). The student is removed
// only when the application is approved here.
const fmtDateTime = v => (v ? new Date(v).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

export default function RemovalApplicationsPage() {
  const navigate = useNavigate();
  const { t, tError } = useLanguage();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [decidedOpen, setDecidedOpen] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = () => {
    notifyRemovalApplicationsChanged();
    return listRemovalApplications()
      .then(res => setItems(res.data.data))
      .catch(err => setError(tError(err, 'Failed to load applications')))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const decide = async (app, action, question) => {
    if (!confirm(t(question, { name: app.full_name, exam: app.exam_title }))) return;
    setBusyId(app.id);
    setError('');
    try {
      await action(app.id);
    } catch (err) {
      setError(tError(err, 'Failed to update the application'));
    }
    await load();
    setBusyId(null);
  };

  const pending = items.filter(a => a.status === 'pending');
  const decided = items.filter(a => a.status !== 'pending');
  const busy = busyId !== null;

  return (
    <div>
      <button onClick={() => navigate('/admin/exams')}
        style={{ background: 'none', border: 'none', color: '#2563eb', cursor: 'pointer', padding: '0 0 0.25rem', fontSize: '0.875rem', marginBottom: '0.5rem' }}>
        {t('← Back to Exams')}
      </button>
      <div className="toolbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1rem' }}>
        <h2 style={{ margin: 0 }}>{t('Removal Applications')}</h2>
        <button type="button" onClick={() => { setError(''); load(); }} style={secondaryBtn}>{t('Refresh')}</button>
      </div>

      {error && <div style={{ background: '#fef2f2', color: '#dc2626', padding: '0.75rem', borderRadius: 6, marginBottom: '1rem' }}>{error}</div>}

      {loading ? (
        <p style={{ color: '#94a3b8' }}>{t('Loading...')}</p>
      ) : (
        <>
          <h3 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem', color: '#334155' }}>{t('New applications ({n})', { n: pending.length })}</h3>
          {pending.length === 0 ? (
            <p style={{ color: '#94a3b8' }}>{t('No new applications.')}</p>
          ) : (
            <ApplicationsTable rows={pending} t={t} action={a => (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {!a.has_payment && (
                  <button type="button" disabled={busy} style={actionBtn('#16a34a', busy)}
                    onClick={() => decide(a, approveRemovalApplication, 'Remove {name} from {exam}? Their room and seat will be freed.')}>
                    {t('Approve')}
                  </button>
                )}
                <button type="button" disabled={busy} style={actionBtn('#dc2626', busy)}
                  onClick={() => decide(a, rejectRemovalApplication, 'Reject the removal of {name} from {exam}?')}>
                  {t('Reject')}
                </button>
                {a.has_payment && (
                  <div style={{ flexBasis: '100%', fontSize: '0.78rem', color: '#b45309' }}>{t('Students with a recorded payment cannot be removed')}</div>
                )}
              </div>
            )} />
          )}

          <div style={{ marginTop: '2rem', background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }}>
            <button type="button" onClick={() => setDecidedOpen(o => !o)} aria-expanded={decidedOpen}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'none', border: 'none', padding: '0.85rem 1rem', cursor: 'pointer', fontSize: '1rem', fontWeight: 600, color: '#334155', textAlign: 'left' }}>
              <span aria-hidden="true" style={{ display: 'inline-block', transition: 'transform .15s ease', transform: decidedOpen ? 'rotate(90deg)' : 'none' }}>▶</span>
              {t('Decided applications ({n})', { n: decided.length })}
            </button>
            {decidedOpen && (
              <div style={{ padding: '0 1rem 1rem' }}>
                {decided.length === 0
                  ? <p style={{ color: '#94a3b8', margin: 0 }}>{t('No decided applications yet.')}</p>
                  : <ApplicationsTable rows={decided} t={t} />}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// With an action: pending applications; without: decided ones, showing the decision
function ApplicationsTable({ rows, t, action }) {
  return (
    <div className="table-scroll" style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8 }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ background: '#f8fafc' }}>
            <th style={th} className="hide-mobile">{t('Applied At')}</th>
            <th style={th}>{t('Student')}</th>
            <th style={th}>{t('Exam')}</th>
            <th style={th} className="hide-mobile">{t('Partner')}</th>
            <th style={th}>{t('Reason')}</th>
            <th style={th}>{action ? t('Actions') : t('Status')}</th>
            {!action && <th style={th} className="hide-mobile">{t('Decided By')}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(a => (
            <tr key={a.id} style={{ borderTop: '1px solid #e2e8f0' }}>
              <td style={{ ...td, whiteSpace: 'nowrap' }} className="hide-mobile">{fmtDateTime(a.created_at)}</td>
              <td style={{ ...td, minWidth: 110 }} className="wrap-text">
                {a.full_name}
                <div style={subText}>{a.student_number}</div>
              </td>
              <td style={{ ...td, minWidth: 110 }} className="wrap-text">
                {a.exam_title}
                <div style={subText}>{fmtDateTime(a.scheduled_at)}</div>
              </td>
              <td style={td} className="hide-mobile wrap-text">{a.partner_name || '—'}</td>
              <td style={{ ...td, minWidth: 140 }} className="wrap-text">{a.reason}</td>
              <td style={td}>
                {action ? action(a) : (
                  <span style={{ fontWeight: 600, color: a.status === 'approved' ? '#16a34a' : '#dc2626' }}>
                    {a.status === 'approved' ? t('Approved') : t('Rejected')}
                  </span>
                )}
              </td>
              {!action && (
                <td style={td} className="hide-mobile wrap-text">
                  {a.decided_by_name || '—'}
                  <div style={subText}>{fmtDateTime(a.decided_at)}</div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const th = { padding: '0.65rem 1rem', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', textAlign: 'left' };
const td = { padding: '0.65rem 1rem', fontSize: '0.875rem', color: '#1e293b' };
const subText = { fontSize: '0.78rem', color: '#64748b' };
const actionBtn = (bg, busy) => ({ background: bg, color: '#fff', border: 'none', borderRadius: 6, padding: '0.45rem 0.9rem', fontSize: '0.85rem', fontWeight: 600, opacity: busy ? 0.7 : 1, cursor: busy ? 'not-allowed' : 'pointer' });
const secondaryBtn = { background: '#fff', color: '#334155', border: '1px solid #cbd5e1', borderRadius: 6, padding: '0.5rem 0.9rem', fontSize: '0.9rem', cursor: 'pointer' };
