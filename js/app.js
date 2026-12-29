/* Router + backup import wiring + offline service worker. */
(function () {
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '') || 'draws';
    const [path, qs] = h.split('?'); const parts = path.split('/');
    return { parts, params: Object.fromEntries(new URLSearchParams(qs || '')) };
  }
  async function route() {
    const { parts, params } = parseHash(); const top = parts[0];
    const tab = { hunt: 'film' }[top] || top;
    document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
    try {
      switch (top) {
        case 'film': return await Views.film(parts[1] || 'hunts', params);
        case 'hunt': return await Views.hunt(parts[1]);
        case 'meat': return await Views.meat(parts[1] || 'timer');
        case 'pods': return await Views.pods(parts[1] || 'library', params);
        case 'score': return await Views.score(parts[1], { ...params, sub: parts[2] });
        case 'draws': return await Views.draws(parts[1] || 'home', params);
        case 'codes': return Views.codes();
        case 'community': return parts[1] === 'feed' ? Views.community() : await Views.packweight(parts[1]);
        case 'data': return await Views.data();
        default: location.replace('#/draws');
      }
    } catch (e) { console.error(e); document.getElementById('view').innerHTML = `<div class="note red">Something went wrong: ${esc(e.message)}</div>`; }
  }
  window.addEventListener('hashchange', route);

  document.getElementById('backupInput').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const json = JSON.parse(await f.text());
      const replace = confirm('Replace everything on this phone with the backup?\n\nOK = replace all · Cancel = merge (keeps newer edits)');
      const r = await Backup.importAll(json, replace ? 'replace' : 'merge');
      toast(`Backup restored: ${r.added} added, ${r.updated} updated, ${r.photos} photos`, 5000);
      route();
    } catch (err) { toast('Import failed: ' + err.message, 5000); }
  });

  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(e => console.warn('SW', e));
  route();
  setTimeout(() => Draws.checkReminders(), 1500);
})();
