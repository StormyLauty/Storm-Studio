"""Campanita de Stormz: junta recordatorios, caídas de servidores, monetización y récords, ordenados por prioridad.

Prioridad 1 = urgente (algo se cayó), 2 = importante (cita, primer dinero), 3 = bueno saberlo (récords)."""
import threading
import time
import uuid
from datetime import datetime

import agenda
import ingresos
import motor
import ptero
import resumen

CANDADO = threading.RLock()
META = (10, 50, 100, 500, 1000, 5000, 10_000, 30_000, 50_000, 100_000, 500_000, 1_000_000, 10_000_000)
NOMBRES = {'visitas': 'Visitas en tus juegos', 'jugando': 'Jugadores a la vez', 'robux': 'Robux ganados', 'dia_robux': 'Mejor día en Robux',
           'youtube': 'Suscriptores de YouTube', 'tiktok': 'Seguidores de TikTok'}


def lee():
    d = motor.lee('avisos.json', {})
    d.setdefault('lista', [])
    d.setdefault('records', {})
    d.setdefault('servidores', {})
    d.setdefault('hitos', [])
    return d


def pon(d, clave, tipo, prioridad, titulo, texto, ir='', fiesta=0):
    """Apunta un aviso una sola vez por clave."""
    if clave in d['hitos']:
        return None
    d['hitos'] = (d['hitos'] + [clave])[-500:]
    a = {'id': uuid.uuid4().hex[:10], 'tipo': tipo, 'prioridad': prioridad, 'titulo': titulo, 'texto': texto, 'ir': ir,
         'fiesta': fiesta, 'cuando': int(time.time()), 'leido': False}
    d['lista'] = (d['lista'] + [a])[-60:]
    return a


def nivel(valor):
    return 3 if valor >= 100_000 else 2 if valor >= 1000 else 1


def mide(d, metricas):
    """Compara con lo mejor visto. La primera lectura solo sirve de base: no se festeja lo que ya estaba."""
    nuevos, hoy = [], datetime.now(agenda.ZONA).strftime('%Y-%m-%d')
    for k, v in metricas.items():
        if v is None:
            continue
        antes = d['records'].get(k)
        if antes is not None and v > antes:
            if k in ('jugando', 'dia_robux'):  # picos: cada récord propio cuenta, como mucho uno al día
                if v >= 2:
                    nuevos.append(pon(d, f'pico-{k}-{hoy}', 'record', 3, '🏆 Récord nuevo', f'{NOMBRES[k]}: {v:,}', fiesta=nivel(v * (10 if k == 'jugando' else 1))))
            else:  # acumulados: solo al cruzar una cifra redonda
                meta = max((m for m in META if antes < m <= v), default=None)
                if meta:
                    nuevos.append(pon(d, f'meta-{k}-{meta}', 'record', 3, '🎯 Meta alcanzada', f'{NOMBRES[k]}: {meta:,}', fiesta=nivel(meta)))
        d['records'][k] = max(v, antes or 0)
    return [n for n in nuevos if n]


def metricas():
    r = resumen.resumen()
    juegos, g = r.get('juegos') or [], r.get('ganancias') or {}
    m = {'visitas': sum(j['visitas'] for j in juegos) if juegos else None, 'jugando': sum(j['jugando'] for j in juegos) if juegos else None,
         'youtube': (r.get('youtube') or {}).get('suscriptores'), 'tiktok': (r.get('tiktok') or {}).get('seguidores'), 'robux': None, 'dia_robux': None}
    dinero = []
    if g.get('roblox'):
        m['robux'] = g['roblox']['robux']
        import robux
        dias = [sum(x) for x in zip(*[j['robux'] for j in robux.datos()['juegos'] if j.get('robux')])]
        m['dia_robux'] = max(dias, default=0)
        if m['robux'] > 0:
            dinero.append(('Roblox', f"{m['robux']:,} Robux"))
    if g.get('tiktok'):
        dinero.append(('TikTok', f"${g['tiktok']:,.2f} USD"))
    return m, dinero


def servidores(d):
    """Caída = un servidor que estaba encendido y ya no, o que el panel marca suspendido o roto."""
    nuevos, hora = [], int(time.time() // 3600)
    for p in ptero.leer():
        try:
            lista = ptero.servidores(p)
        except ptero.Fallo as e:
            nuevos.append(pon(d, f"panel-{p['nombre']}-{hora // 6}", 'error', 1, f"⚠️ No responde el panel {p['nombre']}", str(e), '#/minecraft'))
            continue
        for s in lista:
            k = f"{p['nombre']}/{s['id']}"
            estado = 'roto' if s.get('mal') else ptero.estado(p, s['id'])
            antes = d['servidores'].get(k)
            if estado == 'roto' and antes != 'roto':
                nuevos.append(pon(d, f'roto-{k}-{hora}', 'error', 1, f"⛔ Error en {s['nombre']}", 'El panel lo marca suspendido o con la instalación fallida.', '#/minecraft'))
            elif estado == 'offline' and antes == 'running':
                nuevos.append(pon(d, f'caido-{k}-{hora}', 'error', 1, f"⛔ Se apagó {s['nombre']}", 'Estaba encendido y ahora no responde.', '#/minecraft'))
            if estado:
                d['servidores'][k] = estado
    return [n for n in nuevos if n]


def revisa(manda=None):
    try:
        m, dinero = metricas()
    except Exception:
        m, dinero = {}, []
    with CANDADO:
        d = lee()
        nuevos = []
        for red, cuanto in dinero:
            a = pon(d, 'primer-dinero', 'dinero', 2, '💰 ¡Tu primera monetización!', f'{red}: {cuanto}', '#/roblox/dinero', fiesta=3)
            nuevos += [a] if a else []
        nuevos += mide(d, m)
        motor.escribe('avisos.json', d)
    try:  # los paneles tardan: se consultan sin tener el candado puesto
        copia = lee()
        caidas = servidores(copia)
        with CANDADO:
            d = lee()
            d['servidores'], d['hitos'] = copia['servidores'], (d['hitos'] + [h for h in copia['hitos'] if h not in d['hitos']])[-500:]
            d['lista'] = (d['lista'] + caidas)[-60:]
            motor.escribe('avisos.json', d)
        nuevos += caidas
    except Exception:
        pass
    for a in nuevos:
        if a['prioridad'] <= 2 or a['fiesta']:
            (manda or agenda.envia_telefonos)(a['titulo'], a['texto'])
    return nuevos


def datos():
    with CANDADO:
        d = lee()
    lista = [a for a in d['lista'] if time.time() - a['cuando'] < 14 * 86400]
    # los recordatorios de la agenda también salen en la campanita
    with agenda.abierta() as ag:
        for r in ag['avisos']:
            if time.time() - r['cuando'] < 2 * 86400:
                lista.append({'id': r['id'], 'tipo': 'cita', 'prioridad': 2, 'titulo': '📅 Recordatorio', 'texto': r['texto'], 'ir': '#/agenda',
                              'fiesta': 0, 'cuando': int(r['cuando']), 'leido': r['id'] in d['hitos']})
    lista.sort(key=lambda a: (a['leido'], a['prioridad'], -a['cuando']))
    return {'avisos': lista, 'records': [{'nombre': NOMBRES[k], 'valor': v} for k, v in d['records'].items() if k in NOMBRES and v]}


def leido(x):
    ids = {str(i)[:20] for i in (x.get('ids') or [])[:100]}
    with CANDADO:
        d = lee()
        for a in d['lista']:
            if a['id'] in ids:
                a['leido'] = True
        d['hitos'] = (d['hitos'] + [i for i in ids if i not in d['hitos']])[-500:]
        motor.escribe('avisos.json', d)
    return {'ok': True}


def vigila():
    def bucle():
        time.sleep(30)
        while True:
            try:
                revisa()
            except Exception as e:
                print(f'campanita: {type(e).__name__}', flush=True)
            time.sleep(300)
    threading.Thread(target=bucle, daemon=True).start()
