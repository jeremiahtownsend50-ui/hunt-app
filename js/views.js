/* Screens: film tools, meat tools, community, data/backup. */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(m, ms = 2600) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); }
const fmtDT = s => { if (!s) return ''; const d = new Date(s); return isNaN(d) ? s : d.toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };
const fmtD = s => { if (!s) return ''; const d = new Date(s.length === 10 ? s + 'T12:00' : s); return isNaN(d) ? s : d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }); };
const debounce = (fn, ms = 500) => { let h; return (...a) => { clearTimeout(h); h = setTimeout(() => fn(...a), ms); }; };
function download(name, text, type = 'application/json') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
const V = $('#view') || document.getElementById('view');
function render(html) { document.getElementById('view').innerHTML = html; window.scrollTo(0, 0); }
async function resizeImage(file, max = 1600) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(b => r(b || file), 'image/jpeg', 0.82));
}
const photoURLs = new Map();
async function photoURL(id) { if (photoURLs.has(id)) return photoURLs.get(id); const p = await DB.getPhoto(id); if (!p) return ''; const u = URL.createObjectURL(p.blob); photoURLs.set(id, u); return u; }
const Views = {};

/* ================= FILM ================= */
const SHOT_TEMPLATE = ['Trailhead intro / talking head (plan for the day)', 'Gear prep & loading the pack (B-roll)', 'Headlamp hike-in (low light)', 'Sunrise time-lapse from the glassing spot', 'POV through binos / spotting scope (phone-scope)', 'Wide establishing shot of the basin', 'Boots, hands, rangefinder, wind check (B-roll)', 'Map / onX screen recording of the plan', 'Whispered update after spotting animals', 'Stalk – over-the-shoulder & ahead-of-hunter angles', 'Shot setup: range, rest, ethics talk', 'The shot (camera rolling early)', 'Reaction / emotion', 'Recovery & first look', 'Field care / gutless method (tasteful framing)', 'Pack-out POV + struggle shots', 'Campfire or truck wrap-up / lessons learned', 'Outro: subscribe @staywildstayfreeoutdoors'];
Views.film = async (sub = 'hunts', params = {}) => {
  const tabs = `<div class="segs" style="margin-bottom:8px">${[['hunts', 'Hunts & shot lists'], ['gear', 'Batteries & cards'], ['clips', 'Clip notes']].map(([k, n]) => `<button class="${sub === k ? 'on' : ''}" onclick="location.hash='#/film/${k}'">${n}</button>`).join('')}</div>`;
  if (sub === 'gear') return Views.gear(tabs);
  if (sub === 'clips') return Views.clips(tabs, params);
  const hunts = (await DB.all('hunt')).sort((a, b) => (b.start || '').localeCompare(a.start || ''));
  render(`<h1>Self-filming</h1>${tabs}
  <div class="card"><h3>New hunt</h3><input id="hn" placeholder="e.g. 2026 CO 3rd rifle elk"><div class="row" style="margin-top:6px"><select id="hs"><option>Elk</option><option>Mule deer</option><option>Whitetail</option><option>Pronghorn</option><option>Bear</option><option>Other</option></select><input id="hst" type="date"></div>
  <label class="opt"><input type="checkbox" id="htpl" checked><span class="grow">Start with the SWSF self-filming shot list</span></label><button class="primary" id="hadd" style="width:100%">+ Create hunt</button></div>
  <ul class="list card">${hunts.map(h => { const d = h.shots.filter(s => s.done).length; return `<li><a class="item" href="#/hunt/${h.id}"><span class="grow"><div class="t">${esc(h.name)}</div><div class="mute small">${esc(h.species)} · ${fmtD(h.start)} · ${d}/${h.shots.length} shots</div></span><span class="badge ${d === h.shots.length && d ? 'ok' : ''}">${h.shots.length ? Math.round(d / h.shots.length * 100) : 0}%</span></a></li>`; }).join('') || '<li class="mute">No hunts yet.</li>'}</ul>`);
  $('#hadd').onclick = async () => { const name = $('#hn').value.trim(); if (!name) return toast('Name the hunt'); const h = { id: DB.uid('hunt_'), type: 'hunt', name, species: $('#hs').value, start: $('#hst').value, notes: '', shots: $('#htpl').checked ? SHOT_TEMPLATE.map(t => ({ id: DB.uid('s'), text: t, done: false })) : [] }; await DB.put(h); location.hash = '#/hunt/' + h.id; };
};
Views.hunt = async id => {
  const h = await DB.get(id); if (!h) return render('Hunt not found');
  const clips = (await DB.all('clip')).filter(c => c.huntId === id), att = (await DB.all('attach')).filter(a => a.targetId === id);
  const d = h.shots.filter(s => s.done).length;
  render(`<a href="#/film/hunts">← Hunts</a><h1>${esc(h.name)}</h1><p class="mute">${esc(h.species)} · ${fmtD(h.start)} · ${d}/${h.shots.length} shots captured</p>
  <div class="card"><h2>Shot list</h2>${h.shots.map((s, i) => `<label class="check ${s.done ? 'done' : ''}"><input type="checkbox" data-i="${i}" ${s.done ? 'checked' : ''}><span style="flex:1">${esc(s.text)}</span><button class="sm" data-del="${i}" aria-label="remove">✕</button></label>`).join('')}
  <div class="row" style="margin-top:8px"><input id="ns" placeholder="Add a shot…"><button id="nsb" class="primary" style="flex:0 0 auto">Add</button></div>
  <div class="row" style="margin-top:8px"><button class="sm" id="reset">Uncheck all</button></div></div>
  <div class="card"><h2>Hunt notes</h2><textarea id="hnotes" placeholder="Story beats, theme of the edit, music ideas…">${esc(h.notes || '')}</textarea></div>
  <div class="card"><div class="spread"><h2>Clips (${clips.length})</h2><a class="btn sm" href="#/film/clips?hunt=${h.id}">+ Clip</a></div><ul class="list">${clips.map(c => `<li><b>${esc(c.clipName)}</b> <span class="mute small">${esc(c.tags || '')}</span><br><span class="small">${esc(c.desc || '')}</span></li>`).join('') || '<li class="mute">None yet.</li>'}</ul></div>
  ${att.length ? `<div class="card"><h2>Attached</h2><ul class="list">${att.map(a => `<li>${a.kind === 'episode' ? '🎧' : '📝'} ${a.url ? `<a href="${esc(a.url)}" target="_blank" rel="noopener">${esc(a.title)}</a>` : esc(a.title)}${a.note ? `<br><span class="small">${esc(a.note)}</span>` : ''}</li>`).join('')}</ul></div>` : ''}
  <div id="scorecards"></div>
  <button class="danger sm" id="del">Delete hunt</button>`);
  Score.cards('hunt', id);
  const save = () => DB.put(h);
  $$('input[data-i]').forEach(c => c.onchange = () => { h.shots[+c.dataset.i].done = c.checked; save().then(() => Views.hunt(id)); });
  $$('button[data-del]').forEach(b => b.onclick = e => { e.preventDefault(); h.shots.splice(+b.dataset.del, 1); save().then(() => Views.hunt(id)); });
  $('#nsb').onclick = () => { const t = $('#ns').value.trim(); if (t) { h.shots.push({ id: DB.uid('s'), text: t, done: false }); save().then(() => Views.hunt(id)); } };
  $('#reset').onclick = () => { h.shots.forEach(s => s.done = false); save().then(() => Views.hunt(id)); };
  $('#hnotes').oninput = debounce(e => { h.notes = e.target.value; save().then(() => toast('Saved')); });
  $('#del').onclick = async () => { if (confirm('Delete this hunt? Clips stay.')) { await DB.del(id); location.hash = '#/film/hunts'; } };
};
const GEAR_STATES = { battery: ['Charged', 'In use', 'Dead'], card: ['Empty', 'In use', 'Full', 'Offloaded'] };
const GEAR_CLS = { Charged: 'ok', 'In use': 'warn', Dead: 'bad', Empty: 'ok', Full: 'bad', Offloaded: 'blue' };
Views.gear = async tabs => {
  const g = (await DB.all('gear')).sort((a, b) => (a.kind + a.label).localeCompare(b.kind + b.label));
  const cnt = (k, s) => g.filter(x => x.kind === k && x.status === s).length;
  const row = x => `<li><div class="spread"><span><b>${esc(x.label)}</b> <span class="mute small">${esc(x.camera || '')}</span><br><span class="mute small">updated ${fmtDT(x.changed)}</span></span><span class="badge ${GEAR_CLS[x.status]}">${x.status}</span></div>
    <div class="segs" style="margin-top:6px">${GEAR_STATES[x.kind].map(s => `<button data-id="${x.id}" data-s="${s}" class="${x.status === s ? 'on' : ''}">${s}</button>`).join('')}<button data-rm="${x.id}" style="flex:0 0 40px">✕</button></div></li>`;
  render(`<h1>Self-filming</h1>${tabs}
  <div class="card"><div class="row"><div><div class="big" style="color:var(--ok)">${cnt('battery', 'Charged')}</div><div class="mute small">batteries charged</div></div><div><div class="big" style="color:var(--bad)">${cnt('battery', 'Dead')}</div><div class="mute small">need charging</div></div><div><div class="big" style="color:var(--bad)">${cnt('card', 'Full')}</div><div class="mute small">cards to offload</div></div></div>
  <div class="row" style="margin-top:8px"><button class="sm" id="allch">All dead → charged</button><button class="sm" id="alloff">All offloaded → empty</button></div></div>
  <div class="card"><h3>Add battery or card</h3><div class="row"><select id="gk" style="flex:0 0 110px"><option value="battery">Battery</option><option value="card">SD card</option></select><input id="gl" placeholder="Label (e.g. Sony #3, 128GB-A)"></div><input id="gc" placeholder="Camera / device (optional)" style="margin-top:6px"><button class="primary" id="gadd" style="width:100%;margin-top:8px">+ Add</button>
  <p class="mute small">Tip: write the same label on the battery or card with a paint pen.</p></div>
  <div class="card"><h2>Batteries</h2><ul class="list">${g.filter(x => x.kind === 'battery').map(row).join('') || '<li class="mute">None</li>'}</ul></div>
  <div class="card"><h2>SD cards</h2><ul class="list">${g.filter(x => x.kind === 'card').map(row).join('') || '<li class="mute">None</li>'}</ul></div>`);
  $('#gadd').onclick = async () => { const label = $('#gl').value.trim(); if (!label) return toast('Add a label'); const kind = $('#gk').value; await DB.put({ id: DB.uid('gear_'), type: 'gear', kind, label, camera: $('#gc').value.trim(), status: GEAR_STATES[kind][0], changed: Date.now() }); Views.film('gear'); };
  $$('[data-s]').forEach(b => b.onclick = async () => { const x = g.find(i => i.id === b.dataset.id); x.status = b.dataset.s; x.changed = Date.now(); await DB.put(x); Views.film('gear'); });
  $$('[data-rm]').forEach(b => b.onclick = async () => { if (confirm('Remove?')) { await DB.del(b.dataset.rm); Views.film('gear'); } });
  $('#allch').onclick = async () => { for (const x of g.filter(x => x.kind === 'battery' && x.status === 'Dead')) { x.status = 'Charged'; x.changed = Date.now(); await DB.put(x); } Views.film('gear'); };
  $('#alloff').onclick = async () => { for (const x of g.filter(x => x.kind === 'card' && x.status === 'Offloaded')) { x.status = 'Empty'; x.changed = Date.now(); await DB.put(x); } Views.film('gear'); };
};
Views.clips = async (tabs, params) => {
  const [clips, hunts, gear] = await Promise.all([DB.all('clip'), DB.all('hunt'), DB.all('gear')]);
  clips.sort((a, b) => (b.when || '').localeCompare(a.when || ''));
  const hn = id => (hunts.find(h => h.id === id) || {}).name || '';
  const now = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  render(`<h1>Self-filming</h1>${tabs}
  <div class="card"><h3>New clip note</h3>
  <div class="row"><input id="cn" placeholder="Clip / file name (e.g. C0042)"><input id="cw" type="datetime-local" value="${now}"></div>
  <label>Hunt</label><select id="ch"><option value="">— none —</option>${hunts.map(h => `<option value="${h.id}" ${params.hunt === h.id ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}</select>
  <div class="row"><div><label>Camera</label><input id="cc" placeholder="Sony a6400, phone…"></div><div><label>Card</label><select id="cd"><option value="">—</option>${gear.filter(g => g.kind === 'card').map(g => `<option>${esc(g.label)}</option>`).join('')}</select></div></div>
  <label>Type</label><div class="chips" id="ctags">${['A-roll', 'B-roll', 'Talking head', 'POV', 'Glassing', 'Kill shot', 'Recovery', 'Pack-out', 'Time-lapse', 'Drone-free wide', 'Audio only'].map(t => `<button class="chip" type="button">${t}</button>`).join('')}</div>
  <label>Notes for the edit</label><textarea id="cdesc" placeholder="What happens, good moment at 02:13, wind noise, use for intro…"></textarea>
  <label>Rating</label><div class="segs" id="crate">${[1, 2, 3].map(n => `<button type="button" data-r="${n}" class="${n === 2 ? 'on' : ''}">${'★'.repeat(n)}</button>`).join('')}</div>
  <button class="primary" id="cadd" style="width:100%;margin-top:10px">+ Save clip note</button></div>
  <div class="card"><div class="spread"><h2>Clip log (${clips.length})</h2><button class="sm" id="csv">Export for editing (CSV)</button></div>
  <ul class="list">${clips.map(c => `<li><div class="spread"><b>${esc(c.clipName || 'Clip')}</b><span>${'★'.repeat(c.rating || 0)}</span></div><div class="mute small">${fmtDT(c.when)} · ${esc(c.camera || '')} ${c.card ? '· ' + esc(c.card) : ''}</div><div class="small">${c.huntId ? esc(hn(c.huntId)) : ''}</div><div class="small">${esc(c.tags || '')}</div><div>${esc(c.desc || '')}</div>
  <label class="opt"><input type="checkbox" data-used="${c.id}" ${c.used ? 'checked' : ''}><span class="grow small">Used in edit</span><button class="sm" data-rm="${c.id}">✕</button></label></li>`).join('') || '<li class="mute">No clips yet.</li>'}</ul></div>`);
  let rate = 2; $$('#crate button').forEach(b => b.onclick = () => { rate = +b.dataset.r; $$('#crate button').forEach(x => x.classList.toggle('on', x === b)); });
  $$('#ctags .chip').forEach(b => b.onclick = () => b.classList.toggle('on'));
  $('#cadd').onclick = async () => {
    await DB.put({ id: DB.uid('clip_'), type: 'clip', clipName: $('#cn').value.trim(), when: $('#cw').value, pinId: '', huntId: $('#ch').value, camera: $('#cc').value.trim(), card: $('#cd').value, tags: $$('#ctags .chip.on').map(b => b.textContent).join(', '), desc: $('#cdesc').value.trim(), rating: rate, used: false });
    toast('Clip saved'); Views.film('clips', params);
  };
  $$('[data-used]').forEach(c => c.onchange = async () => { const x = clips.find(i => i.id === c.dataset.used); x.used = c.checked; await DB.put(x); });
  $$('[data-rm]').forEach(b => b.onclick = async e => { e.preventDefault(); if (confirm('Delete clip note?')) { await DB.del(b.dataset.rm); Views.film('clips', params); } });
  $('#csv').onclick = () => {
    const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const rows = [['clip', 'when', 'hunt', 'camera', 'card', 'type', 'rating', 'used', 'notes']].concat(clips.map(c => [c.clipName, c.when, hn(c.huntId), c.camera, c.card, c.tags, c.rating, c.used ? 'yes' : '', c.desc]));
    download('swsf-clip-log.csv', rows.map(r => r.map(q).join(',')).join('\n'), 'text/csv');
  };
};

/* ================= MEAT & PACK-OUT ================= */
const CHECKLISTS = {
  'Game bags & kit (pack before you go)': ['Breathable game bags: elk 5–6 (4 quarters + loose meat/backstraps), deer 3–4', 'Spare game bag for heart/liver if keeping', 'Sharp knife + replaceable blades / sharpener', 'Bone saw (if quartering bone-in or taking the skull/antlers where required)', 'Nitrile or long gloves', 'Paracord (30–50 ft) for hanging meat & tying legs', 'Contractor bag or tarp to lay meat on (keep it off the ground and clean)', 'Headlamp + spare batteries', 'Tag, pen/zip ties, and your state’s evidence-of-sex rules', 'Pack frame that can carry meat (meat shelf/load sling)', 'Water + calories for multiple pack trips'],
  'Elk – gutless quartering': ['Tag the animal first (follow your state rules)', 'Photos & filming done; position animal on its side, uphill side up', 'Cut hide down the back from neck to tail; skin the top side down to the belly', 'Remove front quarter: lift leg, cut behind shoulder blade (no joint to cut) – bag it', 'Remove hindquarter: cut around the pelvis, find the ball joint, pop it, cut free – bag it', 'Backstrap: cut along the spine and along the ribs, peel it off – bag it', 'Neck meat & rib meat (trim between ribs) – bag it', 'Tenderloin: cut a small window behind the last rib to reach it without gutting', 'Roll animal, repeat on second side', 'Head/antlers & cape if keeping; leave evidence of sex attached if your state requires it', 'Hang bags in shade with airflow, off the ground; spread them apart to cool', 'Mark the kill site and meat cache so you can find them again'],
  'Mule deer – gutless quartering': ['Tag the animal first (follow your state rules)', 'Photos & filming done', 'Skin the top side from the spine down', 'Front shoulder off (cut behind blade) – bag', 'Hindquarter: pop ball joint, cut free – bag', 'Backstrap and neck/rib meat – bag', 'Tenderloin through window behind last rib', 'Flip and repeat', 'Most deer can come out in 1–2 trips: quarters on the frame, or bone out to save weight', 'Leave evidence of sex attached if required', 'Hang or cool meat in shade with airflow, off the ground']
};
Views.meat = async (sub = 'timer') => {
  const tabs = `<div class="segs" style="margin-bottom:8px">${[['timer', 'Meat-care timer'], ['check', 'Checklists'], ['pack', 'Pack planner']].map(([k, n]) => `<button class="${sub === k ? 'on' : ''}" onclick="location.hash='#/meat/${k}'">${n}</button>`).join('')}</div>`;
  if (sub === 'check') return Views.meatCheck(tabs);
  if (sub === 'pack') return Views.pack(tabs);
  const t = (await DB.setting('meatTimer')) || {};
  render(`<h1>Meat & pack-out</h1>${tabs}
  <div class="card ${t.start ? 'hl' : ''}"><h2>Meat-care timer</h2>
  <div class="row"><div><label>Animal down at</label><input type="datetime-local" id="mt_s" value="${t.start ? new Date(t.start - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : ''}"></div><div><label>Air temp °F</label><input id="mt_t" inputmode="decimal" value="${esc(t.tempF ?? '')}" placeholder="e.g. 55"></div></div>
  <div class="row" style="margin-top:8px"><button class="primary" id="mt_go">${t.start ? 'Update' : 'Start – animal down now'}</button>${t.start ? '<button id="mt_ice">Meat is on ice / ≤40°F</button><button class="sm" id="mt_clr">Reset</button>' : ''}</div>
  <div id="mt_out" style="margin-top:12px"></div></div>
  <div class="card"><h3>About these numbers</h3><p class="small">The 40°F–140°F “Danger Zone” and the 2-hour / 1-hour (above 90°F) limits come from <a href="https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/danger-zone-40f-140f" target="_blank" rel="noopener">USDA Food Safety and Inspection Service – “Danger Zone” (40°F–140°F)</a>. That guidance is for food out of refrigeration; a big-game carcass holds body heat in thick muscle for hours, so treat these as the most conservative reference, not a promise that meat is safe or spoiled. Cool meat as fast as you can, keep it clean and dry, and when in doubt, throw it out. Check your state wildlife agency’s field-care and wanton-waste rules.</p></div>`);
  const out = $('#mt_out');
  const draw = () => {
    if (!t.start) { out.innerHTML = '<p class="mute">Start the timer when the animal is down. Enter the current air temperature to get guidance.</p>' + guidance(+t.tempF); return; }
    const end = t.iced || Date.now(), mins = (end - t.start) / 6e4, temp = +t.tempF;
    const limit = isFinite(temp) && t.tempF !== '' ? (temp > 90 ? 60 : temp > 40 ? 120 : null) : 120;
    const left = limit != null ? limit - mins : null;
    const cls = t.iced ? 'ok' : left == null ? 'ok' : left < 0 ? 'bad' : left < 30 ? 'warn' : 'ok';
    out.innerHTML = `<div class="spread"><div><div class="mute small">${t.iced ? 'Time until on ice' : 'Elapsed since down'}</div><div class="big timer">${Math.floor(mins / 60)}h ${String(Math.floor(mins % 60)).padStart(2, '0')}m</div></div><span class="badge ${cls}">${t.iced ? 'On ice ✓' : left == null ? 'Cold air – keep cooling' : left < 0 ? 'Past USDA reference' : Math.round(left) + ' min to USDA ref.'}</span></div>` + guidance(temp, mins, t.iced);
  };
  draw(); clearInterval(window._mt); window._mt = setInterval(() => { if (location.hash.startsWith('#/meat') && !location.hash.includes('/check') && !location.hash.includes('/pack')) draw(); else clearInterval(window._mt); }, 15000);
  $('#mt_go').onclick = async () => { const v = $('#mt_s').value; t.start = v ? new Date(v).getTime() : Date.now(); t.tempF = $('#mt_t').value; delete t.iced; await DB.setting('meatTimer', t); if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); Views.meat('timer'); };
  if ($('#mt_ice')) $('#mt_ice').onclick = async () => { t.iced = Date.now(); await DB.setting('meatTimer', t); Views.meat('timer'); };
  if ($('#mt_clr')) $('#mt_clr').onclick = async () => { await DB.setting('meatTimer', {}); Views.meat('timer'); };
};
function guidance(temp, mins = 0, iced) {
  if (iced) return '<div class="note blue">Meat is cold. Keep it at or below 40°F, dry, and clean until processing. Drain cooler water so meat doesn’t sit in it.</div>';
  if (!isFinite(temp)) return '<div class="note">Enter air temperature for guidance. Until then, assume warm conditions: skin, quarter and bag right away, and get meat cold as soon as possible.</div>';
  let h = '';
  if (temp > 90) h = `<div class="note red"><b>Hot (above 90°F).</b> USDA reference: perishable food shouldn’t sit out more than <b>1 hour</b> at these temps. Get hide off and meat off the bone now, into breathable bags in deep shade, and onto ice or into a cooler immediately. Plan the pack-out before you shoot in heat like this.</div>`;
  else if (temp > 40) h = `<div class="note"><b>Danger-zone air (41–90°F).</b> USDA reference: no more than <b>2 hours</b> out of refrigeration. A carcass won’t cool itself in this air. Skin and quarter quickly, open up thick muscle (or bone out), hang bags in shade with airflow off the ground, and get meat on ice or into a ≤40°F cooler the same day – sooner the warmer it is. Midday warm-ups count.</div>`;
  else h = `<div class="note blue"><b>Cold air (40°F or below).</b> Air helps, but the core of big muscle (elk hindquarters) can stay warm for hours, so still skin, quarter and hang in shade with airflow right away. Keep bags dry and off the ground, protect from sun and afternoon warm-ups, and watch for birds/bears.</div>`;
  const steps = [['Skin & quarter (or bone out)', 60], ['Meat bagged & hanging in shade/airflow', 90], ['Meat on ice / ≤40°F', temp > 90 ? 60 : 120]];
  h += `<ul class="list small">${steps.map(([s, m]) => `<li class="spread"><span>${s}</span><span class="badge ${mins > m ? 'warn' : ''}">target ≤ ${m} min${mins > m ? ' – overdue' : ''}</span></li>`).join('')}</ul><p class="mute small">Targets are conservative app guidance derived from the USDA 2h/1h reference, not legal or medical advice.</p>`;
  return h;
}
Views.meatCheck = async tabs => {
  const st = (await DB.setting('checklists')) || {};
  render(`<h1>Meat & pack-out</h1>${tabs}${Object.entries(CHECKLISTS).map(([name, items]) => { const s = st[name] || []; return `<div class="card"><div class="spread"><h2>${esc(name)}</h2><span class="badge">${s.filter(Boolean).length}/${items.length}</span></div>${items.map((it, i) => `<label class="check ${s[i] ? 'done' : ''}"><input type="checkbox" data-l="${esc(name)}" data-i="${i}" ${s[i] ? 'checked' : ''}><span>${esc(it)}</span></label>`).join('')}<button class="sm" data-reset="${esc(name)}" style="margin-top:8px">Reset</button></div>`; }).join('')}
  <p class="mute small">General field-care steps. Follow your state’s tagging, evidence-of-sex and wanton-waste laws (e.g. CPW in Colorado, WGFD in Wyoming).</p>`);
  $$('input[data-l]').forEach(c => c.onchange = async () => { (st[c.dataset.l] = st[c.dataset.l] || [])[+c.dataset.i] = c.checked; await DB.setting('checklists', st); c.closest('.check').classList.toggle('done', c.checked); });
  $$('[data-reset]').forEach(b => b.onclick = async () => { st[b.dataset.reset] = []; await DB.setting('checklists', st); Views.meat('check'); });
};
const MEAT_EST = { 'Elk – bull': { bone: 300, boned: 225 }, 'Elk – cow': { bone: 240, boned: 175 }, 'Mule deer – buck': { bone: 105, boned: 70 }, 'Mule deer – doe': { bone: 80, boned: 52 }, 'Whitetail': { bone: 75, boned: 50 }, 'Custom': { bone: 0, boned: 0 } };
Views.pack = async tabs => {
  const s = Object.assign({ animal: 'Elk – bull', boned: true, meat: '', head: 30, body: 190, maxPct: 30, base: 12, people: 1, miles: 2 }, (await DB.setting('pack')) || {});
  render(`<h1>Meat & pack-out</h1>${tabs}<div class="card"><h2>Pack-out planner</h2><a class="btn sm gfull" style="margin:0 0 8px" href="#/community">Plan your gear in Pack Weight ›</a>
  <label>Animal</label><select id="pa">${Object.keys(MEAT_EST).map(k => `<option ${k === s.animal ? 'selected' : ''}>${k}</option>`).join('')}</select>
  <label class="opt"><input type="checkbox" id="pb" ${s.boned ? 'checked' : ''}><span class="grow">Boned out (lighter) – uncheck for bone-in quarters</span></label>
  <div class="row"><div><label>Meat lb (override)</label><input id="pm" inputmode="decimal" value="${esc(s.meat)}" placeholder="auto"></div><div><label>Head/antlers/cape lb</label><input id="ph" inputmode="decimal" value="${s.head}"></div></div>
  <div class="row"><div><label>Your body weight lb</label><input id="pw" inputmode="decimal" value="${s.body}"></div><div><label>Max load % of body wt</label><input id="pp" inputmode="decimal" value="${s.maxPct}"></div></div>
  <div class="row"><div><label>Pack + gear lb</label><input id="pg" inputmode="decimal" value="${s.base}"></div><div><label>People packing</label><input id="pn" inputmode="numeric" value="${s.people}"></div><div><label>Miles one way</label><input id="pd" inputmode="decimal" value="${s.miles}"></div></div>
  <div id="pout" style="margin-top:12px"></div></div>
  <div class="card small mute">Meat weights are rough averages for a mature animal – weigh your own and adjust. The max-load % is your call: many backpacking guides suggest keeping loads to a fraction of body weight, and heavy loads on steep ground raise injury risk. Splitting into more trips is always safer.</div>`);
  const calc = async () => {
    Object.assign(s, { animal: $('#pa').value, boned: $('#pb').checked, meat: $('#pm').value, head: +$('#ph').value || 0, body: +$('#pw').value || 0, maxPct: +$('#pp').value || 0, base: +$('#pg').value || 0, people: Math.max(1, +$('#pn').value || 1), miles: +$('#pd').value || 0 });
    await DB.setting('pack', s);
    const est = MEAT_EST[s.animal], meat = s.meat !== '' ? +s.meat : (s.boned ? est.boned : est.bone), total = meat + s.head;
    const max = s.body * s.maxPct / 100, cap = Math.max(0, max - s.base);
    const loads = cap > 0 ? Math.ceil(total / (cap * s.people)) : Infinity;
    const perTrip = loads === Infinity ? 0 : total / (loads * s.people);
    out.innerHTML = cap <= 0 ? '<div class="note red">Max load is below your pack weight – raise the % or lighten the pack.</div>' :
      `<div class="row"><div><div class="big">${Math.round(total)} lb</div><div class="mute small">to haul (${Math.round(meat)} meat + ${s.head} head)</div></div><div><div class="big" style="color:var(--brand)">${loads}</div><div class="mute small">trip${loads > 1 ? 's' : ''} each × ${s.people} ${s.people > 1 ? 'people' : 'person'}</div></div></div>
      <p>Each load ≈ <b>${Math.round(perTrip)} lb</b> of meat/head + ${s.base} lb pack = <b>${Math.round(perTrip + s.base)} lb</b> on your back (max ${Math.round(max)}).</p>
      <p class="mute small">${s.miles ? `≈ ${(loads * s.miles * 2 - s.miles).toFixed(1)} miles of walking each (loaded out, empty back in). ` : ''}Bone-in elk quarters often weigh 40–80 lb each – one per trip is a common plan.</p>`;
  };
  const out = $('#pout'); $$('#view input, #view select').forEach(i => i.oninput = i.onchange = calc); calc();
};

/* ================= COMMUNITY + DATA ================= */
Views.community = () => render(`<div class="segs" style="margin-bottom:8px"><button onclick="location.hash='#/community'">Pack Weight</button><button class="on">Community</button></div><div class="hero card hl"><img src="design/icons/icon-512.png" alt="SWSF logo"><div><h1>Camp</h1><p>Coming soon.</p></div></div>
  <div class="card"><p>A place for DIY public-land hunters to share honest gear reviews and trip reports, by <b>Stay Wild Stay Free Outdoors</b>.</p><p class="mute">This needs accounts and a server, so it isn’t built yet. Everything else in the app works with no account and keeps your data on your phone.</p>
  <a class="btn primary" href="https://www.youtube.com/@staywildstayfreeoutdoors" target="_blank" rel="noopener">Watch full hunts on YouTube</a></div>`);

Views.data = async () => {
  const items = await DB.all(), cnt = t => items.filter(i => i.type === t).length;
  const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
  const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false;
  const light = document.documentElement.dataset.theme === 'light';
  render(`<h1>Backup & help</h1>
  <div class="card"><h2>Display</h2><label class="check"><input type="checkbox" id="daylight" ${light ? 'checked' : ''}> Daylight theme (high contrast for bright sun)</label><p class="mute small">Dark is the default and easiest on night vision.</p></div>
  <div class="card"><h2>Your data</h2><p class="small">${cnt('hunt')} hunts · ${cnt('clip')} clips · ${cnt('gear')} batteries/cards · ${cnt('packlist')} pack lists · ${(await DB.allPhotos()).length} photos${est ? ` · using ${(est.usage / 1048576).toFixed(1)} MB` : ''}</p>
  <p class="small">${persisted ? '✅ Storage is marked persistent.' : '⚠️ The browser may clear site data if the phone runs low on space. Back up often.'}</p>
  <div class="row"><button class="primary" id="exp">⇩ Export backup (JSON)</button><button id="imp">⇧ Import backup</button></div>
  ${!persisted ? '<button class="sm" id="persist" style="margin-top:8px">Ask browser to keep my data</button>' : ''}
  <p class="mute small">Backups contain your hunt data and photos. Keep them private – don’t post the file.</p></div>
  <div class="card"><h2>Install on your phone</h2><p class="small"><b>iPhone (Safari):</b> Share button → <i>Add to Home Screen</i>. <b>Android (Chrome):</b> ⋮ menu → <i>Install app</i> / <i>Add to Home screen</i>. After the first load the app opens offline.</p></div>
  <div class="card"><h2>Danger zone</h2><button class="danger" id="wipe">Erase all data on this phone</button></div>
  <p class="mute small" style="text-align:center">SWSF Hunt Journal v1 · Stay Wild Stay Free Outdoors</p>`);
  $('#daylight').onchange = e => { const on = e.target.checked; if (on) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme; try { localStorage.setItem('swsf-theme', on ? 'light' : 'dark'); } catch { } DB.setting('theme', on ? 'light' : 'dark'); document.querySelector('meta[name=theme-color]').content = on ? '#F4EEE4' : '#12151A'; };
  $('#exp').onclick = async () => { const j = await Backup.exportAll(); download(`swsf-hunt-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(j)); toast('Backup downloaded'); };
  $('#imp').onclick = () => $('#backupInput').click();
  if ($('#persist')) $('#persist').onclick = async () => { const ok = await navigator.storage.persist(); toast(ok ? 'Data will be kept' : 'Browser said no – install to home screen and try again'); Views.data(); };
  $('#wipe').onclick = async () => { if (confirm('Erase ALL hunts, notes, photos and settings on this phone?') && confirm('Really? Export a backup first if unsure.')) { await DB.clear(); toast('Erased'); Views.data(); } };
};
