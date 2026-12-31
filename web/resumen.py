"""Resumen del día: juegos de Roblox, uso de Claude y canales de YouTube y TikTok. Solo datos públicos."""
import glob
import json
import os
import re
import threading
import time
import urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo

import ingresos
import motor
import robux
import tiktok_oficial

ZONA = ZoneInfo('America/Mexico_City')
AGENTE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36'
USUARIO = re.compile(r'^[A-Za-z0-9._-]{2,40}$')
_cache = {}
_datos = {}
_candado = threading.Lock()


class Fallo(Exception):
    pass


def baja(url, cab=None):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': AGENTE, 'Accept-Language': 'en', **(cab or {})}), timeout=15) as r:
        return r.read(5_000_000).decode('utf-8', 'replace')


def guardado(clave, segundos, fn):
    """Devuelve lo último que funcionó; si nunca funcionó, None."""
    a, valor = _cache.get(clave, (0, None))
    if time.time() - a > segundos:
        try:
            valor = fn()
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            pass
        _cache[clave] = (time.time(), valor)
    return valor


def juegos():
    with open('/var/www/stormz/datos.json') as f:
        propios = json.load(f).get('juegos', [])
    ids = ','.join(str(int(j['id'])) for j in propios)
    info = {g['id']: g for g in json.loads(baja(f'https://games.roblox.com/v1/games?universeIds={ids}'))['data']}
    votos = {v['id']: v for v in json.loads(baja(f'https://games.roblox.com/v1/games/votes?universeIds={ids}'))['data']}
    # de los juegos privados Roblox no da cifras (responde con id 0): salen con su nombre y en cero
    return [{'id': j['id'], 'nombre': j['nombre'], 'jugando': info.get(j['id'], {}).get('playing', 0), 'visitas': info.get(j['id'], {}).get('visits', 0),
             'favoritos': info.get(j['id'], {}).get('favoritedCount', 0), 'gusta': votos.get(j['id'], {}).get('upVotes', 0)} for j in propios]


def corto(texto):
    m = re.match(r'([\d.]+)([KMB]?)', texto.replace(',', ''))
    return round(float(m.group(1)) * {'': 1, 'K': 1e3, 'M': 1e6, 'B': 1e9}[m.group(2)])


def youtube(usuario):
    html = baja(f'https://www.youtube.com/@{usuario}', {'Cookie': 'SOCS=CAI'})
    canal = re.search(r'"externalId":"(UC[\w-]+)"', html)
    if not canal:
        raise ValueError
    bloque = re.search(r'@' + re.escape(usuario) + r'\W{0,12}•\W{0,12}([\d.,]+[KMB]?) subscribers?', html, re.I)
    subs = bloque or re.search(r'"content":"([\d.,]+[KMB]?) subscribers?"', html)
    videos = re.search(r'"content":"([\d.,]+[KMB]?) videos?"', html)
    salida = {'usuario': usuario, 'suscriptores': corto(subs.group(1)) if subs else None, 'videos': corto(videos.group(1)) if videos else None, 'ultimos': []}
    try:
        rss = baja(f'https://www.youtube.com/feeds/videos.xml?channel_id={canal.group(1)}')
        for e in re.findall(r'<entry>(.*?)</entry>', rss, re.S)[:3]:
            vistas = re.search(r'<media:statistics views="(\d+)"', e)
            salida['ultimos'].append({'titulo': re.search(r'<title>(.*?)</title>', e).group(1)[:80], 'vistas': int(vistas.group(1)) if vistas else None})
    except OSError:
        pass
    return salida


def tiktok(usuario):
    html = baja(f'https://www.tiktok.com/@{usuario}')
    n = {k: re.search(rf'"{k}":(\d+)', html) for k in ('followerCount', 'heartCount', 'videoCount')}
    if not n['followerCount'] or f'"uniqueid":"{usuario.lower()}"' not in html.lower():
        raise ValueError
    return {'usuario': usuario, 'seguidores': int(n['followerCount'].group(1)), 'gustas': int(n['heartCount'].group(1)), 'videos': int(n['videoCount'].group(1))}


def claude_hoy(hoy):
    mensajes = 0
    for ruta in glob.glob(motor.CHATS + '/*.jsonl'):
        if datetime.fromtimestamp(os.path.getmtime(ruta), ZONA).date() != hoy:
            continue
        with open(ruta, errors='replace') as f:
            for linea in f:
                try:
                    d = json.loads(linea)
                    c = d.get('message', {}).get('content')
                    if d.get('type') == 'user' and not d.get('isMeta') and isinstance(c, str) and not c.startswith('<') \
                            and datetime.fromisoformat(d['timestamp'].replace('Z', '+00:00')).astimezone(ZONA).date() == hoy:
                        mensajes += 1
                except (ValueError, KeyError, TypeError, AttributeError):
                    continue
    return mensajes


def arma():
    hoy = datetime.now(ZONA).date()
    redes = motor.lee('redes.json', {})
    j = guardado('juegos', 25, juegos) or []
    yt = guardado('yt' + redes['youtube'], 300, lambda: youtube(redes['youtube'])) if redes.get('youtube') else None
    tt = guardado('tt' + redes['tiktok'], 300, lambda: tiktok(redes['tiktok'])) if redes.get('tiktok') else None
    oficial = tiktok_oficial.datos()
    if oficial.get('conectado') and not oficial.get('error') and oficial.get('seguidores') is not None:
        tt = {k: oficial[k] for k in ('usuario', 'seguidores', 'gustas', 'videos', 'ultimos')}
    # la primera lectura de cada día sirve de base para "hoy +N"
    historia = motor.lee('historia.json', {})
    base = historia.setdefault(str(hoy), {})
    actuales = {f"v{g['id']}": g['visitas'] for g in j}
    if yt and yt['suscriptores'] is not None:
        actuales['yt' + yt['usuario']] = yt['suscriptores']
    if tt:
        actuales['tt' + tt['usuario']] = tt['seguidores']
    for k, v in actuales.items():
        base.setdefault(k, v)
    motor.escribe('historia.json', dict(sorted(historia.items())[-60:]))
    for g in j:
        g['hoy'] = g['visitas'] - base[f"v{g['id']}"]
    if yt and 'yt' + yt['usuario'] in base:
        yt['hoy'] = yt['suscriptores'] - base['yt' + yt['usuario']]
    if tt:
        tt['hoy'] = tt['seguidores'] - base['tt' + tt['usuario']]
    uso = motor.uso()
    return {'juegos': j, 'claude': {'mensajes': claude_hoy(hoy), 'cinco': uso.get('cinco'), 'semana': uso.get('semana')},
            'youtube': yt, 'tiktok': tt, 'redes': redes, 'ingresos': ingresos.datos(), 'tiktok_oficial': {k: oficial.get(k) for k in ('conectado', 'error', 'vuelta')}, 'actualizado': time.time()}


def ganancias():
    g = {'roblox': None, 'mxn': None, 'tiktok': motor.lee('ganancias.json', {}).get('tiktok')}
    try:
        r = robux.datos()
        g['mxn'] = r.get('mxn')
        if r.get('conectado') and any('robux' in j for j in r['juegos']):
            total = sum(sum(j.get('robux', [])) for j in r['juegos'])
            g['roblox'] = {'robux': total, 'usd': total * r['devex']}
    except Exception:
        pass
    return g


def anota(d):
    try:
        v = round(float(d.get('usd')), 2)
    except (TypeError, ValueError):
        raise Fallo('Escribe una cantidad en dólares.')
    if not 0 <= v <= 10_000_000:
        raise Fallo('Esa cantidad no es válida.')
    with _candado:
        motor.escribe('ganancias.json', {'tiktok': v})
    return resumen()


def resumen():
    with _candado:
        todo = arma()
    todo['ganancias'] = ganancias()
    return todo


def conecta(d):
    red = d.get('red')
    if red not in ('youtube', 'tiktok'):
        raise Fallo('Red no válida.')
    usuario = str(d.get('usuario') or '').strip().rstrip('/').split('@')[-1].split('/')[0].split('?')[0]
    with _candado:
        redes = motor.lee('redes.json', {})
        if not usuario:
            redes.pop(red, None)
        else:
            if '.com' in str(d.get('usuario')).split('/')[0] and '@' in str(d.get('usuario')) and '/' not in str(d.get('usuario')):
                raise Fallo('Eso es un correo. Escribe tu @usuario del canal.')
            if not USUARIO.match(usuario):
                raise Fallo('Escribe tu @usuario o pega el enlace de tu canal.')
            try:
                (youtube if red == 'youtube' else tiktok)(usuario)
            except (OSError, ValueError, KeyError, TypeError, AttributeError):
                raise Fallo(f'No encontré @{usuario} en {"YouTube" if red == "youtube" else "TikTok"}.')
            redes[red] = usuario
        motor.escribe('redes.json', redes)
    return resumen()
