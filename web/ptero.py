"""Paneles Pterodactyl añadidos desde la web. Solo lectura: lista servidores. La clave nunca vuelve al navegador."""
import ipaddress
import json
import os
import re
import socket
import urllib.error
import urllib.request
from urllib.parse import urlsplit

ARCHIVO = '/var/lib/stormz-chat/paneles.json'
VALOR = re.compile(r'^[\x21-\x7e]{0,500}$')


class Fallo(Exception):
    pass


class SinSaltos(urllib.request.HTTPRedirectHandler):
    # seguir una redirección enviaría la clave a otro sitio
    def redirect_request(self, *a):
        return None


ABRE = urllib.request.build_opener(SinSaltos)


def leer():
    try:
        with open(ARCHIVO) as f:
            return json.load(f)
    except (OSError, ValueError):
        return []


def guardar(paneles):
    with os.fdopen(os.open(ARCHIVO + '.tmp', os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as f:
        json.dump(paneles, f)
    os.replace(ARCHIVO + '.tmp', ARCHIVO)


def publica(url):
    """Solo https hacia direcciones de internet, nunca hacia la propia VPS o redes privadas."""
    u = urlsplit(url)
    try:
        if u.scheme != 'https' or not u.hostname or u.username:
            raise ValueError
        ips = {i[4][0] for i in socket.getaddrinfo(u.hostname, u.port or 443)}
    except (ValueError, OSError):
        raise Fallo('Escribe la dirección del panel, por ejemplo https://panel.midominio.com')
    if not all(ipaddress.ip_address(ip).is_global for ip in ips):
        raise Fallo('Esa dirección no es pública.')
    return f'https://{u.netloc}'


def servidores(p):
    cab = {'Authorization': 'Bearer ' + p['clave'], 'Accept': 'application/json', 'User-Agent': 'StormzStudio'}
    if p.get('cf_id'):
        cab.update({'CF-Access-Client-Id': p['cf_id'], 'CF-Access-Client-Secret': p.get('cf_secreto', '')})
    try:
        with ABRE.open(urllib.request.Request(publica(p['url']) + '/api/client', headers=cab), timeout=15) as r:
            datos = json.load(r)['data']
        return [{'nombre': s['attributes']['name'], 'id': s['attributes']['identifier'],
                 'texto': (s['attributes'].get('description') or '')[:120],
                 'mal': bool(s['attributes'].get('is_suspended')) or str(s['attributes'].get('status')) in ('suspended', 'install_failed', 'reinstall_failed')} for s in datos]
    except urllib.error.HTTPError as e:
        raise Fallo({401: 'El panel rechazó la clave. Usa una clave de cuenta (empieza por ptlc_).',
                     403: 'El panel negó el acceso (403). Si usa Cloudflare Access, añade su token de servicio.',
                     302: 'El panel pide iniciar sesión (Cloudflare Access). Añade su token de servicio.'}.get(e.code, f'El panel respondió {e.code}.'))
    except (OSError, ValueError, KeyError, TypeError):
        raise Fallo('No se pudo leer el panel. Revisa la dirección.')


def estado(p, ident):
    """'running', 'offline'… o None si el panel no lo dice."""
    if not re.fullmatch(r'[\w-]{1,40}', str(ident)):
        return None
    cab = {'Authorization': 'Bearer ' + p['clave'], 'Accept': 'application/json', 'User-Agent': 'StormzStudio'}
    if p.get('cf_id'):
        cab.update({'CF-Access-Client-Id': p['cf_id'], 'CF-Access-Client-Secret': p.get('cf_secreto', '')})
    try:
        with ABRE.open(urllib.request.Request(publica(p['url']) + f'/api/client/servers/{ident}/resources', headers=cab), timeout=10) as r:
            return str(json.load(r)['attributes']['current_state'])
    except (OSError, ValueError, KeyError, TypeError, Fallo):
        return None


def lista():
    salida = []
    for p in leer():
        fila = {'nombre': p['nombre'], 'url': p['url'], 'servidores': [], 'error': ''}
        try:
            fila['servidores'] = servidores(p)
        except Fallo as e:
            fila['error'] = str(e)
        salida.append(fila)
    return {'paneles': salida}


def agrega(d):
    p = {k: str(d.get(k) or '').strip() for k in ('nombre', 'url', 'clave', 'cf_id', 'cf_secreto')}
    p['nombre'] = p['nombre'][:40]
    if not p['nombre'] or not p['clave']:
        raise Fallo('Faltan el nombre o la clave de API.')
    if not all(VALOR.match(p[k]) for k in ('clave', 'cf_id', 'cf_secreto')):
        raise Fallo('La clave tiene caracteres no válidos.')
    p['url'] = publica(p['url'])
    paneles = leer()
    if any(x['nombre'].lower() == p['nombre'].lower() for x in paneles):
        raise Fallo('Ya hay un panel con ese nombre.')
    servidores(p)  # solo se guarda si conecta
    guardar(paneles + [p])
    return lista()


def quita(d):
    guardar([p for p in leer() if p['nombre'] != d.get('nombre')])
    return lista()
