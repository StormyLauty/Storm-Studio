'use strict';
/* La sesión vive solo en el proceso principal: la interfaz nunca ve un token.
   Sin dependencias de Electron para poder probarlo aparte. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const RUTAS_API = /^(estado\?ambito=[^\s#?&]+|gym|gym\/(plan|marca|peso|pesaje)|categorias|categorias\/(crea|quita)|chat\/[0-9a-f-]{36}|mapa\/[0-9a-f-]{36}|enviar|parar|ahora|web\/deshacer|apps\/deshacer|agenda|avisos|avisos\/leido)$/;

function limpiaServidor(texto, permiteLocal) {
  let u;
  try { u = new URL(/^\w+:\/\//.test(texto) ? texto : 'https://' + texto); } catch (e) { throw new Error('La dirección del servidor no es válida.'); }
  const local = permiteLocal && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  if (u.protocol !== 'https:' && !local) throw new Error('Solo se permite conectar por HTTPS.');
  if (u.username || u.password) throw new Error('La dirección no puede llevar usuario ni contraseña.');
  return u.origin;
}

class Sesion {
  /* cofre: {disponible(), cifra(texto) -> Buffer, descifra(Buffer) -> texto} del sistema operativo */
  constructor({ carpeta, cofre, pide, dispositivo, permiteLocal = false, alPerder = () => {} }) {
    Object.assign(this, { carpeta, cofre, pide, dispositivo, permiteLocal, alPerder });
    this.acceso = null; this.renovacion = null; this.hasta = 0; this.recordar = false;
    this.enCurso = null;
    this.servidor = this.leeJson('servidor.json', {}).servidor || null;
  }

  ruta(n) { return path.join(this.carpeta, n); }
  leeJson(n, defecto) { try { return JSON.parse(fs.readFileSync(this.ruta(n), 'utf8')); } catch (e) { return defecto; } }
  escribe(n, datos) {
    fs.mkdirSync(this.carpeta, { recursive: true });
    fs.writeFileSync(this.ruta(n + '.tmp'), datos, { mode: 0o600 });
    fs.renameSync(this.ruta(n + '.tmp'), this.ruta(n));
  }

  equipo() {
    let id = this.leeJson('dispositivo.json', {}).id;
    if (!id) { id = crypto.randomUUID(); this.escribe('dispositivo.json', JSON.stringify({ id })); }
    return { id, ...this.dispositivo };
  }

  get dentro() { return !!this.renovacion; }

  async llama(ruta, opciones = {}) {
    return this.pide(this.servidor + '/stormz/' + ruta, opciones);
  }

  async publica(ruta, cuerpo, conAcceso) {
    const h = { 'Content-Type': 'application/json', 'X-Stormz': '1' };
    if (conAcceso && this.acceso) h.Authorization = 'Bearer ' + this.acceso;
    const r = await this.llama('app-auth/' + ruta, { method: 'POST', headers: h, body: JSON.stringify(cuerpo) });
    let d = {};
    try { d = await r.json(); } catch (e) { /* nginx puede responder sin JSON */ }
    if (!r.ok) {
      const error = new Error(d.error || (r.status === 429 || r.status === 503 ? 'Demasiados intentos. Espera un momento.' : 'El servidor respondió con un error (' + r.status + ').'));
      error.codigo = r.status;
      throw error;
    }
    return d;
  }

  guardaTokens(d) {
    this.acceso = d.acceso;
    this.renovacion = d.renovacion;
    this.recordar = d.recordar;
    this.hasta = Date.now() + d.acceso_dura * 1000;
    // solo «Recordarme» toca el disco, y siempre cifrado por el sistema
    if (d.recordar && this.cofre.disponible()) this.escribe('sesion.bin', this.cofre.cifra(JSON.stringify({ renovacion: d.renovacion, servidor: this.servidor })));
    else this.borraGuardado();
  }

  borraGuardado() { fs.rmSync(this.ruta('sesion.bin'), { force: true }); }

  olvida() {
    this.acceso = this.renovacion = null;
    this.hasta = 0;
    this.borraGuardado();
  }

  async entra({ servidor, usuario, clave, recordar }) {
    this.servidor = limpiaServidor(String(servidor || ''), this.permiteLocal);
    const d = await this.publica('entra', { usuario, clave, recordar: !!recordar, dispositivo: this.equipo() });
    this.escribe('servidor.json', JSON.stringify({ servidor: this.servidor }));
    this.guardaTokens(d);
    return { recordar: d.recordar, guardado: d.recordar ? this.cofre.disponible() : false };
  }

  /* al abrir la app: 'dentro', 'fuera' o 'sinred' */
  async recupera() {
    let guardado;
    try { guardado = JSON.parse(this.cofre.descifra(fs.readFileSync(this.ruta('sesion.bin')))); } catch (e) { return { estado: 'fuera' }; }
    this.servidor = guardado.servidor;
    this.renovacion = guardado.renovacion;
    this.recordar = true;
    try { await this.renueva(); return { estado: 'dentro' }; }
    catch (e) {
      if (e.codigo === 401) return { estado: 'fuera', motivo: e.message };
      return { estado: 'sinred' };
    }
  }

  renueva() {
    // una sola renovación a la vez: dos usarían el mismo token y el servidor lo tomaría por robado
    if (this.enCurso) return this.enCurso;
    this.enCurso = (async () => {
      try {
        if (!this.renovacion) throw Object.assign(new Error('Sin sesión.'), { codigo: 401 });
        this.guardaTokens(await this.publica('renueva', { renovacion: this.renovacion, dispositivo: this.equipo() }));
      } catch (e) {
        if (e.codigo === 401) { const habia = !!this.renovacion; this.olvida(); if (habia) this.alPerder(e.message); }
        throw e;
      } finally { this.enCurso = null; }
    })();
    return this.enCurso;
  }

  async fresco() {
    if (this.renovacion && Date.now() > this.hasta - 90000) await this.renueva();
  }

  async conAcceso(ruta, opciones = {}) {
    if (!this.renovacion) throw Object.assign(new Error('Sin sesión.'), { codigo: 401 });
    await this.fresco();
    const hacer = () => this.llama(ruta, { ...opciones, headers: { ...opciones.headers, Authorization: 'Bearer ' + this.acceso } });
    let r = await hacer();
    if (r.status === 401) { await this.renueva(); r = await hacer(); }
    return r;
  }

  async api(metodo, ruta, cuerpo) {
    if (!RUTAS_API.test(ruta) || !['GET', 'POST'].includes(metodo)) return { error: 'Ruta no permitida.' };
    try {
      const r = await this.conAcceso('api/' + ruta, metodo === 'POST'
        ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Stormz': '1' }, body: JSON.stringify(cuerpo || {}) }
        : {});
      if (r.status === 429 || r.status === 503) return { error: 'El servidor pide ir más despacio.', red: true };
      return await r.json();
    } catch (e) {
      return e.codigo === 401 ? { error: e.message, sesion: true } : { error: 'Sin conexión con la VPS.', red: true };
    }
  }

  /* imagen que construyó Claude, como datos: la interfaz no carga nada del servidor por su cuenta */
  async foto(ruta) {
    if (!/^[0-9a-f]{12}\/[A-Za-z0-9_][A-Za-z0-9_.-]*\.(png|jpe?g|webp|gif)$/i.test(ruta)) return '';
    try {
      const r = await this.conAcceso('api/construido/' + ruta);
      const tipo = String(r.headers.get('content-type') || '').split(';')[0];
      if (!r.ok || !/^image\/(png|jpeg|webp|gif)$/.test(tipo)) return '';
      const datos = Buffer.from(await r.arrayBuffer());
      return datos.length > 15e6 ? '' : 'data:' + tipo + ';base64,' + datos.toString('base64');
    } catch (e) { return ''; }
  }

  async cuenta(accion, cuerpo) {
    if (accion !== 'sesiones' && accion !== 'revoca') return { error: 'No permitido.' };
    try {
      const r = await this.conAcceso('app-auth/' + accion, accion === 'revoca'
        ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Stormz': '1' }, body: JSON.stringify(cuerpo) }
        : {});
      return await r.json();
    } catch (e) { return { error: e.codigo === 401 ? e.message : 'Sin conexión con la VPS.' }; }
  }

  async sal() {
    let revocada = true;
    try { if (this.renovacion) await this.publica('salir', { renovacion: this.renovacion }, true); }
    catch (e) { revocada = false; }
    this.olvida();
    return { ok: true, revocada };
  }
}

module.exports = { Sesion, limpiaServidor, RUTAS_API };
