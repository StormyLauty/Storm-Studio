/* Campanita, avisos y modo fiesta. Un solo archivo para la web, la app de Windows y el iPhone. */
const Notis = (() => {
  // dentro de la app de Windows la campanita es la de la ventana, no la de cada pestaña web
  const enApp = location.protocol.startsWith('http') && /Electron/.test(navigator.userAgent);
  const e = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lee = k => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch (x) { return []; } };
  const guarda = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v.slice(-200))); } catch (x) { /* sin memoria */ } };
  const hace = s => { const m = Math.max(0, Math.round((Date.now() / 1000 - s) / 60)); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.floor(m / 60)} h` : `hace ${Math.floor(m / 1440)} d`; };
  const quieto = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- modo fiesta: 20 segundos, más grande cuanto mayor el logro ---------- */
  let fiestaViva = null;
  function fiesta(nivel, titulo, texto, ms = 20000) {
    if (fiestaViva) fiestaViva();
    const capa = document.createElement('div');
    capa.className = 'fiesta n' + nivel;
    capa.innerHTML = `<canvas></canvas><div class="fiesta-cartel"><small>${nivel === 3 ? 'LOGRO ÉPICO' : nivel === 2 ? 'GRAN LOGRO' : 'LOGRO'}</small><b>${e(titulo)}</b><span>${e(texto)}</span></div><button type="button" aria-label="Cerrar la fiesta">×</button>`;
    document.body.append(capa);
    const lienzo = capa.querySelector('canvas'), g = lienzo.getContext('2d');
    const talla = () => { lienzo.width = innerWidth; lienzo.height = innerHeight; };
    talla();
    addEventListener('resize', talla);
    const tono = () => ['#ff4d8d', '#9d7bff', '#3ea6ff', '#45e39c', '#ffd54a'][Math.random() * 5 | 0];
    const papel = () => ({ x: Math.random() * lienzo.width, y: -20 - Math.random() * lienzo.height * .5, vx: Math.random() * 3 - 1.5, vy: 2 + Math.random() * 3, a: Math.random() * 6, c: tono(), t: 5 + Math.random() * 7 });
    const papeles = quieto() ? [] : Array.from({ length: [0, 70, 150, 260][nivel] }, papel);
    let chispas = [], cuadro = 0, id = 0;
    const cohete = () => {
      const x = lienzo.width * (.12 + Math.random() * .76), y = lienzo.height * (.12 + Math.random() * .45), c = tono();
      for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283, v = 2 + Math.random() * 4; chispas.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vida: 60, c }); }
    };
    const pinta = () => {
      g.clearRect(0, 0, lienzo.width, lienzo.height);
      cuadro++;
      if (!quieto() && nivel > 1 && cuadro % (nivel === 3 ? 22 : 55) === 0) cohete();
      for (const p of papeles) {
        p.x += p.vx + Math.sin(p.a) * .7; p.y += p.vy; p.a += .08;
        if (p.y > lienzo.height + 20) Object.assign(p, papel(), { y: -20 });
        g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = p.c; g.fillRect(-p.t / 2, -p.t / 4, p.t, p.t / 2); g.restore();
      }
      chispas = chispas.filter(s => s.vida-- > 0);
      for (const s of chispas) { s.x += s.vx; s.y += s.vy; s.vy += .06; s.vx *= .98; g.globalAlpha = s.vida / 60; g.fillStyle = s.c; g.beginPath(); g.arc(s.x, s.y, 2.6, 0, 6.283); g.fill(); }
      g.globalAlpha = 1;
      id = requestAnimationFrame(pinta);
    };
    pinta();
    const fin = () => { cancelAnimationFrame(id); clearTimeout(reloj); removeEventListener('resize', talla); capa.remove(); fiestaViva = null; };
    const reloj = setTimeout(fin, ms);
    capa.querySelector('button').onclick = fin;
    fiestaViva = fin;
  }

  /* ---------- la campanita ---------- */
  function monta({ pide, sitio, alIr, locales = () => [], alNuevo }) {
    if (enApp) return { refresca() {} };
    const boton = document.createElement('button');
    boton.type = 'button'; boton.className = 'campana'; boton.setAttribute('aria-label', 'Avisos'); boton.setAttribute('aria-expanded', 'false');
    boton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/></svg><i hidden></i>';
    const panel = document.createElement('div');
    panel.className = 'campana-panel'; panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Avisos');
    document.body.append(panel);
    let datos = { avisos: [], records: [] };

    const todos = () => [...locales(), ...datos.avisos].sort((a, b) => (!!a.leido - !!b.leido) || a.prioridad - b.prioridad || b.cuando - a.cuando);
    function coloca() {
      const s = typeof sitio === 'function' ? sitio() : sitio;
      if (s && boton.parentNode !== s) s.append(boton);
    }
    function pinta() {
      coloca();
      const l = todos(), sin = l.filter(a => !a.leido), punto = boton.querySelector('i');
      punto.hidden = !sin.length; punto.textContent = sin.length > 9 ? '9+' : sin.length;
      boton.classList.toggle('urge', sin.some(a => a.prioridad === 1));
      if (panel.hidden) return;
      const html = `<header><b>Avisos</b>${sin.length ? '<button type="button" data-todo>Marcar leídos</button>' : ''}</header>
        ${l.map((a, i) => `<button type="button" class="aviso p${a.prioridad} ${a.leido ? 'leido' : ''}" data-id="${e(a.id)}" style="--i:${Math.min(i, 8)}"><b>${e(a.titulo)}</b><span>${e(a.texto)}</span><small>${a.boton ? e(a.boton) : hace(a.cuando)}</small></button>`).join('') || '<p>Todo en calma ✨</p>'}
        ${datos.records.length ? `<h4>Tus récords</h4><div class="campana-records">${datos.records.map(r => `<div><b>${Number(r.valor).toLocaleString('es-MX')}</b><span>${e(r.nombre)}</span></div>`).join('')}</div>` : ''}`;
      if (panel._h !== html) { panel._h = html; panel.innerHTML = html; }
    }
    function abre(si) {
      panel.hidden = !si; boton.setAttribute('aria-expanded', si);
      if (!si) return;
      panel._h = ''; pinta();
      const r = boton.getBoundingClientRect();
      panel.style.top = r.bottom + 10 + 'px';
      panel.style.left = Math.max(10, Math.min(innerWidth - panel.offsetWidth - 10, r.right - panel.offsetWidth)) + 'px';
    }
    const marca = async ids => {
      datos.avisos.forEach(a => { if (ids.includes(a.id)) a.leido = true; });
      pinta();
      await pide('avisos/leido', { ids }).catch(() => {});
    };
    boton.onclick = () => abre(panel.hidden);
    panel.onclick = ev => {
      const b = ev.target.closest('button');
      if (!b) return;
      if ('todo' in b.dataset) return marca(datos.avisos.map(a => a.id));
      const a = todos().find(x => x.id === b.dataset.id);
      if (!a) return;
      abre(false);
      if (a.hacer) return a.hacer();
      marca([a.id]);
      if (a.fiesta) fiesta(a.fiesta, a.titulo, a.texto);
      else if (a.ir) alIr(a.ir);
    };
    document.addEventListener('pointerdown', ev => { if (!panel.hidden && !panel.contains(ev.target) && !boton.contains(ev.target)) abre(false); });
    document.addEventListener('keydown', ev => { if (ev.key === 'Escape') abre(false); });

    function toast(a, i) {
      const n = document.createElement('button');
      n.type = 'button'; n.className = 'aviso-toast p' + a.prioridad; n.style.setProperty('--n', i);
      n.innerHTML = `<b>${e(a.titulo)}</b><span>${e(a.texto)}</span>`;
      n.onclick = () => { n.remove(); abre(true); };
      document.body.append(n);
      setTimeout(() => n.remove(), a.prioridad === 1 ? 20000 : 7000);
    }
    async function mira() {
      if (document.hidden) return;
      const d = await pide('avisos').catch(() => null);
      if (d && d.avisos) datos = d;
      const vistos = lee('stz-vistos'), nuevos = todos().filter(a => !a.leido && !vistos.includes(a.id));
      pinta();
      if (!nuevos.length) return;
      guarda('stz-vistos', [...vistos, ...nuevos.map(a => a.id)]);
      boton.classList.remove('suena'); void boton.offsetWidth; boton.classList.add('suena');
      const grande = nuevos.filter(a => a.fiesta && Date.now() / 1000 - a.cuando < 2 * 86400).sort((a, b) => b.fiesta - a.fiesta)[0];
      if (grande) fiesta(grande.fiesta, grande.titulo, grande.texto);
      nuevos.filter(a => a !== grande).slice(0, 3).forEach(toast);
      if (alNuevo) nuevos.forEach(alNuevo);
    }
    setTimeout(mira, 2500);
    setInterval(mira, 30000);
    setInterval(coloca, 1500);
    coloca();
    return { refresca: mira };
  }
  return { monta, fiesta };
})();
