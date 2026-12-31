/* ====== chat de Claude: tareas, modelo, esfuerzo, uso, ofertas y agentes por categoría ====== */
const MODELOS=[['claude-opus-5-6','Opus 5.6'],['claude-sonnet-5-6','Sonnet 5.6'],['claude-fable-5-2','Fable 5.2','usa créditos'],['claude-haiku-5-5','Haiku 5.5'],['claude-opus-5-5','Opus 5.5'],['claude-sonnet-5-5','Sonnet 5.5'],['claude-opus-4-8','Opus 4.8']];
const ESFUERZOS=[['low','Bajo'],['medium','Medio'],['high','Alto'],['xhigh','Muy alto'],['max','Máximo']];
const nombreDe=(l,v)=>(l.find(x=>x[0]===v)||[v,v])[1];
const guardado=(k,d)=>{try{return localStorage.getItem('stz-'+k)||d}catch(x){return d}};
const recuerda=(k,v)=>{try{v?localStorage.setItem('stz-'+k,v):localStorage.removeItem('stz-'+k)}catch(x){}};
let modelo=guardado('modelo','claude-sonnet-5-6'),esfuerzo=guardado('esfuerzo','medium'),desfase=0,menu='';
const cats={},catg=a=>cats[a]||(cats[a]={adj:[],chat:guardado('chat-'+a,null),hilo:[],borrador:'',fallo:'',tarea:null,enviado:'',nuevo:false,estado:null,cargado:false});
let enWeb=false,fijo=null;
/* dentro de la app de Windows este panel es el chat de las apps; en el navegador sigue siendo el de la web */
const enApp=/Electron/.test(navigator.userAgent),base=enApp?'apps':'web';
const seccion=()=>{const h=location.hash;if(h==='#/minecraft')return'minecraft';if(h==='#/claude'||h==='#/agenda')return'claude';const m=h.match(/^#\/roblox\/(g\d+)$/);return m?'roblox/'+m[1]:null};
const ambito=()=>enWeb?'web':fijo||seccion()||base;
const rotulo=a=>a.startsWith('mia/')?Categorias.rotulo(a):a==='web'?'la web':a==='apps'?'Las apps':a==='claude'?'Claude':a==='minecraft'?'Minecraft':a==='roblox'?'Roblox':a==='roblox/studio'?'Studio':((D.juegos.find(j=>'roblox/'+j.id===a)||{}).n||'Juego');

const LADO=document.createElement('aside');LADO.id='lado';LADO.setAttribute('aria-label','Chat con Claude');
const ic=(d,c='')=>`<svg class="lz-i ${c}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I={agentes:ic('<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 5.5a3 3 0 0 1 0 6M18 14c2.500.6 3.500 2.700 3.500 6"/>'),
 reinicia:ic('<path d="M20 11a8 8 0 1 0-2.300 6.300M20 4v7h-7"/>','gira'),oculta:ic('<path d="M6 9l6 6 6-6"/>'),clip:ic('<path d="M20 11l-8.500 8.500a5 5 0 0 1-7-7L13 4a3.300 3.300 0 0 1 4.700 4.700L9 17.400a1.600 1.600 0 0 1-2.300-2.300L14.500 7.300"/>'),
 enviar:ic('<path d="M12 19V5M5 12l7-7 7 7"/>')};
const SUG={apps:['Cambia los colores de las apps','Haz el chat más amplio','Agrega una animación al abrir'],web:['Cambia los colores a tonos verdes','Haz las tarjetas más grandes','Agrega una animación al título'],claude:['Dame 3 ideas para un Short','Ayúdame a organizar mi semana'],minecraft:['Ideas para mi network','¿Qué plugins básicos necesito?'],juego:['Dame ideas para el próximo update','¿Cómo atraigo más jugadores?','Escribe un diálogo de terror']};
LADO.innerHTML=`<header><i class="lz-orbe" aria-hidden="true"></i><button type="button" id="lz-titb" title="Ver tus chats" aria-expanded="false"><span class="lz-pila" aria-hidden="true"><i></i><i></i><i></i></span><span class="lz-tt"><small id="lz-cat"></small><b id="lz-tit"></b></span><span class="lz-ver"><em>Tus chats</em><i id="lz-num"></i>${ic('<path d="M6 9l6 6 6-6"/>')}</span></button>
<button type="button" class="lz-ico" id="lz-foco" title="Modo enfoque: solo el chat" aria-label="Modo enfoque" aria-pressed="false">${ic('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>')}</button><button type="button" class="lz-ico" id="lz-mapa" title="Mapa del chat" aria-label="Mapa del chat">${ic('<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>')}</button><button type="button" class="lz-ico" id="lz-ag" title="Agentes" aria-label="Agentes">${I.agentes}</button><button type="button" class="lz-ico" id="lz-nuevo" title="Reiniciar sesión con Claude (empieza de cero)" aria-label="Reiniciar sesión con Claude">${I.reinicia}</button><button type="button" class="lz-ico" id="lz-ocultar" title="Ocultar el chat" aria-label="Ocultar el chat">${I.oculta}</button></header>
<div id="lz-cual"></div>
<nav id="lz-pest"><button type="button" data-pest="sec"></button><button type="button" data-pest="web">✦ Web</button></nav>
<div id="lz-hist" hidden></div><details id="lz-tareas"><summary></summary><div></div></details>
<div class="w-hilo" id="lz-hilo"></div><div id="lz-vivo" aria-live="polite"></div><p class="w-fallo" id="lz-fallo" hidden></p>
<button type="button" id="lz-deshacer">↶ Deshacer el último cambio de la web</button>
<form id="lz-form"><div id="lz-adj"></div><textarea id="lt" rows="1" maxlength="4000" placeholder="Escríbele a Claude…" aria-label="Mensaje"></textarea>
<div class="lz-pie"><button type="button" class="lz-ico" id="lz-clip" title="Adjuntar archivos" aria-label="Adjuntar archivos">${I.clip}</button><input type="file" id="lz-file" multiple hidden><button id="lz-enviar" title="Enviar" aria-label="Enviar">${I.enviar}</button></div></form>
<div id="lz-menu" hidden></div><div id="lz-fila"><div id="lz-opc"></div><footer id="lz-barra"></footer></div><i id="lz-ancho" title="Arrastra para hacer el chat más ancho" aria-hidden="true"></i><div id="lz-suelta">Suelta aquí para adjuntar</div><i id="lz-linea" aria-hidden="true"></i><div id="lz-fondo" aria-hidden="true"><i></i><i></i><i></i></div><div id="lz-velo" aria-hidden="true"></div><button type="button" id="lz-abajo" title="Ir al final" aria-label="Ir al final" hidden>↓</button><div id="lz-barrido" aria-hidden="true"><b>Sesión nueva</b></div>`;
document.body.append(LADO);
const BOTON=document.createElement('button');BOTON.id='lado-ver';BOTON.type='button';BOTON.innerHTML='<i></i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/><path class="chispa" d="M12 7.500l1 2.500 2.500 1-2.500 1-1 2.500-1-2.500-2.500-1 2.500-1z"/></svg><span>Chat</span>';BOTON.setAttribute('aria-label','Abrir el chat');BOTON.onclick=()=>abierta(true);document.body.append(BOTON);
const AG=document.createElement('dialog');AG.id='ag-dlg';document.body.append(AG);
const L=s=>LADO.querySelector(s);
/* abrir y cerrar: la clase de animación solo dura lo que dura el efecto */
let lzReloj=0;
const lzAnima=clase=>{clearTimeout(lzReloj);LADO.classList.remove('abriendo','cerrando');BOTON.classList.remove('traga');void LADO.offsetWidth;LADO.classList.add(clase);if(clase==='cerrando')BOTON.classList.add('traga');lzReloj=setTimeout(()=>{LADO.classList.remove(clase);BOTON.classList.remove('traga')},1100)};
const abierta=si=>{if(!si&&lzFoco)enfoca(false);LADO.classList.toggle('fuera',!si);lzAnima(si?'abriendo':'cerrando');if(si)BOTON.classList.remove('aviso');recuerda('lado',si?'si':'no');if(enApp)console.log('stz-lado:'+(si?1:0));colocaLado();if(si)setTimeout(()=>L('#lt').focus(),350)};
/* el orbe te sigue con la mirada y una luz acompaña al cursor */
let lzCuadro=0;
addEventListener('pointermove',ev=>{if(lzCuadro)return;lzCuadro=requestAnimationFrame(()=>{lzCuadro=0;if(LADO.classList.contains('fuera')&&!LADO.classList.contains('dentro'))return;
 const r=LADO.getBoundingClientRect(),o=L('header .lz-orbe').getBoundingClientRect(),dx=ev.clientX-o.left-o.width/2,dy=ev.clientY-o.top-o.height/2,d=Math.hypot(dx,dy)||1,f=Math.min(1,d/120);
 LADO.style.setProperty('--ox',(dx/d*f*4).toFixed(1)+'px');LADO.style.setProperty('--oy',(dy/d*f*3).toFixed(1)+'px');
 LADO.style.setProperty('--px',(ev.clientX-r.left)/r.width*100+'%');LADO.style.setProperty('--py',(ev.clientY-r.top)/r.height*100+'%')})},{passive:true});
function lzChispas(){const b=L('#lz-enviar');for(let i=0;i<12;i++){const c=document.createElement('i'),g=i*Math.PI/6,d=28+Math.random()*30;c.className='lz-chispa';
 c.style.cssText=`left:${b.offsetLeft+b.offsetWidth/2}px;top:${b.offsetTop+b.offsetHeight/2}px;--x:${Math.cos(g)*d}px;--y:${Math.sin(g)*d}px;--c:${['#ff3d7f','#ffa07a','#8b6bff','#3ea6ff'][i%4]}`;b.parentNode.append(c);setTimeout(()=>c.remove(),750)}}
const lzSaludo=()=>{const h=new Date().getHours();return h>=5&&h<12?'Buenos días':h>=12&&h<19?'Buenas tardes':'Buenas noches'};
const pon=(el,h)=>{if(el._h!==h){el._h=h;el.innerHTML=h;return true}return false};
const manda_=async(ruta,cuerpo)=>{try{return await(await fetch('api/'+ruta,{method:'POST',headers:{'Content-Type':'application/json','X-Stormz':'1'},body:JSON.stringify(cuerpo)})).json()}catch(x){return{error:'No hubo respuesta.'}}};
const formato=t=>Actividad.md(t);
const lapso=s=>{s=Math.max(0,Math.round(s));return s<60?s+' s':Math.floor(s/60)+' min '+s%60+' s'};
const giro='<i class="giro" aria-hidden="true"><b></b><b></b><b></b><b></b></i>';
const marca=e=>e==='listo'?'<i class="ok">✓</i>':e==='fallido'?'<i class="mal">✕</i>':'<i class="aro"></i>';

/* dónde vas leyendo: mover el panel en la página reinicia el scroll, así que se guarda y se repone */
let lzPegado=true;
const lzBaja=()=>{const h=L('#lz-hilo');lzPegado=true;h.scrollTop=h.scrollHeight;L('#lz-abajo').hidden=true};
function conScroll(fn){const h=L('#lz-hilo'),y=h.scrollTop,pegado=lzPegado;fn();h.scrollTop=pegado?h.scrollHeight:y;lzPegado=pegado}
function pintaHilo(caja,lista,vacio){let cambio=false;
 if(!lista.length)return pon(caja,`<p class="c-vacio">${vacio}</p>`);
 if(caja._h){caja.innerHTML='';caja._h=''}
 lista.forEach(([clase,html],i)=>{let n=caja.children[i];
  if(!n){n=document.createElement('div');n.className='w-msj '+clase+' nueva';caja.append(n);cambio=true}
  else if(n.dataset.c!==clase)n.className='w-msj '+clase;
  n.dataset.c=clase;
  if(typeof html==='string'?pon(n,html):Actividad.pinta(n,html,clase.includes('escribe')))cambio=true});
 while(caja.children.length>lista.length)caja.lastChild.remove();
 return cambio}
const colorDe=a=>colorGrupo(a);
const lzCats=()=>['claude','apps','web','minecraft','roblox','roblox/studio',...D.juegos.map(j=>'roblox/'+j.id),...Categorias.nombres()].filter(c=>!enApp||c!=='web');
const deCual=c=>Categorias.seccion(c);
/* cambia de categoría; si el chat aún no existe, se lleva lo escrito y los adjuntos */
function vete(a,id){const de=catg(ambito()),e=catg(a),lleva=id===undefined;
 enWeb=a==='web';fijo=enWeb?null:a;
 if(lleva){if(de!==e){e.borrador=de.borrador;e.adj=de.adj;de.borrador='';de.adj=[]}e.cargado=true;if(e.chat)abreLado(a,null)}
 else{e.cargado=true;abreLado(a,id)}
 colocaLado();L('#lt').value=e.borrador}
function pintaPanel(){const a=ambito();if(!a)return;const e=catg(a),s=e.estado||{activas:[],hechas:[],agentes:[],uso:{},ofertas:[]},ahora=Date.now()/1000+desfase;
 const webs=R_.chats.filter(c=>c.web),chats=webs.filter(c=>deCual(c)===a),otros=webs.filter(c=>deCual(c)!==a),actual=chats.find(c=>c.id===e.chat),t=s.activas.find(x=>x.chat===e.chat);
 L('[data-pest=web]').textContent=enApp?'✦ Apps':'✦ Web';
 L('#lz-cat').textContent='Chat de '+rotulo(a);
 const nuevo=!e.chat&&!e.hilo.length&&!e.tarea;
 pon(L('#lz-cual'),nuevo?'<div class="ct"></div>'+(a==='web'?'<small>En «la web», Claude modifica esta página.</small>':''):`<span style="--c:${colorDe(a)}"><i></i>Guardado en <b>${esc(rotulo(a))}</b></span>`);
 if(nuevo){const una=c=>({id:c,nombre:rotulo(c),color:colorDe(c)}),fijas=['claude','apps',...(enApp?[]:['web']),'minecraft','roblox'];
  Categorias.monta(L('#lz-cual .ct'),{clave:'web',actual:a,fijas:fijas.map(una),otras:lzCats().filter(c=>!fijas.includes(c)&&!c.startsWith('mia/')).map(una),
   api:async(m,r,c)=>m==='POST'?manda_(r,c):(await fetch('api/'+r,{cache:'no-store'})).json(),elige:vete,cambio:()=>{pintaPanel();if(!$('.w-vnc'))pinta()}})}
 const titulo=actual?actual.titulo:(t&&t.titulo)||(e.hilo.find(m=>m.yo)||{}).t||'Chat nuevo';
 L('#lz-tit').textContent=titulo.slice(0,60);L('#lz-tit').title=titulo;
 L('#lz-ag').dataset.n=s.agentes.length||'';
 pon(L('#lz-num'),String(webs.length));
 const fila=(c,i)=>`<button type="button" data-ir="${esc(c.id)}" data-de="${esc(deCual(c))}" class="${actual&&c.id===actual.id?'si':''}" style="--i:${Math.min(i,10)}"><b>${esc(c.titulo)}</b><small>${deCual(c)===a?'':esc(rotulo(deCual(c)))+' · '}${cuando(c.fecha)}</small></button>`;
 pon(L('#lz-hist'),`<h4>Chats de ${esc(rotulo(a))}</h4>`+(chats.map(fila).join('')||'<p>Aún no hay chats aquí.</p>')+(otros.length?'<h4>En otras categorías</h4>'+otros.map(fila).join(''):''));
 LADO.classList.toggle('ocupado',!!(t||e.tarea));BOTON.classList.toggle('ocupado',!!(t||e.tarea));
 const det=L('#lz-tareas');det.hidden=!(s.activas.length+s.hechas.length);
 pon(det.querySelector('summary'),(s.activas.length?giro+`En ejecución ${s.activas.length}`:'Tareas en segundo plano')+` <small>Finalizado ${s.hechas.length}</small>`);
 // los segundos van aparte para no rehacer la lista (y perder el clic) en cada tic
 pon(det.querySelector('div'),s.activas.map(x=>`<div class="lz-t"><i class="aro"></i><span>${esc(x.titulo)}</span><small data-desde="${x.inicio}"></small><button type="button" data-parar="${x.id}" aria-label="Detener">■</button></div>`).join('')
  +s.hechas.map(x=>`<button type="button" class="lz-t" data-ir="${esc(x.chat)}">${marca(x.estado)}<span>${esc(x.titulo)}</span><small class="${x.estado==='fallido'?'rojo':''}">${x.estado==='fallido'?'Fallido':lapso(x.fin-x.inicio)}</small></button>`).join(''));
 const hilo=L('#lz-hilo');
 const lista=e.hilo.map(m=>m.yo?['yo',formato(m.t)]:['ac-turno',m]);if(t&&(t.texto||(t.bloques||[]).length))lista.push(['ac-turno escribe',{t:t.texto,b:t.bloques}]);
 (t&&t.cola||[]).forEach(c=>lista.push(['yo cola',formato(c.texto)+`<span class="cola-pie">En cola · lo lee en cuanto pueda<button type="button" data-ahora="${t.id}">Enviar ahora ↑</button></span>`]));
 if(pintaHilo(hilo,lista,`<i class="lz-orbe grande"></i><em>${lzSaludo()} 👋</em><b>${a==='web'?'¿Qué cambio de la web?':a==='apps'?'¿Qué cambio de las apps?':'Hablemos de '+esc(rotulo(a))}</b><span>${a==='web'?'Colores, textos, animaciones… puedes adjuntar imágenes o videos.':s.agentes.length?'Tiene '+s.agentes.length+' agente(s) propios.':'Elige una idea o escribe la tuya.'}</span>${(SUG[a]||SUG.juego).map((t,i)=>`<button type="button" data-sug="${esc(t)}" style="--i:${i}">${esc(t)}</button>`).join('')}`)&&!lzPegado&&lista.length){const b=L('#lz-abajo');b.hidden=false;b.classList.add('nuevo')}
 pon(L('#lz-adj'),e.adj.map((f,i)=>`<span class="lz-chip ${f.error?'rojo':''}" title="${esc(f.error||f.nombre)}">${f.id?'📎':f.error?'✕':f.pct+'%'} ${esc(f.nombre.slice(0,22))}<button type="button" data-fuera="${i}" aria-label="Quitar">×</button></span>`).join(''));
 const p=seccion();L('#lz-pest').hidden=!p;if(p){const b=L('[data-pest=sec]');b.textContent='Chat de '+rotulo(p)}
 LADO.querySelectorAll('[data-pest]').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.pest==='web')===(a===base)));
 L('#lz-ag').hidden=a==='web'||a==='apps';L('#lz-deshacer').hidden=(a!=='web'&&a!=='apps')||!!t;L('#lz-deshacer').textContent='↶ Deshacer el último cambio de '+(a==='apps'?'las apps':'la web');
 Actividad.estado(L('#lz-vivo'),t?{haciendo:t.haciendo,bloques:t.bloques,tokens:t.tokens,segundos:ahora-t.inicio}:e.tarea?{haciendo:'Pensando'}:null);
 if(lzPegado&&lista.length)hilo.scrollTop=hilo.scrollHeight;
 LADO.querySelectorAll('[data-desde]').forEach(n=>n.textContent=lapso(ahora-n.dataset.desde));
 const fa=L('#lz-fallo');fa.hidden=!e.fallo;fa.textContent=e.fallo;
 L('#lz-enviar').disabled=e.tarea==='…'||e.adj.some(f=>!f.id&&!f.error);
 pintaBarra(s,titulo)}

const medidor=(etq,d)=>d?`<button type="button" class="lz-chip" data-menu="uso"><svg class="rueda" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8"/><circle class="v ${d.pct>=80?'alto':''}" cx="10" cy="10" r="8" style="stroke-dasharray:${Math.min(d.pct,100)*.503} 50.3"/></svg>${etq} ${d.pct}%</button>`:`<span class="lz-chip">${etq} …</span>`;
const dia=s=>new Date(s*1000).toLocaleString('es-MX',{weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
const barraUso=(n,p)=>`<div class="lz-uso"><span>${n}</span><b>${p}%</b><i><em style="width:${Math.min(p,100)}%" class="${p>=80?'alto':''}"></em></i></div>`;
function pintaBarra(s,titulo){const u=s.uso||{},o=(s.ofertas||[])[0];
 pon(L('#lz-opc'),`<button type="button" class="lz-chip" data-menu="modelo">${nombreDe(MODELOS,modelo)} ▾</button><button type="button" class="lz-chip" data-menu="esfuerzo">${nombreDe(ESFUERZOS,esfuerzo)} ▾</button>`);
 const barra=(n,d)=>d?`<button type="button" class="lz-med" data-menu="uso"><span>${n} <b>${d.pct}%</b></span><i><em class="${d.pct>=80?'alto':''}" style="width:${Math.min(d.pct,100)}%"></em></i></button>`:`<span class="lz-med"><span>${n} …</span><i></i></span>`;
 pon(L('#lz-barra'),`<span class="lz-carpeta" title="${esc(s.carpeta||'')}">${ico('cubo')}${esc((s.carpeta||'…').split('/').pop())}</span>${barra('5 h',u.cinco)}${barra('Semana',u.semana)}${o?`<button type="button" class="lz-chip oferta" data-menu="oferta">✦ x${o.veces}</button>`:''}`);
 const m=L('#lz-menu');m.hidden=!menu;if(!menu)return;
 const opciones=(lista,actual,k)=>lista.map(x=>`<button type="button" data-${k}="${x[0]}" class="${x[0]===actual?'si':''}">${x[1]}${x[2]?` <small>${x[2]}</small>`:''}<span>${x[0]===actual?'✓':''}</span></button>`).join('');
 let h='';
 if(menu==='modelo')h='<h4>Modelo</h4>'+opciones(MODELOS,modelo,'mod');
 else if(menu==='esfuerzo')h='<h4>Esfuerzo</h4>'+opciones(ESFUERZOS,esfuerzo,'esf');
 else if(menu==='uso')h='<h4>Tu uso del plan</h4>'+([['Límite de 5 horas',u.cinco],['Límite semanal',u.semana]].map(([n,d])=>d?barraUso(n,d.pct)+`<small>Se restablece ${d.reinicia?dia(d.reinicia):'…'}</small>`:'').join('')||'<small>Consultando…</small>');
 else if(o){const filas=[['5 horas',u.cinco,18000],['Semana',u.semana,604800]].filter(f=>f[1]);
  h=`<h4>✦ ${esc(o.nombre)}: x${o.veces}</h4><small>Hasta el ${dia(o.hasta)}. Ya está activo, no hay que hacer nada.</small>`+filas.map(([n,d,dura])=>{const entera=d.reinicia&&d.reinicia-dura>=o.desde,sin=Math.round(d.pct*o.veces);
   return barraUso(n+' · con x'+o.veces,d.pct)+barraUso(n+' · sin x'+o.veces+(entera?' (aprox.)':' (como máximo)'),sin)+(sin>100?'<small class="rojo">Sin la oferta ya habrías llegado al límite.</small>':'')}).join('')
   +`<small>Estimación a partir de tu uso real. <a href="${esc(o.url)}" target="_blank" rel="noopener">Condiciones oficiales</a></small>`}
 pon(m,h)}

async function abreLado(a,id){lzPegado=true;const e=catg(a);e.chat=id;e.hilo=[];e.fallo='';e.tarea=null;recuerda('chat-'+a,id);pintaPanel();
 if(id)try{const h=(await(await fetch('api/chat/'+id,{cache:'no-store'})).json()).mensajes||[];if(e.chat===id){e.hilo=h;const t=e.estado&&e.estado.activas.find(x=>x.chat===id);if(t){e.tarea=t.id;e.enviado=t.titulo}}}catch(x){e.fallo='No se pudo abrir el chat.'}
 pintaPanel();lzBaja()}
/* con Claude trabajando, lo que mandas queda en cola y lo lee sin parar; con la caja vacía, «enviar» lo manda ya */
async function encola_(a,e,texto,listos,t){
 if(!texto&&!listos.length){if(t&&(t.cola||[]).length)await manda_('ahora',{tarea:t.id});return}
 e.fallo='';e.borrador='';L('#lt').value='';const antes=e.adj;e.adj=[];lzPegado=true;pintaPanel();
 const r=await manda_('enviar',{id:e.chat,texto,ambito:a,modelo,esfuerzo,adjuntos:listos.map(f=>f.id)});
 if(r.error){e.fallo=r.error;e.borrador=texto;e.adj=antes;if(ambito()===a)L('#lt').value=texto}
 else{e.tarea=r.id;if(e.estado)e.estado.activas=[...e.estado.activas.filter(x=>x.chat!==r.chat),r]}
 pintaPanel();lzBaja();consulta()}
async function envia_(){const a=ambito(),e=catg(a),texto=e.borrador.trim(),listos=e.adj.filter(f=>f.id);if(L('#lz-enviar').disabled)return;
 const t=e.estado&&e.estado.activas.find(x=>x.chat===e.chat);if(e.chat&&(t||e.tarea))return encola_(a,e,texto,listos,t);
 if((!texto&&!listos.length)||e.tarea)return;
 e.fallo='';e.borrador='';L('#lt').value='';e.nuevo=!e.chat;e.enviado=texto;e.hilo.push({yo:true,t:texto+(listos.length?'\n📎 '+listos.map(f=>f.nombre).join(', '):'')});e.adj=[];e.tarea='…';lzChispas();pintaPanel();lzBaja();
 const r=await manda_('enviar',{id:e.chat,texto,ambito:a,modelo,esfuerzo,adjuntos:listos.map(f=>f.id)});
 if(r.error){e.fallo=r.error;e.hilo.pop();e.borrador=texto;e.adj=listos;e.tarea=null;if(ambito()===a)L('#lt').value=texto}else{e.tarea=r.id;e.chat=r.chat;recuerda('chat-'+a,r.chat);if(e.nuevo&&!R_.chats.some(c=>c.id===r.chat)){const c={id:r.chat,titulo:r.titulo,web:true,seccion:a,fecha:r.inicio};NUEVOS.set(c.id,c);R_.chats.unshift(c);plegadas.delete(a);if(!$('.w-vnc')){pinta();L('#lt').focus()}}}
 pintaPanel();consulta()}
/* el historial de verdad trae en su sitio los mensajes que mandaste a media respuesta */
async function relee(a,id){const e=catg(a);try{const h=(await(await fetch('api/chat/'+id,{cache:'no-store'})).json()).mensajes||[];if(e.chat===id&&h.length){e.hilo=h;pintaPanel()}}catch(x){}}
let consultando=false,ultima=0;
async function consulta(){const a=ambito();if(!a||consultando)return;consultando=true;ultima=Date.now();
 try{const s=await(await fetch('api/estado?ambito='+encodeURIComponent(a),{cache:'no-store'})).json();
  if(!s.error){const e=catg(a);e.estado=s;Categorias.carga(s);desfase=s.ahora-Date.now()/1000;
   const fin=e.tarea&&s.hechas.find(x=>x.id===e.tarea);
   if(fin){e.tarea=null;if(LADO.classList.contains('fuera'))BOTON.classList.add('aviso');if(fin.estado==='listo'){e.hilo.push({t:fin.texto});trae();relee(a,e.chat)}else{e.fallo=fin.error;if(e.nuevo)NUEVOS.delete(e.chat);e.hilo.pop();e.borrador=e.enviado;if(ambito()===a)L('#lt').value=e.enviado;if(e.nuevo){e.chat=null;recuerda('chat-'+a,null)}}
    if(fin.sin_leer){e.borrador=[e.borrador,...fin.sin_leer].filter(Boolean).join('\n\n');if(ambito()===a)L('#lt').value=e.borrador}}
   const sigue=e.chat&&s.activas.find(x=>x.chat===e.chat);if(sigue&&!e.tarea){e.tarea=sigue.id;e.enviado=sigue.titulo;relee(a,e.chat)}}}catch(x){}
 consultando=false;pintaPanel()}
(async()=>{try{if(Categorias.carga(await(await fetch('api/categorias',{cache:'no-store'})).json())){pintaPanel();if(!$('.w-vnc'))pinta()}}catch(x){}})();
setInterval(()=>{const a=ambito();if(!a||document.hidden)return;const e=catg(a),vivo=e.tarea||(e.estado&&(e.estado.activas.length||!e.estado.uso.cinco));if(Date.now()-ultima>(vivo?900:6000))consulta()},1000);

/* agentes de la categoría */
let borr=null,pensando=false,errAg='';
function pintaAg(){const a=ambito();if(!a)return;const l=(catg(a).estado||{}).agentes||[];
 AG.innerHTML=`<header><h3>Agentes de ${esc(rotulo(a))}</h3><button type="button" class="btn peq" data-ag="cerrar">Cerrar</button></header><small>Solo trabajan en el chat de ${esc(rotulo(a))}.</small>
 ${l.map(x=>`<div class="ag-fila"><div><b>${esc(x.nombre)}</b><small>${esc(nombreDe(MODELOS,x.modelo))}${x.buscar?' · busca en internet':''} — ${esc(x.descripcion)}</small></div><button type="button" class="x-quita" data-ag="quitar" data-n="${esc(x.nombre)}">Quitar</button></div>`).join('')||'<p class="c-vacio">Todavía no hay agentes aquí.</p>'}
 <textarea class="entrada" id="ag-idea" rows="2" placeholder="¿Qué agente buscas? Ej: uno que escriba diálogos de terror"></textarea>
 <button type="button" class="btn prim" data-ag="idea" ${pensando?'disabled':''}>${pensando?giro+'Claude lo está creando…':'Crear con Claude'}</button>
 ${errAg?`<p class="w-fallo">${esc(errAg)}</p>`:''}
 ${borr?`<div class="ag-form"><label>Nombre<input class="entrada" id="ag-n" value="${esc(borr.nombre)}"></label><label>Cuándo usarlo<input class="entrada" id="ag-d" value="${esc(borr.descripcion)}"></label>
 <label>Modelo<select class="entrada" id="ag-m">${MODELOS.map(m=>`<option value="${m[0]}" ${m[0]===borr.modelo?'selected':''}>${m[1]}</option>`).join('')}</select></label>
 <label>Instrucciones<textarea class="entrada" id="ag-p" rows="5">${esc(borr.prompt)}</textarea></label><label class="ag-si"><input type="checkbox" id="ag-b" ${borr.buscar?'checked':''}> Puede buscar en internet</label>
 <button type="button" class="btn prim" data-ag="guardar">Guardar en ${esc(rotulo(a))}</button></div>`:''}`}
AG.onclick=async ev=>{const b=ev.target.closest('[data-ag]');if(!b)return;const a=ambito(),que=b.dataset.ag;errAg='';
 if(que==='cerrar')return AG.close();
 if(que==='idea'){const idea=AG.querySelector('#ag-idea').value;pensando=true;pintaAg();const r=await manda_('agente/idea',{idea});pensando=false;if(r.error)errAg=r.error;else borr=r.agente;return pintaAg()}
 let r;
 if(que==='quitar'){if(!confirm('¿Quitar el agente '+b.dataset.n+'?'))return;r=await manda_('agente/quita',{ambito:a,nombre:b.dataset.n})}
 else{const v=i=>AG.querySelector(i).value;borr={nombre:v('#ag-n'),descripcion:v('#ag-d'),modelo:v('#ag-m'),prompt:v('#ag-p'),buscar:AG.querySelector('#ag-b').checked};r=await manda_('agente/guarda',{...borr,ambito:a});if(!r.error)borr=null}
 if(r.error)errAg=r.error;else catg(a).estado={...catg(a).estado,agentes:r.agentes};pintaAg();pintaPanel()};

L('#lt').oninput=()=>catg(ambito()).borrador=L('#lt').value;
L('#lt').onkeydown=ev=>{if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();envia_()}};
L('#lz-form').onsubmit=ev=>{ev.preventDefault();envia_()};
/* reiniciar sesión: detiene lo que esté haciendo y empieza de cero; lo anterior queda en la lista */
L('#lz-nuevo').onclick=()=>{const a=ambito(),e=catg(a),t=e.estado&&e.estado.activas.find(x=>x.chat===e.chat);if(t)manda_('parar',{tarea:t.id});
 e.adj=[];e.borrador='';L('#lt').value='';e.tarea=null;LADO.classList.remove('reinicia');void LADO.offsetWidth;LADO.classList.add('reinicia');setTimeout(()=>LADO.classList.remove('reinicia'),1100);abreLado(a,null);consulta();L('#lt').focus()};
L('#lz-mapa').onclick=()=>{const id=catg(ambito()).chat;Actividad.mapa(async()=>id?(await fetch('api/mapa/'+id,{cache:'no-store'})).json():{nodos:[],union:[]})};
const historial=si=>{L('#lz-hist').hidden=!si;L('#lz-titb').setAttribute('aria-expanded',si)};
L('#lz-titb').onclick=()=>historial(L('#lz-hist').hidden);
addEventListener('pointerdown',ev=>{if(!L('#lz-hist').contains(ev.target)&&!L('#lz-titb').contains(ev.target))historial(false)});
const hilo_=L('#lz-hilo');
hilo_.addEventListener('scroll',()=>{if(!hilo_.clientHeight)return;const falta=hilo_.scrollHeight-hilo_.scrollTop-hilo_.clientHeight,b=L('#lz-abajo');lzPegado=falta<70;b.hidden=falta<120;if(lzPegado)b.classList.remove('nuevo')});
/* si cargan imágenes o crece lo que escribes y estabas abajo, sigues abajo */
const lzSigue=()=>{if(lzPegado&&hilo_.querySelector('.w-msj'))hilo_.scrollTop=hilo_.scrollHeight};
hilo_.addEventListener('load',lzSigue,true);new ResizeObserver(lzSigue).observe(hilo_);
L('#lz-abajo').onclick=()=>hilo_.scrollTo({top:hilo_.scrollHeight,behavior:'smooth'});
hilo_.addEventListener('click',ev=>{const p=ev.target.closest('pre');if(!p||String(getSelection()))return;navigator.clipboard.writeText(p.textContent);p.classList.add('copiado');setTimeout(()=>p.classList.remove('copiado'),1200)});
L('#lz-form').addEventListener('submit',()=>{const b=L('#lz-enviar');b.classList.remove('lanza');void b.offsetWidth;b.classList.add('lanza')});
function adjunta(lista){const a=ambito(),e=catg(a);
 [...lista].forEach(file=>{const f={nombre:file.name||'captura.png',pct:0};e.adj.push(f);
  if(file.size>2e8){f.error='Pasa de 200 MB';return}
  turnoSubida(()=>new Promise(listo=>{if(!e.adj.includes(f))return listo();
  const x=new XMLHttpRequest();x.onloadend=listo;x.open('POST','api/adjunta?nombre='+encodeURIComponent(f.nombre));x.setRequestHeader('X-Stormz','1');x.setRequestHeader('Content-Type','application/octet-stream');
  x.upload.onprogress=ev=>{f.pct=Math.min(99,Math.round(ev.loaded/ev.total*100));pintaPanel()};
  x.onload=()=>{let r={};try{r=JSON.parse(x.responseText)}catch(y){}if(r.id)f.id=r.id;else{f.error=r.error||'No se pudo subir';e.fallo=f.error}pintaPanel()};
  x.onerror=()=>{f.error='No se pudo subir';pintaPanel()};x.send(file)}))});pintaPanel()}
/* con cientos de archivos se suben de tres en tres */
const subidas=[];let subiendo=0;
function turnoSubida(tarea){subidas.push(tarea);siguiente()}
function siguiente(){if(subiendo>=3||!subidas.length)return;subiendo++;subidas.shift()().finally(()=>{subiendo--;siguiente()});siguiente()}
L('#lz-clip').onclick=()=>L('#lz-file').click();
L('#lz-file').onchange=ev=>{adjunta(ev.target.files);ev.target.value=''};
L('#lt').onpaste=ev=>{if(ev.clipboardData.files.length){ev.preventDefault();adjunta(ev.clipboardData.files)}};
const conArchivo=ev=>[...ev.dataTransfer.types].includes('Files');
LADO.addEventListener('dragover',ev=>{if(!conArchivo(ev))return;ev.preventDefault();ev.stopPropagation();LADO.classList.add('suelta')});
LADO.addEventListener('dragleave',ev=>{if(!LADO.contains(ev.relatedTarget))LADO.classList.remove('suelta')});
LADO.addEventListener('drop',ev=>{if(!conArchivo(ev))return;ev.preventDefault();ev.stopPropagation();LADO.classList.remove('suelta');adjunta(ev.dataTransfer.files)});
L('#lz-ocultar').onclick=()=>abierta(false);
L('#lz-deshacer').onclick=async()=>{const e=ambito()==='apps'?'apps':'web';if(!confirm('¿Deshacer el último cambio de '+(e==='apps'?'las apps':'la web')+'?'))return;const r=await manda_(e+'/deshacer',{x:1});if(r.error){catg(e).fallo=r.error;pintaPanel()}else{alert(r.texto);location.reload()}};
L('#lz-ag').onclick=()=>{errAg='';borr=null;pintaAg();AG.showModal()};
LADO.addEventListener('click',ev=>{const b=ev.target.closest('button');
 if(!b){if(menu&&!ev.target.closest('#lz-menu')){menu='';pintaPanel()}return}const d=b.dataset;
 if(d.cat){return void vete(d.cat)}else if(d.sug){catg(ambito()).borrador=d.sug;L('#lt').value=d.sug;L('#lt').focus()}else if(d.fuera){catg(ambito()).adj.splice(+d.fuera,1)}else if(d.pest){enWeb=!enApp&&d.pest==='web';fijo=enApp&&d.pest==='web'?'apps':null;return void colocaLado()}else if(d.menu)menu=menu===d.menu?'':d.menu;else if(d.mod){modelo=d.mod;recuerda('modelo',modelo);menu=''}else if(d.esf){esfuerzo=d.esf;recuerda('esfuerzo',esfuerzo);menu=''}
 else if(d.parar)manda_('parar',{tarea:d.parar});else if(d.ahora)manda_('ahora',{tarea:d.ahora});else if(d.ir){historial(false);return void(d.de===ambito()?abreLado(d.de,d.ir):vete(d.de,d.ir))}else return;pintaPanel()});

/* al abrir o cerrar el chat, el contenido se desliza a su sitio con desenfoque horizontal */
document.body.insertAdjacentHTML('beforeend','<svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="stz-mb" x="-30%" y="0" width="160%" height="100%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="0 0"/></filter></svg>');
let mbCuadro=0;
function mueveContenido(si){const m=$('#raiz>main'),c=document.body.classList;
 if(c.contains('con-lado')===si)return;
 if(!m||quieto){c.toggle('con-lado',si);return}
 cancelAnimationFrame(mbCuadro);m.style.transform=m.style.filter='';
 const a=m.getBoundingClientRect();c.toggle('con-lado',si);const b=m.getBoundingClientRect(),z=+getComputedStyle($('#raiz')).zoom||1;
 const dx=(a.left+a.width/2-b.left-b.width/2)/z,s=a.width/b.width,desenfoque=document.querySelector('#stz-mb feGaussianBlur'),t0=performance.now(),dura=620;
 if(Math.abs(dx)<2)return;
 let previo=dx;m.style.transformOrigin='50% 0';
 const paso=ahora=>{const t=Math.max(0,Math.min(1,(ahora-t0)/dura)),u=t-1,e=1+2.2*u*u*u+1.2*u*u,x=dx*(1-e);
  desenfoque.setAttribute('stdDeviation',Math.min(16,Math.abs(x-previo)*.55).toFixed(1)+' 0');previo=x;
  if(t<1&&m.isConnected){m.style.transform=`translateX(${x}px) scale(${s+(1-s)*Math.min(1,e)})`;m.style.filter='url(#stz-mb)';mbCuadro=requestAnimationFrame(paso)}else m.style.transform=m.style.filter=m.style.transformOrigin=''};
 paso(t0)}
let antes=null,lzFoco=false;
function enfoca(si){conScroll(()=>{lzFoco=si;document.body.classList.toggle('lz-foco',si);const b=L('#lz-foco');b.setAttribute('aria-pressed',si);b.title=si?'Salir del modo enfoque (Esc)':'Modo enfoque: solo el chat';
 if(!si&&location.hash==='#/claude')pinta();else colocaLado()})}
L('#lz-foco').onclick=()=>enfoca(!lzFoco);
const ancho=w=>{w=Math.round(Math.max(360,Math.min(w,innerWidth*.72)));document.documentElement.style.setProperty('--lw',w+'px');return w};
ancho(+guardado('ancho','500'));
L('#lz-ancho').onpointerdown=ev=>{ev.preventDefault();const t=ev.target;t.setPointerCapture(ev.pointerId);document.body.classList.add('lz-estira');let w;
 t.onpointermove=m=>w=ancho(innerWidth-m.clientX-16);t.onpointerup=t.onpointercancel=()=>{t.onpointermove=null;document.body.classList.remove('lz-estira');if(w)recuerda('ancho',w)}};
function colocaLado(){const a=ambito(),dentro=location.hash==='#/claude'&&!lzFoco,hueco=dentro&&$('#raiz .w-claude');
 const cerrada=LADO.classList.contains('fuera')&&!dentro;mueveContenido(!cerrada&&!dentro&&!lzFoco);BOTON.classList.toggle('ver',cerrada);BOTON.tabIndex=cerrada?0:-1;LADO.classList.toggle('dentro',dentro);
 const escribiendo_=document.activeElement===L('#lt');
 if(hueco){const vieja=hueco.querySelector('.w-charla');if(vieja)vieja.remove();if(LADO.parentNode!==hueco)hueco.append(LADO);
  $$('#raiz [data-abrir]').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.abrir===catg(ambito()).chat);b.onclick=()=>{const c=b.dataset.sec||'claude';enWeb=c==='web';fijo=enWeb||c==='claude'?null:c;abreLado(c,b.dataset.abrir);colocaLado()}});
  const n=$('#nuevo');if(n)n.onclick=()=>{enWeb=false;fijo=null;abreLado('claude',null);colocaLado();L('#lt').focus()}}
 else if(LADO.parentNode!==document.body)document.body.append(LADO);
 const e=catg(a);
 if(a!==antes){antes=a;menu='';if(AG.open)AG.close();L('#lt').value=e.borrador;if(!e.cargado){e.cargado=true;if(e.chat)abreLado(a,e.chat)}consulta();setTimeout(lzBaja)}
 pintaPanel();if(escribiendo_&&document.hasFocus()&&document.activeElement!==L('#lt'))L('#lt').focus()}
/* la app de Windows abre y cierra este panel con su propio botón */
if(enApp)window.stzLado=si=>{if(si===LADO.classList.contains('fuera'))abierta(si)};
if(enApp||guardado('lado',innerWidth<1100?'no':'si')==='no')LADO.classList.add('fuera');else lzAnima('abriendo');
/* Escape cierra primero lo que esté encima y luego el chat */
addEventListener('keydown',ev=>{if(ev.key==='Escape'&&lzFoco&&!menu&&L('#lz-hist').hidden&&!AG.open)enfoca(false)});
LADO.addEventListener('keydown',ev=>{if(ev.key!=='Escape'||lzFoco&&!menu&&L('#lz-hist').hidden)return;if(!L('#lz-hist').hidden)historial(false);else if(menu){menu='';pintaPanel()}else if(!LADO.classList.contains('dentro'))abierta(false)});
const pintaL=pinta;
pinta=function(){const f=document.activeElement,mio=document.hasFocus()&&LADO.contains(f),de=mio&&f.selectionStart,a=mio&&f.selectionEnd;
 conScroll(()=>{if(LADO.parentNode!==document.body)document.body.append(LADO);pintaL();colocaLado()});
 if(mio&&f.isConnected){f.focus({preventScroll:true});if(de!=null&&f.setSelectionRange)f.setSelectionRange(de,a)}};
addEventListener('hashchange',()=>{enWeb=false;fijo=null;setTimeout(colocaLado);const c=document.body.classList;c.remove('cambia');void document.body.offsetWidth;c.add('cambia');setTimeout(()=>c.remove('cambia'),800)});
setTimeout(colocaLado);
