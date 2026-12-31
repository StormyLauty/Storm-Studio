/* ====== GYM: tu rutina como un juego. Un solo archivo para la web, la app de Windows (que abre la web) y el iPhone ====== */
const Gym = (() => {
  const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
  const RUTINAS = ['Pecho', 'Espalda', 'Pierna', 'Hombro', 'Brazo', 'Glúteo', 'Abdomen', 'Cardio', 'Full body', 'Pecho y tríceps', 'Espalda y bíceps'];
  const NOMBRES = { 1: ['Comida'], 2: ['Comida', 'Cena'], 3: ['Desayuno', 'Comida', 'Cena'], 4: ['Desayuno', 'Comida', 'Merienda', 'Cena'], 5: ['Desayuno', 'Colación', 'Comida', 'Merienda', 'Cena'], 6: ['Desayuno', 'Colación', 'Comida', 'Pre-entreno', 'Post-entreno', 'Cena'] };
  const HORAS = { 1: ['14:00'], 2: ['14:00', '21:00'], 3: ['08:00', '14:00', '21:00'], 4: ['08:00', '13:30', '17:00', '21:00'], 5: ['07:30', '10:30', '14:00', '17:30', '21:00'], 6: ['07:00', '10:00', '13:30', '16:30', '19:30', '22:00'] };
  const e = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICONO = { comida: '🍽️', gym: '💪', peso: '⚖️', otra: '🔔' };
  const CADA = [[1, 'Cada día'], [3, 'Cada 3 días'], [7, 'Cada semana'], [14, 'Cada 2 semanas'], [30, 'Cada mes']];
  const fecha = (f, o) => new Date(f + 'T12:00:00').toLocaleDateString('es-MX', o || { day: 'numeric', month: 'short' });
  const dias = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
  const kilos = n => n.toFixed(1);
  const min = h => +h.slice(0, 2) * 60 + +h.slice(3);
  const insignia = (color, nivel) => `<svg class="gy-insignia" viewBox="0 0 120 132" style="--r:${color}" aria-hidden="true"><path class="a" d="M60 4 112 26v42c0 32-22 50-52 60C30 118 8 100 8 68V26z"/><path class="b" d="M60 16 100 33v35c0 24-16 39-40 48-24-9-40-24-40-48V33z"/><g class="c"><path d="M38 66h44M34 54v24M46 48v36M74 48v36M86 54v24"/></g>${Array.from({ length: Math.min(3, Math.floor(nivel / 2)) }, (_, i, ) => `<path class="d" d="m${46 + i * 14} 98 3 6 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1z" transform="translate(${(3 - Math.min(3, Math.floor(nivel / 2))) * 7},-2) scale(1)"/>`).join('')}</svg>`;

  function monta(caja, { pide }) {
    let d = null, paso = 0, borrador = null, firma = '', fallo = '', ocupado = false, tramo = 90;
    const escrito = { kg: '', fecha: '' };
    caja.classList.add('gy');

    const nuevoBorrador = p => p ? JSON.parse(JSON.stringify(p)) : { comidas: HORAS[3].map((hora, i) => ({ hora, nombre: NOMBRES[3][i] })), dias: [0, 1, 2, 3, 4], rutina: {}, hora_gym: '18:00', duracion: 75, otras: [] };

    /* ---------- asistente: cuatro pasos cortos ---------- */
    const PASOS = [
      ['🍽️', '¿Cuántas veces comes al día?', () => `<div class="gy-numeros">${[1, 2, 3, 4, 5, 6].map(n => `<button type="button" data-a="cuantas" data-n="${n}" aria-pressed="${borrador.comidas.length === n}">${n}</button>`).join('')}</div>
        <div class="gy-lista">${borrador.comidas.map((c, i) => `<label><input data-c="comidas.${i}.nombre" value="${e(c.nombre)}" maxlength="30" aria-label="Nombre"><input type="time" data-c="comidas.${i}.hora" value="${e(c.hora)}" aria-label="Hora"></label>`).join('')}</div>`],
      ['📅', '¿Qué días vas al gimnasio?', () => `<div class="gy-dias">${DIAS.map((n, i) => `<button type="button" data-a="dia" data-n="${i}" aria-pressed="${borrador.dias.includes(i)}"><b>${n.slice(0, 2)}</b><small>${borrador.dias.includes(i) ? '💪' : '😴'}</small></button>`).join('')}</div>
        <div class="gy-par"><label>¿A qué hora?<input type="time" data-c="hora_gym" value="${e(borrador.hora_gym)}"></label><label>¿Cuánto dura?<select data-c="duracion">${[45, 60, 75, 90, 120].map(m => `<option value="${m}"${m === +borrador.duracion ? ' selected' : ''}>${m} min</option>`).join('')}</select></label></div>`],
      ['🏋️', '¿Qué toca cada día?', () => borrador.dias.map(i => `<div class="gy-toca"><label><b>${DIAS[i]}</b><input data-c="rutina.${i}" value="${e(borrador.rutina[i] || '')}" maxlength="40" placeholder="Escribe o elige abajo"></label><div>${RUTINAS.map(r => `<button type="button" data-a="rutina" data-n="${i}" data-v="${e(r)}" aria-pressed="${borrador.rutina[i] === r}">${r}</button>`).join('')}</div></div>`).join('') || '<p>Primero elige al menos un día.</p>'],
      ['⏰', '¿Algo más que quieras que te recuerde?', () => `<p>Creatina, agua, dormir, estudiar… Te aviso 5 minutos antes y a la hora.</p><div class="gy-lista">${borrador.otras.map((a, i) => `<label><input data-c="otras.${i}.nombre" value="${e(a.nombre)}" maxlength="30" placeholder="¿Qué es?" aria-label="Actividad"><input type="time" data-c="otras.${i}.hora" value="${e(a.hora)}" aria-label="Hora"><button type="button" data-a="quita" data-n="${i}" aria-label="Quitar">×</button></label>`).join('')}</div><button type="button" class="gy-mas" data-a="otra">＋ Añadir recordatorio</button>`]
    ];
    const asistente = () => { const [ico, titulo, cuerpo] = PASOS[paso]; return `<div class="gy-asis">
      <div class="gy-puntos">${PASOS.map((_, i) => `<i class="${i <= paso ? 'si' : ''}"></i>`).join('')}</div>
      <span class="gy-ico">${ico}</span><h3>${titulo}</h3>${cuerpo()}
      <p class="gy-fallo" role="alert">${e(fallo)}</p>
      <div class="gy-pie">${paso || d.plan ? `<button type="button" data-a="atras">${paso ? '‹ Atrás' : 'Cancelar'}</button>` : ''}<button type="button" class="gy-prim" data-a="sigue">${paso < PASOS.length - 1 ? 'Siguiente ›' : ocupado ? 'Guardando…' : '¡Empezar mi racha! 🔥'}</button></div></div>`; };

    /* ---------- tablero ---------- */
    function cuenta() {
      const ya = min(d.ahora), sig = d.eventos.find(x => min(x.hora) > ya && !(x.tipo === 'comida' && d.comidas_hoy.includes(x.i)) && !(x.tipo === 'gym' && d.gym_hoy) && !(x.tipo === 'peso' && d.peso.hoy));
      if (!sig) return ['Por hoy es todo', 'Descansa, mañana seguimos ✨'];
      const m = min(sig.hora) - ya;
      return [`En ${m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'}`, `${ICONO[sig.tipo]} ${sig.nombre} · ${sig.hora}`];
    }
    /* curva del peso: los puntos se separan según los días que pasaron entre ellos */
    function grafica(lista, meta) {
      if (lista.length < 2) return `<div class="gy-vacio"><b>📈</b><p>${lista.length ? 'Con tu siguiente pesada aparece tu curva.' : 'Anota tu primer peso y aquí verás cómo vas cambiando.'}</p></div>`;
      const W = 600, H = 230, IZQ = 52, DER = 14, ARR = 26, ABA = 26;
      const v = lista.map(x => x[1]).concat(meta ? [meta] : []), bajo = Math.min(...v), alto = Math.max(...v), aire = Math.max(.6, (alto - bajo) * .12);
      const t = dias(lista[0][0], lista[lista.length - 1][0]) || 1;
      const x = f => IZQ + dias(lista[0][0], f) / t * (W - IZQ - DER), y = k => ARR + (alto + aire - k) / (alto - bajo + aire * 2) * (H - ARR - ABA);
      const linea = lista.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('');
      const fin = lista[lista.length - 1];
      return `<svg class="gy-curva" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tu peso: de ${kilos(lista[0][1])} a ${kilos(fin[1])} kilos">
        <defs><linearGradient id="gy-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8a4c" stop-opacity=".45"/><stop offset="1" stop-color="#ff8a4c" stop-opacity="0"/></linearGradient></defs>
        ${[alto, (alto + bajo) / 2, bajo].map(k => `<line class="r" x1="${IZQ}" x2="${W - DER}" y1="${y(k)}" y2="${y(k)}"/><text x="0" y="${y(k) + 4}">${kilos(k)}</text>`).join('')}
        ${meta ? `<line class="m" x1="${IZQ}" x2="${W - DER}" y1="${y(meta)}" y2="${y(meta)}"/><text class="m" x="${W - DER}" y="${y(meta) - 7}" text-anchor="end">Meta ${kilos(meta)}</text>` : ''}
        <path class="a" d="${linea}L${x(fin[0]).toFixed(1)} ${H - ABA}L${IZQ} ${H - ABA}Z"/><path class="l" d="${linea}" pathLength="1"/>
        ${lista.map(p => `<circle cx="${x(p[0]).toFixed(1)}" cy="${y(p[1]).toFixed(1)}" r="${p === fin ? 6 : 4}"><title>${fecha(p[0])}: ${kilos(p[1])} kg</title></circle>`).join('')}
        <text x="${IZQ}" y="${H - 6}">${fecha(lista[0][0])}</text><text x="${W - DER}" y="${H - 6}" text-anchor="end">${fecha(fin[0])}</text></svg>`;
    }
    function bascula() {
      const p = d.peso, todo = p.lista, ult = todo[todo.length - 1], prev = todo[todo.length - 2];
      const lista = tramo ? todo.filter(x => dias(x[0], d.hoy) <= tramo) : todo;
      const cambio = (n, etq) => `<span class="${!n ? '' : p.meta && ult ? (Math.abs(ult[1] - p.meta) < Math.abs(ult[1] - n - p.meta) ? 'bien' : 'mal') : ''}"><b>${n > 0 ? '▲ +' : n < 0 ? '▼ ' : ''}${kilos(n)} kg</b><small>${etq}</small></span>`;
      const falta = p.meta && ult ? Math.abs(ult[1] - p.meta) : 0, en = dias(d.hoy, p.proximo);
      const cuando = p.hoy != null ? `✓ Ya te pesaste hoy. La siguiente: ${fecha(p.proximo, { weekday: 'long', day: 'numeric', month: 'long' })}` : p.toca ? '⚖️ Hoy te toca pesarte' : todo.length ? `Te toca el ${fecha(p.proximo, { weekday: 'long', day: 'numeric', month: 'long' })} (en ${en} ${en === 1 ? 'día' : 'días'})` : 'Elige cada cuándo quieres que te avise';
      return `<section class="gy-peso ${p.toca && p.hoy == null ? 'toca' : ''}">
        <header><h4>⚖️ Tu peso</h4>${todo.length > 1 ? `<div class="gy-tramos">${[[30, '1 mes'], [90, '3 meses'], [0, 'Todo']].map(([n, t]) => `<button type="button" data-a="tramo" data-n="${n}" aria-pressed="${tramo === n}">${t}</button>`).join('')}</div>` : ''}</header>
        <div class="gy-kilos"><div><b>${ult ? kilos(ult[1]) : '—'}</b><em>kg</em><small>${ult ? (ult[0] === d.hoy ? 'hoy' : fecha(ult[0])) : 'sin registros'}</small></div>
          <div class="gy-cambios">${prev ? cambio(ult[1] - prev[1], 'desde la última') : ''}${todo.length > 2 ? cambio(ult[1] - todo[0][1], 'desde que empezaste') : ''}${p.meta && ult ? `<span class="${falta < .05 ? 'bien' : ''}"><b>${falta < .05 ? '🎯 ¡Meta!' : kilos(falta) + ' kg'}</b><small>${falta < .05 ? 'lo lograste' : 'para tu meta'}</small></span>` : ''}</div></div>
        ${grafica(lista, p.meta)}
        <div class="gy-anota"><label>Peso (kg)<input data-kg="kg" type="number" inputmode="decimal" step="0.1" min="25" max="350" placeholder="${ult ? kilos(ult[1]) : '70.0'}" value="${e(escrito.kg)}"></label><label>Día<input data-kg="fecha" type="date" max="${d.hoy}" value="${e(escrito.fecha || d.hoy)}"></label><button type="button" class="gy-prim" data-a="pesar">Guardar peso</button></div>
        <p class="gy-cuando">${cuando}</p>
        <div class="gy-ajuste"><label>Me peso<select data-pe="cada">${CADA.map(([n, t]) => `<option value="${n}"${n === p.cada ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label>Avísame a las<input data-pe="hora" type="time" value="${e(p.hora)}"></label><label>Mi meta (kg)<input data-pe="meta" type="number" inputmode="decimal" step="0.1" min="25" max="350" placeholder="opcional" value="${p.meta ?? ''}"></label></div>
        ${todo.length ? `<ul class="gy-historia">${todo.slice(-6).reverse().map((x, i) => { const a = todo[todo.length - 2 - i], n = a ? x[1] - a[1] : 0; return `<li><span>${fecha(x[0], { weekday: 'short', day: 'numeric', month: 'short' })}</span><b>${kilos(x[1])} kg</b><em>${a ? (n > 0 ? '+' : '') + kilos(n) : 'inicio'}</em><button type="button" data-a="borrapeso" data-v="${x[0]}" aria-label="Borrar el peso del ${fecha(x[0])}">×</button></li>`; }).join('')}</ul>` : ''}</section>`;
    }
    /* vitrina: cada logro tiene seis medallas y una barra hacia la siguiente */
    const COLOR = ['#8b87a8', '#d08a52', '#cfd8e6', '#ffcf4a', '#6ff0d8', '#6cc4ff', '#c58bff'];
    const num = n => Number.isInteger(n) ? String(n) : n.toFixed(1);
    function vitrina() {
      const L = d.logros || [], ganadas = L.reduce((t, x) => t + x.nivel, 0), total = L.reduce((t, x) => t + x.metas.length, 0);
      const parte = x => x.sigue == null ? 1 : x.valor / x.sigue;
      const cerca = L.filter(x => x.sigue != null).sort((a, b) => parte(b) - parte(a))[0];
      return `<section class="gy-logros">
        <header><h4>🏆 Tus logros</h4><small>${ganadas} de ${total} medallas</small></header>
        ${cerca ? `<div class="gy-cerca" style="--m:${COLOR[cerca.nivel + 1]}"><b>${cerca.ico}</b><div><small>Tu próxima medalla</small><h3>${cerca.nombre} · ${['Bronce', 'Plata', 'Oro', 'Platino', 'Diamante', 'Leyenda'][cerca.nivel]}</h3>
          <div class="gy-barra"><i style="width:${Math.round(parte(cerca) * 100)}%"></i></div><span>Te ${num(cerca.sigue - cerca.valor) === '1' ? 'falta' : 'faltan'} ${num(cerca.sigue - cerca.valor)} ${cerca.que}</span></div></div>` : ''}
        <div class="gy-vitrina">${L.map(x => `<article class="${x.nivel ? 'si' : ''}" style="--m:${COLOR[x.nivel]};--s:${COLOR[Math.min(6, x.nivel + 1)]};--p:${Math.round(parte(x) * 100)}">
          <div class="gy-medalla"><b>${x.ico}</b></div>
          <h5>${x.nombre}</h5><em>${x.medalla || 'Sin medalla'}</em>
          <div class="gy-escalones" aria-label="Nivel ${x.nivel} de ${x.metas.length}">${x.metas.map((m, i) => `<i class="${i < x.nivel ? 'si' : ''}" style="--c:${COLOR[i + 1]}" title="${['Bronce', 'Plata', 'Oro', 'Platino', 'Diamante', 'Leyenda'][i]}: ${m} ${x.que}"></i>`).join('')}</div>
          <span>${x.sigue == null ? '¡Completado!' : x.id === 'kilos' && d.peso.meta == null ? 'Pon tu meta en «Tu peso»' : `${num(x.valor)} / ${x.sigue} ${x.que}`}</span></article>`).join('')}</div></section>`;
    }
    function tablero() {
      const r = d.rango, sig = r.sigue, pct = sig ? Math.round((d.xp - r.base) / (sig.xp - r.base) * 100) : 100;
      const [cuando, que] = cuenta(), semana = d.dias.filter(x => x.fecha >= d.dias[28].fecha).slice(0, 7);
      const hoyToca = d.eventos.some(x => x.tipo === 'gym'), rutina = (d.eventos.find(x => x.tipo === 'gym') || {}).nombre;
      const falla = x => x.fue === 'no' || (x.toca && x.fecha < d.hoy && x.fue !== 'si');
      const boton = x => { const hecha = x.tipo === 'comida' ? d.comidas_hoy.includes(x.i) : x.tipo === 'gym' ? d.gym_hoy === 'si' : x.tipo === 'peso' && d.peso.hoy != null;
        const accion = x.tipo === 'comida' ? `data-a="comida" data-n="${x.i}" data-v="${hecha ? 0 : 1}"` : x.tipo === 'gym' ? `data-a="fui" data-v="${hecha ? '' : 'si'}"` : x.tipo === 'peso' ? 'data-a="irpeso"' : 'disabled';
        return `<button type="button" class="${hecha ? 'hecha' : ''}" ${accion}><time>${x.hora}</time><span>${ICONO[x.tipo]} ${e(x.nombre)}</span><i>${hecha ? '✓' : x.tipo === 'gym' ? '+100' : x.tipo === 'comida' ? '+10' : ''}</i></button>`; };
      return `<div class="gy-tablero">
      <section class="gy-heroe" style="--r:${r.color}">
        <div class="gy-rango">${insignia(r.color, r.nivel)}<div><small>Tu rango</small><h3>${r.nombre}</h3><div class="gy-barra"><i style="width:${pct}%"></i></div><span>${d.xp} XP${sig ? ` · faltan ${sig.xp - d.xp} para <b style="color:${sig.color}">${sig.nombre}</b>` : ' · lo más alto'}</span></div></div>
        <div class="gy-datos">
          <div class="gy-racha ${d.racha ? 'viva' : ''}"><i class="gy-llama">🔥</i><b>${d.racha}</b><small>${d.racha === 1 ? 'día de racha' : 'días de racha'}</small></div>
          <div><i>🏅</i><b>${d.mejor}</b><small>récord</small></div>
          <div><i>💪</i><b>${d.entrenos}</b><small>${d.entrenos === 1 ? 'entreno' : 'entrenos'}</small></div>
          <div class="gy-sigue"><small>Lo que sigue</small><b>${cuando}</b><span>${e(que)}</span></div></div></section>
      <section class="gy-dia ${hoyToca && !d.gym_hoy ? 'toca' : ''}">
        <header><h4>Hoy, ${fecha(d.hoy, { weekday: 'long', day: 'numeric' })}</h4><small>${d.comidas_hoy.length}/${d.plan.comidas.length} comidas</small></header>
        <h3>${d.gym_hoy === 'si' ? '¡Entrenamiento hecho! 💪' : d.gym_hoy === 'no' ? 'Hoy no fuiste. Mañana se recupera.' : hoyToca ? 'Toca ' + e(rutina) : 'Día de descanso 😴'}</h3>
        <div class="gy-pie">${d.gym_hoy ? '<button type="button" data-a="fui" data-v="">Deshacer</button>' : `<button type="button" class="gy-prim" data-a="fui" data-v="si">${hoyToca ? 'Sí fui ✔' : 'Fui de todos modos ✔'}</button>${hoyToca ? '<button type="button" data-a="fui" data-v="no">No voy hoy</button>' : ''}`}</div>
        ${d.falta_ayer ? '<div class="gy-ayer"><span>¿Ayer fuiste al gym? Márcalo para no perder la racha.</span><div><button type="button" class="gy-prim" data-a="ayer" data-v="si">Sí fui</button><button type="button" data-a="ayer" data-v="no">No</button></div></div>' : ''}
        <div class="gy-misiones">${d.eventos.map(boton).join('')}</div>
        <button type="button" class="gy-mas" data-a="editar">⚙ Cambiar mi plan</button></section>
      ${bascula()}
      <div class="gy-lado">
        <section class="gy-semana"><header><h4>Tu semana</h4></header><div class="gy-7">${semana.map((x, i) => `<span class="${x.fue === 'si' ? 'si' : falla(x) ? 'no' : x.toca ? 'toca' : ''}${x.fecha === d.hoy ? ' hoy' : ''}"><small>${DIAS[i].slice(0, 2)}</small><b>${x.fue === 'si' ? '✓' : falla(x) ? '✕' : x.toca ? '💪' : '·'}</b><em>${e(d.plan.rutina[i] || '')}</em></span>`).join('')}</div>
          <header class="gy-sub"><h4>Últimas 5 semanas</h4></header><div class="gy-mapa">${d.dias.map(x => `<i class="${x.fue === 'si' ? 'si' : falla(x) ? 'no' : ''}${x.fecha === d.hoy ? ' hoy' : ''}" title="${x.fecha}"></i>`).join('')}</div></section>
        </div>
      ${vitrina()}</div>
      <p class="gy-fallo" role="alert">${e(fallo)}</p>`;
    }

    function pinta(arriba) {
      if (!d) { caja.innerHTML = `<p class="gy-cargando">${e(fallo) || 'Cargando tu gym…'}</p>`; return; }
      const enAsistente = !d.plan || borrador;
      if (enAsistente && !borrador) borrador = nuevoBorrador(d.plan);
      const h = enAsistente ? asistente() : tablero();
      caja.classList.toggle('gy-en-asis', !!enAsistente);
      if (h !== firma) { caja.innerHTML = firma = h; }
      if (arriba) caja.scrollIntoView({ block: 'nearest' });
    }
    async function carga() {
      let r; try { r = await pide('gym'); } catch (x) { r = null; }
      if (!r || r.error) { fallo = (r && r.error) || 'Sin conexión con la VPS.'; return pinta(); }
      d = r; fallo = ''; if (!(caja.contains(document.activeElement) && document.activeElement.matches('input,select'))) pinta();
    }

    function fiesta(texto, sub, color) {
      const f = document.createElement('div');
      f.className = 'gy-fiesta'; f.style.setProperty('--r', color);
      f.innerHTML = `<div><b>${e(texto)}</b><span>${e(sub)}</span></div>${Array.from({ length: 36 }, (_, i) => `<i style="--x:${Math.cos(i) * (120 + i * 5)}px;--y:${Math.sin(i * 1.7) * (140 + i * 4)}px;--c:${['#ff3d7f', '#ffd54a', '#8b6bff', '#3ee6d0'][i % 4]};--t:${(i % 6) * 40}ms"></i>`).join('')}`;
      document.body.append(f); f.onclick = () => f.remove(); setTimeout(() => f.remove(), 2600);
    }
    async function manda(ruta, cuerpo) {
      if (ocupado) return;
      ocupado = true; fallo = '';
      let r; try { r = await pide(ruta, cuerpo); } catch (x) { r = null; }
      ocupado = false;
      if (!r || r.error) { fallo = (r && r.error) || 'No se pudo guardar.'; return pinta(); }
      d = r;
      if (ruta === 'gym/plan') borrador = null;
      pinta(ruta === 'gym/plan');
      if (ruta === 'gym/peso' && cuerpo.kg) { escrito.kg = escrito.fecha = ''; pinta(); }
      if (r.nuevos && r.nuevos.length && !r.subio) fiesta('¡Medalla nueva!', r.nuevos.join('   '), '#ffcf4a');
      else if (r.subio) fiesta('¡Subiste a ' + r.rango.nombre + '!', r.xp + ' XP', r.rango.color);
      else if (cuerpo.gym === 'si') fiesta('🔥 Racha de ' + r.racha, '+' + r.ganado + ' XP', r.rango.color);
    }

    caja.addEventListener('input', ev => {
      if (ev.target.dataset.kg) return void (escrito[ev.target.dataset.kg] = ev.target.value);
      const c = ev.target.dataset.c; if (!c || !borrador) return;
      const k = c.split('.'), ult = k.pop();
      k.reduce((o, x) => o[x], borrador)[ult] = ev.target.value;
    });
    caja.addEventListener('change', ev => {
      if (!ev.target.dataset.pe) return;
      const v = k => caja.querySelector(`[data-pe=${k}]`).value;
      manda('gym/pesaje', { cada: +v('cada'), hora: v('hora'), meta: v('meta') });
    });
    caja.addEventListener('keydown', ev => { if (ev.key === 'Enter' && ev.target.dataset.kg) caja.querySelector('[data-a=pesar]').click(); });
    caja.addEventListener('click', ev => {
      const b = ev.target.closest('[data-a]'); if (!b) return;
      const a = b.dataset.a, n = +b.dataset.n, v = b.dataset.v;
      fallo = '';
      if (a === 'cuantas') borrador.comidas = HORAS[n].map((hora, i) => ({ hora, nombre: NOMBRES[n][i] }));
      else if (a === 'dia') borrador.dias = borrador.dias.includes(n) ? borrador.dias.filter(x => x !== n) : [...borrador.dias, n].sort();
      else if (a === 'rutina') borrador.rutina[n] = v;
      else if (a === 'otra') borrador.otras.push({ nombre: '', hora: '10:00', dias: [0, 1, 2, 3, 4, 5, 6] });
      else if (a === 'quita') borrador.otras.splice(n, 1);
      else if (a === 'editar') { borrador = nuevoBorrador(d.plan); paso = 0; }
      else if (a === 'atras') { if (paso) paso--; else borrador = null; }
      else if (a === 'sigue') {
        if (paso === 1 && !borrador.dias.length) fallo = 'Elige al menos un día.';
        else if (paso < PASOS.length - 1) paso++;
        else return void manda('gym/plan', borrador);
      }
      else if (a === 'tramo') tramo = n;
      else if (a === 'irpeso') { const i = caja.querySelector('[data-kg=kg]'); i.scrollIntoView({ behavior: 'smooth', block: 'center' }); return void i.focus({ preventScroll: true }); }
      else if (a === 'pesar') return void manda('gym/peso', { kg: escrito.kg, fecha: escrito.fecha || d.hoy });
      else if (a === 'borrapeso') { if (!confirm('¿Borrar el peso del ' + fecha(v) + '?')) return; return void manda('gym/peso', { borra: v }); }
      else if (a === 'fui') return void manda('gym/marca', { gym: v });
      else if (a === 'ayer') { const x = new Date(d.hoy + 'T12:00:00'); x.setDate(x.getDate() - 1); return void manda('gym/marca', { gym: v, fecha: x.toISOString().slice(0, 10) }); }
      else if (a === 'comida') return void manda('gym/marca', { comida: n, hecha: v === '1' });
      pinta(a === 'sigue' || a === 'atras' || a === 'editar');
    });
    const reloj = setInterval(() => { if (!caja.isConnected) return clearInterval(reloj); if (!document.hidden && caja.offsetParent && !borrador) carga(); }, 30000);
    pinta(); carga();
    return { carga };
  }
  return { monta };
})();
