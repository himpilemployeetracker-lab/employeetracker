import { useState } from 'react';
import * as api from '../../lib/api.js';
import { to12 } from '../../lib/rules.js';
import { validateShiftType } from '../../lib/validators.js';

export default function ShiftTypes({ data, onRefresh, run, say }) {
  const types = data.shiftTypes ?? [];
  const [form, setForm] = useState({ name: '', startTime: '08:00', endTime: '' });
  const [drafts, setDrafts] = useState({});

  const draftOf = t => drafts[t.id] ?? { name: t.name, startTime: t.startTime, endTime: t.endTime ?? '' };
  const setDraft = (t, patch) => setDrafts(d => ({ ...d, [t.id]: { ...draftOf(t), ...patch } }));

  function add() {
    const err = validateShiftType(form);
    if (err) return say(err, true);
    run(async () => {
      await api.createShiftType({ name: form.name.trim(), startTime: form.startTime, endTime: form.endTime || null });
      setForm({ name: '', startTime: '08:00', endTime: '' });
      say('Shift added. You can now choose it in Set work days.');
      await onRefresh();
    });
  }

  function save(t) {
    const d = draftOf(t);
    const err = validateShiftType(d);
    if (err) return say(err, true);
    run(async () => {
      await api.updateShiftType(t.id, { name: d.name.trim(), startTime: d.startTime, endTime: d.endTime || null });
      setDrafts(x => { const n = { ...x }; delete n[t.id]; return n; });
      say(`${d.name.trim()} saved.`);
      await onRefresh();
    });
  }

  function toggle(t) {
    run(async () => {
      await api.updateShiftType(t.id, { active: !t.active });
      say(`${t.name} ${t.active ? 'turned off. It cannot be assigned any more.' : 'turned on.'}`);
      await onRefresh();
    });
  }

  return (
    <section className="card">
      <h3>Shift names and times</h3>
      <p className="muted small" style={{ marginTop: 0 }}>
        A shift is a name with a start and end time, for example "Morning" 8:00 AM to 5:00 PM. Employees count as Late
        after the start time plus the grace period in Settings. Pay does not depend on the shift: it uses the employee's pay per hour.
      </p>

      <div className="rules-grid">
        <label>
          Shift name
          <input type="text" maxLength={40} value={form.name}
            onChange={e => setForm({ ...form, name: e.target.value })} />
        </label>
        <label>
          Start time
          <input type="time" value={form.startTime}
            onChange={e => setForm({ ...form, startTime: e.target.value })} />
        </label>
        <label>
          End time (optional)
          <input type="time" value={form.endTime}
            onChange={e => setForm({ ...form, endTime: e.target.value })} />
        </label>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn primary" onClick={add}>Add shift</button>
      </div>

      {types.length > 0 && (
        <div className="table-wrap" style={{ marginTop: 14 }}>
          <table>
            <thead>
              <tr><th>Shift</th><th>Start</th><th>End</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {types.map(t => {
                const d = draftOf(t);
                const changed = drafts[t.id] !== undefined;
                return (
                  <tr key={t.id}>
                    <td>
                      <input type="text" maxLength={40} value={d.name}
                        onChange={e => setDraft(t, { name: e.target.value })} />
                    </td>
                    <td>
                      <input type="time" value={d.startTime}
                        onChange={e => setDraft(t, { startTime: e.target.value })} />
                      <div className="muted small">{to12(d.startTime)}</div>
                    </td>
                    <td>
                      <input type="time" value={d.endTime}
                        onChange={e => setDraft(t, { endTime: e.target.value })} />
                      <div className="muted small">{d.endTime ? to12(d.endTime) : 'Not set'}</div>
                    </td>
                    <td>
                      {t.active ? <span className="badge in">In use</span> : <span className="badge out">Off</span>}
                    </td>
                    <td>
                      <div className="row">
                        {changed && <button className="btn primary small-btn" onClick={() => save(t)}>Save</button>}
                        <button className="btn ghost small-btn" onClick={() => toggle(t)}>
                          {t.active ? 'Turn off' : 'Turn on'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
