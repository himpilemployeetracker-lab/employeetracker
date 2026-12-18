import { useState } from 'react';
import { distanceFromOffice } from '../../lib/rules.js';

export function Help({ children }) {
  return <p className="help">{children}</p>;
}

export function Stat({ label, value }) {
  return (
    <div className="card stat">
      <div className="muted small">{label}</div>
      <div className="stat-value">{value}</div>
    </div>
  );
}

﻿export function LocationLink({ loc }) {
  const [open, setOpen] = useState(false);
  if (!loc) return <span className="muted">No location</span>;
  const { lat, lng } = loc;
  const src = `https://maps.google.com/maps?q=${lat},${lng}&t=k&z=20&output=embed`;
  const full = `https://www.google.com/maps?q=${lat},${lng}&t=k&z=20`;
  return (
    <>
      <div>
        <button type="button" className="btn ghost small-btn" onClick={() => setOpen(true)}>
          {'\u{1F4CD}'} {lat.toFixed(5)}, {lng.toFixed(5)}
        </button>
      </div>
      {open && (
        <div onClick={() => setOpen(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div onClick={e => e.stopPropagation()}
            style={{ width: 'min(900px, 100%)', background: '#111', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 16, padding: 12 }}>
            <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
              <a href={full} target="_blank" rel="noreferrer">Open in Google Maps</a>
              <button type="button" className="btn ghost small-btn" onClick={() => setOpen(false)}>Close</button>
            </div>
            <iframe title="Location map" src={src} loading="lazy" allowFullScreen
              style={{ width: '100%', height: '70vh', border: 0, borderRadius: 12 }} />
          </div>
        </div>
      )}
    </>
  );
}

export function OffsiteBadge({ loc, settings }) {
  const d = distanceFromOffice(loc, settings);
  if (d === null || d <= settings.radiusMeters) return null;
  return <span className="badge late">Outside office ({Math.round(d)} m)</span>;
}
