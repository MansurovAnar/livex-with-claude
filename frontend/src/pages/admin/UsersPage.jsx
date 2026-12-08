import React, { useEffect, useState } from 'react';
import apiClient from '../../api/apiClient';
import { useLanguage } from '../../i18n/LanguageContext';

const ROLES = ['admin', 'security', 'viewer', 'reception', 'partner', 'telesales'];

const emptyForm = { full_name: '', email: '', password: '', role: 'security', school: '', school_address: '', number_of_students: '', initial_student_number: '' };
const STUDENT_NUMBER_RE = /^\d{1,7}$/;

export default function UsersPage() {
  const { t, tError } = useLanguage();
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [schools, setSchools] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [editingPartner, setEditingPartner] = useState(null);

  const load = () => apiClient.get('/users').then(res => setUsers(res.data.data)).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (form.role === 'partner' && schools.length === 0) {
      apiClient.get('/schools').then(res => setSchools(res.data.data));
    }
  }, [form.role]);

  const handleChange = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

  const handleSchoolSelect = (e) => {
    const schoolId = e.target.value;
    const school = schools.find(s => s.id === schoolId);
    if (school) {
      const total = (Number(school.students_1_to_7) || 0) + (Number(school.students_8_to_11) || 0);
      setForm(f => ({ ...f, school: school.name, school_address: school.location, number_of_students: total }));
    } else {
      setForm(f => ({ ...f, school: '', school_address: '', number_of_students: '' }));
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault(); setError('');
    if (form.password !== confirmPassword) {
      setError(t('Passwords do not match'));
      return;
    }
    if (form.role === 'partner' && !STUDENT_NUMBER_RE.test(form.initial_student_number)) {
      setError(t('Starting student number must be 1-7 digits'));
      return;
    }
    try {
      await apiClient.post('/users', form);
      setForm(emptyForm);
      setConfirmPassword('');
      load();
    } catch (err) {
      setError(tError(err, 'Failed to create user'));
    }
  };

  const handleToggle = async (id, is_active) => {
    setError('');
    try {
      await apiClient.put(`/users/${id}`, { is_active: !is_active });
      load();
    } catch (err) {
      setError(tError(err, 'Failed to update user'));
    }
  };

  if (loading) return <p>{t('Loading...')}</p>;

  const isPartner = form.role === 'partner';

  return (
    <div className="stack-mobile" style={{ display: 'flex', gap: '2rem' }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h2>{t('Users')}</h2>
        <div className="table-scroll">
        <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff', borderRadius: 8, overflow: 'hidden' }}>
          <thead style={{ background: '#f1f5f9' }}>
            <tr>{['Name', 'Email', 'Role', 'School', 'Status', ''].map(h => <th key={h} style={th}>{t(h)}</th>)}</tr>
          </thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                <td style={td}>{u.full_name}</td>
                <td style={td}>{u.email}</td>
                <td style={td}>
                  <span style={{ background: roleColor(u.role), color: '#fff', padding: '0.15rem 0.5rem', borderRadius: 12, fontSize: '0.75rem' }}>{t(u.role)}</span>
                </td>
                <td style={td}>
                  {u.school ? (
                    <span title={t('{address} • {n} students • starts at {num}', { address: u.school_address, n: u.number_of_students, num: u.initial_student_number })} style={{ fontSize: '0.8rem', color: '#475569' }}>
                      {u.school}
                    </span>
                  ) : <span style={{ color: '#cbd5e1' }}>—</span>}
                </td>
                <td style={td}>{u.is_active ? <span style={{ color: '#16a34a' }}>{t('Active')}</span> : <span style={{ color: '#dc2626' }}>{t('Inactive')}</span>}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>
                  {u.role === 'partner' && (
                    <button onClick={() => setEditingPartner(u)} style={{ background: '#475569', color: '#fff', border: 'none', borderRadius: 4, padding: '0.2rem 0.5rem', cursor: 'pointer', fontSize: '0.75rem', marginRight: '0.25rem' }}>
                      {t('Edit')}
                    </button>
                  )}
                  <button onClick={() => handleToggle(u.id, u.is_active)} style={{ background: u.is_active ? '#dc2626' : '#16a34a', color: '#fff', border: 'none', borderRadius: 4, padding: '0.2rem 0.5rem', cursor: 'pointer', fontSize: '0.75rem' }}>
                    {u.is_active ? t('Deactivate') : t('Activate')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      <div className="full-mobile" style={{ width: 300 }}>
        <h3>{t('Create User')}</h3>
        {error && <div style={{ color: '#dc2626', marginBottom: '0.5rem', fontSize: '0.875rem' }}>{error}</div>}
        <form onSubmit={handleCreate} style={{ background: '#fff', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          {[['full_name', 'Full Name', 'text'], ['email', 'Email', 'email'], ['password', 'Password', 'password']].map(([name, label, type]) => (
            <div key={name} style={{ marginBottom: '0.75rem' }}>
              <label style={labelStyle}>{t(label)}</label>
              {type === 'password' ? (
                <div style={{ position: 'relative' }}>
                  <input type={showPassword ? 'text' : 'password'} name={name} value={form[name]} onChange={handleChange} required minLength={8} style={{ ...inputStyle, paddingRight: '2.2rem' }} />
                  <button type="button" onClick={() => setShowPassword(s => !s)} title={showPassword ? t('Hide password') : t('Show password')} aria-label={showPassword ? t('Hide password') : t('Show password')} style={eyeButton}>
                    <EyeIcon off={showPassword} />
                  </button>
                </div>
              ) : (
                <input type={type} name={name} value={form[name]} onChange={handleChange} required style={inputStyle} />
              )}
            </div>
          ))}

          <div style={{ marginBottom: '0.75rem' }}>
            <label style={labelStyle}>{t('Confirm Password')}</label>
            <input type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required style={inputStyle} />
            {confirmPassword && form.password !== confirmPassword && (
              <div style={{ color: '#dc2626', fontSize: '0.75rem', marginTop: '0.2rem' }}>{t('Passwords do not match')}</div>
            )}
          </div>

          <div style={{ marginBottom: '0.75rem' }}>
            <label style={labelStyle}>{t('Role')}</label>
            <select name="role" value={form.role} onChange={handleChange} style={inputStyle}>
              {ROLES.map(r => <option key={r} value={r}>{t(r.charAt(0).toUpperCase() + r.slice(1))}</option>)}
            </select>
          </div>

          {/* Partner-only fields */}
          {isPartner && (
            <div style={{ background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 6, padding: '0.75rem', marginBottom: '0.75rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
                {t('Partner Details')}
              </div>
              <div style={{ marginBottom: '0.6rem' }}>
                <label style={labelStyle}>{t('School')} <span style={{ color: '#dc2626' }}>*</span></label>
                <select onChange={handleSchoolSelect} required={isPartner} style={inputStyle} defaultValue="">
                  <option value="">{t('— Select school —')}</option>
                  {schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div style={{ marginBottom: '0.6rem' }}>
                <label style={labelStyle}>{t('School Address')} <span style={{ color: '#dc2626' }}>*</span></label>
                <input type="text" name="school_address" value={form.school_address} onChange={handleChange} required={isPartner} placeholder={t('Full address')} style={inputStyle} />
              </div>
              <div style={{ marginBottom: '0.6rem' }}>
                <label style={labelStyle}>{t('Number of Students')} <span style={{ color: '#dc2626' }}>*</span></label>
                <input type="number" name="number_of_students" value={form.number_of_students} onChange={handleChange} required={isPartner} min="0" placeholder="0" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>{t('Starting Student Number')} <span style={{ color: '#dc2626' }}>*</span></label>
                <input type="text" inputMode="numeric" name="initial_student_number" value={form.initial_student_number} onChange={handleChange} required={isPartner} maxLength={7} pattern="\d{1,7}" title={t('1-7 digits')} placeholder={t('e.g. 1000')} style={inputStyle} />
              </div>
            </div>
          )}

          <button type="submit" style={{ width: '100%', padding: '0.5rem', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 4, cursor: 'pointer' }}>
            {t('Create')}
          </button>
        </form>
      </div>

      {editingPartner && (
        <EditPartnerModal
          partner={editingPartner}
          onClose={() => setEditingPartner(null)}
          onSaved={() => { setEditingPartner(null); load(); }}
        />
      )}
    </div>
  );
}

function EditPartnerModal({ partner, onClose, onSaved }) {
  const { t, tError } = useLanguage();
  const [form, setForm] = useState({
    full_name: partner.full_name,
    email: partner.email,
    school: partner.school || '',
    school_address: partner.school_address || '',
    number_of_students: partner.number_of_students ?? '',
    initial_student_number: partner.initial_student_number || '',
  });
  const [schools, setSchools] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient.get('/schools').then(res => setSchools(res.data.data)).catch(() => {});
  }, []);

  const handleChange = e => setForm(f => ({ ...f, [e.target.name]: e.target.value }));

  // The partner's current school may be inactive or not in the schools list — keep it selectable
  const selectedSchool = schools.find(s => s.name === form.school);
  const currentNotListed = form.school && !selectedSchool;

  const handleSchoolSelect = e => {
    const school = schools.find(s => s.id === e.target.value);
    if (school) {
      const total = (Number(school.students_1_to_7) || 0) + (Number(school.students_8_to_11) || 0);
      setForm(f => ({ ...f, school: school.name, school_address: school.location || '', number_of_students: total }));
    } else if (e.target.value === '') {
      setForm(f => ({ ...f, school: '' }));
    }
  };

  const handleSubmit = async e => {
    e.preventDefault(); setError('');
    if (!STUDENT_NUMBER_RE.test(form.initial_student_number)) {
      setError(t('Starting student number must be 1-7 digits'));
      return;
    }
    setSaving(true);
    try {
      await apiClient.put(`/users/${partner.id}`, form);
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
      <div className="modal-card" style={{ '--modal-w': '400px', background: '#fff', borderRadius: 12, padding: '1.5rem', width: '100%', maxWidth: 400, maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 8px 32px rgba(0,0,0,0.18)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <h3 style={{ margin: 0 }}>{t('Edit Partner')}</h3>
          <button onClick={onClose} style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#64748b', lineHeight: 1 }}>✕</button>
        </div>
        {error && <div style={{ color: '#dc2626', marginBottom: '0.5rem', fontSize: '0.875rem' }}>{error}</div>}
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: '0.75rem' }}>
            <label style={labelStyle}>{t('Full Name')}</label>
            <input type="text" name="full_name" value={form.full_name} onChange={handleChange} required style={inputStyle} />
          </div>
          <div style={{ marginBottom: '0.75rem' }}>
            <label style={labelStyle}>{t('Email')}</label>
            <input type="email" name="email" value={form.email} onChange={handleChange} required style={inputStyle} />
          </div>
          <div style={{ background: '#f5f3ff', border: '1px solid #ddd6fe', borderRadius: 6, padding: '0.75rem', marginBottom: '0.75rem' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#7c3aed', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
              {t('Partner Details')}
            </div>
            <div style={{ marginBottom: '0.6rem' }}>
              <label style={labelStyle}>{t('School')} <span style={{ color: '#dc2626' }}>*</span></label>
              <select value={selectedSchool ? selectedSchool.id : (currentNotListed ? '__current' : '')} onChange={handleSchoolSelect} required style={inputStyle}>
                <option value="">{t('— Select school —')}</option>
                {currentNotListed && <option value="__current">{form.school}</option>}
                {schools.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              {partner.school && form.school !== partner.school && (
                <div style={{ fontSize: '0.72rem', color: '#b45309', marginTop: '0.3rem' }}>
                  {t('Changing the school changes which exams this partner sees. Existing students and registrations are not changed.')}
                </div>
              )}
            </div>
            <div style={{ marginBottom: '0.6rem' }}>
              <label style={labelStyle}>{t('School Address')} <span style={{ color: '#dc2626' }}>*</span></label>
              <input type="text" name="school_address" value={form.school_address} onChange={handleChange} required placeholder={t('Full address')} style={inputStyle} />
            </div>
            <div style={{ marginBottom: '0.6rem' }}>
              <label style={labelStyle}>{t('Number of Students')} <span style={{ color: '#dc2626' }}>*</span></label>
              <input type="number" name="number_of_students" value={form.number_of_students} onChange={handleChange} required min="0" step="1" placeholder="0" style={inputStyle} />
            </div>
            <label style={labelStyle}>{t('Starting Student Number')} <span style={{ color: '#dc2626' }}>*</span></label>
            <input type="text" inputMode="numeric" name="initial_student_number" value={form.initial_student_number} onChange={handleChange} required maxLength={7} pattern="\d{1,7}" title={t('1-7 digits')} style={inputStyle} />
            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.3rem' }}>
              {t('Used only while the partner has no students; otherwise the next number is the highest existing one + 1.')}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
            <button type="button" onClick={onClose} style={{ padding: '0.45rem 1rem', background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 4, cursor: 'pointer' }}>{t('Cancel')}</button>
            <button type="submit" disabled={saving} style={{ padding: '0.45rem 1rem', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 4, cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1 }}>
              {saving ? t('Saving...') : t('Save')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function EyeIcon({ off }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
      {off && <line x1="3" y1="3" x2="21" y2="21" />}
    </svg>
  );
}

function roleColor(role) {
  return { admin: '#dc2626', security: '#0369a1', viewer: '#64748b', reception: '#7e22ce', partner: '#059669', telesales: '#c2410c' }[role] || '#475569';
}

const th = { padding: '0.75rem', textAlign: 'left', fontSize: '0.875rem', fontWeight: 600 };
const td = { padding: '0.75rem', fontSize: '0.875rem' };
const inputStyle = { width: '100%', padding: '0.4rem', border: '1px solid #cbd5e1', borderRadius: 4, fontSize: '0.875rem', boxSizing: 'border-box' };
const eyeButton = { position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', padding: 2, display: 'flex' };
const labelStyle = { display: 'block', fontSize: '0.85rem', marginBottom: '0.2rem' };
