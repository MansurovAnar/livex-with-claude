import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLanguage } from '../../i18n/LanguageContext';
import { PolicyLangToggle, PolicyText } from '../../components/shared/PrivacyPolicy';

// Public privacy policy at /privacy-policy (LV#109). ?lang=en or ?lang=az opens it in that language,
// so the English version can be linked directly; without it, Azerbaijani like the landing page.
export default function PrivacyPolicyPage() {
  const { t, preferLang } = useLanguage();
  const [params] = useSearchParams();
  const [lang, setLang] = useState(params.get('lang') === 'en' ? 'en' : 'az');

  // A first-time visitor gets the page around the policy in the language the link opened it in
  useEffect(() => { preferLang(lang); }, [preferLang]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ minHeight: '100vh', background: '#eef4ff', padding: '2rem 12px', boxSizing: 'border-box', fontFamily: "'Montserrat', system-ui, sans-serif" }}>
      <main className="policy-page-card" style={{ maxWidth: 800, margin: '0 auto', background: '#fff', borderRadius: 20, padding: '2rem 2.5rem', boxShadow: '0 24px 60px rgba(30,64,175,0.14)' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', marginBottom: '1.5rem' }}>
          <Link to="/" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: '#2563eb', fontWeight: 600, textDecoration: 'none' }}>← {t('Home page')}</Link>
          <PolicyLangToggle lang={lang} onChange={setLang} />
        </div>
        <PolicyText lang={lang} TitleTag="h1" />
      </main>
    </div>
  );
}
