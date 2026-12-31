"""Lo que hace Claude en un turno, en bloques ordenados (texto, razonamiento y pasos).

Lo usan el chat en vivo (motor.py) y el historial (chat.py), para que se vean igual."""
import time

CORTE = 700
STUDIO = {'list_roblox_studios': ('Buscando', 'Buscó', 'Roblox Studio'), 'get_studio_state': ('Revisando', 'Revisó', 'el estado de Studio'),
          'search_game_tree': ('Explorando', 'Exploró', 'el juego'), 'inspect_instance': ('Inspeccionando', 'Inspeccionó', ''),
          'script_read': ('Leyendo', 'Leyó', ''), 'script_search': ('Buscando scripts', 'Buscó scripts', ''),
          'script_grep': ('Buscando en los scripts', 'Buscó en los scripts', ''), 'multi_edit': ('Editando', 'Editó', ''),
          'execute_luau': ('Ejecutando código', 'Ejecutó código', 'en Studio'), 'screen_capture': ('Mirando', 'Miró', 'la pantalla'),
          'get_console_output': ('Leyendo', 'Leyó', 'la consola'), 'start_stop_play': ('Probando', 'Probó', 'el juego'),
          'insert_asset': ('Insertando', 'Insertó', 'un modelo'), 'search_asset': ('Buscando', 'Buscó', 'modelos'),
          'save_place': ('Guardando', 'Guardó', 'el juego')}
AGENDA = {'ver_citas': ('Revisando', 'Revisó', 'tu agenda'), 'agendar': ('Agendando', 'Agendó', ''),
          'cambiar_cita': ('Cambiando', 'Cambió', 'una cita'), 'borrar_cita': ('Borrando', 'Borró', 'una cita')}


def _base(camino):
    return str(camino or '').rstrip('/').split('/')[-1]


def _una(texto, largo=70):
    texto = ' '.join(str(texto or '').split())
    return texto if len(texto) <= largo else texto[:largo - 1] + '…'


def _primero(i, *claves):
    return next((i[c] for c in claves if i.get(c)), '')


def describe(nombre, i):
    """(icono, grupo, gerundio, pasado, objeto, detalle) de una herramienta."""
    i = i if isinstance(i, dict) else {}
    camino = _primero(i, 'file_path', 'target_file', 'path', 'instance_path')
    if nombre == 'Read':
        return 'leer', 'leer', 'Leyendo', 'Leyó', _base(camino), camino
    if nombre in ('Edit', 'Write'):
        nuevo = nombre == 'Write'
        detalle = i.get('content') if nuevo else '\n'.join(['- ' + l for l in str(i.get('old_string', '')).split('\n')[:8]] + ['+ ' + l for l in str(i.get('new_string', '')).split('\n')[:8]])
        return 'editar', 'editar', 'Escribiendo' if nuevo else 'Editando', 'Escribió' if nuevo else 'Editó', _base(camino), detalle if i else ''
    if nombre in ('Grep', 'Glob'):
        return 'buscar', 'buscar', 'Buscando', 'Buscó', _una(i.get('pattern')), i.get('path', '')
    if nombre == 'WebSearch':
        return 'web', 'web', 'Buscando en internet', 'Buscó en internet', _una(i.get('query')), ''
    if nombre in ('Agent', 'Task'):
        return 'agente', 'agente', 'Trabajando con', 'Trabajó con', _una(i.get('subagent_type') or 'un agente', 40), i.get('description', '')
    if str(nombre).startswith('mcp__studio__'):
        corto = nombre[13:]
        v, p, o = STUDIO.get(corto, ('Usando', 'Usó', corto.replace('_', ' ')))
        detalle = _primero(i, 'code', 'query', 'pattern') or camino
        if not o:
            o = _base(str(camino).replace('.', '/')) if camino else _una(_primero(i, 'query', 'pattern'), 50)
        return 'studio', 'studio', v, p, o, detalle
    if str(nombre).startswith('mcp__minecraft__'):
        que = nombre[16:]
        v, p, o = {'escribir': ('Programando', 'Programó', i.get('archivo')), 'cambiar': ('Corrigiendo', 'Corrigió', i.get('archivo')),
                   'leer': ('Leyendo', 'Leyó', i.get('archivo') or 'la obra'), 'construir': ('Construyendo', 'Construyó', i.get('obra')),
                   'ver': ('Mirando', 'Miró', i.get('imagen')), 'traer': ('Abriendo', 'Abrió', i.get('nombre')),
                   'entregar': ('Entregando', 'Entregó', 'la obra')}.get(que, ('Usando', 'Usó', 'el constructor'))
        dibujo = 'leer' if que in ('leer', 'ver', 'traer') else 'subir' if que == 'entregar' else 'editar'
        return dibujo, 'editar' if dibujo == 'editar' else 'leer' if dibujo == 'leer' else 'otro', v, p, _una(o, 50), ''
    if str(nombre).startswith('mcp__enlaces__'):
        v, p = {'abrir': ('Abriendo', 'Abrió'), 'repo': ('Analizando', 'Analizó'), 'repo_leer': ('Leyendo', 'Leyó'),
                'repo_buscar': ('Buscando en', 'Buscó en')}.get(nombre[14:], ('Usando', 'Usó'))
        return 'buscar', 'buscar', v, p, _una(i.get('ruta') or i.get('url'), 70), ''
    if str(nombre).startswith('mcp__agenda__'):
        v, p, o = AGENDA.get(nombre[13:], ('Usando', 'Usó', 'la agenda'))
        return 'agenda', 'agenda', v, p, o or _una(i.get('titulo'), 50), ''
    return 'otro', 'otro', 'Usando', 'Usó', str(nombre or 'una herramienta'), ''


class Turno:
    def __init__(self, bloques):
        self.bloques = bloques

    def texto(self, trozo, nuevo=False):
        b = self.bloques
        if nuevo or not b or b[-1]['k'] != 'texto':
            b.append({'k': 'texto', 't': ''})
        b[-1]['t'] += trozo

    def tu(self, t):
        """Un mensaje tuyo que leyó sin dejar de trabajar."""
        self.deja_de_pensar()
        self.bloques.append({'k': 'yo', 't': t[:4000]})

    def pensar(self, ahora=None):
        self.bloques.append({'k': 'pensar', 't': '', 'inicio': ahora or time.time(), 'fin': None})

    def pensando(self, trozo):
        b = self.bloques
        if b and b[-1]['k'] == 'pensar' and len(b[-1]['t']) < CORTE * 3:
            b[-1]['t'] += trozo

    def deja_de_pensar(self, ahora=None):
        b = self.bloques
        if b and b[-1]['k'] == 'pensar' and not b[-1]['fin']:
            b[-1]['fin'] = ahora or time.time()

    def busca(self, ident):
        return next((x for x in reversed(self.bloques) if x['k'] == 'paso' and x['id'] == ident), None)

    def plan(self, entrada):
        """La tarjeta de tareas: una sola por turno, que se va poniendo al día."""
        pasos = [{'t': _una(p.get('texto'), 120), 'e': p.get('estado')} for p in (entrada or {}).get('pasos') or [] if isinstance(p, dict)][:12]
        if not pasos:
            return
        x = next((b for b in self.bloques if b['k'] == 'plan'), None)
        if not x:
            x = {'k': 'plan', 'intro': '', 'pasos': []}
            self.bloques.append(x)
        x.update(pasos=pasos, intro=_una(entrada.get('intro'), 240) or x['intro'])

    def paso(self, ident, nombre, entrada, ahora=None):
        if nombre == 'mcp__agenda__plan':
            return self.plan(entrada)
        ico, grupo, v, p, o, d = describe(nombre, entrada)
        x = self.busca(ident)
        if not x:
            x = {'k': 'paso', 'id': ident, 'e': 'corriendo', 'r': '', 'inicio': ahora or time.time(), 'fin': None, 'hijos': []}
            self.bloques.append(x)
        x.update(ico=ico, g=grupo, v=v, p=p, o=o, d=str(d or '')[:CORTE])
        return x

    def hijo(self, padre, nombre, entrada):
        """Lo que va haciendo un subagente, dentro de su paso."""
        x = self.busca(padre)
        if x:
            _, _, v, _, o, _ = describe(nombre, entrada)
            x['hijos'] = (x['hijos'] + [f'{v} {o}'.strip()])[-6:]

    def resultado(self, ident, contenido, error, ahora=None):
        x = self.busca(ident)
        if not x:
            return
        if isinstance(contenido, list):
            contenido = '\n'.join(c.get('text', '') if c.get('type') == 'text' else '[imagen]' for c in contenido if isinstance(c, dict))
        if str(contenido or '').startswith("The user doesn't want to proceed"):
            contenido = 'Lo cortaste para mandar tu mensaje.'
        x.update(e='fallido' if error else 'listo', r=str(contenido or '')[:CORTE], fin=ahora or time.time())

    def cierra(self, ahora=None):
        """Al terminar, lo que quedó a medias no sigue girando."""
        for x in self.bloques:
            if x['k'] == 'paso' and x['e'] == 'corriendo':
                x.update(e='fallido', fin=ahora or time.time())
            elif x['k'] == 'pensar' and not x['fin']:
                x['fin'] = ahora or time.time()
