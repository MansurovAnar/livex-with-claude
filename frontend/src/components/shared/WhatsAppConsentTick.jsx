import React from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';

// LV#114: green tick before a student's name when their WhatsApp number agreed to
// messages ("Bəli", the landing-page form, or set by admin). Shown to admin only.
export default function WhatsAppConsentTick({ consent }) {
  const { user } = useAuth();
  const { t } = useLanguage();
  if (user?.role !== 'admin' || consent !== 'opted_in') return null;
  const label = t('Agreed to WhatsApp messages');
  return (
    <span title={label} aria-label={label} role="img"
      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 16, height: 16, borderRadius: '50%', background: '#16a34a', color: '#fff', fontSize: '0.65rem', fontWeight: 700, marginRight: '0.35rem', verticalAlign: 'middle', flexShrink: 0 }}>
      ✓
    </span>
  );
}
