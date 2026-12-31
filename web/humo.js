// Prueba rápida de la página armada, sin red: se sirve el archivo y la API se simula.
const fs = require('fs');
const { chromium } = require('/opt/stormz/node_modules/playwright-core');
(async () => {
  const html = fs.readFileSync('/var/lib/stormz-web/.prueba.html', 'utf8');
  const b = await chromium.launch({ executablePath: '/opt/google/chrome/chrome' });
  const p = await b.newPage({ viewport: { width: 1400, height: 850 } });
  const errores = [];
  p.on('pageerror', e => errores.push(e.message));
  await p.addInitScript(() => localStorage.setItem('stz-sin-intro', '1'));
  await p.route('**/*', r => {
    const u = r.request().url();
    const json = o => r.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
    if (u === 'http://stormz.prueba/') return r.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    if (u.includes('datos.json')) return json({ chats: [], juegos: [{ id: 1, nombre: 'Prueba', grupo: null, lugar: 1 }] });
    if (u.includes('api/estado')) return json({ activas: [], hechas: [], agentes: [], uso: {}, ofertas: [], carpeta: '/x', ahora: Date.now() / 1000 });
    return json({ error: 'prueba' });
  });
  await p.goto('http://stormz.prueba/');
  for (const h of ['', '#/roblox', '#/roblox/g1', '#/minecraft', '#/claude', '#/agenda']) {
    await p.evaluate(x => { location.hash = x; }, h);
    await p.waitForTimeout(500);
    const bien = await p.evaluate(() => document.querySelector('#raiz').innerText.trim().length > 20 && !!document.querySelector('#lado form textarea'));
    if (!bien) errores.push('pantalla vacía o sin chat en ' + (h || 'inicio'));
  }
  await b.close();
  if (errores.length) { console.log(errores.slice(0, 3).join(' | ')); process.exit(1); }
})().catch(e => { console.log(e.message.slice(0, 300)); process.exit(1); });
