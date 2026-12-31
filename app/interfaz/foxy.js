/* ====== Foxy, el pug: tiene peso, camina sobre las cosas, tiene casa, sofá, juguetes y minijuegos ====== */
(()=>{
// dentro de la app de Windows el Foxy es el de la ventana (uno solo para todas las pestañas), no el de cada web
if(location.protocol.startsWith('http')&&/Electron/.test(navigator.userAgent))return;
const lee=(k,d)=>{try{return JSON.parse(localStorage.getItem('stz-fx-'+k))??d}catch(x){return d}},guarda_=(k,v)=>{try{localStorage.setItem('stz-fx-'+k,JSON.stringify(v))}catch(x){}};
const nuevo=(tag,id,html='')=>{const e=document.createElement(tag);if(id)e.id=id;e.innerHTML=html;return e};

/* ---------- el dibujo ---------- */
const pata=(c,x,y)=>`<g class="${c}"><rect x="${x}" y="${y}" width="20" height="36" rx="10" fill="#d9ac74"/><ellipse cx="${x+10}" cy="${y+35}" rx="13" ry="8" fill="#e8c393"/><path d="M${x+5} ${y+36}v5M${x+10} ${y+37}v5M${x+15} ${y+36}v5" stroke="#8a6440" stroke-width="1.4" stroke-linecap="round"/></g>`;
const ojo=x=>`<g class="ojo"><ellipse cx="${x}" cy="74" rx="12.5" ry="13" fill="#fff"/><g class="pupila"><circle cx="${x}" cy="75" r="10" fill="#2a1a10"/><circle cx="${x+3.5}" cy="71" r="3.4" fill="#fff"/><circle cx="${x-3.5}" cy="79" r="1.6" fill="#fff" opacity=".8"/></g><ellipse class="parpado" cx="${x}" cy="74" rx="13.5" ry="14" fill="#2f2320"/><path class="cerrado" d="M${x-9} 75q9 8 18 0" stroke="#d9ac74" stroke-width="3" fill="none" stroke-linecap="round"/></g>`;
const SVG=`<svg viewBox="14 20 174 164" aria-hidden="true">
<g class="perro">
 <g class="cola"><path d="M143 122c22-2 30-22 18-32s-26 2-18 11c5 5 13 1 10-4" fill="none" stroke="#d9ac74" stroke-width="12" stroke-linecap="round"/></g>
 ${pata('p3',62,136)}${pata('p4',122,136)}
 <g class="torso"><ellipse cx="102" cy="132" rx="52" ry="34" fill="#e3b880"/><ellipse cx="96" cy="142" rx="30" ry="22" fill="#f1d3a8"/></g>
 ${pata('p1',70,142)}${pata('p2',108,142)}
 <g class="cabeza">
  <g class="oreja izq"><path d="M56 50c-22-4-32 14-24 34 3 8 12 8 17 0 7-11 14-22 7-34z" fill="#3a2b27"/></g>
  <g class="oreja der"><path d="M136 50c22-4 32 14 24 34-3 8-12 8-17 0-7-11-14-22-7-34z" fill="#3a2b27"/></g>
  <path d="M96 30c34 0 52 22 52 52s-18 46-52 46-52-16-52-46 18-52 52-52z" fill="#e8c08a"/>
  <path d="M80 44q16-7 32 0M84 52q12-5 24 0" stroke="#a97c4f" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M96 62c8 8 16 6 28 6s18 12 12 24c-6 6 0 30-40 30s-34-24-40-30c-6-12 0-24 12-24s20 2 28-6z" fill="#2f2320" opacity=".93"/>
  ${ojo(72)}${ojo(120)}
  <path d="M88 87q8-6 16 0 2 8-8 11-10-3-8-11z" fill="#0f0a08"/><ellipse cx="92" cy="87" rx="3" ry="1.6" fill="#fff" opacity=".45"/>
  <path class="hocico" d="M96 98v6q-7 9-16 3M96 104q7 9 16 3" stroke="#0f0a08" stroke-width="2.6" fill="none" stroke-linecap="round"/>
  <g class="lengua"><path d="M88 108q8 4 16 0v9q-1 10-8 10t-8-10z" fill="#ff7d9c"/><path d="M96 110v11" stroke="#e05578" stroke-width="1.6"/></g>
  <ellipse class="bocaza" cx="96" cy="112" rx="10" ry="9" fill="#5a1f28"/>
  <ellipse class="rubor" cx="58" cy="96" rx="8" ry="5" fill="#ff8fab"/><ellipse class="rubor" cx="134" cy="96" rx="8" ry="5" fill="#ff8fab"/>
  <g class="enboca pelota"><circle cx="96" cy="114" r="14" fill="#c8ff3e"/><path d="M84 108q12 8 0 16M108 108q-12 8 0 16" stroke="#fff" stroke-width="2" fill="none"/></g>
  <g class="enboca hueso" fill="#fff7e6"><rect x="72" y="110" width="48" height="9"/><circle cx="72" cy="109" r="7"/><circle cx="72" cy="120" r="7"/><circle cx="120" cy="109" r="7"/><circle cx="120" cy="120" r="7"/></g>
 <g class="collar"><path d="M66 122q30 16 62 0" stroke="#ff2d6f" stroke-width="8" fill="none" stroke-linecap="round"/><circle cx="97" cy="137" r="8" fill="#ffd34d"/><text x="97" y="140.5" text-anchor="middle" font-size="10" font-weight="900" fill="#7a5200">F</text></g></g>
 
</g></svg>`;

/* cosas: ancho, alto, altura de la superficie donde se apoya Foxy (desde arriba) y dibujo */
const COSAS={
 casita:[140,126,0,'<path d="M10 56h120v66a4 4 0 0 1-4 4H14a4 4 0 0 1-4-4z" fill="#d49a5c"/><path d="M10 74h120M10 92h120M10 110h120" stroke="#b47c42" stroke-width="3"/><path d="M70 2 138 58q2 6-5 6H7q-7 0-5-6z" fill="#e8435f"/><path d="M70 2 138 58H122L70 17 18 58H2z" fill="#ff6b85"/><path d="M46 126V98a24 24 0 0 1 48 0v28z" fill="#2a1712"/><rect x="48" y="42" width="44" height="18" rx="7" fill="#ffd34d"/><text x="70" y="55.5" text-anchor="middle" font-size="12" font-weight="900" fill="#7a5200">FOXY</text>'],
 sofa:[200,138,.66,'<path d="M9 92V60c0-9 6-14 16-16 22-6 48-9 75-9s53 3 75 9c10 2 16 7 16 16v32z" fill="#e6dac5"/><path d="M9 61c0-9 6-15 16-17 22-6 48-9 75-9s53 3 75 9c10 2 16 8 16 17-6-8-12-9-22-11-20-4-44-6-69-6s-49 2-69 6c-10 2-16 3-22 11z" fill="#f6eedd"/><path d="M55 20c15 4 75 4 90 0 5-1 8 2 7 7-3 13-3 34 0 48 1 5-2 8-7 7-20-4-70-4-90 0-5 1-8-2-7-7 3-14 3-35 0-48-1-5 2-8 7-7z" fill="#f4ebd9" stroke="#d8c9ac" stroke-width="1.5"/><path d="M5 94c0-15 43-25 95-25s95 10 95 25v12c0 17-43 30-95 30S5 123 5 106z" fill="#e3d6bd"/><ellipse cx="100" cy="93" rx="95" ry="25" fill="#f7f0e1"/><path d="M5 94c3 14 45 25 95 25s92-11 95-25" fill="none" stroke="#d5c5a5" stroke-width="1.8"/><g stroke="#d3c3a3" stroke-width="1.1" opacity=".55" stroke-dasharray="2 5" fill="none"><path d="M16 112c20 10 50 16 84 16s64-6 84-16M30 122c20 6 44 9 70 9s50-3 70-9M63 32h74M60 47h80M62 62h76"/></g><g fill="#fbf6ea" stroke="#d6c6a8" stroke-width="1.5"><path d="M25 52c10 0 28-5 37-10 4-2 6 0 7 3 2 10 7 22 13 31 2 3 1 6-3 7-11 2-27 7-35 12-4 2-6 1-7-3-2-11-9-27-14-34-2-3-1-6 2-6z"/><path d="M175 52c-10 0-28-5-37-10-4-2-6 0-7 3-2 10-7 22-13 31-2 3-1 6 3 7 11 2 27 7 35 12 4 2 6 1 7-3 2-11 9-27 14-34 2-3 1-6-2-6z"/></g>'],
 cama:[140,48,.45,'<ellipse cx="70" cy="30" rx="68" ry="18" fill="#6c5ce7"/><ellipse cx="70" cy="24" rx="54" ry="11" fill="#a99cff"/><path d="M4 30a66 18 0 0 0 132 0" fill="none" stroke="#5546c4" stroke-width="5" stroke-linecap="round"/>'],
 hueso:[46,22,0,'<g fill="#fff7e6" stroke="#c9b694" stroke-width="1.5"><circle cx="8" cy="7" r="6"/><circle cx="8" cy="15" r="6"/><circle cx="38" cy="7" r="6"/><circle cx="38" cy="15" r="6"/></g><rect x="8" y="7" width="30" height="8" fill="#fff7e6"/>'],
 plato:[60,30,0,'<g fill="#a95f2e"><circle cx="20" cy="10" r="7"/><circle cx="32" cy="8" r="8"/><circle cx="43" cy="11" r="6"/></g><path d="M4 12h52l-6 16a3 3 0 0 1-3 2H13a3 3 0 0 1-3-2z" fill="#ff2d6f"/><rect x="2" y="10" width="56" height="6" rx="3" fill="#ff6b97"/>'],
 pelota:[26,26,0,'<circle cx="13" cy="13" r="12" fill="#c8ff3e"/><path d="M4 5q10 8 0 16M22 5q-10 8 0 16" stroke="#fff" stroke-width="2" fill="none"/>']};

/* iconos del menú: las cosas usan su propio dibujo; juegos y trucos, trazos con el degradado de la web */
const trazo=d=>`<svg class="ico-fx" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const PATA='<g class="lleno"><ellipse cx="12" cy="16.2" rx="4.6" ry="3.8"/><circle cx="5.6" cy="11.4" r="2.1"/><circle cx="9.4" cy="7.2" r="2.2"/><circle cx="14.6" cy="7.2" r="2.2"/><circle cx="18.4" cy="11.4" r="2.1"/></g>';
const ICO={lluvia:trazo('<path d="M7 11a4 4 0 0 1 .6-8 5.5 5.5 0 0 1 10 1.6A3.3 3.3 0 0 1 17 11z"/><path d="M7 15l-1 3M12 15l-1 5M17 15l-1 3"/>'),
 escondite:trazo('<path d="M3 9l9-5 9 5v9l-9 4-9-4zM3 9l9 4 9-4M12 13v9"/><path d="M10 8.2a2 2 0 1 1 2.6 1.9v.8"/>'),
 teclas:trazo('<rect x="2" y="7" width="20" height="11" rx="5.5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="15.5" cy="11.5" r="1"/><circle cx="18" cy="14" r="1"/>'),
 respirar:trazo('<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 14zM4 21c3-6 7-9 11-11"/>'),
 ven:trazo('<path d="M4 10v4l11 5V5zM15 8a4 4 0 0 1 0 8M7 15v4h3v-3"/>'),sienta:trazo('<path d="M7 4h5l2 5-2 3 5 4v4H7z M17 20h3M7 12l-3 8h3"/>'),
 pata:trazo(PATA),salta:trazo('<path d="M4 20h16M5 16C7 5 14 4 18 12M18 12l1-5M18 12l-5-1"/>'),rueda:trazo('<path d="M20 12a8 8 0 1 1-3-6.2M17 2v4h-4"/>'),
 dormir:trazo('<path d="M19 14.5A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.5z"/><path d="M14 4h4l-4 4h4"/>'),ladra:trazo('<path d="M3 9h4l6-4v14l-6-4H3zM16 9c1.5 1.5 1.5 4.500 0 6M19 6c3 3 3 9 0 12"/>'),
 estornudo:trazo('<path d="M3 12c3-6 9-6 9 0s-6 6-9 0zM14 12h7M14 8l5-3M14 16l5 3"/>'),bostezo:trazo('<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="15" rx="3" ry="3.5"/><path d="M7 9l3 1M17 9l-3 1"/>'),
 rasca:trazo('<path d="M6 4l3 14M11 3l2 16M17 4l-1 14"/><path d="M4 21h16"/>'),sacude:trazo('<path d="M12 6c4 4.500 4 9 0 9s-4-4.500 0-9zM4 8l2 3-2 3M20 8l-2 3 2 3M8 20h8"/>'),estira:trazo('<path d="M3 17h18M6 17l3-8h9l3 8M6 9l3 0M4 13l-2-2M20 7l2-2"/>'),
 sonido:trazo('<path d="M3 9h4l6-4v14l-6-4H3zM17 9a4 4 0 0 1 0 6"/>'),mudo:trazo('<path d="M3 9h4l6-4v14l-6-4H3zM17 9l5 6M22 9l-5 6"/>'),
 recoger:trazo('<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>'),guardar:trazo('<path d="M3 11l9-8 9 8M5 10v10h14V10M9 20v-6h6v6"/>'),
 caja:trazo('<path d="M3 8l9-5 9 5v9l-9 5-9-5zM3 8l9 5 9-5M12 13v9"/>'),x:trazo('<path d="M6 6l12 12M18 6L6 18"/>')};
const mini=t=>{const[w,h,,d]=COSAS[t];return`<svg class="mini-cosa" viewBox="0 0 ${w} ${h}" aria-hidden="true">${d}</svg>`};
const icono=k=>COSAS[k]?mini(k):ICO[k]||'';
/* ---------- elementos ---------- */
const chico=()=>innerWidth<720,ESC=()=>chico()?.5:1,TAM={casita:1.3};
const FX=nuevo('div','foxy'),CUERPO=nuevo('div','fx-perro',SVG+'<i class="zz">z<em>z</em><u>Z</u></i>'),GLOBO=nuevo('div','fx-globo');
CUERPO.setAttribute('role','button');CUERPO.setAttribute('tabindex','0');CUERPO.setAttribute('aria-label','Foxy, tu pug. Arrástralo, lánzalo o acarícialo');FX.append(GLOBO,CUERPO);
const MENU=nuevo('div','fx-menu');MENU.hidden=true;
const BOTON=nuevo('button','fx-boton',SVG.replace('<svg ','<svg class="mini" ')+'<span>Foxy</span>');BOTON.type='button';BOTON.setAttribute('aria-expanded','false');
const MARCADOR=nuevo('div','fx-marca');MARCADOR.hidden=true;
document.body.append(FX,MENU,MARCADOR);

/* ---------- física: todo tiene peso y se apoya en el suelo o en las cosas ---------- */
const G=.85;
const SUPER='.tira,.c-form,#app>nav,#raiz header,#raiz .p-b,#raiz .tarjeta,#raiz .visor,#raiz .w-hueco,#raiz .p-h h1,#raiz .j-hero,#raiz .rs-c,#resumen section,#raiz .s-mas,#lado:not(.fuera),.fx-cosa.sofa,.fx-cosa.cama,.fx-plataforma,.c-sug button,.cal-caja,.vista .tarjeta,.vista .fila,.vista .grande';
const suelo=()=>innerHeight-3;
const visible=r=>r.width>60&&r.height>20&&r.top>30&&r.top<innerHeight-10&&r.right>0&&r.left<innerWidth;
const cima=(el,r)=>{const t=el.classList.contains('sofa')?COSAS.sofa[2]:el.classList.contains('cama')?COSAS.cama[2]:0;return r.top+r.height*t+2};
const superficies=propio=>[...document.querySelectorAll(SUPER)].filter(el=>el!==propio&&visible(el.getBoundingClientRect()));
function apoya(b,el){b.on=el||null;b.vx=0;b.vy=0;if(el){const r=el.getBoundingClientRect();b.ref={l:r.left,t:r.top};b.y=cima(el,r)}else b.y=suelo()}
function suelta(b){b.on=undefined;b.meta=undefined}
function fisica(b,dt,rebote,aterriza){
 if(b.arrastrado)return;
 if(b.on!==undefined){const el=b.on;if(!el){b.y=suelo();return}
  const r=el.isConnected&&el.getBoundingClientRect();if(!r||!visible(r))return suelta(b);
  b.x+=r.left-b.ref.l;b.ref={l:r.left,t:r.top};b.y=cima(el,r);if(b.x<r.left-4||b.x>r.right+4)suelta(b);return}
 b.vy=Math.min(26,b.vy+G*dt);const antes=b.y;b.x+=b.vx*dt;b.y+=b.vy*dt;
 const m=b.ancho/2;if(b.x<m){b.x=m;b.vx=Math.abs(b.vx)*.6}if(b.x>innerWidth-m){b.x=innerWidth-m;b.vx=-Math.abs(b.vx)*.6}
 if(b.y<b.alto&&b.vy<0){b.y=b.alto;b.vy=0}
 if(b.vy<=0)return;
 let donde=suelo(),el=null;
 for(const s of b.meta!==undefined?(b.meta?[b.meta]:[]):superficies(b.el)){const r=s.getBoundingClientRect(),t=cima(s,r);if(b.x>r.left&&b.x<r.right&&antes<=t+4&&b.y>=t&&t<donde){donde=t;el=s}}
 if(b.y<donde)return;
 const golpe=b.vy;b.y=donde;
 if(rebote&&golpe>7){b.vy=-golpe*rebote;b.vx*=.75;aterriza?.(golpe,false);return}
 b.meta=undefined;apoya(b,el);aterriza?.(golpe,true)}

const impulso=(h,t)=>{if(!h.length||performance.now()-t>110)return[0,0];const n=h.length,v=i=>Math.max(-18,Math.min(18,h.reduce((s,p)=>s+p[i],0)/n*.7));return[v(0),v(1)]};
/* ---------- estado ---------- */
let amor=lee('amor',0),sonido=lee('voz',true),fuera=lee('oculto',false),audio,turno=0,juego=null,cursor={x:innerWidth/2,y:innerHeight/2},ultimo=performance.now(),cerebro=0,teclas=false;
const P={x:90,y:innerHeight-3,vx:0,vy:0,on:null,casa:false,escondido:false,ancho:90,est:'quieto',hasta:0,dir:1,tx:null,vel:0,al:null,dentro:false,boca:null,el:null};
const cosas=[];let pelota=null;
const ancho=()=>112*ESC(),alto=()=>106*ESC();
let tg;const di=(t,ms=1600)=>{clearTimeout(tg);GLOBO.textContent=t;GLOBO.classList.add('ver');tg=setTimeout(()=>GLOBO.classList.remove('ver'),ms)};

/* ---------- sonidos (se crean al vuelo; callados hasta que toques la página) ---------- */
function ctx(){audio=audio||new AudioContext();audio.resume();return audio}
function tono(cuando,f0,f1,dur,vol=.05,tipo='triangle'){const c=ctx(),t=c.currentTime+cuando,o=c.createOscillator(),g=c.createGain();o.type=tipo;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+dur);g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(vol,t+Math.min(.04,dur/3));g.gain.exponentialRampToValueAtTime(.001,t+dur);o.connect(g).connect(c.destination);o.start(t);o.stop(t+dur+.02)}
function soplo(cuando,dur,frec,vol=.12){const c=ctx(),t=c.currentTime+cuando,n=c.createBufferSource(),buf=c.createBuffer(1,Math.ceil(c.sampleRate*dur),c.sampleRate),d=buf.getChannelData(0),f=c.createBiquadFilter(),g=c.createGain();
 for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;n.buffer=buf;f.type='bandpass';f.frequency.value=frec;f.Q.value=.9;g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(vol,t+dur*.25);g.gain.exponentialRampToValueAtTime(.001,t+dur);n.connect(f).connect(g).connect(c.destination);n.start(t)}
const SON={ladra:()=>{tono(0,520,300,.1,.07,'square');soplo(0,.08,900);tono(.17,480,270,.13,.07,'square');soplo(.17,.1,850)},
 estornudo:()=>{tono(0,500,760,.18,.04);tono(.22,620,900,.14,.04);soplo(.44,.22,2600,.3);tono(.44,420,170,.16,.06)},
 bostezo:()=>{tono(0,320,620,.45,.05,'sine');tono(.45,620,230,.7,.05,'sine')},
 ronquido:()=>{soplo(0,.7,190,0.055);tono(0,75,95,.7,0.0075,'sawtooth');tono(1.1,900,1500,.3,0.003,'sine')},
 rasca:()=>{for(let i=0;i<8;i++)soplo(i*.11,.06,3200,.08)},come:()=>{for(let i=0;i<6;i++){soplo(i*.2,.07,1200,.18);tono(i*.2,180,110,.06,.03)}},
 puf:()=>{soplo(0,.22,500,.22);tono(0,180,60,.18,.08,'sine');tono(.05,900,1600,.12,.03)},salta:()=>tono(0,260,720,.18,.04),cae:()=>{tono(0,210,80,.14,.07,'sine');soplo(0,.08,300,.1)},feliz:()=>{tono(0,620,880,.1,.035);tono(.12,780,1120,.14,.035)},
 sacude:()=>{for(let i=0;i<7;i++)soplo(i*.08,.07,700+(i%2)*500,.1)},estira:()=>tono(0,240,420,.6,.035),punto:()=>tono(0,700,1100,.07,.03),no:()=>tono(0,160,90,.18,.05),
 vuelo:()=>{tono(0,500,1000,.25,.035,'sine')},bote:()=>tono(0,300,140,.08,.04,'sine')};
const son=n=>{if(sonido&&(!navigator.userActivation||navigator.userActivation.hasBeenActive))SON[n]()};

/* ---------- gestos ---------- */
function vuela(t,x,y,n=4){for(let i=0;i<n;i++){const s=nuevo('span','',t);s.className='fx-vuela';s.style.left=x+Math.random()*50-25+'px';s.style.top=y+'px';s.style.animationDelay=i*100+'ms';s.style.setProperty('--dx',Math.random()*60-30+'px');document.body.append(s);setTimeout(()=>s.remove(),1700+i*100)}}
let quiere=(n,e='❤️')=>{amor+=n;guarda_('amor',amor);vuela(e,P.x,P.y-alto(),Math.min(5,n+2));const m=MENU.querySelector('#fx-amor');if(m)m.textContent='❤ '+amor};
const pon_=(est,ms=0)=>{P.est=est;P.hasta=ms?performance.now()+ms:0};
const para=()=>{P.tx=null;P.al=null};
const activo=()=>{turno++;ultimo=performance.now();if(P.est==='duerme')pon_('quieto')};
const GESTOS={estornudo:[1000,'¡achís!'],bostezo:[1600,'*bostezo*'],rasca:[1800,''],sacude:[1000,''],ladra:[800,'¡Guau!'],estira:[1500,''],sienta:[5000,'¿Así?'],pata:[2600,'¡Choca!'],rueda:[1300,''],feliz:[2200,'']};
function gesto(n,mudo){const[ms,t]=GESTOS[n];pon_(n,ms);if(SON[n])son(n);if(n==='feliz'||n==='pata')son('feliz');
 if(n==='estornudo')setTimeout(()=>{di(t,900);vuela('✦',P.x+P.dir*30,P.y-alto()*.55,4)},430);else if(t&&!mudo)di(t,1100)}
const guau=()=>gesto('ladra');

/* ---------- moverse ---------- */
function camina(x,vel,al){sale();P.tx=Math.max(ancho()/2,Math.min(innerWidth-ancho()/2,x));P.vel=vel;P.al=al||null;if(P.on!==undefined)pon_('corre')}
// salto en parábola hasta una cosa (o hasta un punto del suelo)
function brinca(x,y,el){sale();para();const apex=Math.min(P.y,y)-60,vy=-Math.sqrt(2*G*(P.y-apex)),t=-vy/G+Math.sqrt(2*Math.max(1,y-apex)/G);
 P.on=undefined;P.meta=el??null;P.vy=vy;P.vx=(x-P.x)/t;if(P.vx)P.dir=Math.sign(P.vx);pon_('salta');son('salta')}
function subeA(el,al){const r=el.getBoundingClientRect(),x=Math.max(r.left+20,Math.min(r.right-20,P.x<r.left?r.left+50:P.x>r.right?r.right-50:P.x));
 P.luego=al||null;brinca(el.classList.contains('fx-cosa')?r.left+r.width/2:x,cima(el,r),el)}
// ir a un sitio: primero camina por el suelo hasta debajo y luego salta
function irA(el,al){const r=el.getBoundingClientRect(),x=r.left+r.width/2;if(P.on===el)return al?.();
 camina(P.x<x?Math.max(r.left-60,P.x):Math.min(r.right+60,P.x),5,()=>subeA(el,al))}
function acomoda(el){const yo=++turno;di('A ver…',1200);let n=0;const paso=()=>{if(yo!==turno||P.on!==el)return;
  if(n<5){P.dir*=-1;pon_('pisa',300);son('rasca');n++;setTimeout(paso,330)}else if(n===5){n++;gesto('estira');setTimeout(paso,1550)}else if(n===6){n++;gesto('bostezo');setTimeout(paso,1700)}
  else{pon_('duerme');quiere(1,'z');di('zzz…')}};paso()}
function aterriza(golpe,quedo){if(golpe>5)son(quedo?'cae':'bote');if(!quedo)return;pon_('aplasta',380);const f=P.luego;P.luego=null;
 setTimeout(()=>{if(f)f();else if(P.on?.classList.contains('sofa'))acomoda(P.on);else if(P.on?.classList.contains('cama')){pon_('duerme');di('zzz…')}else if(golpe>19){di('¡Uf!',900);gesto('sacude',true)}},390)}

/* ---------- la casita: entra, se ve por la puerta y hace su vida ---------- */
const puerta=()=>48*ESC()*TAM.casita;
function entra(c){if(P.casa)return;para();const yo=++turno;P.casa=true;P.on=null;P.vx=P.vy=0;P.x=c.x;pon_('corre');di('¡Mi casita!');son('salta');
 setTimeout(()=>{if(yo!==turno||!P.casa)return;P.dir*=-1;pon_('pisa',500);son('rasca');setTimeout(()=>{if(yo!==turno||!P.casa)return;P.dir=1;gesto('bostezo');setTimeout(()=>{if(yo===turno&&P.casa){pon_('duerme');di('zzz…')}},1700)},600)},750)}
function sale(){if(!P.casa)return;P.casa=false;turno++;P.on=undefined;P.meta=undefined;P.y-=14;P.vy=-9;P.vx=(P.x<innerWidth/2?1:-1)*4;P.dir=Math.sign(P.vx);pon_('salta');son('salta')}
// cosas que hace sin salir
function enCasa(){const q=Math.random();if(P.est==='duerme'){if(q<.75)return son('ronquido');pon_('quieto');return di('mmh…')}
 if(q<.2){pon_('duerme');di('zzz…')}else if(q<.34){P.dir*=-1;pon_('quieto');di('¿Quién anda ahí?')}else if(q<.46)gesto('ladra');else if(q<.6){P.boca='hueso';pon_('come',2600);son('come');di('ñam…');setTimeout(()=>P.boca=null,2700)}
 else if(q<.72)pon_('feliz',2200);else if(q<.82)gesto('bostezo');else if(q<.9)gesto('rasca');else gesto('estornudo')}

/* ---------- salidas: al guardarlo se va de una forma distinta cada vez ---------- */
function prop(svg,x,y,w,h,z){const e=nuevo('div','',`<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${svg}</svg>`);e.className='fx-esc';e.style.cssText=`left:${x-w/2}px;top:${y-h/2}px;width:${w}px;height:${h}px;z-index:${z||46}`;document.body.append(e);return e}
const mueve_=(el,cuadros,ms,espera)=>el.animate(cuadros,{duration:ms,delay:espera||0,easing:'ease-in-out',fill:'both'});
const T=(x,y,extra)=>({transform:`translate(${x}px,${y}px) ${extra||''}`});
const SALIDAS={
 ovni(c,p){const alt=Math.max(70,c.y-190)-c.y,nave=prop('<ellipse cx="80" cy="30" rx="34" ry="26" fill="#9fe8ff" opacity=".85"/><circle cx="80" cy="28" r="11" fill="#7dff8a"/><circle cx="76" cy="26" r="3" fill="#123"/><circle cx="85" cy="26" r="3" fill="#123"/><ellipse cx="80" cy="46" rx="76" ry="20" fill="#8f7bff"/><ellipse cx="80" cy="41" rx="70" ry="12" fill="#c9bfff"/><g fill="#ffd54a"><circle cx="30" cy="50" r="5"/><circle cx="62" cy="58" r="5"/><circle cx="98" cy="58" r="5"/><circle cx="130" cy="50" r="5"/></g>',c.x,c.y,160,76,48);
  const luz=prop('<path d="M36 0h48l36 200H0z" fill="#aef7c8" opacity=".45"/>',c.x,c.y+alt/2+30,120,200,44);luz.style.height=(-alt+c.h/2)+'px';luz.style.top=(c.y+alt+22)+'px';luz.firstChild.setAttribute('preserveAspectRatio','none');
  mueve_(nave,[{...T(-c.x-200,alt-120),offset:0},{...T(0,alt,'rotate(-6deg)'),offset:.24},{...T(0,alt-6),offset:.45},{...T(0,alt+4),offset:.72},{...T(-30,alt+10,'rotate(-12deg)'),offset:.8},{...T(innerWidth,alt-260,'rotate(18deg)'),offset:1}],3200);
  mueve_(luz,[{opacity:0,offset:0},{opacity:0,offset:.24},{opacity:1,offset:.32},{opacity:1,offset:.68},{opacity:0,offset:.76},{opacity:0,offset:1}],3200);
  mueve_(p,[{...T(0,0),offset:0},{...T(0,0),offset:.32},{...T(0,-30,'rotate(-14deg)'),offset:.45},{...T(0,alt*.65,'rotate(16deg) scale(.7)'),offset:.6},{...T(0,alt+14,'scale(.1)'),opacity:1,offset:.7},{...T(0,alt,'scale(0)'),opacity:0,offset:1}],3200);
  return{ms:3200,di:'¡¿Aliens?!',son:'feliz',props:[nave,luz]}},
 mano(c,p){const h=Math.max(c.y+60,420),mano=prop(`<rect x="34" y="-10" width="52" height="${h-90}" rx="24" fill="#f2b98f"/><rect x="28" y="${h-150}" width="64" height="40" rx="8" fill="#ff4d8d"/><path d="M26 ${h-112}c0-14 68-14 68 0l8 34c2 9-9 14-14 6l-6-14-2 40c0 11-15 11-15 0l-3-24-4 32c-1 11-16 10-16-1l-1-31-6 24c-3 11-17 7-15-4l1-26z" fill="#f7c7a0" stroke="#d99a6c" stroke-width="2.500"/>`,c.x,c.y-c.h/2-h/2+8,120,h,47);
  const sube=-(c.y+140);
  mueve_(mano,[{...T(0,-c.y-c.h),offset:0},{...T(0,10),offset:.36},{...T(0,22,'scale(1.04,.94)'),offset:.46},{...T(0,-24),offset:.6},{...T(0,sube-40),offset:1}],2400);
  mueve_(p,[{...T(0,0),offset:0},{...T(0,0),offset:.36},{...T(0,8,'scale(1.15,.8)'),offset:.46},{...T(0,-34,'rotate(9deg) scale(.92,1.1)'),offset:.6},{...T(-6,sube*.5,'rotate(-12deg)'),offset:.8},{...T(0,sube-64,'rotate(8deg)'),offset:1}],2400);
  return{ms:2400,di:'¡Ey, bájame!',son:'ladra',props:[mano]}},
 portal(c,p){const d=c.h*1.7,aro=prop('<circle cx="80" cy="80" r="76" fill="#2a1260"/><g fill="none" stroke-linecap="round" stroke-width="9"><path d="M80 10a70 70 0 0 1 70 70" stroke="#4de0ff"/><path d="M80 150a70 70 0 0 1-70-70" stroke="#ff4d8d"/><path d="M80 30a50 50 0 0 1 0 100" stroke="#8f7bff"/><path d="M80 112a32 32 0 0 1 0-64" stroke="#ffd54a"/></g><circle cx="80" cy="80" r="13" fill="#000"/>',c.x,c.y,160,160,44);aro.style.cssText+=`;width:${d}px;height:${d}px;left:${c.x-d/2}px;top:${c.y-d/2}px`;
  mueve_(aro,[{transform:'scale(0) rotate(0deg)',offset:0},{transform:'scale(1.15) rotate(260deg)',offset:.3},{transform:'scale(1) rotate(720deg)',offset:.82},{transform:'scale(0) rotate(1100deg)',offset:1}],2300);
  mueve_(p,[{transform:'none',offset:0},{transform:'none',offset:.25},{transform:'translate(14px,-8px) rotate(200deg) scale(.8)',offset:.48},{transform:'translate(-6px,4px) rotate(560deg) scale(.4)',offset:.68},{transform:'rotate(900deg) scale(0)',opacity:0,offset:.82},{transform:'scale(0)',opacity:0,offset:1}],2300);
  return{ms:2300,di:'¡Me chupaaa!',son:'salta',props:[aro]}},
 globos(c,p){const g=prop('<g stroke="#e8e4ff" stroke-width="1.500" fill="none"><path d="M30 54L60 138M60 40v98M92 56L60 138"/></g><ellipse cx="30" cy="34" rx="22" ry="27" fill="#ff4d8d"/><ellipse cx="92" cy="36" rx="22" ry="27" fill="#4de0ff"/><ellipse cx="60" cy="28" rx="23" ry="28" fill="#ffd54a"/><g fill="#fff" opacity=".6"><ellipse cx="22" cy="24" rx="5" ry="8"/><ellipse cx="52" cy="17" rx="5" ry="8"/><ellipse cx="84" cy="26" rx="5" ry="8"/></g>',c.x,c.y-c.h/2-58,120,140,47);
  const sube=-(c.y+220);
  mueve_(g,[{...T(0,30,'scale(0)'),offset:0},{...T(0,0,'scale(1.12)'),offset:.16},{...T(0,0),offset:.24},{...T(38,sube*.3,'rotate(9deg)'),offset:.5},{...T(-32,sube*.62,'rotate(-9deg)'),offset:.74},{...T(14,sube,'rotate(4deg)'),offset:1}],3400);
  mueve_(p,[{...T(0,0),offset:0},{...T(0,0),offset:.2},{...T(0,-22),offset:.3},{...T(34,sube*.3,'rotate(12deg)'),offset:.5},{...T(-36,sube*.62,'rotate(-14deg)'),offset:.74},{...T(14,sube,'rotate(7deg)'),offset:1}],3400);
  return{ms:3400,di:'¡Adióoos!',son:'feliz',props:[g]}},
 resorte(c,p){const r=prop('<rect x="6" y="2" width="88" height="10" rx="5" fill="#ff4d8d"/><path d="M20 12l60 10-60 10 60 10-60 10" fill="none" stroke="#cfd4ff" stroke-width="6" stroke-linejoin="round"/><rect x="10" y="52" width="80" height="12" rx="6" fill="#8f7bff"/>',c.x,c.y+c.h/2-28,100,66,44);r.style.transformOrigin='50% 100%';
  const estrella=prop('<path d="M30 0l7 21 23 9-23 9-7 21-7-21-23-9 23-9z" fill="#ffe680"/>',c.x,46,60,60,48),sube=-(c.y+160);
  mueve_(r,[{transform:'scale(0)',offset:0},{transform:'scale(1)',offset:.14},{transform:'scaleY(.35)',offset:.44},{transform:'scaleY(1.9)',offset:.55},{transform:'scaleY(.8)',offset:.68},{transform:'scaleY(1.2)',offset:.8},{transform:'scale(0)',offset:1}],2200);
  mueve_(p,[{...T(0,0),offset:0},{...T(0,-52),offset:.14},{...T(0,-12,'scale(1.3,.65)'),offset:.44},{...T(0,-120,'scale(.75,1.35)'),offset:.54},{...T(0,sube,'rotate(720deg)'),offset:.78},{...T(0,sube,'scale(0)'),opacity:0,offset:1}],2200);
  mueve_(estrella,[{transform:'scale(0)',offset:0},{transform:'scale(0)',offset:.74},{transform:'scale(1.3) rotate(90deg)',offset:.86},{transform:'scale(0) rotate(200deg)',offset:1}],2200);
  return{ms:2200,di:'¡Allá voy!',son:'salta',props:[r,estrella]}},
 regalo(c,p){const w=c.h*1.25,x=c.x,y=c.y,caja=prop('<rect x="12" y="34" width="96" height="84" rx="6" fill="#8f7bff"/><rect x="52" y="34" width="16" height="84" fill="#ffd54a"/>',x,y,120,120,47),tapa=prop('<rect x="4" y="16" width="112" height="24" rx="6" fill="#a996ff"/><rect x="52" y="16" width="16" height="24" fill="#ffd54a"/><path d="M60 16C40-8 22 8 38 16zM60 16c20-24 38-8 22 0z" fill="#ffd54a"/>',x,y,120,120,48);
  for(const e of[caja,tapa])e.style.cssText+=`;width:${w}px;height:${w}px;left:${x-w/2}px;top:${y-w/2}px`;
  const alto_=-(y+w);
  mueve_(caja,[{...T(0,alto_),offset:0},{...T(0,0,'scale(1.12,.86)'),offset:.26},{...T(0,0),offset:.34},{...T(0,0,'rotate(-11deg)'),offset:.45},{...T(0,0,'rotate(11deg)'),offset:.55},{...T(0,0,'rotate(-7deg)'),offset:.63},{...T(0,-26,'scale(.9,1.14)'),offset:.76},{...T(0,0,'scale(0)'),offset:1}],2700);
  mueve_(tapa,[{...T(0,alto_-90),offset:0},{...T(0,alto_*.5),offset:.2},{...T(0,0),offset:.34},{...T(0,0,'rotate(-11deg)'),offset:.45},{...T(0,0,'rotate(11deg)'),offset:.55},{...T(0,0,'rotate(-7deg)'),offset:.63},{...T(0,-30),offset:.76},{...T(0,0,'scale(0)'),offset:1}],2700);
  mueve_(p,[{opacity:1,offset:0},{opacity:1,offset:.25},{opacity:0,offset:.27},{opacity:0,offset:1}],2700);
  return{ms:2700,di:'¿Un regalo?',son:'rasca',props:[caja,tapa]}},
 hoyo(c,p){const suelo_=c.y+c.h/2,w=c.h*1.35,h=prop('<ellipse cx="60" cy="14" rx="58" ry="13" fill="#3a2a5c"/><ellipse cx="60" cy="15" rx="49" ry="9" fill="#05040a"/>',c.x,suelo_-4,120,28,44);h.style.width=w+'px';h.style.left=(c.x-w/2)+'px';
  mueve_(h,[{transform:'scale(0)',offset:0},{transform:'scale(1.15)',offset:.18},{transform:'scale(1)',offset:.8},{transform:'scale(0)',offset:1}],2300);
  mueve_(p,[{transform:'none',clipPath:'inset(-60% -20% 0% -20%)',offset:0},{transform:'translateY(-4px)',clipPath:'inset(-60% -20% 0% -20%)',offset:.34},{transform:'translateY(-44px) rotate(-6deg)',clipPath:'inset(-60% -20% -40% -20%)',offset:.48},{transform:'translateY(0px)',clipPath:'inset(-60% -20% 0% -20%)',offset:.56},{transform:'translateY(100%) scale(.85,1.1)',clipPath:'inset(-60% -20% 100% -20%)',offset:.74},{transform:'translateY(100%)',clipPath:'inset(-60% -20% 100% -20%)',opacity:0,offset:1}],2300);
  return{ms:2300,di:'¿Y ese hoyo?',son:'cae',props:[h]}}
};
// se reparten como baraja: salen todas antes de repetir
function siguienteSalida(){let m=lee('salidas',[]).filter(n=>SALIDAS[n]);if(!m.length){const u=lee('salida',null);m=Object.keys(SALIDAS).sort(()=>Math.random()-.5);if(m[0]===u)m.push(m.shift())}const n=m.shift();guarda_('salidas',m);guarda_('salida',n);return n}
function seVa(){const fin=()=>{fuera=true;P.yendo=false;guarda_('oculto',true);FX.classList.remove('yendose');FX.hidden=true};
 finJuego();para();turno++;if(P.casa){P.casa=false;P.y-=4}
 if(P.escondido||matchMedia('(prefers-reduced-motion:reduce)').matches)return fin();
 P.yendo=true;FX.classList.add('yendose');const h=alto(),c={x:P.x,y:P.y-h/2,h},r=SALIDAS[siguienteSalida()](c,CUERPO);di(r.di,1400);son(r.son);
 setTimeout(()=>{puf(c.x,r.props.length?c.y:P.y,true)},r.ms*.93);
 setTimeout(()=>{fin();r.props.forEach(e=>e.remove());CUERPO.getAnimations().forEach(a=>a.effect.getKeyframes&&!a.animationName&&!a.transitionProperty&&a.cancel())},r.ms)}

/* ---------- objetos ---------- */
function dibuja(tipo){const[w,h,,d]=COSAS[tipo],e=nuevo('div','',`<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${d}</svg>`);e.className='fx-cosa '+tipo;document.body.append(e);return e}
function coloca(b){const[w,h]=COSAS[b.tipo],k=ESC()*(TAM[b.tipo]||1);b.ancho=w*k;b.alto=h*k;b.el.style.cssText=`width:${w*k}px;height:${h*k}px;transform:translate(${b.x-w*k/2}px,${b.y-h*k}px) rotate(${b.giro||0}deg)`}
/* puf: humo, anillo y chispas al aparecer o irse */
function puf(x,y,chico){if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;
 const caja=nuevo('div','','');caja.className='fx-puf';caja.style.left=x+'px';caja.style.top=y+'px';document.body.append(caja);const k=chico?.85:1.25;
 const pieza=(cls,cuadros,ms,espera=0)=>{const i=document.createElement('i');i.className=cls;caja.append(i);const[de,a]=cuadros;i.animate([de,{...a,opacity:.95,offset:.55},{...a,opacity:0}],{duration:ms*1.35,delay:espera,easing:'cubic-bezier(.2,.6,.35,1)',fill:'both'});return i};
 pieza('destello',[{transform:'scale(.2)',opacity:1},{transform:`scale(${2.2*k})`,opacity:0}],340);
 pieza('anillo',[{transform:'scale(.2)',opacity:1},{transform:`scale(${3.4*k})`,opacity:0}],520,60);
 for(let n=0;n<9;n++){const a=n/9*6.283+Math.random()*.5,d=(38+Math.random()*30)*k;pieza('humo',[{transform:'translate(0,0) scale(.3)',opacity:.95},{transform:`translate(${Math.cos(a)*d}px,${Math.sin(a)*d*.8-12}px) scale(${(1+Math.random()*.8)*k})`,opacity:0}],620+Math.random()*250)}
 for(let n=0;n<12;n++){const a=Math.random()*6.283,d=(60+Math.random()*55)*k;pieza('chispa',[{transform:'translate(0,0) rotate(0deg) scale(1)',opacity:1},{transform:`translate(${Math.cos(a)*d}px,${Math.sin(a)*d+34}px) rotate(${Math.random()*540}deg) scale(.2)`,opacity:0}],700+Math.random()*300,40).style.background=['#ffd54a','#ff4d8d','#8f7bff','#4de0ff','#fff'][n%5]}
 son('puf');setTimeout(()=>caja.remove(),1800)}
function nace(b){puf(b.x,b.y-b.alto/2);b.el.querySelector('svg').animate([{transform:'scale(0) rotate(-25deg)'},{transform:'scale(1.3,.8) rotate(8deg)',offset:.55},{transform:'scale(.9,1.12) rotate(-3deg)',offset:.78},{transform:'none'}],{duration:520,delay:80,easing:'ease-out',fill:'backwards'})}
function ponCosa(tipo,x,y){const b={tipo,x,y,vx:0,vy:0,el:dibuja(tipo),on:undefined};cosas.push(b);coloca(b);let ag=null,h=[];
 b.el.title='Arrástralo o lánzalo. Doble clic para recogerlo';
 b.el.onpointerdown=e=>{ag={dx:e.clientX-b.x,dy:e.clientY-b.y,movido:false,t:0};h=[];b.el.setPointerCapture(e.pointerId);activo()};
 b.el.onpointermove=e=>{if(!ag)return;ag.movido=true;b.arrastrado=true;suelta(b);const x=e.clientX-ag.dx,y=e.clientY-ag.dy,dx=x-b.x,dy=y-b.y;b.x=x;b.y=y;ag.t=performance.now();h.push([dx,dy]);if(h.length>4)h.shift();
  if(P.on===b.el&&!P.arrastrado){P.x+=dx;P.y+=dy}coloca(b)};
 b.el.onpointerup=()=>{if(!ag)return;const m=ag.movido,t=ag.t;ag=null;b.arrastrado=false;if(m){[b.vx,b.vy]=impulso(h,t);if(!juego&&cerca(b))usa(b)}else if(!juego)usa(b)};
 b.el.ondblclick=()=>quitaCosa(b);return b}
function quitaCosa(b){const el=b.el;el.className='fx-cosa yendo';
 el.querySelector('svg').animate([{transform:'none'},{transform:'scale(1.25,.75)',offset:.3},{transform:'scale(.85,1.25) rotate(-12deg)',offset:.55},{transform:'scale(0) rotate(160deg)'}],{duration:380,easing:'ease-in',fill:'forwards'});
 setTimeout(()=>{puf(b.x,b.y-b.alto/2,b.alto<60);el.remove()},300);const i=cosas.indexOf(b);if(i>=0)cosas.splice(i,1);if(b.tipo==='casita'){guarda_('casita',null);sale()}}
const busca=t=>cosas.find(o=>o.tipo===t);
function usa(o){if(fuera)return;turno++;
 if(o.tipo==='hueso')camina(o.x,6,()=>{quitaCosa(o);P.boca='hueso';pon_('sienta',3200);di('¡Mi hueso!');son('come');setTimeout(()=>{P.boca=null;quiere(2,'✦')},3200)});
 else if(o.tipo==='plato')camina(o.x-40,5,()=>{P.dir=1;pon_('come',3200);di('¡Ñam ñam!',2500);son('come');setTimeout(()=>son('come'),1500);setTimeout(()=>{quitaCosa(o);quiere(2,'✦')},3000)});
 else if(o.tipo==='sofa'||o.tipo==='cama'){if(P.on===o.el)return o.tipo==='sofa'?acomoda(o.el):pon_('duerme');irA(o.el)}
 else if(o.tipo==='casita'){if(P.casa){sale();di('¡Ya salgo!')}else camina(o.x,5,()=>entra(o))}}
function saca(tipo){if(tipo==='pelota')return lanzaPelota();let o=busca(tipo);activo();
 if(o&&['casita','cama','sofa'].includes(tipo))return usa(o);
 if(tipo==='casita'){const g=lee('casita',null);o=ponCosa(tipo,g?g.x*innerWidth:90,innerHeight*.4);nace(o)}
 else o=ponCosa(tipo,innerWidth*(.2+Math.random()*.35),innerHeight*.3);
  nace(o);
 if(tipo==='casita')guarda_('casita',{x:o.x/innerWidth});
 else if(tipo!=='sofa')setTimeout(()=>cosas.includes(o)&&usa(o),900);
 else{di('¡Un sofá!');setTimeout(()=>cosas.includes(o)&&!juego&&usa(o),2500)}}
function lanzaPelota(){if(pelota){pelota.el.remove();pelota=null}P.boca=null;activo();
 pelota={tipo:'pelota',el:dibuja('pelota'),x:P.x,y:P.y-alto()*.7,vx:(P.x<innerWidth/2?1:-1)*(7+Math.random()*7),vy:-15,on:undefined,giro:0,t:performance.now()};di('¡La pelota!')}

/* ---------- minijuegos ---------- */
// solo se redibuja si cambia: si no, el botón «Salir» no se puede pulsar
const marcador=h=>{h=h||'';MARCADOR.hidden=!h;if(MARCADOR._h!==h){MARCADOR._h=h;MARCADOR.innerHTML=h}};
const SALIR=' <button type="button">Salir</button>';
function finJuego(texto){if(!juego)return;juego.fin?.();juego=null;para();pon_('quieto');marcador(texto?`<b>${texto}</b>`:'');if(texto)setTimeout(()=>{if(!juego)marcador('')},3200)}
MARCADOR.onclick=e=>{if(e.target.closest('button'))finJuego()};
function lluvia(){finJuego();const caen=[];let puntos=0,queda=30,t=0,sig=0;
 juego={cuadro(ms){t+=ms;sig-=ms;queda-=ms/1000;
   if(P.on===null){const d=cursor.x-P.x;P.x+=Math.max(-.9*ms,Math.min(.9*ms,d));if(Math.abs(d)>4)P.dir=Math.sign(d);P.est=Math.abs(d)>10?'corre':'quieto'}else suelta(P);
   if(sig<0){sig=520;const e=dibuja('hueso');e.classList.add('cae');caen.push({el:e,x:40+Math.random()*(innerWidth-80),y:40,v:.18+Math.random()*.16+t/160000})}
   for(let i=caen.length-1;i>=0;i--){const h=caen[i];h.y+=h.v*ms;h.el.style.cssText=`width:46px;height:22px;transform:translate(${h.x-23}px,${h.y}px) rotate(${h.y}deg)`;
    const toca=Math.abs(h.x-P.x)<ancho()*.5&&h.y>P.y-alto()&&h.y<P.y-10;if(toca){puntos++;son('punto');vuela('+1',h.x,h.y,1)}if(toca||h.y>innerHeight){h.el.remove();caen.splice(i,1)}}
   marcador(`${mini('hueso')} <b>${puntos}</b> · ${Math.ceil(queda)} s · récord ${lee('record',0)}`+SALIR);
   if(queda<=0){const r=puntos>lee('record',0);if(r)guarda_('record',puntos);finJuego(r?`¡Récord nuevo: ${puntos}!`:`Atrapaste ${puntos} huesos`);quiere(3)}},
  fin(){caen.forEach(h=>h.el.remove())}};
 di('Muéveme con el cursor',2500)}
function escondite(){finJuego();para();const cajas=[],cual=Math.floor(Math.random()*3),cx=innerWidth/2-(innerWidth>1100?200:0);P.escondido=true;
 const yo=juego={cuadro(){marcador('¿En qué caja se escondió Foxy?'+SALIR)},fin(){cajas.forEach(b=>b.remove());P.escondido=false}};
 [-1,0,1].forEach((k,i)=>{const b=nuevo('button','',ICO.caja);b.type='button';b.className='fx-caja';b.style.left=cx+k*110+'px';b.setAttribute('aria-label','Caja '+(i+1));document.body.append(b);cajas.push(b);
  b.onclick=()=>{if(juego!==yo||yo.listo)return;if(i===cual){yo.listo=true;P.escondido=false;P.x=cx+k*110;P.on=undefined;P.meta=null;P.y=innerHeight-90;P.vy=-14;P.vx=0;pon_('salta');guau();quiere(2);setTimeout(()=>juego===yo&&finJuego('¡Me encontraste!'),1400)}else{b.innerHTML=ICO.x;son('no')}}})}
async function respira(){finJuego();para();const yo=juego={cuadro(){},fin(){delete FX.dataset.aire}};
 for(let i=0;i<5&&juego===yo;i++)for(const[t,ms,c]of[['Inhala…',4000,'inhala'],['Sostén…',2000,'sosten'],['Suelta el aire…',5000,'exhala']]){if(juego!==yo)return;FX.dataset.aire=c;marcador(`${ICO.respirar} <b>${t}</b>`+SALIR);pon_('sienta');await new Promise(r=>setTimeout(r,ms))}
 if(juego===yo){finJuego('Muy bien');quiere(2)}}
const tecla=new Set(),MAPA={ArrowLeft:'i',a:'i',ArrowRight:'d',d:'d'};
function manejar(){if(teclas)return finJuego();finJuego();para();pon_('quieto');teclas=true;juego={cuadro(){marcador('← → para correr · ↑ o espacio para saltar'+SALIR)},fin(){teclas=false;tecla.clear()}}}

/* ---------- menú de arriba ---------- */
const GRUPOS=[['Cosas','Arrástralas a la pantalla',[['casita','Casita'],['sofa','Sofá'],['cama','Cama'],['hueso','Hueso'],['plato','Comida'],['pelota','Pelota']]],
 ['Juegos','',[['lluvia','Lluvia de huesos'],['escondite','Escondite'],['teclas','Manejarlo'],['respirar','Respirar']]],
 ['Trucos','',[['ven','¡Ven!'],['sienta','Sentado'],['pata','Pata'],['salta','Salta'],['rueda','Rueda'],['dormir','Dormir'],['ladra','Ladra'],['estornudo','Estornudo'],['bostezo','Bostezo'],['rasca','Rascarse'],['sacude','Sacudirse'],['estira','Estirarse']]]];
function pintaMenu(){MENU.innerHTML=`<header><b>Foxy</b><small id="fx-amor">❤ ${amor}</small></header>`+GRUPOS.map(([n,nota,l])=>`<h4>${n}<em>${nota}</em></h4><div class="${n==='Cosas'?'cosas':''}">${l.map(([k,t])=>`<button type="button" data-fx="${k}" class="${k==='teclas'&&teclas?'si':''}">${icono(k)}<span>${t}</span></button>`).join('')}</div>`).join('')
 +`<footer><button type="button" data-fx="sonido">${sonido?ICO.sonido:ICO.mudo}<span>Sonido</span></button><button type="button" data-fx="recoger">${ICO.recoger}<span>Recoger</span></button><button type="button" data-fx="guardar">${ICO.guardar}<span>${fuera?'Sacar':'Guardar'}</span></button></footer>`}
/* mantener pulsado y mover: la cosa sale del menú pegada al cursor y se suelta donde quieras */
const cerca=b=>!fuera&&!P.casa&&Math.hypot(b.x-P.x,(b.y-(b.alto||26)/2)-(P.y-alto()/2))<Math.max(90,(b.ancho||26)*.6);
let tirando=false;
MENU.addEventListener('pointerdown',e=>{const bt=e.target.closest('[data-fx]');const tipo=bt&&bt.dataset.fx;if(!COSAS[tipo]||e.button)return;e.preventDefault();
 const x0=e.clientX,y0=e.clientY;let b=null,h=[],t=0;
 const mueve=ev=>{if(!b){if(Math.hypot(ev.clientX-x0,ev.clientY-y0)<7)return;tirando=true;abre(false);activo();finJuego();if(fuera){fuera=false;guarda_('oculto',false)}
    if(tipo==='pelota'){if(pelota){pelota.el.remove();pelota=null}b={tipo,el:dibuja(tipo),x:ev.clientX,y:ev.clientY,vx:0,vy:0,on:undefined,giro:0,arrastrado:true,t:performance.now()}}
    else{const vieja=busca(tipo);if(vieja&&['casita','sofa','cama'].includes(tipo))quitaCosa(vieja);b=ponCosa(tipo,ev.clientX,ev.clientY);b.arrastrado=true;nace(b)}
    b.el.classList.add('en-mano');di('¿Para mí?')}
   const nx=ev.clientX,ny=ev.clientY+(b.alto||26)/2;t=performance.now();h.push([nx-b.x,ny-b.y]);if(h.length>4)h.shift();b.x=nx;b.y=ny;coloca(b)};
 const fin=()=>{removeEventListener('pointermove',mueve);removeEventListener('pointerup',fin);removeEventListener('pointercancel',fin);if(!b)return;setTimeout(()=>tirando=false,50);
  b.arrastrado=false;b.el.classList.remove('en-mano');[b.vx,b.vy]=impulso(h,t);
  if(tipo==='pelota'){b.t=performance.now();pelota=b;P.boca=null;return}
  if(tipo==='casita')guarda_('casita',{x:b.x/innerWidth});
  if(cerca(b))usa(b);else setTimeout(()=>cosas.includes(b)&&!juego&&!b.arrastrado&&tipo!=='casita'&&usa(b),tipo==='sofa'||tipo==='cama'?2600:900)};
 addEventListener('pointermove',mueve);addEventListener('pointerup',fin);addEventListener('pointercancel',fin)});
const abre=si=>{MENU.hidden=!si;BOTON.setAttribute('aria-expanded',si);if(si){pintaMenu();const r=BOTON.getBoundingClientRect();MENU.style.top=Math.max(8,r.bottom+10)+'px';MENU.style.left=Math.max(8,Math.min(innerWidth-MENU.offsetWidth-8,r.right-MENU.offsetWidth))+'px'}};
BOTON.onclick=()=>abre(MENU.hidden);
MENU.onclick=e=>{e.stopPropagation();const b=e.target.closest('[data-fx]');if(!b)return;const q=b.dataset.fx;
 if(tirando)return;
 if(P.yendo)return;
 if(q==='sonido'){sonido=!sonido;guarda_('voz',sonido);if(sonido)son('ladra');return pintaMenu()}
 if(q==='guardar'){abre(false);if(!fuera)return seVa();fuera=false;guarda_('oculto',false);finJuego();P.x=innerWidth*.2;P.y=Math.max(160,innerHeight*.35);suelta(P);pon_('salta');puf(P.x,P.y-alto()/2);son('salta');return}
 if(q==='recoger'){finJuego();[...cosas].forEach((c,i)=>setTimeout(()=>cosas.includes(c)&&quitaCosa(c),i*130));if(pelota){const r=pelota.el.getBoundingClientRect();puf(r.x+r.width/2,r.y+r.height/2,true);pelota.el.remove();pelota=null}return abre(false)}
 abre(false);if(fuera){fuera=false;guarda_('oculto',false)}activo();
 if(COSAS[q]){if(q!=='casita')sale();return void saca(q)}
 if(q==='teclas'){sale();return manejar()}
 finJuego();para();if(['lluvia','escondite','respirar','salta','dormir','ven','rueda'].includes(q))sale();
 if(GESTOS[q])return gesto(q);
 if(q==='lluvia')lluvia();else if(q==='escondite')escondite();else if(q==='respirar')respira();
 else if(q==='salta'){if(P.on!==undefined){brinca(P.x,P.y,P.on);P.vy=-17}}
 else if(q==='dormir'){const cosa=busca('sofa')||busca('cama');cosa?usa(cosa):pon_('duerme');di('zzz…')}
 else if(q==='ven')camina(cursor.x,7,()=>gesto('feliz'))};
addEventListener('pointerdown',e=>{if(!MENU.hidden&&!MENU.contains(e.target)&&!BOTON.contains(e.target))abre(false)});
addEventListener('keydown',e=>{if(e.key==='Escape'){abre(false);finJuego();return}if(!teclas||/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))return;const k=MAPA[e.key];
 if(k){e.preventDefault();tecla.add(k)}else if(e.code==='Space'||e.key==='ArrowUp'){e.preventDefault();if(P.on!==undefined){P.on=undefined;P.meta=undefined;P.vy=-17;P.vx=0;pon_('salta');son('salta')}}});
addEventListener('keyup',e=>tecla.delete(MAPA[e.key]));

/* ---------- tocarlo, arrastrarlo y lanzarlo ---------- */
let ag=null,frote=0,antesX=0;
CUERPO.onpointerdown=e=>{if(e.button||juego)return;ag={dx:e.clientX-P.x,dy:e.clientY-P.y,x:e.clientX,y:e.clientY,movido:false,h:[]};CUERPO.setPointerCapture(e.pointerId);activo()};
CUERPO.onpointermove=e=>{if(ag){if(!ag.movido&&Math.hypot(e.clientX-ag.x,e.clientY-ag.y)<7)return;if(!ag.movido){ag.movido=true;P.arrastrado=true;para();P.casa=false;turno++;suelta(P);P.luego=null;di('¡Wiii!')}
   const x=Math.max(ancho()/2,Math.min(innerWidth-ancho()/2,e.clientX-ag.dx)),y=Math.max(alto(),Math.min(suelo(),e.clientY-ag.dy));ag.t=performance.now();ag.h.push([x-P.x,y-P.y]);if(ag.h.length>4)ag.h.shift();if(x!==P.x)P.dir=Math.sign(x-P.x);P.x=x;P.y=y;pon_('cuelga');return}
 frote+=Math.abs(e.clientX-antesX);antesX=e.clientX;if(frote>380&&!juego){frote=0;para();pon_('mimo',1900);son('feliz');quiere(1)}};
CUERPO.onpointerleave=()=>frote=0;
CUERPO.onpointerup=()=>{if(!ag)return;const a=ag;ag=null;P.arrastrado=false;
 if(!a.movido){para();if(P.casa){P.dir=1;pon_('feliz',1800);di('¡Hola!');son('ladra');quiere(1);return}gesto('feliz',true);guau();quiere(1);ruedaAbre();return}
 const casa=busca('casita');if(casa&&Math.hypot(casa.x-P.x,casa.y-P.y)<90)return usa(casa);
 [P.vx,P.vy]=impulso(a.h,a.t);pon_('salta');if(Math.hypot(P.vx,P.vy)>12){di('¡Vuelooo!');son('vuelo')}};
CUERPO.onpointercancel=()=>{ag=null;P.arrastrado=false};
CUERPO.onkeydown=e=>{if(e.key==='Enter'){para();guau()}};
addEventListener('pointermove',e=>{cursor={x:e.clientX,y:e.clientY};if(fuera||P.est==='duerme')return;const dx=e.clientX-P.x,dy=e.clientY-(P.y-alto()*.6),d=Math.hypot(dx,dy)||1;FX.style.setProperty('--ox',(dx/d*3.4*P.dir).toFixed(1)+'px');FX.style.setProperty('--oy',(dy/d*3).toFixed(1)+'px')},{passive:true});

/* ---------- lo que hace solo ---------- */
function piensa(ahora){if(P.casa){if(!P.hasta&&!ag&&!juego)enCasa();return}
 if(P.est==='duerme'&&!P.casa&&Math.random()<.8)son('ronquido');
 if(juego||ag||P.tx!==null||pelota||P.hasta||P.est==='duerme'||P.on===undefined||!MENU.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 if(ahora-ultimo>120000){const casa=busca('sofa')||busca('cama')||busca('casita');return casa?usa(casa):pon_('duerme')}
 const q=Math.random(),azar=()=>gesto(['bostezo','estornudo','rasca','sacude','estira'][Math.floor(Math.random()*5)]);
 if(q<.26){const r=P.on?.getBoundingClientRect();camina(r?r.left+40+Math.random()*(r.width-80):P.x+(Math.random()-.5)*innerWidth*.5,2.2)}
 else if(q<.38){const l=superficies().filter(e=>e!==P.on&&P.y-cima(e,e.getBoundingClientRect())<330&&!e.matches('header,#lado'));if(l.length)irA(l[Math.floor(Math.random()*l.length)])}
 else if(q<.45&&P.on){brinca(P.x+(Math.random()<.5?-160:160),suelo(),null)}
 else if(q<.56)pon_('sienta',4500);else if(q<.64)pon_('feliz',2000);else if(q<.82)azar()}

/* ---------- cada fotograma ---------- */
let antes=performance.now(),clase='';
function cuadro(ahora){requestAnimationFrame(cuadro);if(document.body.classList.contains('en-cine')){antes=ahora;return}const ms=Math.min(50,ahora-antes),dt=ms/16.7;antes=ahora;
 if(!BOTON.isConnected){const h=document.querySelector('#raiz header,#raiz .foxy-sitio');if(h)h.append(BOTON)}
 cosas.forEach(b=>{fisica(b,dt,.3,(g,q)=>g>5&&son('bote'));coloca(b)});
 FX.hidden=fuera||P.escondido;if(fuera||P.yendo)return;
 if(P.hasta&&ahora>P.hasta){P.hasta=0;P.est='quieto'}
 P.ancho=ancho()*.7;P.alto=alto();
 if(P.casa&&!ag){const c=busca('casita');if(c){P.x=c.x;P.y=c.y-1;P.on=null;if(c.arrastrado)ultimo=ahora}else sale()}
 else fisica(P,dt,.45,aterriza);
 if(!ag&&P.on?.matches?.('.fx-cosa.sofa,.fx-cosa.cama')&&!['camina','corre','salta'].includes(P.est)){const r=P.on.getBoundingClientRect();P.x+=(r.left+r.width/2-P.x)*Math.min(1,.2*dt)}
 if(P.on===undefined&&!P.casa&&!ag&&P.est!=='salta')pon_('salta');
 if(P.est==='salta'&&P.on!==undefined&&!ag)pon_('quieto');
 if(teclas&&!ag){const v=(tecla.has('d')?1:0)-(tecla.has('i')?1:0);if(v){P.x=Math.max(ancho()/2,Math.min(innerWidth-ancho()/2,P.x+v*7*dt));P.dir=v;if(P.on!==undefined)P.est='corre'}else if(P.est==='corre')P.est='quieto'}
 if(P.tx!==null&&P.on!==undefined&&!ag){const d=P.tx-P.x,v=P.vel*dt;if(Math.abs(d)>2)P.dir=Math.sign(d);
  if(Math.abs(d)<=v){P.x=P.tx;const al=P.al;para();P.est='quieto';al?.()}else{P.x+=Math.sign(d)*v;P.est='corre'}}
 if(pelota){const b=pelota;fisica(b,dt,.68,(g)=>son('bote'));b.giro+=b.vx*3;
  if(b.on!==undefined){b.vx*=.9}coloca(b);
  if(!ag&&P.on!==undefined&&!juego){if(Math.hypot(b.x-P.x,(b.y-13)-(P.y-alto()*.4))<ancho()*.5&&ahora-b.t>600){b.el.remove();pelota=null;P.boca='pelota';son('punto');const c=cursor.x;camina(c,6,()=>{P.boca=null;gesto('feliz',true);guau();quiere(2)})}
   else if(b.on!==undefined&&b.on&&b.on!==P.on&&P.tx===null)irA(b.on);else{P.tx=b.x;P.vel=7;P.al=null}}}
 juego?.cuadro(ms);
 if(juego||pelota||ag)ultimo=ahora;
 cerebro+=ms;if(cerebro>3200){cerebro=0;piensa(ahora)}
 const c=P.est+(P.dir>0?' derecha':'')+(P.boca?' con-'+P.boca:'')+(P.casa?' encasa':'');if(c!==clase){clase=c;FX.className=c}
 const k=P.casa?puerta()*1.4/ancho():1,w=ancho()*k,h=alto()*k,asoma=!P.casa&&document.querySelector('.w-vnc')&&!juego&&P.on===null&&(P.est==='quieto'||P.est==='duerme')&&!FX.matches(':hover')?h*.45:0;
 FX.style.width=w+'px';FX.style.height=h+'px';FX.style.transform=`translate(${P.x-w/2}px,${P.y-h+asoma}px)`}
const g=lee('casita',null);if(g&&!fuera)ponCosa('casita',g.x*innerWidth,innerHeight-3);
requestAnimationFrame(cuadro);
// parpadeo: de vez en cuando, a veces doble
function parpadea(doble){FX.setAttribute('data-blink','');setTimeout(()=>{FX.removeAttribute('data-blink');if(doble)setTimeout(()=>parpadea(false),140)},120);if(doble!==false)setTimeout(()=>parpadea(Math.random()<.2||undefined),2400+Math.random()*3600)}
setTimeout(()=>parpadea(),2000);
/* ====== Foxy con vida: necesidades, niveles, rueda de acciones y menú nuevo ====== */
const TOPE=v=>Math.max(0,Math.min(100,v));
let vida=lee('vida',null)||{comida:80,energia:90,diversion:70,t:Date.now()};
// lo que baja por hora; con la página cerrada también pasa el tiempo (con un mínimo para no encontrarlo fatal)
function pasaTiempo(){const ahora=Date.now(),h=Math.min(48,(ahora-vida.t)/3600000);vida.t=ahora;
 vida.comida=Math.max(8,TOPE(vida.comida-h*7));vida.diversion=Math.max(8,TOPE(vida.diversion-h*9));vida.energia=TOPE(vida.energia+(P.est==='duerme'?h*600:-h*5));guarda_('vida',vida)}
const da=(k,n)=>{pasaTiempo();vida[k]=TOPE(vida[k]+n);guarda_('vida',vida);barras()};
const TITULOS=['Cachorro','Compañero','Explorador','Guardián','Estrella','Héroe','Leyenda','Mito de Stormz'];
const nivel=()=>{const n=Math.floor(Math.sqrt(amor/6))+1;return{n,titulo:TITULOS[Math.min(TITULOS.length-1,Math.floor((n-1)/2))],pct:Math.round((amor-6*(n-1)**2)/(6*n**2-6*(n-1)**2)*100)}};
const animo=()=>{const m=Math.min(vida.comida,vida.energia,vida.diversion);return P.est==='duerme'?['😴','Soñando con huesos']:m<25?vida.comida===m?['🍖','Tiene hambre']:vida.energia===m?['🥱','Está cansado']:['🥺','Quiere jugar']:m<60?['🙂','Tranquilo']:['🤩','¡Feliz de verte!']};
function barras(){if(MENU.hidden)return;const nv=nivel(),[cara,dice]=animo();
 for(const k of['comida','energia','diversion']){const b=MENU.querySelector(`[data-barra=${k}]`);if(b){b.style.setProperty('--v',Math.round(vida[k])+'%');b.querySelector('em').textContent=Math.round(vida[k])}}
 const q=(s,v)=>{const e=MENU.querySelector(s);if(e&&e.textContent!==v)e.textContent=v};q('.fx-cara',cara);q('.fx-dice',dice);q('.fx-niv',`Nivel ${nv.n} · ${nv.titulo}`);q('#fx-amor','❤ '+amor);
 MENU.querySelector('.fx-xp i')?.style.setProperty('width',nv.pct+'%')}
const quiereBase=quiere;
quiere=(n,e)=>{const antes_=nivel().n;quiereBase(n,e);da('diversion',n*7);const nv=nivel();if(nv.n>antes_){di(`¡Nivel ${nv.n}! Ya soy ${nv.titulo}`,3200);vuela('⭐',P.x,P.y-alto(),10);son('feliz')}barras()};
const usaBase=usa;
usa=function(o){if(o.tipo==='plato')setTimeout(()=>da('comida',55),3000);else if(o.tipo==='hueso')setTimeout(()=>da('comida',22),3000);return usaBase(o)};

let pestana='mimos';
const MIMOS=[['mimo','🤚','Acariciar'],['plato','🍖','Darle de comer'],['pelota','🎾','Lanzar pelota'],['truco','✨','Truco sorpresa'],['dormir','🌙','A dormir'],['ven','📣','¡Ven!']];
pintaMenu=function(){pasaTiempo();const nv=nivel(),[cara,dice]=animo();
 const boton=([k,i,t_])=>`<button type="button" data-${COSAS[k]?'fx':'mimo'}="${k}" class="fx-ficha"><b>${i}</b><span>${t_}</span></button>`;
 const cosa=([k,t_])=>`<button type="button" data-fx="${k}" class="fx-ficha ${k==='teclas'&&teclas?'si':''}">${icono(k)}<span>${t_}</span></button>`;
 const PEST={mimos:['Mimos',MIMOS.map(boton)],juegos:['Juegos',GRUPOS[1][2].map(cosa)],trucos:['Trucos',GRUPOS[2][2].map(cosa)],cosas:['Cosas',GRUPOS[0][2].map(cosa)]};
 MENU.innerHTML=`<header class="fx-hero"><div class="fx-retrato">${SVG.replace('<svg ','<svg class="mini" ')}<i class="fx-cara">${cara}</i></div><div class="fx-datos"><b>Foxy <small id="fx-amor">❤ ${amor}</small></b><span class="fx-niv">Nivel ${nv.n} · ${nv.titulo}</span><u class="fx-xp"><i style="width:${nv.pct}%"></i></u><span class="fx-dice">${dice}</span></div></header>
 <section class="fx-vida">${[['comida','🍖','Comida','#ffa24d'],['energia','⚡','Energía','#4fd8ff'],['diversion','🎈','Diversión','#ff5fa2']].map(([k,i,t_,c])=>`<p data-barra="${k}" style="--c:${c};--v:${Math.round(vida[k])}%"><span>${i} ${t_}</span><u></u><em>${Math.round(vida[k])}</em></p>`).join('')}</section>
 <nav class="fx-pest">${Object.entries(PEST).map(([k,[n]])=>`<button type="button" data-pestana="${k}" class="${k===pestana?'si':''}">${n}</button>`).join('')}</nav>
 <div class="fx-rejilla ${pestana==='cosas'?'cosas':''}">${PEST[pestana][1].map((h,i)=>h.replace('<button ',`<button style="--i:${i}" `)).join('')}</div>${pestana==='cosas'?'<small class="fx-pista">Arrástralas y suéltalas donde quieras</small>':''}
 <footer><button type="button" data-fx="sonido">${sonido?ICO.sonido:ICO.mudo}<span>Sonido</span></button><button type="button" data-fx="recoger">${ICO.recoger}<span>Recoger</span></button><button type="button" data-fx="guardar">${ICO.guardar}<span>${fuera?'Sacar':'Guardar'}</span></button></footer>`};

function mimo(q){activo();if(fuera){fuera=false;guarda_('oculto',false)}
 if(q==='mimo'){sale();para();finJuego();pon_('mimo',2400);son('feliz');quiere(2);di('Más, más…',2000)}
 else if(q==='plato')saca('plato');
 else if(q==='pelota'){sale();lanzaPelota();da('energia',-6)}
 else if(q==='truco'){sale();para();const r=['rueda','pata','sienta','estira','sacude'][Math.floor(Math.random()*5)];gesto(r);if(P.on!==undefined&&r==='rueda')vuela('✨',P.x,P.y-alto(),6);quiere(1)}
 else if(q==='dormir'){sale();finJuego();para();const c=busca('sofa')||busca('cama');c?usa(c):pon_('duerme');di('zzz…')}
 else if(q==='ven'){sale();camina(cursor.x,8,()=>gesto('feliz'))}}
MENU.addEventListener('click',e=>{const p=e.target.closest('[data-pestana]');if(p){pestana=p.dataset.pestana;return pintaMenu()}
 const m=e.target.closest('[data-mimo]');if(m){abre(false);mimo(m.dataset.mimo)}});

/* rueda de acciones alrededor de Foxy al tocarlo */
let rueda=null,ruedaT=0;
const ruedaCierra=()=>{clearTimeout(ruedaT);if(!rueda)return;const r=rueda;rueda=null;r.classList.add('sale');setTimeout(()=>r.remove(),220)};
function ruedaAbre(){if(rueda)return ruedaCierra();if(juego||fuera)return;pasaTiempo();
 const lista=[['mimo','🤚','Acariciar'],['plato','🍖','Comer'],['pelota','🎾','Pelota'],['truco','✨','Truco'],['dormir','🌙','Dormir'],['menu','☰','Más']];
 const radio=Math.max(78,alto()*.82),cx=Math.max(radio*1.25+34,Math.min(innerWidth-radio*1.25-34,P.x)),cy=Math.max(radio+34,Math.min(innerHeight-40,P.y-alto()*.5));
 // si Foxy está pegado al suelo, el abanico se abre solo hacia arriba
 const abajo=cy+radio*.6>innerHeight-30,desde=abajo?180:-90,paso=abajo?180/(lista.length-1):360/lista.length;
 rueda=nuevo('div','',lista.map(([k,i,t_],n)=>{const a=(desde+n*paso)*Math.PI/180;return`<button type="button" data-rueda="${k}" style="--x:${(Math.cos(a)*radio*(abajo?1.25:1)).toFixed(0)}px;--y:${(Math.sin(a)*radio*(abajo?1.15:1)).toFixed(0)}px;--i:${n}" aria-label="${t_}"><b>${i}</b><span>${t_}</span></button>`}).join(''));
 rueda.className='fx-rueda';rueda.style.left=cx+'px';rueda.style.top=cy+'px';document.body.append(rueda);
 rueda.onclick=e=>{e.stopPropagation();const b=e.target.closest('[data-rueda]');if(!b)return;const q=b.dataset.rueda;ruedaCierra();q==='menu'?abre(true):mimo(q)};
 ruedaT=setTimeout(ruedaCierra,9000);rueda.onpointerenter=()=>clearTimeout(ruedaT);rueda.onpointerleave=()=>ruedaT=setTimeout(ruedaCierra,3000);
 rueda.addEventListener('pointerover',()=>clearTimeout(ruedaT))}
addEventListener('pointerdown',e=>{if(rueda&&!rueda.contains(e.target)&&!CUERPO.contains(e.target))ruedaCierra()});
addEventListener('keydown',e=>{if(e.key==='Escape')ruedaCierra()});
CUERPO.ondblclick=()=>{ruedaCierra();para();gesto('rueda');vuela('✨',P.x,P.y-alto(),8);quiere(1)};

/* pide lo que le falta, sin ser pesado */
setInterval(()=>{pasaTiempo();barras();if(fuera||juego||P.casa||P.est==='duerme'||document.hidden||!MENU.hidden)return;
 const m=Math.min(vida.comida,vida.diversion);if(m<30&&Math.random()<.35)di(vida.comida===m?'🍖 Tengo hambre…':'🎾 ¿Jugamos?',2600)},20000);
setTimeout(()=>{if(fuera)return;const h=new Date().getHours();di(h<12?'¡Buenos días! ☀️':h<19?'¡Hola! 👋':'¡Buenas noches! 🌙',2600)},2500);
})();
