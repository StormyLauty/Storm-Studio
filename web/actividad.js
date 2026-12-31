/* Lo que hace Claude mientras contesta, al estilo de Claude Desktop: pasos desplegables, razonamiento y estado en vivo.
   Un solo archivo para la web, Windows e iPhone. */
window.Actividad = (() => {
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lapso = s => { s = Math.max(0, Math.round(s)); return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + s % 60 + ' s'; };

  /* archivos que construye Claude: las imágenes se ven aquí y se abren en grande; lo demás se descarga.
     Windows no puede cargarlas por dirección: las pide con su sesión (STZ_FOTO) y las pinta como datos. */
  const bajadas = t => t.replace(/(!?)\[([^\]\n]*)\]\(construido\/([0-9a-f]{12})\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\)/g, (_, foto, texto, id, nombre) => {
    const url = (window.STZ_ARCHIVOS || 'api/construido/') + id + '/' + nombre;
    if (/\.(png|jpe?g|webp|gif)$/i.test(nombre)) return `<button type="button" class="ac-foto" aria-label="Ver en grande ${texto}"><img data-enlace="construido/${id}/${nombre}" ${window.STZ_FOTO ? `data-de="${id}/${nombre}"` : `src="${url}" loading="lazy"`} alt="${texto}"></button>`;
    return `<a class="ac-baja" href="${url}" target="_blank" rel="noopener" download="${nombre}">⬇ ${texto}</a>`;
  });
  const fotos = new Map();
  const rellena = () => document.querySelectorAll('img[data-de]:not([src])').forEach(async img => {
    const de = img.dataset.de;
    if (!fotos.has(de)) fotos.set(de, window.STZ_FOTO(de).then(r => r || (fotos.delete(de), '')));
    const datos = await fotos.get(de);
    if (datos && !img.src) img.src = datos;
  });
  addEventListener('DOMContentLoaded', () => new MutationObserver(() => window.STZ_FOTO && rellena()).observe(document.body, { childList: true, subtree: true }));

  let frenaToque = 0;
  // tras dejar el dedo puesto, ese toque no abre además la imagen en grande
  addEventListener('click', e => { if (Date.now() < frenaToque && !e.target.closest?.('.ac-menu')) { e.preventDefault(); e.stopImmediatePropagation(); frenaToque = 0; } }, true);

  /* lupa: oscurece alrededor y enseña la imagen en grande; se cierra al tocar fuera o con Escape */
  let lupa = null;
  const cierra = () => { if (!lupa) return; const l = lupa; lupa = null; l.classList.add('sale'); setTimeout(() => l.remove(), 180); };
  addEventListener('click', e => {
    if (lupa && e.target.closest('.ac-lupa')) { e.preventDefault(); e.stopPropagation(); if (e.target.tagName !== 'IMG') cierra(); return; }
    const img = e.target.closest('.ac-foto')?.querySelector('img');
    if (!img || !img.src) return;
    e.preventDefault(); e.stopPropagation(); cierra(); document.activeElement?.blur?.();
    lupa = document.createElement('div'); lupa.className = 'ac-lupa'; lupa.setAttribute('role', 'dialog'); lupa.setAttribute('aria-label', 'Imagen en grande');
    lupa.innerHTML = '<img alt=""><button type="button" aria-label="Cerrar">✕</button>';
    lupa.firstChild.src = img.src; lupa.firstChild.alt = img.alt;
    if (img.dataset.enlace) lupa.firstChild.dataset.enlace = img.dataset.enlace;
    document.body.append(lupa);
  }, true);
  addEventListener('keydown', e => { if (lupa && e.key === 'Escape') { e.stopPropagation(); cierra(); } }, true);
  addEventListener('hashchange', cierra);
  const linea = t => bajadas(esc(t)).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
  /* markdown corto: bloques de código con botón de copiar, títulos y listas */
  const md = t => String(t ?? '').split(/```/).map((trozo, i) => {
    if (i % 2) {
      const [, lengua = '', codigo = trozo] = trozo.match(/^([\w+#.-]*)\n([\s\S]*)$/) || [];
      return `<div class="ac-cod"><div><span>${esc(lengua || 'código')}</span><button type="button" data-copia>Copiar</button></div><pre>${esc(codigo.replace(/\n$/, ''))}</pre></div>`;
    }
    return linea(trozo.replace(/^\n+|\n+$/g, '')).replace(/^#{1,4} +(.*)$/gm, '<b class="ac-h">$1</b>').replace(/^([ \t]*)[-*] +/gm, '$1• ');
  }).join('');

  const DIBUJOS = {
    leer: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>', editar: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
    buscar: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>', web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    agente: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V4M9 13h.01M15 13h.01"/>', studio: '<path d="m7 3 14 4-4 14-14-4zM10.5 9.5l4 1-1 4-4-1z"/>',
    agenda: '<path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5"/>', subir: '<path d="M12 19V6M6 11l6-6 6 6M5 21h14"/>',
    pensar: '<path d="M12 3a6 6 0 0 0-3.500 10.9V17h7v-3.100A6 6 0 0 0 12 3zM9.500 21h5"/>', otro: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>'
  };
  const icono = n => `<svg class="ac-i" viewBox="0 0 24 24" aria-hidden="true">${DIBUJOS[n] || DIBUJOS.otro}</svg>`;

  const RESUMEN = {
    leer: n => `leyó ${n} archivo${n > 1 ? 's' : ''}`, editar: n => `editó ${n} vez${n > 1 ? 'es' : ''}`, buscar: n => `buscó ${n} vez${n > 1 ? 'es' : ''}`,
    web: n => `buscó en internet${n > 1 ? ' ' + n + ' veces' : ''}`, agente: n => `usó ${n} agente${n > 1 ? 's' : ''}`,
    studio: n => `${n} acci${n > 1 ? 'ones' : 'ón'} en Studio`, agenda: () => 'usó tu agenda', publicar: () => 'publicó los cambios', otro: n => `usó ${n} herramienta${n > 1 ? 's' : ''}`
  };
  function resumen(bloques) {
    const pasos = bloques.filter(b => b.k === 'paso');
    if (!pasos.length) return 'Razonó';
    if (pasos.length === 1) return `${pasos[0].p} ${pasos[0].o}`;
    const cuenta = {};
    pasos.forEach(b => cuenta[b.g] = (cuenta[b.g] || 0) + 1);
    const t = Object.entries(cuenta).map(([g, n]) => (RESUMEN[g] || RESUMEN.otro)(n)).join(', ');
    return t[0].toUpperCase() + t.slice(1);
  }
  const actual = b => b.k === 'pensar' ? 'Razonando…' : `${b.v} ${b.o}…`;
  const corre = b => b.k === 'pensar' ? !b.fin : b.e === 'corriendo';

  /* reparte el turno en trozos: cada texto por su lado y los pasos seguidos juntos en un grupo */
  function trozos(bloques) {
    const salida = [];
    for (const b of bloques) {
      if (b.k === 'texto') { if (b.t.trim()) salida.push({ t: b.t }); continue; }
      if (b.k === 'plan') { salida.push({ plan: b }); continue; }
      if (b.k === 'yo') { salida.push({ yo: b.t }); continue; }
      const u = salida[salida.length - 1];
      if (u && u.g) u.g.push(b); else salida.push({ g: [b] });
    }
    return salida;
  }

  const pon = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; return true; } return false; };
  function hijo(padre, i, etiqueta, clase) {
    let n = padre.children[i];
    if (!n || n.tagName !== etiqueta || n._c !== clase) {
      const nuevo = document.createElement(etiqueta); nuevo.className = nuevo._c = clase;
      if (n) n.replaceWith(nuevo); else padre.append(nuevo);
      return nuevo;
    }
    return n;
  }
  const sobran = (padre, n) => { while (padre.children.length > n) padre.lastElementChild.remove(); };

  function fila(n, b) {
    if (!n.firstElementChild) { n.append(document.createElement('summary'), document.createElement('div')); }
    const [cabeza, cuerpo] = n.children, pensar = b.k === 'pensar';
    const dura = b.fin && b.inicio && b.fin - b.inicio >= 1 ? lapso(b.fin - b.inicio) : '';
    const marca = corre(b) ? '<i class="ac-giro"></i>' : b.e === 'fallido' ? '<i class="ac-mal">✕</i>' : '';
    const titulo = pensar ? (b.fin ? `Pensó ${dura || 'un momento'}` : 'Razonando…') : `<b>${esc(corre(b) ? b.v : b.p)}</b> <span>${esc(b.o)}</span>`;
    const dentro = pensar ? (b.t ? `<p>${linea(b.t)}</p>` : '')
      : (b.hijos && b.hijos.length ? `<ul>${b.hijos.map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : '') +
        (b.d ? `<pre>${esc(b.d)}</pre>` : '') + (b.r ? `<small>Resultado</small><pre>${esc(b.r)}</pre>` : '');
    pon(cabeza, `${icono(pensar ? 'pensar' : b.ico)}<span class="ac-que">${titulo}</span>${marca}<small>${pensar ? '' : dura}</small>`);
    pon(cuerpo, dentro);
    n.classList.toggle('ac-vacia', !dentro);
    n.classList.toggle('ac-corre', corre(b));
  }

  function grupo(n, bloques) {
    if (!n.firstElementChild) {
      n.append(document.createElement('summary'), document.createElement('div'));
      n.lastElementChild.className = 'ac-filas';
    }
    const [cabeza, filas] = n.children;
    const vivo = [...bloques].reverse().find(corre);
    n.classList.toggle('ac-corre', !!vivo);
    pon(cabeza, `<span class="ac-que">${esc(vivo ? actual(vivo) : resumen(bloques))}</span>${bloques.some(b => b.e === 'fallido') ? '<i class="ac-mal">✕</i>' : ''}<i class="ac-v"></i>`);
    bloques.forEach((b, i) => fila(hijo(filas, i, 'DETAILS', 'ac-p'), b));
    sobran(filas, bloques.length);
  }

  /* la tarjeta de tareas: mientras falte algo va fija abajo; ya completa sube con el resto del chat */
  const falta = plan => plan.pasos.some(p => p.e !== 'hecho');
  const tarjeta = (plan, vivo) => (plan.intro ? `<p>${linea(plan.intro)}</p>` : '') +
    `<ul>${plan.pasos.map(p => `<li class="ac-${p.e === 'hecho' ? 'hecho' : p.e === 'haciendo' && vivo ? 'ahora' : 'falta'}"><i></i><span>${esc(p.t)}</span></li>`).join('')}</ul>`;

  /* pinta un turno de Claude dentro de su nodo, cambiando solo lo que cambió; devuelve si cambió algo */
  function pinta(nodo, m, vivo) {
    const antes = nodo.textContent.length + ':' + nodo.childElementCount;
    if (nodo._h !== undefined) { nodo.innerHTML = ''; delete nodo._h; }
    let lista = trozos((m.b || []).filter(b => !(vivo && b.k === 'plan' && falta(b))));
    if (!lista.some(x => x.t) && m.t) lista.push({ t: m.t });  // respuestas guardadas sin bloques
    lista.forEach((x, i) => {
      const ultimo = vivo && i === lista.length - 1;
      if (x.plan) pon(hijo(nodo, i, 'DIV', 'ac-plan'), tarjeta(x.plan, vivo));
      else if (x.g) grupo(hijo(nodo, i, 'DETAILS', 'ac-g'), x.g);
      else if (x.yo) pon(hijo(nodo, i, 'DIV', 'ac-yo'), md(x.yo));
      else { const n = hijo(nodo, i, 'DIV', 'ac-t'); pon(n, md(x.t)); n.classList.toggle('ac-escribe', !!ultimo); }
    });
    let total = lista.length;
    if (!vivo && m.dur >= 3 && lista.some(x => x.g)) pon(hijo(nodo, total++, 'DIV', 'ac-pie'), 'Trabajó ' + lapso(m.dur));
    sobran(nodo, total);
    return antes !== nodo.textContent.length + ':' + nodo.childElementCount;
  }

  /* la línea de abajo: «••• Editando app.js  12 s · ↓ 340 tokens» */
  function estado(nodo, t) {
    if (!t) { if (nodo.firstElementChild) nodo.innerHTML = ''; return; }
    if (!nodo.querySelector('.ac-estado')) nodo.innerHTML = `<div class="ac-plan ac-fija" hidden></div><div class="ac-estado"><span class="ac-tres"><i></i><i></i><i></i></span><span class="ac-brillo"></span><em></em><small></small></div>`;
    const plan = (t.bloques || []).find(x => x.k === 'plan'), fija = nodo.querySelector('.ac-fija');
    fija.hidden = !plan || !falta(plan);
    if (!fija.hidden) pon(fija, tarjeta(plan, true));
    const b = [...(t.bloques || [])].reverse().find(x => (x.k === 'paso' || x.k === 'pensar') && corre(x));
    nodo.querySelector('.ac-brillo').textContent = b && b.k === 'paso' ? b.v : b ? 'Razonando' : t.haciendo || 'Pensando';
    nodo.querySelector('em').textContent = b && b.o || '';
    const k = t.tokens >= 1000 ? (t.tokens / 1000).toFixed(1) + 'k' : t.tokens;
    nodo.querySelector('small').textContent = [t.segundos != null && lapso(t.segundos), t.tokens && `↓ ${k} tokens`].filter(Boolean).join(' · ');
  }

  addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('[data-copia]');
    if (!b) return;
    ev.stopPropagation();
    navigator.clipboard.writeText(b.closest('.ac-cod').querySelector('pre').textContent).then(() => { b.textContent = '✓ Copiado'; setTimeout(() => b.textContent = 'Copiar', 1300); });
  }, true);

  /* menú de las imágenes: clic derecho (o dejar el dedo puesto) para copiarla, bajarla o copiar su enlace */
  let menu = null, dedo = null;
  const quita = () => { menu?.remove(); menu = null; };
  const aPng = img => new Promise((bien, mal) => {
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    c.toBlob(b => (b ? bien(b) : mal()), 'image/png');
  });
  function avisa(texto) {
    const a = document.createElement('div'); a.className = 'ac-aviso'; a.setAttribute('role', 'status'); a.textContent = texto;
    document.body.append(a); setTimeout(() => a.remove(), 2200);
  }
  async function accion(que, img) {
    const ruta = img.dataset.enlace, nombre = ruta.split('/').pop();
    // en Windows la app pone la imagen en el portapapeles; en el navegador y el iPhone, la propia página
    const app = window.STZ_FOTO && window.stz?.imagen;
    try {
      if (que === 'copia') {
        if (app) { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); const r = await window.stz.imagen('copia', c.toDataURL('image/png')); if (r.error) throw r; }
        else await navigator.clipboard.write([new ClipboardItem({ 'image/png': aPng(img) })]);
        avisa('Imagen copiada ✓');
      } else if (que === 'enlace') {
        if (app) { const r = await window.stz.imagen('enlace', ruta); if (r.error) throw r; }
        else await navigator.clipboard.writeText(new URL('/stormz/api/' + ruta, location.href).href);
        avisa('Enlace copiado ✓ (se abre con tu sesión)');
      } else {
        const a = document.createElement('a'); a.download = nombre;
        a.href = app ? img.src : URL.createObjectURL(await (await fetch(img.src)).blob());
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      }
    } catch (e) { avisa('No se pudo. Prueba otra vez.'); }
  }
  function abreMenu(img, x, y) {
    quita();
    menu = document.createElement('div'); menu.className = 'ac-menu'; menu.setAttribute('role', 'menu');
    for (const [que, texto] of [['copia', '📋 Copiar imagen'], ['baja', '⬇ Descargar'], ['enlace', '🔗 Copiar enlace']]) {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem'); b.textContent = texto;
      b.onclick = e => { e.stopPropagation(); quita(); accion(que, img); };
      menu.append(b);
    }
    document.body.append(menu);
    menu.style.left = Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8)) + 'px';
  }
  const deImagen = e => e.target.closest?.('.ac-foto, .ac-lupa')?.querySelector('img[data-enlace]');
  addEventListener('contextmenu', e => { const img = deImagen(e); if (!img || !img.src) return; e.preventDefault(); e.stopPropagation(); abreMenu(img, e.clientX, e.clientY); }, true);
  addEventListener('pointerdown', e => {
    if (menu && !menu.contains(e.target)) quita();
    const img = e.pointerType === 'touch' && deImagen(e);
    if (!img || !img.src) return;
    const x = e.clientX, y = e.clientY;
    dedo = { x, y, t: setTimeout(() => { frenaToque = Date.now() + 800; abreMenu(img, x, y); }, 450) };
  }, true);
  const suelta = e => { if (dedo && (e.type !== 'pointermove' || Math.hypot(e.clientX - dedo.x, e.clientY - dedo.y) > 12)) { clearTimeout(dedo.t); dedo = null; } };
  for (const n of ['pointerup', 'pointercancel', 'pointermove']) addEventListener(n, suelta, true);
  addEventListener('keydown', e => { if (e.key === 'Escape' && menu) { e.stopImmediatePropagation(); quita(); } }, true);
  addEventListener('scroll', quita, true);

  /* mapa del chat (lo genera graphify en la VPS): un árbol que sale del centro, para web, Windows e iPhone */
  let capaMapa = null;
  const cierraMapa = () => { capaMapa?.remove(); capaMapa = null; };
  addEventListener('keydown', e => { if (e.key === 'Escape' && capaMapa) { e.stopImmediatePropagation(); cierraMapa(); } }, true);
  function arbol(r) {
    const por = new Map(r.nodos.map(n => [n.id, n])), hijos = new Map(), tiene = new Set();
    for (const [a, b, que] of r.union) if ((que === 'contains' || que === 'method') && !tiene.has(b) && a !== b) { tiene.add(b); (hijos.get(a) || hijos.set(a, []).get(a)).push(b); }
    const orden = id => parseInt(por.get(id).t, 10) || 1e9;
    for (const l of hijos.values()) l.sort((a, b) => orden(a) - orden(b));
    for (const n of r.nodos) if (n.t === 'conversacion.md') n.t = 'Conversación';
    const visto = new Set();
    const rama = (id, hondo) => {
      if (visto.has(id) || hondo > 6) return '';
      visto.add(id);
      const n = por.get(id), h = (hijos.get(id) || []).map(x => rama(x, hondo + 1)).join(''), cuantos = (hijos.get(id) || []).length;
      const chapa = `<span class="ac-nodo${n.t.startsWith('⚙') ? ' hizo' : ''}">${esc(n.t)}${cuantos ? `<small>${cuantos}</small>` : ''}</span>`;
      return `<li>${h ? `<details${hondo < 2 ? ' open' : ''}><summary>${chapa}</summary><ul>${h}</ul></details>` : chapa}</li>`;
    };
    const raices = r.nodos.filter(n => !tiene.has(n.id));
    const charla = raices.filter(n => n.f === 'conversacion.md'), codigo = raices.filter(n => n.f !== 'conversacion.md');
    return `<ul class="ac-arbol">${charla.map(n => rama(n.id, 0)).join('')}</ul>${codigo.length ? `<h4>Archivos con los que trabaja</h4><ul class="ac-arbol codigo">${codigo.map(n => rama(n.id, 1)).join('')}</ul>` : ''}`;
  }
  function mapa(pide) {
    cierraMapa();
    const c = capaMapa = document.createElement('div');
    c.className = 'ac-mapa';
    c.innerHTML = '<div role="dialog" aria-label="Mapa del chat"><header><h3>🗺️ Mapa del chat</h3><small></small><button type="button" aria-label="Cerrar">×</button></header><div class="ac-mapa-cuerpo"><p>Cargando…</p></div></div>';
    c.onclick = e => { if (e.target === c || e.target.closest('header button')) cierraMapa(); };
    document.body.append(c);
    let intentos = 0;
    const carga = async () => {
      let r; try { r = await pide(); } catch (e) { r = null; }
      if (capaMapa !== c) return;
      const cuerpo = c.querySelector('.ac-mapa-cuerpo');
      if (!r || r.error) return void (cuerpo.innerHTML = `<p>${esc(r?.error || 'Sin conexión con la VPS.')}</p>`);
      if (r.nodos.length) { c.querySelector('small').textContent = `${r.nodos.length} puntos · graphify`; return void (cuerpo.innerHTML = arbol(r)); }
      cuerpo.innerHTML = `<p>${r.haciendo ? 'Dibujando tu mapa…' : 'El mapa aparece cuando termine tu primer mensaje.'}</p>`;
      if (r.haciendo && ++intentos < 8) setTimeout(carga, 2500);
    };
    carga();
  }

  return { pinta, estado, md, mapa };
})();
