import { useCallback, useEffect, useState } from 'react';
import Login from './components/Login.jsx';
import EmployeeDashboard from './components/EmployeeDashboard.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';
import * as api from './lib/api.js';

export default function App() {
  const [data, setData] = useState(null); // {me, settings, shiftTypes, users, records}
  const [loading, setLoading] = useState(Boolean(api.getToken()));
  const [notice, setNotice] = useState(null); // {text, error}
  const load = useCallback(async () => {
    try {
      setData(await api.getState());
      setNotice(null);
    } catch (e) {
      if (e.status === 401) {
        api.setToken(null);
        setData(null);
      } else {
        setNotice({ text: e.message, error: true });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (api.getToken()) load();
  }, [load]);

  async function logout() {
    try {
      await api.logout();
    } catch {
      // ignore; the token is cleared either way
    }
    setData(null);
  }

  if (loading) return <div className="login-wrap"><p className="muted">Loading...</p></div>;

  if (!data) {
    return <Login notice={notice} onLogin={() => { setLoading(true); load(); }} />;
  }
  if (data.me.role === 'admin') {
    return <AdminDashboard data={data} onRefresh={load} onLogout={logout} />;
  }
  return <EmployeeDashboard data={data} onRefresh={load} onLogout={logout} />;
}
