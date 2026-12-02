'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api, clearSession, companyLabel, COMPANIES, getActiveCompany, getSession, setAdminCompany } from '@/lib/api';
import { convert } from '@/lib/currency';
import { baseCurrencyFor, setLakhCr, setMoneyContext } from '@/lib/format';
import BrandLogo from '@/components/BrandLogo';
import { Modal, Msg } from '@/components/ui';

export function useAuth(role) {
  const router = useRouter();
  const [user, setUser] = useState(null);
  useEffect(() => {
    const s = getSession();
    if (!s) return router.replace('/login');
    if (role && s.user.role !== role) return router.replace(s.user.role === 'admin' ? '/admin' : '/finance');
    setUser(s.user);
  }, [role, router]);
  return user;
}

function initials(user) {
  const source = user?.name && user.name.trim().toLowerCase() !== user.role ? user.name : user?.email || '';
  const parts = source.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  const letters = (parts[0]?.[0] || '') + (parts[1]?.[0] || parts[0]?.[1] || '');
  return letters.toUpperCase() || 'U';
}

function UserMenu({ avatar, name, email, onChangePassword }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    const k = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, []);
  return (
    <div ref={ref} className="user-menu">
      <button type="button" className="user-chip user-trigger" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="avatar" aria-hidden="true">{avatar}</span>
        <span className="user-details">
          <span className="user-name">{name}</span>
          {email && <span className="user-meta">{email}</span>}
        </span>
        <span className="caret" aria-hidden="true">▾</span>
      </button>
      {open && (
        <div role="menu" className="user-pop">
          <div className="user-pop-head"><b>{name}</b>{email && <div className="muted small">{email}</div>}</div>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onChangePassword(); }}>🔑 Change password</button>
        </div>
      )}
    </div>
  );
}

function ChangePassword({ onClose }) {
  const [f, setF] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (f.newPassword.length < 8) return setErr('New password must be at least 8 characters');
    if (f.newPassword !== f.confirmPassword) return setErr('New password and confirmation do not match');
    setBusy(true);
    try { await api('/auth/change-password', { method: 'POST', body: f }); setDone(true); } catch (e2) { setErr(e2.message); }
    setBusy(false);
  }
  return (
    <Modal title="Change password" onClose={onClose}>
      {done ? (
        <>
          <div className="msg ok">Password changed. Use the new password next time you sign in.</div>
          <button className="btn primary" onClick={onClose}>Close</button>
        </>
      ) : (
        <form onSubmit={submit}>
          <Msg error={err} />
          <label>Current password<input type="password" autoComplete="current-password" required autoFocus value={f.currentPassword} onChange={set('currentPassword')} /></label>
          <label>New password<input type="password" autoComplete="new-password" required minLength={8} value={f.newPassword} onChange={set('newPassword')} /></label>
          <label>Confirm new password<input type="password" autoComplete="new-password" required minLength={8} value={f.confirmPassword} onChange={set('confirmPassword')} /></label>
          <div className="muted small">At least 8 characters, different from your current password.</div>
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
        </form>
      )}
    </Modal>
  );
}

export default function Shell({ user, title, children }) {
  const router = useRouter();
  const pathname = usePathname();
  const [cur, setCur] = useState(null);
  const [lakh, setLakh] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [rates, setRates] = useState(null);
  const [ratesError, setRatesError] = useState(false);
  const [ratesMeta, setRatesMeta] = useState(null);
  const [company, setCompany] = useState('uk');
  const baseCur = baseCurrencyFor(company);
  const fxGbpInr = rates ? convert(1, 'GBP', 'INR', rates) : null;

  function readDisplayCurrency(companyId) {
    const base = baseCurrencyFor(companyId);
    // Seamless has no GBP view in the header.
    if (base === 'INR') return 'INR';
    try {
      const saved = localStorage.getItem(`fe_currency_${companyId}`);
      if (saved === 'GBP' || saved === 'INR') return saved;
    } catch {}
    return base;
  }

  useEffect(() => {
    if (!user) return;
    const active = getActiveCompany();
    setCompany(active);
    setCur(readDisplayCurrency(active));
    api('/dashboard/fx')
      .then((d) => {
        setRates(d.rates || null);
        setRatesError(!d.rates);
        setRatesMeta({ cache: d.cache, stale: d.stale, fetchedAt: d.fetchedAt || d.cachedAt });
      })
      .catch(() => {
        setRates(null);
        setRatesError(true);
        setRatesMeta(null);
      });
    try { setLakh(localStorage.getItem('fe_lakh') === '1'); } catch {}
  }, [user]);

  const pick = (c) => {
    try { localStorage.setItem(`fe_currency_${company}`, c); } catch {}
    setCur(c);
  };
  const toggleLakh = (v) => {
    try { localStorage.setItem('fe_lakh', v ? '1' : '0'); } catch {}
    setLakh(v);
  };
  const pickCompany = (id) => {
    if (id === company) return;
    setAdminCompany(id);
    setCompany(id);
    // Seamless is INR-only in the UI — never keep a leftover GBP preference.
    setCur(id === 'seamless' ? 'INR' : readDisplayCurrency(id));
    // Customer drilldown is company-specific; leave it when switching desks.
    if (pathname?.startsWith('/admin/customers/')) {
      router.replace('/admin');
    }
  };
  if (!user) return <div className="center muted">Loading…</div>;

  // Seamless desk: always show INR (no GBP toggle). UK: GBP default, optional INR via FX.
  const currencyOptions = baseCur === 'INR' ? ['INR'] : ['GBP', 'INR'];
  const preferredCur = baseCur === 'INR' ? 'INR' : (cur || baseCur);
  const needsFx = preferredCur !== baseCur;
  const displayCur = needsFx && !rates ? baseCur : preferredCur;
  setMoneyContext({ base: baseCur, display: displayCur, rates });
  setLakhCr(lakh);

  const nameIsRole = user.name && user.name.trim().toLowerCase() === user.role;
  const displayName = nameIsRole ? user.email : user.name;
  const fxLabel = fxGbpInr == null ? '…' : fxGbpInr;
  const isAdmin = user.role === 'admin';
  const convertedView = displayCur !== baseCur;

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <BrandLogo size="sm" />
          <div>
            <div className="brand-title">{isAdmin ? 'Admin Desk' : 'Finance Desk'}</div>
            {!isAdmin && (
              <div className="muted small">{companyLabel(user.company || company)}</div>
            )}
          </div>
        </div>
        <div className="who">
          {isAdmin ? (
            <div className="seg" role="group" aria-label="Company">
              {COMPANIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={company === c.id ? 'on' : ''}
                  aria-pressed={company === c.id}
                  onClick={() => pickCompany(c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          ) : (
            <span className="user-chip" style={{ pointerEvents: 'none' }}>{companyLabel(user.company || company)}</span>
          )}
          {currencyOptions.length > 1 ? (
            <div
              className="seg"
              role="group"
              aria-label="Display currency"
              title={fxGbpInr == null ? 'Loading currency rates…' : `1 GBP = ₹${fxGbpInr} INR`}
            >
              {currencyOptions.map((c) => {
                const needsRates = c !== baseCur;
                return (
                  <button
                    key={c}
                    type="button"
                    className={displayCur === c ? 'on' : ''}
                    aria-pressed={displayCur === c}
                    onClick={() => pick(c)}
                    disabled={needsRates && !rates}
                  >
                    {c === 'GBP'
                      ? <><span className="seg-full">£ GBP</span><span className="seg-short">£</span></>
                      : <><span className="seg-full">₹ INR</span><span className="seg-short">₹</span></>}
                  </button>
                );
              })}
            </div>
          ) : (
            <span className="user-chip" style={{ pointerEvents: 'none' }} title="Seamless amounts are stored in INR">₹ INR</span>
          )}
          {displayCur === 'INR' && (
            <label className="check lakh-toggle" title="Show all amounts as Lakh (L) / Crore (Cr), e.g. ₹3.99 Cr.">
              <input type="checkbox" checked={lakh} onChange={(e) => toggleLakh(e.target.checked)} /> Lakh / Crore
            </label>
          )}
          <UserMenu
            avatar={initials(user)}
            name={displayName}
            email={!nameIsRole ? user.email : ''}
            onChangePassword={() => setPwOpen(true)}
          />
          <button
            className="btn"
            onClick={() => {
              clearSession();
              router.replace('/login');
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      <main className="container" key={`${company}-${displayCur}-${fxLabel}-${lakh}`}>
        {convertedView && (
          <div className="muted small" style={{ marginBottom: 8 }}>
            {ratesError || !rates
              ? `Failed to fetch live currency rates — amounts shown in ${baseCur}.`
              : <>Showing INR at 1 GBP = ₹{fxGbpInr}. Invoices and reminder mails stay in GBP.{ratesMeta?.stale ? ' Live rates unavailable; using saved rates.' : null}</>}
          </div>
        )}
        {cur && children}
      </main>
      {pwOpen && <ChangePassword onClose={() => setPwOpen(false)} />}
    </>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(([k, label]) => (
        <button key={k} role="tab" aria-selected={value === k} className={value === k ? 'tab active' : 'tab'} onClick={() => onChange(k)}>
          {label}
        </button>
      ))}
    </div>
  );
}
