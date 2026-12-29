export const dynamic = 'force-dynamic';
const DS = process.env.NOTION_DATA_SOURCE_ID || 'dfb70dfa-56c4-830f-8d30-87b03deaa6b9';

async function notion(path, method = 'GET', body) {
  const res = await fetch('https://api.notion.com/v1/' + path, {
    method, cache: 'no-store',
    headers: { Authorization: `Bearer ${process.env.NOTION_TOKEN}`, 'Notion-Version': '2025-09-03', 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message);
  return data;
}

const manila = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(d);
const dayOf = (page) => {
  const title = page.properties.Date.title.map((t) => t.plain_text).join('').trim();
  const parsed = /^[A-Za-z]+ \d{1,2}, \d{4}$/.test(title) ? new Date(title + ' 12:00 GMT+0800') : null;
  return manila(parsed && !isNaN(parsed) ? parsed : new Date(page.created_time));
};
const rows = async () => (await notion(`data_sources/${DS}/query`, 'POST', {
  page_size: 100, sorts: [{ timestamp: 'created_time', direction: 'descending' }],
})).results;
const habitNames = (db) => Object.entries(db.properties).filter(([, p]) => p.type === 'checkbox').map(([n]) => n).sort();

function guard(req) {
  const pass = process.env.APP_PASSCODE;
  if (!pass || req.headers.get('x-passcode') !== encodeURIComponent(pass))
    return Response.json({ error: 'Wrong passcode' }, { status: 401 });
}

async function snapshot() {
  const [db, pages] = await Promise.all([notion(`data_sources/${DS}`), rows()]);
  const habits = habitNames(db);
  const days = {};
  for (const p of pages) {
    const d = dayOf(p);
    days[d] ??= [];
    for (const h of habits) if (p.properties[h]?.checkbox && !days[d].includes(h)) days[d].push(h);
  }
  return Response.json({ habits, days, today: manila(new Date()) });
}

export async function GET(req) {
  try { return guard(req) || (await snapshot()); }
  catch (e) { return Response.json({ error: e.message }, { status: 500 }); }
}

export async function POST(req) {
  const denied = guard(req);
  if (denied) return denied;
  try {
    const { action, habit, name, done, date } = await req.json();
    const db = await notion(`data_sources/${DS}`);
    const habits = habitNames(db);
    const clean = name?.trim();
    if (action !== 'add' && !habits.includes(habit)) throw new Error('Habit not found. Refresh the page.');
    if ((action === 'add' || action === 'rename') && (!clean || db.properties[clean]))
      throw new Error('Enter a name that is not already used.');

    if (action === 'check') {
      const properties = { [habit]: { checkbox: !!done } };
      const matches = (await rows()).filter((p) => dayOf(p) === date);
      if (matches.length) {
        for (const p of matches) await notion(`pages/${p.id}`, 'PATCH', { properties });
      } else {
        const title = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Manila', dateStyle: 'long' }).format(new Date(date + 'T12:00+08:00'));
        properties.Date = { title: [{ text: { content: title } }] };
        await notion('pages', 'POST', { parent: { type: 'data_source_id', data_source_id: DS }, properties });
      }
    } else {
      const change = action === 'add' ? { [clean]: { checkbox: {} } }
        : action === 'rename' ? { [habit]: { name: clean } }
        : action === 'remove' ? { [habit]: null } : null;
      if (!change) throw new Error('Unknown action');
      await notion(`data_sources/${DS}`, 'PATCH', { properties: change });
    }
    return await snapshot();
  } catch (e) {
    return Response.json({ error: e.message }, { status: 500 });
  }
}