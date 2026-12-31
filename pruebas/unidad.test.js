'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const A = require('../app/interfaz/arbol');
const { limpiaServidor, RUTAS_API } = require('../app/principal/sesion');
const { firmaValida } = require('../app/principal/actualiza');

const con = n => { const W = A.nueva(); const t = []; for (let i = 0; i < n; i++) t.push(A.abre(W, { tipo: 'chat', titulo: 'p' + i })); return { W, t }; };
const todas = W => A.hojas(W.raiz).flatMap(h => h.tabs).sort();
const sana = W => { assert.deepStrictEqual(todas(W), Object.keys(W.pestanas).sort()); A.hojas(W.raiz).forEach(h => assert.ok(h.tabs.length ? h.tabs.includes(h.activa) : h.activa === null)); };

test('abrir, cerrar y recuperar en su sitio', () => {
  const { W, t } = con(5);
  A.cierra(W, t[1]); sana(W);
  assert.equal(Object.keys(W.pestanas).length, 4);
  const v = A.recupera(W); sana(W);
  assert.equal(A.hojas(W.raiz)[0].tabs.indexOf(v), 1);
  assert.equal(W.pestanas[v].titulo, 'p1');
});

test('duplicar crea una copia independiente', () => {
  const { W, t } = con(1);
  const d = A.duplica(W, t[0]);
  W.pestanas[d].titulo = 'otra';
  assert.equal(W.pestanas[t[0]].titulo, 'p0');
});

test('reordenar', () => {
  const { W, t } = con(3);
  A.mueve(W, t[0], A.hojas(W.raiz)[0].id, 3);
  assert.deepStrictEqual(A.hojas(W.raiz)[0].tabs, [t[1], t[2], t[0]]);
});

test('distribuciones: ninguna pierde pestañas', () => {
  const { W } = con(5);
  for (const [n, s] of [['columnas', 2], ['filas', 2], ['cuatro', 4], ['principal', 3], ['tres', 3], ['una', 1], ['cuatro', 4]]) {
    A.preset(W, n); sana(W);
    assert.equal(A.hojas(W.raiz).length, s, n);
  }
});

test('cuatro cuadrantes: cada uno con su pestaña y sin solaparse', () => {
  const { W } = con(4);
  A.preset(W, 'cuatro'); sana(W);
  assert.ok(A.hojas(W.raiz).every(h => h.tabs.length === 1));
  const r = Object.values(A.rectas(W, 1200, 800).hojas);
  for (const a of r) for (const b of r) if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
});

test('mover entre secciones, intercambiar, dividir y cerrar sección', () => {
  const { W, t } = con(3);
  A.preset(W, 'columnas');
  const [i, d] = A.hojas(W.raiz);
  A.mueve(W, t[1], d.id); sana(W); assert.ok(d.tabs.includes(t[1]));
  const antes = [i.tabs.slice(), d.tabs.slice()];
  A.intercambia(W, i.id, d.id); assert.deepStrictEqual([i.tabs, d.tabs], [antes[1], antes[0]]);
  const n = A.divide(W, i.id, 'abajo', i.tabs.length > 1 ? i.tabs[0] : d.tabs[0]); assert.ok(n); sana(W);
  A.cierraHoja(W, n); sana(W);
  assert.equal(Object.keys(W.pestanas).length, 3);
});

test('no se divide dejando vacía la sección de origen', () => {
  const { W, t } = con(1);
  assert.equal(A.divide(W, A.hojas(W.raiz)[0].id, 'der', t[0]), null);
});

test('redimensionar respeta los mínimos', () => {
  const { W } = con(2);
  A.preset(W, 'columnas');
  A.ajusta(W, W.raiz.id, 0, 10000, 1194);
  const r = Object.values(A.rectas(W, 1200, 800).hojas);
  assert.ok(Math.abs(Math.min(...r.map(x => x.w)) - A.MIN_ANCHO) < 1);
});

test('maximizar y volver a la distribución anterior', () => {
  const { W } = con(4);
  A.preset(W, 'cuatro');
  const h = A.hojas(W.raiz)[2];
  A.maximiza(W, h.id); assert.equal(Object.keys(A.rectas(W, 1000, 700).hojas).length, 1);
  A.restaura(W); assert.equal(Object.keys(A.rectas(W, 1000, 700).hojas).length, 4);
  A.preset(W, 'una'); A.restaura(W); sana(W); assert.equal(A.hojas(W.raiz).length, 4);
});

test('guardar y restaurar la mesa; datos rotos no bloquean', () => {
  const { W } = con(4);
  A.preset(W, 'cuatro');
  W.raiz.pesos = [2, 1];
  const igual = A.carga(JSON.parse(JSON.stringify(W)), p => ({ ...p }));
  assert.deepStrictEqual(igual.raiz, W.raiz);
  assert.deepStrictEqual(Object.keys(igual.pestanas).sort(), Object.keys(W.pestanas).sort());
  const nueva = A.abre(igual, { tipo: 'chat' });
  assert.equal(Object.keys(igual.pestanas).length, 5); assert.ok(!W.pestanas[nueva]);
  for (const malo of [null, {}, { raiz: { id: 'x' } }, { raiz: { id: 'd1', dir: 'z', hijos: [] } }]) assert.equal(A.hojas(A.carga(malo, p => p).raiz).length, 1);
});

test('solo HTTPS', () => {
  assert.equal(limpiaServidor('srv.example.com/stormz', false), 'https://srv.example.com');
  for (const malo of ['http://srv.example.com', 'ftp://x', 'https://u:p@x.com', 'http://127.0.0.1']) assert.throws(() => limpiaServidor(malo, false), malo);
});

test('la interfaz solo puede llamar a rutas conocidas de la API', () => {
  for (const b of ['estado?ambito=claude', 'estado?ambito=roblox%2Fg12', 'chat/11111111-1111-1111-1111-111111111111', 'enviar', 'parar']) assert.ok(RUTAS_API.test(b), b);
  for (const m of ['../app-auth/sesiones', 'extras/instalar', 'robux/clave', 'chat/../../x', 'enviar?x=1', 'https://otro.com']) assert.ok(!RUTAS_API.test(m), m);
});

test('la actualización exige la firma correcta', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pub = publicKey.export({ type: 'spki', format: 'pem' });
  const firma = crypto.sign(null, Buffer.from('1.2.0\nabc'), privateKey).toString('base64');
  assert.ok(firmaValida(pub, '1.2.0', 'abc', firma));
  assert.ok(!firmaValida(pub, '1.2.1', 'abc', firma));
  assert.ok(!firmaValida(pub, '1.2.0', 'abd', firma));
  assert.ok(!firmaValida(pub, '1.2.0', 'abc', 'basura'));
});
