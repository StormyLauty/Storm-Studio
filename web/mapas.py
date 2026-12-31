"""Un mapa por chat, hecho con graphify al terminar cada respuesta (la primera vez se crea solo).

graphify corre en local, dentro de bwrap: sin red y viendo solo /usr, su instalación y la carpeta de ese chat.
Al chat se le da la conversación como Markdown y, si trabaja con archivos, una copia de su código."""
import json
import os
import queue
import re
import shutil
import subprocess
import threading

import web
import apps

CARPETA = os.environ.get('STZ_MAPAS', '/var/lib/stormz-chat/mapas')
GRAPHIFY = '/opt/stormz-graphify'
CODIGO = ('.py', '.js', '.ts', '.css', '.html', '.json', '.md', '.lua', '.luau', '.java', '.sh')
COLA = queue.Queue()


def _linea(t, largo=80):
    return ' '.join(re.sub(r'[#`*_\[\]<>|]', ' ', str(t)).split())[:largo] or '…'


def texto_md(titulo, mensajes):
    """Cada pregunta es un apartado; dentro, los títulos y puntos en negrita de la respuesta y lo que hizo."""
    s, n = [f'# {_linea(titulo)}'], 0
    for m in mensajes:
        if m.get('yo'):
            n += 1
            s.append(f'\n## {n}. {_linea(m["t"].strip().split(chr(10))[0])}')
            continue
        temas = []
        for x in re.finditer(r'^(?:#{1,4}\s+(.+)|\s*(?:[-*]|\d+\.)\s+\*\*(.+?)\*\*|\*\*([^*\n]{3,70})\*\*:?\s*$)', m.get('t', ''), re.M):
            temas.append(_linea(x[1] or x[2] or x[3], 60))
        if not temas:
            primera = re.split(r'(?<=[.!?:])\s|\n', m.get('t', '').strip())[0]
            temas = [_linea(primera, 60)] if primera else []
        hechos = [_linea(f'{b.get("p") or b.get("v", "")} {b.get("o", "")}', 60) for b in m.get('b', []) if b.get('k') == 'paso']
        for t in list(dict.fromkeys(temas))[:8]:
            s.append(f'\n### {t}')
        for t in list(dict.fromkeys(hechos))[:6]:
            s.append(f'\n### ⚙ {t}')
    return '\n'.join(s) + '\n'


def _fuente(ambito, chat):
    """La carpeta de archivos de ese chat, si tiene una."""
    if ambito == 'web':
        return web.CARPETA
    if ambito == 'apps':
        return apps.CARPETA
    d = f'/var/lib/stormz-chat/minecraft/{chat}'
    return d if os.path.isdir(d) else None


def _copia(origen, destino):
    total = 0
    for base, carpetas, nombres in os.walk(origen):
        carpetas[:] = [c for c in carpetas if not c.startswith('.') and c not in ('node_modules', '__pycache__', 'graphify-out', 'medios')]
        for n in nombres:
            p = f'{base}/{n}'
            if not n.lower().endswith(CODIGO) or os.path.islink(p) or os.path.getsize(p) > 600_000:
                continue
            total += os.path.getsize(p)
            if total > 6_000_000:
                return
            d = f'{destino}/{os.path.relpath(p, origen)}'
            os.makedirs(os.path.dirname(d), exist_ok=True)
            shutil.copyfile(p, d)


def genera(chat, ambito, titulo, mensajes):
    d = f'{CARPETA}/{chat}'
    en = f'{d}/en'
    os.makedirs(en, 0o700, exist_ok=True)
    shutil.rmtree(f'{en}/codigo', ignore_errors=True)
    with open(f'{en}/conversacion.md', 'w', encoding='utf-8') as f:
        f.write(texto_md(titulo, mensajes))
    origen = _fuente(ambito, chat)
    if origen:
        _copia(origen, f'{en}/codigo')
    orden = ['/usr/bin/bwrap', '--unshare-all', '--die-with-parent', '--new-session', '--clearenv',
             '--ro-bind', '/usr', '/usr', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64', '--symlink', 'usr/bin', '/bin',
             '--ro-bind', GRAPHIFY, GRAPHIFY, '--bind', en, '/chat', '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp',
             '--chdir', '/chat', '--setenv', 'HOME', '/tmp', '--setenv', 'LANG', 'C.UTF-8',
             '/usr/bin/nice', '-n', '10', '/usr/bin/prlimit', '--as=2500000000', '--fsize=60000000', '--cpu=120',
             f'{GRAPHIFY}/bin/graphify', 'update', '.', '--force']
    r = subprocess.run(orden, stdin=subprocess.DEVNULL, capture_output=True, timeout=180)
    if r.returncode:
        print(f'mapa {chat}: graphify salió con {r.returncode}', flush=True)
    return r.returncode == 0


def datos(chat):
    """El mapa que dejó graphify, listo para pintar."""
    try:
        with open(os.open(f'{CARPETA}/{chat}/en/graphify-out/graph.json', os.O_RDONLY | os.O_NOFOLLOW), 'rb') as f:
            g = json.loads(f.read(8_000_000))
        hecho = os.path.getmtime(f'{CARPETA}/{chat}/en/graphify-out/graph.json')
    except (OSError, ValueError):
        return {'nodos': [], 'union': []}
    nodos = [{'id': n['id'], 't': str(n.get('label', ''))[:90], 'f': str(n.get('source_file', ''))[:90]} for n in g.get('nodes', [])][:700]
    hay = {n['id'] for n in nodos}
    union = [[e['source'], e['target'], str(e.get('relation', ''))] for e in g.get('links', g.get('edges', [])) if e.get('source') in hay and e.get('target') in hay]
    return {'nodos': nodos, 'union': union[:1500], 'hecho': hecho}


def _trabaja():
    while True:
        args = COLA.get()
        try:
            chat, ambito, titulo, leer = args
            genera(chat, ambito, titulo, leer(chat))
        except Exception as e:  # el mapa nunca debe tumbar el chat
            print(f'mapa: {type(e).__name__}', flush=True)


threading.Thread(target=_trabaja, daemon=True).start()


def encola(chat, ambito, titulo, leer):
    COLA.put((chat, ambito, titulo, leer))
