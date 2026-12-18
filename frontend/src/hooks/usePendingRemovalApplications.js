import { useEffect, useState } from 'react';
import { countPendingRemovalApplications } from '../api/removalApplications.api';

// Fired after an application is approved or rejected, so the red dot refreshes right away
const REMOVAL_APPLICATIONS_CHANGED = 'removal-applications:changed';
export const notifyRemovalApplicationsChanged = () => window.dispatchEvent(new Event(REMOVAL_APPLICATIONS_CHANGED));

const POLL_MS = 60 * 1000;

/** Count of pending removal applications, for the red dot on the admin "Exams" menu (LV#102). */
export default function usePendingRemovalApplications(deps = []) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const load = () => countPendingRemovalApplications()
      .then(res => { if (!cancelled) setCount(res.data.data.count); })
      .catch(() => { /* badge is best-effort */ });
    load();
    const timer = setInterval(load, POLL_MS);
    window.addEventListener(REMOVAL_APPLICATIONS_CHANGED, load);
    return () => { cancelled = true; clearInterval(timer); window.removeEventListener(REMOVAL_APPLICATIONS_CHANGED, load); };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return count;
}
