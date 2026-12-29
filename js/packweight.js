/* Pack Weight planner. Each list is one IndexedDB item (type 'packlist'), so backup/restore includes it. */
const PackWeight = (() => {
  const WATER_LB_PER_L = 2.2;
  const STARTER = [
    ['Pack & Accessories', 'pack', ['Backpack', 'Pack pouch']],
    ['Shelter & Sleep System', 'pack', ['Tent or shelter', 'Stakes', 'Sleeping bag or quilt', 'Sleeping pad', 'Pillow']],
    ['Cooking & Drinking', 'pack', ['Stove', 'Pot', 'Utensil', 'Water filter', 'Water bottle']],
    ['Electronics', 'pack', ['Headlamp', 'Power bank', 'Satellite communicator', 'Charging cable']],
    ['Personal Care & Essentials', 'pack', ['First aid kit', 'Fire starter', 'Toothbrush & paste', 'Hygiene kit', 'Repair kit', 'Cordage']],
    ['Hunting Gear (Kill Kit, Optics, Weapon-Related)', 'pack', ['Tags & license', 'Knife', 'Game bags', 'Calls', 'Spotting scope', 'Tripod', 'Ammunition']],
    ['Essential Clothing in Pack', 'pack', ['Extra socks', 'Extra underwear', 'Midlayer', 'Insulated jacket', 'Beanie']],
    ['Weather-Dependent Clothing in Pack', 'pack', ['Rain jacket', 'Rain pants', 'Base layer top', 'Base layer bottom', 'Gloves']],
    ['Clothing Worn, Not Packed', 'worn', ['Boots', 'Pants', 'Shirt', 'Hat']],
    ['Weapon & Optics — Worn or Carried, Not Packed', 'worn', ['Rifle or bow', 'Binoculars', 'Rangefinder']],
    ['Extra/Backup Gear at Vehicle or Trailhead', 'truck', ['Extra ammunition', 'Tools', 'Backup boots']],
    ['Post-Hunt Items at Vehicle', 'truck', ['Change of clothes', 'Towel', 'Food & drinks']],
  ];
  const TASKS = ['Download offline maps', 'Test communications', 'Leave a trip plan with someone', 'Check the weather'];
  const item = (name = '', worn = false) => ({ id: DB.uid('pi_'), name, w: '', unit: 'oz', qty: 1, include: true, packed: false, worn });
  const make = (name, blank) => ({ id: DB.uid('pk_'), type: 'packlist', name, days: 3, foodPerDay: 1.5, waterL: 2, fuel: '', fuelUnit: 'oz',
    cats: STARTER.map(([n, kind, items]) => ({ id: DB.uid('pc_'), name: n, kind, items: blank ? [] : items.map(x => item(x, kind === 'worn')) })),
    tasks: (blank ? [] : TASKS).map(t => ({ id: DB.uid('pt_'), text: t, done: false })), notes: [] });
  const num = v => { const n = parseFloat(v); return isFinite(n) && n > 0 ? n : 0; };
  const oz = (w, u) => num(w) * (u === 'lbs' ? 16 : 1);
  const itemOz = i => oz(i.w, i.unit) * num(i.qty);
  const counts = (c, i) => c.kind === 'pack' && i.include && !i.worn;
  const catLb = c => c.items.reduce((a, i) => a + (counts(c, i) ? itemOz(i) : 0), 0) / 16;
  const totals = L => {
    const base = L.cats.reduce((a, c) => a + catLb(c), 0), food = num(L.days) * num(L.foodPerDay), fuel = oz(L.fuel, L.fuelUnit) / 16, water = num(L.waterL) * WATER_LB_PER_L;
    const worn = L.cats.reduce((a, c) => a + c.items.reduce((b, i) => b + (i.include && i.worn ? itemOz(i) : 0), 0), 0) / 16;
    return { base, food, fuel, water, total: base + food + fuel + water, worn };
  };
  const f1 = n => (Math.round(n * 10) / 10).toFixed(1);
  const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  function csv(L) {
    const t = totals(L), R = [];
    R.push([L.name]);
    R.push(['Base Pack Weight', f1(t.base), 'lbs']);
    R.push(['Food', f1(t.food), 'lbs', num(L.days) + ' days x ' + num(L.foodPerDay) + ' lbs/day']);
    R.push(['Fuel', f1(t.fuel), 'lbs', num(L.fuel) + ' ' + L.fuelUnit]);
    R.push(['Water', f1(t.water), 'lbs', num(L.waterL) + ' L x 2.2 lbs/liter']);
    R.push(['Total Pack Weight', f1(t.total), 'lbs']);
    R.push([]);
    R.push(['Category', 'INCLUDE', 'PACKED', 'Item', 'Weight', 'Unit', 'Qty', 'Worn', 'Total (oz)', 'Counts in pack']);
    for (const c of L.cats) {
      for (const i of c.items) R.push([c.name, i.include ? 'TRUE' : 'FALSE', i.packed ? 'TRUE' : 'FALSE', i.name, i.w, i.unit, i.qty, i.worn ? 'TRUE' : 'FALSE', f1(itemOz(i)), counts(c, i) ? 'TRUE' : 'FALSE']);
      if (c.kind === 'pack') R.push([c.name + ' subtotal', '', '', '', f1(catLb(c)), 'lbs']);
    }
    R.push([]); R.push(['Pre-Trip Tasks', 'COMPLETED']); L.tasks.forEach(x => R.push([x.text, x.done ? 'TRUE' : 'FALSE']));
    R.push([]); R.push(['Misc Notes or Reminders', 'COMPLETED']); L.notes.forEach(x => R.push([x.text, x.done ? 'TRUE' : 'FALSE']));
    return R.map(r => r.map(cell).join(',')).join('\r\n');
  }
  return { make, item, totals, catLb, itemOz, f1, csv, num };
})();

Views.packweight = async (id) => {
  const P = PackWeight;
  let lists = (await DB.all('packlist')).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  if (!lists.length) { const L = await DB.put(P.make('My pack list')); lists = [L]; }
  const last = await DB.setting('packListCurrent');
  const L = lists.find(x => x.id === id) || lists.find(x => x.id === last) || lists[0];
  if (last !== L.id) await DB.setting('packListCurrent', L.id);
  let gone = false; const save = () => gone ? Promise.resolve() : DB.put(L);
  const saveSoon = debounce(save, 300);
  const open = new Set();
  const inp = (f, v, lab, step = 'any') => '<input type="number" inputmode="decimal" min="0" step="' + step + '" data-l="' + f + '" value="' + esc(v) + '" aria-label="' + lab + '" placeholder="0">';
  const campTabs = '<div class="segs" style="margin-bottom:8px"><button class="on">Pack Weight</button><button onclick="location.hash=\'#/community/feed\'">Community</button></div>';

  const row = (c, i) => {
    const k = c.id + ':' + i.id, ed = open.has(i.id);
    return '<div class="pw-row' + (i.include ? '' : ' off') + (i.packed ? ' done' : '') + '" data-i="' + k + '">' +
      '<label class="pw-cb"><input type="checkbox" data-f="include" ' + (i.include ? 'checked' : '') + ' aria-label="Include ' + esc(i.name) + '"></label>' +
      '<label class="pw-cb"><input type="checkbox" data-f="packed" ' + (i.packed ? 'checked' : '') + ' aria-label="Packed ' + esc(i.name) + '"></label>' +
      '<button type="button" class="pw-name" data-edit aria-expanded="' + ed + '">' + esc(i.name || 'New item') + (P.num(i.qty) !== 1 ? ' <small>×' + P.num(i.qty) + '</small>' : '') + (i.worn && c.kind === 'pack' ? ' <small class="pw-worn">worn</small>' : '') + '</button>' +
      '<input class="pw-w" type="number" inputmode="decimal" min="0" step="any" data-f="w" value="' + esc(i.w) + '" placeholder="—" aria-label="Weight of ' + esc(i.name) + '">' +
      '<button type="button" class="pw-u" data-unit aria-label="Switch unit">' + i.unit + '</button>' +
      (ed ? '<div class="pw-edit"><label>Item<input data-f="name" value="' + esc(i.name) + '"></label><div class="pw-eg"><label>Qty<input type="number" inputmode="numeric" min="0" step="1" data-f="qty" value="' + esc(i.qty) + '"></label>' +
        '<label>Move to<select data-move>' + L.cats.map(x => '<option value="' + x.id + '"' + (x.id === c.id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></label></div>' +
        '<label class="pw-chk"><input type="checkbox" data-f="worn" ' + (i.worn ? 'checked' : '') + '> Worn or carried (not in pack weight)</label>' +
        '<div class="pw-eb"><button type="button" data-del class="pw-del">Remove</button><button type="button" data-edit>Done</button></div></div>' : '') + '</div>';
  };
  const cat = c => '<section class="pw-cat" data-c="' + c.id + '"><div class="pw-row pw-h"><span class="pw-hl">INCLUDE</span><span class="pw-hl">PACKED</span><b class="pw-cn">' + esc(c.name) + '</b>' +
    (c.kind === 'pack' ? '<b class="pw-sub" data-sub>' + P.f1(P.catLb(c)) + '</b><span class="pw-hu">lbs</span>' : '<span class="pw-sub"></span><span></span>') + '</div>' +
    c.items.map(i => row(c, i)).join('') + '<button type="button" class="pw-add" data-add>+ Add item</button></section>';
  const checks = (key, title) => '<section class="pw-cat" data-ck="' + key + '"><div class="pw-row pw-h pw-t"><span class="pw-hl">COMPLETED</span><b class="pw-cn">' + title + '</b></div>' +
    L[key].map(x => '<div class="pw-row pw-t' + (x.done ? ' done' : '') + '" data-t="' + x.id + '"><label class="pw-cb"><input type="checkbox" data-td ' + (x.done ? 'checked' : '') + ' aria-label="Completed"></label><input class="pw-ti" data-tt value="' + esc(x.text) + '" placeholder="Add a note" aria-label="' + title + '"><button type="button" class="pw-x" data-tx aria-label="Remove">×</button></div>').join('') +
    '<button type="button" class="pw-add" data-tadd>+ Add</button></section>';

  const draw = () => {
    const y = window.scrollY, t = P.totals(L);
    const inPack = L.cats.filter(c => c.kind === 'pack'), outPack = L.cats.filter(c => c.kind !== 'pack');
    document.getElementById('view').innerHTML = campTabs +
      '<div class="pw-bar"><select id="pw-sel" aria-label="Pack list">' + lists.map(x => '<option value="' + x.id + '"' + (x.id === L.id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select><button id="pw-new">+ New</button></div>' +
      '<div class="pw-sheet">' +
      '<div class="pw-sum">' +
      '<div class="pw-s pw-base"><span>Base Pack Weight</span><b data-o="base">' + P.f1(t.base) + '</b><span>lbs</span></div>' +
      '<div class="pw-s"><span>Food</span><b data-o="food">' + P.f1(t.food) + '</b><span class="pw-note">lbs (1.5-2lbs/day)</span></div>' +
      '<div class="pw-s"><span>Fuel</span><b data-o="fuel">' + P.f1(t.fuel) + '</b><span class="pw-note">lbs</span></div>' +
      '<div class="pw-s"><span>Water</span><b data-o="water">' + P.f1(t.water) + '</b><span class="pw-note">lbs (2.2lbs/liter)</span></div>' +
      '<div class="pw-s pw-tot"><span>Total Pack Weight</span><b data-o="total">' + P.f1(t.total) + '</b><span>lbs</span></div></div>' +
      '<div class="pw-trip"><label>Trip days' + inp('days', L.days, 'Trip days', '1') + '</label><label>Food lbs/day' + inp('foodPerDay', L.foodPerDay, 'Food pounds per day') + '</label><label>Water liters' + inp('waterL', L.waterL, 'Water liters') + '</label>' +
      '<label>Fuel<span class="pw-fuel">' + inp('fuel', L.fuel, 'Fuel weight') + '<button type="button" id="pw-fu" aria-label="Switch fuel unit">' + L.fuelUnit + '</button></span></label></div>' +
      '<div class="pw-banner">SWSF Pack Weight · Weigh your gear and fill in each weight. Tap an item name to edit it, set quantity or mark it worn.</div>' +
      '<div class="pw-prog" id="pw-prog"></div>' +
      '<div class="pw-grid">' + inPack.map(cat).join('') + '</div>' +
      '<div class="pw-out">NOT IN PACK...</div>' +
      '<div class="pw-grid">' + outPack.map(cat).join('') + checks('tasks', 'Pre-Trip Tasks') + checks('notes', 'Misc Notes or Reminders') + '</div></div>' +
      '<div class="dacts"><button class="primary" id="pw-csv">Export CSV</button><button id="pw-reset">Uncheck packed</button></div>' +
      '<div class="dacts sm3"><button class="sm" id="pw-ren">Rename</button><button class="sm" id="pw-dup">Duplicate</button><button class="sm danger" id="pw-del">Delete</button></div>' +
      '<p class="mute small">Starter items are a generic checklist with blank weights. Tap oz or lbs to switch units. Saved on this phone and included in backups.</p>';
    window.scrollTo(0, y); refresh(); bind();
  };
  const refresh = () => {
    const t = P.totals(L);
    $$('[data-o]').forEach(e => e.textContent = P.f1(t[e.dataset.o]));
    L.cats.forEach(c => { const e = $('[data-c="' + c.id + '"] [data-sub]'); if (e) e.textContent = P.f1(P.catLb(c)); });
    const inc = L.cats.flatMap(c => c.items.filter(i => i.include));
    const missing = L.cats.filter(c => c.kind === 'pack').flatMap(c => c.items).filter(i => i.include && !i.worn && i.w === '').length;
    $('#pw-prog').textContent = inc.filter(i => i.packed).length + ' of ' + inc.length + ' packed' + (missing ? ' · ' + missing + ' item' + (missing > 1 ? 's' : '') + ' need a weight' : '') + (t.worn ? ' · worn ' + P.f1(t.worn) + ' lbs (not counted)' : '');
  };
  const redraw = async () => { await save(); draw(); };
  function bind() {
    $$('[data-l]').forEach(e => e.oninput = () => { L[e.dataset.l] = e.value; refresh(); saveSoon(); });
    $('#pw-fu').onclick = () => { const to = L.fuelUnit === 'oz' ? 'lbs' : 'oz'; if (L.fuel !== '') L.fuel = String(+(to === 'lbs' ? P.num(L.fuel) / 16 : P.num(L.fuel) * 16).toFixed(2)); L.fuelUnit = to; redraw(); };
    $$('[data-c]').forEach(sec => {
      const c = L.cats.find(x => x.id === sec.dataset.c);
      sec.querySelector('[data-add]').onclick = async () => { const i = P.item('', c.kind === 'worn'); c.items.push(i); open.add(i.id); await redraw(); $('[data-i="' + c.id + ':' + i.id + '"] [data-f="name"]')?.focus(); };
      $$('[data-i]', sec).forEach(r => {
        const i = c.items.find(x => c.id + ':' + x.id === r.dataset.i);
        $$('[data-f]', r).forEach(e => {
          const f = e.dataset.f;
          if (e.type === 'checkbox') e.onchange = () => { i[f] = e.checked; if (f === 'worn') return redraw(); r.classList.toggle('off', !i.include); r.classList.toggle('done', i.packed); refresh(); save(); };
          else e.oninput = () => { i[f] = e.value; if (f === 'name' || f === 'qty') r.querySelector('.pw-name').innerHTML = esc(i.name || 'New item') + (P.num(i.qty) !== 1 ? ' <small>×' + P.num(i.qty) + '</small>' : '') + (i.worn && c.kind === 'pack' ? ' <small class="pw-worn">worn</small>' : ''); refresh(); saveSoon(); };
        });
        $$('[data-edit]', r).forEach(b => b.onclick = () => { open.has(i.id) ? open.delete(i.id) : open.add(i.id); redraw(); });
        r.querySelector('[data-unit]').onclick = () => { const to = i.unit === 'oz' ? 'lbs' : 'oz'; if (i.w !== '') i.w = String(+(to === 'lbs' ? P.num(i.w) / 16 : P.num(i.w) * 16).toFixed(2)); i.unit = to; redraw(); };
        const del = r.querySelector('[data-del]'); if (del) del.onclick = () => { c.items = c.items.filter(x => x !== i); open.delete(i.id); redraw(); toast('Removed'); };
        const mv = r.querySelector('[data-move]'); if (mv) mv.onchange = () => { const to = L.cats.find(x => x.id === mv.value); c.items = c.items.filter(x => x !== i); if (to.kind === 'worn') i.worn = true; else if (c.kind === 'worn') i.worn = false; to.items.push(i); redraw(); };
      });
    });
    $$('[data-ck]').forEach(sec => {
      const key = sec.dataset.ck;
      sec.querySelector('[data-tadd]').onclick = async () => { const x = { id: DB.uid('pt_'), text: '', done: false }; L[key].push(x); await redraw(); $('[data-t="' + x.id + '"] [data-tt]')?.focus(); };
      $$('[data-t]', sec).forEach(r => { const x = L[key].find(y => y.id === r.dataset.t);
        r.querySelector('[data-td]').onchange = e => { x.done = e.target.checked; r.classList.toggle('done', x.done); save(); };
        r.querySelector('[data-tt]').oninput = e => { x.text = e.target.value; saveSoon(); };
        r.querySelector('[data-tx]').onclick = () => { L[key] = L[key].filter(y => y !== x); redraw(); }; });
    });
    $('#pw-sel').onchange = async e => { await save(); location.hash = '#/community/' + e.target.value; };
    $('#pw-new').onclick = async () => { const n = prompt('Name for the new pack list', 'New pack list'); if (n === null) return; await save(); const blank = !confirm('Start with the generic starter checklist?\n\nOK = starter checklist · Cancel = empty list'); const x = await DB.put(P.make(n.trim() || 'New pack list', blank)); location.hash = '#/community/' + x.id; };
    $('#pw-ren').onclick = () => { const n = prompt('Rename pack list', L.name); if (n && n.trim()) { L.name = n.trim(); redraw(); } };
    $('#pw-dup').onclick = async () => { await save(); const x = JSON.parse(JSON.stringify(L)); x.id = DB.uid('pk_'); x.name = L.name + ' copy'; delete x.createdAt; await DB.put(x); location.hash = '#/community/' + x.id; toast('Duplicated'); };
    $('#pw-del').onclick = async () => { if (!confirm('Delete “' + L.name + '”?')) return; gone = true; await DB.del(L.id); await DB.setting('packListCurrent', ''); if (location.hash === '#/community') Views.packweight(); else location.hash = '#/community'; };
    $('#pw-reset').onclick = () => { L.cats.forEach(c => c.items.forEach(i => i.packed = false)); redraw(); toast('Packed checkboxes cleared'); };
    $('#pw-csv').onclick = async () => { await save(); download((L.name.replace(/[^\w-]+/g, '-') || 'pack-list') + '.csv', P.csv(L), 'text/csv'); toast('CSV exported'); };
  }
  draw(); window.scrollTo(0, 0);
  const flush = () => save();
  window.addEventListener('pagehide', flush);
  window.addEventListener('hashchange', () => { window.removeEventListener('pagehide', flush); flush(); }, { once: true });
};
