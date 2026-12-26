import React, { useEffect, useState } from 'react';
import { listStudents, updateStudent, deleteStudent } from '../../api/students.api';
import { useAuth } from '../../contexts/AuthContext';
import { PageSizeSelect, PaginationBar } from '../../components/shared/Pagination';
import CourseDiscountBadge from '../../components/shared/CourseDiscountBadge';
import WhatsAppConsentTick from '../../components/shared/WhatsAppConsentTick';
import MarketingModal from '../../components/shared/MarketingModal';
import StudentExamsModal from '../../components/shared/StudentExamsModal';
import StudentFilters, { EMPTY_STUDENT_FILTERS, studentFiltersToParams } from '../../components/shared/StudentFilters';
import { useLanguage } from '../../i18n/LanguageContext';
import { nameInputValue } from '../../utils/nameCase';

const CLASSES = Array.from({ length: 11 }, (_, i) => i + 1);
const SECTORS = ['Azerbaijan', 'Rus'];
const LANGUAGES = ['English', 'Russian', 'German', 'French'];

export default function StudentsPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [editingStudent, setEditingStudent] = useState(null);
  const [examsStudent, setExamsStudent] = useState(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState(EMPTY_STUDENT_FILTERS);
  const [appliedSearch, setAppliedSearch] = useState(''); // search of the list on screen
  const [marketingOpen, setMarketingOpen] = useState(false);

  const load = (q = '', p = 1, l = limit, f = filters) => {
    setLoading(true);
    const params = { page: p, limit: l, ...studentFiltersToParams(f) };
    if (q) params.search = q;
    return listStudents(params)
      .then(res => {
        const { data, meta } = res.data;
        const lastPage = Math.max(1, Math.ceil(meta.total / l));
        // Current page became empty (e.g. last item removed) — step back
        if (p > lastPage) return load(q, lastPage, l, f);
        setStudents(data); setTotal(meta.total); setPage(p); setAppliedSearch(q);
      })
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const handleFiltersChange = (f) => { setFilters(f); load(search, 1, limit, f); };

  const handleDelete = async (id) => {
    if (!confirm(t('Remove this student?'))) return;
    await deleteStudent(id);
    load(search, page);
  };

  const handleLimitChange = (l) => { setLimit(l); load(search, 1, l); };

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 1rem', justifyContent: 'space-between', alignItems: 'center' }}>
        <h2>{t('Students')}</h2>
        {user?.role === 'admin' && (
          <button onClick={() => setMarketingOpen(true)}
            style={{ padding: '0.5rem 1rem', background: '#16a34a', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>
            {t('Marketing over WP')}
          </button>
        )}
      </div>
      <div className="toolbar" style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem' }}>
        <input value={search} onChange={e => setSearch(e.target.value)} onKeyDown={e => e.key === 'Enter' && load(search)}
          placeholder={t('Search...')} style={{ flex: 1, padding: '0.5rem', border: '1px solid #cbd5e1', borderRadius: 4 }} />
        <button onClick={() => load(search)} style={{ padding: '0.5rem 1rem', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>{t('Search')}</button>
      </div>
      <StudentFilters value={filters} onChange={handleFiltersChange} showConsent={user?.role === 'admin'} />
      <div className="pagination-top" style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '0.5rem' }}>
        <PageSizeSelect limit={limit} onLimitChange={handleLimitChange} />
      </div>
      {loading ? <p>{t('Loading...')}</p> : (
        <>
        <div className="table-scroll">
        <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff', borderRadius: 8, overflow: 'hidden' }}>
          <thead style={{ background: '#f1f5f9' }}>
            <tr>{['Number', 'Name', 'Email', 'Mobile', 'Class', 'Sector', 'Language', ''].map(h => <th key={h} className={['Email', 'Sector', 'Language'].includes(h) ? 'hide-mobile' : undefined} style={th}>{t(h)}</th>)}</tr>
          </thead>
          <tbody>
            {students.map(s => (
              <tr key={s.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={td}>{s.student_number}</td>
                <td style={td}><WhatsAppConsentTick consent={s.whatsapp_consent} />{s.full_name}{s.is_course_student && <> <CourseDiscountBadge student={s} courseLabel /></>}</td>
                <td className="hide-mobile" style={td}>{s.email}</td>
                <td style={td}>{s.mobile_number || <span style={{ color: '#cbd5e1' }}>—</span>}</td>
                <td style={td}>{s.class_level ?? <span style={{ color: '#cbd5e1' }}>—</span>}</td>
                <td className="hide-mobile" style={td}>{(s.sector && t(s.sector)) || <span style={{ color: '#cbd5e1' }}>—</span>}</td>
                <td className="hide-mobile" style={td}>{(s.language && t(s.language)) || <span style={{ color: '#cbd5e1' }}>—</span>}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>
                  <button onClick={() => setExamsStudent(s)} style={actionBtn('#ea580c')}>{t('Exams')}</button>
                  {user?.role === 'admin' && (
                    <button onClick={() => setEditingStudent(s)} style={actionBtn('#475569')}>{t('Edit')}</button>
                  )}
                  <button onClick={() => handleDelete(s.id)} style={actionBtn('#dc2626')}>{t('Remove')}</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <PaginationBar page={page} limit={limit} total={total} onPageChange={p => load(search, p)} />
        </>
      )}

      {marketingOpen && (
        <MarketingModal
          params={{ ...studentFiltersToParams(filters), ...(appliedSearch && { search: appliedSearch }) }}
          onClose={() => setMarketingOpen(false)}
        />
      )}

      {examsStudent && <StudentExamsModal student={examsStudent} onClose={() => setExamsStudent(null)} />}

      {editingStudent && (
        <EditStudentModal
          student={editingStudent}
          onClose={() => setEditingStudent(null)}
          onSaved={() => { setEditingStudent(null); load(search, page); }}
        />
      )}
    </div>
  );
}

function EditStudentModal({ student, onClose, onSaved }) {
  const { t, tError } = useLanguage();
  const [form, setForm] = useState({
    student_number: student.student_number,
    full_name: student.full_name,
    email: student.email,
    mobile_number: student.mobile_number || '',
    class_level: student.class_level ?? '',
    sector: student.sector || '',
    language: student.language || '',
    photo_url: student.photo_url || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleChange = e => { const value = nameInputValue(e.target); setForm(f => ({ ...f, [e.target.name]: value })); };

  const handleSubmit = async e => {
    e.preventDefault();
    setError('');
    if (!/^\d{1,7}$/.test(form.student_number)) {
      setError(t('Student number must be 1-7 digits'));
      return;
    }
    setSaving(true);
    try {
      await updateStudent(student.id, {
        student_number: form.student_number,
        full_name: form.full_name,
        email: form.email,
        mobile_number: form.mobile_number || null,
        class_level: form.class_level ? Number(form.class_level) : null,
        sector: form.sector || null,
        language: form.language || null,
        photo_url: form.photo_url || null,
      });
      onSaved();
    } catch (err) {
      setError(tError(err, 'Failed to save changes'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-card" style={{ '--modal-w': '480px', background: '#fff', borderRadius: 12, padding: '2rem', width: '100%', maxWidth: 480, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 8px 32px rgba(0,0,0,0.18)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>{t('Edit Student')}</h2>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#64748b', lineHeight: 1 }}>✕</button>
        </div>

        {error && (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '0.75rem 1rem', borderRadius: 6, marginBottom: '1rem', fontSize: '0.875rem' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div style={fieldStyle}>
            <label style={labelStyle}>{t('Student Number')} <span style={{ color: '#dc2626' }}>*</span></label>
            <input name="student_number" value={form.student_number} onChange={handleChange} required maxLength={7} inputMode="numeric" pattern="\d{1,7}" title={t('1-7 digits')} style={inputStyle} />
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>{t('Full Name')} <span style={{ color: '#dc2626' }}>*</span></label>
            <input name="full_name" value={form.full_name} onChange={handleChange} required style={inputStyle} />
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>{t('Email')} <span style={{ color: '#dc2626' }}>*</span></label>
            <input name="email" type="email" value={form.email} onChange={handleChange} required style={inputStyle} />
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>{t('Mobile Number')}</label>
            <input name="mobile_number" value={form.mobile_number} onChange={handleChange} maxLength={10} style={inputStyle} />
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>{t('Class')}</label>
            <select name="class_level" value={form.class_level} onChange={handleChange} style={inputStyle}>
              <option value="">{t('Select class...')}</option>
              {CLASSES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>{t('Sector')}</label>
            <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              {SECTORS.map(s => (
                <label key={s} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.875rem', fontWeight: 500, color: '#374151' }}>
                  <input type="radio" name="sector" value={s} checked={form.sector === s} onChange={handleChange} style={{ width: 16, height: 16 }} />
                  {t(s)}
                </label>
              ))}
              {form.sector && (
                <button type="button" onClick={() => setForm(f => ({ ...f, sector: '' }))}
                  style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '0.8rem' }}>
                  {t('Clear')}
                </button>
              )}
            </div>
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>{t('Language')}</label>
            <select name="language" value={form.language} onChange={handleChange} style={inputStyle}>
              <option value="">{t('Select language...')}</option>
              {LANGUAGES.map(l => <option key={l} value={l}>{t(l)}</option>)}
            </select>
          </div>
          <div style={fieldStyle}>
            <label style={labelStyle}>{t('Photo URL')}</label>
            <input name="photo_url" value={form.photo_url} onChange={handleChange} style={inputStyle} />
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
            <button type="button" onClick={onClose}
              style={{ padding: '0.55rem 1.25rem', background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer', fontSize: '0.9rem' }}>
              {t('Cancel')}
            </button>
            <button type="submit" disabled={saving}
              style={{ padding: '0.55rem 1.5rem', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, cursor: saving ? 'not-allowed' : 'pointer', fontSize: '0.9rem', opacity: saving ? 0.7 : 1 }}>
              {saving ? t('Saving...') : t('Save Changes')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

const th = { padding: '0.75rem', textAlign: 'left', fontSize: '0.875rem', fontWeight: 600 };
const td = { padding: '0.75rem', fontSize: '0.875rem' };
const actionBtn = bg => ({ background: bg, color: '#fff', border: 'none', borderRadius: 4, padding: '0.2rem 0.5rem', cursor: 'pointer', fontSize: '0.75rem', marginRight: '0.25rem' });
const inputStyle = { width: '100%', padding: '0.5rem 0.75rem', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.95rem', boxSizing: 'border-box' };
const labelStyle = { display: 'block', fontWeight: 500, fontSize: '0.875rem', marginBottom: '0.3rem', color: '#374151' };
const fieldStyle = { marginBottom: '1.1rem' };
