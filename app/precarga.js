'use strict';
/* Único puente entre la interfaz y el sistema: lista cerrada de acciones, sin tokens. */
const { contextBridge, ipcRenderer, webUtils } = require('electron');
const i = (canal) => (...a) => ipcRenderer.invoke(canal, ...a);
const oye = canal => fn => ipcRenderer.on(canal, (ev, d) => fn(d));
contextBridge.exposeInMainWorld('stz', {
  arranca: i('arranca'), entra: i('entra'), sal: i('sal'), api: i('api'), cuenta: i('cuenta'), adjunta: i('adjunta'), foto: i('foto'), imagen: i('imagen'), juegos: i('juegos'),
  webUrl: i('web-url'), mesaLee: i('mesa-lee'), mesaGuarda: i('mesa-guarda'), avisa: i('avisa'), trabajando: i('trabajando'),
  externo: i('externo'), inicioWindows: i('inicio-windows'), actualiza: i('actualiza'),
  alComando: oye('comando'), alPerderSesion: oye('sesion-perdida'), alAbrirWeb: oye('abre-web'), alIrPestana: oye('ir-pestana'), alActualizar: oye('actualizacion')
});
