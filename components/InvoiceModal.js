'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, getActiveCompany, openInvoiceFile } from '@/lib/api';
import { baseCurrencyCode, dmy, dateTime, money, ymd } from '@/lib/format';
import { InvoiceBadge, Modal, Money, Msg } from './ui';

const emptyPay = () => ({
  amount: '',
  date: ymd(new Date()),
  mode: 'Bank transfer',
  reference: '',
  otherCharges: '',
  note: '',
});

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export default function InvoiceModal({ id, canEdit, onClose, onChanged }) {
  const [inv, setInv] = useState(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [payMode, setPayMode] = useState('full'); // 'full' | 'partial'
  const [pay, setPay] = useState(emptyPay());
  const [edit, setEdit] = useState({ amount: '', creditPeriod: '', poNo: '', soNo: '', remarks: '' });
  const [busy, setBusy] = useState(false);

  const syncFullAmount = (outstanding, charges, mode) => {
    if (mode !== 'full') return undefined;
    return String(round2((Number(outstanding) || 0) + (Number(charges) || 0)));
  };

  const load = useCallback(async () => {
    try {
      const d = await api(`/invoices/${id}`);
      setInv(d);
      setEdit({ amount: d.amount, creditPeriod: d.creditPeriod, poNo: d.poNo, soNo: d.soNo, remarks: d.remarks });
      setPayMode('full');
      setPay({
        ...emptyPay(),
        amount: d.outstanding > 0 ? String(d.outstanding) : '',
      });
    } catch (e) {
      setErr(e.message);
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function act(fn, success) {
    setErr(''); setOk(''); setBusy(true);
    try {
      const d = await fn();
      setInv(d);
      setOk(success);
      onChanged?.();
      setEdit({ amount: d.amount, creditPeriod: d.creditPeriod, poNo: d.poNo, soNo: d.soNo, remarks: d.remarks });
      if (d.outstanding > 0) {
        setPay({
          ...emptyPay(),
          amount: payMode === 'full' ? String(d.outstanding) : '',
        });
      } else {
        setPay(emptyPay());
      }
    } catch (e) {
      setErr(e.message);
    }
    setBusy(false);
  }

  const switchPayMode = (mode) => {
    setPayMode(mode);
    setErr('');
    setOk('');
    if (!inv) return;
    setPay((p) => ({
      ...p,
      amount: mode === 'full' ? syncFullAmount(inv.outstanding, p.otherCharges, 'full') : '',
    }));
  };

  const setPayField = (key, value) => {
    setPay((p) => {
      const next = { ...p, [key]: value };
      if (key === 'otherCharges' && payMode === 'full' && inv) {
        next.amount = syncFullAmount(inv.outstanding, value, 'full');
      }
      return next;
    });
  };

  const recordPayment = (e) => {
    e.preventDefault();
    const charges = round2(Number(pay.otherCharges) || 0);
    if (charges < 0) return setErr('Other charges cannot be negative');
    const amt = Number(pay.amount);
    const maxPay = round2(inv.outstanding + charges);
    if (!(amt > 0)) return setErr('Enter a payment amount greater than 0');
    if (amt > maxPay + 0.005) return setErr(`Payment exceeds outstanding including other charges (${maxPay.toFixed(2)})`);
    const remaining = round2(maxPay - amt);
    const msg =
      remaining <= 0.005
        ? 'Payment recorded. Invoice is paid; reminders stop automatically.'
        : `Payment of ${money(amt)} recorded${charges > 0 ? ` (incl. ${money(charges)} other charges added to invoice)` : ''}. Outstanding is now ${money(remaining)}.`;
    act(
      () =>
        api(`/invoices/${id}/payments`, {
          method: 'POST',
          body: {
            amount: amt,
            date: pay.date,
            mode: pay.mode,
            reference: pay.reference,
            otherCharges: charges > 0 ? charges : 0,
            note: pay.note || '',
          },
        }),
      msg
    );
  };

  const saveDetails = (e) => {
    e.preventDefault();
    act(() => api(`/invoices/${id}`, { method: 'PUT', body: { ...edit, amount: Number(edit.amount), creditPeriod: Number(edit.creditPeriod) } }), 'Invoice updated.');
  };
  const removePayment = (pid) => {
    if (confirm('Remove this payment? The invoice will become outstanding again and reminders may resume.'))
      act(() => api(`/invoices/${id}/payments/${pid}`, { method: 'DELETE' }), 'Payment removed.');
  };
  const upload = (file) => {
    if (!file) return;
    const form = new FormData();
    form.append('file', file);
    act(() => api(`/invoices/${id}/file`, { method: 'POST', form }), 'Invoice PDF attached. It will be included in reminder mails.');
  };

  const cur = baseCurrencyCode();
  const charges = round2(Number(pay.otherCharges) || 0);
  const chunkAmt = Number(pay.amount) || 0;
  const maxAfterCharges = inv ? round2(inv.outstanding + charges) : 0;
  const remainingAfter = inv && chunkAmt > 0 ? Math.max(0, round2(maxAfterCharges - chunkAmt)) : null;

  return (
    <Modal title={inv ? `Invoice ${inv.invoiceNo}` : 'Invoice'} onClose={onClose} wide>
      {!inv ? <Msg error={err} /> : (
        <>
          <Msg error={err} ok={ok} />
          <div className="grid4">
            <Info k="Customer" v={`${inv.customerName} (${inv.customerCode})`} />
            <Info k="PO / SO" v={`${inv.poNo || '-'} / ${inv.soNo || '-'}`} />
            <Info k="Document date" v={dmy(inv.documentDate)} />
            <Info k="Due date" v={`${dmy(inv.dueDate)} (${inv.creditPeriod}d credit)`} />
            <Info k="Ageing" v={`${inv.ageing} days`} />
            <Info k="Overdue" v={inv.overdueDays ? `${inv.overdueDays} days` : 'No'} />
            <Info k="Reminders sent" v={`${inv.reminderCount || 0}${inv.lastReminderAt ? ` (last ${dateTime(inv.lastReminderAt)})` : ''}`} />
            <Info k="Status" v={<InvoiceBadge inv={inv} />} />
          </div>
          <div className="grid3 totals">
            <Info k="Invoice amount" v={<Money v={inv.amount} />} />
            <Info k="Paid" v={<Money v={inv.amountPaid} />} />
            <Info k="Outstanding" v={<b><Money v={inv.outstanding} /></b>} />
          </div>
          {inv.remarks && <p className="note">{inv.remarks}</p>}

          <h3>Payments {inv.payments.length > 0 && <span className="muted small">({inv.payments.length} receipt{inv.payments.length === 1 ? '' : 's'})</span>}</h3>
          {inv.payments.length === 0 ? <div className="empty small">No payment received yet.</div> : (
            <div className="table-wrap"><table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th className="r">Amount</th>
                  <th className="r">Other charges</th>
                  <th>Mode</th>
                  <th>Reference</th>
                  <th>Remarks</th>
                  <th>Recorded by</th>
                  {canEdit && <th />}
                </tr>
              </thead>
              <tbody>{inv.payments.map((p) => (
                <tr key={p._id}>
                  <td>{dmy(p.date)}</td>
                  <td className="r"><Money v={p.amount} /></td>
                  <td className="r">{p.otherCharges > 0 ? <Money v={p.otherCharges} /> : <span className="muted">-</span>}</td>
                  <td>{p.mode}</td>
                  <td>{p.reference || '-'}</td>
                  <td>{p.note || <span className="muted">-</span>}</td>
                  <td className="muted small">{p.recordedBy}</td>
                  {canEdit && <td><button className="btn ghost danger" onClick={() => removePayment(p._id)}>Remove</button></td>}
                </tr>))}</tbody>
            </table></div>
          )}

          {canEdit && inv.outstanding > 0 && inv.amount > 0 && (
            <form className="panel" onSubmit={recordPayment}>
              <div className="row between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                <h3 style={{ margin: 0 }}>Record payment received</h3>
                <div className="seg" role="group" aria-label="Payment type">
                  <button type="button" className={payMode === 'full' ? 'on' : ''} aria-pressed={payMode === 'full'} onClick={() => switchPayMode('full')}>
                    Full payment
                  </button>
                  <button type="button" className={payMode === 'partial' ? 'on' : ''} aria-pressed={payMode === 'partial'} onClick={() => switchPayMode('partial')}>
                    Partial / chunk
                  </button>
                </div>
              </div>
              <p className="muted small" style={{ marginTop: 0 }}>
                {payMode === 'full'
                  ? <>Settle the full outstanding of <b><Money v={inv.outstanding} /></b> in one go{charges > 0 ? <> (plus other charges)</> : null}.</>
                  : <>Enter this instalment only. Remaining balance stays open so you can record more chunks later.</>}
              </p>
              <div className="grid4">
                <label>
                  Amount ({cur})
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={maxAfterCharges}
                    required
                    readOnly={payMode === 'full'}
                    value={pay.amount}
                    onChange={(e) => setPayField('amount', e.target.value)}
                  />
                </label>
                <label>Received on<input type="date" required value={pay.date} onChange={(e) => setPayField('date', e.target.value)} /></label>
                <label>Mode<select value={pay.mode} onChange={(e) => setPayField('mode', e.target.value)}><option>Bank transfer</option><option>Cheque</option><option>Card</option><option>Other</option></select></label>
                <label>Reference<input value={pay.reference} onChange={(e) => setPayField('reference', e.target.value)} placeholder="UTR / cheque no." /></label>
              </div>

              <div className="panel" style={{ marginTop: 12, marginBottom: 8, background: 'var(--gray-bg, #f6f7f9)' }}>
                <h3 style={{ marginTop: 0 }}>Other charges <span className="muted small">(optional)</span></h3>
                <p className="muted small" style={{ marginTop: 0 }}>
                  If there are extra charges with this receipt, enter them here. They are added to the invoice total, then your payment is applied.
                </p>
                <div className="grid2" style={{ display: 'grid', gridTemplateColumns: 'minmax(140px, 220px) 1fr', gap: 12 }}>
                  <label>
                    Other charges ({cur})
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={pay.otherCharges}
                      onChange={(e) => setPayField('otherCharges', e.target.value)}
                      placeholder="0.00"
                    />
                  </label>
                  <label>
                    Remarks
                    <input
                      value={pay.note}
                      onChange={(e) => setPayField('note', e.target.value)}
                      placeholder="Optional note for this payment / charges"
                    />
                  </label>
                </div>
              </div>

              {remainingAfter != null && chunkAmt > 0 && chunkAmt <= maxAfterCharges + 0.005 && (
                <div className="muted small" style={{ marginBottom: 8 }}>
                  {charges > 0 && <>Other charges <Money v={charges} /> added · </>}
                  After this payment: paid toward invoice <Money v={inv.amountPaid + chunkAmt} /> · still outstanding <b><Money v={remainingAfter} /></b>
                  {remainingAfter === 0 ? ' (will mark invoice paid)' : ''}
                </div>
              )}
              <div className="row" style={{ gap: 8 }}>
                <button className="btn primary" disabled={busy}>
                  {busy ? 'Saving…' : payMode === 'full' ? 'Save full payment' : 'Save chunk payment'}
                </button>
                {payMode === 'partial' && (
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => setPayField('amount', String(maxAfterCharges))}
                  >
                    Fill outstanding
                  </button>
                )}
              </div>
            </form>
          )}

          {canEdit && (
            <>
              <form className="panel" onSubmit={saveDetails}>
                <h3>Edit invoice</h3>
                <div className="grid4">
                  <label>Invoice amount ({cur})<input type="number" step="0.01" min="0" value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value })} /></label>
                  <label>Credit period (days)<input type="number" min="0" value={edit.creditPeriod} onChange={(e) => setEdit({ ...edit, creditPeriod: e.target.value })} /></label>
                  <label>PO no<input value={edit.poNo} onChange={(e) => setEdit({ ...edit, poNo: e.target.value })} /></label>
                  <label>SO no<input value={edit.soNo} onChange={(e) => setEdit({ ...edit, soNo: e.target.value })} /></label>
                </div>
                <label>Remarks<input value={edit.remarks} onChange={(e) => setEdit({ ...edit, remarks: e.target.value })} /></label>
                <button className="btn" disabled={busy}>Save changes</button>
              </form>
              {getActiveCompany() === 'uk' && (
                <div className="panel">
                  <h3>Invoice PDF (UK)</h3>
                  <p className="muted small" style={{ marginTop: 0 }}>
                    Upload the PDF for invoice <b className="mono">{inv.invoiceNo}</b>. It will be attached automatically when reminder email is sent for this invoice.
                  </p>
                  <div className="row">
                    {inv.hasFile && <button type="button" className="btn" onClick={() => openInvoiceFile(id).catch((e) => setErr(e.message))}>View attached PDF</button>}
                    <input type="file" accept="application/pdf" onChange={(e) => upload(e.target.files[0])} />
                  </div>
                  {inv.hasFile
                    ? <div className="muted small">PDF on file — will be attached to reminder mails.</div>
                    : <div className="muted small">No PDF uploaded yet.</div>}
                </div>
              )}
            </>
          )}
          {!canEdit && inv.hasFile && getActiveCompany() === 'uk' && (
            <button className="btn" onClick={() => openInvoiceFile(id).catch((e) => setErr(e.message))}>View invoice PDF</button>
          )}
        </>
      )}
    </Modal>
  );
}

const Info = ({ k, v }) => (
  <div className="info"><div className="muted small">{k}</div><div>{v}</div></div>
);
