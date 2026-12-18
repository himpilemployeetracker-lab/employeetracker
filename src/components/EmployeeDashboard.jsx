import { useEffect, useState } from 'react';
import * as api from '../lib/api.js';
import ChangePassword from './ChangePassword.jsx';
import {
  clockInCheck, isLate, to12, WEEKDAYS, companyDay, addDays,
} from '../lib/rules.js';
import {
  peso, fmtHours, fmtTime, fmtDate, fmtElapsed, recordHours, recordPay, isToday, isThisMonth,
} from '../lib/format.js';

function Stat({ label, value }) {
  return (
    <div className="card stat">
      <div className="muted small">{label}</div>
      <div className="stat-value">{value}</div>
    </div>
  );
}

const dayLabel = date =>
  new Date(date + 'T00:00:00Z').toLocaleDateString('en-PH', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });

export default function EmployeeDashboard({ data, onRefresh, onLogout }) {
  const { me, settings, records, shiftTypes = [], schedules = [] } = data;
  const [, force] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({ text: '', error: false });
  const say = (text, error = false) => setMsg({ text, error });

  // Re-render every second so the live timer and clock-in window stay current
  useEffect(() => {
    const t = setInterval(() => force(n => n + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const now = new Date();
  const today = companyDay(now);
  const open = records.find(r => !r.clockOut);
  const todaySchedule = schedules.find(s => s.date === today);
  const todayType = todaySchedule ? shiftTypes.find(t => t.id === todaySchedule.shiftTypeId) : null;
  const upcoming = schedules.filter(s => s.date >= today && s.date <= addDays(today, 13));
  const typeOf = r => shiftTypes.find(t => t.id === r.shiftTypeId);
  const lateSettings = r => ({ ...settings, shiftStart: r.scheduledStart ?? typeOf(r)?.startTime ?? settings.shiftStart });
  const timeWindow = clockInCheck(now, settings);
  const days = settings.workDays.map(d => WEEKDAYS[d]).join(', ');
  const rate = me.rate;

  const todayHrs = records.filter(r => isToday(r.clockIn)).reduce((s, r) => s + recordHours(r), 0);
  const monthRecs = records.filter(r => isThisMonth(r.clockIn));
  const monthHrs = monthRecs.reduce((s, r) => s + recordHours(r), 0);
  const monthPay = monthRecs.reduce((s, r) => s + recordPay(r, rate), 0);

  async function clockIn() {
    if (busy || open) return;
    const t = clockInCheck(new Date(), settings);
    if (!t.ok) return say(t.message, true);
    if (!todaySchedule) return say('You are not scheduled to work today. Ask your admin.', true);
    setBusy(true);
    say('Checking your location...');
    try {
      const loc = await api.getLocation();
      await api.clockIn(loc);
      say('Clocked in. Location verified by the server.');
      await onRefresh();
    } catch (e) {
      say(e.message, true);
    } finally {
      setBusy(false);
    }
  }

  async function clockOut() {
    if (busy || !open) return;
    setBusy(true);
    say('Getting your location...');
    try {
      const loc = await api.getLocation();
      await api.clockOut(loc);
      say(loc ? 'Clocked out. Good work!' : 'Clocked out. Location was unavailable.');
      await onRefresh();
    } catch (e) {
      say(e.message, true);
    } finally {
      setBusy(false);
    }
  }

  const canClockIn = !busy && timeWindow.ok && settings.office && todaySchedule;

  return (
    <div className="page">
      <header className="topbar">
        <strong>⏱ Employee Tracker</strong>
        <div className="row">
          <span>{me.name}</span>
          <button className="btn ghost" onClick={onLogout}>Log out</button>
        </div>
      </header>

      <section className="card status">
        <div>
          <div className="muted small">Current status</div>
          {open
            ? <div className="badge in">● Clocked in since {fmtTime(open.clockIn)}</div>
            : <div className="badge out">○ Clocked out</div>}
          <div className="timer">{open ? fmtElapsed(Date.now() - new Date(open.clockIn)) : '00:00:00'}</div>
          {!open && !timeWindow.ok && <div className="error small-msg">{timeWindow.message}</div>}
          {!open && !settings.office && (
            <div className="error small-msg">The office location is not set yet, so clock-in is disabled.</div>
          )}
          {msg.text && <div className={msg.error ? 'error small-msg' : 'muted small'}>{msg.text}</div>}
        </div>

        {open ? (
          <button className="btn danger big" disabled={busy} onClick={clockOut}>Clock Out</button>
        ) : (
          <div className="clockin-box">
            {todaySchedule ? (
              <div className="today-shift">
                <div className="muted small">Your work today</div>
                <strong>{todayType?.name ?? 'Shift'}</strong>
                <div className="muted small">
                  Starts {to12(todaySchedule.startTime)}
                  {todaySchedule.endTime ? ` · ends ${to12(todaySchedule.endTime)}` : ''}
                </div>
              </div>
            ) : (
              <div className="error small-msg">You are not scheduled to work today.</div>
            )}
            <button className="btn primary big" disabled={!canClockIn} onClick={clockIn}>Clock In</button>
          </div>
        )}
      </section>

      <section className="card rules-info">
        <strong>How it works</strong>
        <div className="muted small">
          Press Clock In when you arrive and Clock Out when you finish. You can clock in from {to12(settings.clockInFrom)} to {to12(settings.clockInUntil)} on {days}, only on days you are scheduled, and only at the office. Only the admin can change a time after it is saved.
        </div>
      </section>

      <section className="card">
        <h3>My work days (next 14 days)</h3>
        {upcoming.length === 0 ? (
          <p className="muted">You have no work days in the next 14 days. Ask your admin.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Date</th><th>Shift</th><th>Start</th><th>End</th></tr>
              </thead>
              <tbody>
                {upcoming.map(s => (
                  <tr key={s.id}>
                    <td>{dayLabel(s.date)}{s.date === today && <span className="badge in" style={{ marginLeft: 8 }}>Today</span>}</td>
                    <td>{shiftTypes.find(t => t.id === s.shiftTypeId)?.name ?? 'Shift'}</td>
                    <td>{to12(s.startTime)}</td>
                    <td>{s.endTime ? to12(s.endTime) : <span className="muted">Open</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="stats">
        <Stat label="Hours today" value={fmtHours(todayHrs)} />
        <Stat label="Hours this month" value={fmtHours(monthHrs)} />
        <Stat label="My pay per hour" value={`${peso(rate)}`} />
        <Stat label="Estimated pay this month" value={peso(monthPay)} />
      </div>

      <section className="card">
        <h3>My attendance</h3>
        {records.length === 0 ? (
          <p className="muted">No records yet. Clock in on your scheduled shift to start.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Date</th><th>Shift</th><th>In</th><th>Out</th><th>Hours</th><th>Rate</th><th>Pay</th><th>Notes</th></tr>
              </thead>
              <tbody>
                {records.map(r => (
                  <tr key={r.id}>
                    <td>{fmtDate(r.clockIn)}</td>
                    <td>{typeOf(r)?.name ?? (r.manual ? 'Manual entry' : 'Not recorded')}</td>
                    <td>{fmtTime(r.clockIn)}</td>
                    <td>{r.clockOut ? fmtTime(r.clockOut) : <span className="badge in">Active</span>}</td>
                    <td>{fmtHours(recordHours(r))}</td>
                    <td>{peso(r.rate ?? rate)}</td>
                    <td>{peso(recordPay(r, rate))}</td>
                    <td>
                      {isLate(r.clockIn, lateSettings(r)) && <span className="badge late">Late</span>}{' '}
                      {r.edited && <span className="badge edited">Edited by admin</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">Pay = hours worked × the rate shown on that row.</p>
      </section>

      <ChangePassword />
    </div>
  );
}
