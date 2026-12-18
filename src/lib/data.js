import { validateRate } from './validators.js';

const KEYS = { users: 'et_users', records: 'et_records', session: 'et_session', settings: 'et_settings' };

const SEED_USERS = [
  { id: 'admin-1', name: 'Admin', email: 'admin@company.com', password: 'admin123', role: 'admin', rate: 0 },
  { id: 'emp-1', name: 'Juan Dela Cruz', email: 'juan@company.com', password: 'employee123', role: 'employee', rate: 150 },
  { id: 'emp-2', name: 'Maria Santos', email: 'maria@company.com', password: 'employee123', role: 'employee', rate: 175 },
];

// Company rules (editable by admin)
const DEFAULT_SETTINGS = {
  clockInFrom: '07:00',   // employees can clock in starting here
  clockInUntil: '10:00',  // ...and no later than here
  shiftStart: '08:00',    // official start of work
  graceMinutes: 10,       // minutes after shift start before marked late
  workDays: [1, 2, 3, 4, 5, 6], // 0 = Sun ... 6 = Sat
  office: null,          // {lat, lng} of the building, set by admin
  radiusMeters: 50,      // employees must be within this distance to clock in
};

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function getUsers() {
  const users = read(KEYS.users, null);
  if (users) return users;
  write(KEYS.users, SEED_USERS);
  return SEED_USERS;
}

export function updateRate(userId, rate) {
  const err = validateRate(rate);
  if (err) throw new Error(err);
  const target = getUsers().find(u => u.id === userId);
  if (!target) throw new Error('Employee not found.');
  if (target.role !== 'employee') throw new Error('Only employee rates can be changed.');
  const users = getUsers().map(u => (u.id === userId ? { ...u, rate: Number(rate) } : u));
  write(KEYS.users, users);
}

export function getSettings() {
  const s = read(KEYS.settings, null);
  if (s) return { ...DEFAULT_SETTINGS, ...s };
  write(KEYS.settings, DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS };
}

export function saveSettings(settings) {
  write(KEYS.settings, settings);
}

export function getRecords() {
  return read(KEYS.records, []);
}

export function saveRecords(records) {
  write(KEYS.records, records);
}

export function updateRecord(id, changes) {
  const records = getRecords();
  if (!records.some(r => r.id === id)) throw new Error('Attendance record not found.');
  saveRecords(records.map(r => (r.id === id ? { ...r, ...changes } : r)));
}

export function getSessionUserId() {
  return read(KEYS.session, null);
}

export function setSessionUserId(id) {
  if (id) write(KEYS.session, id);
  else localStorage.removeItem(KEYS.session);
}

// Returns {lat, lng, accuracy} or null if the user denies or it times out
export function getLocation() {
  return new Promise(resolve => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      p => resolve({
        lat: p.coords.latitude,
        lng: p.coords.longitude,
        accuracy: Math.round(p.coords.accuracy),
      }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}

// ---- Clock-in rules ----

const minutesOf = hhmm => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

// Checks whether employees may clock in at the given moment
export function clockInCheck(now, s) {
  if (!s.workDays.includes(now.getDay())) {
    return { ok: false, message: 'Today is not a working day.' };
  }
  const mins = now.getHours() * 60 + now.getMinutes();
  if (mins < minutesOf(s.clockInFrom)) {
    return { ok: false, message: `Clock-in opens at ${to12(s.clockInFrom)}.` };
  }
  if (mins > minutesOf(s.clockInUntil)) {
    return { ok: false, message: `Clock-in closed at ${to12(s.clockInUntil)}.` };
  }
  return { ok: true, message: '' };
}

// Late = clocked in after shift start plus grace period
export function isLate(iso, s) {
  const d = new Date(iso);
  const mins = d.getHours() * 60 + d.getMinutes();
  return mins > minutesOf(s.shiftStart) + Number(s.graceMinutes);
}

export const to12 = hhmm => {
  const [h, m] = hhmm.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, '0')} ${ap}`;
};

// ---- Office location (geofence) ----

// Distance in meters between two coordinates (haversine formula)
export function distanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Distance from the office in meters, or null if unknown
export function distanceFromOffice(loc, s) {
  if (!loc || !s.office) return null;
  return distanceMeters(loc.lat, loc.lng, s.office.lat, s.office.lng);
}

// Employees may clock in only inside the office radius
export function geofenceCheck(loc, s) {
  if (!s.office) {
    return { ok: false, message: 'The office location has not been set by the admin yet.' };
  }
  if (!loc) {
    return { ok: false, message: 'Location is required to clock in. Please allow location access.' };
  }
  const d = distanceFromOffice(loc, s);
  if (d > s.radiusMeters) {
    return {
      ok: false,
      message: `You are ${Math.round(d)} m away from the office. Clock-in only works within ${s.radiusMeters} m.`,
    };
  }
  return { ok: true, message: '' };
}

// ---- Hours and pay ----

export function recordHours(r) {
  const end = r.clockOut || new Date().toISOString();
  return (new Date(end) - new Date(r.clockIn)) / 3600000;
}

// Uses the rate saved on the shift (rate changes apply to new shifts only)
export function recordPay(r, fallbackRate = 0) {
  return recordHours(r) * (r.rate ?? fallbackRate);
}

export const peso = n =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(n || 0);

export const fmtHours = h => `${(h || 0).toFixed(2)} h`;
export const fmtTime = iso => new Date(iso).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit' });
export const fmtDate = iso => new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });

export function fmtElapsed(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = n => String(n).padStart(2, '0');
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

// Converts an ISO time to the value a datetime-local input expects
export function toInput(iso) {
  const d = new Date(iso);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

// Returns '' for an invalid date so callers can validate it
export const fromInput = value => {
  const d = new Date(value);
  return isNaN(d) ? '' : d.toISOString();
};

export function isToday(iso) {
  return new Date(iso).toDateString() === new Date().toDateString();
}

export function isThisMonth(iso) {
  const d = new Date(iso);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}
