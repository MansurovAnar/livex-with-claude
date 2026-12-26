import React, { useEffect, useRef, useState } from 'react';
import { listExams } from '../../api/exams.api';
import { useLanguage } from '../../i18n/LanguageContext';

/**
 * Filter bar of the Students pages (LV#92): attended exams (multi-select of completed
 * exams), class and sector; with `showConsent` (admin) also WhatsApp consent (LV#125). Values map to GET /api/students params via studentFiltersToParams.
 */
const CLASSES = Array.from({ length: 11 }, (_, i) => i + 1);
const SECTORS = ['Azerbaijan', 'Rus'];

export const EMPTY_STUDENT_FILTERS = { examIds: [], classLevel: '', sector: '', whatsappAgreed: false };

export function studentFiltersToParams(f) {
  const params = {};
  if (f.examIds.length) params.exam_ids = f.examIds.join(',');
  if (f.classLevel) params.class_level = f.classLevel;
  if (f.sector) params.sector = f.sector;
  if (f.whatsappAgreed) params.whatsapp_consent = 'opted_in';
  return params;
}

export const studentFiltersActive = (f) => Object.keys(studentFiltersToParams(f)).length > 0;

export default function StudentFilters({ value, onChange, showConsent = false }) {
  const { t } = useLanguage();
  const [exams, setExams] = useState([]);
  const [examsLoading, setExamsLoading] = useState(true);

  useEffect(() => {
    listExams({ status: 'completed', limit: 100 })
      .then(res => setExams(res.data.data.map(e => ({
        value: e.id,
        label: `${e.title} — ${new Date(e.scheduled_at).toLocaleDateString()}`,
      }))))
      .catch(() => setExams([]))
      .finally(() => setExamsLoading(false));
  }, []);

  const set = (key) => (v) => onChange({ ...value, [key]: v });

  return (
    <div className="toolbar student-filters" style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', marginBottom: '1rem' }}>
      <span style={{ fontWeight: 600, fontSize: '0.875rem', color: '#475569' }}>{t('Filter by:')}</span>
      <ExamMultiSelect options={exams} loading={examsLoading} selected={value.examIds} onChange={set('examIds')} />
      <select value={value.classLevel} onChange={e => set('classLevel')(e.target.value)} aria-label={t('Class')} style={filterSelect}>
        <option value="">{t('All classes')}</option>
        {CLASSES.map(c => <option key={c} value={String(c)}>{c}</option>)}
      </select>
      <select value={value.sector} onChange={e => set('sector')(e.target.value)} aria-label={t('Sector')} style={filterSelect}>
        <option value="">{t('All sectors')}</option>
        {SECTORS.map(s => <option key={s} value={s}>{t(s)}</option>)}
      </select>
      {showConsent && (
        <label className="consent-filter" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.875rem', color: '#374151', cursor: 'pointer' }}>
          <input type="checkbox" checked={value.whatsappAgreed} onChange={e => set('whatsappAgreed')(e.target.checked)} style={{ width: 16, height: 16, flex: 'none' }} />
          {t('Agreed to WhatsApp messages')}
        </label>
      )}
      {studentFiltersActive(value) && (
        <button type="button" onClick={() => onChange(EMPTY_STUDENT_FILTERS)}
          style={{ padding: '0.45rem 0.75rem', background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer', color: '#64748b' }}>
          {t('Clear filters')}
        </button>
      )}
    </div>
  );
}

// Dropdown button that opens a checkbox list; students who attended ANY checked exam match
function ExamMultiSelect({ options, loading, selected, onChange }) {
  const { t } = useLanguage();
  const rootRef = useRef(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (v) => onChange(selected.includes(v) ? selected.filter(x => x !== v) : [...selected, v]);
  const label = selected.length === 0
    ? t('Attended exams')
    : selected.length === 1
      ? (options.find(o => o.value === selected[0])?.label ?? t('{n} selected', { n: 1 }))
      : t('Attended: {n} exams', { n: selected.length });

  return (
    <div ref={rootRef} className="exam-multi" style={{ position: 'relative', minWidth: 0 }}>
      <button type="button" onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open} aria-label={t('Attended exams')}
        className="exam-multi-btn"
        style={{ ...filterSelect, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', width: 240, maxWidth: '100%', cursor: 'pointer', textAlign: 'left', color: selected.length ? '#1e293b' : '#475569' }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>{label}</span>
        <span aria-hidden="true" style={{ color: '#94a3b8', flex: 'none' }}>▾</span>
      </button>
      {open && (
        <div role="listbox" aria-multiselectable="true" className="exam-multi-list"
          style={{ position: 'absolute', zIndex: 1200, top: 'calc(100% + 2px)', left: 0, width: 320, maxWidth: 'calc(100vw - 24px)', maxHeight: 280, overflowY: 'auto', background: '#fff', border: '1px solid #cbd5e1', borderRadius: 6, boxShadow: '0 6px 20px rgba(0,0,0,0.12)', padding: '0.25rem 0' }}>
          {loading ? (
            <div style={emptyStyle}>{t('Loading...')}</div>
          ) : options.length === 0 ? (
            <div style={emptyStyle}>{t('No completed exams')}</div>
          ) : options.map(o => (
            <label key={o.value} role="option" aria-selected={selected.includes(o.value)} className="exam-multi-option"
              style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', padding: '0.45rem 0.75rem', fontSize: '0.875rem', cursor: 'pointer', color: '#1e293b' }}>
              <input type="checkbox" checked={selected.includes(o.value)} onChange={() => toggle(o.value)} style={{ width: 16, height: 16, marginTop: 2, flex: 'none' }} />
              <span className="wrap-text">{o.label}</span>
            </label>
          ))}
          {selected.length > 0 && (
            <button type="button" onClick={() => onChange([])}
              style={{ display: 'block', width: '100%', textAlign: 'left', padding: '0.45rem 0.75rem', background: 'none', border: 'none', borderTop: '1px solid #f1f5f9', color: '#64748b', cursor: 'pointer', fontSize: '0.8rem' }}>
              {t('Clear')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const filterSelect = { padding: '0.45rem 0.6rem', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.875rem', background: '#fff' };
const emptyStyle = { padding: '0.5rem 0.75rem', fontSize: '0.875rem', color: '#94a3b8' };
