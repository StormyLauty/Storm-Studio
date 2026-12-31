'use strict';
const { app, BrowserWindow, ipcMain, safeStorage, session, protocol, net, shell, Menu, Notification, dialog, nativeImage, clipboard } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { Sesion } = require('./sesion');
const actualiza = require('./actualiza');
const config = require('../config.json');

const PRUEBAS = !app.isPackaged && process.env.STZ_PRUEBAS === '1';
if (process.env.STZ_DATOS && PRUEBAS) app.setPath('userData', process.env.STZ_DATOS);
app.setName(config.nombre);
app.setAppUserModelId(config.id);
protocol.registerSchemesAsPrivileged([{ scheme: 'stz', privileges: { standard: true, secure: true, supportFetchAPI: false } }]);
if (!app.requestSingleInstanceLock()) app.quit();

let ventana = null, sesion = null;
const INTERFAZ = path.join(__dirname, '..', 'interfaz');
const PARTICIONES = ['persist:stormz', 'stormz-temporal'];
const envia = (canal, datos) => { if (ventana && !ventana.isDestroyed()) ventana.webContents.send(canal, datos); };
const sistema = () => (process.platform === 'win32' ? 'Windows ' + (Number(os.release().split('.')[2]) >= 22000 ? '11' : '10') : os.type()) + ' ' + os.release();

/* ---------- las pestañas «Web»: tu web actual, con el token puesto desde aquí ---------- */
const preparadas = new Set();
function preparaParticion(nombre) {
  if (preparadas.has(nombre)) return;
  preparadas.add(nombre);
  const s = session.fromPartition(nombre);
  s.webRequest.onBeforeSendHeaders((d, sigue) => {
    const h = d.requestHeaders;
    let u; try { u = new URL(d.url); } catch (e) { return sigue({ requestHeaders: h }); }
    const mio = sesion.servidor && u.host === new URL(sesion.servidor).host && ['https:', 'wss:', 'http:', 'ws:'].includes(u.protocol);
    if (!mio || !u.pathname.startsWith('/stormz/') || !sesion.dentro) return sigue({ requestHeaders: h });
    sesion.fresco().catch(() => {}).then(() => { if (sesion.acceso) h.Authorization = 'Bearer ' + sesion.acceso; sigue({ requestHeaders: h }); });
  });
  s.setPermissionRequestHandler((wc, permiso, decide) => decide(permiso === 'clipboard-sanitized-write' || permiso === 'fullscreen'));
  s.setPermissionCheckHandler((wc, permiso) => permiso === 'clipboard-sanitized-write' || permiso === 'fullscreen');
}
const esMia = url => { try { return new URL(url).origin === sesion.servidor; } catch (e) { return false; } };
const fuera = url => { if (/^https:\/\//i.test(url)) shell.openExternal(url); };

/* ---------- atajos: se capturan aquí para que funcionen aunque el foco esté dentro de una web ---------- */
function atajo(ev, i) {
  if (i.type !== 'keyDown' || !(i.control || i.meta) || i.alt) return;
  const k = i.key.toLowerCase();
  let c = null;
  if (k === 't') c = i.shift ? 'recupera' : 'nueva';
  else if (k === 'w' && !i.shift) c = 'cierra';
  else if (k === 'tab') c = i.shift ? 'anterior' : 'siguiente';
  else if (/^[1-8]$/.test(k) && !i.shift) c = 'ir' + k;
  else if (k === 'm' && i.shift) c = 'maximiza';
  else if (k === 'a' && i.shift) c = 'agenda';
  if (c) { ev.preventDefault(); envia('comando', c); }
}

function menuTexto(wc) {
  wc.on('context-menu', (ev, p) => {
    if (!p.isEditable && !p.selectionText) return;
    Menu.buildFromTemplate(p.isEditable
      ? [{ role: 'cut', label: 'Cortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Pegar' }, { type: 'separator' }, { role: 'selectAll', label: 'Seleccionar todo' }]
      : [{ role: 'copy', label: 'Copiar' }]).popup();
  });
}

app.on('web-contents-created', (ev, wc) => {
  wc.on('before-input-event', atajo);
  menuTexto(wc);
  wc.on('will-attach-webview', (e, prefs, params) => {
    delete prefs.preload;
    Object.assign(prefs, { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true, autoplayPolicy: 'no-user-gesture-required', allowRunningInsecureContent: false, devTools: !app.isPackaged });
    if (!esMia(params.src) || !PARTICIONES.includes(params.partition)) e.preventDefault();
  });
  wc.setWindowOpenHandler(({ url }) => {
    if (esMia(url)) envia('abre-web', url); else fuera(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    const propia = wc.getType() === 'webview' ? esMia(url) : url.startsWith('stz://app/');
    if (!propia) { e.preventDefault(); fuera(url); }
  });
});

/* ---------- ventana ---------- */
function crea() {
  const guardada = sesion.leeJson('ventana.json', {});
  ventana = new BrowserWindow({
    width: guardada.width || 1380, height: guardada.height || 860, x: guardada.x, y: guardada.y, minWidth: 820, minHeight: 560,
    title: config.nombre, backgroundColor: '#07070f', show: false, autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'recursos', 'icono.png'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#0b0b16', symbolColor: '#e8e6f5', height: 40 },
    webPreferences: { preload: path.join(__dirname, '..', 'precarga.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: true, devTools: !app.isPackaged, spellcheck: true }
  });
  if (guardada.maximizada) ventana.maximize();
  ventana.once('ready-to-show', () => { if (!process.env.STZ_OCULTA) ventana.show(); });
  ventana.on('close', () => {
    try { sesion.escribe('ventana.json', JSON.stringify({ ...ventana.getNormalBounds(), maximizada: ventana.isMaximized() })); } catch (e) { /* no es grave */ }
  });
  ventana.on('focus', () => ventana.flashFrame(false));
  ventana.on('closed', () => { ventana = null; });
  ventana.loadURL('stz://app/index.html');
}

/* ---------- puente con la interfaz ---------- */
function maneja(canal, fn) {
  ipcMain.handle(canal, (ev, ...a) => {
    if (!ventana || ev.sender !== ventana.webContents || !ev.senderFrame.url.startsWith('stz://app/')) throw new Error('Origen no permitido');
    return fn(...a);
  });
}
const limpiaWeb = () => Promise.all(PARTICIONES.map(p => session.fromPartition(p).clearStorageData()));
const archivoMesa = () => 'mesa.json';

function puente() {
  maneja('arranca', async () => {
    const r = await sesion.recupera();
    return { ...r, servidor: sesion.servidor || config.servidor, nombre: config.nombre, version: app.getVersion(), recordar: sesion.recordar, cifrado: safeStorage.isEncryptionAvailable(), plataforma: process.platform };
  });
  maneja('entra', async datos => {
    try { return { ok: true, ...await sesion.entra(datos || {}) }; }
    catch (e) { return { error: e.codigo || /HTTPS|dirección/.test(e.message) ? e.message : 'No se pudo conectar con el servidor. Revisa tu internet y la dirección.' }; }
  });
  maneja('sal', async () => { const r = await sesion.sal(); await limpiaWeb(); return r; });
  maneja('api', (m, r, c) => sesion.api(String(m), String(r), c));
  maneja('cuenta', (a, c) => sesion.cuenta(a, c));
  maneja('foto', ruta => sesion.foto(String(ruta)));
  // menú de las imágenes del chat: al portapapeles solo van imágenes o enlaces del servidor
  maneja('imagen', (accion, valor) => {
    const v = String(valor);
    if (accion === 'copia' && /^data:image\/(png|jpeg);base64,/.test(v)) { clipboard.writeImage(nativeImage.createFromDataURL(v)); return { ok: true }; }
    if (accion === 'enlace' && sesion.servidor && v.startsWith('construido/')) { clipboard.writeText(sesion.servidor + '/stormz/api/' + v); return { ok: true }; }
    return { error: 'No se pudo copiar.' };
  });
  maneja('adjunta', async (nombre, datos) => {
    if (!(datos instanceof ArrayBuffer || ArrayBuffer.isView(datos)) || datos.byteLength > 200e6) return { error: 'Archivo no válido o de más de 200 MB.' };
    try {
      const r = await sesion.conAcceso('api/adjunta?nombre=' + encodeURIComponent(String(nombre).slice(0, 120)), { method: 'POST', headers: { 'X-Stormz': '1', 'Content-Type': 'application/octet-stream' }, body: Buffer.from(datos) });
      return await r.json();
    } catch (e) { return { error: 'No se pudo subir.' }; }
  });
  maneja('juegos', async () => {
    try { return (await (await sesion.conAcceso('datos.json')).json()); } catch (e) { return { error: 'Sin conexión.' }; }
  });
  maneja('web-url', (hash, recordar) => {
    const particion = sesion.recordar ? PARTICIONES[0] : PARTICIONES[1];
    preparaParticion(particion);
    const ruta = String(hash || '');
    if (ruta === 'cine' && PRUEBAS && !process.env.STZ_CON_INTRO) return null;
    const camino = ruta === 'fabrica' ? '/stormz/fabrica-entra' : ruta === 'cine' ? '/stormz/?cine=1' : '/stormz/' + (/^#\/[\w/-]*$/.test(ruta) ? ruta : '');
    return { url: sesion.servidor + camino, particion, origen: sesion.servidor };
  });
  // la mesa (pestañas y distribución) se guarda sin mensajes ni credenciales
  maneja('mesa-lee', () => sesion.leeJson(archivoMesa(), null));
  maneja('mesa-guarda', datos => { const t = JSON.stringify(datos); if (t.length < 500000) sesion.escribe(archivoMesa(), t); });
  maneja('avisa', ({ titulo, cuerpo, pestana, siempre } = {}) => {
    if (!ventana || (ventana.isFocused() && !siempre)) return;
    ventana.flashFrame(true);
    if (!Notification.isSupported()) return;
    const n = new Notification({ title: String(titulo).slice(0, 80), body: String(cuerpo).slice(0, 160) });
    n.on('click', () => { if (ventana) { ventana.restore(); ventana.focus(); envia('ir-pestana', pestana); } });
    n.show();
  });
  maneja('trabajando', n => { if (ventana) ventana.setProgressBar(n > 0 ? 2 : -1, { mode: n > 0 ? 'indeterminate' : 'none' }); });
  maneja('externo', url => fuera(String(url)));
  maneja('inicio-windows', valor => {
    if (typeof valor === 'boolean') app.setLoginItemSettings({ openAtLogin: valor });
    return app.getLoginItemSettings().openAtLogin;
  });
  maneja('actualiza', accion => actualiza.accion(accion));
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  if (PRUEBAS && process.platform === 'linux') safeStorage.setUsePlainTextEncryption(true);   // en Linux de pruebas no hay llavero
  protocol.handle('stz', pedido => {
    const u = new URL(pedido.url);
    const f = path.normalize(path.join(INTERFAZ, decodeURIComponent(u.pathname)));
    if (u.host !== 'app' || !f.startsWith(INTERFAZ + path.sep)) return new Response('no', { status: 404 });
    return net.fetch(pathToFileURL(f).toString());
  });
  sesion = new Sesion({
    carpeta: app.getPath('userData'),
    permiteLocal: PRUEBAS,
    dispositivo: { nombre: os.hostname(), so: sistema() },
    cofre: {
      disponible: () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || PRUEBAS),
      cifra: t => safeStorage.encryptString(t),
      descifra: b => safeStorage.decryptString(b)
    },
    pide: (url, o) => net.fetch(url, { ...o, credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(o && o.body && o.body.length > 100000 ? 600000 : 30000) }),
    alPerder: motivo => { limpiaWeb().catch(() => {}); envia('sesion-perdida', motivo); }
  });
  puente();
  crea();
  actualiza.inicia({ app, sesion, config, envia });
  app.on('second-instance', () => { if (ventana) { ventana.restore(); ventana.focus(); } });
});
app.on('window-all-closed', () => app.quit());
