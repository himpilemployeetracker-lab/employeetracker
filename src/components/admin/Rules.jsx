import { useState } from 'react';
import * as api from '../../lib/api.js';
import { WEEKDAYS } from '../../lib/rules.js';
import { validateRules, validateLocation, validatePayroll } from '../../lib/validators.js';
import { normalizePayroll } from '../../lib/payroll.js';

export default function Rules({ data, onRefresh, run, say }) {
  const { settings } = data;
  const [rules, setRules] = useState(() => ({ ...settings }));
  const [pay, setPay] = useState(() => normalizePayroll(settings.payroll));
  const setSss = patch => setPay(p => ({ ...p, sss: { ...p.sss, ...patch } }));
  const setPh = patch => setPay(p => ({ ...p, philhealth: { ...p.philhealth, ...patch } }));
  const [officeText, setOfficeText] = useState(() => ({
    lat: settings.office ? String(settings.office.lat) : '',
    lng: settings.office ? String(settings.office.lng) : '',
  }));

  function toggleDay(d) {
    setRules(r => ({
      ...r,
      workDays: r.workDays.includes(d) ? r.workDays.filter(x => x !== d) : [...r.workDays, d].sort(),
    }));
  }

  function saveRules() {
    const err = validateRules(rules, officeText);
    if (err) return say(err, true);
    const payErr = validatePayroll(pay);
    if (payErr) return say(payErr, true);
    const office = officeText.lat.trim()
      ? { lat: Number(officeText.lat), lng: Number(officeText.lng) }
      : null;
    run(async () => {
      await api.saveSettings({
        clockInFrom: rules.clockInFrom,
        clockInUntil: rules.clockInUntil,
        shiftStart: rules.shiftStart,
        graceMinutes: Number(rules.graceMinutes),
        workDays: rules.workDays,
        radiusMeters: Number(rules.radiusMeters),
        office,
        payroll: pay,
      });
      say(office
        ? 'Settings saved. Employees can clock in near the office.'
        : 'Settings saved. Set the office location so employees can clock in.');
      await onRefresh();
    });
  }

  async function useCurrentLocation() {
    say('Getting your location...');
    const loc = await api.getLocation();
    const err = validateLocation(loc, 'set the office location');
    if (err) return say(err, true);
    setOfficeText({ lat: loc.lat.toFixed(6), lng: loc.lng.toFixed(6) });
    say('Office location filled in from your position. Click Save settings to apply.');
  }

  return (
    <section className="card">
      <h3>Clock-in hours and working days</h3>
      <div className="rules-grid">
        <label>
          Clock-in opens
          <span className="hint">Earliest time employees can clock in</span>
          <input type="time" value={rules.clockInFrom} onChange={e => setRules({ ...rules, clockInFrom: e.target.value })} />
        </label>
        <label>
          Clock-in closes
          <span className="hint">After this time clock-in is blocked</span>
          <input type="time" value={rules.clockInUntil} onChange={e => setRules({ ...rules, clockInUntil: e.target.value })} />
        </label>
        <label>
          Normal start time
          <span className="hint">Used when a work day has no start time</span>
          <input type="time" value={rules.shiftStart} onChange={e => setRules({ ...rules, shiftStart: e.target.value })} />
        </label>
        <label>
          Grace period (minutes)
          <span className="hint">Minutes after the start time before someone is Late</span>
          <input type="number" min="0" max="180" value={rules.graceMinutes}
            onChange={e => setRules({ ...rules, graceMinutes: e.target.value })} />
        </label>
      </div>
      <div className="days">
        <span className="muted small">Working days:</span>
        {WEEKDAYS.map((name, d) => (
          <label key={d} className="check">
            <input type="checkbox" checked={rules.workDays.includes(d)} onChange={() => toggleDay(d)} />
            {name}
          </label>
        ))}
      </div>

      <div className="office-box">
        <strong>Office location</strong>
        <span className="muted small">Employees can only sign in and clock in inside this area. Easiest way: stand inside the office, press Use my current location, then Save settings.</span>
        <div className="rules-grid">
          <label>
            Latitude
            <input type="text" value={officeText.lat} placeholder="e.g. 14.5995"
              onChange={e => setOfficeText({ ...officeText, lat: e.target.value })} />
          </label>
          <label>
            Longitude
            <input type="text" value={officeText.lng} placeholder="e.g. 120.9842"
              onChange={e => setOfficeText({ ...officeText, lng: e.target.value })} />
          </label>
          <label>
            Allowed distance from the office (meters)
            <input type="number" min="5" max="5000" value={rules.radiusMeters}
              onChange={e => setRules({ ...rules, radiusMeters: e.target.value })} />
          </label>
        </div>
        <div className="row">
          <button className="btn ghost" onClick={useCurrentLocation}>Use my current location</button>
          <span className="muted small">Stand inside the building when you press this.</span>
        </div>
      </div>

      <div className="office-box">
        <strong>Payroll</strong>
        <span className="muted small">Payday and the SSS and PhilHealth amounts taken from each employee's pay. These appear in Reports and on the printed payroll.</span>
        <div className="rules-grid">
          <label>
            Payday
            <span className="hint">15th: pay covers the 16th to the 15th. 30th: pay covers the whole month. Both: 1st to 15th and 16th to the end of the month.</span>
            <select value={pay.mode} onChange={e => setPay({ ...pay, mode: e.target.value })}>
              <option value="15">Every 15th</option>
              <option value="30">Every 30th</option>
              <option value="both">15th and 30th</option>
            </select>
          </label>
          {pay.mode === 'both' && (
            <label>
              Take SSS and PhilHealth on
              <span className="hint">The monthly amount is taken once, or half on each payday</span>
              <select value={pay.deductOn} onChange={e => setPay({ ...pay, deductOn: e.target.value })}>
                <option value="first">The 15th payday</option>
                <option value="second">The 30th payday</option>
                <option value="split">Half on each payday</option>
              </select>
            </label>
          )}
        </div>
        <div className="days">
          <label className="check">
            <input type="checkbox" checked={pay.sss.on} onChange={e => setSss({ on: e.target.checked })} />
            Deduct SSS
          </label>
          <label className="check">
            <input type="checkbox" checked={pay.philhealth.on} onChange={e => setPh({ on: e.target.checked })} />
            Deduct PhilHealth
          </label>
        </div>
        <div className="rules-grid">
          <label>
            SSS employee rate (%)
            <input type="number" step="0.01" min="0" value={pay.sss.rate} onChange={e => setSss({ rate: e.target.value })} />
          </label>
          <label>
            SSS lowest salary credit
            <input type="number" min="0" value={pay.sss.minCredit} onChange={e => setSss({ minCredit: e.target.value })} />
          </label>
          <label>
            SSS highest salary credit
            <input type="number" min="0" value={pay.sss.maxCredit} onChange={e => setSss({ maxCredit: e.target.value })} />
          </label>
          <label>
            PhilHealth employee rate (%)
            <input type="number" step="0.01" min="0" value={pay.philhealth.rate} onChange={e => setPh({ rate: e.target.value })} />
          </label>
          <label>
            PhilHealth lowest salary
            <input type="number" min="0" value={pay.philhealth.minSalary} onChange={e => setPh({ minSalary: e.target.value })} />
          </label>
          <label>
            PhilHealth highest salary
            <input type="number" min="0" value={pay.philhealth.maxSalary} onChange={e => setPh({ maxSalary: e.target.value })} />
          </label>
        </div>
        <span className="muted small">
          Monthly pay is estimated from the pay in the period (doubled when there are two paydays). SSS uses the salary credit in ₱500 steps. Defaults are the 2026 employee rates. Update them if SSS or PhilHealth change.
        </span>
      </div>

      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn primary" onClick={saveRules}>Save settings</button>
      </div>
    </section>
  );
}
