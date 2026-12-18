import React from 'react';

// Single source for the service name (LV#110); also used by the landing page and the student ticket.
// It is a proper name, so it is never translated. index.html <title> repeats it.
export const BRAND_NAME = 'Hədəf Kursları Balakən - LIVEX';

// Logo + service name for layouts and the login page. `section` is the small line under the name
// (e.g. Reception). Text is compact and wraps between words, so it fits next to the menu button at 320px.
export default function BrandName({ section, color = 'inherit', style }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, color, ...style }}>
      {/* White tile keeps the logo readable on dark headers; 125% trims the image's outer white margin */}
      <span aria-hidden="true" style={{ width: 36, height: 36, flexShrink: 0, borderRadius: 8, background: '#fff url(/logo.png) center / 125% no-repeat' }} />
      <div style={{ minWidth: 0, lineHeight: 1.25 }}>
        <div style={{ fontWeight: 'bold', fontSize: '0.85rem' }}>{BRAND_NAME}</div>
        {section && <div style={{ fontSize: '0.75rem', opacity: 0.85 }}>{section}</div>}
      </div>
    </div>
  );
}
