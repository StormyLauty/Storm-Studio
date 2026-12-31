/* Calendario de Stormz Studio. Un solo archivo para la web, la app de Windows (que abre la web) y el iPhone. */
const Agenda = (() => {
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const COLORES = { rosa: '#ff4d8d', violeta: '#9d7bff', azul: '#3ea6ff', verde: '#45e39c', naranja: '#ffa45c' };
  const DURA = [[15, '15 min'], [30, '30 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h'], [240, '4 h']];
  const e = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dia = s => new Date(s + 'T12:00:00');
  const suma = (s, n) => { const d = dia(s); d.setDate(d.getDate() + n); return iso(d); };
  const momento = c => new Date(`${c.fecha}T${c.hora}:00`);
  const nombreDia = (s, hoy) => s === hoy ? 'Hoy' : s === suma(hoy, 1) ? 'Mañana' : `${DIAS[dia(s).getDay()]} ${dia(s).getDate()} de ${MESES[dia(s).getMonth()]}`;
  const falta = c => {
    const min = Math.round((momento(c) - Date.now()) / 60000);
    if (min < 0) return 'ahora';
    if (min < 60) return `en ${min} min`;
    if (min < 1440) return `en ${Math.floor(min / 60)} h ${min % 60} min`;
    const d = Math.round(min / 1440);
    return `en ${d} ${d === 1 ? 'día' : 'días'}`;
  };

  function monta(caja, { pide, alPedirClaude }) {
    let datos = null, hoy = iso(new Date()), elegido = hoy, mes = hoy.slice(0, 7), firma = '', vivo = true, editando = null, borrarSeguro = false;
    caja.innerHTML = `<div class="cal">
      <section class="cal-mes"><header><button type="button" data-a="antes" aria-label="Mes anterior">‹</button><h2></h2><button type="button" data-a="despues" aria-label="Mes siguiente">›</button><button type="button" data-a="hoy" class="cal-hoy">Hoy</button></header>
        <div class="cal-sem">${['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map(d => `<span>${d}</span>`).join('')}</div><div class="cal-rejilla"></div></section>
      <aside class="cal-lado"><div class="cal-sigue"></div><div class="cal-dia"></div>
        <div class="cal-botones"><button type="button" class="cal-prim" data-a="nueva">＋ Nueva cita</button>${alPedirClaude ? '<button type="button" data-a="claude">✦ Pídeselo a Claude</button>' : ''}</div>
        <p class="cal-fallo" hidden></p></aside>
      <div class="cal-hoja" hidden><form novalidate></form></div></div>`;
    const q = s => caja.querySelector(s);
    const raiz = q('.cal'), hoja = q('.cal-hoja'), form = q('.cal-hoja form');
    const fallo = t => { const f = q('.cal-fallo'); f.hidden = !t; f.textContent = t || ''; };
    const citas = () => (datos ? datos.citas : []);
    const tarjeta = (c, i) => `<button type="button" class="cal-cita ${momento(c).getTime() + c.duracion * 60000 < Date.now() ? 'pasada' : ''}" data-cita="${e(c.id)}" style="--c:${COLORES[c.color] || COLORES.violeta};--i:${i}">
      <time>${e(c.hora)}</time><span><b>${e(c.titulo)}</b><small>${DURA.find(d => d[0] === c.duracion)?.[1] || c.duracion + ' min'}${c.nota ? ' · ' + e(c.nota) : ''}${c.por === 'claude' ? ' · ✦ Claude' : ''}</small></span></button>`;

    function pinta(sentido) {
      const [a, m] = mes.split('-').map(Number), primero = new Date(a, m - 1, 1, 12);
      q('.cal-mes h2').innerHTML = `${MESES[m - 1]} <em>${a}</em>`;
      const desde = suma(iso(primero), -((primero.getDay() + 6) % 7));
      const porDia = {};
      citas().forEach(c => (porDia[c.fecha] ||= []).push(c));
      const rej = q('.cal-rejilla');
      rej.innerHTML = Array.from({ length: 42 }, (_, i) => {
        const f = suma(desde, i), l = porDia[f] || [];
        return `<button type="button" data-dia="${f}" class="${f.slice(0, 7) !== mes ? 'otro' : ''} ${f === hoy ? 'es-hoy' : ''} ${f === elegido ? 'si' : ''}" aria-label="${nombreDia(f, hoy)}, ${l.length} citas">
          <b>${dia(f).getDate()}</b><span>${l.slice(0, 3).map(c => `<i style="--c:${COLORES[c.color]}"><u>${e(c.hora)} ${e(c.titulo)}</u></i>`).join('')}${l.length > 3 ? `<small>+${l.length - 3}</small>` : ''}</span></button>`;
      }).join('');
      if (sentido) { rej.classList.remove('entra-der', 'entra-izq'); void rej.offsetWidth; rej.classList.add(sentido > 0 ? 'entra-der' : 'entra-izq'); }
      const prox = citas().find(c => momento(c).getTime() + c.duracion * 60000 > Date.now());
      q('.cal-sigue').innerHTML = prox
        ? `<button type="button" data-cita="${e(prox.id)}" style="--c:${COLORES[prox.color]}"><small>Lo siguiente · <span class="cal-falta">${falta(prox)}</span></small><b>${e(prox.titulo)}</b><span>${nombreDia(prox.fecha, hoy)} · ${e(prox.hora)}</span></button>`
        : `<div><small>Agenda libre</small><b>${datos ? 'Nada pendiente' : 'Cargando…'}</b><span>${datos ? 'Agenda algo y te aviso un día antes.' : ''}</span></div>`;
      const del = porDia[elegido] || [];
      q('.cal-dia').innerHTML = `<h3>${nombreDia(elegido, hoy)}<small>${del.length ? del.length + (del.length === 1 ? ' cita' : ' citas') : 'sin citas'}</small></h3>${del.map(tarjeta).join('') || '<p>Día libre ✨</p>'}`;
    }

    function abre(c) {
      editando = c || null; borrarSeguro = false;
      const x = c || { titulo: '', fecha: elegido, hora: '10:00', duracion: 60, color: 'violeta', nota: '' };
      form.innerHTML = `<header><h3>${c ? 'Editar cita' : 'Nueva cita'}</h3><button type="button" data-a="cierra" aria-label="Cerrar">×</button></header>
        <input name="titulo" maxlength="120" placeholder="¿Qué es? Ej: Dentista" value="${e(x.titulo)}" aria-label="Nombre">
        <div class="cal-dos"><label>Día<input name="fecha" type="date" value="${e(x.fecha)}"></label><label>Hora<input name="hora" type="time" value="${e(x.hora)}"></label></div>
        <div class="cal-chips">${DURA.map(d => `<label><input type="radio" name="duracion" value="${d[0]}" ${d[0] === x.duracion ? 'checked' : ''}><span>${d[1]}</span></label>`).join('')}</div>
        <div class="cal-colores">${Object.entries(COLORES).map(([n, v]) => `<label><input type="radio" name="color" value="${n}" ${n === x.color ? 'checked' : ''}><span style="--c:${v}" title="${n}"></span></label>`).join('')}</div>
        <textarea name="nota" rows="2" maxlength="600" placeholder="Nota (opcional)">${e(x.nota)}</textarea>
        <p class="cal-fallo" hidden></p>
        <footer>${c ? '<button type="button" data-a="borra" class="cal-borra">Borrar</button>' : '<span></span>'}<button class="cal-prim">Guardar</button></footer>`;
      hoja.hidden = false;
      if (!c) setTimeout(() => form.titulo.focus(), 80);
    }
    const cierra = () => { hoja.hidden = true; editando = null; };

    async function carga() {
      if (!vivo || !caja.isConnected) return;
      const d = await pide('agenda').catch(() => ({ error: 'Sin conexión.' }));
      if (d.error) return fallo(d.error);
      fallo('');
      const nueva = JSON.stringify([d.citas, d.hoy]);
      datos = d;
      // solo se vuelve a dibujar si algo cambió, para no mover la página sola
      if (nueva !== firma) { firma = nueva; if (d.hoy !== hoy) { if (elegido === hoy) elegido = d.hoy; hoy = d.hoy; } pinta(); }
      else { const f = q('.cal-falta'), p = citas().find(c => momento(c).getTime() + c.duracion * 60000 > Date.now()); if (f && p) f.textContent = falta(p); }
    }

    form.onsubmit = async ev => {
      ev.preventDefault();
      const b = form.querySelector('footer .cal-prim'), f = form.querySelector('.cal-fallo'), v = new FormData(form);
      b.disabled = true;
      const r = await pide('agenda/guarda', { id: editando ? editando.id : null, titulo: v.get('titulo'), fecha: v.get('fecha'), hora: v.get('hora'), duracion: v.get('duracion') || undefined, color: v.get('color'), nota: v.get('nota') }).catch(() => ({ error: 'Sin conexión.' }));
      b.disabled = false;
      if (r.error) { f.hidden = false; f.textContent = r.error; return; }
      elegido = r.cita.fecha; mes = elegido.slice(0, 7); cierra(); firma = ''; carga();
      raiz.classList.remove('festeja'); void raiz.offsetWidth; raiz.classList.add('festeja');
    };
    raiz.addEventListener('click', async ev => {
      const b = ev.target.closest('button');
      if (ev.target === hoja) return cierra();
      if (!b) return;
      const d = b.dataset;
      if (d.dia) { const antes = mes; elegido = d.dia; mes = elegido.slice(0, 7); pinta(mes === antes ? 0 : mes > antes ? 1 : -1); }
      else if (d.cita) abre(citas().find(c => c.id === d.cita));
      else if (d.a === 'antes' || d.a === 'despues') { const n = d.a === 'antes' ? -1 : 1, [a, m] = mes.split('-').map(Number), x = new Date(a, m - 1 + n, 1, 12); mes = iso(x).slice(0, 7); pinta(n); }
      else if (d.a === 'hoy') { elegido = hoy; const s = hoy.slice(0, 7) === mes ? 0 : hoy.slice(0, 7) > mes ? 1 : -1; mes = hoy.slice(0, 7); pinta(s); }
      else if (d.a === 'nueva') abre();
      else if (d.a === 'cierra') cierra();
      else if (d.a === 'claude') alPedirClaude(`Agéndame para el ${nombreDia(elegido, '')} a las `);
      else if (d.a === 'borra') {
        if (!borrarSeguro) { borrarSeguro = true; b.textContent = '¿Seguro? Toca otra vez'; return; }
        const r = await pide('agenda/quita', { id: editando.id }).catch(() => ({ error: 'Sin conexión.' }));
        if (r.error) return fallo(r.error);
        cierra(); firma = ''; carga();
      }
    });
    raiz.addEventListener('keydown', ev => { if (ev.key === 'Escape') cierra(); });
    pinta();
    carga();
    const reloj = setInterval(() => { if (!caja.isConnected) clearInterval(reloj); else if (!document.hidden && hoja.hidden) carga(); }, 8000);
    return { carga, destruye() { vivo = false; clearInterval(reloj); } };
  }
  return { monta };
})();

