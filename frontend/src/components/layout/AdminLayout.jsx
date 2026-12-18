import React, { useEffect, useState } from 'react';
import { Outlet, NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import useIsMobile from '../../hooks/useIsMobile';
import useDueCallbacks from '../../hooks/useDueCallbacks';
import useNewPartnerApplications from '../../hooks/useNewPartnerApplications';
import usePendingRemovalApplications from '../../hooks/usePendingRemovalApplications';
import { useLanguage } from '../../i18n/LanguageContext';
import LanguageSwitch from '../shared/LanguageSwitch';

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const { t } = useLanguage();
  const dueCallbacks = useDueCallbacks([location.pathname]);
  const newPartnerApplications = useNewPartnerApplications([location.pathname]);
  const pendingRemovals = usePendingRemovalApplications([location.pathname]);

  const handleLogout = async () => { await logout(); navigate('/login'); };

  useEffect(() => { setOpen(false); }, [location.pathname]);

  return (
    <div className="app-shell" style={{ display: 'flex', minHeight: '100vh' }}>
      <div className="app-topbar" style={{ display: 'none', alignItems: 'center', gap: 12, background: '#1e293b', color: '#fff', padding: '8px 12px' }}>
        <button aria-label={t('Open menu')} onClick={() => setOpen(true)}
          style={{ background: 'none', border: '1px solid #475569', color: '#fff', borderRadius: 6, fontSize: '1.25rem', padding: '0 12px', cursor: 'pointer' }}>☰</button>
        <span style={{ fontWeight: 'bold' }}>{t('Exam Control')}</span>
      </div>
      {open && isMobile && <div className="app-backdrop" onClick={() => setOpen(false)} />}
      <nav className={`app-sidebar${open ? ' open' : ''}`} style={{ width: 220, flexShrink: 0, background: '#1e293b', color: '#fff', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <div style={{ fontWeight: 'bold', fontSize: '1.1rem', marginBottom: '1rem' }}>{t('Exam Control')}</div>
        <NavLink to="/admin" end style={navStyle}>{t('Dashboard')}</NavLink>
        <NavLink to="/admin/exams" style={navStyle}>
          {pendingRemovals > 0 && <span role="img" style={redDot} aria-label={t('{n} removal applications', { n: pendingRemovals })} title={t('{n} removal applications', { n: pendingRemovals })} />}
          {t('Exams')}
        </NavLink>
        <NavLink to="/admin/students" style={navStyle}>{t('Students')}</NavLink>
        <NavLink to="/admin/course-students" style={navStyle}>Course Students</NavLink>
        <NavLink to="/admin/users" style={navStyle}>{t('Users')}</NavLink>
        <NavLink to="/admin/partners" style={navStyle}>{t('Partners')}</NavLink>
        <NavLink to="/admin/partner-applications" style={navStyle}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {t('Partnership Applications')}
            {newPartnerApplications > 0 && <span style={countBadge} aria-label={t('{n} new partnership applications', { n: newPartnerApplications })}>{newPartnerApplications}</span>}
          </span>
        </NavLink>
        <NavLink to="/admin/schools" style={navStyle}>{t('Schools')}</NavLink>
        <div style={{ marginTop: '0.75rem', padding: '0 0.5rem', fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: '#64748b' }}>{t('Telesales')}</div>
        <NavLink to="/admin/telesales/leads" style={subNavStyle}>{t('Leads')}</NavLink>
        <NavLink to="/admin/telesales/callbacks" style={subNavStyle}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {t('Callbacks')}
            {dueCallbacks > 0 && <span style={countBadge} aria-label={t('{n} callbacks due', { n: dueCallbacks })}>{dueCallbacks}</span>}
          </span>
        </NavLink>
        <NavLink to="/admin/telesales/reporting" style={subNavStyle}>{t('Reporting')}</NavLink>
        <NavLink to="/admin/telesales/villages" style={subNavStyle}>{t('Villages')}</NavLink>
        <NavLink to="/admin/telesales/extra-info-options" style={subNavStyle}>{t('Extra Info Options')}</NavLink>
        <div style={{ marginTop: 'auto', fontSize: '0.85rem', color: '#94a3b8' }}>{user?.full_name}</div>
        <LanguageSwitch fullWidth />
        <button onClick={handleLogout} style={{ background: 'none', border: '1px solid #475569', color: '#fff', padding: '0.4rem', cursor: 'pointer', borderRadius: 4 }}>
          {t('Logout')}
        </button>
      </nav>
      <main className="app-main" style={{ flex: 1, minWidth: 0, padding: '2rem', background: '#f8fafc' }}>
        <Outlet />
      </main>
    </div>
  );
}

const countBadge = { marginLeft: 'auto', minWidth: 20, padding: '0 6px', borderRadius: 10, background: '#dc2626', color: '#fff', fontSize: '0.72rem', fontWeight: 700, lineHeight: '20px', textAlign: 'center' };
const redDot = { display: 'inline-block', width: 9, height: 9, borderRadius: '50%', background: '#dc2626', marginRight: '0.5rem' };
const navStyle = ({ isActive }) => ({
  color: isActive ? '#38bdf8' : '#cbd5e1',
  textDecoration: 'none',
  padding: '0.4rem 0.5rem',
  borderRadius: 4,
  background: isActive ? '#0f172a' : 'transparent',
  display: 'block',
});

const subNavStyle = (state) => ({ ...navStyle(state), paddingLeft: '1.25rem' });
