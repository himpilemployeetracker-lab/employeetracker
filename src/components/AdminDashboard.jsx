import { useEffect, useState } from 'react';
import ChangePassword from './ChangePassword.jsx';
import Overview from './admin/Overview.jsx';
import Employees from './admin/Employees.jsx';
import Schedule from './admin/Schedule.jsx';
import Shifts from './admin/Shifts.jsx';
import Rules from './admin/Rules.jsx';
import Reports from './admin/Reports.jsx';

const TABS = [
  ['overview', 'Today'],
  ['employees', 'Employees'],
  ['schedule', 'Work schedule'],
  ['attendance', 'Time records'],
  ['reports', 'Reports'],
  ['rules', 'Settings'],
  ['account', 'My password'],
];

// One plain sentence at the top of each page saying what it is for
const TIPS = {
  overview: 'See who is working right now and the hours and pay recorded this month.',
  employees: 'Add your staff, set their pay per hour, and give someone a new password if they forgot theirs.',
  schedule: 'Choose which days each employee works. Employees can only clock in on the days you assign to them.',
  attendance: 'Every clock-in and clock-out is listed here. Use it to fix a mistake or add a shift someone missed.',
  reports: 'Total days, lates, hours and pay for any dates, ready to download for Excel.',
  rules: 'Set the office location, clock-in hours and working days. Do this first.',
};

export default function AdminDashboard({ data, onRefresh, onLogout }) {
  const [tab, setTab] = useState('overview');
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const say = (text, error = false) => setNotice({ text, error });

  // Runs an API action, shows any server error, and always clears the busy flag
  async function run(action) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      say(e.message, true);
    } finally {
      setBusy(false);
    }
  }

  // Keep the admin screen current: refresh every 30 seconds and when the window regains focus
  useEffect(() => {
    const refreshNow = () => { if (!document.hidden) onRefresh(); };
    const timer = setInterval(refreshNow, 30000);
    window.addEventListener('focus', refreshNow);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refreshNow);
    };
  }, [onRefresh]);

  function go(next) {
    setTab(next);
    setNotice(null);
  }

  const shared = { data, onRefresh, run, say, busy };

  return (
    <div className="page">
      <header className="topbar">
        <strong>⏱ Employee Tracker · Admin</strong>
        <div className="row">
          <button className="btn ghost small-btn" onClick={() => onRefresh()}>Refresh</button>
          <button className="btn ghost" onClick={onLogout}>Log out</button>
        </div>
      </header>

      <nav className="tabs">
        {TABS.map(([key, label]) => (
          <button key={key} className={tab === key ? 'tab active' : 'tab'} onClick={() => go(key)}>
            {label}
          </button>
        ))}
      </nav>

      {TIPS[tab] && <p className="help">{TIPS[tab]}</p>}
      {notice && <div className={notice.error ? 'error' : 'notice'}>{notice.text}</div>}

      {tab === 'overview' && <Overview data={data} onGo={go} />}
      {tab === 'employees' && <Employees {...shared} />}
      {tab === 'schedule' && <Schedule {...shared} />}
      {tab === 'attendance' && <Shifts {...shared} />}
      {tab === 'reports' && <Reports data={data} />}
      {tab === 'rules' && <Rules {...shared} />}
      {tab === 'account' && <ChangePassword />}
    </div>
  );
}
