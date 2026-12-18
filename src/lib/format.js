// Display helpers for the browser

export const peso = n => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n || 0);
export const fmtHours = h => `${(h || 0).toFixed(2)} h`;
export const fmtTime = iso => new Date(iso).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' });
export const fmtDate = iso => new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });

export function fmtElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = n => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

export function recordHours(r) {
  const end = r.clockOut || new Date().toISOString();
  return (new Date(end) - new Date(r.clockIn)) / 3600000;
}

export function recordPay(r, fallbackRate = 0) {
  return recordHours(r) * (r.rate ?? fallbackRate);
}

export function isToday(iso) {
  return new Date(iso).toDateString() === new Date().toDateString();
}

export function isThisMonth(iso) {
  const d = new Date(iso);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}

// ISO time -> value for a datetime-local input
export function toInput(iso) {
  const d = new Date(iso);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// datetime-local value -> ISO string, or '' if invalid
export function fromInput(value) {
  const d = new Date(value);
  return isNaN(d) ? '' : d.toISOString();
}

// Local calendar day as YYYY-MM-DD (used by date filters)
export function dayOf(iso) {
  const d = new Date(iso);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
