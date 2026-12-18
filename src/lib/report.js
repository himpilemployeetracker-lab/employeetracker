// Report calculations and CSV text. No browser-only APIs here.
import { companyDay, addDays, isLate, TIMEZONE } from './rules.js';
import { recordHours, recordPay } from './format.js';
import { deductionsFor, matchPeriod, normalizePayroll } from './payroll.js';

// Start and end dates (YYYY-MM-DD) for the quick range buttons. Weeks start on Monday.
export function presetRange(name, today = companyDay(new Date())) {
  const monthStart = today.slice(0, 8) + '01';
  if (name === 'week') {
    const weekday = new Date(today + 'T00:00:00Z').getUTCDay();
    return { from: addDays(today, -((weekday + 6) % 7)), to: today };
  }
  if (name === 'lastMonth') {
    const to = addDays(monthStart, -1);
    return { from: to.slice(0, 8) + '01', to };
  }
  return { from: monthStart, to: today };
}

// Shifts still in progress are listed but not counted in hours or pay
export function buildReport({ users, records, settings, shiftTypes = [] }, { userId, from, to }) {
  const userOf = id => users.find(u => u.id === id);

  const rows = records
    .map(r => ({ r, day: companyDay(new Date(r.clockIn)) }))
    .filter(({ r, day }) => (!userId || r.userId === userId) && (!from || day >= from) && (!to || day <= to))
    .map(({ r, day }) => {
      const shiftStart = r.scheduledStart
        ?? shiftTypes.find(t => t.id === r.shiftTypeId)?.startTime ?? settings.shiftStart;
      const open = !r.clockOut;
      return {
        id: r.id,
        userId: r.userId,
        name: userOf(r.userId)?.name ?? 'Unknown',
        day,
        clockIn: r.clockIn,
        clockOut: r.clockOut,
        open,
        late: isLate(r.clockIn, { ...settings, shiftStart }),
        rate: r.rate,
        hours: open ? 0 : recordHours(r),
        pay: open ? 0 : recordPay(r, r.rate),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.clockIn.localeCompare(b.clockIn));

  const byUser = new Map();
  for (const x of rows) {
    const s = byUser.get(x.userId)
      ?? { userId: x.userId, name: x.name, days: new Set(), rates: new Set(), late: 0, open: 0, hours: 0, pay: 0 };
    if (!x.open) s.rates.add(Number(x.rate));
    s.days.add(x.day);
    s.late += x.late ? 1 : 0;
    s.open += x.open ? 1 : 0;
    s.hours += x.hours;
    s.pay += x.pay;
    byUser.set(x.userId, s);
  }
  // Pay is rounded to centavos per employee, so the printed rows add up to the printed total
  // SSS and PhilHealth come off only for a full pay period (see payroll.js); a custom range gets none
  const payroll = normalizePayroll(settings.payroll);
  const period = matchPeriod(payroll, from, to);
  const summary = [...byUser.values()].map(s => {
    const gross = Math.round(s.pay * 100) / 100;
    const { sss, philhealth } = deductionsFor(gross, payroll, period);
    const net = Math.max(0, Math.round((gross - sss - philhealth) * 100) / 100);
    return { ...s, days: s.days.size, rates: [...s.rates], pay: gross, sss, philhealth, net };
  });

  const totals = summary.reduce(
    (t, s) => ({
      days: t.days + s.days, late: t.late + s.late, open: t.open + s.open,
      hours: t.hours + s.hours, pay: t.pay + s.pay,
      sss: t.sss + s.sss, philhealth: t.philhealth + s.philhealth, net: t.net + s.net,
    }),
    { days: 0, late: 0, open: 0, hours: 0, pay: 0, sss: 0, philhealth: 0, net: 0 }
  );
  const deducting = (payroll.sss.on || payroll.philhealth.on);
  return { rows, summary, totals, period, payroll, deducting };
}

export const clockText = iso =>
  new Date(iso).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', timeZone: TIMEZONE });

// Quotes every cell, and stops Excel from running a name that starts like a formula
const cell = value => {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};
const toCsv = lines => lines.map(line => line.map(cell).join(',')).join('\r\n');

export const summaryCsv = ({ summary, totals }) => toCsv([
  ['Employee', 'Days worked', 'Times late', 'Hours', 'Gross pay (PHP)', 'SSS (PHP)', 'PhilHealth (PHP)', 'Net pay (PHP)'],
  ...summary.map(s => [s.name, s.days, s.late, s.hours.toFixed(2), s.pay.toFixed(2), s.sss.toFixed(2), s.philhealth.toFixed(2), s.net.toFixed(2)]),
  ['TOTAL', totals.days, totals.late, totals.hours.toFixed(2), totals.pay.toFixed(2), totals.sss.toFixed(2), totals.philhealth.toFixed(2), totals.net.toFixed(2)],
]);

export const detailCsv = ({ rows }) => toCsv([
  ['Employee', 'Date', 'Clock in', 'Clock out', 'Hours', 'Late', 'Pay per hour (PHP)', 'Pay (PHP)'],
  ...rows.map(x => [
    x.name, x.day, clockText(x.clockIn), x.open ? 'Still working' : clockText(x.clockOut),
    x.open ? '' : x.hours.toFixed(2), x.late ? 'Yes' : 'No', Number(x.rate).toFixed(2), x.open ? '' : x.pay.toFixed(2),
  ]),
]);
