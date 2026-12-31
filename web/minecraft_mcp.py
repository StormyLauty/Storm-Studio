#!/usr/bin/env python3
"""Constructor de Minecraft para los chats (MCP por stdio): escribe build.py, lo corre en una caja aislada y entrega el .schem.

El código de Claude corre con bwrap: sin internet y viendo solo /usr, la skill (solo lectura) y la carpeta de su obra.
Fuera de la caja nunca se siguen enlaces: lo que la obra deje ahí no puede apuntar a archivos del servidor."""
import base64
import hashlib
import json
import os
import re
import signal
import stat
import subprocess
import sys

sys.path.insert(0, '/opt/stormz')
import agenda_mcp  # noqa: E402  (mismo protocolo)

CASA = '/opt/stormz-mc'
DATOS = os.environ.get('STZ_MC', '/var/lib/stormz-chat')
CHAT = sys.argv[1] if len(sys.argv) > 1 and re.fullmatch(r'[0-9a-f-]{36}', sys.argv[1]) else 'sin-chat'
NOMBRE = re.compile(r'^[A-Za-z0-9_][A-Za-z0-9_.\- ]{0,70}$')
ESCRIBIBLE = ('.py', '.md', '.json', '.txt')
ENTREGABLE = ('.schem', '.png', '.py', '.md', '.zip')


class Fallo(Exception):
    pass


def obra(nombre):
    if not re.fullmatch(r'[a-z0-9_\-]{1,40}', str(nombre)):
        raise Fallo('El nombre de la obra va en minúsculas, sin espacios.')
    d = f'{DATOS}/minecraft/{CHAT}/{nombre}'
    os.makedirs(d, 0o700, exist_ok=True)
    return d


def ruta(d, archivo, tipos=None):
    a = str(archivo)
    if not NOMBRE.match(a) or (tipos and not a.lower().endswith(tipos)):
        raise Fallo(f'Nombre de archivo no permitido: {a}')
    return f'{d}/{a}'


def lee(camino, tope=20_000_000):
    try:
        fd = os.open(camino, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    except OSError:
        raise Fallo(f'No existe {os.path.basename(camino)}.')
    with os.fdopen(fd, 'rb') as f:
        e = os.fstat(f.fileno())
        if not stat.S_ISREG(e.st_mode) or e.st_size > tope:
            raise Fallo('Ese archivo no se puede abrir.')
        return f.read()


def escribe(camino, datos):
    try:
        fd = os.open(camino, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600)
    except OSError:
        raise Fallo(f'No se pudo escribir {os.path.basename(camino)}.')
    with os.fdopen(fd, 'wb') as f:
        f.write(datos)


def lista(d):
    return {n: os.lstat(f'{d}/{n}').st_size for n in sorted(os.listdir(d)) if stat.S_ISREG(os.lstat(f'{d}/{n}').st_mode)}


def caja(d, script):
    skill = '/casa/.claude/skills/minecraft-builder'
    orden = ['/usr/bin/bwrap', '--unshare-all', '--die-with-parent', '--new-session', '--clearenv',
             '--ro-bind', '/usr', '/usr', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64', '--symlink', 'usr/bin', '/bin',
             '--ro-bind', f'{CASA}/venv', f'{CASA}/venv', '--ro-bind', f'{CASA}/skill', skill, '--bind', d, '/obra',
             '--proc', '/proc', '--dev', '/dev', '--size', '200000000', '--tmpfs', '/tmp', '--chdir', '/obra',
             '--setenv', 'HOME', '/casa', '--setenv', 'OPENBLAS_NUM_THREADS', '1', '--setenv', 'PYTHONDONTWRITEBYTECODE', '1',
             '--setenv', 'PYTHONPATH', f'{skill}/scripts:/obra', '--setenv', 'LANG', 'C.UTF-8',
             '/usr/bin/nice', '-n', '10', '/usr/bin/prlimit', '--as=1600000000', '--fsize=100000000', '--cpu=600',
             f'{CASA}/venv/bin/python', script]
    p = subprocess.Popen(orden, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
    try:
        salida = p.communicate(timeout=420)[0]
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, signal.SIGKILL)
        salida = p.communicate()[0] + b'\nSe paso de 7 minutos: hazla por partes o mas pequena.'
    texto = salida.decode('utf-8', 'replace')
    return p.returncode, (texto[:1500] + '\n…\n' + texto[-5000:] if len(texto) > 6500 else texto)


def publica(d, nombre, archivos):
    ident = hashlib.sha256(f'{CHAT}/{nombre}'.encode()).hexdigest()[:12]
    destino = f'{DATOS}/construido/{ident}'
    os.makedirs(destino, 0o700, exist_ok=True)
    enlaces = []
    for a in archivos[:12]:
        origen = ruta(d, a, ENTREGABLE)
        seguro = a.replace(' ', '-')
        escribe(f'{destino}/{seguro}', lee(origen, 80_000_000))
        enlaces.append(f'![{seguro}](construido/{ident}/{seguro})' if seguro.endswith('.png') else f'[{seguro}](construido/{ident}/{seguro})')
    return 'Pega estas líneas tal cual en tu respuesta (cada una en su renglón); el usuario verá las fotos y podrá descargar:\n' + '\n'.join(enlaces)


def traer(d, nombre):
    """Copia a la obra un archivo que el usuario adjuntó (referencia .schem, modelo .obj o imagen)."""
    base = f'{DATOS}/adjuntos'
    hallados = []
    for carpeta in os.listdir(base):
        c = f'{base}/{carpeta}/{nombre}'
        if NOMBRE.match(str(nombre)) and nombre.lower().endswith(('.schem', '.obj', '.mtl', '.png', '.jpg', '.jpeg')) and os.path.isfile(c):
            hallados.append(c)
    if not hallados:
        raise Fallo('No encuentro ese adjunto (.schem, .obj, .mtl o imagen).')
    escribe(f'{d}/{nombre}', lee(max(hallados, key=os.path.getmtime), 100_000_000))
    return f'Copiado a la obra como {nombre}.'


CADENA = {'type': 'string'}
OBRA = {'type': 'string', 'description': 'Nombre corto de la obra, p. ej. isla_pirata'}


def herramienta(nombre, descripcion, propiedades, obligatorias):
    return {'name': nombre, 'description': descripcion,
            'inputSchema': {'type': 'object', 'properties': dict(obra=OBRA, **propiedades), 'required': ['obra', *obligatorias]}}


HERRAMIENTAS = [
    herramienta('escribir', 'Crea o reemplaza un archivo de la obra (plano.md, build.py, zonas .py).', {'archivo': CADENA, 'contenido': CADENA}, ['archivo', 'contenido']),
    herramienta('cambiar', 'Cambia un trozo exacto (que aparezca una sola vez) de un archivo de la obra.', {'archivo': CADENA, 'viejo': CADENA, 'nuevo': CADENA}, ['archivo', 'viejo', 'nuevo']),
    herramienta('leer', 'Lee un archivo de texto de la obra. Sin archivo, lista lo que hay.', {'archivo': CADENA}, []),
    herramienta('construir', 'Ejecuta un script de la obra (normalmente build.py) con mc y kit disponibles. Sin internet. Máximo 7 minutos.', {'script': CADENA}, []),
    herramienta('ver', 'Te enseña una imagen de la obra (una vista previa que generaste) para criticarla.', {'imagen': CADENA}, ['imagen']),
    herramienta('traer', 'Copia a la obra un archivo que el usuario adjuntó: .schem de referencia, .obj o imagen.', {'nombre': CADENA}, ['nombre']),
    herramienta('entregar', 'Publica para el usuario el .schem y las vistas previas. Devuelve las líneas que debes poner en tu respuesta.',
                {'archivos': {'type': 'array', 'items': CADENA}}, ['archivos']),
]


def usa(nombre, a):
    """Devuelve texto, o (imagen en base64, tipo)."""
    d = obra(a.get('obra'))
    if nombre == 'escribir':
        texto = str(a.get('contenido', ''))
        if len(texto) > 200_000:
            raise Fallo('Archivo demasiado grande: pártelo en zonas.')
        escribe(ruta(d, a.get('archivo'), ESCRIBIBLE), texto.encode())
        return 'Guardado.'
    if nombre == 'cambiar':
        c = ruta(d, a.get('archivo'), ESCRIBIBLE)
        texto, viejo = lee(c).decode('utf-8', 'replace'), str(a.get('viejo', ''))
        if not viejo or texto.count(viejo) != 1:
            raise Fallo(f'El texto a cambiar aparece {texto.count(viejo) if viejo else 0} veces; debe aparecer una.')
        escribe(c, texto.replace(viejo, str(a.get('nuevo', ''))).encode())
        return 'Cambiado.'
    if nombre == 'leer':
        if not a.get('archivo'):
            return json.dumps(lista(d), ensure_ascii=False)
        return lee(ruta(d, a['archivo'])).decode('utf-8', 'replace')[:30000]
    if nombre == 'construir':
        script = a.get('script') or 'build.py'
        lee(ruta(d, script, ('.py',)))
        codigo, salida = caja(d, script)
        return f'{"Terminó bien" if codigo == 0 else "FALLÓ"}.\n{salida}\nArchivos: {json.dumps(lista(d), ensure_ascii=False)}'
    if nombre == 'ver':
        c = ruta(d, a.get('imagen'), ('.png', '.jpg', '.jpeg'))
        return base64.b64encode(lee(c, 4_000_000)).decode(), 'image/png' if c.lower().endswith('.png') else 'image/jpeg'
    if nombre == 'traer':
        return traer(d, str(a.get('nombre')))
    if nombre == 'entregar':
        return publica(d, a['obra'], [str(x) for x in a.get('archivos') or []])
    raise Fallo('No existe esa herramienta.')


def atiende(m):
    if m.get('method') == 'tools/list':
        return {'tools': HERRAMIENTAS}
    if m.get('method') != 'tools/call':
        return agenda_mcp.atiende(m)
    p = m.get('params') or {}
    try:
        r = usa(p.get('name'), dict(p.get('arguments') or {}))
        if isinstance(r, tuple):
            return {'content': [{'type': 'image', 'data': r[0], 'mimeType': r[1]}]}
        return {'content': [{'type': 'text', 'text': r}]}
    except Fallo as e:
        return {'content': [{'type': 'text', 'text': str(e)}], 'isError': True}
    except Exception as e:
        return {'content': [{'type': 'text', 'text': f'No se pudo: {type(e).__name__}'}], 'isError': True}


if __name__ == '__main__':
    for linea in sys.stdin:
        try:
            m = json.loads(linea)
            if 'id' not in m:
                continue
            r = atiende(m)
            print(json.dumps({'jsonrpc': '2.0', 'id': m['id'], **({'result': r} if r is not None else {'error': {'code': -32601, 'message': 'no'}})}), flush=True)
        except (ValueError, KeyError, TypeError, AttributeError):
            continue
