"""La web pide abrir Studio en la VPS: se deja un recado que recoge una unidad de systemd (ver stormz-studio.path)."""


def abre(d):
    try:
        lugar = int(d.get('lugar') or 0)
    except (TypeError, ValueError):
        lugar = 0
    with open('/var/lib/stormz-chat/abre-studio', 'w') as f:
        f.write(str(lugar))
    return {'ok': True}
