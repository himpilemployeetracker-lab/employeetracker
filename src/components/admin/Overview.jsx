import { Stat, LocationLink } from './common.jsx';
import {
  peso, fmtHours, fmtTime, recordHours, recordPay, isToday, isThisMonth,
} from '../../lib/format.js';

export default function Overview({ data, onGo }) {
  const { users, records, settings, weekly = [], schedules = [] } = data;
  const steps = [
    ['Set the office location and clock-in hours', Boolean(settings.office), 'rules', 'Open Settings'],
    ['Add your employees', users.length > 0, 'employees', 'Open Employees'],
    ['Choose which days each employee works', (weekly.length > 0 || schedules.length > 0), 'schedule', 'Open Work schedule'],
  ];
  const allDone = steps.every(s => s[1]);

  const rows = users.map(u => {
    const mine = records.filter(r => r.userId === u.id);
    const open = mine.find(r => !r.clockOut);
    const last = open || mine[0];
    const lastLoc = last ? (open ? open.inLoc : last.outLoc || last.inLoc) : null;
    const todayHrs = mine.filter(r => isToday(r.clockIn)).reduce((s, r) => s + recordHours(r), 0);
    const monthRecs = mine.filter(r => isThisMonth(r.clockIn));
    const monthHrs = monthRecs.reduce((s, r) => s + recordHours(r), 0);
    const monthPay = monthRecs.reduce((s, r) => s + recordPay(r, r.rate), 0);
    return { user: u, open, lastLoc, todayHrs, monthHrs, monthPay };
  });

  const clockedIn = rows.filter(r => r.open).length;
  const todayTotal = rows.reduce((s, r) => s + r.todayHrs, 0);
  const payrollTotal = rows.reduce((s, r) => s + r.monthPay, 0);

  return (
    <>
      {!allDone && (
        <section className="card">
          <h3>Get started in 3 steps</h3>
          <ol className="steps">
            {steps.map(([text, done, tab, button], i) => (
              <li key={tab}>
                <span className={done ? 'step-mark done' : 'step-mark'}>{done ? '✓' : i + 1}</span>
                <span>{text}</span>
                {!done && <button className="btn ghost small-btn" onClick={() => onGo(tab)}>{button}</button>}
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="stats">
        <Stat label="Employees" value={users.length} />
        <Stat label="Clocked in now" value={clockedIn} />
        <Stat label="Total hours today" value={fmtHours(todayTotal)} />
        <Stat label="Payroll this month" value={peso(payrollTotal)} />
      </div>

      <section className="card">
        <h3>Who is working now</h3>
        {rows.length === 0 ? (
          <p className="muted">No employees yet. Add them in the Employees page.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Employee</th><th>Status</th><th>Last location</th>
                  <th>Today</th><th>This month</th><th>Month pay</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ user, open, lastLoc, todayHrs, monthHrs, monthPay }) => (
                  <tr key={user.id}>
                    <td>
                      <strong>{user.name}</strong>{' '}
                      {user.active === false && <span className="badge out">Inactive</span>}
                    </td>
                    <td>
                      {open
                        ? <span className="badge in">● In since {fmtTime(open.clockIn)}</span>
                        : <span className="badge out">○ Out</span>}
                    </td>
                    <td><LocationLink loc={lastLoc} /></td>
                    <td>{fmtHours(todayHrs)}</td>
                    <td>{fmtHours(monthHrs)}</td>
                    <td>{peso(monthPay)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
