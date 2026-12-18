// Payday settings, pay periods and SSS / PhilHealth deductions. No browser-only APIs here.
import { addDays } from './rules.js';

export const DEFAULT_PAYROLL = {
  mode: 'both',        // '15' = paid on the 15th, '30' = paid on the 30th, 'both' = twice a month
  deductOn: 'second',  // only when mode is 'both': take deductions on the 'first' (15th), 'second' (30th) or 'split' (half each)
  sss: { on: true, rate: 5, minCredit: 5000, maxCredit: 35000 },
  philhealth: { on: true, rate: 2.5, minSalary: 10000, maxSalary: 100000 },
};

export const MODES = ['15', '30', 'both'];
export const DEDUCT_ON = ['first', 'second', 'split'];

const num = (v, d) => (v === '' || v == null || !Number.isFinite(Number(v)) ? d : Number(v));

// Fills in anything missing, so settings saved before this feature still work
export function normalizePayroll(p) {
  const d = DEFAULT_PAYROLL;
  const x = p && typeof p === 'object' ? p : {};
  return {
    mode: MODES.includes(x.mode) ? x.mode : d.mode,
    deductOn: DEDUCT_ON.includes(x.deductOn) ? x.deductOn : d.deductOn,
    sss: {
      on: x.sss?.on ?? d.sss.on,
      rate: num(x.sss?.rate, d.sss.rate),
      minCredit: num(x.sss?.minCredit, d.sss.minCredit),
      maxCredit: num(x.sss?.maxCredit, d.sss.maxCredit),
    },
    philhealth: {
      on: x.philhealth?.on ?? d.philhealth.on,
      rate: num(x.philhealth?.rate, d.philhealth.rate),
      minSalary: num(x.philhealth?.minSalary, d.philhealth.minSalary),
      maxSalary: num(x.philhealth?.maxSalary, d.philhealth.maxSalary),
    },
  };
}

const round2 = n => Math.round(n * 100) / 100;
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

// Employee share for a whole month. SSS uses a salary credit in 500-peso steps; PhilHealth uses the salary itself.
export function monthlyContributions(monthly, payroll) {
  const p = normalizePayroll(payroll);
  if (!(monthly > 0)) return { sss: 0, philhealth: 0 };
  const credit = clamp(Math.round(monthly / 500) * 500, p.sss.minCredit, p.sss.maxCredit);
  return {
    sss: p.sss.on ? round2((credit * p.sss.rate) / 100) : 0,
    philhealth: p.philhealth.on
      ? round2((clamp(monthly, p.philhealth.minSalary, p.philhealth.maxSalary) * p.philhealth.rate) / 100)
      : 0,
  };
}

// ---- Pay periods ----
const monthEnd = day => {
  const d = new Date(day.slice(0, 8) + '01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
};
const prevMonthStart = day => addDays(day.slice(0, 8) + '01', -1).slice(0, 8) + '01';

// Pay periods for the chosen mode, newest first. A period is { from, to, slot }.
// slot: 'first' | 'second' | 'full'
export function payPeriods(payroll, today, count = 8) {
  const { mode } = normalizePayroll(payroll);
  const out = [];
  let m = today.slice(0, 8) + '01';
  for (let i = 0; i < 6; i++) {
    const end = monthEnd(m);
    if (mode === 'both') {
      out.push({ from: m, to: m.slice(0, 8) + '15', slot: 'first' });
      out.push({ from: m.slice(0, 8) + '16', to: end, slot: 'second' });
    } else if (mode === '30') {
      out.push({ from: m, to: end, slot: 'full' });
    } else {
      out.push({ from: prevMonthStart(m).slice(0, 8) + '16', to: m.slice(0, 8) + '15', slot: 'full' });
    }
    m = prevMonthStart(m);
  }
  return out.filter(p => p.from <= today).sort((a, b) => b.to.localeCompare(a.to)).slice(0, count);
}

// The period a chosen date range matches, or null for a custom range
export function matchPeriod(payroll, from, to) {
  if (!from || !to) return null;
  const { mode } = normalizePayroll(payroll);
  for (const p of payPeriods(payroll, to, 8)) if (p.from === from && p.to === to) return p;
  // A whole calendar month is also a full payroll when paid twice a month
  if (mode === 'both' && from.endsWith('-01') && to === monthEnd(from)) return { from, to, slot: 'full' };
  return null;
}

// Deductions for one employee's gross pay in the chosen range. The monthly pay is estimated
// from this period's gross (times 2 when the month has two paydays).
export function deductionsFor(gross, payroll, period) {
  const p = normalizePayroll(payroll);
  if (!period || !(gross > 0)) return { sss: 0, philhealth: 0 };
  const perMonth = p.mode === 'both' && period.slot !== 'full' ? 2 : 1;
  const month = monthlyContributions(gross * perMonth, p);
  const share = total => {
    if (period.slot === 'full') return total;
    if (p.deductOn === 'split') return period.slot === 'first' ? round2(total / 2) : round2(total - round2(total / 2));
    return p.deductOn === period.slot ? total : 0;
  };
  const sss = share(month.sss);
  const philhealth = share(month.philhealth);
  return { sss, philhealth };
}
