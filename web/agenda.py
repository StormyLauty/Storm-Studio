"""Agenda de Stormz Studio: citas, avisos un día antes y notificaciones al teléfono.

La usan el servicio del chat (web, Windows e iPhone) y la herramienta con la que Claude agenda."""
import base64
import fcntl
import json
import os
import re
import threading
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

CARPETA = os.environ.get('STZ_AGENDA', '/var/lib/stormz-chat')
ZONA = ZoneInfo('America/Mexico_City')
CONTACTO = 'https://tu-servidor.example.com'
COLORES = ('rosa', 'violeta', 'azul', 'verde', 'naranja')
# solo servicios de avisos conocidos: así una suscripción falsa no hace que el servidor llame a donde quiera
SERVICIOS = ('.push.apple.com', 'fcm.googleapis.com', 'updates.push.services.mozilla.com', '.notify.windows.com')
DIAS = ('lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo')
MESES = ('ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic')


class Fallo(Exception):
    pass


def ahora():
    return datetime.now(ZONA).replace(tzinfo=None)


@contextmanager
def abierta(escribir=False):
    """Candado entre procesos: el chat y la herramienta de Claude escriben el mismo archivo."""
    with open(f'{CARPETA}/agenda.candado', 'a') as c:
        fcntl.flock(c, fcntl.LOCK_EX)
        try:
            with open(f'{CARPETA}/agenda.json') as f:
                d = json.load(f)
        except FileNotFoundError:
            d = {}
        d.setdefault('citas', [])
        d.setdefault('avisos', [])
        d.setdefault('telefonos', [])
        yield d
        if escribir:
            tmp = f'{CARPETA}/agenda.tmp'
            with open(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as f:
                json.dump(d, f, ensure_ascii=False)
            os.replace(tmp, f'{CARPETA}/agenda.json')


def _momento(fecha, hora):
    try:
        return datetime.strptime(f'{fecha} {hora}', '%Y-%m-%d %H:%M')
    except (ValueError, TypeError):
        raise Fallo('La fecha va como AAAA-MM-DD y la hora como HH:MM.')


def publica(c):
    return {k: c[k] for k in ('id', 'titulo', 'fecha', 'hora', 'duracion', 'nota', 'color', 'por')}


def citas(desde=None, hasta=None):
    with abierta() as d:
        l = [publica(c) for c in d['citas'] if (not desde or c['fecha'] >= desde) and (not hasta or c['fecha'] <= hasta)]
    return sorted(l, key=lambda c: (c['fecha'], c['hora']))


def guarda(x, por='tu'):
    """Crea una cita, o cambia la que tenga ese id; solo toca los campos que lleguen."""
    with abierta(True) as d:
        ident = str(x.get('id') or '')
        c = next((c for c in d['citas'] if c['id'] == ident), None)
        if ident and not c:
            raise Fallo('Esa cita ya no existe.')
        nueva = not c
        c = dict(c) if c else {'id': uuid.uuid4().hex[:10], 'titulo': '', 'fecha': '', 'hora': '09:00', 'duracion': 60, 'nota': '',
                               'color': COLORES[len(d['citas']) % len(COLORES)], 'por': por, 'creada': '', 'avisada': ''}
        for campo, largo in (('titulo', 120), ('nota', 600)):
            if x.get(campo) is not None:
                c[campo] = ' '.join(str(x[campo]).split())[:largo]
        for campo in ('fecha', 'hora'):
            if x.get(campo):
                c[campo] = str(x[campo])
        if x.get('color') in COLORES:
            c['color'] = x['color']
        if x.get('duracion') is not None:
            try:
                c['duracion'] = max(5, min(1440, int(x['duracion'])))
            except (ValueError, TypeError):
                raise Fallo('La duración va en minutos.')
        if not c['titulo']:
            raise Fallo('Falta el nombre de la cita.')
        m = _momento(c['fecha'], c['hora'])
        c['fecha'], c['hora'] = m.strftime('%Y-%m-%d'), m.strftime('%H:%M')
        cuando = f"{c['fecha']} {c['hora']}"
        if nueva or cuando != c.get('para'):
            c['para'], c['avisada'], c['creada'] = cuando, '', ahora().isoformat(timespec='minutes')
            d['avisos'] = [a for a in d['avisos'] if a['cita'] != c['id']]
        if nueva:
            if len(d['citas']) >= 2000:
                raise Fallo('La agenda está llena.')
            d['citas'].append(c)
        else:
            d['citas'] = [c if o['id'] == c['id'] else o for o in d['citas']]
        return publica(c)


def quita(ident):
    with abierta(True) as d:
        antes = len(d['citas'])
        d['citas'] = [c for c in d['citas'] if c['id'] != ident]
        d['avisos'] = [a for a in d['avisos'] if a['cita'] != ident]
        if len(d['citas']) == antes:
            raise Fallo('Esa cita ya no existe.')
    return {'ok': True}


# ---------- avisos ----------
def texto_aviso(c, ya):
    m = _momento(c['fecha'], c['hora'])
    dias = (m.date() - ya.date()).days
    cuando = 'Hoy' if dias == 0 else 'Mañana' if dias == 1 else f'{DIAS[m.weekday()]} {m.day}'
    return f"{cuando} {c['hora']} · {c['titulo']}"


def pendientes(d, ya):
    """Un día antes. Si la cita se apuntó con menos de un día, una hora antes (avisar al crearla no sirve de nada)."""
    for c in d['citas']:
        m = _momento(c['fecha'], c['hora'])
        if c['avisada'] or m <= ya:
            continue
        tarde = c['creada'] and datetime.fromisoformat(c['creada']) > m - timedelta(days=1)
        if ya >= m - (timedelta(hours=1) if tarde else timedelta(days=1)):
            yield c


def revisa(manda=None):
    ya = ahora()
    nuevos = []
    with abierta(True) as d:
        for c in list(pendientes(d, ya)):
            c['avisada'] = ya.isoformat(timespec='minutes')
            aviso = {'id': uuid.uuid4().hex[:10], 'cita': c['id'], 'texto': texto_aviso(c, ya), 'cuando': time.time()}
            d['avisos'] = (d['avisos'] + [aviso])[-30:]
            nuevos.append(aviso)
    for a in nuevos:
        (manda or envia_telefonos)('Recordatorio', a['texto'])
    return nuevos


# ---------- teléfono (Web Push) ----------
def _vapid():
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    ruta = f'{CARPETA}/vapid.pem'
    if not os.path.exists(ruta):
        pem = ec.generate_private_key(ec.SECP256R1()).private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                                                    serialization.NoEncryption())
        with open(os.open(ruta, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'wb') as f:
            f.write(pem)
    with open(ruta, 'rb') as f:
        k = serialization.load_pem_private_key(f.read(), None)
    punto = k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return ruta, base64.urlsafe_b64encode(punto).decode().rstrip('=')


def suscribe(s):
    try:
        url, p256, auth = str(s['endpoint']), str(s['keys']['p256dh']), str(s['keys']['auth'])
    except (KeyError, TypeError):
        raise Fallo('El teléfono no mandó una suscripción válida.')
    u = urlsplit(url)
    valido = u.scheme == 'https' and u.port in (None, 443) and any(u.hostname == h or (h.startswith('.') and str(u.hostname).endswith(h)) for h in SERVICIOS)
    if not valido or len(url) > 1000 or not re.fullmatch(r'[\w=+/-]{20,200}', p256) or not re.fullmatch(r'[\w=+/-]{8,60}', auth):
        raise Fallo('El teléfono no mandó una suscripción válida.')
    with abierta(True) as d:
        d['telefonos'] = ([t for t in d['telefonos'] if t['endpoint'] != url] + [{'endpoint': url, 'keys': {'p256dh': p256, 'auth': auth}}])[-6:]
    return {'ok': True}


def envia_telefonos(titulo, texto, ir='#/agenda'):
    with abierta() as d:
        telefonos = list(d['telefonos'])
    if not telefonos:
        return 0
    from pywebpush import WebPushException, webpush
    ruta, _ = _vapid()
    enviados, muertos = 0, []
    for t in telefonos:
        try:
            webpush(t, json.dumps({'titulo': titulo, 'texto': texto, 'ir': ir}), vapid_private_key=ruta, vapid_claims={'sub': CONTACTO}, ttl=86400, timeout=15)
            enviados += 1
        except WebPushException as e:
            if e.response is not None and e.response.status_code in (404, 410):
                muertos.append(t['endpoint'])
        except Exception:
            pass
    if muertos:
        with abierta(True) as d:
            d['telefonos'] = [t for t in d['telefonos'] if t['endpoint'] not in muertos]
    return enviados


# ---------- rutas del servicio ----------
def datos():
    with abierta() as d:
        avisos = [a for a in d['avisos'] if time.time() - a['cuando'] < 2 * 86400]
        telefonos = len(d['telefonos'])
    return {'citas': citas(), 'avisos': avisos, 'telefonos': telefonos, 'llave': _vapid()[1], 'hoy': ahora().strftime('%Y-%m-%d')}


def ruta_guarda(x):
    return {'cita': guarda(x)}


def ruta_quita(x):
    return quita(str(x.get('id') or ''))


def ruta_prueba(x=None):
    n = envia_telefonos('Stormz Studio', 'Así se verán tus recordatorios ✨')
    return {'enviados': n} if n else {'error': 'No se pudo enviar. Activa los avisos en el teléfono.'}


def vigila():
    def bucle():
        while True:
            try:
                revisa()
            except Exception as e:
                print(f'avisos: {type(e).__name__}', flush=True)
            time.sleep(60)
    threading.Thread(target=bucle, daemon=True).start()
