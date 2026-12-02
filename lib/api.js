const KEY = 'fe_session';
const ADMIN_COMPANY_KEY = 'fe_admin_company';

export const COMPANIES = [
  { id: 'uk', label: 'UK' },
  { id: 'seamless', label: 'Seamless' },
];

function apiBase() {
  const fromEnv = process.env.NEXT_PUBLIC_API_URL || '';
  const onVercel = typeof window !== 'undefined' && window.location.hostname.endsWith('vercel.app');
  if (onVercel && (!fromEnv || fromEnv.includes('localhost'))) {
    return 'https://finance-email-backend.vercel.app/api';
  }
  return fromEnv || 'http://localhost:5001/api';
}

export function getSession() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
}
export const setSession = (s) => localStorage.setItem(KEY, JSON.stringify(s));
export const clearSession = () => localStorage.removeItem(KEY);

export function getActiveCompany() {
  const s = getSession();
  if (!s?.user) return 'uk';
  if (s.user.role === 'finance') return s.user.company || 'uk';
  try {
    const v = localStorage.getItem(ADMIN_COMPANY_KEY);
    if (v === 'uk' || v === 'seamless') return v;
  } catch {}
  return 'uk';
}

export function setAdminCompany(company) {
  if (company !== 'uk' && company !== 'seamless') return;
  try {
    localStorage.setItem(ADMIN_COMPANY_KEY, company);
  } catch {}
}

export function companyLabel(id) {
  return COMPANIES.find((c) => c.id === id)?.label || id || 'UK';
}

/** Paths that are not company-scoped. */
function needsCompany(path) {
  if (path.startsWith('/auth')) return false;
  if (path.startsWith('/dashboard/fx')) return false;
  return true;
}

function withCompany(path) {
  if (!needsCompany(path) || /[?&]company=/.test(path)) return path;
  const company = getActiveCompany();
  if (!company) return path;
  return `${path}${path.includes('?') ? '&' : '?'}company=${encodeURIComponent(company)}`;
}

async function request(path, { method = 'GET', body, form } = {}) {
  const session = getSession();
  const headers = {};
  if (session?.token) headers.Authorization = `Bearer ${session.token}`;
  if (body) headers['Content-Type'] = 'application/json';
  const url = `${apiBase()}${withCompany(path)}`;
  let res;
  try {
    res = await fetch(url, { method, headers, body: form || (body ? JSON.stringify(body) : undefined) });
  } catch {
    throw new Error(`Cannot reach API at ${apiBase()}. Is the backend running?`);
  }
  if (res.status === 401 && session) {
    clearSession();
    window.location.href = '/login';
    throw new Error('Session expired');
  }
  return res;
}

export async function api(path, opts) {
  const res = await request(path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export async function downloadFile(path, fallbackName) {
  const res = await request(path);
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error(d.error || `Export failed (${res.status})`);
  }
  const name = /filename="?([^";]+)"?/.exec(res.headers.get('Content-Disposition') || '')?.[1] || fallbackName;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await res.blob());
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function openInvoiceFile(id) {
  const res = await request(`/invoices/${id}/file`);
  if (!res.ok) throw new Error('Invoice file not available');
  window.open(URL.createObjectURL(await res.blob()), '_blank');
}
