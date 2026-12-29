/* Draws: points tracker, deadlines (sorted, reminders), state guides with fees.
   All state facts live in state_data.json so they can be refreshed without code changes. */
const Draws = (() => {
  let data = null;
  const LOSS_YEARS = { WY: 2, NV: 2, ME: 2, ND: 2, NH: 1, VT: 1, KS: 5, MI: 5 };
  const NAMES = { AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming' };
  const CODE = Object.fromEntries(Object.entries(NAMES).map(([c, n]) => [n.toLowerCase(), c]));
  const pick = (o, ...k) => { for (const x of k) if (o && o[x] != null && o[x] !== '') return o[x]; return null; };
  const isoDate = v => { if (!v) return null; const m = String(v).match(/\d{4}-\d{2}-\d{2}/); return m ? m[0] : null; };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* parse "2027-06-01 (check agency site)", "2027-06 (late June…)", "n/a (no elk season)", "check agency site" */
  function parseDate(v) {
    const t = String(v ?? '').trim(), extra = (t.match(/\((.*)\)/) || [])[1] || (/^\d{4}-\d{2}(-\d{2})?\s+/.test(t) ? '' : '');
    const check = /check agency/i.test(t);
    let m = t.match(/^(\d{4}-\d{2}-\d{2})/); if (m) return { date: m[1], extra, check };
    m = t.match(/^(\d{4})-(\d{2})(?!-)/); if (m) return { date: null, month: `${m[1]}-${m[2]}`, sortKey: `${m[1]}-${m[2]}-28`, extra, check };
    if (/^n\/?a\b/i.test(t)) return { na: true, extra: extra || '', check };
    return { date: null, extra: t && !check ? t : extra, check };
  }
  const STATUS = v => { const t = String(v ?? '').toLowerCase().replace(/_/g, '-'); if (v === true || /confirm/.test(t)) return 'confirmed-2027'; if (/rule/.test(t)) return 'estimated-rule-based'; if (/current|open/.test(t)) return 'current-window'; if (/missing|unknown|not found/.test(t)) return 'missing'; if (/n\/a/.test(t)) return 'n/a'; return t ? 'estimated-from-2026' : 'missing'; };
  const KNOWN = ['confirmed-2027', 'estimated-from-2026', 'estimated-rule-based', 'current-window', 'missing'];
  const TYPE_LABEL = { application: 'Application', point_only: 'Point-only purchase', purchase_deadline_if_drawn: 'Buy license if drawn', results: 'Draw results' };
  const CONFLICT_RE = /(said|says|lists?|listed) \$\d|still lists older|but the [^.]*say|conflict|discrepan|verify with/i;
  const human = k => { const t = String(k).replace(/_/g, ' ').replace(/\s+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
  const money = v => v == null ? null : typeof v === 'number' ? '$' + (Number.isInteger(v) ? v.toLocaleString() : v.toFixed(2)) : String(v);
  function feeRows(fees) { // {fee_year, resident:{item:val}, nonresident:{item:val}}  or legacy array
    if (Array.isArray(fees)) return fees;
    const rows = {}; const val = v => (v && typeof v === 'object') ? v : { amount: v };
    for (const side of ['resident', 'nonresident']) for (const [item, v0] of Object.entries((fees || {})[side] || {})) {
      const v = val(v0), r = rows[item] || (rows[item] = { item: /[a-z]_[a-z]/i.test(item) ? human(item) : item, resident: null, nonresident: null, sourceUrl: null, lastVerified: null, notes: [], conflict: false });
      const amt = pick(v, 'amount', 'price', 'value'), note = pick(v, 'notes', 'note');
      r[side] = amt == null ? (note && /not eligible|resident-only|no season/i.test(note) ? 'not eligible' : (v0 && typeof v0 === 'object' && 'amount' in v0 ? '—' : 'check agency site')) : money(amt);
      if (note) { r.notes.push((side === 'resident' ? 'R: ' : 'NR: ') + note); if (CONFLICT_RE.test(note)) r.conflict = true; }
      r.sourceUrl = r.sourceUrl || pick(v, 'source_url', 'sourceUrl', 'source', 'url'); r.lastVerified = r.lastVerified || pick(v, 'last_verified', 'lastVerified', 'verified');
    }
    return Object.values(rows);
  }
  /* Key-rule flags, derived from the record's own text so they refresh with the data. */
  const FLAG_RULES = [
    ['residents', 'Residents only', /(?<!non)residents?[- ]only|only (arkansas |missouri |minnesota |michigan |wisconsin |south dakota |north dakota |nebraska |kansas )?residents|open only to residents/i],
    ['noseason', 'No season', /no (state )?(\w+ )?(open )?season|no open season|doesn.t currently allow/i],
    ['license', 'License required before applying', /licen[cs]e[^.]{0,40}required[^.]{0,20}before|before applying|must (hold|buy|purchase|have) [^.]{0,60}licen[cs]e|licen[cs]e first|required to apply/i],
    ['points', 'Unusual point rule', /cubed|squared|doubled|automatically (get|gain)[^.]{0,40}charged|charged (a )?mandatory|mandatory, nonrefundable|no point[- ]only|points? (are |is )?lost|lose (all |your )?points|miss a year|skip/i],
    ['lifetime', 'Once in a lifetime', /once[- ]in[- ]a[- ]lifetime|once per lifetime|one bull per lifetime|per lifetime/i],
    ['waiting', 'Waiting period', /\d+[- ]year (waiting|wait|ineligib)|waiting period|wait(ing)? \d+ years|ineligible for \d+|can.t (re-?)?apply for \d+ years/i],
    ['nrcap', 'Nonresident cap', /nonresidents?[^.]{0,50}(capped|cap|max|no more than|up to|≤|limited to)[^.]{0,20}\d+ ?%|\d+ ?% [^.]{0,40}nonresident|nonresident cap/i]
  ];
  const AFTER_DRAW = /winners?|if (you're |you are )?drawn|drawn hunters|after drawing|successful applicants/i;
  const SPW = ['elk', 'bear', 'deer', 'moose', 'pronghorn', 'antelope', 'sheep', 'bighorn', 'goat', 'bison', 'turkey', 'exotic', 'javelina', 'oryx', 'ibex', 'caribou', 'muskox'];
  const spIn = t => SPW.filter(w => new RegExp(w, 'i').test(t));
  function sentences(t, re, kind) { // returns [{s, sp}] – sp = species the sentence is about (inherits from the previous sentence in the same paragraph)
    const out = [], seen = new Set();
    for (const para of String(t).split('\n')) { let last = [];
      for (const x0 of para.split(/(?<=[.!?])\s+/)) { const x = x0.trim(), own = spIn(x), sp = own.length ? own : last; if (own.length) last = own;
        if (re.test(x) && !(kind === 'license' && AFTER_DRAW.test(x)) && !seen.has(x)) { seen.add(x); out.push({ s: x, sp }); } } }
    return out.slice(0, 6); }
  function flagsFor(n, raw) {
    const parts = [n.points?.summary, n.residentOnlyNote, n.notes, ...n.guideSteps, ...n.deadlines.map(d => d.notes), ...n.fees.flatMap(f => (f.notes || []).map(x => `${f.item}: ${x}`))].filter(Boolean).join('\n');
    const out = [];
    if (raw?.point_system?.residents_only === true && !FLAG_RULES[0][2].test(parts)) out.push({ kind: 'residents', label: 'Residents only', text: [] });
    for (const [kind, label, re] of FLAG_RULES) { const t = sentences(parts, re, kind); if (t.length) out.push({ kind, label, text: t.map(x => x.s), sp: t.map(x => x.sp) }); }
    const conflicts = [...n.fees.filter(f => f.conflict).map(f => `${f.item}: ${f.notes.join(' ')}`), ...n.deadlines.filter(d => d.conflict).map(d => `${d.title}: ${d.notes}`)];
    if (conflicts.length) out.push({ kind: 'conflict', label: 'Conflicting values', text: conflicts });
    const checks = n.fees.filter(f => [f.resident, f.nonresident].includes('check agency site')).length + n.deadlines.filter(d => d.check || d.status === 'missing').length;
    if (checks) out.push({ kind: 'check', label: `${checks} × check agency site`, text: [] });
    return out;
  }
  /* East record has only a month / no date but the fallback has an exact day for the same state+species+kind: keep the exact day. */
  const spSet = t => new Set(spIn(t).map(w => w === 'antelope' ? 'pronghorn' : w === 'bighorn' ? 'sheep' : w));
  const kindOf = d => /\+ ?(preference|bonus)? ?points?|or (bonus|preference) point|incl\.? (bonus|preference)|& points/i.test(d.title) ? 'both' : /point[- ]only|point purchase|point saver|preference point|bonus point only|point only/i.test(d.title) && !/drawing|draw\b|application|lottery/i.test(d.title.replace(/–.*$/, '')) ? 'point' : 'app';
  const coversPoint = d => /point/i.test(d.title);
  function mergeFallbackDates(n, o) {
    const changed = [];
    for (const d of n.deadlines) {
      if (d.date) continue;
      const ds = spSet(d.species + ' ' + d.title), dk = /point-only/i.test(d.title) ? 'point' : 'app';
      const cand = o.deadlines.filter(f => f.date && f.status !== 'current-window' && [...spSet(f.species + ' ' + f.title)].some(w => ds.has(w)) && (kindOf(f) === dk || kindOf(f) === 'both' || (dk === 'point' && coversPoint(f))) && (!d.month || (f.date2026 || f.date).slice(5, 7) === d.month.slice(5, 7)));
      if (!cand.length) continue;
      const f = cand[0];
      changed.push({ title: d.title, from: d.month || 'no date', to: f.date });
      Object.assign(d, { date: f.date, month: null, sortKey: null, status: 'estimated-from-2026', date2026: f.date2026 || d.date2026, filledFrom: 'fallback',
        notes: [d.notes, `Exact day kept from the built-in list (${f.date2026 ? '2026 deadline ' + f.date2026 : f.status === 'estimated-rule-based' ? 'annual rule' : f.date}); eastern file gives ${d.month ? d.month + ' only' : 'no date'}.`, f.notes ? 'Built-in note: ' + f.notes : ''].filter(Boolean).join(' · ') });
    }
    for (const f of o.deadlines.filter(f => f.status === 'current-window' && f.date && f.date >= today())) { // restore open-now windows the eastern file doesn't carry
      const fs = spSet(f.species + ' ' + f.title);
      const same = n.deadlines.find(d => d.date === f.date && [...spSet(d.species + ' ' + d.title)].some(w => fs.has(w) || !fs.size));
      if (same) { if (same.status !== 'current-window') { changed.push({ title: same.title, from: same.status, to: 'open now (' + f.opens + ' – ' + f.date + ')' }); Object.assign(same, { status: 'current-window', opens: same.opens || f.opens, filledFrom: 'fallback', notes: [same.notes, `Window ${f.opens} – ${f.date} from the built-in list.`].filter(Boolean).join(' · ') }); } continue; }
      n.deadlines.push({ ...f, filledFrom: 'fallback', notes: [f.notes, 'Restored from the built-in list (not in the eastern file).'].filter(Boolean).join(' · ') }); changed.push({ title: f.title, from: 'missing', to: f.date + ' (open now)' });
    }
    n.mergeChanges = changed;
  }
  function norm(s, region) {
    let code = String(pick(s, 'state', 'code') || '').trim(); if (code.length !== 2) code = CODE[code.toLowerCase()] || code; code = code.toUpperCase();
    const ps = pick(s, 'point_system', 'points'), species = pick(s, 'species') || [];
    let points = null;
    if (ps && typeof ps === 'object') {
      const typ = String(pick(ps, 'type') || 'points'), summary = pick(ps, 'summary', 'description', 'notes') || '', tl = (typ + ' ' + summary).toLowerCase();
      points = { type: /^none\b/i.test(typ) && !/;/.test(typ) ? 'none' : typ, summary, calc: pick(ps, 'calc'), lossRule: pick(ps, 'loss_rule', 'lossRule'), sourceUrl: pick(ps, 'source_url', 'sourceUrl') || (s.sources || [])[0] || s.agency_url, species: pick(ps, 'species') || species, lastVerified: pick(ps, 'last_verified', 'lastVerified') || s.last_verified, residentsOnly: ps.residents_only === true,
        calcGuess: /cubed/.test(tl) && !/doubled/.test(tl) ? 'cubed' : /squared/.test(tl) && !/;/.test(typ) ? 'squared' : /^preference$/i.test(typ) ? 'rank' : /^bonus$/i.test(typ) ? 'plus1' : null };
    }
    else if (ps) { const t = String(ps).toLowerCase(); const type = /no (point|pref|bonus)|random|none/.test(t) && !/bonus point|preference point/.test(t.replace(/no (preference|bonus) points?/g, '')) ? 'none' : /squared|bonus/.test(t) ? 'bonus' : /prefer/.test(t) ? 'preference' : /weight|chance/.test(t) ? 'weighted' : 'points';
      points = { type, summary: String(ps), calc: /squared/.test(t) ? 'squared' : /cube/.test(t) ? 'cubed' : type === 'preference' ? 'rank' : type === 'bonus' ? 'plus1' : null, lossRule: null, sourceUrl: (s.sources || [])[0]?.url || (s.sources || [])[0] || s.agency_url, species, lastVerified: s.last_verified }; }
    if (points && !points.species?.length) points.species = species.length ? species : ['All draw species'];
    const all = (s.deadlines || []).map(d => { const st = pick(d, 'status'), pd = parseDate(pick(d, 'date', 'deadline', 'close', 'end', 'closes')), typ = pick(d, 'type'), sp0 = [].concat(pick(d, 'species') || []).join(', ');
      const notes = [pick(d, 'notes', 'note'), pd.extra && !/^check agency site$/i.test(pd.extra) ? pd.extra : ''].filter(Boolean).join(' · ');
      return { title: pick(d, 'title', 'name', 'label', 'hunt') || (typ ? `${sp0} – ${TYPE_LABEL[typ] || human(typ)}` : 'Application deadline'), species: sp0, date: pd.date, month: pd.month || null, sortKey: pd.sortKey || null, na: !!pd.na, check: pd.check, opens: isoDate(pick(d, 'opens', 'open', 'start', 'opens_date')),
        status: pd.na ? 'n/a' : KNOWN.includes(st) ? st : (d.confirmed === true || d.confirmed_2027 === true) ? 'confirmed-2027' : STATUS(st ?? (d.estimated ? 'estimated' : (d.confirmed === false ? 'estimated' : null))),
        date2026: isoDate(pick(d, 'date_2026', 'date2026')), sourceUrl: pick(d, 'source_url', 'sourceUrl', 'source', 'url'), notes, conflict: CONFLICT_RE.test(notes || '') }; });
    all.forEach(d => { if (d.status === 'confirmed-2027' && !d.date && !d.na) d.status = d.month ? 'estimated-from-2026' : 'missing'; });
    const deadlines = all.filter(d => !d.na), notApplicable = all.filter(d => d.na);
    const src = (s.sources || []).map(x => typeof x === 'string' ? { url: x } : { url: pick(x, 'url', 'source_url'), title: pick(x, 'title', 'name') });
    const results = [].concat(s.results_dates || []).map(r => typeof r === 'string' ? r : [pick(r, 'title', 'species', 'label'), pick(r, 'date', 'dates', 'window'), pick(r, 'notes')].filter(Boolean).join(': '));
    const resultSrc = [].concat(s.results_dates || []).map(r => typeof r === 'string' ? null : pick(r, 'source_url', 'sourceUrl'));
    const n = { species: [].concat(species), code, name: pick(s, 'state_name', 'name') || NAMES[code] || code, agency: pick(s, 'agency') || '', agencyUrl: pick(s, 'agency_url', 'agencyUrl'), points,
      deadlines, notApplicable, fees: feeRows(s.fees), feeYear: s.fees && !Array.isArray(s.fees) ? s.fees.fee_year || '' : '', residentOnlyNote: pick(s, 'residents_only_notes', 'residentOnlyNote') || '', notes: pick(s, 'notes') || '', guideSteps: [].concat(s.guide_steps || []), resultsDates: results, resultSrc, sources: src, lastVerified: pick(s, 'last_verified'), region };
    n.flags = flagsFor(n, s);
    return n;
  }
  const arr = j => Array.isArray(j) ? j : (j && Array.isArray(j.states) ? j.states : []);
  async function getJSON(u) { try { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) return null; return await r.json(); } catch { return null; } }
  async function load() {
    if (data) return data;
    let [west, east, fb] = await Promise.all(['state_data.json', 'state_data_east.json', 'state_data_east_fallback.json'].map(getJSON));
    if (!west && !east) { const c = await DB.setting('stateDataCache2'); if (c) [west, east, fb] = c; }
    else await DB.setting('stateDataCache2', [west, east, fb]);
    if (!west && !east && !fb) throw new Error('State data not available offline yet – open once with signal.');
    const map = new Map(), bad = [];
    const add = (j, region) => arr(j).forEach(s => { try { const n = norm(s, region); if (!NAMES[n.code]) return bad.push(n.code); const o = map.get(n.code); if (o) { // fill gaps from the earlier (fallback) record
      n.replaced = o.region;
      if (n.points && o.points) { n.points.calc ??= o.points.calc; n.points.lossRule ??= o.points.lossRule; } else if (!n.points) n.points = o.points;
      for (const k of ['species', 'fees', 'deadlines', 'guideSteps', 'resultsDates', 'sources']) if (!n[k].length && !(k === 'deadlines' && n.notApplicable?.length)) n[k] = o[k];
      for (const k of ['agency', 'agencyUrl', 'residentOnlyNote', 'notes']) if (!n[k]) n[k] = o[k];
      if (o.region === 'east-fallback' && n.region === 'east') mergeFallbackDates(n, o); }
    if (n.points) { n.points.calc ??= n.points.calcGuess || null; if (/;/.test(n.points.type) && !['nd', 'cubed', 'squared'].includes(n.points.calc)) n.points.calc = null; } // mixed systems: no single odds formula
    n.flags = flagsFor(n, s);
    map.set(n.code, n); } catch (e) { bad.push(s && s.state); } });
    add(fb, 'east-fallback'); add(east, 'east'); add(west, 'west'); // later wins: researched east file overrides fallback
    const meta = (west && !Array.isArray(west)) ? west : {};
    data = { dataVersion: meta.dataVersion || 'n/a', disclaimer: meta.disclaimer || 'Dates, point rules and fees change. Estimated dates are NOT official – always confirm on the agency site before applying.',
      notResearched: (meta.not_researched || []).filter(c => !map.has(c)), eastLoaded: !!east, sources: { west: !!west, east: !!east, fallback: !!fb }, bad, states: [...map.values()].sort((a, b) => a.name.localeCompare(b.name)) };
    return data;
  }
  const today = () => { const t = new Date(); return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0'); };
  const daysTo = d => Math.round((new Date(d + 'T12:00') - new Date(today() + 'T12:00')) / 864e5);
  const badge = s => ({ 'confirmed-2027': '<span class="badge ok">Confirmed 2027</span>', 'current-window': '<span class="badge blue">Open now</span>', 'estimated-from-2026': '<span class="badge warn">Estimated (2026 date)</span>', 'estimated-rule-based': '<span class="badge warn">Estimated (annual rule)</span>', missing: '<span class="badge bad">Not posted · check agency site</span>' }[s] || '');
  const isPast = x => !!(x.date && daysTo(x.date) < 0) || !!(!x.date && x.month && x.month < today().slice(0, 7));
  const dBadge = x => {
    if (isPast(x)) return '<span class="badge">Closed</span>';
    if (x.status === 'current-window' && (!x.date || (x.opens && daysTo(x.opens) > 0))) return '<span class="badge blue">Upcoming window</span>';
    return badge(x.status);
  };
  const OFFICIAL = ['georgiawildlife.com', 'myfwc.com', 'myodfw.com', 'nhfishgame.com', 'www.agfc.com', 'www.azgfd.com', 'www.mdwfp.com', 'www.mywdfw.org', 'www.ndow.org', 'www.outdooralabama.com', 'www.vtfishandwildlife.com', 'www.wildlifedepartment.com', 'content.govdelivery.com'];
  const official = u => { try { const h = new URL(u).hostname.toLowerCase(); return /\.gov$|\.state\.[a-z]{2}\.us$/.test(h) || OFFICIAL.includes(h); } catch { return false; } };
  const agencyLink = (u, s) => official(u) ? u : (s && s.agencyUrl) || null;
  const unsure = x => !isPast(x) && (!x.date || x.check || !['confirmed-2027', 'current-window'].includes(x.status));
  const weight = (calc, p, code) => {
    p = +p || 0;
    if (calc === 'squared') return `${p * p + 1} draw chance${p * p + 1 > 1 ? 's' : ''} (points² + 1)`;
    if (calc === 'plus1') return `${p + 1} chance${p ? 's' : ''} (points + 1)`;
    if (calc === 'cubed') return `weight ≈ ${Math.max(1, p ** 3)} (points cubed)`;
    if (calc === 'nd') { const w = p >= 4 ? p ** 3 : p >= 1 ? p * 2 : 0; return `≈ ${w + 1} chances (ND weighting)`; }
    if (calc === 'rank') return p ? `ranked with ${p}-point applicants` : 'random/0-point pool';
    return '';
  };
  const allDeadlines = d => d.states.flatMap(s => s.deadlines.map((x, i) => ({ ...x, state: s.code, stateName: s.name, key: s.code + ':' + i }))).sort((a, b) => (a.date || a.sortKey || '9999').localeCompare(b.date || b.sortKey || '9999'));
  function ics(dl) {
    const d = dl.date.replace(/-/g, ''), uid = dl.key.replace(/\W/g, '') + '@swsf';
    const txt = s => String(s).replace(/[,;]/g, m => '\\' + m).replace(/\n/g, '\\n');
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SWSF Hunt//EN', 'BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', 'DTSTART;VALUE=DATE:' + d, 'SUMMARY:' + txt(`${dl.state} deadline: ${dl.title}`),
      'DESCRIPTION:' + txt(`${dl.species}. ${dl.status.startsWith('estimated') ? 'ESTIMATED date – confirm on agency site. ' : ''}${dl.notes || ''} ${dl.sourceUrl || ''}`),
      'BEGIN:VALARM', 'TRIGGER:-P7D', 'ACTION:DISPLAY', 'DESCRIPTION:Draw deadline in 7 days', 'END:VALARM', 'BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', 'DESCRIPTION:Draw deadline tomorrow', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  }
  async function checkReminders() { // called on app open
    try {
      const rem = (await DB.setting('drawReminders')) || {}; const keys = Object.keys(rem); if (!keys.length) return;
      const d = await load(); const soon = allDeadlines(d).filter(x => rem[x.key] && x.date && daysTo(x.date) >= 0 && daysTo(x.date) <= 7);
      if (!soon.length) return;
      const msg = soon.map(x => `${x.state} ${x.title}: ${daysTo(x.date) === 0 ? 'TODAY' : daysTo(x.date) + ' days'}`).join(' · ');
      toast('⏰ ' + msg, 8000);
      if ('Notification' in window && Notification.permission === 'granted') new Notification('Draw deadlines coming up', { body: msg, icon: 'design/icons/icon-192.png' });
    } catch { }
  }
  const FLAG_CLS = { residents: 'blue', noseason: 'bad', license: 'warn', points: 'warn', conflict: 'bad', check: 'warn', lifetime: '', waiting: '', nrcap: '' };
  const FLAG_ICON = { residents: '🏠', noseason: '⛔', license: '🪪', points: '★', lifetime: '①', waiting: '⏳', nrcap: '%', conflict: '⚠', check: '?' };
  const forSpecies = (f, species) => { if (!species || !f.sp || !f.sp.length) return true; const want = spIn(species); if (!want.length) return true;
    return f.sp.some(sp => !sp.length || sp.some(w => want.includes(w))); };
  const chips = (s, skip = [], species = '') => (s.flags || []).filter(f => !skip.includes(f.kind) && forSpecies(f, species)).map(f => `<span class="badge ${FLAG_CLS[f.kind]}" title="${esc(f.text.join(' '))}">${FLAG_ICON[f.kind]} ${esc(f.label)}</span>`).join(' ');
  const flagDetail = s => (s.flags || []).length ? `<div class="card"><h3>Key rules &amp; flags</h3><ul class="list small">${s.flags.map(f => `<li style="display:block"><span class="badge ${FLAG_CLS[f.kind]}">${FLAG_ICON[f.kind]} ${esc(f.label)}</span>${f.text.length ? `<ul>${f.text.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul><div class="mute small">Flags are picked out of the agency notes automatically, so read the full guide before applying.</div></div>` : '';
  const dateLabel = x => x.date ? fmtD(x.date) : x.month ? `${MONTHS[+x.month.slice(5) - 1]} ${x.month.slice(0, 4)} (day not posted)` : 'Date not posted';
  return { isPast, dBadge, agencyLink, unsure, chips, flagDetail, dateLabel, load, today, daysTo, badge, weight, allDeadlines, ics, checkReminders, LOSS_YEARS };
})();

const DrawUI = (() => {
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const ext = (u, t, cls = '') => u ? '<a class="' + cls + '" href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + t + '</a>' : '';
  const hasPts = s => !!(s && s.points && s.points.type !== 'none');
  const left = x => { if (!x.date) return ''; const n = Draws.daysTo(x.date); return n < 0 ? 'Passed' : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n + ' days'; };
  const urgency = x => { if (!x.date) return ''; const n = Draws.daysTo(x.date); return n < 0 ? 'past' : n <= 14 ? 'soon' : n <= 45 ? 'near' : ''; };
  const dateBox = x => {
    if (x.date) return '<div class="dbox ' + urgency(x) + '"><span>' + MON[+x.date.slice(5, 7) - 1] + '</span><b>' + +x.date.slice(8) + '</b><i>' + x.date.slice(0, 4) + '</i></div>';
    if (x.month) return '<div class="dbox"><span>' + MON[+x.month.slice(5) - 1] + '</span><b>?</b><i>' + x.month.slice(0, 4) + '</i></div>';
    return '<div class="dbox"><span>TBD</span><b>–</b><i>&nbsp;</i></div>';
  };
  const monthKey = x => (x.date || x.month || '').slice(0, 7);
  const monthName = k => k ? MONL[+k.slice(5) - 1] + ' ' + k.slice(0, 4) : 'Date not posted yet';
  const speciesOf = s => [...new Set([...(s.species || []), ...((s.points && s.points.species) || [])])].filter(x => x !== 'All draw species');
  const ptType = s => hasPts(s) ? s.points.type : 'No points';
  const matches = (s, q) => {
    q = q.trim().toLowerCase(); if (!q) return true;
    if (q.length <= 2) return s.code.toLowerCase().startsWith(q) || s.name.toLowerCase().startsWith(q);
    return s.name.toLowerCase().includes(q) || s.code.toLowerCase() === q || speciesOf(s).some(sp => sp.toLowerCase().includes(q));
  };
  const searchBox = (ph, id = 'dsearch') => '<div class="dsearch"><input id="' + id + '" type="search" placeholder="' + esc(ph) + '" aria-label="' + esc(ph) + '" autocomplete="off" enterkeyhint="search"></div>';
  const alink = (u, s, t = 'Check agency site') => ext(Draws.agencyLink(u, s), t + ' ↗', 'alink');
  const dlink = (x, s) => Draws.unsure(x) ? alink(x.sourceUrl, s) : '';
  return { alink, dlink, MON, ext, hasPts, left, urgency, dateBox, monthKey, monthName, speciesOf, ptType, matches, searchBox };
})();

Views.draws = async (sub = 'home', params = {}) => {
  const d = await Draws.load(), U = DrawUI;
  const tabs = '<nav class="dtabs" aria-label="Draw planner">' + [['home', 'Home'], ['deadlines', 'Deadlines'], ['points', 'My points'], ['guide', 'States']].map(([k, n]) => '<a class="' + (sub === k ? 'on' : '') + '" href="#/draws' + (k === 'home' ? '' : '/' + k) + '"' + (sub === k ? ' aria-current="page"' : '') + '>' + n + '</a>').join('') + '</nav>';
  const pts = await DB.all('points'); const myStates = new Set(pts.filter(p => +p.points > 0 || p.applying).map(p => p.state));
  const disc = '<div class="note">' + esc(d.disclaimer) + ' Data version ' + esc(d.dataVersion) + '.' + (d.sources.east ? '' : ' Eastern/Plains states are from the built-in fallback list (state_data_east.json not found).') + '</div>';
  const byCode = Object.fromEntries(d.states.map(s => [s.code, s]));
  const all = Draws.allDeadlines(d);
  const upcoming = all.filter(x => x.date && Draws.daysTo(x.date) >= 0);
  const nextFor = c => upcoming.find(x => x.state === c);
  const head = '<div class="dhead"><h1>Draw planner</h1><span class="mute">' + d.states.length + ' states</span></div>' + tabs;
  const stateRow = s => { const nx = nextFor(s.code); return '<li data-st="' + s.code + '"><a class="srow" href="#/draws/guide?st=' + s.code + '"><span class="scode">' + s.code + '</span><span class="grow"><b>' + esc(s.name) + '</b>' + (myStates.has(s.code) ? ' <span class="mystar" title="In My points">★</span>' : '') + '<span class="mute">' + esc(U.ptType(s)) + ' · ' + (nx ? 'next ' + fmtD(nx.date) : s.deadlines.some(x => !x.date) ? 'date not posted' : s.deadlines.length ? 'deadlines passed' : 'no draw listed') + '</span></span><span class="chev">›</span></a></li>'; };
  const miniRow = x => '<li><a class="mrow" href="#/draws/guide?st=' + x.state + '&go=deadlines">' + U.dateBox(x) + '<span class="grow"><b>' + esc(x.stateName) + '</b><span class="mtitle">' + esc(x.title) + '</span><span class="mmeta"><span class="left ' + U.urgency(x) + '">' + U.left(x) + '</span>' + Draws.dBadge(x) + '</span></span></a>' + U.dlink(x, byCode[x.state]) + '</li>';

  if (sub === 'home') {
    const mine = upcoming.filter(x => myStates.has(x.state));
    const hero = mine[0] || upcoming[0];
    const soon = upcoming.filter(x => Draws.daysTo(x.date) <= 60).length;
    const totalPts = pts.reduce((a, p) => a + (+p.points || 0), 0);
    const myList = [...myStates].filter(c => byCode[c]).sort((a, b) => ((nextFor(a) || {}).date || '9999').localeCompare((nextFor(b) || {}).date || '9999'));
    const rest = upcoming.filter(x => x !== hero).slice(0, 6);
    const heroHtml = hero ? '<section class="card hl dhero"><div class="eyebrow">' + (mine[0] ? 'Your next deadline' : 'Next deadline') + '</div><div class="dhero-main">' + U.dateBox(hero) + '<div class="grow"><div class="dhero-st">' + esc(hero.stateName) + '</div><div class="dhero-t">' + esc(hero.title) + '</div><div class="mmeta"><span class="left ' + U.urgency(hero) + '">' + (Draws.daysTo(hero.date) > 1 ? U.left(hero) + ' left' : U.left(hero)) + '</span>' + Draws.dBadge(hero) + '</div></div></div>' +
      (hero.date2026 && hero.status !== 'confirmed-2027' ? '<div class="mute small">2027 date not confirmed. 2026 deadline was ' + fmtD(hero.date2026) + '.</div>' : '') +
      U.dlink(hero, byCode[hero.state]) + '<div class="dacts"><a class="btn primary" href="#/draws/guide?st=' + hero.state + '&go=steps">How to apply</a><a class="btn" href="#/draws/guide?st=' + hero.state + '&go=fees">Fees</a></div></section>' : '';
    render(head + U.searchBox('Find a state or species') + '<ul class="list card slist" id="dresults" hidden></ul><div id="dhome">' + heroHtml +
      '<div class="dtiles"><a href="#/draws/deadlines"><b>' + soon + '</b><span>due in 60 days</span></a><a href="#/draws/points"><b>' + totalPts + '</b><span>My points</span></a><a href="#/draws/guide"><b>' + d.states.length + '</b><span>State guides</span></a></div>' +
      (myList.length ? '<h2>My states</h2><ul class="list card slist">' + myList.map(c => { const s = byCode[c], nx = nextFor(c), mineP = pts.filter(p => p.state === c && (+p.points > 0 || p.applying)); return '<li class="mystate"><a class="srow" href="#/draws/guide?st=' + c + '"><span class="scode">' + c + '</span><span class="grow"><b>' + esc(s.name) + '</b><span class="mute">' + mineP.map(p => esc(p.species) + ' ' + (+p.points || 0) + (p.applying ? ' ✓' : '')).join(' · ') + '</span><span class="mute">' + (nx ? 'Next: ' + fmtD(nx.date) + ' (' + U.left(nx) + ')' : 'No upcoming date posted') + '</span></span><span class="chev">›</span></a>' + (nx ? U.dlink(nx, s) : s.deadlines.some(x => !x.date) ? U.alink(s.deadlines.find(x => !x.date).sourceUrl, s) : '') + '<div class="dacts sm3"><a class="btn sm" href="#/draws/points?st=' + c + '">Points</a><a class="btn sm" href="#/draws/guide?st=' + c + '&go=fees">Fees</a><a class="btn sm" href="#/draws/guide?st=' + c + '&go=steps">Apply</a></div></li>'; }).join('') + '</ul>'
        : '<a class="card dcta" href="#/draws/points"><span class="grow"><b>Track your points</b><span class="mute">Add your points and the states you’re applying in. Their deadlines show up here first.</span></span><span class="chev">›</span></a>') +
      '<div class="spread dsec"><h2>Coming up</h2><a href="#/draws/deadlines">All deadlines ›</a></div><ul class="list card">' + (rest.map(miniRow).join('') || '<li class="mute">No upcoming deadlines posted.</li>') + '</ul>' +
      '<h2>Browse states</h2><div class="sgrid">' + d.states.map(s => '<a href="#/draws/guide?st=' + s.code + '" title="' + esc(s.name) + '" aria-label="' + esc(s.name) + '" class="' + (myStates.has(s.code) ? 'mine' : '') + '">' + s.code + '</a>').join('') + '</div>' +
      (d.notResearched.length ? '<p class="mute">Not yet researched: ' + d.notResearched.map(c => esc(c)).join(' · ') + '. Check the state agency directly.</p>' : '') + disc + '</div>');
    const inp = $('#dsearch'), res = $('#dresults'), home = $('#dhome');
    inp.oninput = () => { const q = inp.value.trim(); res.hidden = !q; home.hidden = !!q; if (!q) return; const hits = d.states.filter(s => U.matches(s, q)).sort((a, b) => (b.code.toLowerCase() === q.toLowerCase()) - (a.code.toLowerCase() === q.toLowerCase())); res.innerHTML = hits.map(stateRow).join('') || '<li class="mute">No state matches “' + esc(q) + '”.</li>'; };
    inp.onkeydown = e => { if (e.key === 'Enter') { const a = res.querySelector('a'); if (a) location.hash = a.getAttribute('href'); } };
    return;
  }

  if (sub === 'deadlines') {
    const rem = (await DB.setting('drawReminders')) || {};
    const f = params.f || 'upcoming', st = params.st || '';
    let list = all;
    if (f === 'upcoming') list = list.filter(x => !Draws.isPast(x));
    if (f === 'mine') list = list.filter(x => myStates.has(x.state) && !Draws.isPast(x));
    if (st) list = list.filter(x => x.state === st);
    const card = x => { const n = x.date ? Draws.daysTo(x.date) : null, s = byCode[x.state];
      const flags = (x.conflict ? '<span class="badge bad">⚠ Conflicting dates</span>' : '') + (x.check ? '<span class="badge warn">? check agency site</span>' : '') + Draws.chips(s, ['check', 'conflict'], x.species + ' ' + x.title);
      return '<details class="dcard" data-q="' + esc((x.state + ' ' + x.stateName + ' ' + x.title + ' ' + x.species).toLowerCase()) + '" data-st="' + x.state + '"' + (st ? ' open' : '') + '><summary>' + U.dateBox(x) + '<span class="grow"><span class="dtop"><b>' + esc(x.stateName) + '</b>' + (rem[x.key] ? '<span class="bell" title="Reminder on">⏰</span>' : '') + '<span class="left ' + U.urgency(x) + '">' + U.left(x) + '</span></span><span class="mtitle">' + esc(x.title) + '</span><span class="mmeta">' + Draws.dBadge(x) + (x.conflict ? '<span class="badge bad">⚠</span>' : '') + U.dlink(x, s) + '</span></span><span class="chev">›</span></summary>' +
        '<div class="dbody"><div class="mute">' + esc(Draws.dateLabel(x)) + (x.species ? ' · ' + esc(x.species) : '') + (x.opens ? ' · opens ' + fmtD(x.opens) : '') + '</div>' +
        (x.date2026 && x.status !== 'confirmed-2027' ? '<div class="dref">2026 deadline: ' + fmtD(x.date2026) + '. Confirm the 2027 date with the agency.</div>' : '') +
        (flags ? '<div class="flagrow">' + flags + '</div>' : '') + (x.notes ? '<p class="dnote">' + esc(x.notes) + '</p>' : '') +
        '<div class="dacts"><a class="btn sm" href="#/draws/guide?st=' + x.state + '&go=steps">How to apply</a><a class="btn sm" href="#/draws/guide?st=' + x.state + '&go=fees">Fees</a>' + (U.hasPts(s) ? '<a class="btn sm" href="#/draws/points?st=' + x.state + '">Points</a>' : '') + U.ext(Draws.agencyLink(x.sourceUrl, s), 'Agency ↗', 'btn sm') + '</div>' +
        (x.date && n >= 0 ? '<div class="drem"><label class="check"><input type="checkbox" data-rem="' + x.key + '" ' + (rem[x.key] ? 'checked' : '') + '> Remind me</label><button class="sm" data-ics="' + x.key + '">＋ Calendar</button></div>' : '') + '</div></details>'; };
    const groups = []; list.forEach(x => { const k = U.monthKey(x); let g = groups[groups.length - 1]; if (!g || g.k !== k) groups.push(g = { k, xs: [] }); g.xs.push(x); });
    render(head + '<div class="pills">' + [['upcoming', 'Upcoming'], ['mine', 'My states'], ['all', 'All incl. past']].map(([k, n]) => '<a class="' + (f === k ? 'on' : '') + '" href="#/draws/deadlines?f=' + k + (st ? '&st=' + st : '') + '">' + n + '</a>').join('') + '</div>' +
      U.searchBox('Search deadlines by state or species') +
      (f === 'mine' && !myStates.size ? '<div class="note blue">Add points or tick “applying” in <a href="#/draws/points">My points</a> to fill this list.</div>' : '') +
      (st ? '<div class="note blue">Showing ' + esc(byCode[st]?.name || st) + ' only · <a href="#/draws/deadlines">show all</a></div>' : '') +
      '<p class="mute dhint">Tap a deadline for details, reminders and the guide.</p>' +
      (groups.map(g => '<section class="dgroup"><h2>' + U.monthName(g.k) + '</h2>' + g.xs.map(card).join('') + '</section>').join('') || '<div class="card mute">Nothing here.</div>') +
      '<div class="card mute" id="dnone" hidden>No deadlines match.</div>' +
      '<div class="mute small">“Remind me” shows an alert when you open the app in the 7 days before. “＋ Calendar” saves an .ics file with alerts 7 days and 1 day out – the most reliable reminder on a phone.</div>' + disc);
    const inp = $('#dsearch');
    inp.oninput = () => { const q = inp.value.trim().toLowerCase(); let any = false;
      $$('.dcard').forEach(c => { const hit = !q || (q.length <= 2 ? c.dataset.st.toLowerCase().startsWith(q) || byCode[c.dataset.st].name.toLowerCase().startsWith(q) : c.dataset.q.includes(q)); c.hidden = !hit; any = any || hit; });
      $$('.dgroup').forEach(g => g.hidden = !g.querySelector('.dcard:not([hidden])')); $('#dnone').hidden = any || !q; };
    $$('[data-rem]').forEach(c => c.onchange = async () => { rem[c.dataset.rem] = c.checked; if (!c.checked) delete rem[c.dataset.rem]; await DB.setting('drawReminders', rem); if (c.checked && 'Notification' in window && Notification.permission === 'default') Notification.requestPermission(); toast(c.checked ? 'Reminder on' : 'Reminder off'); });
    $$('summary .alink').forEach(a => a.addEventListener('click', e => e.stopPropagation()));
    $$('[data-ics]').forEach(a => a.onclick = e => { e.preventDefault(); const x = list.find(y => y.key === a.dataset.ics); download(x.state + '-deadline-' + x.date + '.ics', Draws.ics(x), 'text/calendar'); });
    return;
  }

  if (sub === 'points') {
    const yr = new Date().getFullYear();
    const pointStates = d.states.filter(s => s.points && s.points.type !== 'none');
    const noPts = d.states.filter(s => !s.points || s.points.type === 'none');
    const rec = (st, sp) => pts.find(p => p.state === st && p.species === sp) || { id: 'pts_' + st + '_' + sp.replace(/\W+/g, '_'), type: 'points', state: st, species: sp, points: 0, lastApplied: '', applying: false };
    const spList = s => [...new Set([...s.points.species, ...pts.filter(p => p.state === s.code && p.species).map(p => p.species)])];
    const total = s => spList(s).reduce((a, sp) => a + (+rec(s.code, sp).points || 0), 0);
    pointStates.sort((a, b) => myStates.has(b.code) - myStates.has(a.code) || a.name.localeCompare(b.name));
    const badgeTxt = s => esc(s.points.type) + (total(s) ? ' · ' + total(s) + ' pts' : '');
    render(head + U.searchBox('Find a state') +
      '<p class="mute dhint">Tap a state to enter points. Tick “Applying” to add that state’s deadlines to My states.</p>' +
      pointStates.map(s => { const p = s.points, open = params.st ? params.st === s.code : myStates.has(s.code) && myStates.size <= 3; return '<details class="card pcard" ' + (open ? 'open' : '') + ' id="st-' + s.code + '" data-st="' + s.code + '"><summary class="srow"><span class="scode">' + s.code + '</span><span class="grow"><b>' + esc(s.name) + '</b>' + (myStates.has(s.code) ? ' <span class="mystar">★</span>' : '') + '<span class="mute" data-tot>' + badgeTxt(s) + '</span></span><span class="chev">›</span></summary>' +
      '<ul class="list">' + spList(s).map(sp => { const r = rec(s.code, sp), ly = Draws.LOSS_YEARS[s.code], gap = r.lastApplied ? yr - +r.lastApplied : null, risk = ly && gap != null && gap >= ly, k = s.code + '|' + esc(sp); return '<li class="prow">' +
        '<div class="spread"><b>' + esc(sp) + '</b><span class="mute small" data-w>' + Draws.weight(p.calc, r.points) + '</span></div>' +
        '<div class="pctl"><div class="stepper"><button type="button" data-step="-1" aria-label="Fewer ' + esc(sp) + ' points">−</button><input type="number" min="0" max="40" inputmode="numeric" aria-label="' + esc(sp) + ' points" data-k="' + k + '" data-f="points" value="' + (+r.points || 0) + '"><button type="button" data-step="1" aria-label="More ' + esc(sp) + ' points">+</button></div>' +
        '<label class="check papply"><input type="checkbox" data-k="' + k + '" data-f="applying" ' + (r.applying ? 'checked' : '') + '> Applying</label></div>' +
        '<label class="plast">Last applied <input type="number" min="1990" max="2100" inputmode="numeric" placeholder="year" data-k="' + k + '" data-f="lastApplied" value="' + esc(r.lastApplied) + '"></label>' +
        (risk ? '<div class="note red small">Last applied ' + esc(r.lastApplied) + ' – points may already be lost (' + ly + '-year rule). Check your agency account.</div>' : ly && gap === ly - 1 ? '<div class="note small">Apply or buy a point this year to keep these.</div>' : '') + '</li>'; }).join('') + '</ul>' +
      '<details class="prules"><summary>Point rules</summary><div class="flagrow">' + Draws.chips(s) + '</div><p class="dnote">' + esc(p.summary) + '</p>' + (p.lossRule ? '<div class="note small">' + esc(p.lossRule) + '</div>' : '') + (s.residentOnlyNote ? '<div class="note blue small">' + esc(s.residentOnlyNote) + '</div>' : '') + '<div class="mute">' + U.ext(p.sourceUrl, 'Point rules ↗') + ' · verified ' + esc(p.lastVerified) + '</div></details>' +
      '<div class="dacts"><a class="btn sm" href="#/draws/deadlines?st=' + s.code + '&f=all">Deadlines</a><a class="btn sm" href="#/draws/guide?st=' + s.code + '&go=fees">Fees</a><a class="btn sm" href="#/draws/guide?st=' + s.code + '&go=steps">How to apply</a></div></details>'; }).join('') +
      '<div class="card mute" id="dnone" hidden>No point-system state matches.</div>' +
      '<details class="card prules-wrap"><summary class="spread"><b>No-point states</b><span class="mute">' + noPts.length + ' ›</span></summary><div class="nopts">' + noPts.map(s => '<a href="#/draws/guide?st=' + s.code + '">' + esc(s.name) + '</a>').join('') + '</div><p class="mute">Random draws, over-the-counter licenses or no current season. See each guide.</p></details>' + disc);
    const inp = $('#dsearch');
    inp.oninput = () => { const q = inp.value; let any = false; $$('.pcard').forEach(c => { const hit = U.matches(byCode[c.dataset.st], q); c.hidden = !hit; any = any || hit; }); $('#dnone').hidden = any; };
    if (params.st) setTimeout(() => $('#st-' + params.st)?.scrollIntoView({ block: 'start' }), 50);
    const save = async i => { const ix = i.dataset.k.indexOf('|'), st = i.dataset.k.slice(0, ix), sp = i.dataset.k.slice(ix + 1); const r = rec(st, sp); r[i.dataset.f] = i.type === 'checkbox' ? i.checked : i.value; r.updated = Date.now(); await DB.put(r); if (!pts.includes(r)) pts.push(r);
      const s = byCode[st]; if (i.dataset.f === 'points') { i.closest('.prow').querySelector('[data-w]').textContent = Draws.weight(s.points.calc, r.points); $('#st-' + st + ' [data-tot]').innerHTML = badgeTxt(s); }
      toast('Saved'); };
    $$('[data-k]').forEach(i => i.onchange = () => save(i));
    $$('[data-step]').forEach(b => b.onclick = () => { const i = b.parentElement.querySelector('input'); i.value = Math.max(0, Math.min(40, (+i.value || 0) + +b.dataset.step)); save(i); });
    return;
  }

  // guides
  const st = params.st;
  if (!st) {
    render(head + U.searchBox('Find a state or species') +
      '<p class="mute dhint">Deadlines, fees, point rules and how to apply, with the official source for every number.</p>' +
      '<ul class="list card slist" id="slist">' + d.states.map(stateRow).join('') + '</ul><div class="card mute" id="dnone" hidden>No state matches.</div>' +
      (d.notResearched.length ? '<div class="card"><h3>Not yet researched</h3><p class="small">' + d.notResearched.map(c => esc(c)).join(' · ') + ': these states have draws but aren’t in the data yet. Check the state agency directly.</p></div>' : '') + disc);
    const inp = $('#dsearch');
    inp.oninput = () => { let any = false; $$('#slist [data-st]').forEach(li => { const hit = U.matches(byCode[li.dataset.st], inp.value); li.hidden = !hit; any = any || hit; }); $('#dnone').hidden = any; $('#slist').hidden = !any; };
    return;
  }
  const s = byCode[st]; if (!s) return render(head + '<div class="card">State not found. <a href="#/draws/guide">See all states</a></div>');
  const sdl = Draws.allDeadlines({ states: [s] });
  const nx = nextFor(s.code);
  const jumps = [['deadlines', 'Deadlines'], ['fees', 'Fees'], ...(s.guideSteps.length ? [['steps', 'Apply']] : []), ['points', 'Points'], ...(s.flags.length ? [['rules', 'Rules']] : [])];
  const mineP = pts.filter(p => p.state === s.code && (+p.points > 0 || p.applying));
  const sp = U.speciesOf(s);
  render(tabs + '<a class="dback" href="#/draws/guide">‹ All states</a><div class="ghead"><span class="scode big2">' + s.code + '</span><div class="grow"><h1>' + esc(s.name) + '</h1>' + U.ext(s.agencyUrl, esc(s.agency) + ' ↗', 'gagency') + '</div></div>' +
    '<div class="card gsum"><div class="gstats"><div><span class="mute">Next deadline</span><b>' + (nx ? fmtD(nx.date) : sdl.some(x => !x.date) ? 'Not posted' : sdl.length ? 'Passed' : 'None') + '</b>' + (nx ? '<span class="left ' + U.urgency(nx) + '">' + U.left(nx) + '</span>' : '') + '</div><div><span class="mute">Points</span><b>' + esc(U.ptType(s)) + '</b>' + (mineP.length ? '<span class="mute">' + mineP.map(p => esc(p.species) + ' ' + (+p.points || 0)).join(' · ') + '</span>' : '') + '</div></div>' +
    (sp.length ? '<div class="flagrow">' + sp.map(x => '<span class="chip">' + esc(x) + '</span>').join('') + '</div>' : '') +
    (nx ? U.dlink(nx, s) : sdl.some(x => !x.date) ? U.alink(sdl.find(x => !x.date).sourceUrl, s) : '') + (s.notes ? '<p class="dnote">' + esc(s.notes) + '</p>' : '') + (s.residentOnlyNote ? '<div class="note blue">' + esc(s.residentOnlyNote) + '</div>' : '') + '</div>' +
    '<div class="gjump">' + jumps.map(([k, n]) => '<button type="button" data-go="' + k + '">' + n + '</button>').join('') + '</div>' +
    '<section class="card gsec" id="g-deadlines"><h2>Deadlines</h2><ul class="list">' + (sdl.map(x => '<li class="gdl">' + U.dateBox(x) + '<div class="grow"><b>' + esc(x.title) + '</b><div class="mmeta">' + Draws.dBadge(x) + (x.conflict ? '<span class="badge bad">⚠ conflicting dates</span>' : '') + (x.check ? '<span class="badge warn">? check agency site</span>' : '') + U.dlink(x, s) + '</div><div class="mute">' + esc(Draws.dateLabel(x)) + (x.species ? ' · ' + esc(x.species) : '') + (x.opens ? ' · opens ' + fmtD(x.opens) : '') + '</div>' + (x.date2026 && x.status !== 'confirmed-2027' ? '<div class="dref">2026 deadline: ' + fmtD(x.date2026) + '</div>' : '') + (x.notes ? '<p class="dnote">' + esc(x.notes) + '</p>' : '') + U.ext(x.sourceUrl, 'Agency source ↗', 'glink') + '</div></li>').join('') || '<li class="mute">No draw to apply for.</li>') + '</ul>' +
    (s.notApplicable?.length ? '<h3>No draw / not applicable</h3><ul class="glist">' + s.notApplicable.map(x => '<li><b>' + esc(x.title) + '</b>' + (x.notes ? ': ' + esc(x.notes) : '') + '</li>').join('') + '</ul>' : '') +
    (sdl.length ? '<a class="btn sm gfull" href="#/draws/deadlines?st=' + s.code + '&f=all">Set reminders for ' + esc(s.name) + '</a>' : '') + '</section>' +
    '<section class="card gsec" id="g-fees"><h2>Fees</h2>' + (s.feeYear ? '<div class="mute">Fee year: ' + esc(s.feeYear) + '</div>' : '') + '<ul class="list">' + (s.fees.map(f => '<li class="fee"><div class="feet">' + esc(f.item) + (f.conflict ? ' <span class="badge bad">⚠ conflict</span>' : '') + '</div><div class="feev"><div><span>Resident</span><b class="' + (f.resident === 'check agency site' ? 'warnc' : '') + '">' + esc(f.resident ?? '—') + '</b></div><div><span>Nonresident</span><b class="' + (f.nonresident === 'check agency site' ? 'warnc' : '') + '">' + esc(f.nonresident ?? '—') + '</b></div></div>' + ([f.resident, f.nonresident].some(v => /check agency/i.test(v || '')) ? U.alink(f.sourceUrl, s) : '') + (f.notes?.length ? '<div class="small ' + (f.conflict ? '' : 'mute') + '">' + esc(f.notes.join(' · ')) + '</div>' : '') + (f.sourceUrl ? '<div class="mute small">' + U.ext(f.sourceUrl, 'source ↗') + ' · verified ' + esc(f.lastVerified || s.lastVerified || '') + '</div>' : '') + '</li>').join('') || '<li class="warnc">check agency site ' + U.alink(null, s) + '</li>') + '</ul>' +
    '<div class="mute small">“check agency site” = not verified from an official fee page yet. Fees change every year; some include vendor or habitat fees.</div></section>' +
    (s.guideSteps.length ? '<section class="card gsec" id="g-steps"><h2>How to apply</h2><ol class="steps">' + s.guideSteps.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol>' + (s.agencyUrl ? U.ext(s.agencyUrl, 'Open agency site ↗', 'btn primary gfull') : '') + '</section>' : '') +
    (s.resultsDates.length ? '<section class="card gsec"><h2>Draw results</h2><ul class="glist">' + s.resultsDates.map((x, i) => '<li>' + esc(x) + (/check agency/i.test(x) ? ' ' + U.alink((s.resultSrc || [])[i], s) : '') + '</li>').join('') + '</ul></section>' : '') +
    '<section class="card gsec" id="g-points"><h2>Point system</h2>' + (s.points ? '<p class="dnote">' + esc(s.points.summary) + '</p>' + (s.points.lossRule ? '<div class="note">' + esc(s.points.lossRule) + '</div>' : '') + '<div class="mute">' + U.ext(s.points.sourceUrl, 'Source ↗') + ' · verified ' + esc(s.points.lastVerified) + '</div>' + (U.hasPts(s) ? '<a class="btn sm gfull" href="#/draws/points?st=' + s.code + '">Edit my ' + esc(s.name) + ' points</a>' : '') : '<p class="dnote">No preference or bonus points.</p>') + '</section>' +
    (s.flags.length ? '<div class="gsec" id="g-rules">' + Draws.flagDetail(s) + '</div>' : '') +
    (s.sources.length ? '<section class="card gsec"><h2>Sources</h2><ul class="glist srcs">' + s.sources.map(x => '<li>' + U.ext(x.url, esc(x.title || x.url)) + '</li>').join('') + '</ul>' + (s.lastVerified ? '<div class="mute small">Last verified ' + esc(s.lastVerified) + '</div>' : '') + '</section>' : '') + disc);
  const go = k => { const el = $('#g-' + k) || $('#g-deadlines'); el.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  $$('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));
  if (params.go) setTimeout(() => go(params.go), 60);
};
