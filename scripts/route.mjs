// Santa's run: one night over every dwelling in Australia, worked out with Plotlay's own engine (core/particlerun.js:
// nearestOrder, metresBetween, runStats; core/sun.js for sunrise). Reads tables/mesh_blocks.csv (py/mesh_blocks.py).
//   node route.mjs <plotlay repo> <build dir>
// The night: Christmas Eve 2026 into Christmas Day. Each mesh block may be visited only between its own midnight and
// its own sunrise. The route goes state by state in an order that follows midnight west (the eastern states on summer
// time first), nearest mesh block next within each, from Sydney's CBD for NSW. Santa keeps one steady pace in homes a
// second, the lowest that meets every sunrise, and waits only where a place's midnight has not come yet.
// Writes work/route.json (the order and times), tables/run_stops.csv (the stops for the app, neighbouring mesh blocks
// grouped outside the close-up boxes), tables/states.csv, numbers.json.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [PL, B] = process.argv.slice(2);
const R = await import(pathToFileURL(path.join(PL, 'src/core/particlerun.js')).href);
const SUN = await import(pathToFileURL(path.join(PL, 'src/core/sun.js')).href);
const T0 = Date.parse('2026-12-24T12:00:00Z');          // midnight on Norfolk Island (UTC+12 in summer): the first in Australia
const log = (...a) => console.log(...a);

// ── the mesh blocks ──
const lines = fs.readFileSync(path.join(B, 'tables/mesh_blocks.csv'), 'utf8').trim().split('\n');
const head = lines[0].split(','), col = Object.fromEntries(head.map((h, i) => [h, i]));
const parse = (l) => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
// (the area each block's homes are taken to spread over: its own, but no thinner than one home a square kilometre, since
// a remote community sits in one corner of a vast pastoral block rather than across it; blank areas, shipping, as 0)
const SPREAD_KM2 = +process.env.SPREAD_KM2 || 1, DAWN = process.env.DAWN != null ? +process.env.DAWN : -0.27;
const MB = lines.slice(1).map(parse).map((r) => ({ mb: r[col.mb], state: +r[col.state], area: Math.min(+r[col.area_km2] || 0, SPREAD_KM2 * +r[col.dwellings]), area0: +r[col.area_km2] || 0, n: +r[col.dwellings], persons: +r[col.persons], lat: +r[col.lat], lng: +r[col.lng], sa2: r[col.sa2], gcc: r[col.gcc] }));
log('mesh blocks with dwellings:', MB.length, 'dwellings:', MB.reduce((a, m) => a + m.n, 0));

// ── groups: the clocks of the night (summer time where it is kept) ──
const G = {
    NF: { name: 'Norfolk Island', utc: 720 }, LH: { name: 'Lord Howe Island', utc: 660 }, NSW: { name: 'New South Wales', utc: 660 }, ACT: { name: 'Australian Capital Territory', utc: 660 },
    JBT: { name: 'Jervis Bay Territory', utc: 660 }, VIC: { name: 'Victoria', utc: 660 }, TAS: { name: 'Tasmania', utc: 660 }, QLD: { name: 'Queensland', utc: 600 }, SA: { name: 'South Australia', utc: 630 },
    BH: { name: 'Broken Hill (NSW, on Adelaide time)', utc: 630 }, NT: { name: 'Northern Territory', utc: 570 }, WA: { name: 'Western Australia', utc: 480 }, CX: { name: 'Christmas Island', utc: 420 }, CC: { name: 'Cocos (Keeling) Islands', utc: 390 },
};
const groupOf = (m) => {
    if (m.state === 9) return m.lng > 160 ? 'NF' : m.lng < 100 ? 'CC' : m.lng < 110 ? 'CX' : 'JBT';
    if (m.state === 1) return m.lng > 158 ? 'LH' : /Broken Hill/i.test(m.sa2) ? 'BH' : 'NSW';
    return { 2: 'VIC', 3: 'QLD', 4: 'SA', 5: 'WA', 6: 'TAS', 7: 'NT', 8: 'ACT' }[m.state];
};
for (const m of MB) m.g = groupOf(m);
const byG = {}; for (const m of MB) (byG[m.g] ||= { n: 0, mbs: 0 }), byG[m.g].n += m.n, byG[m.g].mbs++;
log('groups:', JSON.stringify(byG));

// ── midnight and sunrise of each mesh block, seconds after T0 ──
const midnightOf = (utc) => (12 * 60 - utc) * 60;
function sunrise(lat, lng, utc) {
    // the first moment after local midnight that the sun's top edge clears the horizon (apparent altitude -0.27 deg)
    let a = midnightOf(utc), b = a + 12 * 3600;
    const alt = (s) => SUN.sunPosition(lat, lng, new Date(T0 + s * 1000)).altitude;
    for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (alt(m) > DAWN) b = m; else a = m; }
    return b;
}
const cache = new Map();
for (const m of MB) {
    const u = G[m.g].utc; m.mid = midnightOf(u);
    const k = `${(m.lat * 20).toFixed(0)},${(m.lng * 20).toFixed(0)},${u}`;   // (a 0.05 degree cell: sunrise moves under 15 s across one)
    if (!cache.has(k)) cache.set(k, sunrise(m.lat, m.lng, u));
    m.dawn = cache.get(k);
}

// ── the order: segments that follow midnight, nearest next within each ──
const SEGMENTS = (process.env.ORDER || 'NF|LH|NSW,ACT,JBT|QLD|TAS|VIC|SA,BH|WA|NT|CX|CC').split('|').map((s) => s.split(','));
const SYD = [-33.8688, 151.2093];
const nearestTo = (list, at) => { let best = 0, bd = Infinity; list.forEach((m, i) => { const d = R.metresBetween(at[0], at[1], m.lat, m.lng); if (d < bd) { bd = d; best = i; } }); return best; };
const route = [], segInfo = [];
let last = null;
for (const seg of SEGMENTS) {
    const list = MB.filter((m) => seg.includes(m.g));
    const start = seg[0] === 'NSW' ? nearestTo(list, SYD) : last ? nearestTo(list, last) : list.reduce((bi, m, i, a) => (m.lng > a[bi].lng ? i : bi), 0);
    const t = Date.now();
    const o = R.nearestOrder(list.map((m) => m.lat), list.map((m) => m.lng), { start });
    for (const i of o.order) route.push(list[i]);
    const end = list[o.order[o.order.length - 1]];
    segInfo.push({ seg: seg.join('+'), mbs: list.length, homes: list.reduce((a, m) => a + m.n, 0), km_within_seg: Math.round(o.metres / 1000), first: { lat: list[o.order[0]].lat, lng: list[o.order[0]].lng, sa2: list[o.order[0]].sa2 }, last: { lat: end.lat, lng: end.lng, sa2: end.sa2 } });
    last = [end.lat, end.lng];
    log(`segment ${seg.join('+')}: ${list.length} mesh blocks, ${Math.round(o.metres / 1000)} km, ${Date.now() - t} ms`);
}

// ── the pace: the lowest steady rate (homes a second) that meets every sunrise, waiting for midnights ──
function schedule(rate, write = false) {
    let t = 0, worst = Infinity, at = -1, waited = 0;
    for (let i = 0; i < route.length; i++) {
        const m = route[i];
        // (a mesh block's homes take n / rate seconds; he may not start before its midnight)
        const s = Math.max(t, m.mid); if (s > t) waited += s - t;
        const done = s + m.n / rate;
        if (write) { m.t0 = s; m.t = done; }
        const slack = m.dawn - done; if (slack < worst) { worst = slack; at = i; }
        t = done;
    }
    return { end: t, worst, at, waited };
}
let lo = 50, hi = 5000;
for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (schedule(m).worst >= 0) hi = m; else lo = m; }
const RATE_MIN = hi, RATE = Math.ceil(RATE_MIN);
const S = schedule(RATE, true), bind = route[S.at];
log(`pace: at least ${RATE_MIN.toFixed(1)} homes a second; using ${RATE}. Ends ${new Date(T0 + S.end * 1000).toISOString()}, tightest sunrise ${Math.round(S.worst)} s spare at ${bind.sa2} (${bind.g}), waited ${Math.round(S.waited)} s`);

// ── distance: legs between mesh blocks (great circle) and the homes within each (BHH over its area) ──
let legs = 0, within = 0, longest = { m: 0 }, segLegs = {};
for (let i = 0; i < route.length; i++) {
    const m = route[i];
    m.w = m.n > 1 ? R.BHH * Math.sqrt(m.n * m.area * 1e6) : 0;
    within += m.w;
    if (i) { const p = route[i - 1], d = R.metresBetween(p.lat, p.lng, m.lat, m.lng); m.leg = d; legs += d; if (d > longest.m) longest = { m: d, from: `${p.sa2} (${p.g})`, to: `${m.sa2} (${m.g})` }; segLegs[m.g] = (segLegs[m.g] || 0) + d + m.w; } else m.leg = 0;
}
const metres = legs + within, homes = route.reduce((a, m) => a + m.n, 0);
// the share of the distance that is the long hops (over 50 km)
let hops = 0, hopsN = 0; for (const m of route) if (m.leg > 50e3) { hops += m.leg; hopsN++; }
log(`distance: ${(metres / 1000).toFixed(0)} km (${(legs / 1000).toFixed(0)} between mesh blocks, ${(within / 1000).toFixed(0)} within); ${(metres / homes).toFixed(1)} m a home; longest leg ${(longest.m / 1000).toFixed(0)} km ${longest.from} to ${longest.to}`);

// ── the moments: each group's first and last home, homes per minute over the night ──
const first = {}, lastAt = {};
for (const m of route) { if (!(m.g in first)) first[m.g] = m.t0; lastAt[m.g] = m.t; }
const iso = (s) => new Date(T0 + s * 1000).toISOString().replace('.000', '');
const local = (s, u) => { const d = new Date(T0 + s * 1000 + u * 60000); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };
const groups = Object.entries(G).filter(([k]) => byG[k]).map(([k, g]) => ({ key: k, ...g, homes: byG[k].n, mesh_blocks: byG[k].mbs, midnight_utc: iso(midnightOf(g.utc)), first_utc: iso(first[k]), last_utc: iso(lastAt[k]), first_local: local(first[k], g.utc), last_local: local(lastAt[k], g.utc) }));
// capitals: sunrise and the hours from midnight to sunrise
const CAPS = { Sydney: [-33.8688, 151.2093, 660], Melbourne: [-37.8136, 144.9631, 660], Brisbane: [-27.4698, 153.0251, 600], Perth: [-31.9523, 115.8613, 480], Adelaide: [-34.9285, 138.6007, 630], Hobart: [-42.8821, 147.3272, 660], Darwin: [-12.4634, 130.8456, 570], Canberra: [-35.2809, 149.13, 660] };
const caps = Object.entries(CAPS).map(([name, [la, ln, u]]) => { const d = sunrise(la, ln, u); return { name, sunrise_local: local(d, u), dark_hours: +((d - midnightOf(u)) / 3600).toFixed(2), sunrise_utc: iso(d) }; });
// speed over the moving time (not the waits)
const moving = S.end - S.waited;
const numbers = {
    night: { start_utc: iso(0), end_utc: iso(S.end), hours: +(S.end / 3600).toFixed(2), moving_hours: +(moving / 3600).toFixed(2), waited_s: Math.round(S.waited) },
    homes, persons: route.reduce((a, m) => a + m.persons, 0), mesh_blocks: route.length,
    rate: { homes_per_second: RATE, minimum: +RATE_MIN.toFixed(1), homes_per_minute: RATE * 60, ms_per_home: +(1000 / RATE).toFixed(2), tightest: { sa2: bind.sa2, group: G[bind.g].name, spare_s: Math.round(S.worst), sunrise_local: local(bind.dawn, G[bind.g].utc) } },
    distance: { km: Math.round(metres / 1000), between_km: Math.round(legs / 1000), within_km: Math.round(within / 1000), m_per_home: +(metres / homes).toFixed(1), longest_leg: { km: Math.round(longest.m / 1000), from: longest.from, to: longest.to }, hops_over_50km: { n: hopsN, km: Math.round(hops / 1000) } },
    speed: { km_s: +(metres / moving / 1000).toFixed(2), km_h: Math.round(metres / moving * 3.6) },
    segments: segInfo, groups, capitals: caps, order: SEGMENTS.map((s) => s.join('+')),
};
fs.mkdirSync(path.join(B, 'work'), { recursive: true });
// every mesh block in the route's order: when the sleigh starts and finishes it, its midnight and sunrise (seconds after
// 12:00 UTC on 24 December), the leg flown to it and the estimate inside it (the repo's notebook checks the night from it)
fs.writeFileSync(path.join(B, 'tables/route_mesh_blocks.csv'), ['order,mb,group,homes,lat,lng,start_s,done_s,midnight_s,sunrise_s,leg_m,within_m', ...route.map((m, i) => `${i + 1},${m.mb},${m.g},${m.n},${m.lat},${m.lng},${m.t0.toFixed(2)},${m.t.toFixed(2)},${m.mid},${m.dawn.toFixed(1)},${Math.round(m.leg)},${Math.round(m.w)}`)].join('\n') + '\n');
fs.writeFileSync(path.join(B, 'numbers.json'), JSON.stringify(numbers, null, 1));
log(JSON.stringify({ night: numbers.night, rate: numbers.rate, distance: numbers.distance, speed: numbers.speed }, null, 1));

// ── the stops for the app: mesh blocks as they are inside the close-up boxes, else neighbours in the route grouped (up
// to GROUP homes, within SPAN metres of the group's first), placed at their homes' middle, with their radius, time and
// the metres travelled inside the group ──
const BOXES = JSON.parse(process.env.BOXES || '[[[-33.98,150.95],[-33.70,151.30]]]');
const GROUP = +process.env.GROUP || 600, SPAN = +process.env.SPAN || 2500;
const inBox = (m) => BOXES.some((b) => m.lat >= b[0][0] && m.lat <= b[1][0] && m.lng >= b[0][1] && m.lng <= b[1][1]);
const out = ['lat,lng,homes,seconds,radius_m,metres,group,utc'];
let cur = null, stops = 0, prevC = null, owed = 0;
// (metres: what is travelled to and through the group, less the straight leg the app draws between group middles, so
// the app's total (legs between stops plus each stop's metres) is the route's own; a shortfall is carried to the next)
const flush = () => {
    if (!cur) return;
    const la = cur.sla / cur.n, ln = cur.sln / cur.n;
    const cleg = prevC ? R.metresBetween(prevC[0], prevC[1], la, ln) : 0;
    let met = cur.lin + cur.d - cleg - owed; owed = 0; if (met < 0) { owed = -met; met = 0; }
    prevC = [la, ln];
    // (the radius: a circle of the group's area, at least as wide as its members' spread)
    let spread = 0; for (const m of cur.ms) spread = Math.max(spread, R.metresBetween(la, ln, m.lat, m.lng));
    const rad = Math.max(Math.sqrt(cur.area * 1e6 / Math.PI), spread * 0.8);
    out.push(`${la.toFixed(6)},${ln.toFixed(6)},${cur.n},${cur.t.toFixed(1)},${Math.round(rad)},${Math.round(met)},"${G[cur.g].name}",${G[cur.g].utc}`);
    stops++; cur = null;
};
for (const m of route) {
    const box = inBox(m);
    if (cur && (box || cur.box || cur.g !== m.g || cur.n + m.n > GROUP || R.metresBetween(cur.ms[0].lat, cur.ms[0].lng, m.lat, m.lng) > SPAN)) flush();
    if (!cur) cur = { n: 0, sla: 0, sln: 0, area: 0, d: 0, lin: m.leg || 0, ms: [], g: m.g, box };
    else cur.d += m.leg;   // (a leg inside the group is travelled inside it)
    cur.n += m.n; cur.sla += m.lat * m.n; cur.sln += m.lng * m.n; cur.area += m.area; cur.d += m.w; cur.ms.push(m); cur.t = m.t;
}
flush();
fs.writeFileSync(path.join(B, 'tables/run_stops.csv'), out.join('\n') + '\n');
log(`stops for the app: ${stops} (close-up boxes ${JSON.stringify(BOXES)}, groups up to ${GROUP} homes within ${SPAN} m)`);
// the order, for the checks and the video's counters: per minute of the night, homes so far and where the head is
const perMin = [];
{ let j = 0, sum = 0; for (let s = 0; s <= S.end + 60; s += 60) { while (j < route.length && route[j].t <= s) { sum += route[j].n; j++; } const m = route[Math.min(j, route.length - 1)]; perMin.push([s, sum, m.g, +m.lat.toFixed(3), +m.lng.toFixed(3)]); } }
fs.writeFileSync(path.join(B, 'work/per_minute.json'), JSON.stringify(perMin));
fs.writeFileSync(path.join(B, 'tables/states.csv'), ['group,utc_minutes,homes,mesh_blocks,midnight_utc,first_home_local,last_home_local', ...groups.map((g) => `"${g.name}",${g.utc},${g.homes},${g.mesh_blocks},${g.midnight_utc},${g.first_local},${g.last_local}`)].join('\n') + '\n');
