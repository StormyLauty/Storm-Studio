#!/usr/bin/env python3
"""Root: publica lo que el chat «Web» dejó en su carpeta. Nada de esa carpeta se ejecuta aquí; los enlaces no se siguen."""
import json
import os
import shutil
import stat
import subprocess
import time

AQUI = '/srv/stormz/disenos/web-real/'
TRABAJO = '/var/lib/stormz-web/'
VERSIONES = '/srv/stormz/disenos/web-versiones/'
MEDIOS_WEB = '/var/www/stormz/medios/'
FUENTES = ('estilos.css', 'real.js', 'extras.js', 'lado.js', 'mc.js', 'resumen.js', 'mascota.js')
MEDIOS = ('.png', '.jpg', '.jpeg', '.gif', '.webp', '.mp4', '.webm', '.mp3')


def lee(camino, maximo):
    fd = os.open(camino, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as f:
        e = os.fstat(f.fileno())
        if not stat.S_ISREG(e.st_mode) or e.st_size > maximo:
            raise ValueError(os.path.basename(camino) + ' no es un archivo válido')
        return f.read()


def orden(*a):
    r = subprocess.run(a, capture_output=True, text=True, timeout=90)
    return r.returncode, (r.stdout + r.stderr).strip()


def prueba():
    code, salida = orden('runuser', '-u', 'roblox', '--', 'node', '/opt/stormz/humo.js')
    return None if code == 0 else salida[-500:]


def arma():
    code, salida = orden('python3', AQUI + 'publica.py')
    if code:
        raise ValueError('no se pudo armar la página')


def medios():
    origen = TRABAJO + 'medios'
    if not os.path.isdir(origen) or os.path.islink(origen):
        return
    os.makedirs(MEDIOS_WEB, exist_ok=True)
    shutil.chown(MEDIOS_WEB, 'root', 'www-data')
    os.chmod(MEDIOS_WEB, 0o750)
    for n in os.listdir(origen):
        if os.path.splitext(n)[1].lower() in MEDIOS and not n.startswith('.') and not os.path.exists(MEDIOS_WEB + n):
            datos = lee(f'{origen}/{n}', 200_000_000)
            with open(MEDIOS_WEB + n, 'wb') as f:
                f.write(datos)
            shutil.chown(MEDIOS_WEB + n, 'root', 'www-data')
            os.chmod(MEDIOS_WEB + n, 0o640)


def publicar():
    nuevos = {}
    for f in FUENTES:
        datos = lee(TRABAJO + f, 400_000)
        with open(AQUI + f, 'rb') as x:
            if x.read() != datos:
                nuevos[f] = datos
    medios()
    if not nuevos:
        return True, 'No había cambios que publicar.'
    version = f'{VERSIONES}{int(time.time() * 1000)}/'
    os.makedirs(version)
    for f in nuevos:
        shutil.copy2(AQUI + f, version + f)
    try:
        for f, datos in nuevos.items():
            with open(AQUI + f, 'wb') as x:
                x.write(datos)
            if f.endswith('.js'):
                code, salida = orden('node', '--check', AQUI + f)
                if code:
                    raise ValueError(f'error de sintaxis en {f}')
        arma()
        fallo = prueba()
        if fallo:
            raise ValueError('la prueba en navegador falló: ' + fallo)
    except (ValueError, OSError, subprocess.TimeoutExpired) as e:
        for f in nuevos:
            shutil.copy2(version + f, AQUI + f)
        shutil.rmtree(version)
        arma()
        return False, f'No se publicó, la web sigue como estaba: {e}'
    return True, 'Publicado (' + ', '.join(nuevos) + '). Pulsa Ctrl+F5 para verlo.'


def deshacer():
    hay = sorted(os.listdir(VERSIONES)) if os.path.isdir(VERSIONES) else []
    if not hay:
        return False, 'No hay cambios que deshacer.'
    version = VERSIONES + hay[-1] + '/'
    for f in os.listdir(version):
        shutil.copy2(version + f, AQUI + f)
    shutil.rmtree(version)
    arma()
    return True, 'Deshecho el último cambio. Pulsa Ctrl+F5.'


def main():
    try:
        pedido = json.loads(lee(TRABAJO + '.pedido', 2000))
    except (OSError, ValueError):
        pedido = {}
    try:
        os.unlink(TRABAJO + '.pedido')
    except OSError:
        return
    try:
        ok, texto = deshacer() if pedido.get('accion') == 'deshacer' else publicar()
    except Exception as e:
        ok, texto = False, f'No se pudo publicar: {e}'
    tmp = TRABAJO + '.resultado.tmp'
    if os.path.lexists(tmp):
        os.unlink(tmp)
    with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o644), 'w') as f:
        json.dump({'id': str(pedido.get('id'))[:40], 'ok': ok, 'texto': texto[:700]}, f)
    os.replace(tmp, TRABAJO + '.resultado')


main()
