//! Servidor de Stormz Studio en Rust, portado por partes.
//!
//! Lo atiende todo: la web y las dos apps hablan con él por `/run/stormz/chat.sock`. El de Python (`chat.py`) queda
//! apagado, solo como vuelta atrás.
mod acciones;
mod adjuntos;
mod agenda;
mod avisos;
mod bloques;
mod claude;
mod extras;
mod fecha;
mod gym;
mod herramientas;
mod historial;
mod llamada;
mod mapas;
mod motor;
mod pasos;
mod ptero;
mod push;
mod red;
mod redes;
mod resumen;
mod robux;
mod sesiones;
mod util;

use serde_json::{json, Value};
use std::io::{Read, Write};
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
use std::os::unix::net::{UnixListener, UnixStream};
use std::time::Duration;

const CABECERA_MAXIMA: usize = 32 * 1024;
const O_NOFOLLOW: i32 = 0o400000;

struct Ajustes {
    /// Dónde escucha este servidor.
    socket: String,
    datos: String,
    chats: Vec<String>,
    motor: llamada::Sitio,
}

#[cfg(test)]
mod paridad;

fn entorno(clave: &str, defecto: &str) -> String {
    std::env::var(clave).unwrap_or_else(|_| defecto.to_string())
}

fn es_uuid(s: &str) -> bool {
    s.len() == 36 && s.bytes().enumerate().all(|(i, b)| if [8, 13, 18, 23].contains(&i) { b == b'-' } else { b.is_ascii_digit() || (b'a'..=b'f').contains(&b) })
}
fn es_hex(s: &str, n: usize) -> bool {
    s.len() == n && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}
fn nombre_seguro(s: &str) -> bool {
    let mut l = s.bytes();
    s.len() <= 71 && l.next().is_some_and(|b| b.is_ascii_alphanumeric() || b == b'_') && l.all(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b))
}

fn lee_json(ruta: &str) -> Option<Value> {
    serde_json::from_slice(&std::fs::read(ruta).ok()?).ok()
}

struct Respuesta {
    codigo: u16,
    tipo: &'static str,
    extra: Vec<(&'static str, String)>,
    cuerpo: Vec<u8>,
}

fn en_json(v: Value, codigo: u16) -> Respuesta {
    Respuesta { codigo, tipo: "application/json; charset=utf-8", extra: vec![("Cache-Control", "no-store".into())], cuerpo: v.to_string().into_bytes() }
}

fn lee_sin_enlaces(ruta: &str) -> Option<Vec<u8>> {
    let mut f = std::fs::OpenOptions::new().read(true).custom_flags(O_NOFOLLOW).open(ruta).ok()?;
    let mut v = Vec::new();
    f.read_to_end(&mut v).ok()?;
    Some(v)
}

/// `None` = todavía no portado: que conteste Python.
fn nativo(a: &Ajustes, metodo: &str, ruta: &str) -> Option<Respuesta> {
    if metodo != "GET" {
        return None;
    }
    if ruta == "/gym" {
        return Some(del_gym(gym::datos(&a.datos), "No se pudo leer el gym."));
    }
    if ruta == "/agenda" {
        return Some(del_gym(agenda::datos(&a.datos), "No se pudo leer la agenda."));
    }
    if ruta == "/avisos" {
        return Some(del_gym(agenda::avisos(&a.datos), "No se pudieron leer los avisos."));
    }
    let chats = a.chats.first().map_or("", String::as_str);
    if ruta == "/robux" {
        return Some(en_json(robux::datos(&a.datos), 200));
    }
    if ruta == "/resumen" {
        return Some(en_json(resumen::resumen(&a.datos, chats), 200));
    }
    if let Some(extra) = ruta.strip_prefix("/extras") {
        let (cual, consulta) = extra.split_once('?').unwrap_or((extra, ""));
        let r = match cual {
            "/ptero" => Ok(ptero::lista(&a.datos)),
            "/buscar" => extras::busca(&a.datos, &adjuntos::del_query(consulta, "q")),
            _ => extras::puesto(&a.datos),
        };
        return Some(match r {
            Ok(v) => en_json(v, 200),
            Err(_) => en_json(json!({"error": "No se pudo leer."}), 200),
        });
    }
    for (inicio, vuelve) in [("/youtube/vuelta", redes::vuelta_youtube as fn(&str, &str) -> String), ("/tiktok/vuelta", redes::vuelta_tiktok)] {
        if let Some(consulta) = ruta.strip_prefix(inicio).filter(|r| r.is_empty() || r.starts_with('?')) {
            let dicho = vuelve(&a.datos, consulta.trim_start_matches('?'));
            let cuerpo = format!("<!doctype html><meta charset=\"utf-8\"><body style=\"font:18px sans-serif;background:#05050c;color:#eee;text-align:center;padding:18vh 20px\"><p>{dicho}</p><p><a style=\"color:#9d9bff\" href=\"/stormz/\">Volver a Stormz Studio</a></p>");
            return Some(Respuesta { codigo: 200, tipo: "text/html; charset=utf-8", extra: vec![("Cache-Control", "no-store".into())], cuerpo: cuerpo.into_bytes() });
        }
    }
    if ruta == "/categorias" {
        return Some(en_json(acciones::categorias(&a.datos), 200));
    }
    if let Some(id) = ruta.strip_prefix("/chat/").filter(|i| es_uuid(i)) {
        return Some(en_json(json!({"mensajes": historial::mensajes(&a.chats, id)}), 200));
    }
    if let Some(id) = ruta.strip_prefix("/mapa/").filter(|i| es_uuid(i)) {
        if let Some(v) = mapas::datos(&a.datos, id) {
            return Some(en_json(v, 200));
        }
        let mut r = json!({"nodos": [], "union": []});
        if !historial::mensajes(&a.chats, id).is_empty() {
            // chat de antes: se le hace ahora
            let ambito = util::lee(&a.datos, "secciones.json", json!({}))[id].as_str().unwrap_or("claude").to_string();
            mapas::encola(id, &ambito, "Chat");
            r["haciendo"] = json!(true);
        }
        return Some(en_json(r, 200));
    }
    if ruta == "/cine" {
        return Some(match lee_json(&format!("{}/voz/cine.json", a.datos)) {
            Some(v) => en_json(v, 200),
            None => en_json(json!({"error": "Todavía no hay voz preparada."}), 200),
        });
    }
    if let Some(h) = ruta.strip_prefix("/voz/").and_then(|r| r.strip_suffix(".mp3")).filter(|h| es_hex(h, 40)) {
        return Some(match std::fs::read(format!("{}/voz/{h}.mp3", a.datos)) {
            Ok(cuerpo) => Respuesta { codigo: 200, tipo: "audio/mpeg", extra: vec![], cuerpo },
            Err(_) => en_json(json!({"error": "no existe"}), 404),
        });
    }
    if let Some((id, nombre)) = ruta.strip_prefix("/construido/").and_then(|r| r.split_once('/')) {
        if es_hex(id, 12) && nombre_seguro(nombre) {
            return Some(match lee_sin_enlaces(&format!("{}/construido/{id}/{nombre}", a.datos)) {
                Some(cuerpo) => {
                    let foto = nombre.ends_with(".png");
                    Respuesta {
                        codigo: 200,
                        tipo: if foto { "image/png" } else { "application/octet-stream" },
                        extra: vec![
                            ("Content-Disposition", format!("{}; filename=\"{nombre}\"", if foto { "inline" } else { "attachment" })),
                            ("X-Content-Type-Options", "nosniff".into()),
                            ("Cache-Control", "no-store".into()),
                        ],
                        cuerpo,
                    }
                }
                None => en_json(json!({"error": "Ese archivo ya no existe."}), 404),
            });
        }
    }
    None
}

type Accion = fn(&'static Ajustes, &Value) -> Respuesta;

/// Los cambios ya portados. `None` = lo hace Python.
fn accion(ruta: &str) -> Option<Accion> {
    Some(match ruta {
        "/enviar" => |a, d| en_json(motor::envia(&a.motor, d), 200),
        "/parar" => |_, d| en_json(motor::parar(d), 200),
        "/ahora" => |_, d| en_json(motor::al_momento(d), 200),
        "/gym/plan" => |a, d| del_gym(gym::guarda_plan(&a.datos, d), "No se pudo hacer."),
        "/gym/marca" => |a, d| del_gym(gym::marca(&a.datos, d), "No se pudo hacer."),
        "/gym/peso" => |a, d| del_gym(gym::peso(&a.datos, d), "No se pudo hacer."),
        "/gym/pesaje" => |a, d| del_gym(gym::pesaje(&a.datos, d), "No se pudo hacer."),
        "/agenda/guarda" => |a, d| del_gym(agenda::guarda(&a.datos, d), "No se pudo hacer."),
        "/agenda/quita" => |a, d| del_gym(agenda::quita(&a.datos, d), "No se pudo hacer."),
        "/agenda/suscribe" => |a, d| del_gym(agenda::suscribe(&a.datos, d), "No se pudo hacer."),
        "/categorias/crea" => |a, d| en_json(acciones::crea_categoria(&a.datos, d), 200),
        "/categorias/quita" => |a, d| en_json(acciones::quita_categoria(&a.datos, d), 200),
        "/agente/idea" => |a, d| en_json(acciones::idea(&a.datos, d), 200),
        "/agente/guarda" => |a, d| en_json(acciones::guarda_agente(&a.datos, d), 200),
        "/agente/quita" => |a, d| en_json(acciones::quita_agente(&a.datos, d), 200),
        "/avisos/leido" => |a, d| en_json(avisos::leido(&a.datos, d), 200),
        "/agenda/prueba" => |a, _| en_json(avisos::prueba(&a.datos), 200),
        "/robux/clave" => |a, d| hecho(robux::conecta(&a.datos, d)),
        "/robux/quita" => |a, _| hecho(robux::quita(&a.datos)),
        "/tiktok/ganancia" => |a, d| hecho(resumen::anota(&a.datos, a.chats.first().map_or("", String::as_str), d)),
        "/redes" => |a, d| hecho(resumen::conecta(&a.datos, a.chats.first().map_or("", String::as_str), d)),
        "/youtube/prepara" => |a, d| hecho(redes::prepara_youtube(&a.datos, d)),
        "/youtube/quita" => |a, _| hecho(redes::quita_youtube(&a.datos)),
        "/tiktok/prepara" => |a, d| hecho(redes::prepara_tiktok(&a.datos, d)),
        "/tiktok/quita" => |a, _| hecho(redes::quita_tiktok(&a.datos)),
        "/extras/ptero" => |a, d| hecho(ptero::agrega(&a.datos, d)),
        "/extras/quita-ptero" => |a, d| hecho(ptero::quita(&a.datos, d)),
        "/studio/abre" => |a, d| en_json(acciones::abre_studio(&a.datos, d), 200),
        "/web/deshacer" => |a, _| en_json(acciones::deshacer(&a.motor.web, 240), 200),
        "/apps/deshacer" => |a, _| en_json(acciones::deshacer(&a.motor.apps, 360), 200),
        _ => return None,
    })
}

fn hecho(r: Result<Value, String>) -> Respuesta {
    en_json(r.unwrap_or_else(|e| json!({"error": e})), 200)
}

fn del_gym(r: Result<Value, gym::Fallo>, roto: &str) -> Respuesta {
    match r {
        Ok(v) => en_json(v, 200),
        Err(gym::Fallo::Dicho(t)) => en_json(json!({"error": t}), 200),
        Err(gym::Fallo::Roto) => en_json(json!({"error": roto}), 200),
    }
}

fn valor<'a>(cabeza: &'a str, nombre: &str) -> Option<&'a str> {
    cabeza.lines().filter_map(|l| l.split_once(':')).find(|(k, _)| k.eq_ignore_ascii_case(nombre)).map(|(_, v)| v.trim())
}

fn responde(c: &mut UnixStream, r: Respuesta) -> std::io::Result<()> {
    let estado = match r.codigo { 200 => "OK", 400 => "Bad Request", 404 => "Not Found", 502 => "Bad Gateway", _ => "Error" };
    let mut cabeza = format!("HTTP/1.1 {} {estado}\r\nContent-Type: {}\r\nContent-Length: {}\r\nConnection: close\r\n", r.codigo, r.tipo, r.cuerpo.len());
    for (k, v) in r.extra {
        cabeza.push_str(&format!("{k}: {v}\r\n"));
    }
    cabeza.push_str("\r\n");
    c.write_all(cabeza.as_bytes())?;
    c.write_all(&r.cuerpo)
}

fn atiende(a: &'static Ajustes, mut c: UnixStream) -> std::io::Result<()> {
    c.set_read_timeout(Some(Duration::from_secs(120)))?;
    let mut leido = Vec::new();
    let mut trozo = [0u8; 8192];
    let fin = loop {
        if let Some(p) = leido.windows(4).position(|w| w == b"\r\n\r\n") {
            break p + 4;
        }
        let n = c.read(&mut trozo)?;
        if n == 0 || leido.len() > CABECERA_MAXIMA {
            return Ok(());
        }
        leido.extend_from_slice(&trozo[..n]);
    };
    let cabeza = String::from_utf8_lossy(&leido[..fin]).into_owned();
    let mut primera = cabeza.lines().next().unwrap_or("").split(' ');
    let (metodo, ruta) = (primera.next().unwrap_or(""), primera.next().unwrap_or(""));
    if let Some(consulta) = ruta.strip_prefix("/estado").filter(|r| metodo == "GET" && (r.is_empty() || r.starts_with('?'))) {
        let pedido = adjuntos::del_query(consulta.trim_start_matches('?'), "ambito");
        let ambito = if pedido.is_empty() { "claude" } else { &pedido };
        return responde(&mut c, en_json(motor::estado(&a.motor, ambito), 200));
    }
    if let Some(r) = nativo(a, metodo, ruta) {
        return responde(&mut c, r);
    }
    if let Some(hace) = accion(ruta).filter(|_| metodo == "POST") {
        // la cabecera propia impide que otra página cambie cosas usando tu sesión
        let largo: usize = valor(&cabeza, "content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
        let maximo = if ruta == "/enviar" { 400_000 } else { 32000 };
        if valor(&cabeza, "x-stormz") != Some("1") || largo == 0 || largo > maximo {
            return responde(&mut c, en_json(json!({"error": "petición no válida"}), 400));
        }
        let mut cuerpo = leido[fin..].to_vec();
        while cuerpo.len() < largo {
            let n = c.read(&mut trozo)?;
            if n == 0 {
                return Ok(());
            }
            cuerpo.extend_from_slice(&trozo[..n]);
        }
        let r = match serde_json::from_slice::<Value>(&cuerpo[..largo]) {
            Ok(d) if d.is_object() => hace(a, &d),
            _ => en_json(json!({"error": "No se pudo hacer."}), 200),
        };
        return responde(&mut c, r);
    }
    if let Some(consulta) = ruta.strip_prefix("/adjunta?").filter(|_| metodo == "POST" && valor(&cabeza, "x-stormz") == Some("1")) {
        let largo: u64 = valor(&cabeza, "content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
        let nombre = adjuntos::del_query(consulta, "nombre");
        let r = adjuntos::guarda(&a.datos, &nombre, &mut (&leido[fin..]).chain(&mut c), largo);
        return responde(&mut c, en_json(r, 200));
    }
    if let Some(que) = ruta.strip_prefix("/extras/").filter(|_| metodo == "POST") {
        let largo: usize = valor(&cabeza, "content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
        let sube = que.strip_prefix("sube?");
        let maximo = if sube.is_some() { 8_000_000 } else { 32000 };
        if valor(&cabeza, "x-stormz") != Some("1") || largo == 0 || largo > maximo {
            return responde(&mut c, en_json(json!({"error": "petición no válida"}), 400));
        }
        let mut cuerpo = leido[fin..].to_vec();
        while cuerpo.len() < largo {
            let n = c.read(&mut trozo)?;
            if n == 0 {
                return Ok(());
            }
            cuerpo.extend_from_slice(&trozo[..n]);
        }
        let r = match sube {
            Some(consulta) => extras::sube(&a.datos, &adjuntos::del_query(consulta, "nombre"), &cuerpo[..largo]),
            None => match serde_json::from_slice::<Value>(&cuerpo[..largo]) {
                Ok(d) if d.is_object() => extras::haz(&a.datos, que, &d),
                _ => Err("No se pudo hacer.".into()),
            },
        };
        return responde(&mut c, hecho(r));
    }
    responde(&mut c, en_json(json!({"error": "no existe"}), 404))
}

fn main() -> std::io::Result<()> {
    // el mismo programa hace de herramienta de Claude y de servicio de sesiones
    let mut args = std::env::args().skip(1);
    match args.next().as_deref() {
        Some("mcp") => return herramientas::sirve(&args.next().unwrap_or_default(), &args.next().unwrap_or_default()),
        Some("auth") => return sesiones::sirve(),
        _ => {}
    }
    let casa = entorno("HOME", "/home/usuario");
    let chats = entorno("STZ_CHATS", &["chat", "web", "apps"].map(|n| format!("{casa}/.claude/projects/-var-lib-stormz-{n}")).join(":"));
    let a: &'static Ajustes = Box::leak(Box::new(Ajustes {
        socket: entorno("STZ_SOCKET", "/run/stormz/chat.sock"),
        datos: entorno("STZ_DATOS", "/var/lib/stormz-chat"),
        chats: chats.split(':').map(str::to_string).collect(),
        motor: llamada::Sitio {
            datos: entorno("STZ_DATOS", "/var/lib/stormz-chat"),
            web: entorno("STZ_WEB", "/var/lib/stormz-web"),
            apps: entorno("STZ_APPS", "/var/lib/stormz-apps"),
            chats: chats.split(':').map(str::to_string).collect(),
        },
    }));
    motor::vigila();
    mapas::arranca(mapas::Lugares { datos: a.motor.datos.clone(), chats: a.chats.clone(), web: a.motor.web.clone(), apps: a.motor.apps.clone() });
    if std::env::var("STZ_VIGILA").is_ok() {
        avisos::vigila(&a.datos, a.chats.first().map_or("", String::as_str));
    }
    let _ = std::fs::remove_file(&a.socket);
    let escucha = UnixListener::bind(&a.socket)?;
    std::fs::set_permissions(&a.socket, std::fs::Permissions::from_mode(0o660))?;
    for conexion in escucha.incoming() {
        match conexion {
            Ok(c) => {
                std::thread::spawn(move || {
                    let _ = atiende(a, c);
                });
            }
            Err(e) => eprintln!("conexión: {e}"),
        }
    }
    Ok(())
}
