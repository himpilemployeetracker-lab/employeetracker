import { useState } from 'react';
import * as api from '../../lib/api.js';
import { WEEKDAYS, to12 } from '../../lib/rules.js';
import { validateSchedule } from '../../lib/validators.js';
import ShiftTypes from './ShiftTypes.jsx';

const WEEKDAYS_ALL = [0, 1, 2, 3, 4, 5, 6];

function daysText(days) {
  if (days.length === 7) return 'Every day';
  if (days.join() === '1,2,3,4,5') return 'Mon to Fri';
  return days.map(d => WEEKDAYS[d]).join(', ');
}

export default function Schedule({ data, onRefresh, run, say }) {
  const { users, shiftTypes, weekly = [] } = data;
  const activeTypes = shiftTypes.filter(t => t.active);
  const activeUsers = users.filter(u => u.active !== false);

  const blank = () => ({
    userId: '',
    shiftTypeId: activeTypes[0]?.id ?? '',
    startTime: activeTypes[0]?.startTime ?? '08:00',
    endTime: activeTypes[0]?.endTime ?? '',
    days: [1, 2, 3, 4, 5],
  });
  const [form, setForm] = useState(blank);
  const [formError, setFormError] = useState('');

  const nameOf = id => users.find(u => u.id === id)?.name ?? 'Unknown';
  const typeName = id => shiftTypes.find(t => t.id === id)?.name ?? 'Unknown shift';
  const weeklyOf = id => weekly.find(w => w.userId === id);

  function pickEmployee(userId) {
    const w = weeklyOf(userId);
    if (w) {
      setForm({ userId, shiftTypeId: w.shiftTypeId, startTime: w.startTime, endTime: w.endTime ?? '', days: w.days });
    } else {
      setForm({ ...blank(), userId });
    }
  }

  function pickShift(id) {
    const t = shiftTypes.find(x => x.id === id);
    setForm({ ...form, shiftTypeId: id, startTime: t ? t.startTime : form.startTime, endTime: t ? (t.endTime ?? '') : form.endTime });
  }

  function toggleDay(d) {
    setForm(f => ({
      ...f,
      days: f.days.includes(d) ? f.days.filter(x => x !== d) : [...f.days, d].sort(),
    }));
  }

  function save() {
    setFormError('');
    if (!form.userId) return setFormError('Choose an employee.');
    if (!form.shiftTypeId) return setFormError('Choose a shift.');
    if (form.days.length === 0) return setFormError('Tick at least one work day.');
    const err = validateSchedule({ startTime: form.startTime, endTime: form.endTime });
    if (err) return setFormError(err);

    run(async () => {
      await api.saveWeekly(form.userId, {
        shiftTypeId: form.shiftTypeId,
        startTime: form.startTime,
        endTime: form.endTime || null,
        days: form.days,
      });
      say(`Saved work days for ${nameOf(form.userId)}. They repeat every week until you change them.`);
      await onRefresh();
    });
  }

  function remove(w) {
    if (!window.confirm(`Remove all work days for ${nameOf(w.userId)}? They will not be able to clock in.`)) return;
    run(async () => {
      await api.deleteWeekly(w.userId);
      if (form.userId === w.userId) setForm(blank());
      say(`Removed work days for ${nameOf(w.userId)}.`);
      await onRefresh();
    });
  }

  const hasSaved = form.userId && weeklyOf(form.userId);

  return (
    <>
      <section className="card">
        <div className="section-head">
          <h3>Set work days</h3>
        </div>
        <p className="muted small">
          Set it once. The days repeat every week until you change them here.
          To stop an employee, remove their work days below, or deactivate them on the Employees page.
        </p>
        <div className="form-grid">
          <label className="field">
            <span className="field-label">Employee</span>
            <select value={form.userId} onChange={e => pickEmployee(e.target.value)}>
              <option value="">Choose an employee...</option>
              {activeUsers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <span className="field-hint"> </span>
          </label>
          <label className="field">
            <span className="field-label">Shift</span>
            <select value={form.shiftTypeId} onChange={e => pickShift(e.target.value)}>
              {activeTypes.length === 0 && <option value="">No shifts yet. Add one at the bottom of this page.</option>}
              {activeTypes.map(t => <option key={t.id} value={t.id}>{t.name} ({to12(t.startTime)}{t.endTime ? ` to ${to12(t.endTime)}` : ''})</option>)}
            </select>
            <span className="field-hint"> </span>
          </label>
          <label className="field">
            <span className="field-label">Start time</span>
            <input type="time" value={form.startTime} onChange={e => setForm({ ...form, startTime: e.target.value })} />
            <span className="field-hint">Late is counted after this time</span>
          </label>
          <label className="field">
            <span className="field-label">End time (optional)</span>
            <input type="time" value={form.endTime} onChange={e => setForm({ ...form, endTime: e.target.value })} />
            <span className="field-hint">Leave empty if not set</span>
          </label>
        </div>

        <div className="days" style={{ marginTop: 14 }}>
          <span className="muted small">Work on these days:</span>
          {WEEKDAYS_ALL.map(d => (
            <label key={d} className="check">
              <input type="checkbox" checked={form.days.includes(d)} onChange={() => toggleDay(d)} />
              {WEEKDAYS[d]}
            </label>
          ))}
        </div>

        {formError && <div className="error">{formError}</div>}
        <div className="form-actions">
          <button className="btn primary" onClick={save}>{hasSaved ? 'Update work days' : 'Save work days'}</button>
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <h3>Current work days</h3>
        </div>
        {weekly.length === 0 ? (
          <p className="muted">No work days set yet. Use the form above.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Employee</th><th>Work days</th><th>Shift</th><th>Start</th><th>End</th><th></th></tr>
              </thead>
              <tbody>
                {weekly.map(w => (
                  <tr key={w.userId}>
                    <td>{nameOf(w.userId)}</td>
                    <td>{daysText(w.days)}</td>
                    <td>{typeName(w.shiftTypeId)}</td>
                    <td>{to12(w.startTime)}</td>
                    <td>{w.endTime ? to12(w.endTime) : <span className="muted">Open</span>}</td>
                    <td>
                      <div className="row">
                        <button className="btn ghost small-btn" onClick={() => { pickEmployee(w.userId); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Edit</button>
                        <button className="btn ghost small-btn" onClick={() => remove(w)}>Remove</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">
          Changes apply to clock-ins that haven't happened yet. Shifts already clocked in keep their original start time.
          Deactivated employees do not appear here and cannot clock in.
        </p>
      </section>

      <ShiftTypes data={data} onRefresh={onRefresh} run={run} say={say} />
    </>
  );
}
