"""TikTok por la vía oficial (Login Kit + Display API, solo lectura). Las credenciales nunca vuelven al navegador."""
import json
import os
import re
import secrets
import threading
import time
import urllib.error
import urllib.request
from urllib.parse import urlencode

ARCHIVO = '/var/lib/stormz-chat/tiktok.json'
VUELTA = 'https://tu-servidor.example.com/stormz/api/tiktok/vuelta'
API = 'https://open.tiktokapis.com/v2/'
_estado = {'state': '', 'a': 0}
_cache = [0, None]
_candado = threading.RLock()


class Fallo(Exception):
    pass


def leer():
    try:
        with open(ARCHIVO) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def guardar(d):
    with os.fdopen(os.open(ARCHIVO + '.tmp', os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as f:
        json.dump(d, f)
    os.replace(ARCHIVO + '.tmp', ARCHIVO)
    _cache[0] = 0


def pide(ruta, formulario=None, cuerpo=None, token=None):
    cab, datos = {}, None
    if token:
        cab['Authorization'] = 'Bearer ' + token
    if formulario:
        cab['Content-Type'], datos = 'application/x-www-form-urlencoded', urlencode(formulario).encode()
    if cuerpo is not None:
        cab['Content-Type'], datos = 'application/json', json.dumps(cuerpo).encode()
    with urllib.request.urlopen(urllib.request.Request(API + ruta, data=datos, headers=cab), timeout=20) as r:
        return json.load(r)


def prepara(d):
    clave, secreto = str(d.get('client_key') or '').strip(), str(d.get('secreto') or '').strip()
    if not re.match(r'^[A-Za-z0-9]{8,60}$', clave):
        raise Fallo('La Client key son solo letras y números.')
    if not re.match(r'^[A-Za-z0-9_-]{8,120}$', secreto):
        raise Fallo('Falta el Client secret.')
    guardar({'client_key': clave, 'secreto': secreto})
    _estado.update(state=secrets.token_urlsafe(24), a=time.time())
    return {'url': 'https://www.tiktok.com/v2/auth/authorize/?' + urlencode({'client_key': clave, 'scope': 'user.info.basic,user.info.stats,video.list',
            'response_type': 'code', 'redirect_uri': VUELTA, 'state': _estado['state'], 'disable_auto_auth': 1})}


def vuelta(consulta):
    state, codigo = consulta.get('state', [''])[0], consulta.get('code', [''])[0]
    if not _estado['state'] or not secrets.compare_digest(state.encode(), _estado['state'].encode()) or time.time() - _estado['a'] > 900:
        return 'El enlace caducó. Vuelve a pulsar «Conexión oficial» en la web.'
    _estado['state'] = ''
    if not codigo:
        return 'TikTok no dio el permiso. No se conectó nada.'
    with _candado:
        d = leer()
        try:
            r = pide('oauth/token/', formulario={'client_key': d['client_key'], 'client_secret': d['secreto'], 'code': codigo,
                                                 'grant_type': 'authorization_code', 'redirect_uri': VUELTA})
            d['refresh'] = r['refresh_token']
        except (OSError, ValueError, KeyError):
            return 'TikTok no aceptó las credenciales. Revisa que sean las del Sandbox.'
        guardar(d)
    return 'Listo: TikTok quedó conectado.'


def quita(d=None):
    with _candado:
        guardar({})
    return {'ok': True}


def consulta():
    d = leer()
    r = pide('oauth/token/', formulario={'client_key': d['client_key'], 'client_secret': d['secreto'],
                                         'grant_type': 'refresh_token', 'refresh_token': d['refresh']})
    # TikTok cambia el token de renovación en cada uso: se guarda el nuevo antes de seguir
    d['refresh'] = r['refresh_token']
    token = r['access_token']
    guardar(d)
    u = pide('user/info/?fields=display_name,follower_count,likes_count,video_count', token=token)['data']['user']
    salida = {'conectado': True, 'usuario': u.get('display_name', ''), 'seguidores': u.get('follower_count'),
              'gustas': u.get('likes_count'), 'videos': u.get('video_count'), 'ultimos': []}
    try:
        v = pide('video/list/?fields=title,video_description,view_count', cuerpo={'max_count': 5}, token=token)['data']['videos']
        salida['ultimos'] = [{'titulo': (x.get('title') or x.get('video_description') or 'Sin título')[:80], 'vistas': x.get('view_count')} for x in v]
    except (OSError, ValueError, KeyError):
        pass
    return salida


def datos():
    with _candado:
        if not leer().get('refresh'):
            return {'conectado': False, 'vuelta': VUELTA}
        if time.time() - _cache[0] > 600:
            try:
                valor = consulta()
            except urllib.error.HTTPError as e:
                valor = {'conectado': True, 'error': 'TikTok rechazó el acceso. Vuelve a conectar.' if e.code in (400, 401, 403) else f'TikTok respondió {e.code}.'}
            except (OSError, ValueError, KeyError, TypeError):
                valor = {'conectado': True, 'error': 'No pude leer TikTok. Vuelve a conectar y marca todos los permisos.'}
            _cache[1], _cache[0] = valor, time.time()
        return dict(_cache[1], vuelta=VUELTA)
