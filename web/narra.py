#!/opt/stormz-voz2/bin/python
"""Deja preparada la voz de la cinemática antes de que la abras: así texto y voz empiezan a la vez.
Corre cada pocos minutos (stormz-narra.timer). La voz la sintetiza Microsoft (servicio no oficial), con Kokoro local de respaldo; si nada cambió, no hace nada."""
import hashlib
import http.client
import json
import os
import re
import socket
import subprocess
import time
import wave
from datetime import datetime
from zoneinfo import ZoneInfo

CARPETA = '/var/lib/stormz-chat/voz'
MODELOS = '/opt/stormz-voz2/modelos/'
VOZ = 'en-US-AndrewMultilingualNeural'
DIAS = ('lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo')
MESES = ('enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre')


class Enchufe(http.client.HTTPConnection):
    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX)
        self.sock.settimeout(self.timeout)
        self.sock.connect('/run/stormz/chat.sock')


def resumen():
    c = Enchufe('x', timeout=60)
    c.request('GET', '/resumen')
    return json.load(c.getresponse())


def cuantos(n, uno, varios):
    return uno if n == 1 else f'{n} {varios}'


def guion(r, ya):
    """Una lista de frases por escena, en el orden de las escenas. Frases cortas: las que no cambian no se repiten."""
    j, c, y, t = r.get('juegos') or [], r.get('claude') or {}, r.get('youtube') or {}, r.get('tiktok') or {}
    saludo = 'Buenas noches' if ya.hour < 5 or ya.hour >= 19 else 'Buenos días' if ya.hour < 12 else 'Buenas tardes'
    uno = [f'{saludo}, Stormz.', f'Hoy es {DIAS[ya.weekday()]} {ya.day} de {MESES[ya.month - 1]}. Te cuento cómo vas.']
    if j:
        suma = lambda k: sum(g.get(k) or 0 for g in j)
        dos = [f'En Roblox hay {cuantos(suma("jugando"), "una persona jugando", "personas jugando")} ahora.' if suma('jugando') else 'En Roblox no hay nadie jugando ahorita.',
               f'Llevas {cuantos(suma("visitas"), "una visita", "visitas")} en total' + (f', y {suma("hoy")} de hoy.' if suma('hoy') > 0 else '.')]
        top = max(j, key=lambda g: g.get('visitas') or 0)
        if top.get('visitas'):
            limpio = ' '.join(re.sub(r'\[.*?\]|[^\w\s\'-]', ' ', top['nombre']).split())
            dos.append(f'El que más visitan es {limpio}.')
    else:
        dos = ['Todavía no veo juegos de Roblox.']
    tres = []
    if c.get('semana'):
        tres.append(f'De Claude te queda el {max(0, 100 - c["semana"]["pct"])} por ciento de la semana.')
    m = c.get('mensajes') or 0
    tres.append(f'Hoy le has escrito {cuantos(m, "una vez", "veces")}.' if m else 'Hoy todavía no le has escrito.')
    cuatro = []
    if y.get('suscriptores') is not None:
        cuatro.append(f'En YouTube tienes {cuantos(y["suscriptores"], "un suscriptor", "suscriptores")}.')
    if t.get('seguidores') is not None:
        cuatro.append(f'En TikTok, {cuantos(t["seguidores"], "un seguidor", "seguidores")}.' if t['seguidores'] else 'En TikTok todavía no tienes seguidores.')
    cuatro = cuatro or ['Todavía no puedo leer tus canales.']
    i, g = r.get('ingresos') or {}, r.get('ganancias') or {}
    usd = sum(v for v in (i.get('estimatedRevenue') if i.get('conectado') and not i.get('error') and i.get('monetizado') else None,
                          (g.get('roblox') or {}).get('usd'), g.get('tiktok')) if v)
    mxn = g.get('mxn')
    cinco = [f'En los últimos veintiocho días has ganado unos {round(usd * mxn if mxn else usd)} {"pesos" if mxn else "dólares"}.'
             if usd > 0 else 'Todavía no hay ganancias, pero ya van a llegar.']
    return [uno, dos, tres, cuatro, cinco, ['Eso es todo. Vamos a crear.']]


def huella(*partes):
    return hashlib.sha1('|'.join(map(str, partes)).encode()).hexdigest()


def a_mp3(origen, destino):
    """Mono y sin el silencio del final, para que una escena no espere a nada."""
    subprocess.run(['ffmpeg', '-y', '-nostdin', '-v', 'error', '-i', origen, '-af', 'areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.12,areverse',
                    '-ac', '1', '-b:a', '64k', '-f', 'mp3', destino + '.tmp'], check=True)
    os.replace(destino + '.tmp', destino)
    os.remove(origen)


def habla(texto, mp3):
    """Voz neuronal de Microsoft (la del lector de Edge): gratis y no oficial. El texto sale de la VPS para sintetizarse."""
    import asyncio
    import edge_tts
    for intento in range(4):
        try:
            asyncio.run(asyncio.wait_for(edge_tts.Communicate(texto, VOZ).save(mp3 + '.crudo'), 30))
            break
        except Exception:
            if intento == 3:
                raise
            time.sleep(2 + intento * 3)
    a_mp3(mp3 + '.crudo', mp3)


def respaldo(texto, mp3):
    import numpy
    from kokoro_onnx import Kokoro
    audio, hz = Kokoro(MODELOS + 'kokoro.onnx', MODELOS + 'voices.bin').create(texto, voice='em_alex', speed=1.05, lang='es-419')
    with wave.open(mp3 + '.crudo', 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(hz)
        w.writeframes((numpy.clip(audio, -1, 1) * 32767).astype(numpy.int16).tobytes())
    a_mp3(mp3 + '.crudo', mp3)


def main():
    os.makedirs(CARPETA, exist_ok=True)
    r = resumen()
    if r.get('error'):
        raise SystemExit(r['error'])
    escenas = guion(r, datetime.now(ZoneInfo('America/Mexico_City')))
    nombres = [huella(VOZ, *e) for e in escenas]
    try:
        for frases, nombre in zip(escenas, nombres):
            mp3 = f'{CARPETA}/{nombre}.mp3'
            if os.path.exists(mp3):
                os.utime(mp3)
            else:
                habla(' '.join(frases), mp3)
    except Exception as e:
        print('Microsoft no respondió:', type(e).__name__)
        # nunca se mezclan dos voces: si lo anterior aún vale se deja; si no, todo con la voz local
        if os.path.exists(CARPETA + '/cine.json') and time.time() - os.path.getmtime(CARPETA + '/cine.json') < 3000:
            return
        nombres = [huella('respaldo', n) for n in nombres]
        for frases, nombre in zip(escenas, nombres):
            respaldo(' '.join(frases), f'{CARPETA}/{nombre}.mp3')
    with open(CARPETA + '/cine.tmp', 'w') as f:
        json.dump({'resumen': r, 'audios': nombres, 'a': time.time()}, f, ensure_ascii=False)
    os.replace(CARPETA + '/cine.tmp', CARPETA + '/cine.json')
    for n in os.listdir(CARPETA):
        ruta = f'{CARPETA}/{n}'
        if n != 'cine.json' and time.time() - os.path.getmtime(ruta) > 3 * 86400:
            os.remove(ruta)


if __name__ == '__main__':
    main()
