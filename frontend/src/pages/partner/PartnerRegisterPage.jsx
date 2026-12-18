import React, { useEffect, useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import apiClient from '../../api/apiClient';
import StudentTicket from '../../components/shared/StudentTicket';
import PartnerLeaderboardModal from '../../components/shared/PartnerLeaderboardModal';
import { useLanguage } from '../../i18n/LanguageContext';
import { isClassAllowed } from '../../utils/examClasses';

export default function PartnerRegisterPage() {
  const { t, tError } = useLanguage();
  const navigate = useNavigate();
  const [exams, setExams] = useState([]);
  const [students, setStudents] = useState([]);
  const [selectedExam, setSelectedExam] = useState('');
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [studentQuery, setStudentQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [seat, setSeat] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [extraDetail, setExtraDetail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ticket, setTicket] = useState(null);
  const [error, setError] = useState('');
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const searchRef = useRef();

  useEffect(() => {
    apiClient.get('/partner/exams').then(res => setExams(res.data.data));
    apiClient.get('/partner/students').then(res => setStudents(res.data.data));
  }, []);

  const filtered = studentQuery.trim() && !selectedStudent
    ? students.filter(s =>
        s.full_name.toLowerCase().includes(studentQuery.toLowerCase()) ||
        s.student_number.includes(studentQuery) ||
        s.email.toLowerCase().includes(studentQuery.toLowerCase())
      )
    : [];

  const handleSelect = (s) => {
    setSelectedStudent(s);
    setStudentQuery(s.full_name);
    setDropdownOpen(false);
  };

  const handleClear = () => {
    setSelectedStudent(null);
    setStudentQuery('');
    searchRef.current?.focus();
  };

  // Registration closes once an exam is ongoing; ongoing exams stay listed in the table only
  const registrableExams = exams.filter(ex => ex.status === 'scheduled');

  const currentExam = exams.find(ex => ex.id === selectedExam);
  const extraDetailOptions = currentExam?.exam_type_extra_details || [];

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!selectedStudent) { setError(t('Please select a student.')); return; }
    if (!selectedExam) { setError(t('Please select an exam.')); return; }
    if (!isClassAllowed(currentExam, selectedStudent)) { setError(t('This class cannot register for this exam')); return; }
    if (extraDetailOptions.length > 0 && !extraDetail) { setError(t('Please select an extra detail.')); return; }
    setError(''); setSubmitting(true);
    try {
      await apiClient.post(`/partner/exams/${selectedExam}/register`, {
        student_id: selectedStudent.id,
        seat_number: seat || undefined,
        room_number: roomNumber || undefined,
        extra_detail: extraDetailOptions.length ? extraDetail : undefined,
      });
      const exam = exams.find(ex => ex.id === selectedExam);
      setTicket({
        studentName: selectedStudent.full_name,
        studentNumber: selectedStudent.student_number,
        studentEmail: selectedStudent.email,
        extraDetail: extraDetailOptions.length ? extraDetail : null,
        examTitle: exam?.title,
        examDate: exam?.scheduled_at,
        examLocation: exam?.exam_location,
        roomNumber: roomNumber || null,
        seatNumber: seat || null,
      });
      setSeat(''); setRoomNumber(''); setExtraDetail(''); setSelectedStudent(null); setStudentQuery(''); setSelectedExam('');
    } catch (err) {
      setError(tError(err, 'Registration failed'));
    } finally {
      setSubmitting(false);
    }
  };

  const fmt = (dt) => new Date(dt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
  const fmtDur = (mins) => `${mins} ${t('min')}`;

  return (
    <div style={{ maxWidth: 900 }}>
      <div className="page-header" style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.25rem' }}>
        <h2 style={{ margin: 0 }}>{t('Register to Exam')}</h2>
        <button type="button" onClick={() => setShowLeaderboard(true)}
          style={{ padding: '0.4rem 0.9rem', background: '#fff', color: '#064e3b', border: '1px solid #6ee7b7', borderRadius: 6, cursor: 'pointer', fontSize: '0.875rem', fontWeight: 600 }}>
          ★ {t('Show Leaderboard')}
        </button>

        <button type="button" onClick={() => navigate('/partner/students', { state: { openAddForm: true } })}
          style={{ background: '#059669', color: '#fff', border: 'none', borderRadius: 6, padding: '0.5rem 1.25rem', cursor: 'pointer', fontWeight: 500 }}>
          {t('+ Add New Student')}
        </button>
      </div>
      {showLeaderboard && <PartnerLeaderboardModal onClose={() => setShowLeaderboard(false)} />}

      {ticket && <StudentTicket data={ticket} onClose={() => setTicket(null)} />}

      {error && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '0.75rem 1rem', borderRadius: 6, marginBottom: '1rem', fontSize: '0.875rem' }}>
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ background: '#fff', padding: '1.75rem', borderRadius: 10, border: '1px solid #e2e8f0' }}>

        {/* Student searchable from own list */}
        <div style={{ marginBottom: '1.25rem' }}>
          <label style={labelStyle}>{t('Student')} <span style={{ color: '#dc2626' }}>*</span></label>
          <div style={{ position: 'relative' }}>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <input
                ref={searchRef}
                type="text"
                value={studentQuery}
                onChange={e => { setStudentQuery(e.target.value); setSelectedStudent(null); setDropdownOpen(true); }}
                onFocus={() => filtered.length > 0 && setDropdownOpen(true)}
                placeholder={t('Search your students...')}
                disabled={!!selectedStudent}
                style={{ ...inputStyle, flex: 1, background: selectedStudent ? '#f8fafc' : '#fff' }}
              />
              {selectedStudent && (
                <button type="button" onClick={handleClear}
                  style={{ padding: '0 0.75rem', background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer', color: '#64748b' }}>
                  ✕
                </button>
              )}
            </div>
            {dropdownOpen && filtered.length > 0 && (
              <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 6, boxShadow: '0 4px 12px rgba(0,0,0,0.1)', zIndex: 10, maxHeight: 200, overflowY: 'auto' }}>
                {filtered.map(s => {
                  const blocked = !isClassAllowed(currentExam, s);
                  return (
                  <div key={s.id} onMouseDown={e => (blocked ? e.preventDefault() : handleSelect(s))} aria-disabled={blocked}
                    style={{ padding: '0.6rem 1rem', cursor: blocked ? 'not-allowed' : 'pointer', opacity: blocked ? 0.65 : 1, borderBottom: '1px solid #f1f5f9' }}
                    onMouseEnter={e => { if (!blocked) e.currentTarget.style.background = '#f0fdf4'; }}
                    onMouseLeave={e => e.currentTarget.style.background = '#fff'}>
                    <div style={{ fontWeight: 500 }}>{s.full_name}</div>
                    <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{s.student_number} &bull; {s.email}</div>
                    {blocked && (
                      <div style={{ fontSize: '0.8rem', color: '#dc2626' }}>
                        {s.class_level ? t('Class {n} cannot register for this exam', { n: s.class_level }) : t('No class set — cannot register for this exam')}
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            )}
          </div>
          {selectedStudent && (
            <div style={{ marginTop: '0.5rem', padding: '0.6rem 0.75rem', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 6, fontSize: '0.875rem' }}>
              <strong>{selectedStudent.full_name}</strong>
              <span style={{ color: '#64748b', marginLeft: '0.5rem' }}>{selectedStudent.student_number}</span>
            </div>
          )}
        </div>

        {/* Exam */}
        <div style={{ marginBottom: '1.25rem' }}>
          <label style={labelStyle}>{t('Exam')} <span style={{ color: '#dc2626' }}>*</span></label>
          <select value={selectedExam} onChange={e => { setSelectedExam(e.target.value); setExtraDetail(''); }} required style={inputStyle}>
            <option value="">{t('Select exam...')}</option>
            {registrableExams.map(ex => (
              <option key={ex.id} value={ex.id} disabled={!isClassAllowed(ex, selectedStudent)}>
                {ex.title} — {new Date(ex.scheduled_at).toLocaleDateString()} {new Date(ex.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                {ex.exam_type_class_levels?.length > 0 && ` (${t('Classes: {list}', { list: ex.exam_type_class_levels.join(', ') })})`}
              </option>
            ))}
          </select>
          {registrableExams.length === 0 && <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.25rem' }}>{t('No scheduled exams.')}</div>}
          {selectedExam && (() => {
            const ex = exams.find(e => e.id === selectedExam);
            return ex ? (
              <div style={{ marginTop: '0.5rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 6, padding: '0.35rem 0.75rem', fontSize: '0.875rem' }}>
                <span style={{ color: '#15803d', fontWeight: 600 }}>{t('Exam Cost:')}</span>
                <span style={{ color: '#166534', fontWeight: 700 }}>{Number(ex.exam_cost).toFixed(2)} AZN</span>
              </div>
            ) : null;
          })()}
        </div>

        {/* Extra detail (required when the exam's type defines extra details) */}
        {extraDetailOptions.length > 0 && (
          <div style={{ marginBottom: '1.25rem' }}>
            <label style={labelStyle}>{t('Extra Detail')} <span style={{ color: '#dc2626' }}>*</span></label>
            <select value={extraDetail} onChange={e => setExtraDetail(e.target.value)} required style={inputStyle}>
              <option value="">{t('Select extra detail...')}</option>
              {extraDetailOptions.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
        )}

        {/* Room + Seat */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.5rem' }}>
          <div>
            <label style={labelStyle}>{t('Room')} <span style={{ color: '#94a3b8', fontWeight: 400 }}>{t('(optional)')}</span></label>
            <input type="text" value={roomNumber} onChange={e => setRoomNumber(e.target.value)} placeholder={t('e.g. 101')} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle}>{t('Seat')} <span style={{ color: '#94a3b8', fontWeight: 400 }}>{t('(optional)')}</span></label>
            <input type="text" value={seat} onChange={e => setSeat(e.target.value)} placeholder={t('e.g. A12')} style={inputStyle} />
          </div>
        </div>

        <button type="submit" disabled={submitting}
          style={{ width: '100%', padding: '0.6rem', background: '#059669', color: '#fff', border: 'none', borderRadius: 6, cursor: submitting ? 'not-allowed' : 'pointer', opacity: submitting ? 0.7 : 1, fontWeight: 600, fontSize: '0.95rem' }}>
          {submitting ? t('Registering...') : t('Register')}
        </button>
      </form>

      {/* Exams table */}
      <h3 style={{ marginTop: '2rem', marginBottom: '0.75rem', color: '#1e293b' }}>{t('Available Exams')}</h3>
      {exams.length === 0 ? (
        <p style={{ color: '#94a3b8', fontSize: '0.9rem' }}>{t('No scheduled or ongoing exams.')}</p>
      ) : (
        <div className="table-scroll" style={{ overflowX: 'auto', borderRadius: 10, border: '1px solid #e2e8f0' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff', fontSize: '0.9rem' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <th style={thStyle}>{t('Exam Title')}</th>
                <th style={thStyle}>{t('Date & Time')}</th>
                <th style={thStyle}>{t('Duration')}</th>
                <th style={thStyle}>{t('Entry Opens')}</th>
              </tr>
            </thead>
            <tbody>
              {exams.map((ex, i) => (
                <tr key={ex.id} style={{ borderBottom: i < exams.length - 1 ? '1px solid #f1f5f9' : 'none' }}
                  onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'}
                  onMouseLeave={e => e.currentTarget.style.background = '#fff'}>
                  <td style={tdStyle}>
                    <Link to={`/partner/exams/${ex.id}/students`}
                      style={{ color: '#2563eb', textDecoration: 'none', fontWeight: 500 }}
                      onMouseEnter={e => e.currentTarget.style.textDecoration = 'underline'}
                      onMouseLeave={e => e.currentTarget.style.textDecoration = 'none'}>
                      {ex.title}
                    </Link>
                    {ex.status === 'ongoing' && (
                      <span style={{ marginLeft: '0.5rem', fontSize: '0.75rem', color: '#b45309', background: '#fef3c7', borderRadius: 4, padding: '0.1rem 0.4rem', whiteSpace: 'nowrap' }}>
                        {t('Ongoing — registration closed')}
                      </span>
                    )}
                  </td>
                  <td style={tdStyle}>{fmt(ex.scheduled_at)}</td>
                  <td style={tdStyle}>{fmtDur(ex.duration_mins)}</td>
                  <td style={tdStyle}>{fmt(ex.entry_opens_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const inputStyle = { width: '100%', padding: '0.5rem 0.75rem', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.95rem', boxSizing: 'border-box' };
const labelStyle = { display: 'block', fontWeight: 500, fontSize: '0.875rem', marginBottom: '0.3rem', color: '#374151' };
const thStyle = { padding: '0.65rem 1rem', textAlign: 'left', fontWeight: 600, fontSize: '0.8rem', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' };
const tdStyle = { padding: '0.65rem 1rem', color: '#374151' };
