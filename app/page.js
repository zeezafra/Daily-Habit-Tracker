'use client';
import { useEffect, useState } from 'react';

const shift = (day, n) => new Date(Date.parse(day + 'T00:00Z') + n * 864e5).toISOString().slice(0, 10);
const label = (day, opts) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...opts }).format(new Date(day + 'T00:00Z'));

export default function Page() {
  const [data, setData] = useState(null);
  const [day, setDay] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState('');
  const [fresh, setFresh] = useState('');

  async function call(body, code = pass) {
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/habits', {
        method: body ? 'POST' : 'GET',
        headers: { 'x-passcode': encodeURIComponent(code) },
        body: body && JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setData(json); setDay((d) => d || json.today);
      try { localStorage.setItem('pass', code); } catch {}
      return true;
    } catch (e) { setError(e.message); return false; }
    finally { setBusy(false); }
  }

  useEffect(() => {
    let saved = '';
    try { saved = localStorage.getItem('pass') || ''; } catch {}
    if (saved) { setPass(saved); call(null, saved); }
  }, []);

  if (!data) return (
    <main>
      <h1>Daily habits</h1>
      <form onSubmit={(e) => { e.preventDefault(); call(); }}>
        <input type="password" aria-label="Passcode" placeholder="Passcode" value={pass} onChange={(e) => setPass(e.target.value)} />
        <button disabled={busy}>{busy ? 'Opening…' : 'Open'}</button>
      </form>
      <p role="alert">{error}</p>
    </main>
  );

  const done = data.days[day] || [];
  let streak = 0;
  for (let d = data.days[data.today]?.length ? data.today : shift(data.today, -1); data.days[d]?.length; d = shift(d, -1)) streak++;

  return (
    <main>
      <h1>{day === data.today ? 'Today' : label(day, { weekday: 'long' })}</h1>
      <p>{label(day, { month: 'long', day: 'numeric' })}. {done.length} of {data.habits.length} done, {streak}-day streak.</p>

      <nav aria-label="Last 14 days">
        {Array.from({ length: 14 }, (_, i) => shift(data.today, i - 13)).map((d) => (
          <button key={d} aria-pressed={d === day} aria-label={label(d, { month: 'long', day: 'numeric' })} onClick={() => setDay(d)}>
            <i style={{ height: `${((data.days[d]?.length || 0) / (data.habits.length || 1)) * 100}%` }} />
            <span>{+d.slice(8)}</span>
          </button>
        ))}
      </nav>
      <p role="alert">{error}</p>

      <ul>
        {data.habits.map((h) => (
          <li key={h}>
            {!editing ? (
              <label>
                <input type="checkbox" checked={done.includes(h)} disabled={busy}
                  onChange={(e) => call({ action: 'check', habit: h, done: e.target.checked, date: day })} />
                {h}
              </label>
            ) : removing === h ? (
              <div className="row">
                <span>Delete {h} and its history?</span>
                <button disabled={busy} onClick={() => call({ action: 'remove', habit: h })}>Delete</button>
                <button onClick={() => setRemoving('')}>Keep</button>
              </div>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); call({ action: 'rename', habit: h, name: e.target.elements.n.value }); }}>
                <input name="n" defaultValue={h} aria-label={`Name of ${h}`} />
                <button disabled={busy}>Rename</button>
                <button type="button" onClick={() => setRemoving(h)}>Remove</button>
              </form>
            )}
          </li>
        ))}
      </ul>

      {editing && (
        <form onSubmit={async (e) => { e.preventDefault(); if (await call({ action: 'add', name: fresh })) setFresh(''); }}>
          <input value={fresh} onChange={(e) => setFresh(e.target.value)} placeholder="New habit" aria-label="New habit" />
          <button disabled={busy}>Add habit</button>
        </form>
      )}
      <button onClick={() => { setEditing(!editing); setRemoving(''); }}>{editing ? 'Finish editing' : 'Edit habits'}</button>
    </main>
  );
}
