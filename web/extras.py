"""Complementos de Claude (usuario roblox): plugins, conectores MCP y skills. Nunca usa la shell."""
import io
import json
import os
import re
import shutil
import subprocess
import time
import zipfile
from pathlib import Path

CASA = Path.home()
SKILLS = CASA / '.claude/skills'
NOMBRE = re.compile(r'^[a-z0-9][a-z0-9-]{0,48}$')
PLUGIN = re.compile(r'^[A-Za-z0-9][\w.-]{0,80}@[A-Za-z0-9][\w.-]{0,80}$')
REPO = re.compile(r'^[A-Za-z0-9][\w.-]{0,60}/[A-Za-z0-9][\w.-]{0,80}$')
URL = re.compile(r'^https://[A-Za-z0-9.-]+(:\d+)?(/[\w./~%?=&+-]*)?$')
_catalogo = [0, {}]


class Fallo(Exception):
    pass


def sube(archivo, datos):
    """Instala una skill desde un .md o un .zip. No ejecuta nada ni marca archivos como ejecutables."""
    base, ext = os.path.splitext(os.path.basename(str(archivo).replace('\\', '/')))
    ext = ext.lower()
    if ext == '.md':
        ficheros = {'SKILL.md': datos}
    elif ext in ('.zip', '.skill'):
        try:
            z = zipfile.ZipFile(io.BytesIO(datos))
            infos = [i for i in z.infolist() if not i.is_dir() and not i.filename.startswith('__MACOSX/')]
            if len(infos) > 300 or sum(i.file_size for i in infos) > 20_000_000:
                raise Fallo('El zip es demasiado grande (máximo 300 archivos y 20 MB).')
            raices = [i.filename[:-len('SKILL.md')] for i in infos if i.filename.rsplit('/', 1)[-1] == 'SKILL.md']
            if not raices:
                raise Fallo('El zip no contiene ningún SKILL.md.')
            raiz = min(raices, key=len)
            ficheros = {}
            for i in infos:
                if not i.filename.startswith(raiz):
                    continue
                partes = i.filename[len(raiz):].split('/')
                if any(p in ('', '.', '..') or '\\' in p for p in partes):
                    raise Fallo('El zip trae rutas no válidas.')
                ficheros['/'.join(partes)] = z.read(i)
        except (zipfile.BadZipFile, RuntimeError, NotImplementedError):
            raise Fallo('No se pudo abrir el zip.')
        base = raiz.rstrip('/').rsplit('/', 1)[-1] or base
    else:
        raise Fallo('Solo se aceptan archivos .md, .zip o .skill.')
    try:
        texto = ficheros['SKILL.md'].decode('utf-8-sig')
    except UnicodeDecodeError:
        raise Fallo('SKILL.md no es un archivo de texto.')
    cabecera = re.match(r'---\r?\n(.*?)\r?\n---', texto, re.S)
    propio = cabecera and re.search(r'^name:\s*["\']?([^"\'\r\n]+)', cabecera.group(1), re.M)
    nombre = re.sub(r'[^a-z0-9]+', '-', (propio.group(1) if propio else base).lower()).strip('-')[:48].rstrip('-')
    if not NOMBRE.match(nombre) or nombre == 'skill':
        raise Fallo('No pude sacar un nombre: renombra el archivo, por ejemplo mis-guiones.md.')
    if not cabecera:
        primera = next((l.strip('# ').strip() for l in texto.splitlines() if l.strip('# ').strip()), nombre)
        ficheros['SKILL.md'] = f'---\nname: {nombre}\ndescription: {json.dumps(primera[:200], ensure_ascii=False)}\n---\n\n{texto}'.encode()
    carpeta = SKILLS / nombre
    if carpeta.exists():
        raise Fallo(f'Ya existe la skill «{nombre}». Quítala primero.')
    for ruta, contenido in ficheros.items():
        destino = carpeta / ruta
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_bytes(contenido)
    return dict(puesto(), nueva=nombre)


def claude(*args, espera=200):
    r = subprocess.run(['/usr/bin/claude', *args], capture_output=True, text=True, timeout=espera,
                       cwd='/var/lib/stormz-chat', env={'HOME': str(CASA), 'PATH': '/usr/bin:/bin'})
    if r.returncode:
        lineas = (r.stderr or r.stdout).strip().splitlines()
        raise Fallo(lineas[-1][:200] if lineas else 'El comando falló.')
    return r.stdout


def plugins():
    if time.time() - _catalogo[0] > 3600:
        _catalogo[1] = json.loads(claude('plugin', 'list', '--json', '--available'))
        _catalogo[0] = time.time()
    return _catalogo[1]


def busca(q):
    q = q.lower().strip()[:60]
    hay = [p for p in plugins().get('available', [])
           if q in (p.get('name', '') + ' ' + p.get('description', '')).lower()]
    hay.sort(key=lambda p: -int(p.get('installCount') or 0))
    vistos = set()
    hay = [p for p in hay if not (p['name'] in vistos or vistos.add(p['name']))]
    return [{'id': p['pluginId'], 'nombre': p['name'], 'texto': p.get('description', ''),
             'usos': int(p.get('installCount') or 0)} for p in hay[:24]]


def puesto():
    try:
        mcp = json.loads((CASA / '.claude.json').read_text()).get('mcpServers', {})
    except (OSError, ValueError):
        mcp = {}
    propios = [p['id'] for p in plugins().get('installed', []) if not p['id'].endswith('@builtin')]
    skills = sorted(d.name for d in SKILLS.glob('*') if (d / 'SKILL.md').is_file()) if SKILLS.is_dir() else []
    return {'plugins': propios, 'mcp': [{'nombre': n, 'url': v.get('url', 'programa local')} for n, v in mcp.items()],
            'skills': skills}


def exige(patron, valor, texto):
    valor = str(valor or '').strip()
    if not patron.match(valor):
        raise Fallo(texto)
    return valor


def haz(accion, d):
    if accion == 'plugin':
        claude('plugin', 'install', exige(PLUGIN, d.get('id'), 'Plugin no válido.'), '--scope', 'user')
    elif accion == 'quita-plugin':
        claude('plugin', 'uninstall', exige(PLUGIN, d.get('id'), 'Plugin no válido.'), '--scope', 'user')
    elif accion == 'catalogo':
        claude('plugin', 'marketplace', 'add', exige(REPO, d.get('repo'), 'Escríbelo como usuario/repositorio.'))
    elif accion == 'mcp':
        nombre = exige(NOMBRE, d.get('nombre'), 'Nombre: minúsculas, números y guiones.')
        url = exige(URL, d.get('url'), 'La dirección debe empezar por https://')
        args = ['mcp', 'add', '--scope', 'user', '--transport', 'sse' if url.rstrip('/').endswith('/sse') else 'http', nombre, url]
        clave = str(d.get('clave') or '').strip()
        if clave:
            exige(re.compile(r'^[\x21-\x7e]{1,500}$'), clave, 'La clave tiene caracteres no válidos.')
            args += ['--header', 'Authorization: Bearer ' + clave]
        claude(*args)
    elif accion == 'quita-mcp':
        claude('mcp', 'remove', '--scope', 'user', exige(NOMBRE, d.get('nombre'), 'Conector no válido.'))
    elif accion == 'skill':
        nombre = exige(NOMBRE, d.get('nombre'), 'Nombre: minúsculas, números y guiones.')
        para = ' '.join(str(d.get('para') or '').split())[:300]
        pasos = str(d.get('pasos') or '').strip()[:20000]
        if not para or not pasos:
            raise Fallo('Falta decir para qué sirve y las instrucciones.')
        carpeta = SKILLS / nombre
        if carpeta.exists():
            raise Fallo('Ya existe una skill con ese nombre.')
        carpeta.mkdir(parents=True)
        (carpeta / 'SKILL.md').write_text(f'---\nname: {nombre}\ndescription: {json.dumps(para, ensure_ascii=False)}\n---\n\n{pasos}\n')
    elif accion == 'quita-skill':
        carpeta = SKILLS / exige(NOMBRE, d.get('nombre'), 'Skill no válida.')
        if carpeta.is_dir() and not carpeta.is_symlink():
            shutil.rmtree(carpeta)
    else:
        raise Fallo('Acción desconocida.')
    _catalogo[0] = 0
    return puesto()
