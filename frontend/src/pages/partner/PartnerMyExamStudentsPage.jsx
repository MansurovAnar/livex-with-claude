import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import apiClient from '../../api/apiClient';
import { applyForRemoval } from '../../api/removalApplications.api';
import StudentTicket from '../../components/shared/StudentTicket';
import { useLanguage } from '../../i18n/LanguageContext';

export default function PartnerMyExamStudentsPage() {
  const { examId } = useParams();
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [rows, setRows] = useState([]);
  const [examInfo, setExamInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [ticketReg, setTicketReg] = useState(null);
  const [removalReg, setRemovalReg] = useState(null);

  useEffect(() => {
    apiClient.get(`/partner/exams/${examId}/students`)
      .then(res => {
        const data = res.data.data;
        setRows(data);
        if (data.length > 0) {
          setExamInfo({ title: data[0].exam_title, scheduled_at: data[0].scheduled_at, exam_location: data[0].exam_location });
        }
      })
      .finally(() => setLoading(false));
  }, [examId]);

  const filtered = search.trim()
    ? rows.filter(r =>
        r.full_name.toLowerCase().includes(search.toLowerCase()) ||
        r.student_number.includes(search)
      )
    : rows;

  // Show the Extra Detail column when the exam type defines extra details or any registration has one
  const showExtraDetail = rows.some(r => (r.exam_type_extra_details || []).length > 0 || r.extra_detail);

  const fmt = (dt) => new Date(dt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <div>
      <button onClick={() => navigate('/partner/register')}
        style={{ background: 'none', border: 'none', color: '#2563eb', cursor: 'pointer', padding: '0 0 0.25rem', fontSize: '0.875rem', marginBottom: '0.5rem' }}>
        {t('← Back to Register')}
      </button>

      {examInfo && (
        <div style={{ marginBottom: '1.25rem' }}>
          <h2 style={{ margin: 0, color: '#1e293b' }}>{examInfo.title}</h2>
          <div style={{ color: '#64748b', fontSize: '0.875rem', marginTop: '0.25rem' }}>
            {fmt(examInfo.scheduled_at)} &bull; {examInfo.exam_location}
          </div>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
        <input
          type="text"
          placeholder={t('Search by name or student number...')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ padding: '0.5rem 0.75rem', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.875rem', width: 280 }}
        />
        {search && (
          <button onClick={() => setSearch('')}
            style={{ background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, padding: '0.4rem 0.75rem', cursor: 'pointer', fontSize: '0.875rem', color: '#64748b' }}>
            {t('Clear')}
          </button>
        )}
        <span style={{ color: '#64748b', fontSize: '0.875rem', marginLeft: 'auto' }}>
          {filtered.length === 1 ? t('1 student') : t('{n} students', { n: filtered.length })}
        </span>
      </div>

      {loading ? (
        <p style={{ color: '#94a3b8' }}>{t('Loading...')}</p>
      ) : (
        <div className="table-scroll" style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid #e2e8f0' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff', fontSize: '0.9rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={thStyle}>#</th>
                <th style={thStyle}>{t('Full Name')}</th>
                <th style={thStyle}>{t('Student Number')}</th>
                <th style={thStyle}>{t('Class')}</th>
                <th style={thStyle}>{t('Sector')}</th>
                <th style={thStyle}>{t('Language')}</th>
                <th style={thStyle}>{t('Room')}</th>
                <th style={thStyle}>{t('Seat')}</th>
                {showExtraDetail && <th style={thStyle}>{t('Extra Detail')}</th>}
                <th style={thStyle}>{t('Registered At')}</th>
                <th style={thStyle}>{t('Removal')}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={showExtraDetail ? 11 : 10} style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>{t('No students found.')}</td></tr>
              ) : (
                filtered.map((r, i) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
                    onMouseLeave={e => e.currentTarget.style.background = '#fff'}>
                    <td style={tdStyle}>{i + 1}</td>
                    <td style={tdStyle}>
                      <button onClick={() => setTicketReg(r)}
                        style={{ background: 'none', border: 'none', color: '#7e22ce', fontWeight: 600, cursor: 'pointer', padding: 0, fontSize: '0.9rem', textDecoration: 'underline', textAlign: 'left' }}>
                        {r.full_name}
                      </button>
                    </td>
                    <td style={tdStyle}>{r.student_number}</td>
                    <td style={tdStyle}>{r.class_level ?? '—'}</td>
                    <td style={tdStyle}>{r.sector ? t(r.sector) : '—'}</td>
                    <td style={tdStyle}>{r.language ? t(r.language) : '—'}</td>
                    <td style={tdStyle}>{r.room_number ?? '—'}</td>
                    <td style={tdStyle}>{r.seat_number ?? '—'}</td>
                    {showExtraDetail && <td style={{ ...tdStyle, overflowWrap: 'anywhere' }}>{r.extra_detail ?? '—'}</td>}
                    <td style={tdStyle}>{new Date(r.registered_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td style={tdStyle}><RemovalCell reg={r} t={t} onApply={() => setRemovalReg(r)} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {removalReg && (
        <RemovalModal
          reg={removalReg}
          onClose={() => setRemovalReg(null)}
          onApplied={() => {
            setRows(list => list.map(r => (r.id === removalReg.id ? { ...r, removal_status: 'pending' } : r)));
            setRemovalReg(null);
          }}
        />
      )}

      {ticketReg && examInfo && (
        <StudentTicket
          data={{
            studentName: ticketReg.full_name,
            studentNumber: ticketReg.student_number,
            studentEmail: ticketReg.email,
            extraDetail: ticketReg.extra_detail || null,
            examTitle: examInfo.title,
            examDate: examInfo.scheduled_at,
            examLocation: examInfo.exam_location,
            roomNumber: ticketReg.room_number,
            seatNumber: ticketReg.seat_number,
          }}
          onClose={() => setTicketReg(null)}
        />
      )}
    </div>
  );
}

// Removal application state of a registration (LV#102): pending, rejected (may apply again) or none
function RemovalCell({ reg, t, onApply }) {
  if (reg.removal_status === 'pending') {
    return <span style={{ color: '#b45309', fontWeight: 600, fontSize: '0.8rem' }}>{t('Waiting for approval')}</span>;
  }
  const canApply = !reg.has_payment && ['scheduled', 'ongoing'].includes(reg.exam_status);
  return (
    <>
      {reg.removal_status === 'rejected' && (
        <div style={{ color: '#dc2626', fontSize: '0.78rem', marginBottom: '0.25rem' }}>{t('Removal rejected')}</div>
      )}
      {canApply ? (
        <button type="button" onClick={onApply}
          style={{ background: '#fff', color: '#dc2626', border: '1px solid #fca5a5', borderRadius: 6, padding: '0.3rem 0.7rem', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 500, whiteSpace: 'nowrap' }}>
          {t('Apply for removal')}
        </button>
      ) : (
        <span title={reg.has_payment ? t('Students with a recorded payment cannot be removed') : undefined} style={{ color: '#cbd5e1' }}>—</span>
      )}
    </>
  );
}

function RemovalModal({ reg, onClose, onApplied }) {
  const { t, tError } = useLanguage();
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async e => {
    e.preventDefault();
    if (!reason.trim()) { setError(t('Please explain why the student should be removed.')); return; }
    setSaving(true);
    setError('');
    try {
      await applyForRemoval(reg.id, reason.trim());
      onApplied();
    } catch (err) {
      setError(tError(err, 'Failed to send the application'));
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <form onSubmit={handleSubmit} className="modal-card" style={{ '--modal-w': '440px', background: '#fff', borderRadius: 12, padding: '1.5rem', width: 'min(440px, calc(100vw - 24px))', maxHeight: '90vh', overflowY: 'auto' }}>
        <h3 style={{ margin: '0 0 0.25rem' }}>{t('Apply for removal')}</h3>
        <p className="wrap-text" style={{ margin: '0 0 1rem', color: '#64748b', fontSize: '0.875rem' }}>
          {t('{name} ({number}) will be removed from {exam} after admin approves.', { name: reg.full_name, number: reg.student_number, exam: reg.exam_title })}
        </p>
        <label htmlFor="removal-reason" style={{ display: 'block', fontWeight: 500, fontSize: '0.875rem', marginBottom: '0.3rem', color: '#374151' }}>
          {t('Reason')} <span style={{ color: '#dc2626' }}>*</span>
        </label>
        <textarea id="removal-reason" value={reason} onChange={e => { setReason(e.target.value); setError(''); }}
          rows={3} maxLength={500} autoFocus placeholder={t('Why should this student be removed from the exam?')}
          style={{ width: '100%', padding: '0.5rem 0.75rem', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.95rem', fontFamily: 'inherit', resize: 'vertical', marginBottom: '1rem' }} />
        {error && <div style={{ marginBottom: '1rem', color: '#dc2626', fontSize: '0.875rem' }}>{error}</div>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose}
            style={{ padding: '0.5rem 1.25rem', background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' }}>
            {t('Cancel')}
          </button>
          <button type="submit" disabled={saving}
            style={{ padding: '0.5rem 1.5rem', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 6, cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1, fontWeight: 600 }}>
            {saving ? t('Sending...') : t('Send application')}
          </button>
        </div>
      </form>
    </div>
  );
}

const thStyle = { padding: '0.65rem 1rem', textAlign: 'left', fontWeight: 600, fontSize: '0.8rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' };
const tdStyle = { padding: '0.65rem 1rem', color: '#374151' };
