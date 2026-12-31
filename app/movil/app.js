'use strict';
/* App del iPhone. El chat (chat.js) es el mismo de Windows y el calendario (agenda.js) el mismo de la web.
   La sesión va en cookies que este código no puede leer. */
const $ = s => document.querySelector(s);
const API = '/stormz/movil-api/', AUTH = '/stormz/app-auth/';
window.STZ_ARCHIVOS = API + 'construido/';

const memoria = (k, v) => {
  try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; }
};
const equipo = () => {
  const galleta = n => (document.cookie.match(new RegExp('(?:^|; )' + n + '=([\\w-]+)')) || [])[1];
  const id = memoria('stz-equipo') || galleta('stz-equipo') || crypto.randomUUID();
  // el sistema también se recuerda: «ver como computadora» no debe cerrar la sesión
  const so = memoria('stz-so') || galleta('stz-so') || (/iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) ? 'iPad' : 'Teléfono');
  memoria('stz-equipo', id); memoria('stz-so', so);
  for (const [n, v] of [['stz-equipo', id], ['stz-so', so]]) document.cookie = `${n}=${v}; Path=/stormz-app/movil; Max-Age=34560000; Secure; SameSite=Strict`;
  return { id, nombre: so, so, app: 'movil' };
};
const red = () => ({ error: 'Sin conexión.', red: true });
const marcaRed = bien => { $('#sinred').hidden = bien; };

async function llama(url, opciones) {
  try {
    const r = await fetch(url, Object.assign({ cache: 'no-store', credentials: 'same-origin' }, opciones));
    marcaRed(true);
    return r;
  } catch (e) { marcaRed(false); return null; }
}
const manda = (url, cuerpo) => llama(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Stormz': '1' }, body: JSON.stringify(cuerpo) });

/* el acceso dura 10 min: se renueva solo, una sola vez a la vez */
let renovando = null;
const renueva = () => renovando || (renovando = manda(AUTH + 'renueva', { web: true, dispositivo: equipo() })
  .then(r => (!r ? 'red' : r.ok ? 'bien' : r.status === 401 || r.status === 403 || r.status === 400 ? 'fuera' : 'red'))
  .finally(() => { renovando = null; }));

async function pide(url, opciones) {
  let r = await llama(url, opciones);
  if (r && r.status === 401) {
    const e = await renueva();
    if (e === 'fuera') { muestraEntrada('Tu sesión terminó. Entra de nuevo.'); return { error: 'Sesión cerrada.' }; }
    if (e === 'red') return red();
    r = await llama(url, opciones);
  }
  if (!r) return red();
  try { return await r.json(); } catch (e) { return { error: 'El servidor no contestó bien.' }; }
}
const api = (metodo, ruta, cuerpo) => pide(API + ruta, metodo === 'POST'
  ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Stormz': '1' }, body: JSON.stringify(cuerpo) } : undefined);

// lo que chat.js espera de su plataforma
window.stz = {
  api,
  adjunta: (nombre, datos) => pide(API + 'adjunta?nombre=' + encodeURIComponent(nombre), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Stormz': '1' }, body: datos }),
  juegos: () => pide('/stormz/movil-datos.json')
};
const pideAgenda = (ruta, cuerpo) => api(cuerpo ? 'POST' : 'GET', ruta, cuerpo);
let gimnasio;

/* ---------- entrada ---------- */
let dentro = false;
function pantalla(n) { document.body.classList.toggle('sin-foxy', n !== 'app'); $('#carga').hidden = n !== 'carga'; $('#entrada').hidden = n !== 'entrada'; $('#app').hidden = n !== 'app'; }
function muestraEntrada(motivo) {
  dentro = false; pantalla('entrada');
  const f = $('#entrada-fallo'); f.hidden = !motivo; f.textContent = motivo || '';
}
$('#entrada').onsubmit = async ev => {
  ev.preventDefault();
  const f = ev.target, b = f.querySelector('button'), m = $('#entrada-fallo');
  b.disabled = true; m.hidden = true;
  const r = await manda(AUTH + 'entra', { web: true, usuario: f.usuario.value.trim(), clave: f.clave.value, recordar: f.recordar.checked, dispositivo: equipo() });
  const d = r ? await r.json().catch(() => ({})) : {};
  b.disabled = false;
  if (!r || !r.ok || d.error) { m.hidden = false; m.textContent = d.error || (r ? 'No se pudo entrar.' : 'Sin conexión.'); return; }
  f.clave.value = '';
  arranca();
};

/* ---------- chats (la misma clase que Windows) ---------- */
let chat = null, ultimoEstado = 0;
const vacio = ambito => ({ id: 'movil', ambito, chat: null, titulo: '', modelo: 'claude-sonnet-5-6', esfuerzo: 'medium', borrador: '' });
const al = {
  cambio() { if (chat) memoria('stz-chat', chat.p); },
  consulta: () => consulta(true),
  confirma: async t => window.confirm(t),
  historial() { cierraChat(); },
  termino() { Datos.refresca().then(pintaLista); }
};
async function consulta(ya) {
  if (!dentro || !chat || document.hidden) return;
  if (!ya && !chat.ocupado && Date.now() - ultimoEstado < 6000) return;
  ultimoEstado = Date.now();
  const c = chat, s = await api('GET', 'estado?ambito=' + encodeURIComponent(c.p.ambito));
  if (s.activas && chat === c) { if (c.porCargar) c.carga(); c.recibe(s); }
}
function abreChat(p) {
  if (!chat || chat.p.chat !== p.chat || !p.chat) {
    if (chat) chat.el.remove();
    chat = new Chat(p, $('#hueco'), al);
    memoria('stz-chat', p);
  }
  muestraChat();
}
function muestraChat() {
  $('#abierto').classList.remove('sale');
  $('#lista').hidden = true; $('#abierto').hidden = false; $('#fab').hidden = true;
  consulta(true);
}
function cierraChat() {
  const v = $('#abierto');
  if (v.hidden) return Datos.refresca().then(pintaLista);
  v.classList.add('sale');
  setTimeout(() => { if (!v.classList.contains('sale')) return; v.hidden = true; v.classList.remove('sale'); $('#lista').hidden = false; $('#fab').hidden = false; Datos.refresca().then(pintaLista); }, 260);
}
$('#volver').onclick = cierraChat;

const fecha = s => new Date(s * 1000).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' });
let filtro = '';
function pintaLista() {
  // los chats antiguos de «La web» siguen en la lista aunque aquí ya no se creen nuevos
  const cats = [...Datos.categorias(), 'web'].filter(a => Datos.chats.some(c => Datos.seccion(c) === a));
  if (!cats.includes(filtro)) filtro = '';
  const chats = Datos.chats.filter(c => !filtro || Datos.seccion(c) === filtro);
  const actual = chat && chat.p;
  const pildora = (a, t) => `<button type="button" data-filtro="${esc(a)}" aria-pressed="${filtro === a}" style="--c:${a ? Datos.color(a) : '#b9a6ff'}">${esc(t)}</button>`;
  $('#lista').innerHTML = `<h2>Tus <em>chats</em></h2>
    <div class="filtros">${pildora('', 'Todos')}${cats.map(a => pildora(a, Datos.rotulo(a))).join('')}</div>
    ${actual && (actual.chat || actual.borrador) ? `<button type="button" class="seguir" data-sigue style="--c:${Datos.color(actual.ambito)}"><small>Sigue donde ibas</small><b>${esc(actual.titulo || 'Chat nuevo')}</b><i>→</i></button>` : ''}
    <div class="hilos">${chats.map((c, i) => { const a = Datos.seccion(c), t = c.titulo || 'Chat'; return `<button type="button" class="hilo" data-chat="${esc(c.id)}" style="--c:${Datos.color(a)};--i:${Math.min(i, 12)}"><span>${esc(([...t.matchAll(/[\p{L}\p{N}]/gu)][0] || ['✦'])[0].toUpperCase())}</span><div><b>${esc(t)}</b><small><em>${esc(Datos.rotulo(a))}</em> · ${fecha(c.fecha)}</small></div></button>`; }).join('') || '<p class="nada">Aún no hay chats.<br>Toca «Nuevo» y empieza uno ✨</p>'}</div>
    <button type="button" class="nuevo" data-nuevo="${esc(filtro && filtro !== 'web' ? filtro : 'claude')}">＋ Nuevo</button>`;
}
$('#lista').onclick = ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  if ('filtro' in b.dataset) { filtro = b.dataset.filtro; pintaLista(); }
  else if (b.dataset.nuevo) abreChat(vacio(b.dataset.nuevo));
  else if (b.dataset.chat) { const c = Datos.chats.find(x => x.id === b.dataset.chat); abreChat(Object.assign(vacio(Datos.seccion(c)), { chat: c.id, titulo: c.titulo })); }
  else if ('sigue' in b.dataset) muestraChat();
};
function hablaCon(texto) {
  location.hash = '#/chats';
  if (chat) { chat.el.remove(); chat = null; }
  abreChat(Object.assign(vacio('claude'), { borrador: texto }));
  setTimeout(() => chat.q('textarea').focus(), 100);
}

/* el botón flotante abre el chat de las apps */
$('#fab').onclick = async () => {
  await Datos.refresca();
  const ultimo = Datos.chats.find(c => c.seccion === 'apps');
  const p = chat && chat.p.ambito === 'apps' ? chat.p : Object.assign(vacio('apps'), ultimo ? { chat: ultimo.id, titulo: ultimo.titulo } : {});
  location.hash = '#/chats';
  setTimeout(() => abreChat(p));
};

/* ---------- campanita y versión nueva ---------- */
let version = null, nueva = false;
async function miraVersion() {
  if (document.hidden) return;
  const r = await llama('version.txt');
  if (!r || !r.ok) return;
  const v = (await r.text()).trim();
  if (!version) version = v; else if (v !== version && !nueva) { nueva = v; campana.refresca(); }
}
let campana = { refresca() {} };
function montaCampana() {
  campana = Notis.monta({
    pide: (ruta, cuerpo) => (dentro ? api(cuerpo ? 'POST' : 'GET', ruta, cuerpo) : Promise.resolve(null)),
    sitio: $('#sitio-campana'),
    alIr: h => { if (h === '#/agenda' || h === '#/gym') location.hash = h; else location.href = '/stormz/' + h; },
    locales: () => (nueva ? [{ id: 'version-' + nueva, prioridad: 2, titulo: '✨ Hay una versión nueva', texto: 'Ya está lista. Reinicia la app para usarla.', boton: 'Toca para reiniciar', cuando: Date.now() / 1000, hacer: () => location.reload() }] : [])
  });
  miraVersion();
  setInterval(miraVersion, 60000);
}

/* ---------- inicio y más ---------- */
async function pintaInicio() {
  const [a, d, g] = await Promise.all([api('GET', 'agenda'), window.stz.juegos(), api('GET', 'gym')]);
  if (a.error && d.error) return;
  const ahora = Date.now(), ya = new Date(), h = ya.getHours();
  const hoy = a.hoy || '';
  const citas = (a.citas || []).filter(c => new Date(`${c.fecha}T${c.hora}:00`).getTime() + c.duracion * 60000 > ahora);
  const dia = f => f === hoy ? 'Hoy' : new Date(f + 'T12:00:00').toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric' });
  const plan = g && !g.error && g.plan, r = plan && g.rango;
  const pct = r ? (r.sigue ? Math.round((g.xp - r.base) / (r.sigue.xp - r.base) * 100) : 100) : 0;
  // lo que sigue: comidas, gym y recordatorios que faltan hoy, y después las citas
  const falta = plan ? g.eventos.filter(x => x.hora >= g.ahora && !(x.tipo === 'comida' && g.comidas_hoy.includes(x.i)) && !(x.tipo === 'gym' && g.gym_hoy) && !(x.tipo === 'peso' && g.peso.hoy))
    .map(x => ({ cuando: x.hora, sub: 'Hoy', t: x.nombre, ico: x.tipo === 'comida' ? '🍽️' : x.tipo === 'gym' ? '💪' : x.tipo === 'peso' ? '⚖️' : '🔔', va: '#/gym', c: '#ff8a4c' })) : [];
  const linea = [...falta, ...citas.map(c => ({ cuando: c.hora, sub: dia(c.fecha), t: c.titulo, ico: '📅', va: '#/agenda', c: '#9d7bff' }))].slice(0, 4);
  const ultimo = Datos.chats[0] || (d.chats || []).find(c => c.web);
  const html = `<header class="saludo"><small>${esc(ya.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }))}</small><h1>${h < 12 ? 'Buenos<em>días</em>' : h < 19 ? 'Buenas<em>tardes</em>' : 'Buenas<em>noches</em>'}</h1></header>
    <div class="acciones">
      <a href="#/gym" class="heroe" style="--r:${r ? r.color : '#ff6a5c'};--p:${pct}">
        <div class="aro"><div><b>${plan ? g.racha : '💪'}</b>${plan ? '<small>🔥 racha</small>' : ''}</div></div>
        <div class="heroe-t"><small>${plan ? 'Tu rango' : 'GYM'}</small><b>${plan ? r.nombre : 'Arma tu rutina'}</b><span>${plan ? (r.sigue ? `${r.sigue.xp - g.xp} XP para ${r.sigue.nombre}` : 'Lo más alto 👑') : 'Racha, rangos y avisos'}</span></div></a>
      <a href="#/agenda" class="cubo fecha"><small>${esc(ya.toLocaleDateString('es-MX', { month: 'short' }))}</small><b>${ya.getDate()}</b><span>${citas.length ? citas.length + (citas.length === 1 ? ' cita' : ' citas') : 'Agenda libre'}</span></a>
      <button type="button" class="cubo orbe" data-a="habla"><i></i><b>Dile a<br>Claude</b></button>
    </div>
    <h3>Lo que sigue</h3>
    <div class="linea">${linea.map(x => `<a href="${x.va}" style="--c:${x.c}"><time><b>${esc(x.cuando)}</b><small>${esc(x.sub)}</small></time><i></i><span>${x.ico} ${esc(x.t)}</span></a>`).join('') || '<p class="calma">Todo tranquilo por ahora ✨</p>'}</div>
    ${ultimo ? `<a href="#/chats" class="charla"><small>Última charla</small><b>${esc(ultimo.titulo || 'Chat')}</b><i>→</i></a>` : ''}
    <h3>Tus juegos</h3>
    <div class="carril">${(d.juegos || []).map((j, i) => `<div style="--c:${['#8b6bff', '#ff4d8d', '#3ea6ff', '#3ee6d0', '#ff8a4c'][i % 5]}"><em>${esc([...j.nombre][0] || '?')}</em><b>${esc(j.nombre)}</b><small>${esc(j.grupo || 'Roblox')}</small></div>`).join('') || '<p class="calma">Sin juegos todavía.</p>'}</div>`;
  const v = $('#v-inicio');
  if (v._h !== html) { v._h = html; v.innerHTML = html; }
}
$('#v-inicio').onclick = ev => { if (ev.target.closest('[data-a="habla"]')) hablaCon('Agéndame '); };

const instalada = () => navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const bytes = b64 => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function estadoAvisos() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return instalada() ? 'no' : 'instala';
  if (Notification.permission === 'denied') return 'negado';
  const r = await navigator.serviceWorker.ready;
  return Notification.permission === 'granted' && await r.pushManager.getSubscription() ? 'si' : 'apagado';
}
async function activaAvisos() {
  if (await Notification.requestPermission() !== 'granted') return 'No diste permiso para los avisos.';
  const a = await api('GET', 'agenda');
  if (!a.llave) return a.error || 'No se pudo activar.';
  try {
    const r = await navigator.serviceWorker.ready;
    const s = await r.pushManager.getSubscription() || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(a.llave) });
    const g = await api('POST', 'agenda/suscribe', s.toJSON());
    if (g.error) return g.error;
    const p = await api('POST', 'agenda/prueba', { x: 1 });
    return p.error || 'Listo. Te acaba de llegar uno de prueba.';
  } catch (e) { return 'No se pudo activar en este teléfono.'; }
}
async function pintaMas(mensaje = '') {
  const e = await estadoAvisos();
  const textos = { si: 'Activados ✓ Te aviso un día antes de cada cita.', apagado: 'Actívalos para que te lleguen un día antes.', negado: 'Los bloqueaste. Actívalos en Ajustes → Notificaciones → Stormz.', no: 'Este teléfono no admite avisos (hace falta iOS 16.4 o más).', instala: 'Primero agrega la app a tu pantalla de inicio.' };
  const fila = (ico, c, t, p, pie) => `<section style="--c:${c}"><span>${ico}</span><div><b>${t}</b><p>${p}</p>${pie || ''}</div></section>`;
  $('#v-mas').innerHTML = `<h2>Más <em>cosas</em></h2><div class="ajustes">
    ${fila('🔔', '#ffd54a', 'Avisos', textos[e], (e === 'apagado' || e === 'si' ? `<button type="button" data-a="avisos">${e === 'si' ? 'Mandar uno de prueba' : 'Activar avisos'}</button>` : '') + (mensaje ? `<p class="nota">${esc(mensaje)}</p>` : ''))}
    ${instalada() ? '' : fila('📲', '#3ee6d0', 'Instálala', 'En Safari toca <b>Compartir</b> (el cuadro con flecha) y luego <b>Agregar a inicio</b>.')}
    ${fila('🖥️', '#3ea6ff', 'Web completa', 'Minecraft, monetización, Studio y lo demás.', '<a href="/stormz/">Abrir →</a>')}
    ${fila('👤', '#ff4d8d', 'Sesión', 'También puedes cerrarla desde la app de Windows, en «Cuenta».', '<button type="button" data-a="salir">Cerrar sesión</button>')}</div>`;
}
$('#v-mas').onclick = async ev => {
  const b = ev.target.closest('[data-a]');
  if (!b) return;
  if (b.dataset.a === 'avisos') { b.disabled = true; pintaMas(await activaAvisos()); }
  else if (window.confirm('¿Cerrar la sesión en este teléfono?')) {
    await renueva(); await manda(AUTH + 'salir', { web: true });
    memoria('stz-chat', null); location.hash = ''; location.reload();
  }
};

/* ---------- navegación y arranque ---------- */
let calendario = null;
function ve() {
  if (!dentro) return;
  const v = (location.hash.match(/^#\/(inicio|chats|agenda|gym|mas)$/) || [])[1] || 'inicio';
  for (const s of ['inicio', 'chats', 'agenda', 'gym', 'mas']) $('#v-' + s).hidden = s !== v;
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('si', a.dataset.v === v));
  if (v === 'inicio') pintaInicio();
  if (v === 'mas') pintaMas();
  if (v === 'chats') Datos.refresca().then(pintaLista);
  if (v === 'gym') { if (!gimnasio) gimnasio = Gym.monta($('#gym'), { pide: pideAgenda }); else gimnasio.carga(); }
  if (v === 'agenda') { if (!calendario) calendario = Agenda.monta($('#calendario'), { pide: pideAgenda, alPedirClaude: hablaCon }); else calendario.carga(); }
}
let avisando = false;
async function arranca() {
  const r = await api('GET', 'agenda');
  if (r.red) { pantalla('carga'); marcaRed(false); setTimeout(arranca, 4000); return; }
  if (r.error) { if (!dentro) muestraEntrada($('#entrada-fallo').textContent); return; }
  dentro = true; pantalla('app'); intro();
  await Datos.refresca();
  const p = memoria('stz-chat');
  if (p && !chat) { chat = new Chat(p, $('#hueco'), al); }
  if (!avisando) { avisando = true; montaCampana(); }
  ve();
}
addEventListener('hashchange', ve);
addEventListener('online', () => { marcaRed(true); if (dentro) ve(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && dentro) { consulta(true); ve(); } });
setInterval(() => consulta(false), 1000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
pantalla('carga');
arranca().then(() => { if (!dentro && $('#entrada').hidden && !$('#carga').hidden) muestraEntrada(''); });

/* la cinemática, una sola vez al abrir la app */
var introHecha;
function intro() {
  if (introHecha || localStorage.getItem('stz-sin-intro')) return;
  introHecha = true;
  const f = document.createElement('iframe');
  f.id = 'intro'; f.title = 'Resumen del día'; f.allow = 'autoplay'; f.src = '/stormz/?cine=1';
  const quita = () => { removeEventListener('message', oye); clearTimeout(tope); f.classList.add('sale'); setTimeout(() => f.remove(), 450); };
  const oye = e => { if (e.origin === location.origin && e.source === f.contentWindow && e.data === 'stz-cine:fin') quita(); };
  const tope = setTimeout(quita, 90000);
  addEventListener('message', oye);
  document.body.append(f);
}
