'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

// Global CC list for every reminder mail (one list, applies to all customers)
export default function GlobalCc({ onMsg }) {
  const [saved, setSaved] = useState('');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api('/dashboard/mail-cc').then((r) => { const v = (r.cc || []).join(', '); setSaved(v); setDraft(v); }).catch((e) => onMsg(e.message, ''));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = draft.trim() !== saved;
  async function save() {
    setBusy(true); onMsg('', '');
    try {
      const r = await api('/dashboard/mail-cc', { method: 'PUT', body: { cc: draft } });
      const v = (r.cc || []).join(', ');
      setSaved(v); setDraft(v);
      onMsg('', v ? 'CC list updated' : 'CC list cleared');
    } catch (e) { onMsg(e.message, ''); }
    setBusy(false);
  }
  return (
    <div style={{ marginBottom: 16 }}>
      <label className="muted" htmlFor="global-cc">CC on all reminder mails (applies to every customer, comma separated)</label>
      <div className="row" style={{ flexWrap: 'nowrap', gap: 6, marginTop: 4 }}>
        <input
          id="global-cc"
          className="grow"
          type="text"
          placeholder="accounts@rashmigroup.com, manager@rashmigroup.com"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && changed && !busy) save(); }}
        />
        <button className="btn primary" disabled={!changed || busy} onClick={save}>Save</button>
      </div>
    </div>
  );
}
