"""Ingresos de YouTube por la vía oficial (OAuth, solo lectura). Las credenciales nunca vuelven al navegador."""
import json
import os
import re
import secrets
import time
import urllib.error
import urllib.request
from datetime import date, timedelta
from urllib.parse import urlencode

ARCHIVO = '/var/lib/stormz-chat/youtube.json'
VUELTA = 'https://tu-servidor.example.com/stormz/api/youtube/vuelta'
PERMISOS = ' '.join('https://www.googleapis.com/auth/' + p for p in ('youtube.readonly', 'yt-analytics.readonly', 'yt-analytics-monetary.readonly'))
_estado = {'state': '', 'a': 0}
_cache = [0, None]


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


def pide(url, datos=None, token=None):
    cab = {'Authorization': 'Bearer ' + token} if token else {}
    with urllib.request.urlopen(urllib.request.Request(url, data=urlencode(datos).encode() if datos else None, headers=cab), timeout=20) as r:
        return json.load(r)


def prepara(d):
    ident, secreto = str(d.get('client_id') or '').strip(), str(d.get('secreto') or '').strip()
    if not re.match(r'^[\w-]+\.apps\.googleusercontent\.com$', ident):
        raise Fallo('El ID de cliente termina en .apps.googleusercontent.com')
    if not re.match(r'^[\w-]{10,120}$', secreto):
        raise Fallo('Falta el secreto del cliente.')
    guardar({'client_id': ident, 'secreto': secreto})
    _estado.update(state=secrets.token_urlsafe(24), a=time.time())
    return {'url': 'https://accounts.google.com/o/oauth2/v2/auth?' + urlencode({'client_id': ident, 'redirect_uri': VUELTA, 'response_type': 'code',
            'scope': PERMISOS, 'access_type': 'offline', 'prompt': 'select_account consent', 'state': _estado['state']})}


def vuelta(consulta):
    """Google regresa aquí. Devuelve el texto que se muestra al usuario."""
    state, codigo = consulta.get('state', [''])[0], consulta.get('code', [''])[0]
    if not _estado['state'] or not secrets.compare_digest(state.encode(), _estado['state'].encode()) or time.time() - _estado['a'] > 900:
        return 'El enlace caducó. Vuelve a pulsar «Conectar ingresos» en la web.'
    _estado['state'] = ''
    if not codigo:
        return 'No se dio el permiso. No se conectó nada.'
    d = leer()
    try:
        r = pide('https://oauth2.googleapis.com/token', {'code': codigo, 'client_id': d['client_id'], 'client_secret': d['secreto'],
                                                        'redirect_uri': VUELTA, 'grant_type': 'authorization_code'})
        d['refresh'] = r['refresh_token']
    except (OSError, ValueError, KeyError):
        return 'Google no aceptó las credenciales. Revisa el ID y el secreto.'
    guardar(d)
    return 'Listo: YouTube quedó conectado.'


def quita(d=None):
    guardar({})
    return {'ok': True}


def consulta():
    d = leer()
    token = pide('https://oauth2.googleapis.com/token', {'client_id': d['client_id'], 'client_secret': d['secreto'],
                                                        'refresh_token': d['refresh'], 'grant_type': 'refresh_token'})['access_token']
    canales = pide('https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', token=token).get('items')
    if not canales:
        return {'conectado': True, 'error': 'La cuenta que elegiste no tiene canal de YouTube. Pulsa Reconectar y elige la cuenta o el canal correcto.'}
    hoy = date.today()
    base = {'ids': 'channel==MINE', 'startDate': str(hoy - timedelta(days=28)), 'endDate': str(hoy)}

    def informe(metricas, **extra):
        r = pide('https://youtubeanalytics.googleapis.com/v2/reports?' + urlencode(dict(base, metrics=metricas, **extra)), token=token)
        nombres = [c['name'] for c in r['columnHeaders']]
        return [dict(zip(nombres, f)) for f in r.get('rows') or []]

    salida = {'conectado': True, 'monetizado': True, 'canal': canales[0]['snippet']['title']}
    try:
        salida.update((informe('estimatedRevenue,views,estimatedMinutesWatched', currency='USD') or [{}])[0])
        dias = informe('estimatedRevenue', dimensions='day', currency='USD', sort='-day', maxResults=1)
        if dias:
            salida['ultimo'] = dias[0]
    except urllib.error.HTTPError as e:
        if e.code not in (401, 403):
            raise
        # sin Programa de Socios no hay ingresos, pero sí vistas
        salida.update((informe('views,estimatedMinutesWatched') or [{}])[0], monetizado=False)
    return salida


def datos():
    d = leer()
    if not d.get('refresh'):
        return {'conectado': False, 'vuelta': VUELTA}
    if time.time() - _cache[0] > 600:
        try:
            _cache[1] = consulta()
        except urllib.error.HTTPError as e:
            _cache[1] = {'conectado': True, 'error': 'Google rechazó el acceso. Vuelve a conectar y revisa que las dos API estén activadas.' if e.code in (400, 401, 403) else f'Google respondió {e.code}.'}
        except (OSError, ValueError, KeyError):
            _cache[1] = {'conectado': True, 'error': 'No pude leer YouTube ahora.'}
        _cache[0] = time.time()
    return dict(_cache[1], vuelta=VUELTA)
