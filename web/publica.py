#!/usr/bin/env python3
"""Arma la web real a partir de la maqueta."""
AQUI = '/srv/stormz/disenos/web-real/'
h = open('/srv/stormz/disenos/maqueta.html', encoding='utf-8').read()
css = open(AQUI + 'estilos.css', encoding='utf-8').read() + open(AQUI + 'agenda.css', encoding='utf-8').read() + open(AQUI + 'actividad.css', encoding='utf-8').read() + open(AQUI + 'categorias.css', encoding='utf-8').read() + open(AQUI + 'gym.css', encoding='utf-8').read() + open(AQUI + 'notis.css', encoding='utf-8').read()
i = h.rindex('</style>')
h = h[:i] + css + h[i:]
# si toca cinemática, la pantalla se cubre antes de pintar nada (con salida de emergencia a los 9 s)
previa = "<script>try{if(location.hash!=='#/agenda'&&location.hash!=='#/gym'&&!localStorage.getItem('stz-sin-intro')&&(/[?&]cine=1/.test(location.search)||(!/Electron/.test(navigator.userAgent)&&!sessionStorage.getItem('stz-cine')))){var d=document.documentElement;d.classList.add('pre-cine');setTimeout(function(){d.classList.remove('pre-cine')},9000)}}catch(e){}</script>"
p = h.index('<style')
h = h[:p] + previa + h[p:]
corte = h.rindex('/* ---------- arranque')
h = h[:corte] + open(AQUI + 'actividad.js', encoding='utf-8').read() + open(AQUI + 'categorias.js', encoding='utf-8').read() + open(AQUI + 'gym.js', encoding='utf-8').read() + open(AQUI + 'agenda.js', encoding='utf-8').read() + open(AQUI + 'notis.js', encoding='utf-8').read() + open(AQUI + 'real.js', encoding='utf-8').read() + open(AQUI + 'extras.js', encoding='utf-8').read() + open(AQUI + 'lado.js', encoding='utf-8').read() + open(AQUI + 'mc.js', encoding='utf-8').read() + open(AQUI + 'resumen.js', encoding='utf-8').read() + open(AQUI + 'mascota.js', encoding='utf-8').read() + h[corte:]
import os, shutil
from urllib.parse import quote
h = h.replace('__CLAVE_VNC__', quote(open('/home/usuario/.vnc/clave.txt').read().strip(), safe=''))
destino = '/var/www/stormz/index.html'
open(destino, 'w', encoding='utf-8').write(h)
# lleva la clave de la pantalla: solo root y nginx pueden leerlo
shutil.chown(destino, 'root', 'www-data')
os.chmod(destino, 0o640)

# copia de trabajo para el chat «Web» (se escribe sin seguir enlaces: la carpeta es de otro usuario)
import os, pwd
W = '/var/lib/stormz-web/'
if os.path.isdir(W):
    u = pwd.getpwnam('roblox')
    def deja(nombre, datos):
        t = W + '.' + nombre + '.tmp'
        if os.path.lexists(t):
            os.unlink(t)
        with os.fdopen(os.open(t, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o640), 'wb') as f:
            os.fchown(f.fileno(), u.pw_uid, u.pw_gid)
            f.write(datos)
        os.replace(t, W + nombre)
    for n in ('actividad.js', 'actividad.css', 'categorias.js', 'categorias.css', 'gym.js', 'gym.css', 'estilos.css', 'real.js', 'extras.js', 'lado.js', 'mc.js', 'resumen.js', 'mascota.js', 'LEEME.md'):
        deja(n, open(AQUI + n, 'rb').read())
    deja('.prueba.html', open(destino, 'rb').read())
