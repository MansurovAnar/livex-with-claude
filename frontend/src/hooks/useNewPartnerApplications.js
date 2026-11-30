import { useEffect, useState } from 'react';
import { countNewPartnerApplications } from '../api/partnerApplications.api';

// Fired after an application is marked "Contacted", so the sidebar badge refreshes right away
export const PARTNER_APPLICATIONS_CHANGED = 'partner-applications:changed';
export const notifyPartnerApplicationsChanged = () => window.dispatchEvent(new Event(PARTNER_APPLICATIONS_CHANGED));

const POLL_MS = 60 * 1000;

/** Count of new (not yet contacted) "Become Partner" applications, for the admin sidebar badge (LV#35). */
export default function useNewPartnerApplications(deps = []) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const load = () => countNewPartnerApplications()
      .then(res => { if (!cancelled) setCount(res.data.data.count); })
      .catch(() => { /* badge is best-effort */ });
    load();
    const timer = setInterval(load, POLL_MS);
    window.addEventListener(PARTNER_APPLICATIONS_CHANGED, load);
    return () => { cancelled = true; clearInterval(timer); window.removeEventListener(PARTNER_APPLICATIONS_CHANGED, load); };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return count;
}
