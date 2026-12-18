import { useEffect, useRef, useState } from 'react';
import { changeMyPassword } from '../lib/api.js';
import { validatePassword } from '../lib/validators.js';

export default function ChangePassword() {
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [msg, setMsg] = useState({ text: '', error: false });
  const [busy, setBusy] = useState(false);
  const messageRef = useRef(null);

  // Bring the result into view so the employee sees it on a long page
  useEffect(() => {
    if (msg.text && messageRef.current) messageRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [msg]);

  async function submit(e) {
    e.preventDefault();
    if (!form.current) return setMsg({ text: 'Enter your current password.', error: true });
    const err = validatePassword(form.next);
    if (err) return setMsg({ text: err, error: true });
    if (form.next === form.current) return setMsg({ text: 'The new password must be different.', error: true });
    if (form.next !== form.confirm) return setMsg({ text: 'The new passwords do not match.', error: true });

    setBusy(true);
    try {
      await changeMyPassword(form.current, form.next);
      setForm({ current: '', next: '', confirm: '' });
      setMsg({ text: 'Password changed. Use the new password the next time you sign in.', error: false });
    } catch (ex) {
      setMsg({ text: ex.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h3>Change my password</h3>
      <form onSubmit={submit} noValidate>
        <div className="rules-grid">
          <label>
            Current password
            <input type="password" maxLength={100} value={form.current}
              onChange={e => setForm({ ...form, current: e.target.value })} />
          </label>
          <label>
            New password (at least 6 characters)
            <input type="password" maxLength={100} value={form.next}
              onChange={e => setForm({ ...form, next: e.target.value })} />
          </label>
          <label>
            Confirm new password
            <input type="password" maxLength={100} value={form.confirm}
              onChange={e => setForm({ ...form, confirm: e.target.value })} />
          </label>
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn primary" disabled={busy}>Change password</button>
        </div>
      </form>
      {msg.text && <div ref={messageRef} className={msg.error ? 'error' : 'notice'}>{msg.text}</div>}
    </section>
  );
}
