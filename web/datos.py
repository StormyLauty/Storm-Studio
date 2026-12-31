#!/usr/bin/env python3
"""Escribe /var/www/stormz/datos.json: chats de Claude de esta VPS (solo título y fecha) y juegos públicos."""
import glob
import json
import os
import time
import urllib.request

SALIDA = '/var/www/stormz/datos.json'
USUARIO_ID = 0  # tu id de usuario de Roblox


def chats():
    lista = []
    try:
        with open('/var/lib/stormz-chat/secciones.json') as f:
            secciones = json.load(f)
    except (OSError, ValueError):
        secciones = {}
    for ruta in glob.glob('/srv/stormz/.claude/projects/*/*.jsonl') + glob.glob('/home/usuario/.claude/projects/*/*.jsonl'):
        titulo, propio, mensajes, primero = None, None, 0, ''
        contestado = False
        web = '-var-lib-stormz-' in ruta
        with open(ruta, errors='replace') as f:
            for linea in f:
                try:
                    d = json.loads(linea)
                except ValueError:
                    continue
                if d.get('type') == 'custom-title':
                    propio = d.get('customTitle')
                elif d.get('type') == 'assistant' and not d.get('isApiErrorMessage'):
                    contestado = True
                elif d.get('type') == 'ai-title':
                    titulo = d.get('aiTitle')
                elif d.get('type') == 'user' and not d.get('isMeta') and not d.get('isSidechain'):
                    c = d.get('message', {}).get('content')
                    if isinstance(c, str) or any(isinstance(x, dict) and x.get('type') == 'text' for x in c or []):
                        mensajes += 1
                        if web and not primero:
                            primero = c if isinstance(c, str) else c[0].get('text', '')
        if mensajes and (contestado or not web or os.path.basename(ruta)[:-6] in secciones):
            lista.append({'id': os.path.basename(ruta)[:-6], 'web': web, 'seccion': secciones.get(os.path.basename(ruta)[:-6]),
                          'titulo': primero[:60] if web else propio or titulo or 'Chat sin título',
                          'fecha': int(os.path.getmtime(ruta)), 'mensajes': mensajes})
    return sorted(lista, key=lambda x: -x['fecha'])


def juegos(anteriores):
    base = 'https://games.roblox.com/v2/'
    fuentes = [(base + 'groups/0/gamesV2', 'Mi grupo'), (base + f'users/{USUARIO_ID}/games', None)]
    try:
        lista = []
        for url, grupo in fuentes:
            def pide(filtro):
                pedido = urllib.request.Request(f'{url}?accessFilter={filtro}&limit=50', headers={'User-Agent': 'stormz-web'})
                with urllib.request.urlopen(pedido, timeout=15) as r:
                    return json.load(r)['data']
            publicos = {g['id'] for g in pide(2)}
            # los privados también salen si se tocaron hace poco (así aparece lo recién creado o movido, sin las pruebas viejas)
            desde = time.strftime('%Y-%m-%d', time.gmtime(time.time() - 120 * 86400))
            lista += [{'id': g['id'], 'nombre': g['name'], 'grupo': grupo, 'lugar': (g.get('rootPlace') or {}).get('id'),
                       'privado': g['id'] not in publicos}
                      for g in pide(1 if grupo else 2) if g['id'] in publicos or g.get('updated', '')[:10] >= desde]
        return lista
    except Exception:
        return anteriores


try:
    with open(SALIDA) as f:
        antes = json.load(f)
except (OSError, ValueError):
    antes = {}
vieja = time.time() - antes.get('juegos_en', 0) > 25 or any('grupo' not in j for j in antes.get('juegos', []))
datos = {'chats': chats(),
         'juegos': juegos(antes.get('juegos', [])) if vieja else antes['juegos'],
         'juegos_en': time.time() if vieja else antes['juegos_en']}
with open(SALIDA + '.tmp', 'w') as f:
    json.dump(datos, f, ensure_ascii=False)
os.chmod(SALIDA + '.tmp', 0o644)
os.replace(SALIDA + '.tmp', SALIDA)
