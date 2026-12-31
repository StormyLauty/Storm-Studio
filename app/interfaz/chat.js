'use strict';
/* Instancias de chat. Cada pestaña tiene su propio estado, borrador, adjuntos y tarea; nada es global.
   La ejecución sigue en la VPS: aquí solo se envía, se consulta «estado» y se pinta. */
const MODELOS = [['claude-opus-5-6', 'Opus 5.6'], ['claude-sonnet-5-6', 'Sonnet 5.6'], ['claude-fable-5-2', 'Fable 5.2 (créditos)'], ['claude-haiku-5-5', 'Haiku 5.5'], ['claude-opus-5-5', 'Opus 5.5'], ['claude-sonnet-5-5', 'Sonnet 5.5'], ['claude-opus-4-8', 'Opus 4.8']];
const ESFUERZOS = [['low', 'Bajo'], ['medium', 'Medio'], ['high', 'Alto'], ['xhigh', 'Muy alto'], ['max', 'Máximo']];
const UUID = /^[0-9a-f-]{36}$/;

const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const formato = t => esc(t).replace(/```\w*\n?([\s\S]*?)```/g, '<pre>$1</pre>').replace(/^#{1,4} +(.*)$/gm, '<b>$1</b>').replace(/^[ \t]*[-*] +/gm, '• ')
  .replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
const SUGERENCIAS = {
  apps: ['Haz más grandes los botones del iPhone', 'Cambia los colores del chat', 'Añade una animación al abrir las pestañas'],
  web: ['Mejora los colores de la portada', 'Añade una animación al inicio'],
  claude: ['Agéndame algo para mañana', '¿Qué tengo esta semana?', 'Dame 3 ideas para un Short']
};
const FLECHA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>';
const lapso = s => { s = Math.max(0, Math.round(s)); return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + s % 60 + ' s'; };

const Datos = {
  juegos: [], chats: [],
  categorias() { return ['claude', 'apps', 'minecraft', 'roblox', 'roblox/studio', ...this.juegos.map(j => 'roblox/g' + j.id), ...Categorias.nombres()]; },
  /* las categorías propias («mia/nombre») viven en la VPS: son las mismas en la web, la PC y el iPhone */
  listas: false,
  seccion: c => Categorias.seccion(c),
  async cargaCategorias() {
    const d = await window.stz.api('GET', 'categorias');
    if (!Categorias.carga(d)) return;
    this.listas = true;
    // las que se crearon cuando vivían solo en este dispositivo se suben una vez, con sus chats
    let antes; try { antes = JSON.parse(localStorage.getItem('stz-categorias')); } catch (e) { antes = null; }
    if (!antes || !Array.isArray(antes.nombres)) return;
    for (const nombre of antes.nombres) {
      const chats = Object.keys(antes.chats || {}).filter(id => antes.chats[id] === nombre);
      const r = await window.stz.api('POST', 'categorias/crea', { nombre, chats: chats.length ? chats : [''] });
      if (!Categorias.carga(r) && r && r.red) return;   // sin conexión: se reintenta la próxima vez
    }
    try { localStorage.removeItem('stz-categorias'); } catch (e) { /* nada que hacer */ }
  },
  rotulo(a) {
    if (a.startsWith('mia/')) return Categorias.rotulo(a);
    const fijos = { claude: 'Claude', apps: 'Las apps', web: 'La web', minecraft: 'Minecraft', roblox: 'Roblox', 'roblox/studio': 'Studio' };
    return fijos[a] || (this.juegos.find(j => 'roblox/g' + j.id === a) || {}).nombre || 'Juego';
  },
  color: a => (a.startsWith('mia/') ? Categorias.color(a) : a === 'apps' ?'#3ee6d0' : a === 'web' ? '#ff4d8d' : a === 'minecraft' ? '#45e39c' : a.startsWith('roblox') ? '#9d9bff' : '#ffa07a'),
  async refresca() {
    await this.cargaCategorias();
    const d = await window.stz.juegos();
    if (d && !d.error && d.chats) { this.juegos = d.juegos || []; this.chats = d.chats.filter(c => c.web); }
  }
};

class Chat {
  /* p: datos persistentes de la pestaña (ambito, chat, modelo, esfuerzo, borrador) */
  constructor(p, nodo, al) {
    this.p = p; this.al = al;
    this.hilo = []; this.tarea = null; this.viva = null; this.fallo = ''; this.adj = []; this.enviando = false; this.cargando = false;
    this.el = document.createElement('div');
    this.el.className = 'chat';
    this.el.innerHTML = `<div class="c-barra"><span class="c-orbe" aria-hidden="true"><i></i><i></i></span>
      <div class="c-quien"><b class="c-titulo"></b><div><label class="c-cat"><i></i><select class="c-ambito" aria-label="Categoría"></select></label><span class="c-info"></span></div></div>
      <button type="button" class="c-mini c-mapa" title="Mapa del chat" aria-label="Mapa del chat">🗺️</button>
      <button type="button" class="c-mini c-historial" title="Abrir un chat guardado">Chats ▾</button></div>
      <div class="c-hilo" tabindex="0"></div><div class="c-vivo" aria-live="polite"></div><p class="c-fallo" hidden></p>
      <form class="c-form"><div class="c-adj"></div><textarea rows="1" maxlength="4000" placeholder="Escríbele a Claude…" aria-label="Mensaje"></textarea>
      <div class="c-pie"><button type="button" class="c-mini c-clip" title="Adjuntar archivos" aria-label="Adjuntar archivos">＋</button><input type="file" multiple hidden>
      <select class="c-modelo" aria-label="Modelo">${MODELOS.map(m => `<option value="${m[0]}">${m[1]}</option>`).join('')}</select>
      <select class="c-esfuerzo" aria-label="Esfuerzo">${ESFUERZOS.map(m => `<option value="${m[0]}">${m[1]}</option>`).join('')}</select>
      <button type="button" class="c-mini c-deshacer" hidden>↶ Deshacer</button>
      <button type="button" class="c-parar" title="Detener" aria-label="Detener" hidden><i></i></button><button type="submit" class="c-enviar" title="Enviar" aria-label="Enviar">${FLECHA}</button></div></form>`;
    nodo.append(this.el);
    const q = s => this.el.querySelector(s);
    this.q = q;
    const t = q('textarea');
    t.value = p.borrador || '';
    q('.c-modelo').value = p.modelo || (p.modelo = 'claude-sonnet-5-6');
    q('.c-esfuerzo').value = p.esfuerzo || (p.esfuerzo = 'medium');
    t.oninput = () => { p.borrador = t.value; this.crece(); this.listo(); al.cambio(); };
    /* dónde vas leyendo: se respeta aunque la pestaña se oculte o el panel se mueva */
    this.pegado = true; this.y = 0;
    const hilo = q('.c-hilo');
    hilo.addEventListener('scroll', () => { if (!hilo.clientHeight) return; this.y = hilo.scrollTop; this.pegado = hilo.scrollHeight - hilo.scrollTop - hilo.clientHeight < 70; });
    const sigue = () => { if (hilo.querySelector('.msj')) hilo.scrollTop = this.pegado ? hilo.scrollHeight : this.y; };
    hilo.addEventListener('load', () => { if (this.pegado) sigue(); }, true);
    new ResizeObserver(sigue).observe(hilo);
    q('.c-hilo').onclick = ev => {
      if (ev.target.closest('[data-ahora]')) { if (this.tarea) window.stz.api('POST', 'ahora', { tarea: this.tarea }).then(() => al.consulta()); return; }
      const b = ev.target.closest('[data-sug]'); if (b) { t.value = p.borrador = b.dataset.sug; this.crece(); this.listo(); al.cambio(); t.focus(); } };
    requestAnimationFrame(() => this.crece());
    t.onkeydown = ev => { if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) { ev.preventDefault(); this.envia(); } };
    t.onpaste = ev => { if (ev.clipboardData.files.length) { ev.preventDefault(); this.adjunta(ev.clipboardData.files); } };
    q('.c-form').onsubmit = ev => { ev.preventDefault(); this.envia(); };
    q('.c-modelo').onchange = ev => { p.modelo = ev.target.value; al.cambio(); };
    q('.c-esfuerzo').onchange = ev => { p.esfuerzo = ev.target.value; al.cambio(); };
    q('.c-ambito').onchange = ev => { p.ambito = ev.target.value; al.cambio(true); this.pinta(); al.consulta(); };
    q('.c-clip').onclick = () => q('input[type=file]').click();
    q('input[type=file]').onchange = ev => { this.adjunta(ev.target.files); ev.target.value = ''; };
    q('.c-parar').onclick = async () => { if (this.tarea) await window.stz.api('POST', 'parar', { tarea: this.tarea }); al.consulta(); };
    q('.c-mapa').onclick = () => Actividad.mapa(async () => (p.chat ? window.stz.api('GET', 'mapa/' + p.chat) : { nodos: [], union: [] }));
    q('.c-historial').onclick = ev => al.historial(this, ev.currentTarget);
    q('.c-deshacer').onclick = async () => {
      const apps = p.ambito === 'apps';
      if (!await al.confirma('¿Deshacer el último cambio de ' + (apps ? 'las apps' : 'la web') + '?')) return;
      const r = await window.stz.api('POST', (apps ? 'apps' : 'web') + '/deshacer', { x: 1 });
      this.fallo = r.error || r.texto || ''; this.pinta();
    };
    this.el.addEventListener('dragover', ev => { if ([...ev.dataTransfer.types].includes('Files')) { ev.preventDefault(); this.el.classList.add('suelta'); } });
    this.el.addEventListener('dragleave', ev => { if (!this.el.contains(ev.relatedTarget)) this.el.classList.remove('suelta'); });
    this.el.addEventListener('drop', ev => { ev.preventDefault(); this.el.classList.remove('suelta'); this.adjunta(ev.dataTransfer.files); });
    q('.c-adj').onclick = ev => { const b = ev.target.closest('[data-quita]'); if (b) { this.adj.splice(+b.dataset.quita, 1); this.pinta(); } };
    this.pinta();
    if (p.chat) this.carga();
  }

  get ocupado() { return this.enviando || !!this.tarea; }

  crece() {
    const t = this.q('textarea');
    t.style.height = 'auto';
    if (t.scrollHeight) t.style.height = Math.min(t.scrollHeight, 220) + 'px';
  }

  /* el botón de enviar despierta cuando hay algo que mandar */
  listo() { this.q('.c-enviar').classList.toggle('listo', !this.enviando && !!((this.p.borrador || '').trim() || this.adj.some(a => a.id))); }

  lanza() {
    const b = this.q('.c-enviar');
    b.classList.remove('lanza'); void b.offsetWidth; b.classList.add('lanza');
  }

  /* al tocar una categoría se repinta la bienvenida sin repetir su animación ni perder el foco */
  repintaVacio(foco) {
    this.quieto = true; this.pinta(); this.quieto = false;
    if (foco) this.q('.c-hilo').querySelector(foco)?.focus({ preventScroll: true });
  }

  /* selector de categoría de un chat nuevo: ya trae una marcada, así que no obliga a elegir */
  montaCategorias() {
    const nodo = this.q('.c-hilo .ct');
    if (!nodo) return;
    const una = c => ({ id: c, nombre: Datos.rotulo(c), color: Datos.color(c) });
    const fijas = ['claude', 'apps', 'minecraft', 'roblox'];
    Categorias.monta(nodo, {
      clave: this.p.id || 'chat', actual: this.p.ambito,
      fijas: fijas.map(una),
      otras: Datos.categorias().filter(c => !fijas.includes(c) && !c.startsWith('mia/')).map(una),
      api: (m, r, c) => window.stz.api(m, r, c),
      elige: a => { this.p.ambito = a; this.repintaVacio(`.ct-chip[data-id="${CSS.escape(a)}"]`); this.al.cambio(true); this.al.consulta(); },
      cambio: () => { this.repintaVacio(); this.al.cambio(true); }
    });
  }

  /* cada mensaje conserva su nodo: solo se anima el que es nuevo, no todos en cada consulta */
  pintaHilo(mensajes, vacio) {
    const h = this.q('.c-hilo');
    if (!mensajes.length) {
      if (h._vacio !== vacio) {
        const antes = h.scrollTop;
        h._vacio = vacio; h.innerHTML = vacio;
        if (this.quieto) h.firstElementChild.classList.add('quieto');
        h.scrollTop = antes;
      }
      return false;   // la bienvenida se lee desde arriba: no se baja sola
    }
    let cambio = false;
    if (h._vacio !== null) { h.innerHTML = ''; h._vacio = null; }
    mensajes.forEach(([clase, html], i) => {
      let n = h.children[i];
      if (!n) { n = document.createElement('div'); h.append(n); cambio = true; }
      if (n._clase !== clase) { n.className = n._clase = clase; cambio = true; }
      if (typeof html === 'string') { if (n._html !== html) { n.innerHTML = n._html = html; cambio = true; } }
      else if (Actividad.pinta(n, html, clase.includes('escribe'))) cambio = true;
    });
    while (h.children.length > mensajes.length) { h.lastChild.remove(); cambio = true; }
    return cambio;
  }

  abre(c) {
    this.p.chat = c.id; this.p.ambito = Datos.seccion(c); this.p.titulo = c.titulo;
    this.hilo = []; this.tarea = null; this.viva = null; this.fallo = ''; this.pegado = true; this.y = 0;
    this.al.cambio(true); this.carga(); this.al.consulta();
  }

  async carga() {
    const id = this.p.chat;
    if (!id) return;
    this.cargando = true; this.pinta();
    const r = await window.stz.api('GET', 'chat/' + id);
    if (this.p.chat !== id) return;
    this.cargando = false;
    if (r.error) this.fallo = r.red ? 'Sin conexión: la conversación se cargará al volver.' : r.error;
    else {
      this.hilo = r.mensajes || [];
      this.porCargar = false;
      // un chat guardado que ya no está en la VPS no bloquea la pestaña
      this.perdido = !this.hilo.length && !this.tarea;
    }
    if (r.red) this.porCargar = true;
    this.pinta(); this.abajo(true);
  }

  async adjunta(lista) {
    const nuevos = [...lista].map(archivo => ({ archivo, a: { nombre: archivo.name || 'captura.png', subiendo: true } }));
    const mios = this.adj;
    mios.push(...nuevos.map(n => n.a)); this.pinta();
    // uno detrás de otro: pueden ser cientos
    for (const { archivo, a } of nuevos) {
      if (!this.adj.includes(a)) continue;
      if (archivo.size > 2e8) { a.subiendo = false; a.error = 'Pasa de 200 MB'; this.pinta(); continue; }
      const r = await window.stz.adjunta(a.nombre, await archivo.arrayBuffer());
      a.subiendo = false;
      if (r.id) a.id = r.id; else { a.error = r.error || 'No se pudo subir'; this.fallo = a.error; }
      this.pinta();
    }
  }

  async envia() {
    this.pegado = true;
    const texto = (this.p.borrador || '').trim(), listos = this.adj.filter(a => a.id), ambito = this.p.ambito;
    if (this.adj.some(a => a.subiendo)) return;
    if (this.tarea && !this.enviando) return this.encola(texto, listos);
    if ((!texto && !listos.length) || this.ocupado) return;
    const nuevo = !this.p.chat || this.perdido;
    this.enviando = true; this.fallo = ''; this.p.borrador = ''; this.q('textarea').value = ''; this.perdido = false;
    this.lanza(); this.crece();
    this.hilo.push({ yo: true, t: texto + (listos.length ? '\n📎 ' + listos.map(a => a.nombre).join(', ') : '') });
    this.adj = []; this.pinta(); this.abajo(true);
    const desde = Date.now() / 1000 - 5;
    let r = await window.stz.api('POST', 'enviar', { id: nuevo ? null : this.p.chat, texto, ambito: ambito, modelo: this.p.modelo, esfuerzo: this.p.esfuerzo, adjuntos: listos.map(a => a.id) });
    if (r.red) {
      // puede que la VPS sí lo recibiera: se comprueba antes de dejar reenviarlo, para no duplicar la tarea
      await new Promise(ok => setTimeout(ok, 2500));
      const e = await window.stz.api('GET', 'estado?ambito=' + encodeURIComponent(ambito));
      const t = [...(e.activas || []), ...(e.hechas || [])].find(x => x.titulo === texto.slice(0, 70) && x.inicio >= desde);
      if (t) r = t;
    }
    this.enviando = false;
    if (r.error && !r.chat) {
      this.hilo.pop(); this.fallo = r.error; this.adj = listos; this.p.borrador = texto; this.q('textarea').value = texto;
    } else {
      this.tarea = r.id; this.enviado = texto; this.eraNuevo = nuevo;
      this.p.chat = r.chat;
      if (nuevo || !this.p.titulo) this.p.titulo = r.titulo;
      this.al.cambio(true);
    }
    this.pinta(); this.al.consulta();
  }

  /* con Claude trabajando, lo que mandas queda en cola y lo lee sin parar; con la caja vacía, «enviar» lo manda ya */
  async encola(texto, listos) {
    if (!texto && !listos.length) {
      if (this.viva && (this.viva.cola || []).length) await window.stz.api('POST', 'ahora', { tarea: this.tarea });
      return;
    }
    const antes = this.adj;
    this.fallo = ''; this.p.borrador = ''; this.q('textarea').value = ''; this.adj = [];
    this.lanza(); this.crece(); this.pinta();
    const r = await window.stz.api('POST', 'enviar', { id: this.p.chat, texto, ambito: this.p.ambito, modelo: this.p.modelo, esfuerzo: this.p.esfuerzo, adjuntos: listos.map(a => a.id) });
    if (r.error && !r.chat) {
      this.fallo = r.error; this.adj = antes; this.p.borrador = texto; this.q('textarea').value = texto;
    } else { this.tarea = r.id; this.viva = r; }
    this.pinta(); this.abajo(true); this.al.consulta();
  }

  /* respuesta de «estado» de su categoría; solo mira las tareas de SU chat */
  recibe(s) {
    Categorias.carga(s);
    this.uso = s.uso; this.agentes = s.agentes; this.desfase = s.ahora - Date.now() / 1000;
    const t = s.activas.find(x => x.chat === this.p.chat);
    if (t) {
      if (this.tarea !== t.id) {
        const seguia = !!this.tarea;
        this.tarea = t.id; this.enviado = t.titulo;
        if (seguia) this.carga();
      }
      this.viva = t;
    } else if (this.tarea) {
      const fin = s.hechas.find(x => x.id === this.tarea);
      if (fin) {
        this.tarea = null; this.viva = null;
        const devueltos = fin.sin_leer || [];
        if (fin.estado === 'listo') {
          this.carga().then(() => { if (this.hilo.length && this.hilo[this.hilo.length - 1].yo) { this.hilo.push({ t: fin.texto }); this.pinta(); this.abajo(true); } });
          this.al.termino(this, true);
        } else {
          this.fallo = fin.error;
          if (this.eraNuevo) this.p.chat = null;
          if (this.hilo.length && this.hilo[this.hilo.length - 1].yo) this.hilo.pop();
          if (!this.p.borrador) { this.p.borrador = this.enviado || ''; this.q('textarea').value = this.p.borrador; }
          this.al.termino(this, false);
        }
        if (devueltos.length) { this.p.borrador = [this.p.borrador, ...devueltos].filter(Boolean).join('\n\n'); this.q('textarea').value = this.p.borrador; }
      }
    }
    this.pinta();
  }

  abajo(siempre) {
    const h = this.q('.c-hilo');
    if (siempre) this.pegado = true;
    if (this.pegado) h.scrollTop = h.scrollHeight;
  }

  pinta() {
    const p = this.p, q = this.q;
    const pon = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; return true; } return false; };
    const sel = q('.c-ambito');
    // una categoría propia ya eliminada deja sus pestañas en Claude
    if (Datos.listas && p.ambito.startsWith('mia/') && !Categorias.nombres().includes(p.ambito)) p.ambito = 'claude';
    const cats = Datos.categorias();
    if (!cats.includes(p.ambito)) cats.push(p.ambito);
    pon(sel, cats.map(c => `<option value="${esc(c)}">${esc(Datos.rotulo(c))}</option>`).join(''));
    sel.value = p.ambito;
    // una conversación ya empezada no cambia de categoría
    sel.disabled = (!!p.chat && !this.perdido) || this.ocupado;
    this.el.style.setProperty('--c', Datos.color(p.ambito));
    const lista = this.hilo.map(m => m.yo ? ['msj yo', formato(m.t)] : ['msj ac-turno', m]);
    const v = this.viva, hechos = v && v.bloques || [];
    if (v && (v.texto || hechos.length)) lista.push(['msj ac-turno escribe', { t: v.texto, b: hechos }]);
    (v && v.cola || []).forEach(c => lista.push(['msj yo cola', formato(c.texto) + '<span class="cola-pie">En cola · lo lee en cuanto pueda<button type="button" data-ahora>Enviar ahora ↑</button></span>']));
    const sug = (SUGERENCIAS[p.ambito] || []).map((x, i) => `<button type="button" data-sug="${esc(x)}" style="--i:${i}">${esc(x)}</button>`).join('');
    const orbe = '<span class="c-orbe grande" aria-hidden="true"><i></i><i></i></span>';
    const vacio = this.cargando ? '<div class="c-vacio"><span class="giro"></span>Cargando la conversación…</div>'
      : this.perdido ? '<div class="c-vacio"><b>Esta conversación ya no está en la VPS</b><span>Escribe para empezar una nueva o abre otra desde «Chats».</span></div>'
        : `<div class="c-vacio">${orbe}<b>${p.ambito === 'apps' ? '¿Qué cambio en tus apps?' : p.ambito === 'web' ? '¿Qué cambio de la web?' : 'Hablemos de ' + esc(Datos.rotulo(p.ambito))}</b><span>${p.ambito === 'apps' ? 'Claude modifica las apps de PC y iPhone.' : p.ambito === 'web' ? 'Claude modifica tu página.' : 'Este chat se guarda en ' + esc(Datos.rotulo(p.ambito)) + '.'}</span>${p.chat || this.ocupado ? '' : '<div class="ct"></div>'}<div class="c-sug">${sug}</div></div>`;
    const h = q('.c-hilo'), pegado = this.pegado;
    this.pintaHilo(lista, vacio);
    if (lista.length) h.scrollTop = pegado ? h.scrollHeight : h.scrollTop || this.y;
    this.montaCategorias();
    q('.c-titulo').textContent = p.titulo || 'Chat nuevo';
    this.el.classList.toggle('trabaja', this.ocupado);
    const t = this.viva, ahora = Date.now() / 1000 + (this.desfase || 0);
    Actividad.estado(q('.c-vivo'), this.ocupado && { haciendo: t ? t.haciendo : 'Enviando', bloques: t && t.bloques, tokens: t && t.tokens, segundos: t ? ahora - t.inicio : null });
    if (pegado && lista.length) this.abajo(true);   // la tarjeta fija no debe tapar lo último
    const f = q('.c-fallo');
    f.hidden = !this.fallo; f.textContent = this.fallo;
    pon(q('.c-adj'), this.adj.map((a, i) => `<span class="${a.error ? 'mal' : ''}" title="${esc(a.error || a.nombre)}">${a.subiendo ? '<span class="giro"></span>' : ''}${esc(a.nombre.slice(0, 28))}<button type="button" data-quita="${i}" aria-label="Quitar">×</button></span>`).join(''));
    q('.c-parar').hidden = !this.tarea;
    q('.c-enviar').disabled = this.enviando || this.adj.some(a => a.subiendo);
    q('.c-deshacer').hidden = (p.ambito !== 'web' && p.ambito !== 'apps') || this.ocupado;
    this.listo();
    const u = this.uso || {};
    pon(q('.c-info'), [u.cinco && `5 h ${u.cinco.pct}%`, u.semana && `Semana ${u.semana.pct}%`, this.agentes && this.agentes.length && `${this.agentes.length} agente(s)`].filter(Boolean).map(x => `<span>${x}</span>`).join(''));
  }
}
