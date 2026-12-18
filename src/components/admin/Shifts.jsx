import { useState } from 'react';
import * as api from '../../lib/api.js';
import { isLate, to12 } from '../../lib/rules.js';
import {
  peso, fmtHours, fmtTime, fmtDate, recordHours, recordPay, toInput, fromInput, dayOf,
} from '../../lib/format.js';
import { validateRate, validateAttendance } from '../../lib/validators.js';
import { LocationLink, OffsiteBadge } from './common.jsx';
import Roster from './Roster.jsx';

const blankNew = { userId: '', inVal: '', outVal: '', rate: '', note: '' };

// Current time as a datetime-local value; used as the latest allowed time
const nowInput = () => toInput(new Date().toISOString());
const nowText = () => new Date().toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' });

// Makes "in the future" errors say what the current time is
function explain(err) {
  if (err && err.includes('future')) {
    return `${err} The current time is ${nowText()}. Enter a time that has already passed, or leave Clock out empty if the employee is still working.`;
  }
  return err;
}

function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      <span className="field-hint">{hint || ' '}</span>
    </label>
  );
}

export default function Shifts({ data, onRefresh, run, say }) {
  const { users, records, settings, shiftTypes = [] } = data;
  const [filter, setFilter] = useState({ userId: '', from: '', to: '' });
  const [adding, setAdding] = useState(false);
  const [newShift, setNewShift] = useState(blankNew);
  const [addError, setAddError] = useState('');
  const [editing, setEditing] = useState(null); // {id, inVal, outVal, rateVal, note}
  const [editError, setEditError] = useState('');

  const nameOf = id => users.find(u => u.id === id)?.name ?? 'Unknown';
  const typeOf = r => shiftTypes.find(t => t.id === r.shiftTypeId);
  const lateSettings = r => ({ ...settings, shiftStart: r.scheduledStart ?? typeOf(r)?.startTime ?? settings.shiftStart });

  const shown = records.filter(r => {
    if (filter.userId && r.userId !== filter.userId) return false;
    const day = dayOf(r.clockIn);
    if (filter.from && day < filter.from) return false;
    if (filter.to && day > filter.to) return false;
    return true;
  });
  const totalHours = shown.reduce((s, r) => s + recordHours(r), 0);
  const totalPay = shown.reduce((s, r) => s + recordPay(r, r.rate), 0);

  // Totals per shift, so the admin sees how much each shift cost
  const byShift = {};
  shown.forEach(r => {
    const key = typeOf(r)?.name ?? (r.manual ? 'Manual entry' : 'Not recorded');
    byShift[key] = byShift[key] || { count: 0, hours: 0, pay: 0 };
    byShift[key].count += 1;
    byShift[key].hours += recordHours(r);
    byShift[key].pay += recordPay(r, r.rate);
  });

  function chooseEmployeeForNew(id) {
    const u = users.find(x => x.id === id);
    setNewShift({ ...newShift, userId: id, rate: u ? String(u.rate) : '' });
  }

  function addShift() {
    setAddError('');
    if (!newShift.userId) return setAddError('Choose an employee.');
    const inIso = fromInput(newShift.inVal);
    if (!inIso) return setAddError('Enter a valid clock-in date and time.');
    const outIso = newShift.outVal ? fromInput(newShift.outVal) : null;
    if (newShift.outVal && !outIso) return setAddError('Enter a valid clock-out date and time.');
    const rateErr = validateRate(newShift.rate);
    if (rateErr) return setAddError(rateErr);
    if (newShift.note.length > 200) return setAddError('Note is too long (200 characters max).');
    const others = records.filter(r => r.userId === newShift.userId);
    const err = validateAttendance({ clockIn: inIso, clockOut: outIso }, others);
    if (err) return setAddError(explain(err));

    run(async () => {
      await api.createShift({
        userId: newShift.userId,
        clockIn: inIso,
        clockOut: outIso,
        rate: Number(newShift.rate),
        note: newShift.note.trim(),
      });
      setNewShift(blankNew);
      setAdding(false);
      setFilter({ userId: newShift.userId, from: '', to: '' });
      say('Shift added. The list now shows this employee\'s shifts.');
      await onRefresh();
    });
  }

  function startEdit(r) {
    setEditError('');
    setEditing({
      id: r.id,
      inVal: toInput(r.clockIn),
      outVal: r.clockOut ? toInput(r.clockOut) : '',
      rateVal: String(r.rate),
      note: r.note ?? '',
    });
  }

  function saveEdit() {
    const rec = records.find(r => r.id === editing.id);
    if (!rec) return setEditError('This shift no longer exists.');
    const rateErr = validateRate(editing.rateVal);
    if (rateErr) return setEditError(rateErr);
    const inIso = fromInput(editing.inVal);
    if (!inIso) return setEditError('Enter a valid clock-in date and time.');
    const outIso = editing.outVal ? fromInput(editing.outVal) : null;
    if (editing.outVal && !outIso) return setEditError('Enter a valid clock-out date and time.');
    if (editing.note.length > 200) return setEditError('Note is too long (200 characters max).');
    const others = records.filter(r => r.userId === rec.userId && r.id !== rec.id);
    const err = validateAttendance({ clockIn: inIso, clockOut: outIso }, others);
    if (err) return setEditError(explain(err));

    run(async () => {
      try {
        await api.editRecord(rec.id, inIso, outIso, Number(editing.rateVal), editing.note.trim());
      } catch (e) {
        return setEditError(explain(e.message));
      }
      setEditing(null);
      setEditError('');
      say('Shift updated.');
      await onRefresh();
    });
  }

  function removeShift(r) {
    if (!window.confirm(`Delete this shift for ${nameOf(r.userId)} on ${fmtDate(r.clockIn)}? This cannot be undone.`)) return;
    run(async () => {
      await api.deleteShift(r.id);
      say('Shift deleted.');
      await onRefresh();
    });
  }

  return (
    <>
      <Roster data={data} />

      <section className="card">
        <div className="section-head">
          <h3>Add a missed shift</h3>
          <button className="btn primary small-btn" onClick={() => { setAdding(!adding); setAddError(''); }}>
            {adding ? 'Close' : '+ Add shift'}
          </button>
        </div>

        {adding && (
          <>
            <div className="form-grid">
              <Field label="Employee">
                <select value={newShift.userId} onChange={e => chooseEmployeeForNew(e.target.value)}>
                  <option value="">Choose an employee...</option>
                  {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </Field>
              <Field label="Clock in" hint="Must be in the past">
                <input type="datetime-local" max={nowInput()} value={newShift.inVal}
                  onChange={e => setNewShift({ ...newShift, inVal: e.target.value })} />
              </Field>
              <Field label="Clock out" hint="Leave empty if still working">
                <input type="datetime-local" max={nowInput()} value={newShift.outVal}
                  onChange={e => setNewShift({ ...newShift, outVal: e.target.value })} />
              </Field>
              <Field label="Pay per hour (₱)" hint="Filled in from the employee's pay">
                <input type="number" min="0.01" max="10000" step="0.01" value={newShift.rate}
                  onChange={e => setNewShift({ ...newShift, rate: e.target.value })} />
              </Field>
              <Field label="Note" hint="e.g. holiday, forgot to clock in">
                <input type="text" maxLength={200} value={newShift.note}
                  onChange={e => setNewShift({ ...newShift, note: e.target.value })} />
              </Field>
            </div>
            <p className="muted small" style={{ marginBottom: 0 }}>Current time: <strong>{nowText()}</strong></p>
            {addError && <div className="error" style={{ marginTop: 12 }}>{addError}</div>}
            <div className="form-actions">
              <button className="btn primary" onClick={addShift}>Save shift</button>
              <button className="btn ghost" onClick={() => { setAdding(false); setAddError(''); setNewShift(blankNew); }}>Cancel</button>
            </div>
          </>
        )}
      </section>

      <section className="card">
        <div className="section-head">
          <h3>All time records</h3>
          <button className="btn ghost small-btn" onClick={() => setFilter({ userId: '', from: '', to: '' })}>
            Clear filters
          </button>
        </div>

        <div className="form-grid">
          <Field label="Employee">
            <select value={filter.userId} onChange={e => setFilter({ ...filter, userId: e.target.value })}>
              <option value="">All employees</option>
              {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </Field>
          <Field label="From">
            <input type="date" value={filter.from} onChange={e => setFilter({ ...filter, from: e.target.value })} />
          </Field>
          <Field label="To">
            <input type="date" value={filter.to} onChange={e => setFilter({ ...filter, to: e.target.value })} />
          </Field>
        </div>

        <div className="totals">
          <span>Shifts: {shown.length}</span>
          <span>Hours: {fmtHours(totalHours)}</span>
          <span>Pay: {peso(totalPay)}</span>
        </div>
        {Object.keys(byShift).length > 0 && (
          <div className="chips" style={{ marginBottom: 12 }}>
            {Object.entries(byShift).map(([name, v]) => (
              <span key={name} className="chip">
                {name}: {v.count} shift{v.count === 1 ? '' : 's'} · {fmtHours(v.hours)} · {peso(v.pay)}
              </span>
            ))}
          </div>
        )}

        {records.length >= 1000 && (
          <div className="notice">Showing only the latest 1000 shifts. Older shifts are not listed here.</div>
        )}
        {editError && !editing && <div className="error">{editError}</div>}

        {shown.length === 0 ? (
          records.length === 0 ? (
            <p className="muted">No time records yet. They appear here when employees clock in.</p>
          ) : (
            <div className="notice">
              No shifts match these filters.
              {(() => {
                const outside = records.filter(r => !filter.userId || r.userId === filter.userId).length;
                return outside > 0
                  ? ` This employee has ${outside} shift(s) on other dates. Click Clear filters to see them.`
                  : ' This employee has no shifts yet. Check the employee and dates, or click Clear filters.';
              })()}
            </div>
          )
        ) : (
          <div className="table-wrap">
            <table className="wrap-table">
              <thead>
                <tr>
                  <th>Employee and shift</th><th>Date</th><th>Time</th><th>Hours</th>
                  <th>Rate</th><th>Pay</th><th>Locations</th><th>Note</th><th></th>
                </tr>
              </thead>
              <tbody>
                {shown.map(r => {
                  const isEditing = editing?.id === r.id;
                  const late = isLate(r.clockIn, lateSettings(r));
                  const rows = [
                    <tr key={r.id}>
                      <td>
                        <strong>{nameOf(r.userId)}</strong>
                        <div className="cell-sub">{typeOf(r)?.name ?? (r.manual ? 'Manual entry' : 'Not recorded')}</div>
                        <div style={{ marginTop: 4 }}>
                          {late && <span className="badge late">Late</span>}{' '}
                          {r.manual && <span className="badge edited">Manual</span>}{' '}
                          {r.edited && <span className="badge edited">Edited</span>}{' '}
                          <OffsiteBadge loc={r.inLoc} settings={settings} />
                        </div>
                      </td>
                      <td>{fmtDate(r.clockIn)}</td>
                      <td>
                        <div>
                          {fmtTime(r.clockIn)} → {r.clockOut ? fmtTime(r.clockOut) : <span className="badge in">Active</span>}
                        </div>
                        {r.scheduledStart && <div className="cell-sub">Scheduled {to12(r.scheduledStart)}</div>}
                      </td>
                      <td>{fmtHours(recordHours(r))}</td>
                      <td>{peso(r.rate)}</td>
                      <td>{peso(recordPay(r, r.rate))}</td>
                      <td>
                        <div className="cell-sub">In</div>
                        <LocationLink loc={r.inLoc} />
                        {r.clockOut && (
                          <>
                            <div className="cell-sub">Out</div>
                            <LocationLink loc={r.outLoc} />
                          </>
                        )}
                      </td>
                      <td style={{ maxWidth: 200 }}>{r.note || <span className="muted">—</span>}</td>
                      <td>
                        <div className="row">
                          <button className="btn ghost small-btn" onClick={() => startEdit(r)}>Edit</button>
                          <button className="btn ghost small-btn" onClick={() => removeShift(r)}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  ];
                  if (isEditing) {
                    rows.push(
                      <tr key={`${r.id}-edit`} className="edit-row">
                        <td colSpan={9}>
                          <div className="form-grid">
                            <Field label="Clock in">
                              <input type="datetime-local" max={nowInput()} value={editing.inVal}
                                onChange={e => setEditing({ ...editing, inVal: e.target.value })} />
                            </Field>
                            <Field label="Clock out" hint="Leave empty if still working">
                              <input type="datetime-local" max={nowInput()} value={editing.outVal}
                                onChange={e => setEditing({ ...editing, outVal: e.target.value })} />
                            </Field>
                            <Field label="Pay per hour (₱)">
                              <input type="number" min="0.01" max="10000" step="0.01" value={editing.rateVal}
                                onChange={e => setEditing({ ...editing, rateVal: e.target.value })} />
                            </Field>
                            <Field label="Note">
                              <input type="text" maxLength={200} value={editing.note}
                                onChange={e => setEditing({ ...editing, note: e.target.value })} />
                            </Field>
                          </div>
                          {editError && <div className="error" style={{ marginTop: 10 }}>{editError}</div>}
                          <div className="form-actions">
                            <button className="btn primary" onClick={saveEdit}>Save changes</button>
                            <button className="btn ghost" onClick={() => { setEditing(null); setEditError(''); }}>Cancel</button>
                          </div>
                        </td>
                      </tr>
                    );
                  }
                  return rows;
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small">
          Each record keeps the pay rate it had when it was saved. Changing one record does not change the others or the employee's current pay per hour.
          Leave Clock out empty if the employee is still working.
        </p>
      </section>
    </>
  );
}
