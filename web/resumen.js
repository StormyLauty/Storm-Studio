/* ====== resumen del día: cinemática al abrir y panel en vivo al final de la lobby ====== */
let RS=null,rsPide=false;
const enLobby=()=>['','#','#/'].includes(location.hash);
const num=n=>n==null?'—':new Intl.NumberFormat('es-MX',{notation:n>=10000?'compact':'standard',maximumFractionDigits:1}).format(n);
const masHoy=n=>n?`<em class="${n>0?'sube':'baja'}">${n>0?'+':''}${num(n)} hoy</em>`:'<em>sin cambios hoy</em>';
const suma=(l,k)=>l.reduce((t,x)=>t+(x[k]||0),0);
async function cargaRs(){if(rsPide)return;rsPide=true;try{const r=await(await fetch('api/resumen',{cache:'no-store'})).json();if(!r.error)RS=r}catch(e){}rsPide=false;pintaRs()}
const cifra=(v,t,extra='')=>`<div class="rs-c"><b>${num(v)}</b><span>${t}</span>${extra}</div>`;
const pesos=n=>'$'+n.toLocaleString('es-MX',{minimumFractionDigits:2,maximumFractionDigits:2});
function cuentas(){const i=RS.ingresos||{},g=RS.ganancias||{},yt=i.conectado&&!i.error&&i.monetizado?i.estimatedRevenue||0:null;
 const l=[{k:'yt',n:'YouTube',c:'#ff4d5e',v:yt,nota:yt!=null?'Estimado de YouTube':!i.conectado?'Sin conectar':'Tu canal aún no genera ingresos'},
  {k:'rb',n:'Roblox',c:'#45e39c',v:g.roblox?g.roblox.usd:null,nota:g.roblox?num(g.roblox.robux)+' R$ con DevEx':'Sin datos de Roblox'},
  {k:'tk',n:'TikTok',c:'#2ee6d6',v:g.tiktok??null,nota:g.tiktok!=null?'Anotado por ti':'TikTok no comparte tus ganancias'}];
 const usd_=l.reduce((a,x)=>a+(x.v||0),0);return{l,usd:usd_,mxn:g.mxn?usd_*g.mxn:null,cambio:g.mxn}}
/* número tipo contador mecánico: cada dígito gira una vuelta entera antes de caer en su sitio */
const DIGITOS=Array.from({length:20},(_,i)=>`<s>${i%10}</s>`).join('');
const rueda=t=>`<span class="od" role="img" aria-label="${esc(t)}">${[...t].map((c,i)=>/\d/.test(c)?`<i style="--d:${c};--k:${i}"><u>${DIGITOS}</u></i>`:`<b>${c===' '?'&nbsp;':esc(c)}</b>`).join('')}</span>`;
const monedas=n=>Array.from({length:n},(_,i)=>`<i style="--x:${(i*37+11)%100}%;--t:${-(i*1.3%7).toFixed(1)}s;--v:${5+i%4}s;--m:${14+(i*7)%18}px">$</i>`).join('');
let gnVisto='';
const gnOjo=new IntersectionObserver(l=>{for(const x of l)if(x.isIntersecting){x.target.classList.add('gira');gnVisto=x.target.dataset.total;gnOjo.unobserve(x.target)}},{threshold:.45});
function todoJunto(){const t=cuentas(),total=t.mxn==null?usd(t.usd):pesos(t.mxn),suma_=t.l.reduce((a,x)=>a+(x.v||0),0);
 return `<section class="tarjeta gn${total===gnVisto?' quieto':''}" data-total="${esc(total)}"><div class="gn-monedas" aria-hidden="true">${monedas(14)}</div>
 <header><small>Todo lo que has ganado · últimos 28 días</small><div class="gn-total">${rueda(total)}${t.mxn==null?'':'<em>MXN</em>'}</div><span>${t.mxn==null?'':usd(t.usd)+' · a $'+t.cambio.toFixed(2)+' por dólar'}</span></header>
 <div class="gn-barra${suma_?'':' vacia'}" aria-hidden="true">${t.l.map(x=>`<i style="--c:${x.c};flex-grow:${suma_?(x.v||0)/suma_:1}"></i>`).join('')}</div>
 <div class="gn-tres">${t.l.map((x,i)=>`<div style="--c:${x.c};--i:${i}"><b>${x.n}</b><strong>${x.v==null?'—':t.cambio?pesos(x.v*t.cambio):usd(x.v)}</strong><small>${esc(x.nota)}</small>${x.k==='tk'?'<button type="button" class="gn-anota" data-gn>'+(x.v==null?'Anotar':'Cambiar')+'</button>':''}</div>`).join('')}</div></section>`}
addEventListener('click',async e=>{if(!e.target.closest('[data-gn]'))return;const t=prompt('¿Cuántos dólares (USD) ganaste en TikTok en los últimos 28 días?',(RS.ganancias||{}).tiktok??'');if(t==null||!t.trim())return;
 try{const r=await(await fetch('api/tiktok/ganancia',{method:'POST',headers:{'Content-Type':'application/json','X-Stormz':'1'},body:JSON.stringify({usd:t.replace(/[$\s]/g,'').replace(',','.')})})).json();if(r.error)return alert(r.error);RS=r;pintaRs()}catch(x){alert('No se pudo guardar.')}});
function cuerpoRs(){if(!RS)return'<p class="c-vacio">Preparando tu resumen…</p>';const j=RS.juegos,c=RS.claude,y=RS.youtube,t=RS.tiktok;
 const red=(k,n,d,cifras)=>`<section class="tarjeta rs-t"><header><h3>${n}</h3><div>${k==='tiktok'?`<button type="button" class="btn peq" data-tk>${(RS.tiktok_oficial||{}).conectado?'Reconectar':'Conexión oficial'}</button> `:''}<button type="button" class="btn peq" data-red="${k}">${RS.redes[k]?'Cambiar @':'Con mi @'}</button></div></header>
 ${k==='tiktok'&&(RS.tiktok_oficial||{}).error?`<p class="w-fallo">${esc(RS.tiktok_oficial.error)}</p>`:''}
 ${d?`<small>@${esc(d.usuario)}</small><div class="rs-g">${cifras}</div>`:`<p class="c-vacio">${RS.redes[k]?'No pude leer el canal ahora; reintento en unos minutos.':'Escribe tu @usuario para ver tus números.'}</p>`}</section>`;
 return `<header class="rs-h"><h2>Tu <em>resumen</em> de hoy</h2><span><i></i>en vivo · ${new Date(RS.actualizado*1000).toLocaleTimeString('es-MX')}</span><button type="button" class="btn peq" id="rs-ver">▶ Ver cinemática</button></header>
 <section class="tarjeta rs-t ancha"><h3>Juegos de Roblox</h3><div class="rs-g">${cifra(suma(j,'jugando'),'jugando ahora')}${cifra(suma(j,'visitas'),'visitas',masHoy(suma(j,'hoy')))}${cifra(suma(j,'favoritos'),'favoritos')}${cifra(suma(j,'gusta'),'me gusta')}</div>
 <table><tr><th>Juego</th><th>Jugando</th><th>Visitas</th><th>Hoy</th></tr>${j.map(g=>`<tr><td>${esc(g.nombre)}</td><td>${num(g.jugando)}</td><td>${num(g.visitas)}</td><td>${g.hoy?'+'+num(g.hoy):'0'}</td></tr>`).join('')}</table></section>
 <section class="tarjeta rs-t"><h3>Claude</h3><div class="rs-g">${cifra(c.mensajes,'mensajes en la web hoy')}<div class="rs-c"><b>${c.cinco?c.cinco.pct+'%':'—'}</b><span>límite de 5 horas</span></div><div class="rs-c"><b>${c.semana?c.semana.pct+'%':'—'}</b><span>límite semanal</span></div></div></section>
 ${dinero()}
 ${red('youtube','YouTube',y,y?cifra(y.suscriptores,'suscriptores',masHoy(y.hoy))+cifra(y.videos,'videos')+y.ultimos.map(v=>`<div class="rs-v"><span>${esc(v.titulo)}</span><b>${num(v.vistas)}</b></div>`).join(''):'')}
 ${red('tiktok','TikTok',t,t?cifra(t.seguidores,'seguidores',masHoy(t.hoy))+cifra(t.gustas,'me gusta')+cifra(t.videos,'videos')+(t.ultimos||[]).map(v=>`<div class="rs-v"><span>${esc(v.titulo)}</span><b>${num(v.vistas)}</b></div>`).join(''):'')}
 ${todoJunto()}`}
const usd=n=>n==null?'—':new Intl.NumberFormat('es-MX',{style:'currency',currency:'USD'}).format(n);
function dinero(){const i=RS.ingresos||{};
 const cuerpo=!i.conectado?'<p class="c-vacio">Sin conectar. Roblox y TikTok todavía no se pueden leer desde aquí.</p>':i.error?`<p class="w-fallo">${esc(i.error)}</p>`
  :`<small>Canal: ${esc(i.canal||'')}</small><div class="rs-g">${i.monetizado?`<div class="rs-c"><b>${usd(i.estimatedRevenue)}</b><span>estimado, 28 días</span></div>${i.ultimo?`<div class="rs-c"><b>${usd(i.ultimo.estimatedRevenue)}</b><span>último día con datos (${esc(i.ultimo.day)})</span></div>`:''}`:''}${cifra(i.views,'vistas, 28 días')}${cifra(i.estimatedMinutesWatched,'minutos vistos')}</div>${i.monetizado?'':'<small>YouTube no entrega ingresos de este canal (no está en el Programa de Socios o no diste ese permiso).</small>'}`;
 return `<section class="tarjeta rs-t"><header><h3>Monetización</h3><button type="button" class="btn peq" data-yt>${i.conectado?'Reconectar':'Conectar YouTube'}</button></header>${cuerpo}</section>`}

const YT=document.createElement('dialog');YT.id='yt-dlg';document.body.append(YT);
function abreYt(){const i=RS.ingresos||{},l=(u,t)=>`<a href="https://console.cloud.google.com/${u}" target="_blank" rel="noopener">${t}</a>`;
 YT.innerHTML=`<form><h3>Conectar ingresos de YouTube</h3><ol>
 <li>${l('projectcreate','Crea un proyecto')} llamado Stormz.</li>
 <li>Activa ${l('apis/library/youtubeanalytics.googleapis.com','YouTube Analytics API')} y ${l('apis/library/youtube.googleapis.com','YouTube Data API v3')}.</li>
 <li>En ${l('auth/overview','Google Auth Platform')} pulsa «Get started»: nombre Stormz, tu correo, público «External».</li>
 <li>En ${l('auth/audience','Audience')} pulsa «Publish app». Si queda en pruebas, la conexión caduca cada 7 días.</li>
 <li>En ${l('auth/clients','Clients')} crea un cliente «Web application» y en «Authorized redirect URIs» pega:<code>${esc(i.vuelta)}</code></li>
 <li>Copia aquí abajo el ID y el secreto, y pulsa Autorizar. Elige la cuenta de tu canal. Si Google avisa que la app no está verificada, es la tuya: «Advanced» → «Go to…».</li></ol>
 <input class="entrada" name="client_id" placeholder="ID de cliente" autocomplete="off" required><input class="entrada" name="secreto" type="password" placeholder="Secreto del cliente" autocomplete="off" required><p class="w-fallo" hidden></p>
 <div>${i.conectado?'<button type="button" class="x-quita" data-fuera>Desconectar</button>':''}<button type="button" class="btn" data-no>Cancelar</button><button class="btn prim">Autorizar en Google</button></div></form>`;
 const manda=async(r,c)=>(await fetch('api/youtube/'+r,{method:'POST',headers:{'Content-Type':'application/json','X-Stormz':'1'},body:JSON.stringify(c)})).json();
 YT.querySelector('[data-no]').onclick=()=>YT.close();const f=YT.querySelector('[data-fuera]');if(f)f.onclick=async()=>{if(confirm('¿Desconectar YouTube?')){await manda('quita',{x:1});YT.close();cargaRs()}};
 YT.querySelector('form').onsubmit=async e=>{e.preventDefault();const r=await manda('prepara',Object.fromEntries(new FormData(e.target)));const p=YT.querySelector('.w-fallo');if(r.error){p.textContent=r.error;p.hidden=false}else location.href=r.url};
 YT.showModal()}
const TK=document.createElement('dialog');TK.id='tk-dlg';document.body.append(TK);
function abreTk(){const o=RS.tiktok_oficial||{},info='https://tu-servidor.example.com/stormz-info/';
 TK.innerHTML=`<form><h3>Conexión oficial de TikTok</h3><ol>
 <li>Entra en <a href="https://developers.tiktok.com/" target="_blank" rel="noopener">developers.tiktok.com</a> y crea tu cuenta de desarrollador.</li>
 <li>Foto de perfil → «Manage apps» → «Connect an app».</li>
 <li>Junto al nombre de la app activa «Sandbox» → «Create Sandbox».</li>
 <li>En «App details» pon el <a href="${info}icono.png" download>icono</a>, nombre, categoría, descripción y estas direcciones:<code>${info}</code><code>${info}privacidad.html</code><code>${info}terminos.html</code></li>
 <li>En «Platforms» marca Web. En «Add products» añade Login Kit y pega como Redirect URI:<code>${esc(o.vuelta)}</code></li>
 <li>En «Scopes» añade user.info.stats y video.list. Pulsa «Apply changes».</li>
 <li>En «Sandbox settings → Target users» pulsa «Add account» y entra con tu TikTok.</li>
 <li>Copia la «Client key» y el «Client secret» del Sandbox y pégalos aquí.</li></ol>
 <input class="entrada" name="client_key" placeholder="Client key" autocomplete="off" required><input class="entrada" name="secreto" type="password" placeholder="Client secret" autocomplete="off" required><p class="w-fallo" hidden></p>
 <div>${o.conectado?'<button type="button" class="x-quita" data-fuera>Desconectar</button>':''}<button type="button" class="btn" data-no>Cancelar</button><button class="btn prim">Autorizar en TikTok</button></div></form>`;
 const manda=async(r,c)=>(await fetch('api/tiktok/'+r,{method:'POST',headers:{'Content-Type':'application/json','X-Stormz':'1'},body:JSON.stringify(c)})).json();
 TK.querySelector('[data-no]').onclick=()=>TK.close();const f=TK.querySelector('[data-fuera]');if(f)f.onclick=async()=>{if(confirm('¿Desconectar TikTok?')){await manda('quita',{x:1});TK.close();cargaRs()}};
 TK.querySelector('form').onsubmit=async e=>{e.preventDefault();const r=await manda('prepara',Object.fromEntries(new FormData(e.target)));const p=TK.querySelector('.w-fallo');if(r.error){p.textContent=r.error;p.hidden=false}else location.href=r.url};
 TK.showModal()}
function pintaRs(){const s=$('#resumen');if(!s)return;const h=cuerpoRs();if(s._h===h)return;s._h=h;gnOjo.disconnect();s.innerHTML=h;const g=s.querySelector('.gn:not(.quieto)');if(g)gnOjo.observe(g)}

const RD=document.createElement('dialog');RD.id='rs-dlg';
RD.innerHTML=`<form><h3></h3><input class="entrada" name="usuario" placeholder="@tucanal o el enlace" autocomplete="off"><small>Es tu @usuario público, no tu correo ni tu contraseña. Déjalo vacío para desconectar.</small><p class="w-fallo" hidden></p><div><button type="button" class="btn" data-no>Cancelar</button><button class="btn prim">Conectar</button></div></form>`;
document.body.append(RD);
RD.querySelector('[data-no]').onclick=()=>RD.close();
RD.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=RD.querySelector('.prim'),p=RD.querySelector('.w-fallo');if(b.disabled)return;b.disabled=true;b.textContent='Buscando…';p.hidden=true;
 let r;try{r=await(await fetch('api/redes',{method:'POST',headers:{'Content-Type':'application/json','X-Stormz':'1'},body:JSON.stringify({red:RD.dataset.red,usuario:RD.querySelector('input').value})})).json()}catch(x){r={error:'No hubo respuesta.'}}
 b.disabled=false;b.textContent='Conectar';if(r.error){p.textContent=r.error;p.hidden=false}else{RS=r;RD.close();pintaRs()}};
addEventListener('click',e=>{const r=e.target.closest('#resumen [data-red]');
 if(e.target.closest('#resumen [data-yt]'))abreYt();
 else if(e.target.closest('#resumen [data-tk]'))abreTk();
 else if(r){const k=r.dataset.red;RD.dataset.red=k;RD.querySelector('h3').textContent='Conectar '+(k==='youtube'?'YouTube':'TikTok');RD.querySelector('input').value=(RS.redes[k]||'');RD.querySelector('.w-fallo').hidden=true;RD.showModal()}
 else if(e.target.closest('#rs-ver'))cinema();else if(e.target.closest('#rs-bajar'))$('#resumen').scrollIntoView({behavior:'smooth'})});

/* cinemática: una escena por frase de la voz; clic = siguiente, barra espaciadora o botón = pausa */
const CINE=document.createElement('div');CINE.id='cine';CINE.hidden=true;CINE.setAttribute('role','dialog');CINE.setAttribute('aria-label','Resumen del día');document.body.append(CINE);
const DURA=4200,CANCION='medios/cancion.mp3',DESDE=5.8;
/* la cinemática sale una vez al abrir: en el navegador, una por sesión; las apps la piden con ?cine=1 */
const cineSolo=/[?&]cine=1\b/.test(location.search);
const finCine=()=>{if(!cineSolo)return;console.log('stz-cine:fin');if(parent!==window)parent.postMessage('stz-cine:fin',location.origin)};

/* sonido: la canción de fondo, bajita, y la voz que ya viene preparada desde la VPS */
const SON=(()=>{let ac,musica,voz,onda,pista,fuente=null,mudo=false;
 const FONDO=.3,BAJO=.11;
 function crea(){if(ac)return;ac=new(window.AudioContext||window.webkitAudioContext)();
  const limita=ac.createDynamicsCompressor();limita.connect(ac.destination);
  musica=ac.createGain();musica.gain.value=0;musica.connect(ac.destination);
  voz=ac.createGain();voz.gain.value=1.35;onda=ac.createAnalyser();onda.fftSize=256;voz.connect(onda);onda.connect(limita);
  pista=new Audio(CANCION);pista.loop=true;pista.preload='auto';ac.createMediaElementSource(pista).connect(musica)}
 const volumen=(v,s=.4)=>musica.gain.setTargetAtTime(mudo?0:v,ac.currentTime,s/3);
 return{
  prepara(){try{crea()}catch(e){}},
  /* true si el navegador deja sonar; si no, hace falta un toque */
  async puede(){if(!ac)return false;await Promise.race([ac.resume().catch(()=>{}),new Promise(r=>setTimeout(r,350))]);return ac.state==='running'},
  empieza(){if(!ac)return;ac.resume();try{pista.currentTime=DESDE}catch(e){}pista.play().catch(()=>{});volumen(FONDO,.9)},
  pausa(si){if(!ac)return;if(si){ac.suspend();pista.pause()}else{ac.resume();pista.play().catch(()=>{})}},
  async carga(url){if(!ac)return null;try{const r=await fetch(url);if(!r.ok)return null;const b=await r.arrayBuffer();return await new Promise((ok,mal)=>ac.decodeAudioData(b,ok,mal))}catch(e){return null}},
  di(audio){this.calla();if(!ac||!audio){if(ac)volumen(FONDO,.5);return}fuente=ac.createBufferSource();fuente.buffer=audio;fuente.connect(voz);voz.gain.value=mudo?0:1.35;const f=fuente;volumen(BAJO,.15);f.onended=()=>{if(fuente===f){fuente=null;volumen(FONDO,.8)}};fuente.start(ac.currentTime+.08)},
  calla(){if(fuente){const f=fuente;fuente=null;try{f.stop()}catch(e){}}},
  mudo(){mudo=!mudo;if(ac){volumen(fuente?BAJO:FONDO,.1);voz.gain.value=mudo?0:1.35}return mudo},
  nivel(){if(!onda||!fuente)return 0;const d=new Uint8Array(onda.fftSize);onda.getByteTimeDomainData(d);return Math.min(1,Math.sqrt(d.reduce((s,v)=>s+(v-128)**2,0)/d.length)/40)},
  para(){this.calla();if(ac){const c=ac,p=pista;ac=null;musica.gain.setTargetAtTime(0,c.currentTime,.2);setTimeout(()=>{p.pause();c.close().catch(()=>{})},800)}}}})();

/* todo lo que la cinemática necesita se baja antes de enseñarla: así texto y voz arrancan juntos */
async function alista(){SON.prepara();let d=null;
 try{const r=await(await fetch('api/cine',{cache:'no-store'})).json();if(r.audios&&Date.now()/1000-r.a<5400)d=r}catch(e){}
 if(!d){await esperaRs();return{datos:RS,voces:[]}}
 const voces=await Promise.race([Promise.all(d.audios.map(n=>SON.carga('api/voz/'+n+'.mp3'))),new Promise(r=>setTimeout(()=>r([]),7000))]);
 return{datos:d.resumen,voces:voces.every(Boolean)?voces:[]}}
const esperaRs=async()=>{for(let i=0;i<20&&!RS;i++){await cargaRs();if(!RS)await new Promise(r=>setTimeout(r,250))}};
let cineRaf,cinePausa=false,cineSalto=null;
const cierraCine=()=>{if(CINE.hidden||CINE.classList.contains('sale'))return;SON.para();finCine();CINE.classList.add('sale');document.body.classList.remove('en-cine');setTimeout(()=>console.log('stz-cine:0'),700);setTimeout(()=>{cancelAnimationFrame(cineRaf);CINE.hidden=true;CINE.classList.remove('sale','pausa');CINE.innerHTML='';document.body.classList.remove('en-cine')},700)};
const letras=(t,desde=0)=>t.split(' ').map((p,i)=>`<em><span style="--p:${i+desde}">${esc(p)}</span></em>`).join(' ');
const COLORES_CI=['#ff2d6f','#6a4bff','#ff7a45','#e8246a','#0fae78','#7c3aed'];
function escenasCine(){const j=RS.juegos,c=RS.claude,y=RS.youtube,t=RS.tiktok,din=RS.ingresos||{},h=new Date().getHours(),sal=h<5||h>=19?'Buenas noches':h<12?'Buenos días':'Buenas tardes';
 const v=(n,suf='')=>n==null?'<b>—</b>':`<b data-v="${n}" data-s="${suf}">0${suf}</b>`;
 const cab=(n,titulo,frase)=>`<small><i>${n}</i>${titulo}</small><h2>${letras(frase)}</h2>`;
 const cinta=(t_,clase='')=>`<div class="ci-cinta ${clase}" aria-hidden="true"><div>${`<span>${t_}</span>`.repeat(8)}</div></div>`;
 const fichas=l=>`<div class="ci-fichas">${l.map(([n,etq,suf],i)=>`<div style="--i:${i}">${v(n,suf)}<span>${etq}</span></div>`).join('')}</div>`;
 const orden=[...j].sort((a,b)=>b.visitas-a.visitas).slice(0,3),top=orden[0],max=Math.max(1,...orden.map(g=>g.visitas));
 const podio=[orden[1],orden[0],orden[2]].map((g,k)=>g?`<div class="p${[2,1,3][k]}" style="--h:${Math.max(.22,g.visitas/max)};--i:${k}"><b>${num(g.visitas)}</b><i>${[2,1,3][k]}</i><span>${esc(g.nombre)}</span></div>`:'').join('');
 const cinco=c.cinco&&c.cinco.pct,semana=c.semana&&c.semana.pct,libre=c.semana?Math.max(0,100-c.semana.pct):null;
 const aro=(r,p,color)=>{const largo=2*Math.PI*r;return `<circle cx="100" cy="100" r="${r}"/><circle class="v" cx="100" cy="100" r="${r}" style="stroke:${color};stroke-dasharray:${largo};--o:${largo*(1-Math.min(p||0,100)/100)};--l:${largo}"/>`};
 const red=(i,nombre,color,principal,etq,extra)=>`<div class="ci-red" style="--i:${i};--c:${color}"><h4>${nombre}</h4>${v(principal)}<span>${etq}</span>${extra!=null?`<div>${extra}</div>`:''}</div>`;
 const g=cuentas(),total=g.mxn==null?usd(g.usd):pesos(g.mxn),mayor=Math.max(1,...g.l.map(x=>x.v||0));
 return[
  `<div class="ci-anillos" aria-hidden="true"><i></i><i></i><i></i></div>${cinta('STORMZ STUDIO ✦ TU DÍA ✦')}<div class="ci-logo"></div><small>${new Date().toLocaleDateString('es-MX',{weekday:'long',day:'numeric',month:'long'})}</small><h1>${letras(sal)}</h1><h1 class="marca">${letras('Stormz',2)}</h1><p>Este es tu día hasta ahora</p>`,
  `${cab('01','Juegos de Roblox',top&&top.visitas?'Tu favorito: '+top.nombre.slice(0,28):'Tus juegos hoy')}<div class="ci-heroe">${v(suma(j,'visitas'))}<span>visitas totales</span></div>${fichas([[suma(j,'jugando'),'jugando ahora'],[suma(j,'hoy'),'visitas hoy']])}<div class="ci-podio">${podio}</div>`,
  `${cab('02','Claude',libre==null?'Tu uso de Claude':`Te queda ${libre}% de la semana`)}<div class="ci-reloj"><svg viewBox="0 0 200 200" aria-hidden="true">${aro(88,semana,'#fff')}${aro(66,cinco,'#ffe08a')}</svg><div>${v(libre,'%')}<span>libre</span></div></div>${fichas([[cinco,'usado en 5 h','%'],[semana,'en la semana','%'],[c.mensajes,'mensajes hoy']])}`,
  `${cab('03','Tus canales',y||t?'Así van tus canales':'Canales por conectar')}<div class="ci-redes">${red(0,'▶ YouTube','#ff3355',y?y.suscriptores:null,'suscriptores',din.conectado&&!din.error?`${num(din.views)} vistas en 28 días`:null)}${red(1,'♪ TikTok','#12c2c9',t?t.seguidores:null,'seguidores',t?`${num(t.gustas)} me gusta`:null)}</div>
   <p class="ci-dinero">${din.conectado&&!din.error&&din.monetizado?'Ingresos estimados en 28 días <b>'+usd(din.estimatedRevenue)+'</b>':'Monetización: sin datos todavía'}</p>`,
  `<div class="gn-monedas" aria-hidden="true">${monedas(22)}</div>${cab('04','Tus ganancias',g.usd>0?'Esto has ganado':'Aquí irá tu dinero')}<div class="ci-total">${rueda(total)}<em>${g.mxn==null?'USD':'MXN'}</em></div><p>${usd(g.usd)} · últimos 28 días</p><div class="ci-fuentes">${g.l.map((x,i)=>`<div style="--i:${i};--c:${x.c};--w:${x.v?Math.max(.06,x.v/mayor):0}"><b>${x.n}</b><i><u></u></i><span>${x.v==null?'—':g.cambio?pesos(x.v*g.cambio):usd(x.v)}</span></div>`).join('')}</div>`,
  `${cinta('A CREAR ✦ A CREAR ✦')}<div class="ci-onda"></div><div class="ci-onda" style="animation-delay:.45s"></div><h1 class="marca">${letras('A crear')}</h1><p>Baja cuando quieras ver tu resumen en vivo</p>${cinta('STORMZ ✦ HOY SE CONSTRUYE ✦','abajo')}`]}
let preparando=false;
async function cinema(){if(preparando||!CINE.hidden)return;preparando=true;
 const ruta=location.hash,listo=await alista().catch(()=>({datos:RS,voces:[]}));preparando=false;if(location.hash!==ruta||!listo.datos){SON.para();finCine();return}
 cancelAnimationFrame(cineRaf);
 // las cifras de las escenas son las mismas que dice la voz
 const vivo=RS;RS=listo.datos;const escenas=escenasCine();RS=vivo||listo.datos;const voces=listo.voces,n=escenas.length,quieto=matchMedia('(prefers-reduced-motion: reduce)').matches;
 CINE.innerHTML=`<div class="ci-aurora"><i></i><i></i><i></i></div><canvas></canvas><div class="ci-suelo"></div>${escenas.map((e,i)=>`<section class="e${i}${i===n-1?' fin':''}" style="--fondo:${COLORES_CI[i]}">${e}</section>`).join('')}<div class="ci-barrido"><i></i><i></i><i></i></div><div class="ci-pasos">${'<i><u></u></i>'.repeat(n)}</div><div class="ci-mandos"><button type="button" class="btn" data-ci="atras" aria-label="Atrás">‹</button><button type="button" class="btn" data-ci="pausa" aria-label="Pausa">❚❚</button><button type="button" class="btn" data-ci="saltar">Saltar ›</button><button type="button" class="btn" data-ci="mudo" title="Silenciar">🔊</button></div><div class="ci-ia" aria-hidden="true"><i></i><i></i><i></i></div><div class="ci-puerta" hidden><button type="button" data-ci="voz">▶ Toca para empezar</button></div>`;
 CINE.classList.remove('sale','pausa');CINE.hidden=false;document.documentElement.classList.remove('pre-cine');cinePausa=false;document.body.classList.add('en-cine');console.log('stz-cine:1');
 const secs=[...CINE.querySelectorAll('section')],cifras=secs.map(s=>[...s.querySelectorAll('[data-v]')]),pasos=[...CINE.querySelectorAll('.ci-pasos u')],barrido=CINE.querySelector('.ci-barrido'),bp=CINE.querySelector('[data-ci=pausa]');
 let actual=-1,t=0,empuje=1,chispas=[],dura=DURA,espera=true,sinPermiso=0,nivelAntes=-1;const ia=CINE.querySelector('.ci-ia'),puerta=CINE.querySelector('.ci-puerta');
 // las estrellas se dibujan a media resolución: cuesta la cuarta parte y no se nota
 const cv=CINE.querySelector('canvas'),g=cv.getContext('2d'),W=innerWidth,H=innerHeight,tonos=[335,255,22,190,310];cv.width=W/2;cv.height=H/2;g.setTransform(.5,0,0,.5,0,0);
 const estalla=(x,y,m)=>{if(quieto)return;for(let i=0;i<m;i++){const an=Math.random()*7,f=3+Math.random()*11;chispas.push({x,y,vx:Math.cos(an)*f,vy:Math.sin(an)*f-3,v:1,c:Math.random()*360})}};
 const muestra=i=>{actual=i;t=0;empuje=1;
  // cada escena dura lo que su frase, sin silencios de sobra
  const a=voces[i];dura=a?Math.max(2900,a.duration*1000+450):DURA;SON.di(a);secs.forEach((s,k)=>s.classList.toggle('on',k===i));
  if(i){barrido.style.setProperty('--fondo',COLORES_CI[i]);barrido.classList.remove('va');void barrido.offsetWidth;barrido.classList.add('va')}
  if(i===n-1){estalla(W*.2,H*.65,90);estalla(W*.8,H*.65,90);estalla(W/2,H*.35,110)}else if(!i)estalla(W/2,H*.3,70)};
 const pausa=si=>{cinePausa=si;SON.pausa(si);CINE.classList.toggle('pausa',si);bp.textContent=si?'▶':'❚❚'};
 const arranca=()=>{if(!espera||CINE.hidden)return;espera=false;clearTimeout(sinPermiso);puerta.hidden=true;SON.empieza();muestra(0)};
 const ve=i=>{pausa(false);if(i>=n)return cierraCine();muestra(Math.max(0,i))};
 cineSalto=()=>pausa(!cinePausa);
 CINE.onclick=ev=>{const b=ev.target.closest('[data-ci]');if(espera){if(b&&b.dataset.ci==='saltar')return cierraCine();return arranca()}if(!b)return ve(actual+1);if(b.dataset.ci==='mudo'){b.textContent=SON.mudo()?'🔇':'🔊';return}if(b.dataset.ci==='voz')return arranca();b.dataset.ci==='saltar'?cierraCine():b.dataset.ci==='atras'?ve(actual-1):pausa(!cinePausa)};
 CINE.onpointermove=ev=>{CINE.style.setProperty('--mx',(ev.clientX/innerWidth-.5).toFixed(3));CINE.style.setProperty('--my',(ev.clientY/innerHeight-.5).toFixed(3))};
 const estrellas=Array.from({length:quieto?0:Math.round(Math.min(160,40+W/12))},()=>({x:(Math.random()-.5)*W,y:(Math.random()-.5)*H,z:Math.random()*W}));
 // sin permiso para sonar (navegador recién abierto) se pide un toque; si nadie toca, sigue en silencio
 SON.puede().then(si=>{if(si)arranca();else if(espera){puerta.hidden=false;sinPermiso=setTimeout(arranca,12000)}});
 let antes=performance.now();
 const paso=ahora=>{const ms=Math.min(1000,ahora-antes),dt=Math.min(4,ms/16);antes=ahora;
  if(!espera&&!cinePausa&&!CINE.classList.contains('sale')){t+=ms;if(t>=dura){if(actual===n-1){cierraCine()}else muestra(actual+1)}}
  empuje*=Math.pow(.93,dt);const vel=cinePausa?0:(1.2+empuje*46)*dt,tono=tonos[actual];
  pasos.forEach((p,k)=>p.style.transform=`scaleX(${k<actual?1:k===actual?Math.min(1,t/dura):0})`);
  g.clearRect(0,0,W,H);g.lineCap='round';if(actual<0){if(!CINE.hidden)cineRaf=requestAnimationFrame(paso);return}const nivel=SON.nivel(),nv=Math.round(nivel*25)/25;if(nv!==nivelAntes){nivelAntes=nv;ia.style.setProperty('--n',nv)}ia.classList.toggle('habla',nivel>.03);
  for(const lado of [1,-1]){g.beginPath();for(const e of estrellas){if((e.x>0?1:-1)!==lado)continue;const z0=e.z+vel*2.2,x0=W/2+e.x/z0*W*.6,y0=H/2+e.y/z0*W*.6;e.z-=vel;if(e.z<2){e.z=W;continue}g.moveTo(x0,y0);g.lineTo(W/2+e.x/e.z*W*.6+.1,H/2+e.y/e.z*W*.6)}
   g.strokeStyle=`hsla(${tono+(lado>0?30:-20)},95%,70%,.6)`;g.lineWidth=1.6;g.stroke()}
  if(!cinePausa){chispas=chispas.filter(p=>p.v>0);for(const p of chispas){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=.18*dt;p.vx*=.985;p.v-=.008*dt}}
  for(const p of chispas){g.fillStyle=`hsla(${p.c},95%,65%,${Math.max(0,p.v)})`;g.fillRect(p.x,p.y,4,7)}
  const k=Math.min(1,Math.max(0,(t-350)/1200));for(const b of cifras[actual]){const x=num(Math.round(b.dataset.v*(1-Math.pow(1-k,3))))+b.dataset.s;if(b._x!==x)b.textContent=b._x=x}
  if(!CINE.hidden)cineRaf=requestAnimationFrame(paso)};
 cineRaf=requestAnimationFrame(paso)}
addEventListener('keydown',e=>{if(!CINE.hidden&&e.code==='Space'){e.preventDefault();cineSalto&&cineSalto()}});
addEventListener('keydown',e=>{if(e.key==='Escape')cierraCine()});

const pintaR=pinta;
pinta=function(){pintaR();if(!enLobby())return;const m=$('#raiz main');if(!m)return;
 m.insertAdjacentHTML('afterbegin','<button type="button" class="rs-baja" id="rs-bajar">Tu resumen de hoy ↓</button>');
 m.insertAdjacentHTML('beforeend','<div id="resumen"></div>');pintaRs();if(!RS)cargaRs()};
addEventListener('hashchange',()=>{cierraCine();if(RD.open)RD.close();if(YT.open)YT.close();if(TK.open)TK.close();if(enLobby())cargaRs()});
setInterval(()=>{if(enLobby()&&!document.hidden)cargaRs()},10000);
// redibujar la misma página no debe moverte ni repetir las entradas
const pintaQ=pinta;let rutaPintada=null;
pinta=function(){const r=$('#raiz'),mismo=rutaPintada===location.hash&&r.childElementCount>0,y=scrollY,lista=$('#raiz .w-lista')?.scrollTop;rutaPintada=location.hash;
 document.body.classList.toggle('repinta',mismo);if(mismo)r.style.minHeight=r.offsetHeight+'px';
 pintaQ();
 if(mismo){const l=$('#raiz .w-lista');if(l&&lista)l.scrollTop=lista;scrollTo({top:y,behavior:'instant'});requestAnimationFrame(()=>{r.style.minHeight='';if(Math.abs(scrollY-y)>2)scrollTo({top:y,behavior:'instant'})})}};
setTimeout(async()=>{if(enLobby()&&!$('#resumen'))pinta();let sin=location.hash==='#/agenda'||location.hash==='#/gym';try{sin=sin||!!localStorage.getItem('stz-sin-intro')||(!cineSolo&&(enApp||!!sessionStorage.getItem('stz-cine')))}catch(e){}
 if(!sin)try{sessionStorage.setItem('stz-cine','1')}catch(e){}
 if(sin){finCine();document.documentElement.classList.remove('pre-cine');return esperaRs()}
 await cinema();document.documentElement.classList.remove('pre-cine')});
