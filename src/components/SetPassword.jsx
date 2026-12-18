import { useEffect, useState } from 'react';
import * as api from '../lib/api.js';
import { validatePassword } from '../lib/validators.js';

export default function SetPassword({ token, onDone }) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ password: '', confirm: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.checkInvite(token)
      .then(setInfo)
      .catch(e => setError(e.message));
  }, [token]);

  async function submit(e) {
    e.preventDefault();
    setError('');
    const err = validatePassword(form.password);
    if (err) return setError(err);
    if (form.password !== form.confirm) return setError('The passwords do not match.');

    setBusy(true);
    try {
      await api.acceptInvite(token, form.password);
      onDone('Your password is set. Sign in with your email and password.');
    } catch (ex) {
      setError(ex.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="card login-card" onSubmit={submit} noValidate>
        <h1>⏱ Set your password</h1>
        {info ? (
          <p className="muted">
            Welcome, <strong>{info.name}</strong>. Create a password for <strong>{info.email}</strong>.
          </p>
        ) : (
          !error && <p className="muted">Checking your link...</p>
        )}

        {info && (
          <>
            <label>
              New password (min. 6 characters)
              <input type="password" maxLength={100} autoComplete="new-password" value={form.password}
                onChange={e => setForm({ ...form, password: e.target.value })} />
            </label>
            <label>
              Confirm password
              <input type="password" maxLength={100} autoComplete="new-password" value={form.confirm}
                onChange={e => setForm({ ...form, confirm: e.target.value })} />
            </label>
          </>
        )}

        {error && <div className="error">{error}</div>}
        {info && (
          <button type="submit" className="btn primary full" disabled={busy}>
            {busy ? 'Saving...' : 'Save password'}
          </button>
        )}
        <p className="muted small">
          After setting your password, you must be inside the office area to sign in.
        </p>
      </form>
    </div>
  );
}
