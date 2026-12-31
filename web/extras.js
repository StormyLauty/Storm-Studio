/* ====== complementos: plugins, conectores y skills ====== */
let ex={puesto:null,hallados:[],q:'',ocupado:'',aviso:'',mal:false,v:{}};
const enExtras=()=>location.hash==='#/claude/extras';
const pide=async(ruta,cuerpo)=>(await fetch('api/'+ruta,cuerpo?{method:'POST',headers:{'Content-Type':'application/json','X-Stormz':'1'},body:JSON.stringify(cuerpo)}:{cache:'no-store'})).json();
const refresca=()=>{if(!enExtras())return;const a=document.activeElement,id=a&&a.id,pos=a&&a.selectionStart;pinta();const n=id&&document.getElementById(id);if(n){n.focus();if(pos!=null&&n.setSelectionRange)n.setSelectionRange(pos,pos)}};
async function cargaExtras(){try{const [p,b]=await Promise.all([pide('extras'),pide('extras/buscar?q='+encodeURIComponent(ex.q))]);ex.puesto=p;ex.hallados=b.plugins||[]}catch(e){ex.aviso='No se pudo cargar.';ex.mal=true}refresca()}
async function accion(nombre,datos,marca,listo){if(ex.ocupado)return;ex.ocupado=marca;ex.aviso='';refresca();
 try{const r=await pide('extras/'+nombre,datos);if(r.error){ex.aviso=r.error;ex.mal=true}else{ex.puesto=r;ex.aviso=listo;ex.mal=false;ex.v={};if(nombre==='catalogo'){await cargaExtras()}}}
 catch(e){ex.aviso='No hubo respuesta.';ex.mal=true}ex.ocupado='';refresca()}
const campo=(id,ph,tipo='text')=>`<input class="entrada" id="${id}" type="${tipo}" placeholder="${ph}" aria-label="${ph}" autocomplete="off" value="${esc(ex.v[id]||'')}">`;
const fila=(texto,quita,valor)=>`<div class="x-fila"><span>${texto}</span><button type="button" class="x-quita" data-${quita}="${esc(valor)}">Quitar</button></div>`;
const pestanas=activa=>`<a class="${activa?'':'activo'}" href="#/claude">${ico('chispa')}Chats</a><a class="${activa?'activo':''}" href="#/claude/extras">${ico('cubo')}Complementos</a>`;
function vistaExtras(){const p=ex.puesto||{plugins:[],mcp:[],skills:[]},ya=new Set(p.plugins);
 return top_('Claude','',pestanas(true))+`<main class="p-w"><div class="p-h"><div><h1><em>Complementos</em></h1><p>Para el Claude del escritorio de la VPS (pestaña Code y ventana «Claude»). El chat de la web no los usa.</p></div></div>
 ${ex.aviso?`<p class="x-aviso ${ex.mal?'mal':''}">${esc(ex.aviso)}</p>`:''}
 <div class="x-cols"><section class="tarjeta"><h3>Plugins</h3>${campo('x-q','Busca: github, discord, roblox…','search')}<div class="x-lista">${ex.hallados.map(x=>`<div class="x-plug"><div><b>${esc(x.nombre)}</b><small>${esc(x.texto)}</small></div><button type="button" class="btn peq ${ya.has(x.id)?'':'prim'}" data-pon="${esc(x.id)}" ${ya.has(x.id)||ex.ocupado?'disabled':''}>${ya.has(x.id)?'Instalado':ex.ocupado===x.id?'Instalando…':'Instalar'}</button></div>`).join('')||`<p class="c-vacio">${ex.puesto?'Sin resultados.':'Cargando catálogo…'}</p>`}</div>
 <form class="x-form" data-f="catalogo">${campo('x-repo','Otro catálogo: usuario/repositorio')}<button class="btn peq">Añadir</button></form></section>
 <div class="x-lado"><section class="tarjeta"><h3>Conector MCP</h3><form class="x-form col" data-f="mcp">${campo('x-mn','Nombre, ej. notion')}${campo('x-mu','https://mcp.ejemplo.com/mcp')}${campo('x-mc','Clave (opcional)','password')}<button class="btn prim">${ex.ocupado==='mcp'?'Conectando…':'Conectar'}</button></form><small>Si pide iniciar sesión, en Claude escribe /mcp.</small></section>
 <section class="tarjeta"><h3>Skill desde tu PC</h3><label class="x-suelta" id="x-suelta"><b>${ex.ocupado==='sube'?'Subiendo…':'Arrastra aquí tu skill'}</b><small>.md o .zip, o haz clic para elegirla</small><input type="file" id="x-file" accept=".md,.zip,.skill" multiple hidden></label><small>Sube solo skills de confianza.</small></section>
 <section class="tarjeta"><h3>Skill nueva</h3><form class="x-form col" data-f="skill">${campo('x-sn','Nombre, ej. mis-guiones')}${campo('x-sp','Cuándo debe usarla')}<textarea class="entrada" id="x-st" rows="3" placeholder="Instrucciones" aria-label="Instrucciones">${esc(ex.v['x-st']||'')}</textarea><button class="btn prim">Crear</button></form></section>
 <section class="tarjeta"><h3>Instalado</h3>${p.plugins.map(x=>fila('Plugin · '+esc(x.split('@')[0]),'qp',x)).join('')}${p.mcp.map(x=>fila('MCP · '+esc(x.nombre),'qm',x.nombre)).join('')}${p.skills.map(x=>fila('Skill · '+esc(x),'qs',x)).join('')||''}${p.plugins.length+p.mcp.length+p.skills.length?'':'<p class="c-vacio">Todavía nada.</p>'}</section></div></div></main>`}
let espera_;
async function sube(lista){const archivos=[...lista];if(!archivos.length||ex.ocupado)return;ex.ocupado='sube';ex.aviso='';refresca();
 const bien=[],mal=[];
 for(const f of archivos){if(f.size>8e6){mal.push(f.name+': pesa más de 8 MB.');continue}
  try{const res=await fetch('api/extras/sube?nombre='+encodeURIComponent(f.name),{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Stormz':'1'},body:f});const r=await res.json();
   if(r.error)mal.push(f.name+': '+r.error);else{bien.push(r.nueva);ex.puesto=r}}catch(x){mal.push(f.name+': no se pudo subir.')}}
 ex.ocupado='';ex.mal=mal.length>0;ex.aviso=[bien.length?'Instalada: '+bien.join(', ')+'.':'',...mal].filter(Boolean).join(' ');refresca()}
// soltar en cualquier punto de la pantalla, sin que el navegador abra el archivo
const conArchivos=e=>enExtras()&&[...e.dataTransfer.types].includes('Files');
addEventListener('dragover',e=>{if(!conArchivos(e))return;e.preventDefault();const z=$('#x-suelta');if(z)z.classList.add('sobre')});
addEventListener('dragleave',e=>{if(!e.relatedTarget){const z=$('#x-suelta');if(z)z.classList.remove('sobre')}});
addEventListener('drop',e=>{if(!conArchivos(e))return;e.preventDefault();sube(e.dataTransfer.files)});
function enlazaExtras(){const fi=$('#x-file');fi.onchange=()=>sube(fi.files);
 $$('#raiz .x-form input,#raiz .x-form textarea').forEach(i=>i.oninput=()=>ex.v[i.id]=i.value);
 const q=$('#x-q');q.value=ex.q;q.oninput=()=>{ex.q=q.value;clearTimeout(espera_);espera_=setTimeout(cargaExtras,350)};
 $$('#raiz [data-pon]').forEach(b=>b.onclick=()=>{if(confirm('Un plugin puede ejecutar código en el escritorio de la VPS. ¿Instalar '+b.dataset.pon.split('@')[0]+'?'))accion('plugin',{id:b.dataset.pon},b.dataset.pon,'Plugin instalado. Reinicia Claude para usarlo.')});
 const quita=(a,n,d)=>$$('#raiz [data-'+a+']').forEach(b=>b.onclick=()=>{if(confirm('¿Quitar '+b.dataset[a]+'?'))accion(n,d(b.dataset[a]),n,'Quitado.')});
 quita('qp','quita-plugin',id=>({id}));quita('qm','quita-mcp',nombre=>({nombre}));quita('qs','quita-skill',nombre=>({nombre}));
 $$('#raiz .x-form').forEach(f=>f.onsubmit=e=>{e.preventDefault();const t=f.dataset.f,v=id=>($('#'+id)||{}).value||'';
  if(t==='catalogo'){if(confirm('Añade solo catálogos de quien confíes. ¿Seguir?'))accion(t,{repo:v('x-repo')},t,'Catálogo añadido.')}
  else if(t==='mcp')accion(t,{nombre:v('x-mn'),url:v('x-mu'),clave:v('x-mc')},t,'Conector añadido.');
  else accion(t,{nombre:v('x-sn'),para:v('x-sp'),pasos:v('x-st')},t,'Skill creada.')})}
const pintaX=pinta;
pinta=function(){if(enExtras()){timers.forEach(clearInterval);timers=[];proyecto=null;document.body.style.setProperty('--acc',ACC.claude);$('#raiz').innerHTML=vistaExtras()+pie();const t=$('.pie-s span:last-child');if(t)t.textContent='Stormz Studio';enlazaExtras();if(!ex.puesto&&!ex.pidiendo){ex.pidiendo=true;cargaExtras()}return}
 pintaX();if(location.hash.startsWith('#/claude')){const n=$('.top a[href="#/claude"]');if(n)n.insertAdjacentHTML('afterend',`<a href="#/claude/extras">${ico('cubo')}Complementos</a>`)}};
