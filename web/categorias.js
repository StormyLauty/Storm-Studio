/* ====== selector de categoría de un chat nuevo, con crear y eliminar. Lo comparten la web, Windows y iPhone ====== */
window.Categorias = (() => {
  const COLORES = ['#ffd166', '#ff7ab6', '#8ce9ff', '#b8f36b', '#c59bff', '#ff8f6b', '#6b9dff', '#4ff0b7'];
  const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const estados = new Map();
  let propias = [], chats = {};

  /* lo que contesta el servidor: la lista y, cuando viene, qué chat está en cada una */
  const carga = d => {
    if (!d || d.error || !Array.isArray(d.categorias)) return false;
    propias = d.categorias;
    if (d.chats) chats = d.chats;
    return true;
  };
  const lista = () => propias;
  const nombres = () => propias.map(c => 'mia/' + c.n);
  const color = a => (propias.find(c => 'mia/' + c.n === a) || {}).c || COLORES[0];
  const rotulo = a => a.slice(4);
  /* categoría de un chat: la del servidor; si era de una que ya se borró, vuelve a Claude */
  const seccion = c => {
    const s = chats[c.id] || c.seccion || 'claude';
    return s.startsWith('mia/') && !propias.some(p => 'mia/' + p.n === s) ? 'claude' : s;
  };

  const chip = (c, actual, orden, borrable) => `<span class="ct-pieza" style="--k:${esc(c.color)};--i:${orden}"><button type="button" class="ct-chip" data-ct="elige" data-id="${esc(c.id)}" aria-pressed="${c.id === actual}"><i></i><span>${esc(c.nombre)}</span></button>${borrable ? `<button type="button" class="ct-x" data-ct="pide" data-id="${esc(c.id)}" aria-label="Eliminar ${esc(c.nombre)}">×</button>` : ''}</span>`;

  function arma(o, e) {
    const mias = propias.map(c => ({ id: 'mia/' + c.n, nombre: c.n, color: c.c }));
    if (e.creando) {
      return `<div class="ct-caja ct-nueva"><small>Nueva categoría</small>
        <div class="ct-muestra"><span class="ct-chip" aria-hidden="true"><i></i><span></span></span></div>
        <input type="text" maxlength="24" placeholder="¿Cómo se llama? p. ej. free" aria-label="Nombre de la categoría" enterkeyhint="done">
        <div class="ct-colores" role="radiogroup" aria-label="Color">${COLORES.map(c => `<button type="button" role="radio" data-ct="color" data-c="${c}" aria-checked="${c === e.color}" style="--k:${c}" aria-label="Color"></button>`).join('')}</div>
        <p class="ct-aviso" role="alert">${esc(e.aviso)}</p>
        <div class="ct-pie"><button type="button" class="ct-suave" data-ct="cancela">Cancelar</button><button type="button" class="ct-fuerte" data-ct="crea"${e.enviando ? ' disabled' : ''}>${e.enviando ? 'Creando…' : 'Crear categoría'}</button></div></div>`;
    }
    if (e.pide && mias.some(c => c.id === e.pide)) {
      const c = mias.find(x => x.id === e.pide);
      return `<div class="ct-caja ct-borra" style="--k:${esc(c.color)}"><small>Eliminar categoría</small>
        <div class="ct-muestra"><span class="ct-chip" aria-hidden="true"><i></i><span>${esc(c.nombre)}</span></span></div>
        <p>Sus chats no se borran: pasan a <b>Claude</b>.</p><p class="ct-aviso" role="alert">${esc(e.aviso)}</p>
        <div class="ct-pie"><button type="button" class="ct-suave" data-ct="no">Conservarla</button><button type="button" class="ct-peligro" data-ct="borra"${e.enviando ? ' disabled' : ''}>${e.enviando ? 'Eliminando…' : 'Sí, eliminar'}</button></div></div>`;
    }
    const otras = o.otras || [], abierto = e.mas || otras.some(c => c.id === o.actual);
    let n = 0;
    const a = c => chip(c, o.actual, n++, false), m = c => chip(c, o.actual, n++, e.ordenando);
    return `<div class="ct-caja${e.ordenando ? ' ordenando' : ''}"><small>${e.ordenando ? 'Toca × en la que quieras quitar' : 'Guardar este chat en'}</small>
      <div class="ct-grupo">${(e.ordenando ? [] : o.fijas).map(a).join('')}${mias.map(m).join('')}${e.ordenando ? '' : (abierto ? otras.map(a).join('') : '') + (otras.length && !otras.some(c => c.id === o.actual) ? `<button type="button" class="ct-mas" data-ct="mas" aria-expanded="${!!abierto}">${abierto ? 'Menos' : 'Más…'}</button>` : '')}</div>
      <div class="ct-acciones">${e.ordenando ? '<button type="button" class="ct-fuerte" data-ct="ordena">Listo</button>'
        : `<button type="button" class="ct-crear" data-ct="nueva"><b>＋</b> Nueva categoría</button>${mias.length ? '<button type="button" class="ct-suave" data-ct="ordena">Eliminar…</button>' : ''}`}</div></div>`;
  }

  function pinta(nodo, foco) {
    const o = nodo._o, e = nodo._e, h = arma(o, e);
    if (nodo._h !== h) {
      const antes = nodo.contains(document.activeElement) && document.activeElement.dataset;
      const sel = foco || (antes && antes.ct ? `[data-ct="${antes.ct}"]${antes.id ? `[data-id="${CSS.escape(antes.id)}"]` : ''}` : null);
      const escribia = nodo.contains(document.activeElement) && document.activeElement.matches('input');
      nodo.innerHTML = nodo._h = h;
      const i = nodo.querySelector('input');
      if (i) i.value = e.borrador;
      const f = escribia && !foco ? i : sel && nodo.querySelector(sel);
      if (f) f.focus({ preventScroll: true });
    }
    muestra(nodo);
  }

  /* la ficha de ejemplo cambia mientras escribes, sin rehacer nada */
  function muestra(nodo) {
    const m = nodo.querySelector('.ct-nueva .ct-muestra > span');
    if (!m) return;
    m.style.setProperty('--k', nodo._e.color);
    m.lastElementChild.textContent = nodo._e.borrador.trim() || 'Tu categoría';
  }

  async function crea(nodo) {
    const e = nodo._e, o = nodo._o, nombre = e.borrador.trim();
    if (e.enviando) return;
    if (!nombre) { e.aviso = 'Ponle un nombre.'; return pinta(nodo, 'input'); }
    e.enviando = true; e.aviso = ''; pinta(nodo);
    const r = await o.api('POST', 'categorias/crea', { nombre, color: e.color });
    e.enviando = false;
    if (!carga(r)) { e.aviso = (r && r.error) || 'No se pudo crear.'; return pinta(nodo, 'input'); }
    e.creando = false; e.borrador = '';
    const id = 'mia/' + r.creada;
    nodo._o.actual = id;
    pinta(nodo, `.ct-chip[data-id="${CSS.escape(id)}"]`);
    nodo._o.cambio(); nodo._o.elige(id);
  }

  async function borra(nodo) {
    const e = nodo._e, o = nodo._o, id = e.pide;
    if (e.enviando) return;
    e.enviando = true; e.aviso = ''; pinta(nodo);
    const r = await o.api('POST', 'categorias/quita', { nombre: id.slice(4) });
    e.enviando = false;
    if (!carga(r)) { e.aviso = (r && r.error) || 'No se pudo eliminar.'; return pinta(nodo); }
    e.pide = null; e.ordenando = e.ordenando && propias.length > 0;
    const actual = nodo._o.actual === id ? 'claude' : nodo._o.actual;
    nodo._o.actual = actual;
    pinta(nodo, '[data-ct="nueva"]');
    nodo._o.cambio(); if (o.actual === 'claude') nodo._o.elige('claude');
  }

  function toca(ev) {
    const nodo = ev.currentTarget, b = ev.target.closest('[data-ct]');
    ev.stopPropagation();
    if (!b) return;
    ev.preventDefault();
    const e = nodo._e, que = b.dataset.ct;
    if (que === 'elige') { if (e.ordenando) return; nodo._o.actual = b.dataset.id; pinta(nodo); return nodo._o.elige(b.dataset.id); }
    if (que === 'crea') return void crea(nodo);
    if (que === 'borra') return void borra(nodo);
    let foco = null;
    if (que === 'nueva') { e.creando = true; e.aviso = ''; e.borrador = ''; e.color = COLORES[propias.length % COLORES.length]; foco = 'input'; }
    else if (que === 'cancela') { e.creando = false; foco = '[data-ct="nueva"]'; }
    else if (que === 'color') { e.color = b.dataset.c; }
    else if (que === 'ordena') { e.ordenando = !e.ordenando; }
    else if (que === 'pide') { e.pide = b.dataset.id; e.aviso = ''; foco = '[data-ct="no"]'; }
    else if (que === 'no') { e.pide = null; }
    else if (que === 'mas') { e.mas = !e.mas; }
    pinta(nodo, foco);
  }

  /* o: { clave, actual, fijas, otras, api(metodo, ruta, cuerpo), elige(id), cambio() }.
     Lo que estés haciendo (nombre a medias, color) se conserva aunque el chat se vuelva a dibujar. */
  function monta(nodo, o) {
    if (!nodo._o) {
      nodo.addEventListener('click', toca);
      nodo.addEventListener('input', ev => { nodo._e.borrador = ev.target.value; nodo._e.aviso = ''; const a = nodo.querySelector('.ct-aviso'); if (a) a.textContent = ''; muestra(nodo); });
      nodo.addEventListener('keydown', ev => {
        const e = nodo._e;
        if (ev.key === 'Escape' && (e.creando || e.pide || e.ordenando)) { ev.stopPropagation(); e.creando = e.ordenando = false; e.pide = null; return pinta(nodo, '[data-ct="nueva"]'); }
        if (ev.key === 'Enter' && ev.target.matches('input') && !ev.isComposing) { ev.preventDefault(); crea(nodo); }
        ev.stopPropagation();
      });
    }
    if (!estados.has(o.clave)) estados.set(o.clave, { creando: false, ordenando: false, pide: null, mas: false, borrador: '', color: COLORES[0], aviso: '', enviando: false });
    nodo._o = o; nodo._e = estados.get(o.clave);
    pinta(nodo);
  }

  return { COLORES, carga, lista, nombres, color, rotulo, seccion, monta };
})();
