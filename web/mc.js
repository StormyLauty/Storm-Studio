/* ====== Minecraft: paneles Pterodactyl ====== */
let mc={paneles:null,cargando:false};
const enMc=()=>location.hash==='#/minecraft';
const DLG=document.createElement('dialog');DLG.id='mc-dlg';DLG.className='tarjeta';
DLG.innerHTML=`<form><h3>Agregar Pterodactyl</h3><input class="entrada" name="nombre" placeholder="Nombre, ej. Mi network" required maxlength="40" autocomplete="off"><input class="entrada" name="url" type="url" placeholder="https://panel.midominio.com" required><input class="entrada" name="clave" type="password" placeholder="Clave de API (ptlc_…)" required autocomplete="off">
<details><summary>Mi panel usa Cloudflare Access</summary><input class="entrada" name="cf_id" placeholder="Client ID" autocomplete="off"><input class="entrada" name="cf_secreto" type="password" placeholder="Client Secret" autocomplete="off"></details>
<small>La clave se crea en el panel: tu cuenta → API Credentials. Se guarda en la VPS y la web no la vuelve a mostrar.</small><p class="w-fallo" id="mc-err" hidden></p><div><button type="button" class="btn" id="mc-no">Cancelar</button><button class="btn prim" id="mc-si">Conectar</button></div></form>`;
document.body.append(DLG);
const formMc=DLG.querySelector('form');
$('#mc-no').onclick=()=>DLG.close();
formMc.onsubmit=async e=>{e.preventDefault();const b=$('#mc-si'),err=$('#mc-err');if(b.disabled)return;b.disabled=true;b.textContent='Conectando…';err.hidden=true;
 let r;try{r=await pide('extras/ptero',Object.fromEntries(new FormData(formMc)))}catch(x){r={error:'No hubo respuesta.'}}
 b.disabled=false;b.textContent='Conectar';
 if(r.error){err.textContent=r.error;err.hidden=false}else{mc.paneles=r.paneles;formMc.reset();DLG.close();if(enMc())pinta()}};
async function cargaMc(){mc.cargando=true;try{mc.paneles=(await pide('extras/ptero')).paneles||[]}catch(x){mc.paneles=[]}mc.cargando=false;if(enMc())pinta()}
function cuerpoMc(){const l=mc.paneles;
 return `<div class="p-h"><div><h1><em>Mis networks</em></h1><p>${!l?'Cargando…':l.length?'Paneles conectados.':'Todavía no hay ningún panel.'}</p></div><button type="button" class="btn prim" id="mc-mas">+ Agregar Pterodactyl</button></div>
 ${(l||[]).map(p=>`<section class="tarjeta mc-panel"><header><div><h3>${esc(p.nombre)}</h3><small>${esc(p.url)}</small></div><button type="button" class="x-quita" data-mcq="${esc(p.nombre)}">Quitar</button></header>${p.error?`<p class="w-fallo">${esc(p.error)}</p>`:`<div class="mc-srv">${p.servidores.map(s=>`<a href="${esc(p.url)}/server/${esc(s.id)}" target="_blank" rel="noopener"><b>${esc(s.nombre)}</b><small>${esc(s.texto||s.id)}</small></a>`).join('')||'<p class="c-vacio">Este panel no tiene servidores.</p>'}</div>`}</section>`).join('')}`}
const pintaMc=pinta;
pinta=function(){pintaMc();if(!enMc())return;const m=$('#raiz main');if(!m)return;m.innerHTML=cuerpoMc();
 $('#mc-mas').onclick=()=>{$('#mc-err').hidden=true;DLG.showModal()};
 $$('#raiz [data-mcq]').forEach(b=>b.onclick=async()=>{if(!confirm('¿Quitar el panel '+b.dataset.mcq+'?'))return;mc.paneles=(await pide('extras/quita-ptero',{nombre:b.dataset.mcq})).paneles;pinta()});
 if(!mc.paneles&&!mc.cargando)cargaMc()};
addEventListener('hashchange',()=>{if(DLG.open)DLG.close();if(enMc())cargaMc()});
