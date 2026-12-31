#!/usr/bin/env python3
"""Abre Studio ("abrir") o, si lleva 3 minutos congelado, lo cierra y lo vuelve a abrir."""
import calendar
import glob
import json
import os
import re
import subprocess
import sys
import time

REGISTROS = '/home/usuario/.var/app/org.vinegarhq.Vinegar/data/vinegar/appdata/Roblox/logs/*Studio*last.log'


def corriendo():
    return subprocess.run(['pgrep', '-u', 'roblox', '-f', 'RobloxStudioBeta.exe'], capture_output=True).returncode == 0


def congelado():
    logs = glob.glob(REGISTROS)
    if not logs:
        return False
    cuando, hilo, despues = None, None, False
    with open(max(logs, key=os.path.getmtime), errors='replace') as f:
        for linea in f:
            m = re.match(r'(\S{19})\S*Z,[\d.]+,([0-9a-f]{4}),', linea)
            if 'Hang In Progress' in linea and m:
                t = re.search(r'_mod_faulting_tid: (\d+)', linea)
                if t:
                    cuando, hilo, despues = calendar.timegm(time.strptime(m.group(1), '%Y-%m-%dT%H:%M:%S')), '%04x' % int(t.group(1)), False
            elif m and m.group(2) == hilo:
                despues = True  # el hilo principal volvió a escribir: se recuperó
    return cuando is not None and not despues and time.time() - cuando > 180


def abre(juego=None):
    subprocess.run(['systemctl', 'reset-failed', 'roblox-studio-app'], capture_output=True)
    env = {'HOME': '/home/usuario', 'DISPLAY': ':0', 'XDG_RUNTIME_DIR': '/run/user/1000',
           'DBUS_SESSION_BUS_ADDRESS': 'unix:path=/run/user/1000/bus', 'LIBGL_ALWAYS_SOFTWARE': '1',
           'XDG_DATA_DIRS': '/var/lib/flatpak/exports/share:/usr/local/share:/usr/share'}
    subprocess.run(['systemd-run', '--unit=roblox-studio-app', '--uid=roblox', '--gid=roblox', '--collect',
                    '-p', 'CPUWeight=20', '-p', 'MemoryMax=5G'] + [f'--setenv={k}={v}' for k, v in env.items()]
                   + ['/usr/bin/flatpak', 'run', '--env=LP_NUM_THREADS=1', 'org.vinegarhq.Vinegar', 'run']
                   + (['-task', 'EditPlace', '-placeId', str(juego[0]), '-universeId', str(juego[1])] if juego else []), check=False)  # si otro ya lo abrió, no pasa nada


def pedido():
    """Lo que pidió la web; solo se acepta un juego de la lista propia. Con Studio ya abierto no se toca (puede haber trabajo sin guardar)."""
    try:
        with open('/var/lib/stormz-chat/abre-studio') as f:
            lugar = int(f.read(30).strip() or 0)
        with open('/var/www/stormz/datos.json') as f:
            return next(((g['lugar'], g['id']) for g in json.load(f)['juegos'] if g.get('lugar') == lugar), None)
    except (OSError, ValueError, KeyError):
        return None


if sys.argv[1:] in (['abrir'], ['pedido']):
    if not corriendo():
        abre(pedido() if sys.argv[1] == 'pedido' else None)
elif corriendo() and congelado():
    print('Studio congelado: se reinicia', flush=True)
    subprocess.run(['pkill', '-KILL', '-u', 'roblox', '-f', 'RobloxStudioBeta.exe'])
    subprocess.run(['systemctl', 'stop', 'roblox-studio-app'], capture_output=True)
    # parar la unidad no basta: el encierro de flatpak sigue con ventanas fantasma y gigas de memoria
    subprocess.run(['runuser', '-u', 'roblox', '--', 'env', 'XDG_RUNTIME_DIR=/run/user/1000', 'flatpak', 'kill', 'org.vinegarhq.Vinegar'], capture_output=True)
    time.sleep(10)
    abre(pedido())      # vuelve con el último juego pedido, no a la pantalla de inicio
