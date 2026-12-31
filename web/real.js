/* ====== versión real publicada en la VPS ====== */
const VNC=ver=>`/stormz/vnc/vnc.html?autoconnect=1&reconnect=1&resize=scale&path=stormz/vnc/websockify&view_only=${ver?1:0}#password=__CLAVE_VNC__`;
let R_={chats:[],juegos:[]},firma='';
D.juegos=D.juegos.filter(j=>/^g\d+$/.test(j.id));D.redes=[];D.extra=[];
const deClaude=c=>['claude','roblox','roblox/studio',undefined,null].includes(c.seccion);
const cuando=s=>new Date(s*1000).toLocaleString('es-MX',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const cuantos=(n,uno,varios)=>`${n} ${n===1?uno:varios}`;
const NUEVOS=new Map();// chats recién creados que datos.json aún no trae
function aplica(d){d.chats.forEach(c=>NUEVOS.delete(c.id));d.chats.unshift(...NUEVOS.values());R_=d;const antes=new Map(D.juegos.map(j=>[j.id,j]));
 D.juegos=d.juegos.map(g=>{const v=antes.get('g'+g.id)||{};return{id:'g'+g.id,n:g.nombre,lugar:g.lugar,exp:g.privado?'Privado':g.grupo||'Público',grupo:g.grupo,privado:!!g.privado,chats:[],tema:v.tema||(/horror|terror/i.test(g.nombre)?'rb5':undefined),msj:v.msj}});guarda()}
const rejilla=(titulo,texto,dentro)=>`<main class="p-w"><div class="p-h"><div><h1>${titulo}</h1><p>${texto}</p></div></div>${dentro}</main>`;

lobby=function(){const h=new Date().getHours(),sal=h<12?'Buenos días':h<19?'Buenas tardes':'Buenas noches';
 return top_('Stormz Studio','Todo lo que creas, en un lugar',CATS.map(c=>`<a href="${c[0]==='fabrica'?'fabrica-entra':'#/'+c[0]}">${ico(c[1])}${c[2]}</a>`).join('')+'<a href="#/agenda">📅 Calendario</a><a href="#/gym">🏋️ GYM</a>')
 +rejilla(`${sal}, <em>Stormz</em>`,'¿En qué trabajamos hoy?',`<div class="p-g">
 ${tarjeta('fabrica-entra','#ff4d8d','Fábrica de YouTube','Escribe una idea y sale un Short','fabrica',0,'Abrir la fábrica')}
 ${tarjeta('#/roblox','#9d9bff','Juegos de Roblox','Tu cuenta y tu Studio','roblox',0,cuantos(D.juegos.length,'juego','juegos'))}
 ${tarjeta('#/minecraft','#45e39c','Minecraft Servers','Tus networks de Pterodactyl','minecraft',0,'Próximamente')}
 ${tarjeta('#/claude','#ffa07a','Claude','Tus chats en la VPS','claude',0,cuantos(R_.chats.length,'chat','chats'))}</div>
 <a class="w-agenda" href="#/agenda"><b>📅</b><div><h2>Calendario</h2><p>Citas y recordatorios. Pídeselos a Claude.</p></div><i>Abrir →</i></a>
 <a class="w-agenda w-gym" href="#/gym"><b>🏋️</b><div><h2>GYM</h2><p>Tu rutina, tus comidas, tu racha y tu rango.</p></div><i>Entrenar →</i></a>
 <div class="w-hueco"><b>+</b><div><h2>Próximamente</h2><p>Aquí irá tu próxima web.</p></div></div>`)};

selector=function(tipo){const mc=tipo==='minecraft';
 const nav=`<a class="activo" href="#/${tipo}">${ico(mc?'cubo':'gpu')}${mc?'Mis networks':'Mis juegos'}</a>`;
 if(mc)return top_('Minecraft Servers','',nav)+rejilla('<em>Próximamente</em>','Aquí todavía no hay nada conectado.','');
 const carta=p=>tarjeta(`#/roblox/${p.id}`,'#9d9bff',p.n,p.grupo||'Tu cuenta','roblox',D.juegos.indexOf(p)+1,p.privado?'Privado':'Público');
 const grupo=(t,l)=>l.length?`<h2 class="w-sec">${t}</h2><div class="p-g">${l.map(carta).join('')}</div>`:'';
 return top_('Juegos de Roblox','',nav+'<a href="#/roblox/dinero">R$ Monetización</a>')+rejilla('Tus <em>juegos</em>','Los públicos de Mi grupo y de tu cuenta. Los privados se ven en Studio.',
 grupo('Mi grupo',D.juegos.filter(p=>p.grupo))+grupo('De tu cuenta',D.juegos.filter(p=>!p.grupo))
 +`<h2 class="w-sec">Nuevo</h2><div class="p-g"><a class="s-mas" style="--c:#9d9bff" href="#/roblox/studio"><b>+</b>Crear en Studio</a><a class="s-mas" style="--c:#45e39c" href="#/roblox/dinero"><b>R$</b>Monetización</a></div>`)};

/* al mostrar el visor se enciende Studio si estaba apagado; en la página de un juego, directo en ese juego */
let studioPedido=0;
const pideStudio=lugar=>{if(Date.now()-studioPedido<20000)return;studioPedido=Date.now();manda_('studio/abre',{lugar:lugar||0})};
const visor=()=>`<div class="visor ${control?'control':''}"><div class="barra-v"><span class="vivo-t"><i></i>Studio en la VPS</span><div class="seg"><button type="button" data-c="0" aria-pressed="${!control}">Mirar</button><button type="button" data-c="1" aria-pressed="${control}">Controlar</button></div><a class="btn peq" href="${VNC(false)}" target="_blank" rel="noopener">Pantalla completa</a></div><div class="lienzo"><iframe class="w-vnc" title="Pantalla de la VPS" src="${VNC(!control)}"></iframe></div></div>`;
juego=function(p){
 pideStudio(p.lugar);
 return top_('Juegos de Roblox',p.n,`<a href="#/roblox">← Mis juegos</a><a class="activo" href="#/roblox/${p.id}">${ico('gpu')}${esc(p.n)}</a>`)
 +`<main class="j-w">${cabecera(p,'roblox',D.juegos.indexOf(p)+1,(p.privado?'Privado · ':'')+(p.grupo?'Juego de '+esc(p.grupo):'Publicado en Roblox'),[],p.lugar?`<a class="btn prim" href="https://www.roblox.com/games/${+p.lugar}" target="_blank" rel="noopener">▶ Jugar en Roblox</a>`:'')}${visor()}</main>`};
const vistaStudio=()=>(pideStudio(0),top_)('Juegos de Roblox','',`<a href="#/roblox">← Mis juegos</a><a class="activo" href="#/roblox/studio">${ico('gpu')}Studio</a>`)
 +`<main class="p-w"><div class="p-h"><div><h1>Studio en la <em>VPS</em></h1><p>Para crear un juego: en Studio, New Experience, y publícalo.</p></div></div>${visor()}</main>`;

let abierto=null,hilo=[],borrador='',enviando=false,fallo='';
const baja_=()=>{const l=$('.w-hilo');if(l)l.scrollTop=l.scrollHeight};
async function abreChat(id){abierto=id;hilo=[];fallo='';pinta();
 try{hilo=(await(await fetch('api/chat/'+id,{cache:'no-store'})).json()).mensajes||[]}catch(e){fallo='No se pudo abrir el chat.'}pinta()}
async function envia(){const texto=borrador.trim();if(!texto||enviando)return;enviando=true;fallo='';borrador='';hilo.push({yo:true,t:texto});pinta();
 const de=abierto;let r;
 try{r=await(await fetch('api/enviar',{method:'POST',headers:{'Content-Type':'application/json','X-Stormz':'1'},body:JSON.stringify({id:de,texto})})).json()}catch(e){r={error:'No hubo respuesta.'}}
 enviando=false;
 if(r.error){fallo=r.error;hilo.pop();borrador=texto}else{abierto=r.id;hilo.push({t:r.respuesta});trae()}
 pinta()}
const plegadas=new Set((()=>{try{return JSON.parse(localStorage.getItem('stz-plegadas'))||[]}catch(x){return[]}})());
const grupoDe=c=>!c.web?'app':Categorias.seccion(c);
const nombreGrupo=k=>k.startsWith('mia/')?Categorias.rotulo(k):k==='app'?'VPS · app y terminal':k==='claude'?'Claude':k==='web'?'Cambios de la web':k==='apps'?'Las apps':k==='minecraft'?'Minecraft':k==='roblox'?'Roblox':k==='roblox/studio'?'Studio':((D.juegos.find(j=>'roblox/'+j.id===k)||{}).n||'Juego');
const colorGrupo=k=>k.startsWith('mia/')?Categorias.color(k):k==='web'?'#ff4d8d':k==='minecraft'?'#45e39c':k.startsWith('roblox')?'#9d9bff':k==='app'?'#8a8aa0':'#ffa07a';
claude=function(){
 const grupos=new Map([['claude',[]]]);R_.chats.forEach(c=>{const k=grupoDe(c);(grupos.get(k)||grupos.set(k,[]).get(k)).push(c)});
 const lista=[...grupos].sort((a,b)=>(a[0]==='app')-(b[0]==='app')).map(([k,l])=>`<section class="w-grupo ${plegadas.has(k)?'plegado':''}" style="--c:${colorGrupo(k)}">
 <button type="button" class="w-cab" data-grupo="${esc(k)}" aria-expanded="${!plegadas.has(k)}"><i></i><span>${esc(nombreGrupo(k))}</span><small>${l.length}</small><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
 <div class="w-dentro"><div>${l.map((c,i)=>`<button type="button" class="w-fila" style="--i:${Math.min(i,8)}" ${c.web?`data-abrir="${esc(c.id)}" data-sec="${esc(Categorias.seccion(c))}"`:'disabled title="Chat de la app o de la terminal: desde la web solo se ve el título"'} aria-pressed="false"><b>${esc(c.titulo)}</b><small>${cuando(c.fecha)}${c.web?'':' · solo título'}</small></button>`).join('')||'<p class="c-vacio">Sin chats todavía.</p>'}</div></div></section>`).join('');
 return top_('Claude','',`<a class="activo" href="#/claude">${ico('chispa')}Chats</a>`)
 +`<main class="p-w"><div class="w-claude"><nav class="tarjeta w-lista"><button type="button" class="btn prim" id="nuevo">+ Chat nuevo</button><p class="w-total">${cuantos(R_.chats.length,'chat','chats')} en total</p>${lista}</nav>
 <section class="tarjeta w-charla"><div class="w-hilo"></div></section></div></main>`};
addEventListener('click',e=>{const b=e.target.closest('[data-grupo]');if(!b)return;const g=b.closest('.w-grupo'),si=g.classList.toggle('plegado');b.setAttribute('aria-expanded',!si);si?plegadas.add(b.dataset.grupo):plegadas.delete(b.dataset.grupo);try{localStorage.setItem('stz-plegadas',JSON.stringify([...plegadas]))}catch(x){}});
function enlaza(){const f=$('#wf');if(!f)return;const t=$('#wt');t.oninput=()=>borrador=t.value;
 t.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();envia()}};f.onsubmit=e=>{e.preventDefault();envia()};
 $('#nuevo').onclick=()=>{if(enviando)return;abierto=null;hilo=[];fallo='';pinta();$('#wt').focus()};
 $$('#raiz [data-abrir]').forEach(b=>b.onclick=()=>{if(!enviando)abreChat(b.dataset.abrir)});baja_()}

const pintaReal=pinta;
pinta=function(){
 if(location.hash==='#/roblox/studio'){timers.forEach(clearInterval);timers=[];proyecto=null;document.body.style.setProperty('--acc',ACC.roblox);$('#raiz').innerHTML=vistaStudio()+pie();$$('#raiz [data-c]').forEach(b=>b.onclick=()=>{control=b.dataset.c==='1';pinta()})}
 else if(location.hash==='#/roblox/dinero')pintaDinero();
 else if(location.hash==='#/agenda')pintaAgenda();
 else if(location.hash==='#/gym')pintaGym();
 else{const escribiendo_=document.hasFocus()&&document.activeElement&&document.activeElement.id==='wt';pintaReal();enlaza();if(escribiendo_&&$('#wt')){const t=$('#wt');t.focus();t.selectionStart=t.value.length}}
 const pieT=$('.pie-s span:last-child');if(pieT)pieT.textContent='Stormz Studio'};

/* ---------- calendario ---------- */
function pintaAgenda(){if($('#cal-raiz'))return;timers.forEach(clearInterval);timers=[];proyecto=null;document.body.style.setProperty('--acc','#9d7bff');
 $('#raiz').innerHTML=top_('Calendario','',`<a href="#/">← Inicio</a><a class="activo" href="#/agenda">📅 Mi agenda</a>`)+rejilla('Tu <em>agenda</em>','Te aviso un día antes. También puedes pedírselo a Claude.','<div id="cal-raiz" class="cal-caja"></div>')+pie();
 Agenda.monta($('#cal-raiz'),{pide:async(ruta,cuerpo)=>cuerpo?manda_(ruta,cuerpo):(await fetch('api/'+ruta,{cache:'no-store'})).json(),
  alPedirClaude:t=>{if(!$('#lado'))return;enWeb=false;fijo=null;abierta(true);catg('claude').borrador=t;$('#lt').value=t;$('#lt').focus()}})}

/* ---------- gym ---------- */
function pintaGym(){if($('#gym-raiz'))return;timers.forEach(clearInterval);timers=[];proyecto=null;document.body.style.setProperty('--acc','#ff6a5c');
 $('#raiz').innerHTML=top_('GYM','',`<a href="#/">← Inicio</a><a class="activo" href="#/gym">🏋️ Mi gym</a>`)+rejilla('Tu <em>gym</em>','Cumple tu día, suma XP y sube de rango.','<div id="gym-raiz"></div>')+pie();
 Gym.monta($('#gym-raiz'),{pide:async(ruta,cuerpo)=>cuerpo?manda_(ruta,cuerpo):(await fetch('api/'+ruta,{cache:'no-store'})).json()})}

/* ---------- monetización de los juegos ---------- */
let RB=null,rbFallo='',rbPide=false,rbCuando=0;
const rb_suma=l=>(l||[]).reduce((a,b)=>a+b,0),rb_mil=v=>Math.round(v).toLocaleString('es-MX'),usd_=v=>'US$'+v.toLocaleString('es-MX',{maximumFractionDigits:2,minimumFractionDigits:2});
const rb_barras=(l,c)=>{const m=Math.max(1,...l);return`<div class="rb-barras" style="--c:${c}">${l.map((v,i)=>`<i style="height:${Math.max(3,v/m*100)}%;--i:${i}" title="hace ${l.length-1-i} días: ${rb_mil(v)} R$"></i>`).join('')}</div>`};
const suma_=j=>j.robux.reduce((a,b)=>a+b,0);
function cuerpoDinero(){
 if(!RB)return`<p class="c-vacio">${esc(rbFallo||'Consultando Roblox…')}</p>`;
 const js=RB.juegos,con=js.filter(j=>j.robux),total=con.reduce((a,j)=>a+rb_suma(j.robux),0),hoy=con.reduce((a,j)=>a+j.robux.at(-1),0),ayer=con.reduce((a,j)=>a+j.robux.at(-2),0),pagan=con.reduce((a,j)=>a+rb_suma(j.pagan),0);
 const conecta=RB.conectado?'':`<section class="tarjeta rb-conecta"><div><h2>Conecta tus ingresos</h2><p>Con una clave de Roblox de <b>solo lectura</b> aparecen aquí tus Robux, jugadores y compras.</p>
 <ol><li>Abre <a href="https://create.roblox.com/dashboard/credentials" target="_blank" rel="noopener">create.roblox.com → API Keys</a> y pulsa <b>Create API Key</b>. Para un juego de grupo, hazlo dentro del grupo Mi grupo.</li>
 <li>En permisos elige <b>universe-analytics</b>, añade tus juegos y marca solo <b>universe.analytics:read</b>.</li><li>Guarda, copia la clave y pégala aquí (no la mandes por chat).</li></ol></div>
 <form id="rb-form"><input class="entrada" id="rb-clave" type="password" autocomplete="off" placeholder="Pega tu clave aquí" aria-label="Clave de Roblox"><button class="btn prim">Conectar</button><p class="w-fallo" id="rb-error" hidden></p></form></section>`;
 const juego=(j,i)=>`<section class="tarjeta rb-juego" style="--i:${i}"><header><div><h3>${esc(j.nombre)}</h3><small>${esc(j.grupo||'Tu cuenta')}</small></div>${j.robux?`<b class="rb-total">${rb_mil(rb_suma(j.robux))} R$</b>`:''}</header>
 ${j.robux?rb_barras(j.robux,'#45e39c')+`<div class="rb-pie"><span><b>${rb_mil(j.jugadores?.at(-2)||0)}</b> jugadores ayer</span><span><b>${rb_mil(rb_suma(j.pagan))}</b> pagaron</span><span><b>${usd_(rb_suma(j.robux)*RB.devex)}</b></span></div>`:j.error?`<p class="w-fallo">${esc(j.error)}</p>`:''}
 <div class="rb-pases">${j.pases===null?'<small>No se pudieron leer los pases.</small>':j.pases.length?j.pases.map(p=>`<span class="${p.venta?'':'no'}">${esc(p.nombre)}<b>${p.venta&&p.precio!=null?rb_mil(p.precio)+' R$':'sin venta'}</b></span>`).join(''):'<small>Sin game passes todavía.</small>'}</div></section>`;
 const usd=r=>usd_(r*RB.devex),mxn=r=>RB.mxn?'$'+(r*RB.devex*RB.mxn).toLocaleString('es-MX',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
 const celda=(t,v,c='')=>`<span class="${c}" data-t="${t}">${v}</span>`;
 const tabla=con.length?`<section class="tarjeta rb-tabla"><header><h3>Tus juegos</h3><small>Últimos ${RB.dias} días</small></header>
 <div class="rb-fila rb-cab"><span>Juego</span><span>Robux</span><span>USD</span><span>MXN</span><span>Jugadores ayer</span></div>
 ${js.map((j,i)=>{const r=j.robux?suma_(j):null;return`<div class="rb-fila" style="--i:${i}"><span class="rb-nombre"><b>${esc(j.nombre)}</b><small>${esc(j.grupo||'Tu cuenta')}</small></span>${r==null?`<span class="rb-mal">${esc(j.error||'Sin datos')}</span>`:celda('Robux',rb_mil(r)+' R$','rb-r')+celda('USD',usd(r))+celda('MXN',mxn(r))+celda('Jugadores ayer',rb_mil(j.jugadores?.at(-2)||0))}</div>`}).join('')}</section>`:'';
 const falta=Math.max(0,(RB.minimo||30000)-total);
 const totales=con.length?`<section class="rb-totales"><div style="--c:#45e39c;--i:0"><span>Total en Robux</span><b>${rb_mil(total)} <em>R$</em></b></div><div style="--c:#ffd54a;--i:1"><span>En dólares</span><b>${usd(total)} <em>USD</em></b></div><div style="--c:#ff6fa5;--i:2"><span>En pesos mexicanos</span><b>${mxn(total)} <em>MXN</em></b></div></section>
 <div class="rb-meta"><p><span>Meta para cobrar con DevEx</span><b>${rb_mil(total)} / ${rb_mil(RB.minimo||30000)} R$</b></p><i><em style="width:${Math.min(100,total/(RB.minimo||30000)*100)}%"></em></i><small>${falta?'Te faltan '+rb_mil(falta)+' R$ para poder cambiarlos.':'Ya alcanzas el mínimo para cambiarlos.'} Estimado con ${RB.devex} USD por Robux${RB.mxn?' y $'+RB.mxn.toFixed(2)+' MXN por dólar (<a href="https://www.exchangerate-api.com" target="_blank" rel="noopener">ExchangeRate-API</a>)':''}. El pago real lo decide Roblox.</small></div>`:'';
 return conecta+tabla+totales+`<h2 class="w-sec">Detalle por juego</h2><div class="rb-juegos">${js.map(juego).join('')}</div>`+(RB.conectado?'<button type="button" class="btn peq" id="rb-quita">Desconectar mi clave</button>':'')}
function ponDinero(){const c=$('#rb-cuerpo');if(!c||document.activeElement?.id==='rb-clave'||$('#rb-clave')?.value)return;const h=cuerpoDinero();if(c.dataset.h===h)return;c.dataset.h=h;c.innerHTML=h;
 const f=$('#rb-form');if(f)f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('button'),er=$('#rb-error');b.disabled=true;b.textContent='Comprobando…';er.hidden=true;
  const r=await manda_('robux/clave',{clave:$('#rb-clave').value}).catch(()=>({error:'No se pudo enviar.'}));
  if(r.error){er.textContent=r.error;er.hidden=false;b.disabled=false;b.textContent='Conectar';return}$('#rb-clave').value='';$('#rb-clave').blur();traeDinero(true)};
 const q=$('#rb-quita');if(q)q.onclick=async()=>{if(!confirm('¿Quitar tu clave de Roblox de la web?'))return;await manda_('robux/quita',{});traeDinero(true)}}
async function traeDinero(ya){if(rbPide||(!ya&&Date.now()-rbCuando<60000))return ponDinero();rbPide=true;
 try{const r=await(await fetch('api/robux',{cache:'no-store'})).json();if(r.error)rbFallo=r.error;else{RB=r;rbCuando=Date.now()}}catch(e){rbFallo='No se pudo consultar.'}rbPide=false;ponDinero()}
function pintaDinero(){timers.forEach(clearInterval);timers=[];proyecto=null;if($('#rb-cuerpo'))return traeDinero();document.body.style.setProperty('--acc','#45e39c');
 $('#raiz').innerHTML=top_('Juegos de Roblox','',`<a href="#/roblox">← Mis juegos</a><a class="activo" href="#/roblox/dinero">R$ Monetización</a>`)+rejilla('Tu <em>monetización</em>','Lo que generan tus juegos.','<div id="rb-cuerpo"></div>')+pie();ponDinero();traeDinero()}

async function trae(){try{const d=await(await fetch('datos.json',{cache:'no-store'})).json();
 const f=JSON.stringify([d.chats.map(c=>[c.id,c.titulo,c.seccion]),d.juegos]);
 if(f!==firma&&!(document.hasFocus()&&document.activeElement&&document.activeElement.matches('#lado.dentro textarea,#wt'))){firma=f;aplica(d);if(!$('.w-vnc')&&!document.querySelector('dialog[open]'))pinta()}}catch(e){}}
trae();setInterval(trae,10000);

Notis.monta({ pide: async (r, c) => (c ? manda_(r, c) : (await fetch('api/' + r, { cache: 'no-store' })).json()), sitio: () => document.querySelector('#raiz header'), alIr: h => { location.hash = h; } });

/* ====== fondo en la resolución real de la pantalla ====== */
pintaFondo=function(t){if(document.body.classList.contains('en-cine'))return;const k=Math.min(devicePixelRatio||1,2),w=innerWidth,h=innerHeight,W2=Math.round(w*k),H2=Math.round(h*k);
 if(F.width!==W2||F.height!==H2){F.width=W2;F.height=H2}
 const g=F.getContext('2d');g.setTransform(k,0,0,k,0,0);
 const meta={fabrica:[255,60,130],roblox:[110,110,255],minecraft:[50,220,150],claude:[240,140,95]}[location.hash.slice(2).split('/')[0]]||[140,100,255];
 tono=tono.map((v,i)=>v+(meta[i]-v)*(quieto?1:.05));const c=(a,m=tono)=>`rgba(${m.map(Math.round).join(',')},${a})`;rx+=(mx-rx)*.04;ry+=(my-ry)*.04;
 const cielo=g.createLinearGradient(0,0,0,h);cielo.addColorStop(0,'#04040a');cielo.addColorStop(.65,'#070712');cielo.addColorStop(1,'#0b0a18');g.fillStyle=cielo;g.fillRect(0,0,w,h);
 const aw=Math.ceil(w/3),ah=Math.ceil(h/3);if(AU.width!==aw||AU.height!==ah){AU.width=aw;AU.height=ah}const a=AU.getContext('2d');a.globalCompositeOperation='source-over';a.clearRect(0,0,aw,ah);a.globalCompositeOperation='lighter';
 [[tono,.2,.11,5200,0],[[60,210,255],.34,.08,7400,2],[[190,90,255],.14,.13,6300,4]].forEach(([col,alto,amp,vel,des])=>{for(let x=0;x<aw;x+=1){const u=x/aw,y=ah*(alto+amp*Math.sin(u*5+t/vel+des)+amp*.5*Math.sin(u*13-t/(vel*.6)+des)),largo=ah*(.16+.12*Math.abs(Math.sin(u*9+t/(vel*.8)+des))),fuerza=.11+.07*Math.sin(u*21+t/900+des);
   const l=a.createLinearGradient(0,y-largo,0,y+largo*.45);l.addColorStop(0,c(0,col));l.addColorStop(.4,c(Math.max(0,fuerza)*.4,col));l.addColorStop(.72,c(Math.max(0,fuerza),col));l.addColorStop(1,c(0,col));a.fillStyle=l;a.fillRect(x,y-largo,1,largo*1.45)}});
 g.save();g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.globalCompositeOperation='lighter';g.drawImage(AU,rx*-14,ry*-8,w,h);
 [[150,.55,.4,5],[60,.9,.65,11],[20,1.35,.9,22]].forEach(([n,r,al,prof],j)=>{for(let i=0;i<n;i++){const x=((azar(i*13+j*7+1)*w+t/(900/(j+1)))%w)-rx*prof,y=azar(i*7+j*31+2)*h*.92-ry*prof,br=al*(.35+.65*Math.abs(Math.sin(t/(1100+i*37)+i)));
   g.fillStyle=`rgba(225,232,255,${br})`;g.beginPath();g.arc(x,y,r,0,7);g.fill();
   if(j===2){g.fillStyle=`rgba(180,190,255,${br*.14})`;g.beginPath();g.arc(x,y,r*4,0,7);g.fill()}}});
 [[5200,0],[8900,3100]].forEach(([p,d],j)=>{const f=((t+d)%p)/900;if(f<1){const n=Math.floor((t+d)/p),x=w*(.2+azar(n+j)*.75)-f*w*.22,y=h*(.05+azar(n*3+j)*.4)+f*h*.16,l=g.createLinearGradient(x,y,x+w*.09,y-h*.065);l.addColorStop(0,`rgba(255,255,255,${.85*(1-f)})`);l.addColorStop(1,'rgba(255,255,255,0)');g.strokeStyle=l;g.lineWidth=1.6;g.lineCap='round';g.beginPath();g.moveTo(x,y);g.lineTo(x+w*.09,y-h*.065);g.stroke()}});
 g.restore();
 [[.05,.3,26,0],[.95,.22,36,1.6],[.03,.74,18,3.1],[.97,.66,22,4.4],[.88,.9,14,5.2],[.13,.93,12,2.2]].forEach(([px,py,s,d])=>{const x=w*px-rx*26,y=h*py+Math.sin(t/1900+d)*14-ry*18;
  const cara=(pts,a1,a2)=>{g.beginPath();pts.forEach(([i,j],n)=>n?g.lineTo(x+i*s,y+j*s):g.moveTo(x+i*s,y+j*s));g.closePath();const l=g.createLinearGradient(x,y-s,x,y+s);l.addColorStop(0,c(a1));l.addColorStop(1,c(a2));g.fillStyle=l;g.fill();g.strokeStyle=c(.5);g.lineWidth=1.2;g.lineJoin='round';g.stroke()};
  cara([[0,-1],[1,-.5],[0,0],[-1,-.5]],.32,.16);cara([[-1,-.5],[0,0],[0,1.1],[-1,.6]],.14,.05);cara([[1,-.5],[0,0],[0,1.1],[1,.6]],.09,.02)});
 [[.11,'#090915',46,5],[.065,'#06060e',34,9]].forEach(([alt,col,paso,sem],j)=>{const off=-rx*(8+j*10);for(let x=-paso;x<w+paso;x+=paso){const y=h-Math.round((h*alt*(.55+.45*Math.abs(Math.sin(x/(paso*3.7)+sem))))/12)*12;g.fillStyle=col;g.fillRect(x+off,y,paso+1,h-y);g.fillStyle=c(.2-j*.07);g.fillRect(x+off,y,paso+1,1.5)}})};
pintaFondo(0);

// detrás de la cinemática tampoco se redibujan las portadas ni los mapas: toda la potencia es para ella
const quietoPorCine=f=>function(...a){if(!document.body.classList.contains('en-cine'))return f.apply(this,a)};
dibujaEsc=quietoPorCine(dibujaEsc);pintaMapas=quietoPorCine(pintaMapas);
