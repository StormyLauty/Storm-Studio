#!/usr/bin/env python3
"""Herramientas de Claude en los chats (MCP por stdio): la agenda y la tarjeta de tareas. Solo tocan eso."""
import json
import sys

sys.path.insert(0, '/opt/stormz')
import agenda  # noqa: E402

CAMPOS = {'titulo': {'type': 'string', 'description': 'Nombre corto de la cita'},
          'fecha': {'type': 'string', 'description': 'AAAA-MM-DD'}, 'hora': {'type': 'string', 'description': 'HH:MM en 24 h'},
          'duracion': {'type': 'integer', 'description': 'Minutos'}, 'nota': {'type': 'string'},
          'color': {'type': 'string', 'enum': list(agenda.COLORES)}}
HERRAMIENTAS = [
    {'name': 'ver_citas', 'description': 'Lista las citas de la agenda, opcionalmente entre dos fechas.',
     'inputSchema': {'type': 'object', 'properties': {'desde': CAMPOS['fecha'], 'hasta': CAMPOS['fecha']}}},
    {'name': 'agendar', 'description': 'Crea una cita nueva. El aviso de un día antes se programa solo.',
     'inputSchema': {'type': 'object', 'properties': CAMPOS, 'required': ['titulo', 'fecha', 'hora']}},
    {'name': 'cambiar_cita', 'description': 'Cambia una cita existente (usa su id de ver_citas). Manda solo lo que cambia.',
     'inputSchema': {'type': 'object', 'properties': dict(CAMPOS, id={'type': 'string'}), 'required': ['id']}},
    {'name': 'borrar_cita', 'description': 'Borra una cita por su id. Solo si el usuario lo pide.',
     'inputSchema': {'type': 'object', 'properties': {'id': {'type': 'string'}}, 'required': ['id']}},
    {'name': 'plan', 'description': 'Muestra al usuario tu lista de tareas en una tarjeta del chat. Úsala antes de empezar un trabajo de varios pasos y vuelve a llamarla, '
                                    'con la lista completa, cada vez que cambie el estado de un paso. No la uses para preguntas o respuestas simples.',
     'inputSchema': {'type': 'object', 'required': ['pasos'], 'properties': {
         'intro': {'type': 'string', 'description': 'Una frase corta: qué vas a hacer'},
         'pasos': {'type': 'array', 'items': {'type': 'object', 'required': ['texto', 'estado'], 'properties': {
             'texto': {'type': 'string', 'description': 'El paso, en pocas palabras'},
             'estado': {'type': 'string', 'enum': ['pendiente', 'haciendo', 'hecho']}}}}}}},
]


def usa(nombre, a):
    if nombre == 'plan':
        return 'Se ve en el chat.'
    if nombre == 'ver_citas':
        return agenda.citas(a.get('desde'), a.get('hasta'))
    if nombre == 'agendar':
        a.pop('id', None)
        return agenda.guarda(a, por='claude')
    if nombre == 'cambiar_cita':
        if not a.get('id'):
            raise agenda.Fallo('Falta el id.')
        return agenda.guarda(a, por='claude')
    if nombre == 'borrar_cita':
        return agenda.quita(str(a.get('id')))
    raise agenda.Fallo('No existe esa herramienta.')


def atiende(m):
    metodo, p = m.get('method'), m.get('params') or {}
    if metodo == 'initialize':
        return {'protocolVersion': p.get('protocolVersion', '2025-06-18'), 'capabilities': {'tools': {}}, 'serverInfo': {'name': 'agenda', 'version': '1'}}
    if metodo == 'tools/list':
        return {'tools': HERRAMIENTAS}
    if metodo == 'ping':
        return {}
    if metodo == 'tools/call':
        try:
            r = usa(p.get('name'), dict(p.get('arguments') or {}))
            return {'content': [{'type': 'text', 'text': json.dumps(r, ensure_ascii=False)}]}
        except agenda.Fallo as e:
            return {'content': [{'type': 'text', 'text': str(e)}], 'isError': True}
    return None


if __name__ == '__main__':
    for linea in sys.stdin:
        try:
            m = json.loads(linea)
        except ValueError:
            continue
        if 'id' not in m:
            continue
        r = atiende(m)
        salida = {'jsonrpc': '2.0', 'id': m['id']}
        salida.update({'result': r} if r is not None else {'error': {'code': -32601, 'message': 'no existe'}})
        print(json.dumps(salida, ensure_ascii=False), flush=True)
