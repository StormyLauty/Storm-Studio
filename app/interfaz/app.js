'use strict';
/* La mesa de trabajo: pestañas, secciones, distribución, menús, arrastre y cuenta.
   El contenido de cada pestaña se crea una vez y nunca se mueve en la página (mover una web la recargaría):
   solo se cambia su rectángulo y su visibilidad. */
const $ = s => document.querySelector(s);
const ALTO_PESTANAS = 36;
let W = Arbol.nueva();
const vistas = new Map();      // id de pestaña -> {nodo, chat?, web?}
const tiras = new Map();       // id de sección -> nodo
let dentro = false, offline = 0, nombreApp = 'Stormz Studio';

const mesa = $('#mesa'), capa = $('#contenidos'), capaTiras = $('#tiras'), capaSep = $('#separadores');

/* ---------- persistencia ---------- */
let relojGuarda = 0;
const limpiaPestana = p => {
  if (!p || (p.tipo !== 'chat' && p.tipo !== 'web')) return null;
  const s = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  if (p.tipo === 'web') return { tipo: 'web', hash: /^(fabrica|#\/[\w/-]*)?$/.test(p.hash || '') ? p.hash || '' : '', titulo: s(p.titulo, 80), nombre: s(p.nombre, 80), conChat: !!p.conChat };
  return { tipo: 'chat', ambito: /^(roblox(\/(g\d{1,20}|studio))?|minecraft|claude|web|apps|mia\/[^"\\<>\n]{1,24})$/.test(p.ambito) ? p.ambito : 'claude', chat: UUID.test(p.chat || '') ? p.chat : null,
    titulo: s(p.titulo, 80), nombre: s(p.nombre, 80), modelo: s(p.modelo, 40) || 'claude-sonnet-5-6', esfuerzo: s(p.esfuerzo, 10) || 'medium', borrador: s(p.borrador, 4000) };
};
const guardaYa = () => { if (dentro) window.stz.mesaGuarda(W); };
const guarda = () => { clearTimeout(relojGuarda); relojGuarda = setTimeout(guardaYa, 400); };
addEventListener('beforeunload', guardaYa);

/* ---------- pestañas ---------- */
const tituloDe = p => p.nombre || p.titulo || (p.tipo === 'chat' ? 'Chat nuevo' : 'Stormz');
const nuevaChat = (ambito = 'claude') => ({ tipo: 'chat', ambito, chat: null, titulo: '', nombre: '', modelo: 'claude-sonnet-5-6', esfuerzo: 'medium', borrador: '' });
const WEBS = [['', 'Inicio'], ['#/claude', 'Claude'], ['#/roblox', 'Juegos de Roblox'], ['#/roblox/studio', 'Studio'], ['#/roblox/dinero', 'Monetización'], ['#/minecraft', 'Minecraft'], ['#/gym', 'GYM'], ['#/agenda', 'Calendario'], ['fabrica', 'Fábrica de YouTube']];
const nuevaWeb = (hash, titulo) => ({ tipo: 'web', hash, titulo, nombre: '', conChat: false });

function abre(datos, hojaId) { const t = Arbol.abre(W, datos, hojaId); pinta(); enfoca(t); return t; }
function cierra(tab) { if (!tab) return; Arbol.cierra(W, tab); pinta(); enfoca(Arbol.enfocada(W).activa); }
function elige(tab) { Arbol.activa(W, tab); const p = W.pestanas[tab]; p.nueva = false; pinta(); enfoca(tab); }
function enfoca(tab) {
  const v = tab && vistas.get(tab);
  if (!v) return;
  requestAnimationFrame(() => { if (document.querySelector('.renombra')) return; if (v.chat) v.chat.q('textarea').focus(); else if (v.web) v.web.focus(); });
}

const al = {
  cambio(ya) { guarda(); if (ya) pinta(); else pintaTiras(); },
  consulta: () => consulta(true),
  confirma: texto => confirma(texto),
  async historial(chat, boton) {
    await Datos.refresca();
    const fila = c => ({ texto: c.titulo || 'Chat', nota: Datos.rotulo(Datos.seccion(c)), hacer: () => chat.abre(c) });
    const de = Datos.chats.filter(c => Datos.seccion(c) === chat.p.ambito), otros = Datos.chats.filter(c => Datos.seccion(c) !== chat.p.ambito);
    menu(boton, [{ titulo: 'Chats de ' + Datos.rotulo(chat.p.ambito) }, ...(de.length ? de.map(fila) : [{ titulo: 'Aún no hay ninguno' }]),
      ...(otros.length ? [{ titulo: 'En otras categorías' }, ...otros.map(fila)] : []), { raya: true }, { texto: 'Chat nuevo en esta pestaña', hacer: () => {
        Object.assign(chat.p, { chat: null, titulo: '' }); chat.hilo = []; chat.tarea = null; chat.viva = null; chat.fallo = ''; chat.perdido = false; guarda(); pinta(); chat.pinta();
      } }]);
  },
  termino(chat, bien) {
    const h = Arbol.hojaDe(W, chat.p.id);
    if (!h) return;
    if (h.activa !== chat.p.id || document.hidden || W.foco !== h.id) chat.p.nueva = true;
    window.stz.avisa({ titulo: tituloDe(chat.p), cuerpo: bien ? 'Claude terminó de contestar.' : 'La tarea no terminó: ' + chat.fallo, pestana: chat.p.id });
    Datos.refresca();
    pintaTiras(); guarda();
  }
};

/* ---------- vistas ---------- */
async function creaVista(p) {
  const nodo = document.createElement('div');
  nodo.className = 'vista';
  nodo.dataset.tab = p.id;
  capa.append(nodo);
  const v = { nodo };
  vistas.set(p.id, v);
  nodo.addEventListener('pointerdown', () => { const h = Arbol.hojaDe(W, p.id); if (h && W.foco !== h.id) { W.foco = h.id; p.nueva = false; pintaTiras(); } });
  if (p.tipo === 'chat') { v.chat = new Chat(p, nodo, al); return; }
  nodo.innerHTML = '<div class="w-barra"><button type="button" data-n="atras" title="Atrás">←</button><button type="button" data-n="recarga" title="Recargar">⟳</button><select aria-label="Ir a"></select><button type="button" class="w-chat" aria-pressed="false"><i class="mini-orbe"></i><span>Chat de apps</span><em aria-hidden="true"></em></button></div><div class="w-marco"><div class="w-estado"><span class="giro"></span>Cargando…</div></div>';
  const sel = nodo.querySelector('select'), boton = nodo.querySelector('.w-chat'), marco = nodo.querySelector('.w-marco'), estado = nodo.querySelector('.w-estado');
  sel.innerHTML = '<option value="-" hidden>Ir a…</option>' + WEBS.map(([h, t]) => `<option value="${h}">${t}</option>`).join('');
  const marca = () => boton.setAttribute('aria-pressed', !!p.conChat);
  marca();
  const u = await window.stz.webUrl(p.hash);
  if (vistas.get(p.id) !== v) return;
  const web = document.createElement('webview');
  web.setAttribute('partition', u.particion);
  web.setAttribute('src', u.url);
  web.setAttribute('allowpopups', '');
  marco.append(web);
  v.web = web;
  const chatApps = () => web.executeJavaScript(`window.stzLado && stzLado(${!!p.conChat})`).catch(() => {});
  boton.onclick = () => { p.conChat = !p.conChat; marca(); chatApps(); guarda(); };
  // si el panel se cierra desde dentro de la página, el botón lo refleja
  web.addEventListener('console-message', e => {
    const c = /^stz-cine:([01])$/.exec(e.message);
    if (c) web.toggleAttribute('data-cine', c[1] === '1');
    const m = /^stz-lado:([01])$/.exec(e.message);
    if (m && p.conChat !== (m[1] === '1')) { p.conChat = m[1] === '1'; marca(); guarda(); }
  });
  const anota = url => {
    const x = new URL(url);
    p.hash = x.pathname.startsWith('/stormz') ? x.hash : 'fabrica';
    p.titulo = (WEBS.find(w => w[0] === p.hash) || [0, p.hash === 'fabrica' ? 'Fábrica' : 'Stormz'])[1];
    sel.value = WEBS.some(w => w[0] === p.hash) ? p.hash : '-';
    pintaTiras(); guarda();
  };
  web.addEventListener('dom-ready', () => { chatApps(); estado.hidden = true; });
  web.addEventListener('did-navigate', e => anota(e.url));
  web.addEventListener('did-navigate-in-page', e => { if (e.isMainFrame) anota(e.url); });
  web.addEventListener('did-fail-load', e => {
    if (!e.isMainFrame || e.errorCode === -3) return;
    estado.hidden = false;
    estado.innerHTML = '<b>No se pudo cargar</b><span>Revisa tu conexión con la VPS.</span><button type="button">Reintentar</button>';
    estado.querySelector('button').onclick = () => { estado.innerHTML = '<span class="giro"></span>Cargando…'; web.reload(); };
  });
  web.addEventListener('focus', () => { const h = Arbol.hojaDe(W, p.id); if (h && W.foco !== h.id) { W.foco = h.id; pintaTiras(); } });
  nodo.querySelector('[data-n=atras]').onclick = () => { if (web.canGoBack()) web.goBack(); };
  nodo.querySelector('[data-n=recarga]').onclick = () => web.reload();
  sel.onchange = async () => { const d = await window.stz.webUrl(sel.value); web.loadURL(d.url); };
}

/* ---------- pintado ---------- */
// lo que se cierra se encoge y se desvanece; una web se quita al momento (moverla o animarla la mantendría viva)
function despide(nodo) {
  if (nodo.querySelector('webview') || matchMedia('(prefers-reduced-motion: reduce)').matches) return nodo.remove();
  nodo.classList.add('sale');
  nodo.inert = true;
  setTimeout(() => nodo.remove(), 240);
}
function rectas() { return Arbol.rectas(W, mesa.clientWidth, mesa.clientHeight); }

function pinta() {
  if (!dentro) return;
  for (const [t, v] of vistas) if (!W.pestanas[t]) { despide(v.nodo); vistas.delete(t); }   // cerrar libera la vista
  const R = rectas(), visibles = new Set();
  for (const h of Arbol.hojas(W.raiz)) {
    const r = R.hojas[h.id];
    if (!r || !h.activa) continue;
    visibles.add(h.activa);
    if (!vistas.has(h.activa)) creaVista(W.pestanas[h.activa]);   // se crea al verse por primera vez
    const n = vistas.get(h.activa).nodo;
    Object.assign(n.style, { left: r.x + 'px', top: r.y + ALTO_PESTANAS + 'px', width: r.w + 'px', height: r.h - ALTO_PESTANAS + 'px' });
  }
  for (const [t, v] of vistas) v.nodo.classList.toggle('oculta', !visibles.has(t));
  capaSep.innerHTML = R.separadores.map(s => `<div class="sep ${s.dir}" data-nodo="${s.nodo}" data-i="${s.i}" data-total="${s.total}" style="left:${s.x}px;top:${s.y}px;width:${s.w}px;height:${s.h}px"></div>`).join('');
  pintaTiras(R);
}

function pintaTiras(R = dentro && rectas()) {
  if (!R) return;
  const hs = Arbol.hojas(W.raiz), partida = hs.length > 1;
  for (const [i, n] of tiras) if (!R.hojas[i]) { n.remove(); tiras.delete(i); }
  let trabajando = 0;
  for (const v of vistas.values()) if (v.chat && v.chat.ocupado) trabajando++;
  window.stz.trabajando(trabajando);
  for (const h of hs) {
    const r = R.hojas[h.id];
    if (!r) continue;
    let n = tiras.get(h.id);
    if (!n) { n = document.createElement('div'); n.className = 'seccion'; n.dataset.hoja = h.id; capaTiras.append(n); tiras.set(h.id, n); }
    Object.assign(n.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
    n.classList.toggle('foco', partida && W.foco === h.id);
    const html = `<div class="tira"><div class="tabs">${h.tabs.map(t => {
      const p = W.pestanas[t];
      return `<div class="tab" data-tab="${t}" title="${esc(tituloDe(p))}"><i></i><span>${esc(tituloDe(p))}</span><button type="button" data-cierra="${t}" aria-label="Cerrar pestaña">×</button></div>`;
    }).join('')}</div><button type="button" class="mas" data-mas title="Nueva pestaña (Ctrl+T)" aria-label="Nueva pestaña">+</button>
      <span class="hueco"></span>${partida ? `<button type="button" data-max title="${W.max ? 'Restaurar' : 'Maximizar'} sección" aria-label="Maximizar sección">${W.max ? '❐' : '□'}</button><button type="button" data-cierra-hoja title="Cerrar sección (las pestañas se conservan)" aria-label="Cerrar sección">×</button>` : ''}</div>
      ${h.tabs.length ? '' : '<div class="vacia"><b>Sección vacía</b><span>Arrastra aquí una pestaña o abre algo nuevo.</span><div><button type="button" data-nuevo-chat>Chat nuevo</button><button type="button" data-nueva-web>Abrir tu web</button></div></div>'}`;
    if (n._h !== html) { n._h = html; n.innerHTML = html; }
    // lo que cambia a menudo se toca sin rehacer los nodos (si no, se pierde el doble clic y se reinicia la animación)
    for (const el of n.querySelectorAll('.tab')) {
      const t = el.dataset.tab, p = W.pestanas[t], v = vistas.get(t), activo = v && v.chat && v.chat.ocupado;
      el.classList.toggle('si', h.activa === t);
      el.style.setProperty('--c', p.tipo === 'chat' ? Datos.color(p.ambito) : '#3ea6ff');
      el.firstElementChild.className = activo ? 'trabaja' : p.nueva ? 'nueva' : '';
    }
  }
}

/* ---------- Foxy se sube a los paneles de las páginas ---------- */
// la página vive en otro documento: se copian sus paneles a cajas invisibles sobre las que Foxy sí puede pararse
const PANELES = `[...document.querySelectorAll('#raiz header,#raiz .p-b,#raiz .tarjeta,#raiz .visor,#raiz .w-hueco,#raiz .p-h h1,#raiz .j-hero,#raiz .rs-c,#resumen section,#raiz .s-mas,#lado:not(.fuera),.tarjeta')]
  .map(e => { const r = e.getBoundingClientRect(); return [e.stzId || (e.stzId = Math.random().toString(36).slice(2)), r.left, r.top, r.width, r.height]; })
  .filter(a => a[3] > 60 && a[2] > 0 && a[2] < innerHeight - 10)`;
const plataformas = new Map();
let midiendo = false;
async function mide() {
  if (midiendo || document.hidden || !dentro) return;
  midiendo = true;
  const vivas = new Set();
  for (const [t, v] of vistas) {
    if (!v.web || v.nodo.classList.contains('oculta')) continue;
    let lista = [];
    try { lista = await v.web.executeJavaScript(PANELES); } catch (e) { continue; }   // aún cargando
    const m = v.web.getBoundingClientRect();
    for (const [id, x, y, w, h] of lista) {
      const k = t + id;
      let n = plataformas.get(k);
      if (!n) { n = document.createElement('i'); n.className = 'fx-plataforma'; document.body.append(n); plataformas.set(k, n); }
      n.style.cssText = `left:${m.left + x}px;top:${m.top + y}px;width:${Math.min(w, m.width - x)}px;height:${Math.min(h, m.height - y)}px`;
      vivas.add(k);
    }
  }
  for (const [k, n] of plataformas) if (!vivas.has(k)) { n.remove(); plataformas.delete(k); }
  midiendo = false;
}
setInterval(mide, 120);

/* ---------- menús y diálogos ---------- */
const cajaMenu = $('#menu');
function menu(donde, opciones) {
  cajaMenu.innerHTML = '';
  for (const o of opciones) {
    const n = document.createElement(o.hacer ? 'button' : 'div');
    n.className = o.raya ? 'raya' : o.titulo ? 'titulo' : '';
    if (o.hacer) { n.type = 'button'; n.disabled = !!o.no; n.onclick = () => { cierraMenu(); o.hacer(); }; }
    if (o.icono) n.insertAdjacentHTML('beforeend', o.icono);
    n.append(o.titulo || o.texto || '');
    if (o.nota) { const s = document.createElement('small'); s.textContent = o.nota; n.append(s); }
    cajaMenu.append(n);
  }
  cajaMenu.hidden = false;
  const r = donde.getBoundingClientRect ? donde.getBoundingClientRect() : { left: donde.x, bottom: donde.y };
  cajaMenu.style.left = Math.max(8, Math.min(r.left, innerWidth - cajaMenu.offsetWidth - 8)) + 'px';
  cajaMenu.style.top = Math.max(8, Math.min(r.bottom + 4, innerHeight - cajaMenu.offsetHeight - 8)) + 'px';
  document.body.classList.add('con-menu');
}
const cierraMenu = () => { cajaMenu.hidden = true; document.body.classList.remove('con-menu'); };
addEventListener('pointerdown', ev => { if (!cajaMenu.hidden && !cajaMenu.contains(ev.target)) cierraMenu(); }, true);
addEventListener('blur', cierraMenu);

function confirma(texto) {
  const d = $('#confirma');
  d.querySelector('p').textContent = texto;
  d.returnValue = '';
  d.showModal();
  return new Promise(ok => d.addEventListener('close', () => ok(d.returnValue === 'si'), { once: true }));
}

const menuNuevo = (donde, hojaId) => menu(donde, [{ texto: 'Chat nuevo', nota: 'Ctrl+T', hacer: () => abre(nuevaChat(), hojaId) }, { titulo: 'Tu web' },
  ...WEBS.map(([h, t]) => ({ texto: t, hacer: () => abre(nuevaWeb(h, t), hojaId) }))]);

const DIBUJOS = {
  una: '<rect x="2" y="2" width="28" height="20"/>', columnas: '<rect x="2" y="2" width="13" height="20"/><rect x="17" y="2" width="13" height="20"/>',
  filas: '<rect x="2" y="2" width="28" height="9"/><rect x="2" y="13" width="28" height="9"/>', cuatro: '<rect x="2" y="2" width="13" height="9"/><rect x="17" y="2" width="13" height="9"/><rect x="2" y="13" width="13" height="9"/><rect x="17" y="13" width="13" height="9"/>',
  principal: '<rect x="2" y="2" width="17" height="20"/><rect x="21" y="2" width="9" height="9"/><rect x="21" y="13" width="9" height="9"/>', tres: '<rect x="2" y="2" width="8" height="20"/><rect x="12" y="2" width="8" height="20"/><rect x="22" y="2" width="8" height="20"/>'
};
const NOMBRES = { una: 'Pantalla completa', columnas: 'Dos columnas', filas: 'Dos filas', cuatro: 'Cuatro cuadrantes', principal: 'Una grande y dos', tres: 'Tres columnas' };
const distribuye = n => { Arbol.preset(W, n); pinta(); guarda(); };
$('#b-distribucion').onclick = ev => menu(ev.currentTarget, [{ titulo: 'Distribución' },
  ...Object.keys(NOMBRES).map(n => ({ texto: NOMBRES[n], icono: `<svg viewBox="0 0 32 24">${DIBUJOS[n]}</svg>`, hacer: () => distribuye(n) })),
  { raya: true }, { texto: 'Volver a la anterior', no: !W.anterior && !W.max, hacer: () => { Arbol.restaura(W); pinta(); guarda(); } }]);

function menuPestana(tab, x, y) {
  const h = Arbol.hojaDe(W, tab), p = W.pestanas[tab], otras = Arbol.hojas(W.raiz).filter(o => o !== h);
  const hecho = fn => () => { fn(); pinta(); guarda(); };
  menu({ x, y }, [
    { texto: 'Cambiar nombre', hacer: () => renombra(tab) },
    { texto: 'Duplicar', hacer: hecho(() => Arbol.duplica(W, tab)) },
    { texto: 'Nueva pestaña aquí', hacer: () => abre(nuevaChat(p.ambito), h.id) },
    { raya: true },
    { texto: 'Dividir a la derecha', no: h.tabs.length < 2, hacer: hecho(() => Arbol.divide(W, h.id, 'der', tab)) },
    { texto: 'Dividir abajo', no: h.tabs.length < 2, hacer: hecho(() => Arbol.divide(W, h.id, 'abajo', tab)) },
    ...otras.map((o, i) => ({ texto: 'Mover a ' + nombreSeccion(o), hacer: hecho(() => Arbol.mueve(W, tab, o.id)) })),
    ...otras.map(o => ({ texto: 'Intercambiar sección con ' + nombreSeccion(o), hacer: hecho(() => Arbol.intercambia(W, h.id, o.id)) })),
    { raya: true },
    { texto: 'Cerrar', nota: 'Ctrl+W', hacer: () => cierra(tab) },
    { texto: 'Cerrar las demás de esta sección', no: h.tabs.length < 2, hacer: hecho(() => h.tabs.filter(t => t !== tab).forEach(t => Arbol.cierra(W, t))) },
    { texto: 'Recuperar cerrada', nota: 'Ctrl+Shift+T', no: !W.cerradas.length, hacer: hecho(() => Arbol.recupera(W)) }]);
}
function nombreSeccion(h) {
  const r = rectas().hojas[h.id];
  if (!r) return 'otra sección';
  const v = r.y > 5 ? 'abajo' : r.h < mesa.clientHeight - 10 ? 'arriba' : '', ho = r.x > 5 ? 'derecha' : r.w < mesa.clientWidth - 10 ? 'izquierda' : '';
  return 'la sección ' + ([v, ho].filter(Boolean).join(' ') || 'central');
}

function renombra(tab) {
  const n = capaTiras.querySelector(`.tab[data-tab="${tab}"] span`);
  if (!n) return;
  const p = W.pestanas[tab], i = document.createElement('input');
  const antes = tituloDe(p);
  i.value = antes; i.maxLength = 80; i.className = 'renombra';
  n.replaceWith(i); i.focus(); i.select();
  let hecho = false;
  const fin = bien => { if (hecho) return; hecho = true; if (bien && i.value.trim() !== antes) p.nombre = i.value.trim(); const s = i.closest('.seccion'); if (s) s._h = ''; pintaTiras(); guarda(); };
  i.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') fin(true); if (e.key === 'Escape') fin(false); };
  i.onblur = () => fin(true);
  i.onpointerdown = e => e.stopPropagation();
}

capaTiras.addEventListener('click', ev => {
  const s = ev.target.closest('.seccion');
  if (!s) return;
  const hoja = s.dataset.hoja, b = ev.target.closest('button');
  if (W.foco !== hoja) { W.foco = hoja; pintaTiras(); }
  if (!b) return;
  if (b.dataset.cierra) cierra(b.dataset.cierra);
  else if (b.hasAttribute('data-mas')) menuNuevo(tiras.get(hoja).querySelector('[data-mas]'), hoja);
  else if (b.hasAttribute('data-nuevo-chat')) abre(nuevaChat(), hoja);
  else if (b.hasAttribute('data-nueva-web')) abre(nuevaWeb('', 'Inicio'), hoja);
  else if (b.hasAttribute('data-max')) { Arbol.maximiza(W, hoja); pinta(); guarda(); }
  else if (b.hasAttribute('data-cierra-hoja')) { Arbol.cierraHoja(W, hoja); pinta(); guarda(); }
});
capaTiras.addEventListener('dblclick', ev => {
  const t = ev.target.closest('.tab');
  if (t && !ev.target.closest('button')) renombra(t.dataset.tab);
  else if (ev.target.closest('.tira') && !ev.target.closest('button') && Arbol.hojas(W.raiz).length > 1) { Arbol.maximiza(W, ev.target.closest('.seccion').dataset.hoja); pinta(); guarda(); }
});
capaTiras.addEventListener('contextmenu', ev => {
  const t = ev.target.closest('.tab');
  if (t) { ev.preventDefault(); menuPestana(t.dataset.tab, ev.clientX, ev.clientY); }
});
capaTiras.addEventListener('auxclick', ev => { const t = ev.target.closest('.tab'); if (t && ev.button === 1) cierra(t.dataset.tab); });

/* ---------- arrastrar pestañas (mover, reordenar, dividir) y secciones (intercambiar) ---------- */
const guia = $('#guia');
function destinoEn(x, y, tab) {
  const m = mesa.getBoundingClientRect(), R = rectas();
  const par = Object.entries(R.hojas).find(([, r]) => x - m.left >= r.x && x - m.left <= r.x + r.w && y - m.top >= r.y && y - m.top <= r.y + r.h);
  if (!par) return null;
  const [hoja, r] = par, px = x - m.left - r.x, py = y - m.top - r.y;
  const caja = (cx, cy, w, h) => ({ left: m.left + r.x + cx, top: m.top + r.y + cy, width: w, height: h });
  if (py < ALTO_PESTANAS) {
    const tabs = [...tiras.get(hoja).querySelectorAll('.tab')];
    let i = tabs.findIndex(t => { const b = t.getBoundingClientRect(); return x < b.left + b.width / 2; });
    if (i < 0) i = tabs.length;
    const ref = tabs[i] ? tabs[i].getBoundingClientRect().left : tabs.length ? tabs[tabs.length - 1].getBoundingClientRect().right : m.left + r.x + 6;
    return { hoja, indice: i, caja: { left: ref - 2, top: m.top + r.y + 4, width: 4, height: ALTO_PESTANAS - 8 } };
  }
  const fx = px / r.w, fy = py / r.h;
  const sirve = !(Arbol.hojaDe(W, tab).id === hoja && Arbol.hojaDe(W, tab).tabs.length === 1);
  if (sirve && !W.max) {
    if (fx < .22 && r.w >= Arbol.MIN_ANCHO * 2) return { hoja, lado: 'izq', caja: caja(0, 0, r.w / 2, r.h) };
    if (fx > .78 && r.w >= Arbol.MIN_ANCHO * 2) return { hoja, lado: 'der', caja: caja(r.w / 2, 0, r.w / 2, r.h) };
    if (fy < .25 && r.h >= Arbol.MIN_ALTO * 2) return { hoja, lado: 'arriba', caja: caja(0, 0, r.w, r.h / 2) };
    if (fy > .75 && r.h >= Arbol.MIN_ALTO * 2) return { hoja, lado: 'abajo', caja: caja(0, r.h / 2, r.w, r.h / 2) };
  }
  return { hoja, caja: caja(0, 0, r.w, r.h) };
}

capaTiras.addEventListener('pointerdown', ev => {
  if (ev.button !== 0 || ev.target.closest('button,input')) return;
  const t = ev.target.closest('.tab'), tira = ev.target.closest('.tira');
  if (!t && !(tira && Arbol.hojas(W.raiz).length > 1)) return;
  const tab = t && t.dataset.tab, hoja = ev.target.closest('.seccion').dataset.hoja;
  const x0 = ev.clientX, y0 = ev.clientY;
  let destino = null, lleva = false;
  if (tab && Arbol.enfocada(W).activa !== tab) elige(tab);
  const mueve = e => {
    if (!lleva && Math.hypot(e.clientX - x0, e.clientY - y0) < 7) return;
    lleva = true;
    document.body.classList.add('arrastrando');
    if (tab) destino = destinoEn(e.clientX, e.clientY, tab);
    else {
      const d = destinoEn(e.clientX, e.clientY, W.pestanas && Arbol.hojas(W.raiz).find(h => h.id === hoja).activa || Object.keys(W.pestanas)[0]);
      destino = d && d.hoja !== hoja ? { hoja: d.hoja, caja: tiras.get(d.hoja).getBoundingClientRect() } : null;
    }
    guia.hidden = !destino;
    if (destino) for (const k of ['left', 'top', 'width', 'height']) guia.style[k] = destino.caja[k] + 'px';
  };
  const suelta = e => {
    removeEventListener('pointermove', mueve); removeEventListener('pointerup', suelta); removeEventListener('pointercancel', suelta);
    document.body.classList.remove('arrastrando'); guia.hidden = true;
    if (!lleva || !destino || e.type === 'pointercancel') return;
    if (!tab) Arbol.intercambia(W, hoja, destino.hoja);
    else if (destino.lado) Arbol.divide(W, destino.hoja, destino.lado, tab);
    else Arbol.mueve(W, tab, destino.hoja, destino.indice);
    pinta(); guarda();
  };
  addEventListener('pointermove', mueve); addEventListener('pointerup', suelta); addEventListener('pointercancel', suelta);
});

/* ---------- separadores ---------- */
capaSep.addEventListener('pointerdown', ev => {
  const s = ev.target.closest('.sep');
  if (!s) return;
  ev.preventDefault();
  const { nodo, i, total } = s.dataset, eje = s.classList.contains('x') ? 'clientX' : 'clientY';
  const pesos = Arbol.busca(W.raiz, nodo).pesos.slice(), desde = ev[eje];
  document.body.classList.add('arrastrando', s.classList.contains('x') ? 'ancho' : 'alto');
  const mueve = e => { Arbol.busca(W.raiz, nodo).pesos = pesos.slice(); Arbol.ajusta(W, nodo, +i, e[eje] - desde, +total); pinta(); };
  const suelta = () => { removeEventListener('pointermove', mueve); removeEventListener('pointerup', suelta); document.body.classList.remove('arrastrando', 'ancho', 'alto'); guarda(); };
  addEventListener('pointermove', mueve); addEventListener('pointerup', suelta);
});

/* ---------- atajos ---------- */
function comando(c) {
  if (!dentro || $('dialog[open]')) return;
  const h = Arbol.enfocada(W);
  if (c === 'nueva') abre(nuevaChat());
  else if (c === 'cierra') cierra(h.activa);
  else if (c === 'agenda') abreAgenda();
  else if (c === 'recupera') { const t = Arbol.recupera(W); if (t) { pinta(); enfoca(t); } }
  else if (c === 'maximiza') { Arbol.maximiza(W, h.id); pinta(); }
  else if (c === 'siguiente' || c === 'anterior') {
    const todas = Arbol.hojas(W.raiz).flatMap(x => x.tabs);
    if (todas.length) elige(todas[(todas.indexOf(h.activa) + (c === 'siguiente' ? 1 : -1) + todas.length) % todas.length]);
  } else if (c.startsWith('ir')) {
    const t = Arbol.hojas(W.raiz).flatMap(x => x.tabs)[+c.slice(2) - 1];
    if (t) elige(t);
  }
  guarda();
}

/* ---------- consulta de estado: una por categoría, repartida a sus pestañas ---------- */
let consultando = false, ultima = 0, pendiente = false;
async function consulta(ya) {
  if (!dentro) return;
  if (consultando) { if (ya) pendiente = true; return; }
  const chats = [...vistas.values()].map(v => v.chat).filter(Boolean);
  // también las pestañas restauradas que aún no se han visto, para no perder sus avisos
  for (const [t, p] of Object.entries(W.pestanas)) if (p.tipo === 'chat' && p.chat && !vistas.has(t)) creaVista(p).then(() => vistas.get(t).nodo.classList.add('oculta'));
  const hay = chats.some(c => c.ocupado || (c.p.chat && !c.consultado));
  if (!ya && Date.now() - ultima < (hay ? 900 : 8000)) return;
  consultando = true; ultima = Date.now();
  const visibles = new Set(Arbol.hojas(W.raiz).map(h => h.activa));
  const porAmbito = new Map();
  for (const c of chats) if (c.ocupado || visibles.has(c.p.id) || !c.consultado) (porAmbito.get(c.p.ambito) || porAmbito.set(c.p.ambito, []).get(c.p.ambito)).push(c);
  let fallos = 0;
  await Promise.all([...porAmbito].map(async ([ambito, lista]) => {
    const s = await window.stz.api('GET', 'estado?ambito=' + encodeURIComponent(ambito));
    if (s.error) { if (s.red) fallos++; return; }
    for (const c of lista) if (c.p.ambito === ambito) { c.consultado = true; c.recibe(s); if (c.porCargar) c.carga(); }
  }));
  consultando = false;
  if (porAmbito.size) conexion(fallos === 0);
  pintaTiras();
  if (pendiente) { pendiente = false; consulta(true); }
}
function conexion(bien) {
  offline = bien ? 0 : offline + 1;
  $('#sinred').hidden = offline < 2;
}
setInterval(() => consulta(false), 500);
addEventListener('online', () => consulta(true));
addEventListener('offline', () => conexion(false));

/* ---------- arranque, sesión y cuenta ---------- */
const pantallas = v => { document.body.classList.toggle('sin-foxy', v !== 'app'); $('#sitio-campana').hidden = $('#b-chatapps').hidden = $('#b-gym').hidden = $('#b-agenda').hidden = $('#b-distribucion').hidden = $('#b-cuenta').hidden = v !== 'app'; for (const id of ['cargando', 'login', 'fallo-red', 'app']) $('#' + id).hidden = id !== v; };

async function entraEnLaMesa() {
  pantallas('app');
  dentro = true;
  await Datos.refresca();
  const guardada = await window.stz.mesaLee();
  W = guardada ? Arbol.carga(guardada, limpiaPestana) : Arbol.nueva();
  if (!Object.keys(W.pestanas).length && !W.raiz.hijos) Arbol.abre(W, nuevaChat());
  pinta();
  consulta(true);
  intro();
}

/* la cinemática, una sola vez al abrir la app, por encima de la mesa */
let introHecha = false;
async function intro() {
  if (introHecha) return;
  introHecha = true;
  const u = await window.stz.webUrl('cine');
  if (!u || !dentro) return;
  const web = document.createElement('webview');
  web.id = 'intro';
  web.setAttribute('partition', u.particion);
  web.setAttribute('src', u.url);
  const quita = () => { clearTimeout(tope); web.classList.add('sale'); setTimeout(() => web.remove(), 450); };
  const tope = setTimeout(quita, 90000);
  web.addEventListener('console-message', e => { if (e.message === 'stz-cine:fin') quita(); });
  web.addEventListener('did-fail-load', e => { if (e.isMainFrame && e.errorCode !== -3) quita(); });
  document.body.append(web);
}

function saleDeLaMesa(motivo) {
  dentro = false;
  for (const v of vistas.values()) v.nodo.remove();
  vistas.clear();
  for (const n of tiras.values()) n.remove();
  tiras.clear();
  capaSep.innerHTML = ''; cierraMenu();
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  W = Arbol.nueva();
  document.querySelector('#intro')?.remove();
  $('#clave').value = '';
  const e = $('#error');
  e.hidden = !motivo; e.textContent = motivo || '';
  pantallas('login');
}

async function arranca() {
  pantallas('cargando');
  const r = await window.stz.arranca();
  nombreApp = r.nombre;
  document.title = r.nombre;
  document.querySelectorAll('[data-nombre]').forEach(n => n.textContent = r.nombre);
  $('#version').textContent = 'Versión ' + r.version;
  $('#servidor').value = r.servidor;
  window.STZ_ARCHIVOS = r.servidor + '/stormz/api/construido/'; window.STZ_FOTO = ruta => window.stz.foto(ruta);
  if (r.plataforma === 'darwin') document.body.classList.add('mac');
  if (!r.cifrado) { $('#recordar').disabled = true; $('#nota-recordar').textContent = 'Este equipo no permite guardar la sesión cifrada.'; }
  if (r.estado === 'dentro') entraEnLaMesa();
  else if (r.estado === 'sinred') pantallas('fallo-red');
  else saleDeLaMesa(r.motivo);
}
$('#reintenta').onclick = arranca;

/* ---------- calendario ---------- */
// si ya hay una pestaña con el calendario se va a ella, para no abrir una por cada clic
function abreAgenda() {
  const ya = Object.values(W.pestanas).find(p => p.tipo === 'web' && p.hash === '#/agenda');
  if (ya) elige(ya.id); else abre(nuevaWeb('#/agenda', 'Calendario'));
}
$('#b-agenda').onclick = abreAgenda;
function abreGym() {
  const ya = Object.values(W.pestanas).find(p => p.tipo === 'web' && p.hash === '#/gym');
  if (ya) elige(ya.id); else abre(nuevaWeb('#/gym', 'GYM'));
}
$('#b-gym').onclick = abreGym;
$('#b-chatapps').onclick = () => {
  const ya = Object.values(W.pestanas).find(p => p.tipo === 'chat' && p.ambito === 'apps');
  if (ya) elige(ya.id); else abre(nuevaChat('apps'));
};
/* ---------- campanita ---------- */
let version = null;   // actualización ya descargada y firmada, esperando reinicio
const campana = Notis.monta({
  pide: (ruta, cuerpo) => (dentro ? window.stz.api(cuerpo ? 'POST' : 'GET', ruta, cuerpo) : Promise.resolve(null)),
  sitio: $('#sitio-campana'),
  alIr: h => (h === '#/agenda' ? abreAgenda() : h === '#/gym' ? abreGym() : abre(nuevaWeb(h, (WEBS.find(w => w[0] === h) || [0, 'Stormz'])[1]))),
  locales: () => (version ? [{ id: 'version-' + version, prioridad: 2, titulo: '✨ Versión ' + version + ' lista', texto: 'Ya se descargó sola. Reinicia para usarla.', boton: 'Toca para reiniciar', cuando: Date.now() / 1000, hacer: () => window.stz.actualiza('instala') }] : []),
  // notificación de Windows para lo importante
  alNuevo: a => { if (a.prioridad <= 2 || a.fiesta) window.stz.avisa({ titulo: a.titulo, cuerpo: a.texto, pestana: null }); }
});
$('#otra-cuenta').onclick = async () => { await window.stz.sal(); saleDeLaMesa(); };

$('#f-login').onsubmit = async ev => {
  ev.preventDefault();
  const b = $('#entrar'), e = $('#error');
  if (!$('#usuario').value.trim() || !$('#clave').value) { e.hidden = false; e.textContent = 'Escribe tu usuario y tu contraseña.'; return; }
  b.disabled = true; b.innerHTML = '<span class="giro"></span>Entrando…'; e.hidden = true;
  const r = await window.stz.entra({ servidor: $('#servidor').value.trim(), usuario: $('#usuario').value.trim(), clave: $('#clave').value, recordar: $('#recordar').checked });
  b.disabled = false; b.textContent = 'Iniciar sesión';
  if (r.error) { e.hidden = false; e.textContent = r.error; return; }
  $('#clave').value = '';
  await entraEnLaMesa();
};

window.stz.alPerderSesion(saleDeLaMesa);
window.stz.alComando(comando);
window.stz.alAbrirWeb(url => { try { const u = new URL(url); const h = u.pathname.startsWith('/stormz') ? u.hash : 'fabrica'; abre(nuevaWeb(h, 'Stormz')); } catch (e) { /* dirección rara: se ignora */ } });
window.stz.alIrPestana(t => { if (W.pestanas[t]) elige(t); });
addEventListener('keydown', ev => { if (ev.key === 'Escape') cierraMenu(); });
new ResizeObserver(() => pinta()).observe(mesa);

/* cuenta y dispositivos */
const fecha = s => new Date(s * 1000).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
async function pintaCuenta(datos) {
  const d = datos || await window.stz.cuenta('sesiones');
  const caja = $('#lista-sesiones');
  if (d.error) { caja.innerHTML = `<p class="c-fallo">${esc(d.error)}</p>`; return; }
  caja.innerHTML = d.sesiones.map(s => `<div class="sesion ${s.estado}"><div><b>${esc(s.nombre)}${s.actual ? ' <em>este equipo</em>' : ''}</b>
    <small>${esc(s.so)} · IP ${esc(s.ip)}${s.ips_anteriores.length ? ' (antes ' + esc(s.ips_anteriores.join(', ')) + ')' : ''}</small>
    <small>Entró ${fecha(s.inicio)} · última actividad ${fecha(s.actividad)} · ${s.recordar ? 'recordada' : 'temporal'}</small>
    ${s.aviso ? `<small class="aviso">⚠ ${esc(s.aviso)}</small>` : ''}</div><span>${esc(s.estado)}</span>
    ${s.estado === 'activa' && !s.actual ? `<button type="button" data-revoca="${s.id}">Cerrar</button>` : ''}</div>`).join('');
}
$('#b-cuenta').onclick = async () => {
  $('#cuenta').showModal();
  $('#inicio-windows').checked = await window.stz.inicioWindows();
  pintaCuenta();
};
$('#lista-sesiones').onclick = async ev => { const b = ev.target.closest('[data-revoca]'); if (b) { b.disabled = true; pintaCuenta(await window.stz.cuenta('revoca', { sesion: b.dataset.revoca })); } };
$('#cierra-otras').onclick = async () => pintaCuenta(await window.stz.cuenta('revoca', { otras: true }));
$('#inicio-windows').onchange = ev => window.stz.inicioWindows(ev.target.checked);
$('#cerrar-sesion').onclick = async () => {
  $('#cuenta').close();
  if (!await confirma('¿Cerrar la sesión en este equipo? Las tareas en la VPS siguen corriendo.')) return;
  guardaYa();
  await window.stz.sal();
  saleDeLaMesa();
};

/* actualizaciones */
let fase = '';
window.stz.alActualizar(a => {
  fase = a.fase;
  if (a.fase === 'lista') { version = a.version; campana.refresca(); }
  const b = $('#b-actualiza'), t = $('#estado-actualiza');
  b.hidden = !['disponible', 'descargando', 'lista'].includes(a.fase);
  b.textContent = a.fase === 'lista' ? 'Reiniciar para actualizar' : a.fase === 'descargando' ? `Descargando ${a.pct || 0}%` : `Actualizar a ${a.version}`;
  b.disabled = a.fase === 'descargando';
  t.textContent = a.fase === 'al-dia' ? 'Tienes la última versión.' : a.fase === 'error' ? a.error : a.fase === 'buscando' ? 'Buscando…' : a.fase === 'disponible' ? 'Hay una versión nueva: ' + a.version : a.fase === 'lista' ? 'Descargada y verificada.' : '';
});
$('#b-actualiza').onclick = () => window.stz.actualiza(fase === 'lista' ? 'instala' : 'descarga');
$('#busca-actualiza').onclick = () => window.stz.actualiza('busca');

arranca();
