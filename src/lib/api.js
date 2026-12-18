// Browser client for the /api backend. The session token is kept in localStorage.
const TOKEN_KEY = 'et_token';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = token => (token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY));

async function request(method, path, body) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your internet connection.', 0);
  }
  let data = {};
  try {
    data = await res.json();
  } catch {
    // non-JSON response; keep empty data
  }
  if (!res.ok) throw new ApiError(data.error || `Request failed (${res.status}).`, res.status);
  return data;
}

// Browser location; resolves to null if denied or unavailable
export function getLocation() {
  return new Promise(resolve => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });
}

export async function login(email, password, loc) {
  const data = await request('POST', 'login', { email, password, ...(loc ?? {}) });
  setToken(data.token);
  return data.user;
}

export async function logout() {
  try {
    await request('POST', 'logout');
  } finally {
    setToken(null);
  }
}

export const getState = () => request('GET', 'state');
export const clockIn = loc => request('POST', 'clock-in', loc ?? {});
export const createSchedules = data => request('POST', 'schedules', data);
export const updateSchedule = (id, data) => request('PUT', `schedules/${id}`, data);
export const deleteSchedule = id => request('DELETE', `schedules/${id}`);
export const saveWeekly = (userId, data) => request('PUT', `weekly/${userId}`, data);
export const deleteWeekly = userId => request('DELETE', `weekly/${userId}`);
export const createShiftType = data => request('POST', 'shift-types', data);
export const updateShiftType = (id, data) => request('PUT', `shift-types/${id}`, data);
export const clockOut = loc => request('POST', 'clock-out', loc ?? {});
export const saveSettings = settings => request('PUT', 'settings', settings);
export const setRate = (userId, rate) => request('PUT', `users/${userId}/rate`, { rate });
export const editRecord = (id, clockIn, clockOut, rate, note) =>
  request('PUT', `records/${id}`, { clockIn, clockOut, rate, note });
export const createShift = data => request('POST', 'records', data);
export const deleteShift = id => request('DELETE', `records/${id}`);
export const updateEmployee = (id, data) => request('PUT', `users/${id}`, data);
export const changeMyPassword = (current, next) => request('PUT', 'me/password', { current, next });
export const addEmployee = data => request('POST', 'users', data);

// ---- Auto logout after 15 minutes of inactivity ----
const IDLE_LIMIT_MS = 15 * 60 * 1000;
const LAST_ACTIVE_KEY = 'et_last_active';
(function startIdleLogout() {
  if (typeof window === 'undefined') return;
  const mark = () => {
    try { if (getToken()) localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now())); } catch { /* ignore */ }
  };
  let lastWrite = 0;
  const onActivity = () => {
    const now = Date.now();
    if (now - lastWrite > 5000) { lastWrite = now; mark(); }
  };
  ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click']
    .forEach(ev => window.addEventListener(ev, onActivity, { passive: true }));
  const check = () => {
    try {
      if (!getToken()) return;
      const last = Number(localStorage.getItem(LAST_ACTIVE_KEY) || 0);
      if (!last) { mark(); return; }
      if (Date.now() - last > IDLE_LIMIT_MS) {
        setToken(null);
        localStorage.removeItem(LAST_ACTIVE_KEY);
        window.location.reload();
      }
    } catch { /* ignore */ }
  };
  setInterval(check, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  window.addEventListener('focus', check);
  mark();
})();

// ---- Busy state for buttons (Saving..., Loading...) and top progress bar ----
(function startBusyButtons() {
  if (typeof window === 'undefined' || window.__etBusy) return;
  window.__etBusy = true;
  const DOTS = '\u2026';
  const labelFor = text => {
    const t = (text || '').trim().toLowerCase();
    if (/log\s*in|sign\s*in/.test(t)) return 'Logging in' + DOTS;
    if (/log\s*out|sign\s*out/.test(t)) return 'Logging out' + DOTS;
    if (/clock\s*in/.test(t)) return 'Clocking in' + DOTS;
    if (/clock\s*out/.test(t)) return 'Clocking out' + DOTS;
    if (/activate/.test(t)) return 'Updating' + DOTS;
    if (/delete|remove/.test(t)) return 'Deleting' + DOTS;
    if (/refresh|reload/.test(t)) return 'Refreshing' + DOTS;
    if (/\badd\b|create|\bnew\b/.test(t)) return 'Adding' + DOTS;
    if (/save|update|apply|change|reset|submit|confirm|set\b/.test(t)) return 'Saving' + DOTS;
    return 'Loading' + DOTS;
  };

  let lastClick = null;
  window.addEventListener('click', e => {
    const btn = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!btn) return;
    if (btn.hasAttribute('data-busy')) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    lastClick = btn.classList.contains('tab') ? null : { btn, time: Date.now() };
  }, true);

  const origConfirm = window.confirm.bind(window);
  window.confirm = msg => {
    const ok = origConfirm(msg);
    if (!ok) lastClick = null; else if (lastClick) lastClick.time = Date.now();
    return ok;
  };

  let pending = 0;
  let bar = null;
  const render = () => {
    if (!bar && document.body) { bar = document.createElement('div'); bar.id = 'et-progress'; document.body.appendChild(bar); }
    if (bar) bar.setAttribute('data-on', pending > 0 ? '1' : '0');
  };
  const busyOn = btn => {
    const n = Number(btn.getAttribute('data-busy') || 0);
    if (!n) {
      btn.setAttribute('data-busy-label', labelFor(btn.textContent));
      btn.setAttribute('aria-busy', 'true');
    }
    btn.setAttribute('data-busy', String(n + 1));
  };
  const busyOff = btn => {
    const n = Number(btn.getAttribute('data-busy') || 0) - 1;
    if (n > 0) { btn.setAttribute('data-busy', String(n)); return; }
    btn.removeAttribute('data-busy');
    btn.removeAttribute('data-busy-label');
    btn.removeAttribute('aria-busy');
  };

  const origFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.includes('/api/')) return origFetch(input, init);
    let btn = null;
    if (lastClick && Date.now() - lastClick.time < 3000 && document.contains(lastClick.btn)) btn = lastClick.btn;
    pending += 1; render();
    if (btn) busyOn(btn);
    const done = () => { pending = Math.max(0, pending - 1); render(); if (btn) busyOff(btn); };
    return origFetch(input, init).finally(done);
  };
})();
