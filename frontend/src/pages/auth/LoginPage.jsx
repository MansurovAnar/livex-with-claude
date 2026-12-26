import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import BrandName from '../../components/shared/BrandName';
import LanguageSwitch from '../../components/shared/LanguageSwitch';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const { state } = useLocation();
  const { t, tError } = useLanguage();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = await login(email, password);
      // Shared leads link opened while signed out (LV#101): keep its filters
      const from = state?.from;
      if (from?.pathname === '/telesales' && from.search && ['telesales', 'admin'].includes(user.role)) {
        navigate(`/telesales${from.search}`, { replace: true });
      }
      else if (user.role === 'admin') navigate('/admin');
      else if (user.role === 'security') navigate('/security');
      else if (user.role === 'reception') navigate('/reception');
      else if (user.role === 'partner') navigate('/partner');
      else if (user.role === 'telesales') navigate('/telesales');
      else navigate('/monitor');
    } catch (err) {
      setError(tError(err, 'Login failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', background: '#f1f5f9' }}>
      <form onSubmit={handleSubmit} className="login-card" style={{ background: '#fff', padding: '2rem', borderRadius: 8, width: 360, boxShadow: '0 2px 8px rgba(0,0,0,0.1)' }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <LanguageSwitch tone="light" />
        </div>
        <h2 style={{ margin: '1.25rem 0 1.5rem' }}><BrandName style={{ justifyContent: 'center' }} /></h2>
        {error && <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '0.5rem', borderRadius: 4, marginBottom: '1rem' }}>{error}</div>}
        <label style={labelStyle}>{t('Email')}</label>
        <input type="email" value={email} onChange={e => setEmail(e.target.value)} required style={inputStyle} />
        <label style={labelStyle}>{t('Password')}</label>
        <input type="password" value={password} onChange={e => setPassword(e.target.value)} required style={inputStyle} />
        <button type="submit" disabled={loading} style={btnStyle}>{loading ? t('Signing in...') : t('Sign In')}</button>
        {/* "Become Partner" application page (LV#35) */}
        <div style={{ marginTop: '1rem', textAlign: 'center', fontSize: '0.9rem' }}>
          <Link to="/become_partner" style={{ color: '#2563eb', fontWeight: 600, textDecoration: 'none' }}>{t('Become Partner')}</Link>
        </div>
      </form>
    </div>
  );
}

const labelStyle = { display: 'block', marginBottom: '0.25rem', fontSize: '0.875rem', fontWeight: 500 };
const inputStyle = { width: '100%', padding: '0.5rem', marginBottom: '1rem', border: '1px solid #cbd5e1', borderRadius: 4, fontSize: '1rem', boxSizing: 'border-box' };
const btnStyle = { width: '100%', padding: '0.6rem', background: '#2563eb', color: '#fff', border: 'none', borderRadius: 4, fontSize: '1rem', cursor: 'pointer' };
