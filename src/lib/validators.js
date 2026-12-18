// All validation rules live here. Each validator returns an error message string, or null when valid.

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RATE_RE = /^\d+(\.\d{1,2})?$/;

const toMinutes = hhmm => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export function validateLogin({ email, password }) {
  if (!email || !email.trim()) return 'Email is required.';
  if (email.trim().length > 100) return 'Email is too long.';
  if (!EMAIL_RE.test(email.trim())) return 'Enter a valid email address, like name@company.com.';
  if (!password) return 'Password is required.';
  if (password.length < 6) return 'Password must be at least 6 characters.';
  if (password.length > 100) return 'Password is too long.';
  return null;
}

export function validateRate(value) {
  const str = String(value ?? '').trim();
  if (str === '') return 'Rate is required.';
  if (!RATE_RE.test(str)) return 'Rate must be a number with up to 2 decimal places (no negative values).';
  const n = Number(str);
  if (n <= 0) return 'Rate must be greater than 0.';
  if (n > 10000) return 'Rate cannot exceed ₱10,000 per hour.';
  return null;
}

export function validateOffice({ lat, lng }) {
  const latText = String(lat ?? '').trim();
  const lngText = String(lng ?? '').trim();
  if (!latText && !lngText) return null; // no office yet: allowed, but clock-in stays disabled
  if (!latText || !lngText) return 'Enter both office latitude and longitude, or leave both empty.';
  const la = Number(latText);
  const lo = Number(lngText);
  if (!Number.isFinite(la) || la < -90 || la > 90) return 'Office latitude must be between -90 and 90.';
  if (!Number.isFinite(lo) || lo < -180 || lo > 180) return 'Office longitude must be between -180 and 180.';
  return null;
}

export function validateRules(r, officeText) {
  if (!TIME_RE.test(r.clockInFrom) || !TIME_RE.test(r.clockInUntil) || !TIME_RE.test(r.shiftStart)) {
    return 'All times must be valid (HH:MM).';
  }
  if (toMinutes(r.clockInFrom) >= toMinutes(r.clockInUntil)) {
    return 'Clock-in opens must be earlier than clock-in closes.';
  }
  if (toMinutes(r.shiftStart) < toMinutes(r.clockInFrom) || toMinutes(r.shiftStart) > toMinutes(r.clockInUntil)) {
    return 'Shift start must fall within the clock-in window.';
  }
  const grace = String(r.graceMinutes ?? '').trim();
  if (grace === '' || !Number.isInteger(Number(grace)) || Number(grace) < 0 || Number(grace) > 180) {
    return 'Grace period must be a whole number of minutes from 0 to 180.';
  }
  if (!Array.isArray(r.workDays) || r.workDays.length === 0) {
    return 'Pick at least one working day.';
  }
  const radius = String(r.radiusMeters ?? '').trim();
  if (radius === '' || !Number.isFinite(Number(radius)) || Number(radius) < 5 || Number(radius) > 5000) {
    return 'Allowed radius must be between 5 and 5000 meters.';
  }
  return validateOffice(officeText);
}

// Payday and deduction settings
export function validatePayroll(p) {
  if (!p || typeof p !== 'object') return 'Payroll settings are invalid.';
  if (!['15', '30', 'both'].includes(p.mode)) return 'Choose a payday: the 15th, the 30th or both.';
  if (!['first', 'second', 'split'].includes(p.deductOn)) return 'Choose when SSS and PhilHealth are deducted.';
  const check = (value, label, lo, hi) => {
    const t = String(value ?? '').trim();
    if (t === '' || !Number.isFinite(Number(t)) || Number(t) < lo || Number(t) > hi) {
      return `${label} must be a number from ${lo} to ${hi}.`;
    }
    return null;
  };
  const s = p.sss ?? {};
  const h = p.philhealth ?? {};
  const err =
    check(s.rate, 'SSS employee rate (%)', 0, 30) ||
    check(s.minCredit, 'SSS lowest salary credit', 0, 1000000) ||
    check(s.maxCredit, 'SSS highest salary credit', 0, 1000000) ||
    check(h.rate, 'PhilHealth employee rate (%)', 0, 20) ||
    check(h.minSalary, 'PhilHealth lowest salary', 0, 10000000) ||
    check(h.maxSalary, 'PhilHealth highest salary', 0, 10000000);
  if (err) return err;
  if (Number(s.minCredit) > Number(s.maxCredit)) return 'SSS lowest salary credit cannot be above the highest.';
  if (Number(h.minSalary) > Number(h.maxSalary)) return 'PhilHealth lowest salary cannot be above the highest.';
  return null;
}

// GPS fix must exist and be reasonably accurate
export function validateLocation(loc, purpose = 'clock in') {
  if (!loc) return `Location is required to ${purpose}. Please allow location access.`;
  if (loc.accuracy > 200) {
    return `GPS signal is too weak (±${loc.accuracy} m). Move near a window or outdoors and try again.`;
  }
  return null;
}

// Shift times: clock-in must be valid, not in the future, clock-out after clock-in,
// no shift longer than 16 hours, and no overlap with the employee's other shifts.
export function validateAttendance({ clockIn, clockOut }, otherRecords, now = new Date()) {
  if (!clockIn) return 'Clock-in time is required.';
  const inDate = new Date(clockIn);
  if (isNaN(inDate)) return 'Clock-in time is not a valid date and time.';
  if (inDate > now) return 'Clock-in time cannot be in the future.';

  let outDate = null;
  if (clockOut) {
    outDate = new Date(clockOut);
    if (isNaN(outDate)) return 'Clock-out time is not a valid date and time.';
    if (outDate <= inDate) return 'Clock-out must be after clock-in.';
    if (outDate > now) return 'Clock-out time cannot be in the future.';
    if ((outDate - inDate) / 3600000 > 16) return 'A single shift cannot be longer than 16 hours.';
  }

  const overlaps = otherRecords.some(r => {
    const start = new Date(r.clockIn);
    const end = r.clockOut ? new Date(r.clockOut) : Infinity; // open shift
    const newEnd = outDate ?? Infinity;
    return inDate < end && start < newEnd;
  });
  if (overlaps) return 'This time overlaps another shift for the same employee.';

  return null;
}

export function validatePassword(p) {
  const text = String(p ?? '');
  if (!text) return 'Password is required.';
  if (text.length < 6) return 'Password must be at least 6 characters.';
  if (text.length > 100) return 'Password is too long.';
  return null;
}

export function validateShiftType({ name, startTime, rate }) {
  const text = String(name ?? '').trim();
  if (!text) return 'Shift name is required.';
  if (text.length > 40) return 'Shift name is too long (40 characters max).';
  if (!TIME_RE.test(String(startTime ?? ''))) return 'Start time must be a valid time (HH:MM).';
  if (rate === undefined || String(rate).trim() === '') return null; // shift rate is no longer used; pay follows the employee's rate
  return validateRate(rate);
}

export function validateEmail(e) {
  const text = String(e ?? '').trim();
  if (!text) return 'Email is required.';
  if (text.length > 100) return 'Email is too long.';
  if (!EMAIL_RE.test(text)) return 'Enter a valid email address, like name@company.com.';
  return null;
}

// A scheduled shift needs a valid start; end is optional. Overnight shifts (end before start) are allowed.
export function validateSchedule({ startTime, endTime }) {
  if (!TIME_RE.test(String(startTime ?? ''))) return 'Start time must be a valid time (HH:MM).';
  if (endTime) {
    if (!TIME_RE.test(String(endTime))) return 'End time must be a valid time (HH:MM).';
    if (endTime === startTime) return 'End time must be different from the start time.';
  }
  return null;
}
