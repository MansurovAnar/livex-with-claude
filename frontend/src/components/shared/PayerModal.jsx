import React, { useEffect, useMemo, useState } from 'react';
import apiClient from '../../api/apiClient';
import { updateAttendance, updatePayer } from '../../api/registrations.api';
import { useLanguage } from '../../i18n/LanguageContext';
import SearchableSelect from './SearchableSelect';

const TEXT_VALUE = '__text__';

// LV#69: asks who is going to pay for a student who has not paid yet: a partner from the
// list or, if not found there, a typed name.
// markAttended: opened by ticking "attended" — saving (or skipping) also ticks it.
// onSaved receives the registration fields that changed.
export default function PayerModal({ reg, markAttended = false, onClose, onSaved }) {
  const { t, tError } = useLanguage();
  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payer, setPayer] = useState({ partner_id: reg.payer_partner_id || null, name: reg.payer_name || '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient.get('/partners')
      .then(res => setPartners(res.data.data))
      .catch(err => setError(tError(err, 'Failed to load partners')))
      .finally(() => setLoading(false));
  }, []);

  const options = useMemo(() => {
    const active = partners.filter(p => p.is_active);
    const nameCount = {};
    active.forEach(p => { nameCount[p.full_name] = (nameCount[p.full_name] || 0) + 1; });
    const list = active.map(p => ({
      value: p.id,
      // Partners sharing a name are told apart by their school
      label: nameCount[p.full_name] > 1 && p.school ? `${p.full_name} (${p.school})` : p.full_name,
      name: p.full_name,
    }));
    // Keep the current choice selectable: a typed name, or a partner no longer in the list
    const current = payer.partner_id || (payer.name ? TEXT_VALUE : null);
    if (current && !list.some(o => o.value === current)) list.unshift({ value: current, label: payer.name, name: payer.name });
    return list;
  }, [partners, payer]);

  const hasPayer = !!(payer.partner_id || payer.name);

  const submit = async (withPayer) => {
    // An existing payer may be cleared, but there is nothing to save without one
    if (withPayer && !hasPayer && !reg.payer_name) {
      setError(t('Select a partner or add a name.'));
      return;
    }
    const body = { partner_id: payer.partner_id, name: payer.partner_id ? null : payer.name };
    const changes = withPayer ? { payer_partner_id: payer.partner_id, payer_name: payer.name || null } : {};
    setSaving(true);
    setError('');
    try {
      if (markAttended) {
        await updateAttendance(reg.id, true, withPayer ? body : undefined);
        onSaved({ ...changes, attended: true, is_attended: true });
      } else {
        await updatePayer(reg.id, body);
        onSaved(changes);
      }
    } catch (err) {
      setError(tError(err, markAttended ? 'Failed to save attendance' : 'Failed to save payer'));
      setSaving(false);
    }
  };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50 }}
      onClick={(e) => { if (e.target === e.currentTarget && !saving) onClose(); }}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="payer-title"
        style={{ '--modal-w': '420px', background: '#fff', borderRadius: 12, padding: '1.75rem', width: 420, boxShadow: '0 20px 60px rgba(0,0,0,0.2)' }}>
        <h3 id="payer-title" style={{ margin: '0 0 0.25rem' }}>{t('Who is going to pay for this student?')}</h3>
        <p style={{ margin: '0 0 1.25rem', color: '#64748b', fontSize: '0.875rem', overflowWrap: 'anywhere' }}>
          {reg.full_name} ({reg.student_number})
        </p>
        <label htmlFor="payer-select" style={{ display: 'block', fontWeight: 500, fontSize: '0.875rem', marginBottom: '0.3rem', color: '#374151' }}>
          {t('Payer')}
        </label>
        <SearchableSelect
          id="payer-select"
          options={options}
          value={payer.partner_id || (payer.name ? TEXT_VALUE : '')}
          loading={loading}
          disabled={saving}
          placeholder={t('Search partners or type a name...')}
          onChange={(value, opt) => {
            setError('');
            setPayer({ partner_id: value && value !== TEXT_VALUE ? value : null, name: opt?.name || '' });
          }}
          onCreate={(text) => { setError(''); setPayer({ partner_id: null, name: text }); }}
        />
        <p style={{ margin: '0.35rem 0 1.25rem', color: '#94a3b8', fontSize: '0.8rem' }}>
          {t('If the payer is not a partner, type the name and choose "Add".')}
        </p>
        {error && <div style={{ marginBottom: '1rem', color: '#dc2626', fontSize: '0.875rem' }}>{error}</div>}
        <div className="wrap-mobile" style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} disabled={saving} style={secondaryBtn}>{t('Cancel')}</button>
          {markAttended && (
            <button type="button" onClick={() => submit(false)} disabled={saving}
              title={t('Mark as attended without a payer')} style={secondaryBtn}>
              {t('Skip')}
            </button>
          )}
          <button type="button" onClick={() => submit(true)} disabled={saving}
            style={{ padding: '0.5rem 1.5rem', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1, fontWeight: 600 }}>
            {saving ? t('Saving...') : t('Save')}
          </button>
        </div>
      </div>
    </div>
  );
}

// Table cell: the payer (click to change), or a "Set payer" button while money is still owed.
export function PayerCell({ reg, owes, onEdit }) {
  const { t } = useLanguage();
  if (!reg.payer_name && !owes) return <span style={{ color: '#cbd5e1' }}>—</span>;
  return (
    <button type="button" onClick={() => onEdit(reg)} title={t('Who is going to pay for this student?')}
      style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600, textAlign: 'left', overflowWrap: 'anywhere', color: reg.payer_name ? '#1e293b' : '#2563eb', textDecoration: 'underline' }}>
      {reg.payer_name || t('Set payer')}
    </button>
  );
}

const secondaryBtn = { padding: '0.5rem 1.25rem', background: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: 6, cursor: 'pointer' };
