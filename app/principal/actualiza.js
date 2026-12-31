'use strict';
/* Actualizaciones por HTTPS. Antes de descargar se exige una firma Ed25519 propia sobre la versión y la huella del instalador:
   aunque alguien cambiara los archivos del servidor, sin la clave privada no se instala. */
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

function firmaValida(publica, version, sha512, firma) {
  try {
    return crypto.verify(null, Buffer.from(version + '\n' + sha512), publica, Buffer.from(String(firma), 'base64'));
  } catch (e) { return false; }
}

let au = null, envia = () => {}, estado = { fase: '' }, buscando = null;
const di = e => { estado = e; envia('actualizacion', e); };

function inicia({ app, sesion, config, envia: enviar }) {
  envia = enviar;
  if (!app.isPackaged) return;
  const { autoUpdater } = require('electron-updater');
  au = autoUpdater;
  const publica = fs.readFileSync(path.join(__dirname, '..', 'recursos', 'actualiza.pub'), 'utf8');
  au.autoDownload = false;
  // se descarga sola (tras pasar la firma) y, si no se reinicia desde la campanita, se instala al cerrar la app
  au.autoInstallOnAppQuit = true;
  au.allowDowngrade = false;
  const base = (sesion.servidor || config.servidor) + '/stormz-app/actualiza/';
  au.setFeedURL({ provider: 'generic', url: base });
  au.on('update-available', async info => {
    try {
      const r = await require('electron').net.fetch(base + 'firma-' + encodeURIComponent(info.version) + '.txt', { cache: 'no-store' });
      const firma = r.ok ? (await r.text()).trim() : '';
      if (!firmaValida(publica, info.version, info.files[0].sha512, firma) || info.files.length !== 1) return di({ fase: 'error', error: 'Actualización rechazada: la firma no es válida.' });
      di({ fase: 'descargando', version: info.version, pct: 0 });
      au.downloadUpdate().catch(() => di({ fase: 'error', error: 'No se pudo descargar la actualización. Se intentará más tarde.' }));
    } catch (e) { di({ fase: 'error', error: 'No se pudo comprobar la firma de la actualización.' }); }
  });
  au.on('update-not-available', () => di({ fase: 'al-dia' }));
  au.on('download-progress', p => di({ fase: 'descargando', version: estado.version, pct: Math.round(p.percent) }));
  au.on('update-downloaded', i => di({ fase: 'lista', version: i.version }));
  au.on('error', () => di({ fase: 'error', error: 'No se pudo actualizar. Se intentará más tarde.' }));
  setTimeout(busca, 8000);
  setInterval(busca, 20 * 60 * 1000);
}

function busca() {
  if (!au || ['descargando', 'lista'].includes(estado.fase) || buscando) return;
  di({ fase: 'buscando' });
  buscando = au.checkForUpdates().catch(() => {}).finally(() => { buscando = null; });
}

function accion(que) {
  if (!au) return di({ fase: 'error', error: 'Solo se actualiza la app instalada.' });
  if (que === 'busca') busca();
  // solo se descarga lo que ya pasó la firma, y solo se instala lo descargado
  else if (que === 'descarga' && estado.fase === 'disponible') { di({ fase: 'descargando', version: estado.version, pct: 0 }); au.downloadUpdate().catch(() => {}); }
  else if (que === 'instala' && estado.fase === 'lista') au.quitAndInstall(true, true);
}

module.exports = { inicia, accion, firmaValida };
