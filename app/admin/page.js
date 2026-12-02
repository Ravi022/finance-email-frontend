'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { api, downloadFile } from '@/lib/api';
import { dmy, dateTime } from '@/lib/format';
import Shell, { Tabs, useAuth } from '@/components/Shell';
import InvoiceTable from '@/components/InvoiceTable';
import InvoiceModal from '@/components/InvoiceModal';
import MailLogTable from '@/components/MailLogTable';
import { Badge, Money, Msg, Stat } from '@/components/ui';
import { gbp, gbpTop } from '@/lib/format';
import { ScrollTable, usePager } from '@/components/Pagination';
import MailTemplateEditor from '@/components/MailTemplateEditor';
import GlobalCc from '@/components/GlobalCc';

function AdminBody() {
  const [tab, setTab] = useState('dashboard');
  const [openId, setOpenId] = useState(null);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Receivables overview</h1>
          <p className="page-lead">Monitor outstanding balances, ageing and reminder activity. Invoice data is read-only; the mail template can be edited.</p>
        </div>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[['dashboard', 'Dashboard'], ['customers', 'Customers'], ['invoices', 'All invoices'], ['mail', 'Mail log'], ['template', 'Mail template']]} />
      {tab === 'dashboard' && <Dashboard onOpen={setOpenId} />}
      {tab === 'customers' && <CustomerList />}
      {tab === 'invoices' && <AllInvoices onOpen={(i) => setOpenId(i._id)} />}
      {tab === 'mail' && <Mail />}
      {tab === 'template' && <MailTemplateEditor />}
      {openId && <InvoiceModal id={openId} canEdit={false} onClose={() => setOpenId(null)} />}
    </>
  );
}

export default function AdminPage() {
  const user = useAuth('admin');
  return (
    <Shell user={user} title="Management overview">
      {user && <AdminBody />}
    </Shell>
  );
}

const BUCKET_COLORS = { 'Not due': '#4d8fc4', '1-30': '#e8b339', '31-60': '#e8832e', '61-90': '#d9534f', '90+': '#8e1b14' };
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

function Donut({ buckets, total }) {
  const R = 52, C = 2 * Math.PI * R;
  let acc = 0;
  return (
    <svg viewBox="0 0 140 140" className="donut" role="img" aria-label="Outstanding by ageing bucket">
      <circle cx="70" cy="70" r={R} fill="none" stroke="var(--gray-bg)" strokeWidth="18" />
      {total > 0 && buckets.filter((b) => b.amount > 0).map((b) => {
        const len = (b.amount / total) * C;
        const el = <circle key={b.bucket} cx="70" cy="70" r={R} fill="none" stroke={BUCKET_COLORS[b.bucket]} strokeWidth="18"
          strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} transform="rotate(-90 70 70)" />;
        acc += len;
        return el;
      })}
      <text x="70" y="66" textAnchor="middle" className="donut-n">{buckets.reduce((s, b) => s + b.count, 0)}</text>
      <text x="70" y="82" textAnchor="middle" className="donut-l">open invoices</text>
    </svg>
  );
}

function Kpi({ tone = '', label, value, sub, bar }) {
  return (
    <div className={`kpi ${tone}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {bar != null && <div className="kpi-bar"><span style={{ width: `${Math.min(100, bar)}%` }} /></div>}
      <div className="kpi-sub">{sub}</div>
    </div>
  );
}

function Dashboard({ onOpen }) {
  const [d, setD] = useState(null);
  const [logs, setLogs] = useState([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    api('/dashboard/summary').then(setD).catch((e) => setErr(e.message));
    api('/dashboard/mail-logs').then((l) => setLogs(l.slice(0, 6))).catch(() => {});
  }, []);
  if (err) return <Msg error={err} />;
  if (!d) return <div className="muted">Loading…</div>;
  const t = d.totals;
  const bucketTotal = d.buckets.reduce((s, b) => s + b.amount, 0);
  const maxCust = Math.max(1, ...d.topCustomers.map((c) => c.outstanding));

  return (
    <>
      <div className="dash-meta">
        <span>As of <b>{dmy(d.asOf)}</b></span>
        <Badge tone={d.reminder.active ? 'green' : 'amber'}>{d.reminder.active ? 'Reminders active' : `Reminders start ${dmy(d.reminder.startDate)}`}</Badge>
        <span className="muted">max one mail per customer every {d.reminder.intervalDays} days</span>
      </div>
      {t.overdueCustomersWithoutEmail > 0 && <div className="banner">{t.overdueCustomersWithoutEmail} customer(s) with overdue invoices have no email address, so they will not receive reminders.</div>}

      <div className="kpi-grid">
        <Kpi tone="navy" label="Total outstanding" value={gbpTop(t.outstanding)} sub={`${t.openCount} open invoices · ${t.customers} customers`} />
        <Kpi tone="red" label="Overdue" value={gbpTop(t.overdueAmount)} bar={pct(t.overdueAmount, t.outstanding)} sub={`${pct(t.overdueAmount, t.outstanding)}% of outstanding · ${t.overdueCount} invoices`} />
        <Kpi tone="green" label="Collected" value={gbpTop(t.totalPaid)} bar={pct(t.totalPaid, t.totalInvoiced)} sub={`${pct(t.totalPaid, t.totalInvoiced)}% of ${gbpTop(t.totalInvoiced)} invoiced`} />
        <Kpi tone="blue" label="Reminders sent (30 days)" value={t.mailsLast30Days} sub={`${t.customers - t.customersWithoutEmail} of ${t.customers} customers reachable`} />
      </div>
      <div className="mini-grid">
        <div className="mini"><span className="muted">Due in 7 days</span><b>{gbpTop(t.dueIn7.amount)}</b><span className="muted small">{t.dueIn7.count} invoices</span></div>
        <div className="mini"><span className="muted">Due in 30 days</span><b>{gbpTop(t.dueIn30.amount)}</b><span className="muted small">{t.dueIn30.count} invoices</span></div>
        <div className="mini"><span className="muted">Amount missing</span><b>{t.missingAmount}</b><span className="muted small">excluded from totals</span></div>
        <div className="mini"><span className="muted">No email on file</span><b>{t.customersWithoutEmail}</b><span className="muted small">customers</span></div>
      </div>

      <div className="cols2" style={{ marginTop: 16 }}>
        <div className="card">
          <h2>Outstanding by ageing</h2>
          <div className="donut-wrap">
            <Donut buckets={d.buckets} total={bucketTotal} />
            <div className="legend">
              {d.buckets.map((b) => (
                <div className="legend-row" key={b.bucket}>
                  <i style={{ background: BUCKET_COLORS[b.bucket] }} />
                  <span>{b.bucket === 'Not due' ? 'Not due' : `${b.bucket} days overdue`}</span>
                  <span className="num r"><b>{gbpTop(b.amount)}</b> <span className="muted small">{pct(b.amount, bucketTotal)}% · {b.count}</span></span>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="card">
          <h2>Falling due soon</h2>
          {d.upcoming.length === 0 ? <div className="empty">Nothing due.</div> : d.upcoming.slice(0, 7).map((u) => (
            <div key={u._id} className="row between due-row" onClick={() => onOpen(u._id)}>
              <span>{u.customerName}<span className="muted small"> · {u.invoiceNo}</span></span>
              <span><span className="num">{gbpTop(u.outstanding)}</span> <Badge tone="blue">{u.daysToDue === 0 ? 'today' : `${u.daysToDue}d`}</Badge></span>
            </div>
          ))}
        </div>
      </div>

      <div className="cols2" style={{ marginTop: 16 }}>
        <div className="card">
          <h2>Top customers by outstanding</h2>
          {d.topCustomers.length === 0 ? <div className="empty">No open invoices.</div> : d.topCustomers.map((c) => (
            <div className="cust-row" key={c.code}>
              <div className="row between">
                <span><Link href={`/admin/customers/${c.code}`}>{c.name}</Link> <span className="muted small">{c.code} · {c.invoices} inv</span></span>
                <span className="num"><b>{gbpTop(c.outstanding)}</b>{c.overdue > 0 && <span className="small" style={{ color: 'var(--red)' }}> · {gbpTop(c.overdue)} overdue</span>}</span>
              </div>
              <div className="cust-bar" style={{ width: `${(c.outstanding / maxCust) * 100}%` }}>
                <span style={{ width: `${pct(c.overdue, c.outstanding)}%` }} />
              </div>
            </div>
          ))}
        </div>
        <div className="card">
          <h2>Recent reminder activity</h2>
          {logs.length === 0 ? <div className="empty">No reminders sent yet.</div> : logs.map((l) => (
            <div key={l._id} className="row between due-row" style={{ cursor: 'default' }}>
              <span>{l.customerName}<div className="muted small">{dateTime(l.createdAt)} · {l.to}</div></span>
              <span className="r"><span className="num">{gbpTop(l.totalDue)}</span><div><Badge tone={l.status === 'failed' ? 'red' : l.status === 'sent' ? 'green' : 'gray'}>{l.status}</Badge></div></span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

function CustomerList() {
  const [list, setList] = useState([]);
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  useEffect(() => { api('/customers').then(setList).catch((e) => setErr(e.message)); }, []);
  const shown = list.filter((c) => `${c.name} ${c.code}`.toLowerCase().includes(q.toLowerCase()));
  const pager = usePager(shown);
  return (
    <>
      <Msg error={err} ok={ok} />
      <GlobalCc onMsg={(e, o) => { setErr(e); setOk(o); }} />
      <div className="toolbar"><input className="grow" placeholder="Search customer…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <ScrollTable pager={pager} noun="customers"><table>
        <thead><tr><th>Customer</th><th>Email</th><th className="r">Invoices</th><th className="r">Outstanding</th><th className="r">Overdue</th><th className="r">Max overdue</th><th>Reminders</th></tr></thead>
        <tbody>{pager.slice.map((c) => (
          <tr key={c.code}>
            <td><Link href={`/admin/customers/${c.code}`}>{c.name}</Link><div className="muted small">{c.code}</div></td>
            <td>{c.email || <Badge tone="red">No email</Badge>}</td>
            <td className="r">{c.invoiceCount}</td><td className="r"><Money v={c.outstanding} /></td><td className="r"><Money v={c.overdueAmount} /></td>
            <td className="r">{c.maxOverdueDays ? `${c.maxOverdueDays} d` : '-'}</td>
            <td>{c.reminderEnabled ? <Badge tone="green">On</Badge> : <Badge tone="gray">Off</Badge>}</td>
          </tr>))}</tbody>
      </table></ScrollTable>
    </>
  );
}

function AllInvoices({ onOpen }) {
  const [list, setList] = useState([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [overdue, setOverdue] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams();
      if (q) p.set('q', q);
      if (status) p.set('status', status);
      if (overdue) p.set('overdue', '1');
      api(`/invoices?${p}`).then(setList).catch((e) => setErr(e.message));
    }, 200);
    return () => clearTimeout(t);
  }, [q, status, overdue]);
  async function exportExcel() {
    setBusy(true); setErr('');
    const p = new URLSearchParams({ format: 'xlsx' });
    if (q) p.set('q', q);
    if (status) p.set('status', status);
    if (overdue) p.set('overdue', '1');
    try { await downloadFile(`/invoices/export?${p}`, 'invoices.xlsx'); } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  return (
    <>
      <Msg error={err} />
      <div className="toolbar">
        <input className="grow" placeholder="Search customer, invoice, PO, SO…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option><option value="Open">Open</option><option value="Partial">Partially paid</option>
          <option value="Paid">Paid</option><option value="AmountMissing">Amount missing</option>
        </select>
        <label className="check"><input type="checkbox" checked={overdue} onChange={(e) => setOverdue(e.target.checked)} /> Overdue only</label>
        <span className="muted">{list.length} invoices</span>
        <button className="btn" disabled={busy || !list.length} onClick={exportExcel} title="Downloads the invoices matching the current search and filters">{busy ? 'Exporting…' : '⬇ Export Excel'}</button>
      </div>
      <InvoiceTable invoices={list} onOpen={onOpen} />
    </>
  );
}

function Mail() {
  const [logs, setLogs] = useState([]);
  useEffect(() => { api('/dashboard/mail-logs').then(setLogs).catch(() => {}); }, []);
  return <MailLogTable logs={logs} />;
}
