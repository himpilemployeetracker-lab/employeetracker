// Company rules shared by the browser and the server. No browser-only APIs here.

export const TIMEZONE = 'Asia/Manila';
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const minutesOf = hhmm => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export const to12 = hhmm => {
  const [h, m] = hhmm.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, '0')} ${ap}`;
};

// Weekday and minutes since midnight in the company timezone, so the server (UTC) and phones agree
export function localParts(date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = type => parts.find(p => p.type === type).value;
  return {
    day: WEEKDAYS.indexOf(get('weekday')),
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
  };
}

export function clockInCheck(now, s) {
  const { day, minutes } = localParts(now);
  if (!s.workDays.includes(day)) return { ok: false, message: 'Today is not a working day.' };
  if (minutes < minutesOf(s.clockInFrom)) return { ok: false, message: `Clock-in opens at ${to12(s.clockInFrom)}.` };
  if (minutes > minutesOf(s.clockInUntil)) return { ok: false, message: `Clock-in closed at ${to12(s.clockInUntil)}.` };
  return { ok: true, message: '' };
}

export function isLate(iso, s) {
  return localParts(new Date(iso)).minutes > minutesOf(s.shiftStart) + Number(s.graceMinutes);
}

// Distance in meters between two coordinates (haversine)
export function distanceMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = d => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function distanceFromOffice(loc, s) {
  if (!loc || !s.office) return null;
  return distanceMeters(loc.lat, loc.lng, s.office.lat, s.office.lng);
}

export function geofenceCheck(loc, s) {
  if (!s.office) return { ok: false, message: 'The office location has not been set by the admin yet.' };
  if (!loc) return { ok: false, message: 'Location is required to clock in. Please allow location access.' };
  const d = distanceFromOffice(loc, s);
  if (d > s.radiusMeters) {
    return { ok: false, message: `You are ${Math.round(d)} m away from the office. Clock-in only works within ${s.radiusMeters} m.` };
  }
  return { ok: true, message: '' };
}

// Calendar day (YYYY-MM-DD) in the company timezone
export function companyDay(date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

// Adds n days to a YYYY-MM-DD string
export function addDays(dayStr, n) {
  const d = new Date(dayStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const isDayStr = s =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(s)) && !isNaN(new Date(s + 'T00:00:00Z'));
