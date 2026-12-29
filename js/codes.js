/* Gear Codes. Edit the partner list here. See UPDATING.md. */
const GEAR_CODES = [
  { brand: 'Scent Armor', code: 'JT10', label: 'JT10 for 10% off' },
  { brand: 'Reverent Outdoor', code: 'JEREMIAH15', discount: '15% off', url: 'https://reverentoutdoor.com' },
  { brand: 'GardePro', code: 'Swsfoutdoors15', discount: '15% off', url: 'https://gardepro.com/Swsfoutdoors' },
  { brand: 'SOTHING', code: 'STAYWILD10', discount: '10% off', url: 'https://www.awin1.com/cread.php?awinmid=131820&awinaffid=3150560' },
  { brand: 'WOSPORTS', code: 'AWOSPORTS', discount: '20% off', url: 'https://www.awin1.com/cread.php?awinmid=121458&awinaffid=3150560' },
  { brand: 'HUNT Repellent', code: 'JEREMIAH10', discount: '10% off', url: 'https://www.huntrepellent.com/JEREMIAH10' },
  { brand: 'ZOLEO', url: 'https://roadpostinc.pxf.io/c/8239054/4163694/60738' },
];
const GEAR_DISCLOSURE = 'Affiliate disclosure: Stay Wild Stay Free Outdoors may earn a commission when you shop through these codes and links, at no extra cost to you.';

async function copyText(t) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); return true; } } catch (e) { }
  const ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length);
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) { }
  ta.remove(); return ok;
}

Views.codes = () => {
  render('<h1>Gear Codes</h1><p class="mute dhint">Tap Copy, then paste the code at checkout.</p>' +
    GEAR_CODES.map((p, i) => '<section class="card gcode"><div class="spread"><h2>' + esc(p.brand) + '</h2>' + (p.discount && !p.label ? '<span class="badge ok">' + esc(p.discount) + '</span>' : '') + '</div>' +
      (p.code ? '<div class="gcode-val">' + esc(p.label || p.code) + '</div>' : '<div class="mute">Shop through the link below.</div>') +
      '<div class="dacts">' + (p.code ? '<button class="primary" data-copy="' + i + '" aria-label="Copy ' + esc(p.brand) + ' code">Copy code</button>' : '') +
      (p.url ? '<a class="btn' + (p.code ? '' : ' primary') + '" aria-label="Shop ' + esc(p.brand) + '" href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer sponsored">Shop ' + esc(p.brand) + ' ↗</a>' : '') + '</div></section>').join('') +
    '<p class="mute small">' + esc(GEAR_DISCLOSURE) + '</p>');
  $$('[data-copy]').forEach(b => b.onclick = async () => {
    const p = GEAR_CODES[+b.dataset.copy];
    if (await copyText(p.code)) { b.textContent = 'Copied ✓'; b.classList.add('copied'); toast('Copied'); clearTimeout(b._t); b._t = setTimeout(() => { b.textContent = 'Copy code'; b.classList.remove('copied'); }, 1800); }
    else toast('Couldn’t copy. Press and hold the code to copy it.');
  });
};
