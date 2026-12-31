#!/usr/bin/env python3
"""Chat de Stormz Studio: Claude sin acceso a archivos ni a la shell; como mucho usa los subagentes creados en la web.

Escucha en un socket que solo nginx puede abrir; la contraseña la pide nginx."""
import pasos
from datetime import datetime
import json
import os
import re
import socketserver
import threading
import uuid
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlsplit

import adjuntos
import agenda
import apps
import avisos
import extras
import web
import ingresos
import motor
import resumen
import gym
import robux
import tiktok_oficial
import ptero
import studio_web
import mapas

SOCKET = os.environ.get('STZ_SOCKET', '/run/stormz/chat.sock')
CARPETA = '/var/lib/stormz-chat'
CHATS = os.path.expanduser('~/.claude/projects/-var-lib-stormz-chat')
CAMBIOS = threading.Lock()


def _hora(d):
    try:
        return datetime.fromisoformat(d['timestamp'].replace('Z', '+00:00')).timestamp()
    except (KeyError, ValueError, AttributeError):
        return 0


def mensajes(ident):
    """El historial: tus mensajes y, por cada respuesta, un turno con su texto y sus pasos en orden."""
    salida, turno, antes, pedido = [], None, 0, 0
    try:
        base = next((b for b in (CHATS, web.CHATS) if os.path.exists(f'{b}/{ident}.jsonl')), apps.CHATS)
        with open(f'{base}/{ident}.jsonl', errors='replace') as f:
            for linea in f:
                d = json.loads(linea)
                a = d.get('attachment') or {}
                if d.get('type') == 'attachment' and a.get('type') == 'queued_command' and a.get('commandMode') == 'prompt' and not d.get('isSidechain'):
                    # mensaje que mandaste mientras trabajaba: va en su sitio, dentro de la respuesta
                    c = a.get('prompt')
                    c = [{'type': 'text', 'text': c}] if isinstance(c, str) else c or []
                    t = '\n'.join(x.get('text', '') for x in c if x.get('type') == 'text' and not x.get('text', '').startswith('\u2063'))
                    if t.strip():
                        if turno:
                            pasos.Turno(turno['b']).tu(t)
                        else:
                            salida.append({'yo': True, 't': t})
                            pedido = _hora(d)
                    continue
                if d.get('type') not in ('user', 'assistant') or d.get('isMeta') or d.get('isSidechain'):
                    continue
                c = d.get('message', {}).get('content')
                c = [{'type': 'text', 'text': c}] if isinstance(c, str) else c or []
                ahora = _hora(d)
                if d['type'] == 'user':
                    for x in c:
                        if x.get('type') == 'tool_result' and turno:
                            pasos.Turno(turno['b']).resultado(x.get('tool_use_id'), x.get('content'), x.get('is_error'), ahora)
                    t = '\n'.join(x.get('text', '') for x in c if x.get('type') == 'text' and not x.get('text', '').startswith('\u2063'))
                    if t.strip() and not t.startswith('[Request interrupted by user'):
                        salida.append({'yo': True, 't': t})
                        turno, pedido = None, ahora
                else:
                    for x in c:
                        if not turno:
                            turno = {'yo': False, 't': '', 'b': [], 'dur': 0}
                            salida.append(turno)
                        w = pasos.Turno(turno['b'])
                        if x.get('type') == 'text' and x.get('text', '').strip():
                            w.texto(x['text'], nuevo=True)
                            turno['t'] += ('\n\n' if turno['t'] else '') + x['text']
                        elif x.get('type') == 'thinking':
                            w.pensar(antes or ahora)
                            w.pensando(x.get('thinking', ''))
                            w.deja_de_pensar(ahora)
                        elif x.get('type') == 'tool_use':
                            w.paso(x.get('id'), x.get('name'), x.get('input'), ahora)
                    if turno and pedido and ahora:
                        turno['dur'] = max(0, ahora - pedido)
                antes = ahora
    except (OSError, ValueError):
        pass
    for m in salida:
        if not m['yo']:
            pasos.Turno(m['b']).cierra()
    return [m for m in salida if m['yo'] or m['t'] or any(x['k'] in ('paso', 'yo') for x in m['b'])]


def mapa_de(t):
    mapas.encola(t['chat'], t['ambito'], t.get('titulo') or 'Chat', mensajes)


motor.AL_TERMINAR = mapa_de


RUTAS = {'/studio/abre': studio_web.abre, '/avisos/leido': avisos.leido, '/apps/deshacer': apps.deshacer, '/agenda/guarda': agenda.ruta_guarda, '/agenda/quita': agenda.ruta_quita,
         '/agenda/suscribe': agenda.suscribe, '/agenda/prueba': agenda.ruta_prueba,
         '/enviar': motor.envia, '/parar': motor.parar, '/ahora': motor.ahora, '/agente/idea': motor.idea,
         '/agente/guarda': motor.guarda_agente, '/agente/quita': motor.quita_agente,
         '/robux/clave': robux.conecta, '/robux/quita': robux.quita,
         '/tiktok/ganancia': resumen.anota,
         '/redes': resumen.conecta,
         '/gym/plan': gym.guarda_plan, '/gym/marca': gym.marca, '/gym/peso': gym.peso, '/gym/pesaje': gym.pesaje,
         '/categorias/crea': motor.crea_categoria, '/categorias/quita': motor.quita_categoria,
         '/web/deshacer': web.deshacer,
         '/youtube/prepara': ingresos.prepara, '/youtube/quita': ingresos.quita,
         '/tiktok/prepara': tiktok_oficial.prepara, '/tiktok/quita': tiktok_oficial.quita}


class Peticion(BaseHTTPRequestHandler):
    def responde(self, datos, codigo=200):
        cuerpo = json.dumps(datos, ensure_ascii=False).encode()
        self.send_response(codigo)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(cuerpo)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(cuerpo)

    def archivo(self, camino, nombre):
        try:
            with open(os.open(camino, os.O_RDONLY | os.O_NOFOLLOW), 'rb') as f:
                cuerpo = f.read()
        except OSError:
            return self.responde({'error': 'Ese archivo ya no existe.'}, 404)
        foto = nombre.endswith('.png')
        self.send_response(200)
        self.send_header('Content-Type', 'image/png' if foto else 'application/octet-stream')
        self.send_header('Content-Length', str(len(cuerpo)))
        self.send_header('Content-Disposition', f'{"inline" if foto else "attachment"}; filename="{nombre}"')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(cuerpo)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path.startswith('/extras'):
            try:
                if url.path == '/extras/buscar':
                    return self.responde({'plugins': extras.busca(parse_qs(url.query).get('q', [''])[0])})
                if url.path == '/extras/ptero':
                    return self.responde(ptero.lista())
                return self.responde(extras.puesto())
            except Exception:
                return self.responde({'error': 'No se pudo leer.'}, 500)
        if url.path in ('/youtube/vuelta', '/tiktok/vuelta'):
            texto = (ingresos if url.path == '/youtube/vuelta' else tiktok_oficial).vuelta(parse_qs(url.query))
            cuerpo = f'<!doctype html><meta charset="utf-8"><body style="font:18px sans-serif;background:#05050c;color:#eee;text-align:center;padding:18vh 20px"><p>{texto}</p><p><a style="color:#9d9bff" href="/stormz/">Volver a Stormz Studio</a></p>'.encode()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(cuerpo)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            return self.wfile.write(cuerpo)
        if url.path == '/agenda':
            try:
                return self.responde(agenda.datos())
            except Exception:
                return self.responde({'error': 'No se pudo leer la agenda.'})
        # la voz de la cinemática ya viene preparada por narra.py
        if url.path == '/cine':
            try:
                with open(CARPETA + '/voz/cine.json', encoding='utf-8') as f:
                    return self.responde(json.load(f))
            except (OSError, ValueError):
                return self.responde({'error': 'Todavía no hay voz preparada.'})
        if re.fullmatch(r'/voz/[0-9a-f]{40}\.mp3', url.path):
            try:
                with open(CARPETA + url.path, 'rb') as f:
                    audio = f.read()
            except OSError:
                return self.responde({'error': 'no existe'}, 404)
            self.send_response(200)
            self.send_header('Content-Type', 'audio/mpeg')
            self.send_header('Content-Length', str(len(audio)))
            self.end_headers()
            return self.wfile.write(audio)
        if url.path == '/gym':
            try:
                return self.responde(gym.datos())
            except Exception:
                return self.responde({'error': 'No se pudo leer el gym.'})
        hecho = re.fullmatch(r'/construido/([0-9a-f]{12})/([A-Za-z0-9_][A-Za-z0-9_.\-]{0,70})', url.path)
        if hecho:
            return self.archivo(f'/var/lib/stormz-chat/construido/{hecho[1]}/{hecho[2]}', hecho[2])
        de_mapa = re.fullmatch(r'/mapa/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})', url.path)
        if de_mapa:
            r = mapas.datos(de_mapa[1])
            if not r['nodos'] and mensajes(de_mapa[1]):  # chat de antes: se le hace ahora
                mapas.encola(de_mapa[1], motor.lee('secciones.json', {}).get(de_mapa[1], 'claude'), 'Chat', mensajes)
                r['haciendo'] = True
            return self.responde(r)
        if url.path == '/categorias':
            return self.responde(motor.categorias())
        if url.path == '/avisos':
            try:
                return self.responde(avisos.datos())
            except Exception:
                return self.responde({'error': 'No se pudieron leer los avisos.'})
        if url.path == '/robux':
            try:
                return self.responde(robux.datos())
            except Exception:
                return self.responde({'error': 'No se pudo leer Roblox.'})
        if url.path == '/resumen':
            try:
                return self.responde(resumen.resumen())
            except Exception:
                return self.responde({'error': 'No se pudo armar el resumen.'})
        if url.path == '/estado':
            try:
                return self.responde(motor.estado(parse_qs(url.query).get('ambito', ['claude'])[0]))
            except motor.Fallo as e:
                return self.responde({'error': str(e)})
        try:
            ident = str(uuid.UUID(self.path.removeprefix('/chat/')))
        except ValueError:
            return self.responde({'error': 'no existe'}, 404)
        self.responde({'mensajes': mensajes(ident)})

    def do_POST(self):
        # la cabecera propia impide que otra página envíe mensajes usando tu sesión
        largo = int(self.headers.get('Content-Length') or 0)
        ruta = self.path
        if ruta.startswith('/adjunta?') and self.headers.get('X-Stormz') == '1':
            try:
                return self.responde(adjuntos.guarda(parse_qs(urlsplit(ruta).query).get('nombre', [''])[0], self.rfile, largo))
            except adjuntos.Fallo as e:
                return self.responde({'error': str(e)})
            except OSError:
                return self.responde({'error': 'No se pudo guardar el archivo.'})
        if ruta.startswith('/extras/sube?') and self.headers.get('X-Stormz') == '1' and 0 < largo <= 8_000_000:
            try:
                datos = self.rfile.read(largo)
                with CAMBIOS:
                    return self.responde(extras.sube(parse_qs(urlsplit(ruta).query).get('nombre', [''])[0], datos))
            except extras.Fallo as e:
                return self.responde({'error': str(e)})
            except Exception:
                return self.responde({'error': 'No se pudo instalar el archivo.'})
        if not (ruta in RUTAS or ruta.startswith('/extras/')) or self.headers.get('X-Stormz') != '1' or not 0 < largo <= (400_000 if ruta == '/enviar' else 32000):
            return self.responde({'error': 'petición no válida'}, 400)
        if ruta.startswith('/extras/'):
            try:
                d = json.loads(self.rfile.read(largo))
                with CAMBIOS:
                    if ruta in ('/extras/ptero', '/extras/quita-ptero'):
                        return self.responde((ptero.agrega if ruta == '/extras/ptero' else ptero.quita)(d))
                    return self.responde(extras.haz(ruta[8:], d))
            except (extras.Fallo, ptero.Fallo) as e:
                return self.responde({'error': str(e)})
            except Exception:
                return self.responde({'error': 'No se pudo hacer.'})
        try:
            d = json.loads(self.rfile.read(largo))
            self.responde(RUTAS[ruta](d))
        except (motor.Fallo, agenda.Fallo, resumen.Fallo, gym.Fallo, ingresos.Fallo, robux.Fallo, tiktok_oficial.Fallo) as e:
            self.responde({'error': str(e)})
        except Exception:
            self.responde({'error': 'No se pudo hacer.'})

    def log_message(self, *a):
        pass


class Servidor(socketserver.ThreadingUnixStreamServer):
    daemon_threads = True


# solo al ejecutarlo: importarlo no debe quitarle la conexión al servicio que está funcionando
if __name__ == '__main__':
    if os.path.exists(SOCKET):
        os.remove(SOCKET)
    os.makedirs(CARPETA, exist_ok=True)
    if 'STZ_SOCKET' not in os.environ:  # en las copias de prueba no se mandan avisos
        agenda.vigila()
        avisos.vigila()
        gym.vigila()
    with Servidor(SOCKET, Peticion) as s:
        os.chmod(SOCKET, 0o660)
        s.serve_forever()
