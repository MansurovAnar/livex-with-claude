import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getExam } from '../../api/exams.api';
import { listRegistrations, listRemovedRegistrations, updatePayment, updateAttendance, removeFromExam, restoreToExam } from '../../api/registrations.api';
import { useAuth } from '../../contexts/AuthContext';
import StudentTicket from '../../components/shared/StudentTicket';
import PaymentMethodRadio, { paymentMethodLabel } from '../../components/shared/PaymentMethodRadio';
import CourseDiscountBadge from '../../components/shared/CourseDiscountBadge';
import { AttendanceCheckbox, AttendanceStatus, isAttended } from '../../components/shared/AttendanceMark';
import { useLanguage } from '../../i18n/LanguageContext';
import WhatsAppConsentTick from '../../components/shared/WhatsAppConsentTick';
import { getWhatsAppStatus, sendConsentRequests } from '../../api/whatsapp.api';

// Price the student owes: course students get their discount (FREE = 0), see due_amount from the API
const dueOf = (reg, examCost) => (reg.due_amount != null ? Number(reg.due_amount) : examCost);

const CLASSES = Array.from({ length: 11 }, (_, i) => i + 1);
const SECTORS = ['Azerbaijan', 'Rus'];
const LANGUAGES = ['English', 'Russian', 'German', 'French'];
const NO_PARTNER = '__none__';
const EMPTY_FILTERS = { partner: '', classLevel: '', sector: '', language: '', payment: '', attendance: '' };

export default function ExamStudentsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, tError } = useLanguage();
  const [exam, setExam] = useState(null);
  const [registrations, setRegistrations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [paymentModal, setPaymentModal] = useState(null);
  const [payInput, setPayInput] = useState('');
  const [payMethod, setPayMethod] = useState('');
  const [payError, setPayError] = useState('');
  const [saving, setSaving] = useState(false);
  const [ticketReg, setTicketReg] = useState(null);
  const [removed, setRemoved] = useState([]);
  const [removedOpen, setRemovedOpen] = useState(false);
  const [removeModal, setRemoveModal] = useState(null);
  const [removeReason, setRemoveReason] = useState('');
  const [removeError, setRemoveError] = useState('');
  const [removing, setRemoving] = useState(false);
  const [restoringId, setRestoringId] = useState(null);
  const [attendanceSavingId, setAttendanceSavingId] = useState(null);
  const isAdmin = user?.role === 'admin';
  const [waStatus, setWaStatus] = useState(null);
  const [waSending, setWaSending] = useState(null); // registration id, or 'bulk'

  const backPath = user?.role === 'reception' ? '/reception/exams' : '/admin/exams';

  const load = () => {
    Promise.all([getExam(id), listRegistrations(id), listRemovedRegistrations(id)])
      .then(([examRes, regRes, removedRes]) => {
        setExam(examRes.data.data);
        setRegistrations(regRes.data.data);
        setRemoved(removedRes.data.data);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [id]);
  useEffect(() => {
    if (isAdmin) getWhatsAppStatus().then(res => setWaStatus(res.data.data)).catch(() => {});
  }, [isAdmin]);

  // LV#114: WhatsApp consent request (admin only). A single student can be asked again
  // ("Resend") and gets the message right away; the bulk button adds the attended students
  // whose number was never asked to the queue (LV#116).
  const handleSendConsent = async (regs, resend) => {
    setWaSending(resend ? regs[0].id : 'bulk');
    try {
      const res = await sendConsentRequests(regs.map(r => r.id), resend);
      const { results, counts } = res.data.data;
      const regRes = await listRegistrations(id);
      setRegistrations(regRes.data.data);
      if (resend) {
        const r = results[0];
        if (r && !['accepted', 'sent', 'delivered', 'read'].includes(r.status)) window.alert(`${t(WA_STATUS_LABELS[r.status] || r.status)}${r.error ? `: ${t(r.error)}` : ''}`);
      } else {
        window.alert(t('Added to the queue: {queued} · Not sent: {not_sent} · Skipped: {skipped} · Failed: {failed}', {
          queued: counts.queued || 0, not_sent: counts.not_sent || 0, skipped: counts.skipped || 0, failed: counts.failed || 0,
        }));
      }
    } catch (err) {
      window.alert(tError(err, 'Failed to send the WhatsApp message'));
    } finally {
      setWaSending(null);
    }
  };

  const openModal = (reg) => {
    setPaymentModal(reg);
    setPayInput(Number(reg.amount_paid) > 0 ? String(Number(reg.amount_paid)) : '');
    setPayMethod(reg.payment_method || '');
    setPayError('');
  };

  const closeModal = () => { setPaymentModal(null); setPayInput(''); setPayMethod(''); setPayError(''); };

  const handleSavePayment = async () => {
    const amt = parseFloat(payInput);
    if (isNaN(amt) || amt < 0) return;
    if (amt > 0 && !payMethod) { setPayError(t('Select Card or Cash.')); return; }
    const method = amt > 0 ? payMethod : null;
    setSaving(true);
    setPayError('');
    try {
      await updatePayment(paymentModal.id, amt, method);
      // Any recorded payment counts as attended (LV#32)
      setRegistrations(prev => prev.map(r => r.id === paymentModal.id
        ? { ...r, amount_paid: amt, payment_method: method, is_attended: !!r.attended || amt > 0 }
        : r));
      closeModal();
    } catch (err) {
      setPayError(tError(err, 'Failed to save payment'));
    } finally {
      setSaving(false);
    }
  };

  // LV#32: tick / untick "attended" (ongoing exams only); optimistic, reverted on error
  const handleAttendance = async (reg, attended) => {
    const apply = (value) => setRegistrations(prev => prev.map(r => r.id === reg.id
      ? { ...r, attended: value, is_attended: value || Number(r.amount_paid) > 0 }
      : r));
    apply(attended);
    setAttendanceSavingId(reg.id);
    try {
      await updateAttendance(reg.id, attended);
    } catch (err) {
      apply(!!reg.attended);
      window.alert(tError(err, 'Failed to save attendance'));
    } finally {
      setAttendanceSavingId(null);
    }
  };

  const openRemoveModal = (reg) => { setRemoveModal(reg); setRemoveReason(''); setRemoveError(''); };
  const closeRemoveModal = () => { setRemoveModal(null); setRemoveReason(''); setRemoveError(''); };

  const handleRemove = async () => {
    const reason = removeReason.trim();
    if (!reason) { setRemoveError(t('Please explain why the student is removed.')); return; }
    setRemoving(true);
    setRemoveError('');
    try {
      await removeFromExam(removeModal.id, reason);
      closeRemoveModal();
      load();
    } catch (err) {
      setRemoveError(tError(err, 'Failed to remove student'));
    } finally {
      setRemoving(false);
    }
  };

  const handleRestore = async (reg) => {
    if (!window.confirm(t('Restore {name} to this exam? Room and seat will be empty.', { name: reg.full_name }))) return;
    setRestoringId(reg.id);
    try {
      await restoreToExam(reg.id);
      load();
    } catch (err) {
      window.alert(tError(err, 'Failed to restore student'));
    } finally {
      setRestoringId(null);
    }
  };

  if (loading) return <p style={{ padding: '1rem', color: '#94a3b8' }}>{t('Loading...')}</p>;
  if (!exam) return <p style={{ padding: '1rem', color: '#dc2626' }}>{t('Exam not found.')}</p>;

  const examCost = Number(exam.exam_cost);
  // Attendance is ticked only while the exam is ongoing; shown once the exam has started
  const attendanceEditable = exam.status === 'ongoing';
  const showAttendance = exam.status === 'ongoing' || exam.status === 'completed';
  const attendedCount = registrations.filter(isAttended).length;
  // Show the Extra Detail column when the exam type defines extra details or any registration has one
  const showExtraDetail = (exam.exam_type_extra_details || []).length > 0 || registrations.some(r => r.extra_detail);
  const searched = search.trim()
    ? registrations.filter(r =>
        r.full_name.toLowerCase().includes(search.toLowerCase()) ||
        r.student_number.toLowerCase().includes(search.toLowerCase()) ||
        r.email.toLowerCase().includes(search.toLowerCase()) ||
        (r.mobile_number || '').includes(search)
      )
    : registrations;
  // Partner dropdown lists the partners who have students in this exam
  const partnerNames = [...new Set(registrations.map(r => r.partner_name).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const hasNoPartner = registrations.some(r => !r.partner_name);
  const filtersActive = Object.values(filters).some(Boolean);
  const filtered = searched.filter(r => {
    if (filters.partner && (filters.partner === NO_PARTNER ? !!r.partner_name : r.partner_name !== filters.partner)) return false;
    if (filters.classLevel && String(r.class_level ?? '') !== filters.classLevel) return false;
    if (filters.sector && r.sector !== filters.sector) return false;
    if (filters.language && r.language !== filters.language) return false;
    if (filters.payment) {
      const fullyPaid = Number(r.amount_paid) >= dueOf(r, examCost);
      if ((filters.payment === 'paid') !== fullyPaid) return false;
    }
    if (filters.attendance && (filters.attendance === 'attended') !== isAttended(r)) return false;
    return true;
  });
  const setFilter = (key) => (e) => setFilters(f => ({ ...f, [key]: e.target.value }));
  // Shown students who attended and whose number was never asked (one per number)
  const notAsked = isAdmin
    ? filtered
      .filter(r => r.whatsapp_phone && !r.whatsapp_consent && !r.whatsapp_queued && isAttended(r))
      .filter((r, i, list) => list.findIndex(x => x.whatsapp_phone === r.whatsapp_phone) === i)
    : [];

  return (
    <div>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '0.5rem' }}>
        <button onClick={() => navigate(backPath)}
          style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: user?.role === 'reception' ? '#7e22ce' : '#2563eb' }}>
          &larr;
        </button>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <h2 style={{ margin: 0 }}>{exam.title}</h2>
            {exam.exam_type_name && (
              <span style={{ background: '#eef2ff', color: '#4338ca', border: '1px solid #c7d2fe', padding: '0.15rem 0.6rem', borderRadius: 12, fontSize: '0.78rem', fontWeight: 600, overflowWrap: 'anywhere' }}>
                {exam.exam_type_name}
              </span>
            )}
          </div>
          <div style={{ color: '#64748b', fontSize: '0.875rem', marginTop: '0.2rem' }}>
            {exam.subject_code && <span>{exam.subject_code} &bull; </span>}
            {exam.exam_location} &bull; {new Date(exam.scheduled_at).toLocaleString()} &bull; {exam.duration_mins} {t('min')}
          </div>
        </div>
      </div>

      {/* Exam info strip */}
      <div style={{ display: 'flex', gap: '1.5rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '0.75rem 1.25rem', marginBottom: '1.5rem', flexWrap: 'wrap', fontSize: '0.875rem' }}>
        <span><strong>{t('Entry opens:')}</strong> {new Date(exam.entry_opens_at).toLocaleString()}</span>
        <span><strong>{t('Entry closes:')}</strong> {new Date(exam.entry_closes_at).toLocaleString()}</span>
        <span><strong>{t('Exam Cost:')}</strong> <span style={{ color: '#15803d', fontWeight: 700 }}>{examCost.toFixed(2)} AZN</span></span>
        <span><strong>{t('Registered:')}</strong> {registrations.length}</span>
        {showAttendance && (
          <span><strong>{t('Attended:')}</strong> <span style={{ color: '#16a34a', fontWeight: 600 }}>{attendedCount}</span> / {registrations.length}</span>
        )}
        <span><strong>{t('Removed from exam:')}</strong> <span style={{ color: removed.length ? '#dc2626' : undefined, fontWeight: 600 }}>{removed.length}</span></span>
        <span style={{ marginLeft: 'auto' }}>
          <span style={{ background: exam.status === 'ongoing' ? '#16a34a' : exam.status === 'scheduled' ? '#2563eb' : '#64748b', color: '#fff', padding: '0.15rem 0.75rem', borderRadius: 12, fontSize: '0.78rem', fontWeight: 600 }}>
            {t(exam.status)}
          </span>
        </span>
      </div>

      {/* Search */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={t('Search by name, number, email or mobile...')}
          style={{ flex: 1, padding: '0.5rem 0.75rem', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.95rem' }}
        />
        {search && (
          <button onClick={() => setSearch('')}
            style={{ padding: '0.5rem 0.75rem', background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer', color: '#64748b' }}>
            {t('Clear')}
          </button>
        )}
      </div>

      {/* Filter by */}
      <div className="toolbar" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '1rem' }}>
        <span style={{ fontWeight: 600, fontSize: '0.875rem', color: '#475569' }}>{t('Filter by:')}</span>
        <select value={filters.partner} onChange={setFilter('partner')} aria-label={t('Partner')} style={filterSelect}>
          <option value="">{t('All partners')}</option>
          {partnerNames.map(n => <option key={n} value={n}>{n}</option>)}
          {hasNoPartner && <option value={NO_PARTNER}>{t('No partner')}</option>}
        </select>
        <select value={filters.classLevel} onChange={setFilter('classLevel')} aria-label={t('Class')} style={filterSelect}>
          <option value="">{t('All classes')}</option>
          {CLASSES.map(c => <option key={c} value={String(c)}>{c}</option>)}
        </select>
        <select value={filters.sector} onChange={setFilter('sector')} aria-label={t('Sector')} style={filterSelect}>
          <option value="">{t('All sectors')}</option>
          {SECTORS.map(s => <option key={s} value={s}>{t(s)}</option>)}
        </select>
        <select value={filters.language} onChange={setFilter('language')} aria-label={t('Language')} style={filterSelect}>
          <option value="">{t('All languages')}</option>
          {LANGUAGES.map(l => <option key={l} value={l}>{t(l)}</option>)}
        </select>
        <select value={filters.payment} onChange={setFilter('payment')} aria-label={t('Paid')} style={filterSelect}>
          <option value="">{t('Paid and not paid')}</option>
          <option value="paid">{t('Paid')}</option>
          <option value="unpaid">{t('Not paid')}</option>
        </select>
        {showAttendance && (
          <select value={filters.attendance} onChange={setFilter('attendance')} aria-label={t('Attended')} style={filterSelect}>
            <option value="">{t('Attended and not attended')}</option>
            <option value="attended">{t('Attended')}</option>
            <option value="not_attended">{t('Not attended')}</option>
          </select>
        )}
        {filtersActive && (
          <button onClick={() => setFilters(EMPTY_FILTERS)}
            style={{ padding: '0.45rem 0.75rem', background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer', color: '#64748b' }}>
            {t('Clear filters')}
          </button>
        )}
        {(filtersActive || search.trim()) && (
          <span style={{ fontSize: '0.85rem', color: '#64748b' }}>{t('Showing {n} of {total}', { n: filtered.length, total: registrations.length })}</span>
        )}
      </div>

      {/* WhatsApp consent (admin, LV#114) */}
      {isAdmin && (
        <div className="toolbar" style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '1rem' }}>
          <button
            onClick={() => window.confirm(t('Add the WhatsApp consent message for {n} numbers to the queue? The messages are sent one by one.', { n: notAsked.length })) && handleSendConsent(notAsked, false)}
            disabled={!notAsked.length || waSending !== null}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', padding: '0.45rem 0.9rem', background: notAsked.length ? '#16a34a' : '#e2e8f0', color: notAsked.length ? '#fff' : '#64748b', border: 'none', borderRadius: 6, cursor: !notAsked.length || waSending !== null ? 'not-allowed' : 'pointer', fontWeight: 600, fontSize: '0.85rem' }}>
            <ChatIcon />
            {waSending === 'bulk' ? t('Sending...') : t('Send consent message to attended students not asked yet ({n})', { n: notAsked.length })}
          </button>
          {waStatus && !waStatus.enabled && (
            <span className="wrap-text" style={{ fontSize: '0.8rem', color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6, padding: '0.3rem 0.6rem' }}>
              {t('WhatsApp sending is off on this server: messages are only logged.')}
            </span>
          )}
        </div>
      )}

      {/* Students table */}
      <div className="table-scroll" style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
              {['#', 'Full Name', 'Student Number', 'Email', 'Mobile', 'Class', 'Sector', 'Language', ...(showExtraDetail ? ['Extra Detail'] : []), 'Registered At', 'Paid', ...(showAttendance ? ['Attended'] : []), ...(isAdmin ? ['WhatsApp'] : []), ''].map(h => (
                <th key={h} style={th}>{t(h)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={11 + (showExtraDetail ? 1 : 0) + (showAttendance ? 1 : 0) + (isAdmin ? 1 : 0)} style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
                  {registrations.length === 0 ? t('No students registered for this exam yet.') : t('No students match the search or filters.')}
                </td>
              </tr>
            ) : filtered.map((r, i) => {
              const paid = Number(r.amount_paid);
              const due = dueOf(r, examCost);
              const remaining = due - paid;
              const fullyPaid = paid >= due;

              return (
                <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                  <td style={{ ...td, color: '#94a3b8' }}>{i + 1}</td>
                  <td style={td}>
                    <WhatsAppConsentTick consent={r.whatsapp_consent} />
                    <button
                      onClick={() => setTicketReg(r)}
                      style={{ background: 'none', border: 'none', color: '#7e22ce', fontWeight: 600, cursor: 'pointer', padding: 0, fontSize: '0.875rem', textDecoration: 'underline' }}>
                      {r.full_name}
                    </button>
                  </td>
                  <td style={td}>
                    <span
                      title={r.partner_name ? t('Partner: {name}', { name: r.partner_name }) : t('No partner')}
                      style={{ cursor: 'help', borderBottom: '1px dotted #94a3b8' }}>
                      {r.student_number}
                    </span>
                  </td>
                  <td style={td}>{r.email}</td>
                  <td style={td}>{r.mobile_number || <span style={{ color: '#cbd5e1' }}>—</span>}</td>
                  <td style={{ ...td, textAlign: 'center' }}>{r.class_level ?? <span style={{ color: '#cbd5e1' }}>—</span>}</td>
                  <td style={td}>{(r.sector && t(r.sector)) || <span style={{ color: '#cbd5e1' }}>—</span>}</td>
                  <td style={td}>{(r.language && t(r.language)) || <span style={{ color: '#cbd5e1' }}>—</span>}</td>
                  {showExtraDetail && <td style={{ ...td, overflowWrap: 'anywhere' }}>{r.extra_detail || <span style={{ color: '#cbd5e1' }}>—</span>}</td>}
                  <td style={td}>{new Date(r.registered_at).toLocaleString()}</td>
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {fullyPaid ? (
                        <button
                          onClick={() => openModal(r)}
                          title={`${t('Paid')}: ${paid.toFixed(2)} AZN${r.payment_method ? ` (${t(paymentMethodLabel(r.payment_method))})` : ''}`}
                          style={{ background: '#16a34a', border: 'none', borderRadius: 6, width: 32, height: 32, cursor: 'pointer', fontSize: '1rem', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          ✓
                        </button>
                      ) : (
                        <button
                          onClick={() => openModal(r)}
                          style={{ background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, padding: '0.25rem 0.7rem', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>
                          {paid > 0 ? `${paid.toFixed(2)} AZN` : t('Pay')}
                        </button>
                      )}
                      {paid > 0 && r.payment_method && (
                        <span style={{ color: '#64748b', fontSize: '0.75rem', fontWeight: 600 }}>
                          {t(paymentMethodLabel(r.payment_method))}
                        </span>
                      )}
                      {!fullyPaid && due > 0 && (
                        <span style={{ color: '#dc2626', fontSize: '0.8rem', fontWeight: 600 }}>
                          -{remaining.toFixed(2)} AZN
                        </span>
                      )}
                      {r.is_course_student && <CourseDiscountBadge student={r} />}
                    </div>
                  </td>
                  {showAttendance && <td style={{ ...td, textAlign: 'center' }}>
                    {attendanceEditable ? (
                      <AttendanceCheckbox
                        checked={isAttended(r)}
                        disabled={paid > 0}
                        busy={attendanceSavingId === r.id}
                        title={paid > 0 ? t('Students with a recorded payment count as attended') : undefined}
                        onChange={(value) => handleAttendance(r, value)}
                      />
                    ) : (
                      <AttendanceStatus attended={isAttended(r)} examStatus={exam.status} />
                    )}
                  </td>}
                  {isAdmin && <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    <WhatsAppConsentCell reg={r} sending={waSending} onSend={() => handleSendConsent([r], true)} />
                  </td>}
                  <td style={{ ...td, whiteSpace: 'nowrap' }}>
                    {paid > 0 ? (
                      <span title={t('Students with a recorded payment cannot be removed')} style={{ color: '#cbd5e1' }}>—</span>
                    ) : (
                      <button
                        onClick={() => openRemoveModal(r)}
                        style={{ background: '#fff', color: '#dc2626', border: '1px solid #fecaca', borderRadius: 6, padding: '0.25rem 0.7rem', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>
                        {t('Remove')}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Removed students (expandable) */}
      <div style={{ marginTop: '1.5rem' }}>
        <button
          type="button"
          onClick={() => setRemovedOpen(o => !o)}
          aria-expanded={removedOpen}
          className="btn-block"
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '0.6rem 1rem', cursor: 'pointer', color: '#b91c1c', fontWeight: 600, fontSize: '0.9rem' }}>
          <span>{removedOpen ? '▾' : '▸'}</span>
          {t('Removed students ({n})', { n: removed.length })}
        </button>
        {removedOpen && (
          <div className="table-scroll" style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden', marginTop: '0.5rem' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                  {['#', 'Full Name', 'Student Number', 'Mobile', 'Reason', 'Removed By', 'Removed At', ''].map(h => (
                    <th key={h} style={th}>{t(h)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {removed.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ padding: '1.5rem', textAlign: 'center', color: '#94a3b8' }}>
                      {t('No students removed from this exam.')}
                    </td>
                  </tr>
                ) : removed.map((r, i) => (
                  <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9', background: i % 2 === 0 ? '#fff' : '#fafafa' }}>
                    <td style={{ ...td, color: '#94a3b8' }}>{i + 1}</td>
                    <td style={{ ...td, fontWeight: 600 }}>{r.full_name}</td>
                    <td style={td}>{r.student_number}</td>
                    <td style={td}>{r.mobile_number || <span style={{ color: '#cbd5e1' }}>—</span>}</td>
                    <td style={{ ...td, overflowWrap: 'anywhere', minWidth: 160 }}>{r.removal_reason}</td>
                    <td style={td}>{r.removed_by_name || <span style={{ color: '#cbd5e1' }}>—</span>}</td>
                    <td style={td}>{new Date(r.removed_at).toLocaleString()}</td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>
                      <button
                        onClick={() => handleRestore(r)}
                        disabled={restoringId === r.id}
                        style={{ background: '#16a34a', color: '#fff', border: 'none', borderRadius: 6, padding: '0.25rem 0.7rem', cursor: restoringId === r.id ? 'not-allowed' : 'pointer', opacity: restoringId === r.id ? 0.7 : 1, fontSize: '0.8rem', fontWeight: 600 }}>
                        {restoringId === r.id ? t('Restoring...') : t('Restore')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Remove Modal */}
      {removeModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }}
          onClick={(e) => { if (e.target === e.currentTarget) closeRemoveModal(); }}>
          <div className="modal-card" style={{ '--modal-w': '420px', background: '#fff', borderRadius: 12, padding: '1.75rem', width: 420, boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
            <h3 style={{ margin: '0 0 0.25rem' }}>{t('Remove from Exam')}</h3>
            <p style={{ margin: '0 0 1.25rem', color: '#64748b', fontSize: '0.875rem', overflowWrap: 'anywhere' }}>
              {t('{name} ({number}) will be removed from {exam}. Their room and seat will be freed.', { name: removeModal.full_name, number: removeModal.student_number, exam: exam.title })}
            </p>
            <label style={{ display: 'block', fontWeight: 500, fontSize: '0.875rem', marginBottom: '0.3rem', color: '#374151' }}>
              {t('Reason')} <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <textarea
              value={removeReason}
              onChange={e => { setRemoveReason(e.target.value); setRemoveError(''); }}
              autoFocus
              rows={4}
              placeholder={t('Why is this student removed from the exam?')}
              style={{ width: '100%', padding: '0.5rem 0.75rem', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.95rem', boxSizing: 'border-box', resize: 'vertical', fontFamily: 'inherit', marginBottom: '1rem' }}
            />
            {removeError && (
              <div style={{ marginBottom: '1rem', color: '#dc2626', fontSize: '0.875rem' }}>{removeError}</div>
            )}
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button onClick={closeRemoveModal}
                style={{ padding: '0.5rem 1.25rem', background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' }}>
                {t('Cancel')}
              </button>
              <button onClick={handleRemove} disabled={removing}
                style={{ padding: '0.5rem 1.5rem', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 6, cursor: removing ? 'not-allowed' : 'pointer', opacity: removing ? 0.7 : 1, fontWeight: 600 }}>
                {removing ? t('Removing...') : t('Remove')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ticket Modal */}
      {ticketReg && exam && (
        <StudentTicket
          data={{
            studentName: ticketReg.full_name,
            studentNumber: ticketReg.student_number,
            studentEmail: ticketReg.email,
            extraDetail: ticketReg.extra_detail || null,
            examTitle: exam.title,
            examDate: exam.scheduled_at,
            examLocation: exam.exam_location,
            roomNumber: ticketReg.room_number,
            seatNumber: ticketReg.seat_number,
          }}
          onClose={() => setTicketReg(null)}
        />
      )}

      {/* Payment Modal */}
      {paymentModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }}
          onClick={(e) => { if (e.target === e.currentTarget) closeModal(); }}>
          <div className="modal-card" style={{ '--modal-w': '360px', background: '#fff', borderRadius: 12, padding: '1.75rem', width: 360, boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
            <h3 style={{ margin: '0 0 0.25rem' }}>{t('Record Payment')}</h3>
            <p style={{ margin: '0 0 1.25rem', color: '#64748b', fontSize: '0.875rem' }}>
              {paymentModal.full_name}
            </p>

            <div style={{ background: '#f8fafc', borderRadius: 8, padding: '0.75rem 1rem', marginBottom: '1.25rem', fontSize: '0.875rem', display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#475569' }}>{t('Exam Cost')}</span>
              <span style={{ fontWeight: 700 }}>{examCost.toFixed(2)} AZN</span>
            </div>
            {paymentModal.is_course_student && (
              <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '0.75rem 1rem', marginTop: '-0.75rem', marginBottom: '1.25rem', fontSize: '0.875rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <span style={{ color: '#475569' }}>Course student <CourseDiscountBadge student={paymentModal} /></span>
                  <span style={{ fontWeight: 700 }}>{dueOf(paymentModal, examCost).toFixed(2)} AZN</span>
                </div>
                {paymentModal.discount_note && (
                  <div style={{ color: '#92400e', marginTop: '0.35rem', overflowWrap: 'anywhere' }}>{paymentModal.discount_note}</div>
                )}
              </div>
            )}

            <label style={{ display: 'block', fontWeight: 500, fontSize: '0.875rem', marginBottom: '0.3rem', color: '#374151' }}>
              {t('Amount Paid (AZN)')}
            </label>
            <div style={{ position: 'relative', marginBottom: '1.5rem' }}>
              <input
                type="number"
                min="0"
                step="0.01"
                value={payInput}
                onChange={e => setPayInput(e.target.value)}
                autoFocus
                onKeyDown={e => e.key === 'Enter' && handleSavePayment()}
                style={{ width: '100%', padding: '0.5rem 3rem 0.5rem 0.75rem', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '1rem', boxSizing: 'border-box' }}
              />
              <span style={{ position: 'absolute', right: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b', fontWeight: 600, fontSize: '0.875rem' }}>AZN</span>
            </div>

            {payInput !== '' && !isNaN(parseFloat(payInput)) && (() => {
              const amt = parseFloat(payInput);
              const rem = dueOf(paymentModal, examCost) - amt;
              return rem > 0 ? (
                <div style={{ marginBottom: '1.25rem', color: '#dc2626', fontSize: '0.875rem', fontWeight: 600 }}>
                  {t('Remaining:')} {rem.toFixed(2)} AZN
                </div>
              ) : (
                <div style={{ marginBottom: '1.25rem', color: '#16a34a', fontSize: '0.875rem', fontWeight: 600 }}>
                  {t('✓ Fully paid')}
                </div>
              );
            })()}

            <PaymentMethodRadio value={payMethod} onChange={(m) => { setPayMethod(m); setPayError(''); }} />

            {payError && (
              <div style={{ marginBottom: '1rem', color: '#dc2626', fontSize: '0.875rem' }}>{payError}</div>
            )}

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button onClick={closeModal}
                style={{ padding: '0.5rem 1.25rem', background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' }}>
                {t('Cancel')}
              </button>
              <button onClick={handleSavePayment} disabled={saving}
                style={{ padding: '0.5rem 1.5rem', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1, fontWeight: 600 }}>
                {saving ? t('Saving...') : t('Save')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const WA_STATUS_LABELS = { accepted: 'Sent', sent: 'Sent', failed: 'Failed', not_sent: 'Not sent', skipped: 'Skipped' };

function ChatIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.5L3 21l2-5.5A8.4 8.4 0 1 1 21 11.5z" />
    </svg>
  );
}

// WhatsApp column: consent state of the student's number, and the consent request button
function WhatsAppConsentCell({ reg, sending, onSend }) {
  const { t } = useLanguage();
  if (!reg.whatsapp_phone) return <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>{t('No valid number')}</span>;
  if (reg.whatsapp_consent === 'opted_in') return <span style={{ color: '#16a34a', fontWeight: 600, fontSize: '0.8rem' }}>{t('Agreed')}</span>;
  if (reg.whatsapp_consent === 'opted_out') return <span style={{ color: '#dc2626', fontWeight: 600, fontSize: '0.8rem' }}>{t('Declined')}</span>;
  const busy = sending === reg.id;
  const pending = reg.whatsapp_consent === 'pending';
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
      {pending && <span style={{ color: '#64748b', fontSize: '0.8rem' }}>{t('Asked')}</span>}
      {!pending && reg.whatsapp_queued && <span style={{ color: '#7c3aed', fontSize: '0.8rem' }}>{t('In queue')}</span>}
      <button onClick={onSend} disabled={sending !== null}
        title={t('Send consent message')}
        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', background: '#fff', color: '#15803d', border: '1px solid #86efac', borderRadius: 6, padding: '0.25rem 0.6rem', cursor: sending !== null ? 'not-allowed' : 'pointer', opacity: sending !== null && !busy ? 0.6 : 1, fontSize: '0.8rem', fontWeight: 600 }}>
        <ChatIcon />
        {busy ? t('Sending...') : pending ? t('Resend') : t('Send consent message')}
      </button>
    </span>
  );
}

const filterSelect = { padding: '0.45rem 0.6rem', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.875rem', background: '#fff' };
const th = { padding: '0.65rem 1rem', textAlign: 'left', fontSize: '0.78rem', fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap' };
const td = { padding: '0.65rem 1rem', fontSize: '0.875rem', color: '#1e293b' };
