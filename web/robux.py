"""Ingresos de los juegos de Roblox con la Analytics Query API (clave propia, solo lectura)."""
import json
import os
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

ARCHIVO = '/var/lib/stormz-chat/roblox.json'
BASE = 'https://apis.roblox.com/analytics-query-api/'
METRICAS = {'robux': 'DailyRevenue', 'jugadores': 'DailyActiveUsers', 'pagan': 'PayingUsers'}
DIAS = 28
DEVEX = 0.0038  # USD por Robux ganado, tasa estándar de DevEx desde sep-2025
MINIMO = 30000  # Robux ganados para poder cambiarlos
CAMBIO = {'t': 0, 'v': None}


def peso():
    # pesos por dólar, se consulta cada 12 h
    if time.time() - CAMBIO['t'] > 43200:
        try:
            v = float(baja('https://open.er-api.com/v6/latest/USD')['rates']['MXN'])
            CAMBIO.update(t=time.time(), v=v)
        except Exception:
            CAMBIO['t'] = time.time() - 42600
    return CAMBIO['v']
CACHE = {'t': 0, 'v': None}


class Fallo(Exception):
    pass


def baja(url, clave=None, cuerpo=None):
    cab = {'User-Agent': 'stormz-web', **({'x-api-key': clave} if clave else {})}
    if cuerpo is not None:
        cab['Content-Type'] = 'application/json'
    pide = urllib.request.Request(url, None if cuerpo is None else json.dumps(cuerpo).encode(), cab)
    with urllib.request.urlopen(pide, timeout=12) as r:
        return json.load(r)


def serie(clave, universo, metrica):
    fin = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
    fmt = '%Y-%m-%dT%H:%M:%SZ'
    r = baja(f'{BASE}v1/universes/{universo}/metrics', clave, {'metric': metrica, 'granularity': 'OneDay',
             'startTime': (fin - timedelta(days=DIAS)).strftime(fmt), 'endTime': fin.strftime(fmt)})
    limite = time.time() + 25
    while not r.get('done'):
        if time.time() > limite:
            raise Fallo('Roblox tardó demasiado.')
        time.sleep(1.5)
        r = baja(BASE + r['path'].lstrip('/'), clave)
    if r.get('error'):
        raise Fallo('Roblox no dio ese dato.')
    dias = {(fin - timedelta(days=DIAS - i)).strftime('%Y-%m-%d'): 0 for i in range(DIAS)}
    for s in (r.get('response') or {}).get('values', []):
        for p in s.get('dataPoints', []):
            dia = str(p.get('time'))[:10]
            if dia in dias:
                dias[dia] += p.get('value') or 0
    return [round(v) for v in dias.values()]


def motivo(e):
    if isinstance(e, urllib.error.HTTPError):
        if e.code in (401, 403):
            return 'La clave no tiene permiso para este juego.'
        if e.code == 429:
            return 'Roblox pidió esperar un momento.'
        return f'Roblox respondió {e.code}.'
    return str(e) if isinstance(e, Fallo) else 'No se pudo conectar con Roblox.'


def juegos():
    with open('/var/www/stormz/datos.json') as f:
        return json.load(f).get('juegos', [])


def clave_guardada():
    try:
        with open(ARCHIVO) as f:
            return json.load(f)['clave']
    except (OSError, ValueError, KeyError):
        return None


def uno(clave, j):
    u = int(j['id'])
    d = {'id': u, 'nombre': j['nombre'], 'grupo': j.get('grupo'), 'pases': None}
    try:
        d['pases'] = [{'nombre': p['name'], 'precio': p.get('price'), 'venta': p.get('isForSale')} for p in
                      baja(f'https://apis.roblox.com/game-passes/v1/universes/{u}/game-passes?passView=Full&pageSize=50')['gamePasses']]
    except Exception:
        pass
    if clave:
        for nombre, metrica in METRICAS.items():
            try:
                d[nombre] = serie(clave, u, metrica)
            except Exception as e:
                d['error'] = motivo(e)
                break
    return d


def arma(clave):
    lista = juegos()
    with ThreadPoolExecutor(4) as p:
        hechos = list(p.map(lambda j: uno(clave, j), lista))
    return {'conectado': bool(clave), 'juegos': hechos, 'dias': DIAS, 'devex': DEVEX, 'mxn': peso(), 'minimo': MINIMO, 'cuando': int(time.time())}


def datos():
    if not CACHE['v'] or time.time() - CACHE['t'] > 600:
        CACHE.update(t=time.time(), v=arma(clave_guardada()))
    return CACHE['v']


def conecta(d):
    clave = str(d.get('clave', '')).strip()
    if not 20 <= len(clave) <= 4000 or not clave.isascii() or any(c.isspace() for c in clave):
        raise Fallo('Eso no parece una clave de Roblox. Cópiala completa.')
    v = arma(clave)
    if not any('robux' in j for j in v['juegos']):
        raise Fallo(next((j['error'] for j in v['juegos'] if j.get('error')), 'Roblox no aceptó la clave.'))
    with open(os.open(ARCHIVO, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as f:
        json.dump({'clave': clave}, f)
    CACHE.update(t=time.time(), v=v)
    return {'ok': True}


def quita(d):
    if os.path.exists(ARCHIVO):
        os.remove(ARCHIVO)
    CACHE.update(t=0, v=None)
    return {'ok': True}
