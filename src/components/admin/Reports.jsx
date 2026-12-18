import { useState } from 'react';
import { peso, fmtHours } from '../../lib/format.js';
import { presetRange, buildReport, summaryCsv, detailCsv, clockText } from '../../lib/report.js';
import { companyDay } from '../../lib/rules.js';
import { payPeriods, matchPeriod } from '../../lib/payroll.js';

const PRESETS = [['week', 'This week'], ['month', 'This month'], ['lastMonth', 'Last month']];

const dayText = d =>
  new Date(d + 'T00:00:00Z').toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

function download(filename, csv) {
  // The leading BOM makes Excel read names with accents correctly
  const url = URL.createObjectURL(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Reports({ data }) {
  const periods = payPeriods(data.settings.payroll, companyDay(new Date()));
  const [filter, setFilter] = useState(() => {
    const today = companyDay(new Date());
    const last = periods.find(p => p.to <= today) ?? periods[0] ?? presetRange('month');
    return { userId: '', from: last.from, to: last.to };
  });
  const badRange = filter.from && filter.to && filter.from > filter.to;
  const report = buildReport(data, filter);
  const { rows, summary, totals, deducting } = report;
  const period = matchPeriod(data.settings.payroll, filter.from, filter.to);
  const periodKey = period ? `${period.from}|${period.to}` : '';
  const span = `${filter.from || 'start'}-to-${filter.to || 'today'}`;

  // The server sends only the latest 1000 shifts, so an older range would be incomplete
  const oldest = data.records.length >= 1000 ? companyDay(new Date(data.records[data.records.length - 1].clockIn)) : null;
  const cutOff = oldest && (!filter.from || filter.from <= oldest);

  // Payroll lists only people with finished shifts in the chosen dates
  const payroll = summary.filter(s => s.rates.length > 0);
  const withDeductions = !!period && deducting;

  return (
    <>
      <section className="card">
        <div className="section-head">
          <h3>Choose a report</h3>
          <div className="row">
            {PRESETS.map(([key, label]) => (
              <button key={key} className="btn ghost small-btn"
                onClick={() => setFilter({ ...filter, ...presetRange(key) })}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="form-grid">
          <label className="field">
            <span className="field-label">Payroll period</span>
            <select value={periodKey}
              onChange={e => {
                const [from, to] = e.target.value.split('|');
                if (from) setFilter({ ...filter, from, to });
              }}>
              <option value="">Custom dates</option>
              {periods.map(p => (
                <option key={p.from + p.to} value={`${p.from}|${p.to}`}>{dayText(p.from)} to {dayText(p.to)}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Employee</span>
            <select value={filter.userId} onChange={e => setFilter({ ...filter, userId: e.target.value })}>
              <option value="">All employees</option>
              {data.users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="field-label">From</span>
            <input type="date" value={filter.from} onChange={e => setFilter({ ...filter, from: e.target.value })} />
          </label>
          <label className="field">
            <span className="field-label">To</span>
            <input type="date" value={filter.to} onChange={e => setFilter({ ...filter, to: e.target.value })} />
          </label>
        </div>
        {badRange && <div className="error">The From date must be on or before the To date.</div>}
        {deducting && !period && !badRange && (
          <div className="notice">
            SSS and PhilHealth are only deducted for a full payroll period. Choose a Payroll period above to include them.
          </div>
        )}
        {cutOff && (
          <div className="notice">
            Only the latest 1000 shifts are loaded (back to {dayText(oldest)}), so this report may be incomplete.
          </div>
        )}
      </section>

      <section className="card">
        <div className="section-head">
          <h3>Summary</h3>
          <div className="row">
          <button className="btn primary small-btn" disabled={badRange || payroll.length === 0}
            onClick={() => window.print()}>
            Print payroll
          </button>
          <button className="btn ghost small-btn" disabled={rows.length === 0}
            onClick={() => download(`summary-${span}.csv`, summaryCsv(report))}>
            Download summary (CSV)
          </button>
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="muted">No shifts found for these choices.</p>
        ) : (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Employee</th><th>Days worked</th><th>Times late</th><th>Hours</th><th>Gross pay</th>{period && deducting && <><th>SSS</th><th>PhilHealth</th><th>Net pay</th></>}</tr>
                </thead>
                <tbody>
                  {summary.map(s => (
                    <tr key={s.userId}>
                      <td><strong>{s.name}</strong></td>
                      <td>{s.days}</td>
                      <td>{s.late}</td>
                      <td>{fmtHours(s.hours)}</td>
                      <td>{peso(s.pay)}</td>
                      {period && deducting && <><td>{peso(s.sss)}</td><td>{peso(s.philhealth)}</td><td><strong>{peso(s.net)}</strong></td></>}
                    </tr>
                  ))}
                  <tr>
                    <td><strong>Total</strong></td>
                    <td><strong>{totals.days}</strong></td>
                    <td><strong>{totals.late}</strong></td>
                    <td><strong>{fmtHours(totals.hours)}</strong></td>
                    <td><strong>{peso(totals.pay)}</strong></td>
                    {period && deducting && <><td><strong>{peso(totals.sss)}</strong></td><td><strong>{peso(totals.philhealth)}</strong></td><td><strong>{peso(totals.net)}</strong></td></>}
                  </tr>
                </tbody>
              </table>
            </div>
            {totals.open > 0 && (
              <p className="muted small">
                {totals.open} shift(s) still in progress are not counted in hours or pay until clock-out.
              </p>
            )}
          </>
        )}
      </section>

      {rows.length > 0 && (
        <section className="card">
          <div className="section-head">
            <h3>Daily details</h3>
            <button className="btn ghost small-btn" onClick={() => download(`details-${span}.csv`, detailCsv(report))}>
              Download details (CSV)
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Employee</th><th>Date</th><th>Clock in</th><th>Clock out</th><th>Hours</th><th>Pay</th></tr>
              </thead>
              <tbody>
                {rows.map(x => (
                  <tr key={x.id}>
                    <td>{x.name}</td>
                    <td>{dayText(x.day)}</td>
                    <td>{clockText(x.clockIn)} {x.late && <span className="badge late">Late</span>}</td>
                    <td>{x.open ? <span className="badge in">Still working</span> : clockText(x.clockOut)}</td>
                    <td>{x.open ? '—' : fmtHours(x.hours)}</td>
                    <td>{x.open ? '—' : peso(x.pay)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Shown only on paper */}
      {!badRange && payroll.length > 0 && (
        <section className="print-sheet">
          <h2>Payroll</h2>
          <p>
            Period: {filter.from ? dayText(filter.from) : 'Start'} to {filter.to ? dayText(filter.to) : 'today'}
            <br />Printed: {dayText(companyDay(new Date()))}
          </p>
          {withDeductions && <p>SSS and PhilHealth are the employee shares, estimated from the pay in this period.</p>}
          {deducting && !period && <p><strong>No SSS or PhilHealth deducted: these dates are not a full payroll period.</strong></p>}
          {cutOff && <p><strong>Incomplete: only shifts back to {dayText(oldest)} are included.</strong></p>}
          {totals.open > 0 && <p><strong>Not included: {totals.open} shift(s) not yet clocked out.</strong></p>}
          <table>
            <thead>
              <tr>
                <th>Employee</th><th>Days</th><th>Hours</th><th>Rate / hour</th><th>Gross pay</th>
                {withDeductions && <><th>SSS</th><th>PhilHealth</th><th>Net pay</th></>}
                <th className="sign">Signature</th>
              </tr>
            </thead>
            <tbody>
              {payroll.map(s => (
                <tr key={s.userId}>
                  <td>{s.name}</td>
                  <td>{new Set(rows.filter(x => x.userId === s.userId && !x.open).map(x => x.day)).size}</td>
                  <td>{s.hours.toFixed(2)}</td>
                  <td>{s.rates.length === 1 ? peso(s.rates[0]) : 'Varies'}</td>
                  <td>{peso(s.pay)}</td>
                  {withDeductions && <><td>{peso(s.sss)}</td><td>{peso(s.philhealth)}</td><td><strong>{peso(s.net)}</strong></td></>}
                  <td></td>
                </tr>
              ))}
              <tr>
                <td colSpan={4}><strong>Total payroll</strong></td>
                <td><strong>{peso(payroll.reduce((sum, s) => sum + s.pay, 0))}</strong></td>
                {withDeductions && <>
                  <td><strong>{peso(payroll.reduce((sum, s) => sum + s.sss, 0))}</strong></td>
                  <td><strong>{peso(payroll.reduce((sum, s) => sum + s.philhealth, 0))}</strong></td>
                  <td><strong>{peso(payroll.reduce((sum, s) => sum + s.net, 0))}</strong></td>
                </>}
                <td></td>
              </tr>
            </tbody>
          </table>
          <div className="signers">
            <div>Prepared by</div>
            <div>Approved by</div>
          </div>
        </section>
      )}
    </>
  );
}
