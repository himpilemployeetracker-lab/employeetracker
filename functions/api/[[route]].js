// Single API entry point: every request to /api/* lands here.
import { getSession, hashPassword, verifyPassword, newToken } from '../lib/auth.js';
import {
  validateLogin, validatePassword, validateEmail, validateRate, validateSchedule, validateRules, validateLocation, validateAttendance,
  validateShiftType, validatePayroll,
} from '../../src/lib/validators.js';
import { normalizePayroll } from '../../src/lib/payroll.js';
import { clockInCheck, geofenceCheck, distanceFromOffice, companyDay, addDays, isDayStr } from '../../src/lib/rules.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const fail = (error, status = 400) => json({ error }, status);
const BAD = () => fail('Invalid request.');
const forbidden = () => fail('Only admins can do this.', 403);

export async function onRequest({ request, env, params }) {
  const route = [].concat(params.route ?? []).join('/');
  try {
    return await handle(request, env, route);
  } catch (e) {
    console.error(e);
    return fail('Something went wrong on the server. Please try again.', 500);
  }
}

async function handle(request, env, route) {
  const db = env.DB;
  if (!db) return fail('Database is not connected. Add a D1 binding named DB.', 500);
  const method = request.method;

  if (method === 'POST' && route === 'login') return login(db, request);
  const session = await getSession(db, request);
  if (!session) return fail('Please log in.', 401);
  const { user, token } = session;
  const admin = user.role === 'admin';

  if (method === 'POST' && route === 'logout') {
    await db.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    return json({ ok: true });
  }
  if (method === 'GET' && route === 'state') return state(db, user);
  if (method === 'POST' && route === 'clock-in') return clockIn(db, user, request);
  if (method === 'POST' && route === 'clock-out') return clockOut(db, user, request);

  const weeklyMatch = route.match(/^weekly\/([^/]+)$/);
  if (method === 'PUT' && weeklyMatch) return admin ? saveWeekly(db, weeklyMatch[1], request) : forbidden();
  if (method === 'DELETE' && weeklyMatch) return admin ? deleteWeekly(db, weeklyMatch[1]) : forbidden();
  if (method === 'POST' && route === 'schedules') return admin ? createSchedules(db, request) : forbidden();
  const scheduleMatch = route.match(/^schedules\/([^/]+)$/);
  if (method === 'PUT' && scheduleMatch) return admin ? updateSchedule(db, scheduleMatch[1], request) : forbidden();
  if (method === 'DELETE' && scheduleMatch) return admin ? deleteSchedule(db, scheduleMatch[1]) : forbidden();
  if (method === 'POST' && route === 'shift-types') return admin ? createShiftType(db, request) : forbidden();
  const shiftTypeMatch = route.match(/^shift-types\/([^/]+)$/);
  if (method === 'PUT' && shiftTypeMatch) return admin ? updateShiftType(db, shiftTypeMatch[1], request) : forbidden();
  if (method === 'POST' && route === 'records') return admin ? createShift(db, request) : forbidden();
  if (method === 'PUT' && route === 'settings') return admin ? saveSettingsRoute(db, request) : forbidden();
  if (method === 'POST' && route === 'users') return admin ? addUser(db, request) : forbidden();

  if (method === 'PUT' && route === 'me/password') return changePassword(db, user, token, request);

  const employeeMatch = route.match(/^users\/([^/]+)$/);
  if (method === 'PUT' && employeeMatch) return admin ? updateEmployee(db, employeeMatch[1], request) : forbidden();

  const rateMatch = route.match(/^users\/([^/]+)\/rate$/);
  if (method === 'PUT' && rateMatch) return admin ? setRate(db, rateMatch[1], request) : forbidden();

  const recordMatch = route.match(/^records\/([^/]+)$/);
  if (method === 'PUT' && recordMatch) return admin ? editRecord(db, recordMatch[1], request) : forbidden();
  if (method === 'DELETE' && recordMatch) return admin ? deleteShift(db, recordMatch[1]) : forbidden();

  return fail('Not found.', 404);
}

// ---------- helpers ----------

async function readBody(request) {
  const text = await request.text();
  if (!text) return {};
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

const publicUser = row => ({
  id: row.id,
  name: row.name,
  email: row.email,
  role: row.role,
  rate: row.rate,
  active: row.active === undefined ? true : !!row.active,
});

const toRecord = row => {
  const loc = (lat, lng, acc) => (lat == null ? null : { lat, lng, accuracy: acc });
  return {
    id: row.id,
    userId: row.user_id,
    clockIn: row.clock_in,
    clockOut: row.clock_out,
    rate: row.rate,
    inLoc: loc(row.in_lat, row.in_lng, row.in_acc),
    outLoc: loc(row.out_lat, row.out_lng, row.out_acc),
    edited: !!row.edited,
    editedAt: row.edited_at,
    note: row.note ?? '',
    manual: !!row.manual,
    shiftTypeId: row.shift_type_id ?? null,
    scheduledStart: row.scheduled_start ?? null,
  };
};

async function loadSettings(db) {
  const row = await db.prepare('SELECT * FROM settings WHERE id = 1').first();
  return {
    clockInFrom: row.clock_in_from,
    clockInUntil: row.clock_in_until,
    shiftStart: row.shift_start,
    graceMinutes: row.grace_minutes,
    workDays: JSON.parse(row.work_days),
    office: row.office_lat == null ? null : { lat: row.office_lat, lng: row.office_lng },
    radiusMeters: row.radius_meters,
    payroll: normalizePayroll(parseJson(row.payroll)),
  };
}

function parseJson(text) {
  try { return text ? JSON.parse(text) : null; } catch { return null; }
}

async function getRecord(db, id) {
  return toRecord(await db.prepare('SELECT * FROM records WHERE id = ?').bind(id).first());
}

function parseLocation(b) {
  if (b.lat == null || b.lng == null) return null;
  const lat = Number(b.lat);
  const lng = Number(b.lng);
  const acc = b.accuracy == null ? 0 : Number(b.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (!Number.isFinite(acc) || acc < 0) return null;
  return { lat, lng, accuracy: Math.round(acc) };
}

function toIso(value) {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d) ? null : d.toISOString();
}

const toSchedule = row => ({
  id: row.id,
  userId: row.user_id,
  date: row.work_date,
  shiftTypeId: row.shift_type_id,
  startTime: row.start_time,
  endTime: row.end_time,
});

const toShiftType = row => ({
  id: row.id,
  name: row.name,
  startTime: row.start_time,
  endTime: row.end_time ?? null,
  rate: row.rate,
  active: !!row.active,
});

// ---------- handlers ----------

async function login(db, request) {
  const b = await readBody(request);
  if (!b) return BAD();
  const email = String(b.email ?? '');
  const password = String(b.password ?? '');
  const err = validateLogin({ email, password });
  if (err) return fail(err);

  await db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(new Date().toISOString()).run();
  const row = await db.prepare('SELECT * FROM users WHERE email = ?').bind(email.trim().toLowerCase()).first();
  if (!row || !(await verifyPassword(password, row.salt, row.password_hash))) {
    return fail('Invalid email or password.', 401);
  }

  if (!row.active) return fail('This account is deactivated. Contact your admin.', 403);

  // Employees can only sign in from inside the office area. Admins can sign in from anywhere.
  if (row.role === 'employee') {
    const settings = await loadSettings(db);
    if (!settings.office) return fail('The office location has not been set yet. Ask your admin.', 403);
    const loc = parseLocation(b);
    const locErr = validateLocation(loc, 'sign in');
    if (locErr) return fail(locErr, 403);
    const d = distanceFromOffice(loc, settings);
    if (d > settings.radiusMeters) {
      return fail(
        `You are ${Math.round(d)} m away from the office. You can only sign in inside the office area (${settings.radiusMeters} m).`,
        403
      );
    }
  }

  const token = newToken();
  const expires = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
  await db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(token, row.id, expires).run();
  return json({ token, user: publicUser(row) });
}

// Weekly work days: set once per employee, repeats every week until the admin changes it.
async function ensureShiftEnd(db) {
  const cols = (await db.prepare('PRAGMA table_info(shift_types)').all()).results;
  if (!cols.some(c => c.name === 'end_time')) await db.prepare('ALTER TABLE shift_types ADD COLUMN end_time TEXT').run();
}

async function ensureWeekly(db) {
  await ensureShiftEnd(db);
  await db.prepare(`CREATE TABLE IF NOT EXISTS weekly_schedules (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    days TEXT NOT NULL,
    shift_type_id TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT,
    effective_from TEXT NOT NULL
  )`).run();
}

const toWeekly = row => ({
  userId: row.user_id,
  days: row.days.split(',').filter(x => x !== '').map(Number),
  shiftTypeId: row.shift_type_id,
  startTime: row.start_time,
  endTime: row.end_time,
});

// The weekly rule applies to a date unless that exact date has its own saved shift
function weeklyAppliesOn(w, date) {
  return date >= w.effective_from && w.days.split(',').includes(String(new Date(date + 'T00:00:00Z').getUTCDay()));
}

async function state(db, user) {
  await ensureWeekly(db);
  const settings = await loadSettings(db);
  const shiftTypes = (await db.prepare('SELECT * FROM shift_types ORDER BY start_time').all()).results.map(toShiftType);
  // Admins see all schedules from the last 60 days onward; employees see only their own
  const since = addDays(companyDay(new Date()), -60);
  const schedRows = (await db.prepare(user.role === 'admin'
      ? 'SELECT * FROM schedules WHERE work_date >= ? ORDER BY work_date, start_time'
      : 'SELECT * FROM schedules WHERE work_date >= ? AND user_id = ? ORDER BY work_date')
    .bind(...(user.role === 'admin' ? [since] : [since, user.id])).all()).results;
  let users = [];
  let records;
  if (user.role === 'admin') {
    users = (await db.prepare("SELECT * FROM users WHERE role = 'employee' ORDER BY name").all()).results;
    records = (await db.prepare('SELECT * FROM records ORDER BY clock_in DESC LIMIT 1000').all()).results;
  } else {
    records = (await db.prepare('SELECT * FROM records WHERE user_id = ? ORDER BY clock_in DESC LIMIT 500')
      .bind(user.id).all()).results;
  }
  const today = companyDay(new Date());
  const weeklyRows = (await db.prepare(`SELECT w.* FROM weekly_schedules w JOIN users u ON u.id = w.user_id
      WHERE u.active = 1 ${user.role === 'admin' ? '' : 'AND w.user_id = ?'}`)
    .bind(...(user.role === 'admin' ? [] : [user.id])).all()).results;
  const schedules = schedRows.map(toSchedule);
  const have = new Set(schedules.map(x => x.userId + '|' + x.date));
  for (let i = -60; i <= 60; i++) {
    const date = addDays(today, i);
    for (const w of weeklyRows) {
      if (!weeklyAppliesOn(w, date) || have.has(w.user_id + '|' + date)) continue;
      schedules.push({ id: `weekly:${w.user_id}:${date}`, userId: w.user_id, date,
        shiftTypeId: w.shift_type_id, startTime: w.start_time, endTime: w.end_time });
    }
  }
  schedules.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  return json({
    me: user,
    settings,
    shiftTypes,
    schedules,
    weekly: weeklyRows.map(toWeekly),
    users: users.map(publicUser),
    records: records.map(toRecord),
  });
}

async function clockIn(db, user, request) {
  if (user.role !== 'employee') return fail('Only employees can clock in.', 403);
  const b = await readBody(request);
  if (!b) return BAD();

  const settings = await loadSettings(db);
  const now = new Date();

  const time = clockInCheck(now, settings);
  if (!time.ok) return fail(time.message, 403);
  if (!settings.office) return fail('The office location has not been set yet.', 403);

  // The admin's schedule decides today's shift. The pay rate is the employee's own rate, saved on the record
  let assigned = await db.prepare(`SELECT s.shift_type_id, s.start_time, t.active
      FROM schedules s JOIN shift_types t ON t.id = s.shift_type_id
      WHERE s.user_id = ? AND s.work_date = ?`).bind(user.id, companyDay(now)).first();
  if (!assigned) {
    await ensureWeekly(db);
    const day = companyDay(now);
    const w = await db.prepare(`SELECT s.*, t.active FROM weekly_schedules s JOIN shift_types t ON t.id = s.shift_type_id
        WHERE s.user_id = ?`).bind(user.id).first();
    if (w && weeklyAppliesOn(w, day)) assigned = { shift_type_id: w.shift_type_id, start_time: w.start_time, active: w.active };
  }
  if (!assigned) return fail('You are not scheduled to work today. Ask your admin.', 403);
  if (!assigned.active) return fail('Your shift today is no longer active. Ask your admin.', 403);

  const loc = parseLocation(b);
  const locErr = validateLocation(loc);
  if (locErr) return fail(locErr, 403);
  const fence = geofenceCheck(loc, settings);
  if (!fence.ok) return fail(fence.message, 403);

  const id = crypto.randomUUID();
  try {
    await db.prepare(`INSERT INTO records
        (id, user_id, clock_in, clock_out, rate, in_lat, in_lng, in_acc, out_lat, out_lng, out_acc, edited, edited_at, shift_type_id, scheduled_start)
        VALUES (?, ?, ?, NULL, ?, ?, ?, ?, NULL, NULL, NULL, 0, NULL, ?, ?)`)
      .bind(id, user.id, now.toISOString(), user.rate, loc.lat, loc.lng, loc.accuracy, assigned.shift_type_id, assigned.start_time)
      .run();
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return fail('You are already clocked in.', 409);
    throw e;
  }
  return json({ record: await getRecord(db, id) }, 201);
}

async function clockOut(db, user, request) {
  const b = await readBody(request);
  if (!b) return BAD();

  const open = await db.prepare('SELECT * FROM records WHERE user_id = ? AND clock_out IS NULL')
    .bind(user.id).first();
  if (!open) return fail('You are not clocked in.', 409);

  const now = new Date();
  if (now <= new Date(open.clock_in)) return fail('Clock-out time must be after clock-in.', 400);

  const loc = parseLocation(b);
  await db.prepare('UPDATE records SET clock_out = ?, out_lat = ?, out_lng = ?, out_acc = ? WHERE id = ? AND clock_out IS NULL')
    .bind(now.toISOString(), loc?.lat ?? null, loc?.lng ?? null, loc?.accuracy ?? null, open.id)
    .run();
  return json({ record: await getRecord(db, open.id) });
}

async function saveSettingsRoute(db, request) {
  const b = await readBody(request);
  if (!b) return BAD();

  const workDays = Array.isArray(b.workDays) ? b.workDays : [];
  if (!workDays.every(d => Number.isInteger(d) && d >= 0 && d <= 6)) return fail('Working days are invalid.');

  const office = b.office ?? null;
  const err = validateRules(
    {
      clockInFrom: b.clockInFrom,
      clockInUntil: b.clockInUntil,
      shiftStart: b.shiftStart,
      graceMinutes: b.graceMinutes,
      workDays,
      radiusMeters: b.radiusMeters,
    },
    { lat: office?.lat ?? '', lng: office?.lng ?? '' }
  );
  if (err) return fail(err);

  // Payroll settings are optional in the request, so older screens keep working
  let payrollJson = null;
  if (b.payroll !== undefined) {
    const perr = validatePayroll(b.payroll);
    if (perr) return fail(perr);
    payrollJson = JSON.stringify(normalizePayroll(b.payroll));
  }

  const hasOffice = office && String(office.lat).trim() !== '';
  await db.prepare(`UPDATE settings SET clock_in_from = ?, clock_in_until = ?, shift_start = ?, grace_minutes = ?,
      work_days = ?, office_lat = ?, office_lng = ?, radius_meters = ? WHERE id = 1`)
    .bind(
      b.clockInFrom,
      b.clockInUntil,
      b.shiftStart,
      Number(b.graceMinutes),
      JSON.stringify([...new Set(workDays)].sort()),
      hasOffice ? Number(office.lat) : null,
      hasOffice ? Number(office.lng) : null,
      Number(b.radiusMeters)
    )
    .run();
  if (payrollJson) await db.prepare('UPDATE settings SET payroll = ? WHERE id = 1').bind(payrollJson).run();
  return json({ settings: await loadSettings(db) });
}

async function addUser(db, request) {
  const b = await readBody(request);
  if (!b) return BAD();

  const name = String(b.name ?? '').trim();
  if (!name) return fail('Employee name is required.');
  if (name.length > 80) return fail('Name is too long (80 characters max).');

  const email = String(b.email ?? '').trim().toLowerCase();
  const emailErr = validateEmail(email);
  if (emailErr) return fail(emailErr);

  const rateErr = validateRate(b.rate);
  if (rateErr) return fail(rateErr);

  const pwErr = validatePassword(b.password);
  if (pwErr) return fail(pwErr);
  const password = await hashPassword(String(b.password));
  const id = crypto.randomUUID();
  try {
    await db.prepare(`INSERT INTO users (id, name, email, password_hash, salt, role, rate)
        VALUES (?, ?, ?, ?, ?, 'employee', ?)`)
      .bind(id, name, email, password.hash, password.salt, Number(b.rate))
      .run();
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return fail('An account with this email already exists.', 409);
    throw e;
  }

  return json({ user: publicUser(await db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first()) }, 201);
}

async function setRate(db, id, request) {
  const b = await readBody(request);
  if (!b) return BAD();
  const err = validateRate(b.rate);
  if (err) return fail(err);

  const target = await db.prepare('SELECT id, role FROM users WHERE id = ?').bind(id).first();
  if (!target) return fail('Employee not found.', 404);
  if (target.role !== 'employee') return fail('Only employee rates can be changed.', 400);

  await db.prepare('UPDATE users SET rate = ? WHERE id = ?').bind(Number(b.rate), id).run();
  return json({ ok: true });
}

async function editRecord(db, id, request) {
  const b = await readBody(request);
  if (!b) return BAD();

  const rec = await db.prepare('SELECT * FROM records WHERE id = ?').bind(id).first();
  if (!rec) return fail('Attendance record not found.', 404);

  const inIso = toIso(b.clockIn);
  const outIso = b.clockOut ? toIso(b.clockOut) : null;
  if (b.clockOut && !outIso) return fail('Clock-out time is not a valid date and time.');

  const others = (await db.prepare('SELECT clock_in, clock_out FROM records WHERE user_id = ? AND id <> ?')
    .bind(rec.user_id, id).all()).results;
  const err = validateAttendance(
    { clockIn: inIso ?? '', clockOut: outIso },
    others.map(o => ({ clockIn: o.clock_in, clockOut: o.clock_out }))
  );
  if (err) return fail(err);

  // Rate is optional: when the admin sends one, it overrides this shift's rate only
  let rate = rec.rate;
  if (b.rate !== undefined) {
    const rateErr = validateRate(b.rate);
    if (rateErr) return fail(rateErr);
    rate = Number(b.rate);
  }

  const note = b.note !== undefined ? String(b.note).trim().slice(0, 200) : (rec.note ?? '');

  try {
    await db.prepare('UPDATE records SET clock_in = ?, clock_out = ?, rate = ?, note = ?, edited = 1, edited_at = ? WHERE id = ?')
      .bind(inIso, outIso, rate, note, new Date().toISOString(), id)
      .run();
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return fail('This employee already has another open shift.', 409);
    throw e;
  }
  return json({ record: await getRecord(db, id) });
}

async function changePassword(db, user, token, request) {
  const b = await readBody(request);
  if (!b) return BAD();
  const current = String(b.current ?? '');
  const next = String(b.next ?? '');
  if (!current) return fail('Enter your current password.');
  const pwErr = validatePassword(next);
  if (pwErr) return fail(pwErr);
  if (next === current) return fail('The new password must be different from the current password.');

  const row = await db.prepare('SELECT password_hash, salt FROM users WHERE id = ?').bind(user.id).first();
  if (!row || !(await verifyPassword(current, row.salt, row.password_hash))) {
    return fail('Current password is incorrect.', 403);
  }

  const { hash, salt } = await hashPassword(next);
  await db.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').bind(hash, salt, user.id).run();
  // Sign out every other device; keep this one signed in
  await db.prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?').bind(user.id, token).run();
  return json({ ok: true });
}

async function updateEmployee(db, id, request) {
  const b = await readBody(request);
  if (!b) return BAD();

  const target = await db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  if (!target) return fail('Employee not found.', 404);
  if (target.role !== 'employee') return fail('Only employee accounts can be changed here.', 400);

  const updates = [];
  const values = [];

  if (b.password !== undefined) {
    const pwErr = validatePassword(b.password);
    if (pwErr) return fail(pwErr);
    const { hash, salt } = await hashPassword(String(b.password));
    updates.push('password_hash = ?', 'salt = ?');
    values.push(hash, salt);
  }

  if (b.name !== undefined) {
    const name = String(b.name).trim();
    if (!name) return fail('Employee name is required.');
    if (name.length > 80) return fail('Name is too long (80 characters max).');
    updates.push('name = ?');
    values.push(name);
  }

  if (b.active !== undefined) {
    if (typeof b.active !== 'boolean') return fail('Active must be true or false.');
    updates.push('active = ?');
    values.push(b.active ? 1 : 0);
  }

  if (updates.length === 0) return fail('Nothing to update.');
  await db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).bind(...values, id).run();

  // Deactivated or password-reset accounts are signed out everywhere
  if (b.active === false || b.password !== undefined) {
    await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id).run();
  }

  return json({ user: publicUser(await db.prepare('SELECT * FROM users WHERE id = ?').bind(id).first()) });
}

// Admin creates a shift by hand (forgotten clock-in, special job, correction)
async function createShift(db, request) {
  const b = await readBody(request);
  if (!b) return BAD();

  const target = await db.prepare('SELECT id, role FROM users WHERE id = ?').bind(String(b.userId ?? '')).first();
  if (!target || target.role !== 'employee') return fail('Choose a valid employee.', 400);

  const rateErr = validateRate(b.rate);
  if (rateErr) return fail(rateErr);

  const inIso = toIso(b.clockIn);
  if (!inIso) return fail('Clock-in time is required and must be a valid date and time.');
  const outIso = b.clockOut ? toIso(b.clockOut) : null;
  if (b.clockOut && !outIso) return fail('Clock-out time is not a valid date and time.');

  const others = (await db.prepare('SELECT clock_in, clock_out FROM records WHERE user_id = ?').bind(target.id).all()).results;
  const err = validateAttendance(
    { clockIn: inIso, clockOut: outIso },
    others.map(o => ({ clockIn: o.clock_in, clockOut: o.clock_out }))
  );
  if (err) return fail(err);

  const note = String(b.note ?? '').trim().slice(0, 200);
  const id = crypto.randomUUID();
  try {
    await db.prepare(`INSERT INTO records (id, user_id, clock_in, clock_out, rate, edited, edited_at, note, manual)
        VALUES (?, ?, ?, ?, ?, 0, NULL, ?, 1)`)
      .bind(id, target.id, inIso, outIso, Number(b.rate), note)
      .run();
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return fail('This employee already has an open shift.', 409);
    throw e;
  }
  return json({ record: await getRecord(db, id) }, 201);
}

async function deleteShift(db, id) {
  const result = await db.prepare('DELETE FROM records WHERE id = ?').bind(id).run();
  if ((result.meta?.changes ?? 0) === 0) return fail('Shift not found.', 404);
  return json({ ok: true });
}

async function createShiftType(db, request) {
  const b = await readBody(request);
  if (!b) return BAD();
  const err = validateShiftType(b);
  if (err) return fail(err);

  await ensureShiftEnd(db);
  const endTime = b.endTime ? String(b.endTime) : null;
  const endErr = validateSchedule({ startTime: b.startTime, endTime });
  if (endErr) return fail(endErr);
  const id = crypto.randomUUID();
  const shiftRate = b.rate === undefined || String(b.rate).trim() === '' ? 0 : Number(b.rate);
  await db.prepare('INSERT INTO shift_types (id, name, start_time, end_time, rate, active) VALUES (?, ?, ?, ?, ?, 1)')
    .bind(id, String(b.name).trim(), b.startTime, endTime, shiftRate)
    .run();
  return json({ shiftType: toShiftType(await db.prepare('SELECT * FROM shift_types WHERE id = ?').bind(id).first()) }, 201);
}

async function updateShiftType(db, id, request) {
  const b = await readBody(request);
  if (!b) return BAD();

  await ensureShiftEnd(db);
  const current = await db.prepare('SELECT * FROM shift_types WHERE id = ?').bind(id).first();
  if (!current) return fail('Shift not found.', 404);

  const merged = {
    name: b.name !== undefined ? b.name : current.name,
    startTime: b.startTime !== undefined ? b.startTime : current.start_time,
    rate: b.rate !== undefined ? b.rate : current.rate,
  };
  const err = validateShiftType(merged);
  if (err) return fail(err);
  const endTime = b.endTime !== undefined ? (b.endTime ? String(b.endTime) : null) : (current.end_time ?? null);
  const endErr = validateSchedule({ startTime: merged.startTime, endTime });
  if (endErr) return fail(endErr);
  if (b.active !== undefined && typeof b.active !== 'boolean') return fail('Active must be true or false.');
  const active = b.active !== undefined ? (b.active ? 1 : 0) : current.active;

  await db.prepare('UPDATE shift_types SET name = ?, start_time = ?, end_time = ?, rate = ?, active = ? WHERE id = ?')
    .bind(String(merged.name).trim(), merged.startTime, endTime, Number(merged.rate), active, id)
    .run();
  return json({ shiftType: toShiftType(await db.prepare('SELECT * FROM shift_types WHERE id = ?').bind(id).first()) });
}

// Admin assigns one employee to a shift on one or more dates
async function createSchedules(db, request) {
  const b = await readBody(request);
  if (!b) return BAD();

  const target = await db.prepare('SELECT id, role FROM users WHERE id = ?').bind(String(b.userId ?? '')).first();
  if (!target || target.role !== 'employee') return fail('Choose a valid employee.', 400);

  const type = await db.prepare('SELECT id, start_time FROM shift_types WHERE id = ? AND active = 1')
    .bind(String(b.shiftTypeId ?? '')).first();
  if (!type) return fail('Choose an active shift.', 400);

  const dates = Array.isArray(b.dates) ? [...new Set(b.dates.map(String))] : [];
  if (dates.length === 0) return fail('Choose at least one date.');
  if (dates.length > 62) return fail('You can assign up to 62 days at a time.');
  if (!dates.every(isDayStr)) return fail('One of the dates is not valid.');

  const startTime = String(b.startTime ?? type.start_time);
  const endTime = b.endTime ? String(b.endTime) : null;
  const err = validateSchedule({ startTime, endTime });
  if (err) return fail(err);

  let created = 0;
  const skipped = [];
  for (const date of dates) {
    const result = await db.prepare(`INSERT OR IGNORE INTO schedules
        (id, user_id, work_date, shift_type_id, start_time, end_time) VALUES (?, ?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), target.id, date, type.id, startTime, endTime)
      .run();
    if ((result.meta?.changes ?? 0) > 0) created++;
    else skipped.push(date);
  }
  return json({ created, skipped }, 201);
}

async function updateSchedule(db, id, request) {
  const b = await readBody(request);
  if (!b) return BAD();

  const current = await db.prepare('SELECT * FROM schedules WHERE id = ?').bind(id).first();
  if (!current) return fail('Assignment not found.', 404);

  const typeId = b.shiftTypeId !== undefined ? String(b.shiftTypeId) : current.shift_type_id;
  const type = await db.prepare('SELECT id FROM shift_types WHERE id = ? AND active = 1').bind(typeId).first();
  if (!type) return fail('Choose an active shift.', 400);

  const startTime = b.startTime !== undefined ? String(b.startTime) : current.start_time;
  const endTime = b.endTime !== undefined ? (b.endTime ? String(b.endTime) : null) : current.end_time;
  const err = validateSchedule({ startTime, endTime });
  if (err) return fail(err);

  await db.prepare('UPDATE schedules SET shift_type_id = ?, start_time = ?, end_time = ? WHERE id = ?')
    .bind(type.id, startTime, endTime, id)
    .run();
  return json({ schedule: toSchedule(await db.prepare('SELECT * FROM schedules WHERE id = ?').bind(id).first()) });
}

async function deleteSchedule(db, id) {
  const result = await db.prepare('DELETE FROM schedules WHERE id = ?').bind(id).run();
  if ((result.meta?.changes ?? 0) === 0) return fail('Assignment not found.', 404);
  return json({ ok: true });
}

// Admin sets an employee's repeating work days (replaces the previous setting)
async function saveWeekly(db, userId, request) {
  const b = await readBody(request);
  if (!b) return BAD();
  await ensureWeekly(db);

  const target = await db.prepare('SELECT id, role FROM users WHERE id = ?').bind(userId).first();
  if (!target || target.role !== 'employee') return fail('Choose a valid employee.', 400);

  const type = await db.prepare('SELECT id, start_time FROM shift_types WHERE id = ? AND active = 1')
    .bind(String(b.shiftTypeId ?? '')).first();
  if (!type) return fail('Choose an active shift.', 400);

  const days = Array.isArray(b.days) ? [...new Set(b.days.map(Number))].filter(d => Number.isInteger(d) && d >= 0 && d <= 6).sort() : [];
  if (days.length === 0) return fail('Tick at least one work day.');

  const startTime = String(b.startTime ?? type.start_time);
  const endTime = b.endTime ? String(b.endTime) : null;
  const err = validateSchedule({ startTime, endTime });
  if (err) return fail(err);

  await db.prepare(`INSERT INTO weekly_schedules (user_id, days, shift_type_id, start_time, end_time, effective_from)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET days = excluded.days, shift_type_id = excluded.shift_type_id,
        start_time = excluded.start_time, end_time = excluded.end_time, effective_from = excluded.effective_from`)
    .bind(target.id, days.join(','), type.id, startTime, endTime, companyDay(new Date())).run();
  // Older one-day assignments from today onward would override the new weekly days, so clear them
  await db.prepare('DELETE FROM schedules WHERE user_id = ? AND work_date >= ?').bind(target.id, companyDay(new Date())).run();
  return json({ ok: true });
}

async function deleteWeekly(db, userId) {
  await ensureWeekly(db);
  await db.prepare('DELETE FROM weekly_schedules WHERE user_id = ?').bind(userId).run();
  await db.prepare('DELETE FROM schedules WHERE user_id = ? AND work_date >= ?').bind(userId, companyDay(new Date())).run();
  return json({ ok: true });
}
