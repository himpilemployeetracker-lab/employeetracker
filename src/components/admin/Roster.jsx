import { useState } from 'react';
import { companyDay, addDays, to12, isLate } from '../../lib/rules.js';
import { fmtTime, fmtHours, recordHours } from '../../lib/format.js';

const longDay = d =>
  new Date(d + 'T00:00:00Z').toLocaleDateString('en-PH', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });

// Who is scheduled on a chosen day, grouped by shift, with their clock-in status
export default function Roster({ data }) {
  const { users, schedules, records, shiftTypes, settings } = data;
  const today = companyDay(new Date());
  const [date, setDate] = useState(today);

  const nameOf = id => users.find(u => u.id === id)?.name ?? 'Unknown';
  const dayRecords = records.filter(r => companyDay(new Date(r.clockIn)) === date);
  const daySchedules = schedules.filter(s => s.date === date);

  // One group per shift, in the shift list order
  const groups = shiftTypes
    .map(t => ({ type: t, items: daySchedules.filter(s => s.shiftTypeId === t.id) }))
    .filter(g => g.items.length > 0);
  const unknownShift = daySchedules.filter(s => !shiftTypes.some(t => t.id === s.shiftTypeId));

  const unscheduledIn = dayRecords.filter(r => !daySchedules.some(s => s.userId === r.userId));

  function statusOf(s) {
    const rec = dayRecords.find(r => r.userId === s.userId);
    if (rec) {
      if (rec.clockOut) return { text: `Finished · ${fmtHours(recordHours(rec))}`, tone: 'in' };
      const late = isLate(rec.clockIn, { ...settings, shiftStart: s.startTime });
      return { text: `Clocked in ${fmtTime(rec.clockIn)}${late ? ' (late)' : ''}`, tone: late ? 'late' : 'in' };
    }
    if (date > today) return { text: 'Scheduled', tone: 'out' };
    if (date === today) return { text: 'Not clocked in yet', tone: 'out' };
    return { text: 'No clock-in', tone: 'late' };
  }

  const clockedIn = daySchedules.filter(s => dayRecords.some(r => r.userId === s.userId)).length;
  const missing = date <= today ? daySchedules.length - clockedIn : 0;

  return (
    <section className="card">
      <div className="section-head">
        <h3>Who is working on this day</h3>
        <div className="row">
          <button className="btn ghost small-btn" onClick={() => setDate(addDays(date, -1))}>← Previous</button>
          <button className="btn ghost small-btn" onClick={() => setDate(today)}>Today</button>
          <button className="btn ghost small-btn" onClick={() => setDate(addDays(date, 1))}>Next →</button>
          <input type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} />
        </div>
      </div>

      <p style={{ marginTop: 0, fontWeight: 600 }}>{longDay(date)}</p>

      <div className="chips" style={{ marginBottom: 14 }}>
        <span className="chip">Scheduled: {daySchedules.length}</span>
        <span className="chip">Clocked in: {clockedIn}</span>
        {date <= today && <span className="chip">Not clocked in: {missing}</span>}
        {unscheduledIn.length > 0 && <span className="chip">Clocked in without a schedule: {unscheduledIn.length}</span>}
      </div>

      {daySchedules.length === 0 && unscheduledIn.length === 0 && (
        <p className="muted">Nobody is scheduled on this day. Add work days in the Work schedule page.</p>
      )}

      {groups.map(({ type, items }) => (
        <div key={type.id} className="roster-group">
          <div className="roster-head">
            <div>
              <strong>{type.name}</strong>
              <span className="muted small"> · starts {to12(type.startTime)}</span>
            </div>
            <span className="chip">{items.length} employee{items.length === 1 ? '' : 's'}</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Employee</th><th>Scheduled</th><th>Status</th></tr>
              </thead>
              <tbody>
                {items.map(s => {
                  const st = statusOf(s);
                  return (
                    <tr key={s.id}>
                      <td><strong>{nameOf(s.userId)}</strong></td>
                      <td>
                        {to12(s.startTime)}
                        {s.endTime ? ` – ${to12(s.endTime)}` : ''}
                      </td>
                      <td>
                        <span className={`badge ${st.tone === 'late' ? 'late' : st.tone === 'in' ? 'in' : 'out'}`}>
                          {st.text}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      {unknownShift.length > 0 && (
        <div className="roster-group">
          <strong>Other or removed shift</strong>
          <ul style={{ margin: '8px 0 0' }}>
            {unknownShift.map(s => <li key={s.id}>{nameOf(s.userId)} · {to12(s.startTime)}</li>)}
          </ul>
        </div>
      )}

      {unscheduledIn.length > 0 && (
        <div className="roster-group">
          <strong>Clocked in without a schedule</strong>
          <ul style={{ margin: '8px 0 0' }}>
            {unscheduledIn.map(r => (
              <li key={r.id}>{nameOf(r.userId)} · in at {fmtTime(r.clockIn)}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
