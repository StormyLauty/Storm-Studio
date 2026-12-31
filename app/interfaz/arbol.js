'use strict';
/* Gestor de la mesa de trabajo: árbol de divisiones, secciones y pestañas. Sin DOM y sin nada de Claude.
   Nodo: {id, tabs:[id], activa}  (sección)   |   {id, dir:'x'|'y', hijos:[nodo], pesos:[número]}  (división)
   'x' coloca los hijos uno al lado del otro; 'y', uno encima de otro. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Arbol = fabrica();
})(this, function () {
  const MIN_ANCHO = 280, MIN_ALTO = 180, CERRADAS = 25;
  const PRESETS = {
    una: () => null,
    columnas: () => ['x', null, null],
    filas: () => ['y', null, null],
    cuatro: () => ['y', ['x', null, null], ['x', null, null]],
    principal: () => ['x', null, ['y', null, null]],
    tres: () => ['x', null, null, null]
  };

  const id = (W, p) => p + (W.n = (W.n || 0) + 1);
  const hoja = W => ({ id: id(W, 'h'), tabs: [], activa: null });
  const nueva = () => { const W = { n: 0, pestanas: {}, cerradas: [], max: null, anterior: null }; W.raiz = hoja(W); W.foco = W.raiz.id; return W; };
  const hojas = (n, sal = []) => { if (n.hijos) n.hijos.forEach(h => hojas(h, sal)); else sal.push(n); return sal; };
  const busca = (n, i) => { if (n.id === i) return n; for (const h of n.hijos || []) { const r = busca(h, i); if (r) return r; } return null; };
  const padre = (n, i) => { for (const h of n.hijos || []) { if (h.id === i) return n; const r = padre(h, i); if (r) return r; } return null; };
  const hojaDe = (W, tab) => hojas(W.raiz).find(h => h.tabs.includes(tab)) || null;
  const enfocada = W => { const h = busca(W.raiz, W.foco); return h && !h.hijos ? h : hojas(W.raiz)[0]; };
  const sustituye = (W, viejo, nuevo) => {
    if (W.raiz === viejo) { W.raiz = nuevo; return; }
    const p = padre(W.raiz, viejo.id);
    p.hijos[p.hijos.indexOf(viejo)] = nuevo;
  };

  function activa(W, tab) {
    const h = hojaDe(W, tab);
    if (!h) return false;
    h.activa = tab; W.foco = h.id;
    if (W.max && W.max !== h.id) W.max = h.id;
    return true;
  }

  function abre(W, datos, hojaId, indice) {
    const h = (hojaId && busca(W.raiz, hojaId)) || enfocada(W);
    const t = id(W, 't');
    W.pestanas[t] = { ...datos, id: t };
    h.tabs.splice(indice === undefined ? h.tabs.length : indice, 0, t);
    activa(W, t);
    return t;
  }

  function saca(W, tab) {
    const h = hojaDe(W, tab);
    if (!h) return null;
    const i = h.tabs.indexOf(tab);
    h.tabs.splice(i, 1);
    if (h.activa === tab) h.activa = h.tabs[Math.min(i, h.tabs.length - 1)] || null;
    return { h, i };
  }

  function cierra(W, tab) {
    const r = saca(W, tab);
    if (!r) return null;
    const datos = W.pestanas[tab];
    W.cerradas.push({ datos, hoja: r.h.id, indice: r.i });
    if (W.cerradas.length > CERRADAS) W.cerradas.shift();
    delete W.pestanas[tab];
    return datos;
  }

  function recupera(W) {
    const c = W.cerradas.pop();
    if (!c) return null;
    const { id: _, ...datos } = c.datos;
    const h = busca(W.raiz, c.hoja);
    return abre(W, datos, h && !h.hijos ? h.id : W.foco, h && !h.hijos ? Math.min(c.indice, h.tabs.length) : undefined);
  }

  function duplica(W, tab) {
    const h = hojaDe(W, tab);
    if (!h) return null;
    const { id: _, ...datos } = JSON.parse(JSON.stringify(W.pestanas[tab]));
    return abre(W, datos, h.id, h.tabs.indexOf(tab) + 1);
  }

  function mueve(W, tab, hojaId, indice) {
    const destino = busca(W.raiz, hojaId);
    if (!destino || destino.hijos) return false;
    const origen = hojaDe(W, tab);
    if (!origen) return false;
    let i = indice === undefined ? destino.tabs.length : indice;
    const antes = origen.tabs.indexOf(tab);
    saca(W, tab);
    if (origen === destino && antes < i) i--;
    destino.tabs.splice(Math.max(0, Math.min(i, destino.tabs.length)), 0, tab);
    return activa(W, tab);
  }

  /* divide una sección; lado: 'izq' | 'der' | 'arriba' | 'abajo'. Si se pasa una pestaña, va a la parte nueva. */
  function divide(W, hojaId, lado, tab) {
    const h = busca(W.raiz, hojaId);
    if (!h || h.hijos) return null;
    if (tab && h.tabs.length === 1 && h.tabs[0] === tab) return null;
    const dir = lado === 'izq' || lado === 'der' ? 'x' : 'y', antes = lado === 'izq' || lado === 'arriba';
    const n = hoja(W), p = padre(W.raiz, h.id);
    if (p && p.dir === dir) {
      const i = p.hijos.indexOf(h), peso = p.pesos[i] / 2;
      p.pesos[i] = peso;
      p.hijos.splice(antes ? i : i + 1, 0, n);
      p.pesos.splice(antes ? i : i + 1, 0, peso);
    } else {
      const d = { id: id(W, 'd'), dir, hijos: antes ? [n, h] : [h, n], pesos: [1, 1] };
      sustituye(W, h, d);
    }
    if (tab) mueve(W, tab, n.id); else W.foco = n.id;
    W.max = null;
    return n.id;
  }

  /* quita una sección sin perder sus pestañas: pasan a la vecina */
  function cierraHoja(W, hojaId) {
    const h = busca(W.raiz, hojaId), p = h && padre(W.raiz, hojaId);
    if (!p) return false;
    const i = p.hijos.indexOf(h);
    const vecina = hojas(p.hijos[i ? i - 1 : i + 1]);
    const destino = i ? vecina[vecina.length - 1] : vecina[0];
    destino.tabs.push(...h.tabs);
    if (!destino.activa) destino.activa = h.activa;
    p.hijos.splice(i, 1);
    p.pesos.splice(i, 1);
    if (p.hijos.length === 1) sustituye(W, p, p.hijos[0]);
    W.foco = destino.id;
    W.max = null;
    return true;
  }

  function intercambia(W, a, b) {
    const x = busca(W.raiz, a), y = busca(W.raiz, b);
    if (!x || !y || x === y || x.hijos || y.hijos) return false;
    [x.tabs, y.tabs] = [y.tabs, x.tabs];
    [x.activa, y.activa] = [y.activa, x.activa];
    W.foco = y.id;
    return true;
  }

  const foto = W => JSON.parse(JSON.stringify(W.raiz));

  /* aplica una distribución; las secciones actuales conservan su orden y las que sobran se juntan en la última */
  function preset(W, nombre) {
    if (!PRESETS[nombre]) return false;
    W.anterior = foto(W);
    const viejas = hojas(W.raiz).map(h => ({ tabs: h.tabs, activa: h.activa }));
    const creadas = [];
    const monta = m => {
      if (!m) { const h = hoja(W); creadas.push(h); return h; }
      const [dir, ...hijos] = m;
      return { id: id(W, 'd'), dir, hijos: hijos.map(monta), pesos: hijos.map((x, i) => (nombre === 'principal' && dir === 'x' && i === 0 ? 2 : 1)) };
    };
    const actual = enfocada(W).activa;
    W.raiz = monta(PRESETS[nombre]());
    // si solo hay una sección con varias pestañas, se reparten para llenar las nuevas
    if (viejas.length === 1 && creadas.length > 1 && viejas[0].tabs.length > 1) {
      const l = viejas[0].tabs, primera = viejas[0].activa || l[0];
      const resto = l.filter(t => t !== primera), van = resto.slice(0, creadas.length - 1);
      creadas[0].tabs = l.filter(t => !van.includes(t));
      creadas[0].activa = primera;
      van.forEach((t, i) => { creadas[i + 1].tabs = [t]; creadas[i + 1].activa = t; });
    } else viejas.forEach((v, i) => {
      const d = creadas[Math.min(i, creadas.length - 1)];
      d.tabs.push(...v.tabs);
      if (!d.activa) d.activa = v.activa;
    });
    W.max = null;
    W.foco = creadas[0].id;
    if (actual) activa(W, actual);
    return true;
  }

  /* vuelve a la distribución anterior conservando las pestañas que existan ahora */
  function restaura(W) {
    if (W.max) { W.max = null; return true; }
    if (!W.anterior) return false;
    const ahora = foto(W), vuelta = JSON.parse(JSON.stringify(W.anterior));
    const destino = hojas(vuelta), puestas = new Set();
    destino.forEach(h => {
      h.tabs = h.tabs.filter(t => W.pestanas[t]);
      h.tabs.forEach(t => puestas.add(t));
      if (!h.tabs.includes(h.activa)) h.activa = h.tabs[0] || null;
    });
    const faltan = Object.keys(W.pestanas).filter(t => !puestas.has(t));
    destino[destino.length - 1].tabs.push(...faltan);
    destino.forEach(h => { if (!h.activa) h.activa = h.tabs[0] || null; });
    W.raiz = vuelta;
    W.anterior = ahora;
    W.foco = destino[0].id;
    return true;
  }

  function maximiza(W, hojaId) {
    const h = busca(W.raiz, hojaId);
    if (!h || h.hijos || !W.raiz.hijos) return false;
    W.max = W.max === h.id ? null : h.id;
    W.foco = h.id;
    return true;
  }

  /* tamaño mínimo que necesita un subárbol en un eje */
  const minimo = (n, eje) => {
    if (!n.hijos) return eje === 'x' ? MIN_ANCHO : MIN_ALTO;
    const m = n.hijos.map(h => minimo(h, eje));
    return n.dir === eje ? m.reduce((a, b) => a + b, 0) : Math.max(...m);
  };

  /* mueve el separador i de una división; delta en píxeles sobre 'total' píxeles de la división */
  function ajusta(W, nodoId, i, delta, total) {
    const n = busca(W.raiz, nodoId);
    if (!n || !n.hijos || i < 0 || i >= n.hijos.length - 1 || !total) return false;
    const suma = n.pesos.reduce((a, b) => a + b, 0), px = n.pesos.map(p => p / suma * total);
    const a = minimo(n.hijos[i], n.dir), b = minimo(n.hijos[i + 1], n.dir), juntos = px[i] + px[i + 1];
    if (juntos < a + b) return false;
    const nuevo = Math.max(a, Math.min(juntos - b, px[i] + delta));
    n.pesos[i] = nuevo / total * suma;
    n.pesos[i + 1] = (juntos - nuevo) / total * suma;
    return true;
  }

  /* rectángulos en píxeles para pintar */
  function rectas(W, ancho, alto, hueco = 6) {
    const sal = { hojas: {}, separadores: [] };
    if (W.max) { const h = busca(W.raiz, W.max); if (h) { sal.hojas[h.id] = { x: 0, y: 0, w: ancho, h: alto }; return sal; } }
    (function baja(n, x, y, w, h) {
      if (!n.hijos) { sal.hojas[n.id] = { x, y, w, h }; return; }
      const eje = n.dir === 'x', total = (eje ? w : h) - hueco * (n.hijos.length - 1), suma = n.pesos.reduce((a, b) => a + b, 0);
      let p = eje ? x : y;
      n.hijos.forEach((c, i) => {
        const largo = total * n.pesos[i] / suma;
        baja(c, eje ? p : x, eje ? y : p, eje ? largo : w, eje ? h : largo);
        p += largo;
        if (i < n.hijos.length - 1) { sal.separadores.push({ nodo: n.id, i, dir: n.dir, x: eje ? p : x, y: eje ? y : p, w: eje ? hueco : w, h: eje ? h : hueco, total }); p += hueco; }
      });
    })(W.raiz, 0, 0, ancho, alto);
    return sal;
  }

  /* reconstruye una mesa guardada; lo que no sea válido se descarta en vez de romper la app */
  function carga(datos, limpiaPestana) {
    try {
      const W = nueva();
      const vistas = new Set(), ids = new Set();
      let mayor = 0;
      const anota = i => { if (ids.has(i)) throw new Error('repetido'); ids.add(i); mayor = Math.max(mayor, +i.slice(1) || 0); };
      const pestanas = {};
      for (const [t, p] of Object.entries(datos.pestanas || {})) {
        const limpia = /^t\d+$/.test(t) && limpiaPestana(p);
        if (limpia) { pestanas[t] = { ...limpia, id: t }; mayor = Math.max(mayor, +t.slice(1)); }
      }
      const lee = (n, hondo) => {
        if (hondo > 12 || !n || !/^[hd]\d+$/.test(n.id)) throw new Error('nodo');
        anota(n.id);
        if (n.hijos) {
          if (!['x', 'y'].includes(n.dir) || n.hijos.length < 2 || n.hijos.length > 8) throw new Error('división');
          return { id: n.id, dir: n.dir, hijos: n.hijos.map(h => lee(h, hondo + 1)), pesos: n.hijos.map((h, i) => (n.pesos && n.pesos[i] > 0 ? +n.pesos[i] : 1)) };
        }
        const tabs = (n.tabs || []).filter(t => pestanas[t] && !vistas.has(t));
        tabs.forEach(t => vistas.add(t));
        return { id: n.id, tabs, activa: tabs.includes(n.activa) ? n.activa : tabs[0] || null };
      };
      W.raiz = lee(datos.raiz, 0);
      vistas.forEach(t => { W.pestanas[t] = pestanas[t]; });
      const huerfanas = Object.keys(pestanas).filter(t => !vistas.has(t));
      huerfanas.forEach(t => { W.pestanas[t] = pestanas[t]; hojas(W.raiz)[0].tabs.push(t); });
      hojas(W.raiz).forEach(h => { if (!h.activa) h.activa = h.tabs[0] || null; });
      W.n = Math.max(mayor, +datos.n || 0);
      W.cerradas = (datos.cerradas || []).slice(-CERRADAS).map(c => { const p = limpiaPestana(c.datos || {}); return p && { datos: p, hoja: String(c.hoja), indice: +c.indice || 0 }; }).filter(Boolean);
      W.foco = busca(W.raiz, datos.foco) ? datos.foco : hojas(W.raiz)[0].id;
      W.max = datos.max && busca(W.raiz, datos.max) && W.raiz.hijos ? datos.max : null;
      return W;
    } catch (e) { return nueva(); }
  }

  return { nueva, hojas, busca, padre, hojaDe, enfocada, abre, cierra, recupera, duplica, mueve, activa, divide, cierraHoja, intercambia, preset, restaura, maximiza, ajusta, rectas, carga, MIN_ANCHO, MIN_ALTO };
});
