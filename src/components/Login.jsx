import { useEffect, useState } from 'react';
import { login, getLocation } from '../lib/api.js';
import { validateLogin } from '../lib/validators.js';

const MAX_ATTEMPTS = 5;
const LOCK_MS = 30000;

export default function Login({ onLogin, notice }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [failures, setFailures] = useState(0);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!lockedUntil) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [lockedUntil]);

  const secondsLeft = Math.max(0, Math.ceil((lockedUntil - now) / 1000));
  const locked = secondsLeft > 0;

  async function submit(e) {
    e.preventDefault();
    if (locked) {
      setError(`Too many failed attempts. Try again in ${secondsLeft} s.`);
      return;
    }
    const err = validateLogin({ email, password });
    if (err) {
      setError(err);
      return;
    }

    setSubmitting(true);
    try {
      const loc = await getLocation();
      await login(email.trim(), password, loc);
      setFailures(0);
      setError('');
      onLogin();
    } catch (ex) {
      if (ex.status === 401) {
        const next = failures + 1;
        if (next >= MAX_ATTEMPTS) {
          setFailures(0);
          setLockedUntil(Date.now() + LOCK_MS);
          setNow(Date.now());
          setError(`Too many failed attempts. Try again in ${LOCK_MS / 1000} s.`);
        } else {
          setFailures(next);
          setError(`${ex.message} ${MAX_ATTEMPTS - next} attempt(s) left.`);
        }
      } else {
        setError(ex.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="card login-card" onSubmit={submit} noValidate>
        <h1>⏱ Employee Tracker</h1>
        <p className="muted">Sign in with the email and password your admin gave you. Employees must be at the office to sign in.</p>

        <label>
          Email
          <input type="email" value={email} maxLength={100} autoComplete="username"
            onChange={e => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input type="password" value={password} maxLength={100} autoComplete="current-password"
            onChange={e => setPassword(e.target.value)} />
        </label>

        {notice && <div className={notice.error ? 'error' : 'notice'}>{notice.text}</div>}
        {error && <div className="error">{error}</div>}
        <button type="submit" className="btn primary full" disabled={locked || submitting}>
          {locked ? `Locked (${secondsLeft}s)` : submitting ? 'Signing in...' : 'Sign in'}
        </button>

        <p className="muted small" style={{ marginBottom: 0 }}>
          Forgot your password? Ask your admin to give you a new one.
        </p>
      </form>
    </div>
  );
}
