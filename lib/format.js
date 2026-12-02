import { convert } from '@/lib/currency';

/** Native currency of stored amounts for each company desk. Must match backend config.companies.*.currency */
export const COMPANY_CURRENCY = {
  uk: 'GBP',
  seamless: 'INR',
};

export function baseCurrencyFor(company) {
  return COMPANY_CURRENCY[company] || 'GBP';
}

// Display context: amounts are stored in `baseCurrency`; UI may convert to `displayCurrency`.
let baseCurrency = 'GBP';
let displayCurrency = 'GBP';
let rates = null;

export const setMoneyContext = ({ base, display, rates: rateMap } = {}) => {
  baseCurrency = base || 'GBP';
  displayCurrency = display || baseCurrency;
  rates = rateMap || null;
};

/** @deprecated use setMoneyContext */
export const setCurrency = (c, rateMap) => {
  setMoneyContext({ base: baseCurrency, display: c, rates: rateMap });
};

// When on (INR display only), every amount uses Lakh (L) / Crore (Cr).
let lakhCr = false;
export const setLakhCr = (on) => {
  lakhCr = !!on;
};

function formatNative(n, cur) {
  const v = Number(n || 0);
  if (cur === 'INR') {
    if (lakhCr) {
      const a = Math.abs(v);
      const f = (x) => x.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      if (a >= 1e7) return `₹${f(v / 1e7)} Cr`;
      if (a >= 1e5) return `₹${f(v / 1e5)} L`;
    }
    return '₹' + v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return '£' + v.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function resolveAmount(n) {
  const v = Number(n || 0);
  if (displayCurrency === baseCurrency) return { value: v, currency: baseCurrency };
  if (!rates) return { value: v, currency: baseCurrency };
  const out = convert(v, baseCurrency, displayCurrency, rates);
  if (out == null) return { value: v, currency: baseCurrency };
  return { value: out, currency: displayCurrency };
}

/** Format a stored amount for the current company / display currency. */
export const money = (n) => {
  const { value, currency } = resolveAmount(n);
  return formatNative(value, currency);
};

/** Alias used across the app. */
export const gbp = money;

export const currencyCode = () => resolveAmount(0).currency;
export const baseCurrencyCode = () => baseCurrency;

/** Same as money — Lakh/Crore applies everywhere when enabled. */
export const gbpTop = money;

export const dmy = (d) => (d ? new Date(d).toISOString().slice(0, 10).split('-').reverse().join('/') : '-');
export const ymd = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
export const dateTime = (d) =>
  d ? new Date(d).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '-';

export function invoiceState(i) {
  if (i.paymentStatus === 'AmountMissing') return { label: 'Amount missing', tone: 'gray' };
  if (i.paymentStatus === 'Paid') return { label: 'Paid', tone: 'green' };
  if (i.overdueDays > 0) return { label: `Overdue ${i.overdueDays}d`, tone: 'red' };
  if (i.paymentStatus === 'Partial') return { label: 'Partial', tone: 'amber' };
  return { label: i.daysToDue === 0 ? 'Due today' : `Due in ${i.daysToDue}d`, tone: 'blue' };
}
