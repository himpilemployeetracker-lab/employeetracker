import { useState } from 'react';
import * as api from '../../lib/api.js';
import { peso, fmtTime } from '../../lib/format.js';
import { validateRate, validateEmail, validatePassword } from '../../lib/validators.js';

export default function Employees({ data, onRefresh, run, say }) {
  const { users, records } = data;
  const [newEmp, setNewEmp] = useState({ name: '', email: '', password: '', rate: '' });
  const [manage, setManage] = useState({ id: '', name: '', active: true });
  const [drafts, setDrafts] = useState({});
  const [newPassword, setNewPassword] = useState('');
  const [addError, setAddError] = useState('');
  const [manageError, setManageError] = useState('');
  const [busy, setBusy] = useState(false);

  // Runs an API call for this section and shows errors next to the buttons
  async function call(action, setError) {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function addEmployee() {
    const name = newEmp.name.trim();
    if (!name) return setAddError('Employee name is required.');
    if (name.length > 80) return setAddError('Name is too long (80 characters max).');
    const emailErr = validateEmail(newEmp.email);
    if (emailErr) return setAddError(emailErr);
    const pwErr = validatePassword(newEmp.password);
    if (pwErr) return setAddError(pwErr);
    const rateErr = validateRate(newEmp.rate);
    if (rateErr) return setAddError(rateErr);
    call(async () => {
      await api.addEmployee({ name, email: newEmp.email.trim(), password: newEmp.password, rate: Number(newEmp.rate) });
      setNewEmp({ name: '', email: '', password: '', rate: '' });
      say(`${name} was added. Give them their email and password.`);
      await onRefresh();
    }, setAddError);
  }

  function pickEmployee(id) {
    setNewPassword('');
    setManageError('');
    const u = users.find(x => x.id === id);
    setManage(u ? { id: u.id, name: u.name, active: u.active !== false } : { id: '', name: '', active: true });
  }

  function saveManage() {
    if (!manage.id) return setManageError('Choose an employee first.');
    const name = manage.name.trim();
    if (!name) return setManageError('Employee name is required.');
    if (name.length > 80) return setManageError('Name is too long (80 characters max).');
    call(async () => {
      await api.updateEmployee(manage.id, { name, active: manage.active });
      say(`${name} was updated.${manage.active ? '' : ' They are signed out and cannot sign in until reactivated.'}`);
      await onRefresh();
    }, setManageError);
  }

  function resetPassword() {
    if (!manage.id) return setManageError('Choose an employee first.');
    const err = validatePassword(newPassword);
    if (err) return setManageError(err);
    call(async () => {
      await api.updateEmployee(manage.id, { password: newPassword });
      setNewPassword('');
      say(`Password reset for ${manage.name}. Give them the new password.`);
    }, setManageError);
  }

  function saveRate(u) {
    const value = drafts[u.id];
    const err = validateRate(value);
    if (err) return say(err, true);
    run(async () => {
      await api.setRate(u.id, Number(value));
      setDrafts(d => { const n = { ...d }; delete n[u.id]; return n; });
      say(`${u.name} is now paid ${peso(Number(value))} per hour for new clock-ins.`);
      await onRefresh();
    });
  }

  return (
    <>
      <section className="card">
        <h3>Add employee</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          Type the employee's name, email and a password, then tell them their email and password. They can change the password themselves after signing in.
        </p>
        <div className="rules-grid">
          <label>
            Full name
            <input type="text" maxLength={80} value={newEmp.name}
              onChange={e => setNewEmp({ ...newEmp, name: e.target.value })} />
          </label>
          <label>
            Email
            <input type="email" maxLength={100} value={newEmp.email}
              onChange={e => setNewEmp({ ...newEmp, email: e.target.value })} />
          </label>
          <label>
            Password (at least 6 characters)
            <input type="text" maxLength={100} autoComplete="off" value={newEmp.password}
              onChange={e => setNewEmp({ ...newEmp, password: e.target.value })} />
          </label>
          <label>
            Pay per hour (₱)
            <input type="number" min="0.01" max="10000" step="0.01" value={newEmp.rate}
              onChange={e => setNewEmp({ ...newEmp, rate: e.target.value })} />
          </label>
        </div>
        {addError && <div className="error" style={{ marginTop: 12 }}>{addError}</div>}
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn primary" disabled={busy} onClick={addEmployee}>Add employee</button>
        </div>
      </section>

      <section className="card">
        <h3>Edit or reset an employee</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          Choose an employee to rename them, turn their account off, or give them a new password.
        </p>
        {users.length === 0 ? (
          <p className="muted">No employees yet. Add one above.</p>
        ) : (
          <>
            <div className="rules-grid">
              <label>
                Employee
                <select value={manage.id} onChange={e => pickEmployee(e.target.value)}>
                  <option value="">Choose an employee...</option>
                  {users.map(u => (
                    <option key={u.id} value={u.id}>{u.name}{u.active === false ? ' (inactive)' : ''}</option>
                  ))}
                </select>
              </label>
              <label>
                Full name
                <input type="text" maxLength={80} value={manage.name} disabled={!manage.id}
                  onChange={e => setManage({ ...manage, name: e.target.value })} />
              </label>
            </div>
            <div className="days">
              <label className="check">
                <input type="checkbox" checked={manage.active} disabled={!manage.id}
                  onChange={e => setManage({ ...manage, active: e.target.checked })} />
                Account is on (the employee can sign in)
              </label>
            </div>

            {manageError && <div className="error" style={{ marginTop: 12 }}>{manageError}</div>}
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn primary" disabled={!manage.id || busy} onClick={saveManage}>Save changes</button>
            </div>

            <div className="rules-grid" style={{ marginTop: 16 }}>
              <label>
                New password (use this if they forgot theirs)
                <input type="text" maxLength={100} autoComplete="off" value={newPassword} disabled={!manage.id}
                  onChange={e => setNewPassword(e.target.value)} />
              </label>
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn ghost" disabled={!manage.id || busy} onClick={resetPassword}>Reset password</button>
            </div>
          </>
        )}
      </section>

      <section className="card">
        <h3>Pay per hour</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          This rate is used every time the employee clocks in. Past records keep the rate they were saved with. To change one past record, use the Time records page.
        </p>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Employee</th><th>Status</th><th>Last clock-in</th><th>Pay per hour (₱)</th></tr>
            </thead>
            <tbody>
              {users.map(u => {
                const last = records.find(r => r.userId === u.id);
                return (
                  <tr key={u.id}>
                    <td><strong>{u.name}</strong><div className="muted small">{u.email}</div></td>
                    <td>
                      {u.active === false
                        ? <span className="badge out">Inactive</span>
                        : <span className="badge in">Active</span>}
                    </td>
                    <td>{last ? fmtTime(last.clockIn) : <span className="muted">Never</span>}</td>
                    <td>
                      <div className="row">
                        <input type="number" min="0.01" max="10000" step="0.01" className="rate-input"
                          value={drafts[u.id] ?? u.rate}
                          onChange={e => setDrafts({ ...drafts, [u.id]: e.target.value })} />
                        {drafts[u.id] !== undefined && (
                          <button className="btn primary small-btn" onClick={() => saveRate(u)}>Save</button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
