"""GYM: tu rutina y tus comidas como un juego (racha, XP y rangos), con avisos 5 minutos antes y a la hora."""
import fcntl
import json
import os
import re
import threading
import time
from contextlib import contextmanager
from datetime import date, datetime, timedelta

import agenda
import avisos

CARPETA = os.environ.get('STZ_GYM', '/var/lib/stormz-chat')
HORA = re.compile(r'^([01]\d|2[0-3]):[0-5]\d$')
RANGOS = (('Hierro', 0, '#9aa3b2'), ('Bronce', 300, '#d08a52'), ('Plata', 900, '#cfd8e6'), ('Oro', 2000, '#ffcf4a'),
          ('Platino', 3800, '#6ff0d8'), ('Diamante', 6500, '#6cc4ff'), ('Maestro', 10000, '#c58bff'), ('Leyenda', 15000, '#ff5c7a'))
NIVELES = ('Bronce', 'Plata', 'Oro', 'Platino', 'Diamante', 'Leyenda')
# id, icono, nombre, qué se cuenta, metas de cada nivel
LOGROS = (
    ('racha', '🔥', 'Imparable', 'entrenos seguidos', (3, 7, 14, 30, 60, 100)),
    ('entrenos', '💪', 'Constancia', 'entrenos', (1, 10, 25, 50, 100, 200)),
    ('perfectas', '🗓️', 'Semana perfecta', 'semanas sin faltar', (1, 4, 8, 12, 26, 52)),
    ('comidas', '🍽️', 'Buen diente', 'comidas marcadas', (1, 25, 100, 250, 500, 1000)),
    ('completos', '🥗', 'Día redondo', 'días con todas las comidas', (1, 7, 30, 60, 120, 365)),
    ('pesajes', '⚖️', 'Báscula amiga', 'pesadas', (1, 4, 8, 12, 26, 52)),
    ('kilos', '🎯', 'Rumbo a la meta', 'kg hacia tu meta', (1, 3, 5, 8, 12, 20)),
)
XP_GYM, XP_RACHA, XP_COMIDA, XP_DIA_COMPLETO, XP_FALTA = 100, 10, 10, 20, 50


class Fallo(Exception):
    pass


@contextmanager
def abierto(escribir=False):
    with open(f'{CARPETA}/gym.candado', 'a') as c:
        fcntl.flock(c, fcntl.LOCK_EX)
        try:
            with open(f'{CARPETA}/gym.json') as f:
                d = json.load(f)
        except FileNotFoundError:
            d = {}
        for k, v in (('plan', None), ('planes', []), ('gym', {}), ('comidas', {}), ('avisado', []), ('pesos', {}), ('pesaje', None)):
            d.setdefault(k, v)
        yield d
        if escribir:
            tmp = f'{CARPETA}/gym.tmp'
            with open(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), 'w') as f:
                json.dump(d, f, ensure_ascii=False)
            os.replace(tmp, f'{CARPETA}/gym.json')


def hoy():
    return agenda.ahora().date()


def _texto(t, largo=40):
    return ' '.join(str(t or '').split())[:largo]


def _hora(t):
    if not HORA.match(str(t)):
        raise Fallo('Revisa las horas: van como HH:MM.')
    return str(t)


def _dias(l):
    return sorted({int(x) for x in l if str(x) in '0123456' and str(x) != ''})


def guarda_plan(x):
    try:
        comidas = sorted(({'hora': _hora(c['hora']), 'nombre': _texto(c.get('nombre')) or 'Comida'} for c in x['comidas']), key=lambda c: c['hora'])
        dias = _dias(x['dias'])
        rutina = {str(d): _texto((x.get('rutina') or {}).get(str(d))) or 'Entrenamiento' for d in dias}
        otras = [{'hora': _hora(a['hora']), 'nombre': _texto(a.get('nombre')), 'dias': _dias(a.get('dias') or range(7))} for a in (x.get('otras') or []) if _texto(a.get('nombre'))]
        duracion = max(15, min(300, int(x.get('duracion') or 75)))
        hora = _hora(x.get('hora_gym') or '18:00')
    except (KeyError, TypeError, ValueError, AttributeError):
        raise Fallo('Faltan datos en el plan.')
    if not 1 <= len(comidas) <= 8:
        raise Fallo('Pon entre 1 y 8 comidas al día.')
    if not dias:
        raise Fallo('Elige al menos un día de gimnasio.')
    plan = {'comidas': comidas, 'dias': dias, 'rutina': rutina, 'hora_gym': hora, 'duracion': duracion, 'otras': otras[:12]}
    with abierto(True) as d:
        desde = hoy().isoformat()
        d['plan'] = plan
        # para no cambiar el pasado: se guarda desde cuándo vale cada calendario de días
        d['planes'] = [p for p in d['planes'] if p['desde'] < desde] + [{'desde': desde, 'dias': dias, 'comidas': len(comidas)}]
    return datos()


def marca(x):
    """fecha (hoy o ayer), y gym: 'si' | 'no' | '' o comida: número + hecha: bool."""
    fecha = str(x.get('fecha') or hoy().isoformat())
    if fecha not in (hoy().isoformat(), (hoy() - timedelta(days=1)).isoformat()):
        raise Fallo('Solo puedes marcar hoy o ayer. La disciplina es al día 😉')
    with abierto(True) as d:
        if not d['plan']:
            raise Fallo('Primero arma tu plan.')
        antes = calcula(d)
        if 'gym' in x:
            if x['gym'] in ('si', 'no'):
                d['gym'][fecha] = x['gym']
            else:
                d['gym'].pop(fecha, None)
        if 'comida' in x:
            try:
                i = int(x['comida'])
            except (TypeError, ValueError):
                raise Fallo('Esa comida no existe.')
            if not 0 <= i < len(d['plan']['comidas']):
                raise Fallo('Esa comida no existe.')
            hechas = set(d['comidas'].get(fecha, []))
            hechas.add(i) if x.get('hecha') else hechas.discard(i)
            d['comidas'][fecha] = sorted(hechas)
        despues = calcula(d)
    r = datos()
    r['nuevos'] = medallas_nuevas(antes, despues)
    r['ganado'] = despues['xp'] - antes['xp']
    r['subio'] = despues['rango']['nivel'] > antes['rango']['nivel']
    return r


def medallas_nuevas(antes, despues):
    tenia = {x['id']: x['nivel'] for x in antes['logros']}
    return [f"{x['ico']} {x['nombre']} · {x['medalla']}" for x in despues['logros'] if x['nivel'] > tenia[x['id']]]


CADA = (1, 3, 7, 14, 30)


def _kg(v):
    try:
        k = round(float(str(v).replace(',', '.')), 1)
    except ValueError:
        k = 0
    if not 25 <= k <= 350:
        raise Fallo('Escribe tu peso en kilos, por ejemplo 72.5')
    return k


def peso(x):
    """anota {kg, fecha?} o quita {borra: fecha}."""
    with abierto(True) as d:
        antes = calcula(d)
        if 'borra' in x:
            d['pesos'].pop(str(x['borra']), None)
        else:
            try:
                f = date.fromisoformat(str(x.get('fecha') or hoy().isoformat()))
            except ValueError:
                raise Fallo('Esa fecha no es válida.')
            if not hoy() - timedelta(days=1100) <= f <= hoy():
                raise Fallo('La fecha tiene que ser de hoy o de antes.')
            d['pesos'][f.isoformat()] = _kg(x.get('kg'))
        despues = calcula(d)
    r = datos()
    r['nuevos'] = medallas_nuevas(antes, despues)
    return r


def pesaje(x):
    """cada cuántos días te pesas, a qué hora y tu meta (opcional)."""
    try:
        cada = int(x.get('cada'))
    except (TypeError, ValueError):
        cada = 0
    if cada not in CADA:
        raise Fallo('Elige cada cuándo te quieres pesar.')
    meta = x.get('meta')
    ajuste = {'cada': cada, 'hora': _hora(x.get('hora') or '08:00'), 'meta': None if meta in (None, '') else _kg(meta)}
    with abierto(True) as d:
        d['pesaje'] = ajuste
    return datos()


def bascula(d, dia):
    """Ajuste, próximo día de pesarse y hora del aviso si toca ese día. Sin pesos ni ajuste no se avisa nada."""
    a = d['pesaje'] or {'cada': 7, 'hora': '08:00', 'meta': None}
    antes = [f for f in d['pesos'] if f < dia.isoformat()]
    proximo = date.fromisoformat(max(antes)) + timedelta(days=a['cada']) if antes else dia
    activo = bool(d['pesaje'] or d['pesos'])
    toca = activo and (dia.isoformat() in d['pesos'] or dia >= proximo)
    if dia.isoformat() in d['pesos']:
        proximo = dia + timedelta(days=a['cada'])
    return a, max(proximo, dia), a['hora'] if toca else None


def kilos_ganados(d):
    """Cuánto te has acercado a tu meta desde tu primer peso."""
    meta = (d.get('pesaje') or {}).get('meta')
    pesos = sorted((d.get('pesos') or {}).items())
    if meta is None or len(pesos) < 2:
        return 0
    primero, ultimo = pesos[0][1], pesos[-1][1]
    return max(0, round((ultimo - primero) * (1 if meta >= primero else -1), 1))


def logros(valores):
    fuera = []
    for clave, ico, nombre, que, metas in LOGROS:
        v = valores[clave]
        nivel = sum(v >= m for m in metas)
        fuera.append({'id': clave, 'ico': ico, 'nombre': nombre, 'que': que, 'valor': v, 'nivel': nivel, 'metas': list(metas),
                      'medalla': NIVELES[nivel - 1] if nivel else '', 'sigue': metas[nivel] if nivel < len(metas) else None})
    return fuera


def calcula(d, ya=None):
    """XP, racha y rango salen siempre del historial: no hay contadores que se desajusten."""
    ya = ya or hoy()
    xp = racha = mejor = entrenos = perfectas = semana_bien = semana_toca = total_comidas = completos = 0
    planes = d['planes']
    if planes:
        # un «sí fui» de antes de armar el plan también cuenta; antes del plan no hay faltas
        desde = planes[0]['desde']
        dia, n = date.fromisoformat(min([desde] + [f for f, v in d['gym'].items() if v == 'si'])), 0
        while dia <= ya:
            while n + 1 < len(planes) and planes[n + 1]['desde'] <= dia.isoformat():
                n += 1
            f, plan = dia.isoformat(), planes[n]
            toca, fue = f >= desde and dia.weekday() in plan['dias'], d['gym'].get(f)
            if dia.weekday() == 0:
                semana_bien = semana_toca = 0
            semana_toca += toca
            if fue == 'si':
                racha += 1
                entrenos += 1
                semana_bien += toca
                mejor = max(mejor, racha)
                xp += XP_GYM + XP_RACHA * min(racha - 1, 20)
            elif toca and (fue == 'no' or dia < ya - timedelta(days=1)):   # ayer todavía se puede marcar
                racha = 0
                xp = max(0, xp - XP_FALTA)
            comidas = len(d['comidas'].get(f, []))
            xp += XP_COMIDA * comidas + (XP_DIA_COMPLETO if comidas >= plan['comidas'] else 0)
            total_comidas += comidas
            completos += comidas >= plan['comidas']
            if dia.weekday() == 6 and semana_toca and semana_bien >= semana_toca:
                perfectas += 1
            dia += timedelta(days=1)
    nivel = max(i for i, r in enumerate(RANGOS) if xp >= r[1])
    sigue = RANGOS[nivel + 1] if nivel + 1 < len(RANGOS) else None
    return {'xp': xp, 'racha': racha, 'mejor': mejor, 'entrenos': entrenos, 'perfectas': perfectas,
            'logros': logros({'racha': mejor, 'entrenos': entrenos, 'perfectas': perfectas, 'comidas': total_comidas,
                              'completos': completos, 'pesajes': len(d.get('pesos') or {}), 'kilos': kilos_ganados(d)}),
            'rango': {'nivel': nivel, 'nombre': RANGOS[nivel][0], 'color': RANGOS[nivel][2], 'base': RANGOS[nivel][1],
                      'sigue': sigue and {'nombre': sigue[0], 'xp': sigue[1], 'color': sigue[2]}}}


def eventos(plan, dia, pesar=None):
    """Lo que toca ese día, en orden."""
    s = dia.weekday()
    l = [{'hora': c['hora'], 'tipo': 'comida', 'i': i, 'nombre': c['nombre']} for i, c in enumerate(plan['comidas'])]
    if s in plan['dias']:
        l.append({'hora': plan['hora_gym'], 'tipo': 'gym', 'nombre': plan['rutina'].get(str(s), 'Entrenamiento')})
    l += [{'hora': a['hora'], 'tipo': 'otra', 'nombre': a['nombre']} for a in plan['otras'] if s in a['dias']]
    if pesar:
        l.append({'hora': pesar, 'tipo': 'peso', 'nombre': 'Pesarte'})
    return sorted(l, key=lambda e: e['hora'])


def datos():
    ya = agenda.ahora()
    with abierto() as d:
        r = calcula(d, ya.date())
        plan = d['plan']
        ayer = ya.date() - timedelta(days=1)
        dias = []
        inicio = d['planes'][0]['desde'] if d['planes'] else ya.date().isoformat()
        lunes = ya.date() - timedelta(days=ya.weekday() + 28)
        for k in range(35):
            x = lunes + timedelta(days=k)
            dias.append({'fecha': x.isoformat(), 'toca': bool(plan) and x.weekday() in plan['dias'] and x.isoformat() >= inicio,
                         'fue': d['gym'].get(x.isoformat(), ''), 'comidas': len(d['comidas'].get(x.isoformat(), []))})
        ajuste, proximo, pesar = bascula(d, ya.date())
        r['peso'] = {**ajuste, 'lista': sorted(d['pesos'].items())[-400:], 'proximo': proximo.isoformat(),
                     'hoy': d['pesos'].get(ya.date().isoformat()), 'toca': bool(pesar)}
        r.update(plan=plan, hoy=ya.date().isoformat(), ahora=ya.strftime('%H:%M'), dias=dias,
                 eventos=eventos(plan, ya.date(), pesar) if plan else [], comidas_hoy=d['comidas'].get(ya.date().isoformat(), []),
                 gym_hoy=d['gym'].get(ya.date().isoformat(), ''),
                 falta_ayer=bool(plan) and ayer.weekday() in plan['dias'] and ayer.isoformat() >= inicio and ayer.isoformat() not in d['gym'])
    return r


# ---------- avisos ----------
def pendientes(plan, ya, gym_hoy, comidas_hoy, pesar=None, pesado=False):
    """(clave, título, texto) de lo que toca avisar en este minuto: 5 minutos antes y a la hora."""
    for e in eventos(plan, ya.date(), pesar):
        h = datetime.combine(ya.date(), datetime.strptime(e['hora'], '%H:%M').time())
        hecho = (e['tipo'] == 'comida' and e['i'] in comidas_hoy) or (e['tipo'] == 'gym' and gym_hoy) or (e['tipo'] == 'peso' and pesado)
        base = f"{ya.date()}-{e['tipo']}-{e['hora']}"
        if hecho:
            continue
        if h - timedelta(minutes=5) <= ya < h:
            yield base + '-antes', '⏳ En 5 minutos', f"{e['hora']} · {e['nombre']}"
        elif h <= ya < h + timedelta(minutes=4):
            titulo = {'comida': '🍽️ ¡Ya toca comer!', 'gym': '💪 ¡Hora del gym!', 'otra': '🔔 Es hora', 'peso': '⚖️ Toca pesarte'}[e['tipo']]
            yield base, titulo, e['nombre']
        fin = h + timedelta(minutes=plan['duracion'])
        if e['tipo'] == 'gym' and fin <= ya < fin + timedelta(minutes=10):
            yield base + '-fin', '🔥 ¿Cómo te fue?', 'Marca tu entrenamiento para no perder la racha.'


def revisa(manda=None):
    ya = agenda.ahora()
    with abierto(True) as d:
        if not d['plan']:
            return []
        f = ya.date().isoformat()
        nuevos = [a for a in pendientes(d['plan'], ya, d['gym'].get(f), d['comidas'].get(f, []), bascula(d, ya.date())[2], f in d['pesos']) if a[0] not in d['avisado']]
        d['avisado'] = (d['avisado'] + [a[0] for a in nuevos])[-80:]
    for clave, titulo, texto in nuevos:
        with avisos.CANDADO:
            c = avisos.lee()
            avisos.pon(c, 'gym-' + clave, 'gym', 2, titulo, texto, '#/gym')
            avisos.motor.escribe('avisos.json', c)
        (manda or agenda.envia_telefonos)(titulo, texto, '#/gym')
    return nuevos


def vigila():
    def bucle():
        while True:
            try:
                revisa()
            except Exception as e:
                print(f'gym: {type(e).__name__}', flush=True)
            time.sleep(20)
    threading.Thread(target=bucle, daemon=True).start()
