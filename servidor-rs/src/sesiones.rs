//! Sesiones de la app de escritorio y del navegador del teléfono: `stormz-chat auth`.
//!
//! Valida contra el mismo htpasswd que la web. Entrega un token de acceso corto y uno de renovación que rota en cada uso.
//! De los tokens solo se guarda su huella. Escucha en un socket que solo nginx puede abrir.
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt, PermissionsExt};
use std::os::unix::net::{UnixListener, UnixStream};
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const ACCESO: f64 = 600.0;
const RENUEVA_RECORDADA: f64 = 30.0 * 86400.0;
const TOPE_RECORDADA: f64 = 180.0 * 86400.0;
const RENUEVA_TEMPORAL: f64 = 12.0 * 3600.0;
const TOPE_TEMPORAL: f64 = 24.0 * 3600.0;
/// Si la respuesta de una renovación se perdió por la red.
const GRACIA: f64 = 60.0;
const FALLOS: usize = 5;
const VENTANA: f64 = 900.0;
const BLOQUEO: f64 = 900.0;
const BASE: &str = "HttpOnly; Secure; SameSite=Strict";

struct Fallo {
    texto: String,
    codigo: u16,
    espera: Option<i64>,
}

fn fallo(codigo: u16, texto: &str) -> Fallo {
    Fallo { texto: texto.into(), codigo, espera: None }
}
fn mala() -> Fallo {
    fallo(400, "Petición no válida.")
}
fn roto() -> Fallo {
    fallo(500, "No se pudo hacer.")
}

#[derive(Default)]
struct Intentos {
    por_ip: HashMap<String, Vec<f64>>,
    todos: Vec<f64>,
}

struct Servicio {
    carpeta: String,
    htpasswd: String,
    /// Un solo cambio a la vez.
    candado: Mutex<Intentos>,
}

fn ahora() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64())
}

fn huella(t: &str) -> String {
    Sha256::digest(t.as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
}

/// Comparación que tarda lo mismo acierte o falle.
fn iguales(a: &str, b: &str) -> bool {
    a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0, |d, (x, y)| d | (x ^ y)) == 0
}

fn azar<const N: usize>() -> Result<[u8; N], Fallo> {
    let mut b = [0u8; N];
    std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut b)).map_err(|_| roto())?;
    Ok(b)
}

fn apunta(t: &str) {
    println!("{t}");
}

fn texto(v: &Value) -> &str {
    v.as_str().unwrap_or("")
}

fn num(v: &Value) -> f64 {
    v.as_f64().unwrap_or(0.0)
}

fn limpio(v: &Value, largo: usize) -> String {
    texto(v).chars().filter(|c| c.is_alphanumeric() || "_ .()-".contains(*c)).take(largo).collect()
}

struct Equipo {
    id: String,
    nombre: String,
    so: String,
}

fn dispositivo_de(d: &Value) -> Result<Equipo, Fallo> {
    let x = &d["dispositivo"];
    let id = texto(&x["id"]);
    if !(32..=36).contains(&id.len()) || !id.bytes().all(|b| b == b'-' || b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) {
        return Err(fallo(400, "Falta el identificador del dispositivo."));
    }
    let o = |v: String, si_no: &str| if v.is_empty() { si_no.to_string() } else { v };
    Ok(Equipo { id: id.into(), nombre: o(limpio(&x["nombre"], 60), "Equipo"), so: o(limpio(&x["so"], 60), "Desconocido") })
}

fn viva(s: &Value, ya: f64) -> bool {
    s["revocada"].is_null() && ya < num(&s["caduca"]) && ya < num(&s["tope"])
}

fn mapa<'a>(d: &'a mut Value, k: &str) -> Result<&'a mut Map<String, Value>, Fallo> {
    d[k].as_object_mut().ok_or_else(roto)
}

fn nuevos_tokens(s: &mut Value, ya: f64) -> Result<Value, Fallo> {
    let ficha = || azar::<32>().map(|b| crate::agenda::base64_url(&b));
    let acceso = ficha()?;
    let renueva = format!("{}.{}", texto(&s["id"]), ficha()?);
    s["acceso"] = json!(huella(&acceso));
    s["acceso_caduca"] = json!(ya + ACCESO);
    s["renueva"] = json!(huella(&renueva));
    s["caduca"] = json!(ya + if s["recordar"] == true { RENUEVA_RECORDADA } else { RENUEVA_TEMPORAL });
    Ok(json!({"acceso": acceso, "acceso_dura": ACCESO as i64, "renovacion": renueva, "sesion": s["id"], "recordar": s["recordar"],
              "caduca": num(&s["caduca"]).min(num(&s["tope"]))}))
}

fn anota_ip(s: &mut Value, ip: &str, ya: f64) {
    if s["ip"] != ip {
        // cambiar de red es normal: se registra, no se cierra nada
        let mut antes = vec![json!({"ip": s["ip"], "hasta": ya})];
        antes.extend(s["ips"].as_array().into_iter().flatten().take(4).cloned());
        s["ips"] = json!(antes);
        s["ip"] = json!(ip);
        apunta(&format!("sesion {}: cambio de IP", texto(&s["id"])));
    }
}

fn cookie(cabecera: &str, nombre: &str) -> String {
    cabecera
        .split(';')
        .filter_map(|p| p.trim_start().split_once('='))
        .find(|(k, _)| *k == nombre)
        .map(|(_, v)| v.chars().take_while(|c| c.is_alphanumeric() || "_.-".contains(*c)).collect())
        .unwrap_or_default()
}

fn cookies_de(r: &Value) -> Vec<String> {
    let dura = if r["recordar"] == true { format!("; Max-Age={}", (num(&r["caduca"]) - ahora()) as i64) } else { String::new() };
    vec![
        format!("stz_acceso={}; Path=/stormz; Max-Age={}; {BASE}", texto(&r["acceso"]), ACCESO as i64),
        format!("stz_renueva={}; Path=/stormz/app-auth; {BASE}{dura}", texto(&r["renovacion"])),
    ]
}

fn sin_cookies() -> Vec<String> {
    vec![format!("stz_acceso=; Path=/stormz; Max-Age=0; {BASE}"), format!("stz_renueva=; Path=/stormz/app-auth; Max-Age=0; {BASE}")]
}

/// El id de la sesión cuyo token de acceso viene en la cabecera.
fn sesion_de_acceso(datos: &Value, cabecera: &str, ya: f64) -> Option<String> {
    let h = huella(cabecera.strip_prefix("Bearer ")?.trim());
    datos["sesiones"].as_object()?.iter().find(|(_, s)| viva(s, ya) && ya < num(&s["acceso_caduca"]) && iguales(&h, texto(&s["acceso"]))).map(|(k, _)| k.clone())
}

fn lista(yo: &str, datos: &Value, ya: f64) -> Value {
    let usuario = &datos["sesiones"][yo]["usuario"];
    let mut l: Vec<Value> = datos["sesiones"]
        .as_object()
        .into_iter()
        .flat_map(Map::values)
        .filter(|s| &s["usuario"] == usuario)
        .map(|s| {
            let estado = if !s["revocada"].is_null() { "revocada" } else if viva(s, ya) { "activa" } else { "expirada" };
            let antes: Vec<&Value> = s["ips"].as_array().into_iter().flatten().map(|x| &x["ip"]).collect();
            json!({"id": s["id"], "actual": s["id"] == yo, "dispositivo": s["dispositivo"], "nombre": s["nombre"], "so": s["so"], "ip": s["ip"],
                   "ips_anteriores": antes, "inicio": s["inicio"], "actividad": s["actividad"], "estado": estado, "motivo": s["revocada"],
                   "aviso": s["aviso"], "recordar": s["recordar"]})
        })
        .collect();
    l.sort_by(|a, b| (a["estado"] != "activa").cmp(&(b["estado"] != "activa")).then(num(&b["actividad"]).total_cmp(&num(&a["actividad"]))));
    let equipos: Vec<Value> = datos["dispositivos"]
        .as_object()
        .into_iter()
        .flatten()
        .map(|(k, v)| {
            let mut v = v.clone();
            v["id"] = json!(k);
            v
        })
        .collect();
    json!({"sesiones": l, "dispositivos": equipos})
}

impl Servicio {
    fn lee(&self) -> Result<Value, Fallo> {
        match std::fs::read(format!("{}/sesiones.json", self.carpeta)) {
            Ok(b) => serde_json::from_slice(&b).map_err(|_| roto()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(json!({"sesiones": {}, "dispositivos": {}})),
            Err(_) => Err(roto()),
        }
    }

    fn guarda(&self, d: &Value) -> Result<(), Fallo> {
        let tmp = format!("{}/sesiones.tmp", self.carpeta);
        let mut f = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(&tmp).map_err(|_| roto())?;
        f.write_all(d.to_string().as_bytes()).map_err(|_| roto())?;
        std::fs::rename(tmp, format!("{}/sesiones.json", self.carpeta)).map_err(|_| roto())
    }

    fn clave_correcta(&self, usuario: &str, clave: &str) -> Result<bool, Fallo> {
        let filas = std::fs::read_to_string(&self.htpasswd).map_err(|_| fallo(500, "El servidor no pudo comprobar la contraseña."))?;
        let guardada = filas.lines().filter_map(|l| l.trim().split_once(':')).filter(|(u, _)| *u == usuario).last().map(|(_, c)| c);
        // si el usuario no existe se calcula igual, para no delatarlo por el tiempo de respuesta
        let partes: Vec<&str> = guardada.unwrap_or("$apr1$........$......................").split('$').collect();
        if partes.len() != 4 || !["apr1", "1", "5", "6"].contains(&partes[1]) {
            return Err(fallo(500, "Formato de contraseña no admitido."));
        }
        let mut c = Command::new("/usr/bin/openssl");
        c.args(["passwd", &format!("-{}", partes[1]), "-salt", partes[2], "-stdin"]);
        let entrada = format!("{}\n", clave.split('\n').next().unwrap_or(""));
        let (_, salida, _) = crate::util::ejecuta(c, &entrada, 10).ok_or_else(roto)?;
        Ok(guardada.is_some_and(|g| iguales(salida.trim(), g)))
    }

    fn entra(&self, d: &Value, ip: &str) -> Result<Value, Fallo> {
        let usuario: String = texto(&d["usuario"]).chars().take(80).collect();
        let clave: String = texto(&d["clave"]).chars().take(200).collect();
        let disp = dispositivo_de(d)?;
        if usuario.is_empty() || clave.is_empty() {
            return Err(fallo(400, "Escribe tu usuario y tu contraseña."));
        }
        let mut intentos = self.candado.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let ya = ahora();
        let recientes = intentos.por_ip.entry(ip.into()).or_default();
        recientes.retain(|t| ya - t < VENTANA);
        if recientes.len() >= FALLOS {
            let espera = (recientes[recientes.len() - 1] + BLOQUEO - ya) as i64 + 1;
            return Err(Fallo { texto: format!("Demasiados intentos. Espera {} min.", (espera / 60).max(1)), codigo: 429, espera: Some(espera) });
        }
        intentos.todos.retain(|t| ya - t < 3600.0);
        if intentos.todos.len() >= 60 {
            return Err(Fallo { texto: "Demasiados intentos en el servidor. Prueba más tarde.".into(), codigo: 429, espera: Some(600) });
        }
        if !self.clave_correcta(&usuario, &clave)? {
            intentos.por_ip.entry(ip.into()).or_default().push(ahora());
            intentos.todos.push(ahora());
            apunta(&format!("intento fallido desde {ip}"));
            return Err(fallo(401, "Usuario o contraseña incorrectos."));
        }
        intentos.por_ip.remove(ip);
        let ya = ahora();
        let mut datos = self.lee()?;
        mapa(&mut datos, "sesiones")?.retain(|_, s| viva(s, ya) || ya - num(&s["actividad"]) <= 7.0 * 86400.0);
        let conocido = datos["dispositivos"].get(&disp.id).map(|c| c["alta"].clone());
        mapa(&mut datos, "dispositivos")?.insert(disp.id.clone(), json!({"nombre": disp.nombre, "so": disp.so, "ip": ip, "alta": conocido.clone().unwrap_or(json!(ya)), "actividad": ya}));
        for s in mapa(&mut datos, "sesiones")?.values_mut() {
            // una instalación, una sesión
            if s["dispositivo"] == disp.id.as_str() && s["revocada"].is_null() {
                s["revocada"] = json!("nuevo inicio");
            }
        }
        let recordar = d["recordar"] == true;
        let id: String = azar::<8>()?.iter().map(|b| format!("{b:02x}")).collect();
        let mut s = json!({"id": id, "usuario": usuario, "dispositivo": disp.id, "nombre": disp.nombre, "so": disp.so, "ip": ip, "ips": [],
                           "inicio": ya, "actividad": ya, "recordar": recordar, "revocada": null,
                           "tope": ya + if recordar { TOPE_RECORDADA } else { TOPE_TEMPORAL }, "anterior": null, "rotada": 0,
                           "aviso": if conocido.is_some() { Value::Null } else { json!("Dispositivo nuevo") }});
        let salida = nuevos_tokens(&mut s, ya)?;
        mapa(&mut datos, "sesiones")?.insert(id.clone(), s);
        self.guarda(&datos)?;
        apunta(&format!("sesion {id}: inicio desde {ip}"));
        Ok(salida)
    }

    fn renueva(&self, d: &Value, ip: &str) -> Result<Value, Fallo> {
        let token = texto(&d["renovacion"]);
        let disp = dispositivo_de(d)?;
        let _c = self.candado.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let ya = ahora();
        let mut datos = self.lee()?;
        let id = token.split('.').next().unwrap_or("").to_string();
        let s = mapa(&mut datos, "sesiones")?.get_mut(&id).ok_or_else(|| fallo(401, "Tu sesión ya no existe. Vuelve a entrar."))?;
        let h = huella(token);
        let actual = iguales(&h, texto(&s["renueva"]));
        let anterior = iguales(&h, texto(&s["anterior"]));
        if !actual && !anterior {
            return Err(fallo(401, "Sesión no válida. Vuelve a entrar."));
        }
        if !viva(s, ya) {
            return Err(fallo(401, if s["revocada"].is_null() { "Tu sesión expiró. Vuelve a entrar." } else { "Sesión cerrada desde otro dispositivo." }));
        }
        let sistema = |t: &str| t.split_whitespace().next().unwrap_or("").to_string();
        let cierra = if s["dispositivo"] != disp.id.as_str() || sistema(texto(&s["so"])) != sistema(&disp.so) {
            Some(("dispositivo distinto", "El token se usó desde otro equipo", "equipo distinto", "Por seguridad, vuelve a escribir tu contraseña."))
        } else if anterior && ya - num(&s["rotada"]) > GRACIA {
            Some(("token reutilizado", "Se reutilizó un token antiguo", "token reutilizado", "Por seguridad se cerró la sesión. Vuelve a entrar."))
        } else {
            None
        };
        if let Some((motivo, aviso, nota, dicho)) = cierra {
            s["revocada"] = json!(motivo);
            s["aviso"] = json!(aviso);
            self.guarda(&datos)?;
            apunta(&format!("sesion {id}: revocada, {nota} desde {ip}"));
            return Err(fallo(401, dicho));
        }
        anota_ip(s, ip, ya);
        s["actividad"] = json!(ya);
        if actual {
            s["anterior"] = s["renueva"].clone();
            s["rotada"] = json!(ya);
        }
        let salida = nuevos_tokens(s, ya)?;
        let equipo = mapa(&mut datos, "dispositivos")?.entry(disp.id).or_insert_with(|| json!({"alta": ya}));
        for (k, v) in [("nombre", json!(disp.nombre)), ("so", json!(disp.so)), ("ip", json!(ip)), ("actividad", json!(ya))] {
            equipo[k] = v;
        }
        self.guarda(&datos)?;
        Ok(salida)
    }

    fn verifica(&self, cabecera: &str, ip: &str) -> Result<bool, Fallo> {
        let _c = self.candado.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let ya = ahora();
        let mut datos = self.lee()?;
        let Some(id) = sesion_de_acceso(&datos, cabecera, ya) else { return Ok(false) };
        let s = &mut datos["sesiones"][id.as_str()];
        if s["ip"] != ip || ya - num(&s["actividad"]) > 60.0 {
            // no se escribe en cada petición
            anota_ip(s, ip, ya);
            s["actividad"] = json!(ya);
            self.guarda(&datos)?;
        }
        Ok(true)
    }

    fn salir(&self, d: &Value, cabecera: &str) -> Result<Value, Fallo> {
        let _c = self.candado.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let ya = ahora();
        let mut datos = self.lee()?;
        let token = texto(&d["renovacion"]);
        let id = sesion_de_acceso(&datos, cabecera, ya).or_else(|| {
            let id = token.split('.').next().filter(|_| !token.is_empty())?;
            let c = datos["sesiones"].get(id)?;
            let h = huella(token);
            (c["renueva"] == h.as_str() || c["anterior"] == h.as_str()).then(|| id.to_string())
        });
        if let Some(id) = id {
            datos["sesiones"][id.as_str()]["revocada"] = json!("cerrada");
            datos["sesiones"][id.as_str()]["actividad"] = json!(ya);
            self.guarda(&datos)?;
        }
        Ok(json!({"ok": true}))
    }

    fn con_sesion(&self, ruta: &str, d: &Value, cabecera: &str) -> Result<Value, Fallo> {
        let _c = self.candado.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let ya = ahora();
        let mut datos = self.lee()?;
        let yo = sesion_de_acceso(&datos, cabecera, ya).ok_or_else(|| fallo(401, "Sesión no válida."))?;
        if ruta == "/revoca" {
            let usuario = datos["sesiones"][yo.as_str()]["usuario"].clone();
            let mut n = 0;
            for s in mapa(&mut datos, "sesiones")?.values_mut() {
                let pedida = d.get("sesion").is_some_and(|x| *x == s["id"]) || (d["otras"] == true && s["id"] != yo.as_str());
                if s["usuario"] == usuario && s["revocada"].is_null() && pedida {
                    s["revocada"] = json!("cerrada a distancia");
                    n += 1;
                }
            }
            self.guarda(&datos)?;
            apunta(&format!("sesion {yo}: revocó {n}"));
        }
        Ok(lista(&yo, &datos, ya))
    }

    /// (código, cuerpo, cookies)
    fn ruta(&self, p: &Pedido) -> Result<(u16, Option<Value>, Vec<String>), Fallo> {
        let ip = p.cabecera("x-real-ip").filter(|v| !v.is_empty()).unwrap_or("local");
        let galletas = p.cabecera("cookie").unwrap_or("");
        let mut cabecera = p.cabecera("authorization").unwrap_or("").to_string();
        if cabecera.is_empty() && !cookie(galletas, "stz_acceso").is_empty() {
            cabecera = format!("Bearer {}", cookie(galletas, "stz_acceso"));
        }
        if p.ruta == "/verifica" {
            return Ok((if self.verifica(&cabecera, ip)? { 204 } else { 401 }, None, vec![]));
        }
        if p.metodo == "GET" && p.ruta == "/sesiones" {
            return Ok((200, Some(self.con_sesion("/sesiones", &json!({}), &cabecera)?), vec![]));
        }
        if p.metodo != "POST" || p.cabecera("x-stormz") != Some("1") {
            return Err(mala());
        }
        let mut d: Value = serde_json::from_slice(&p.cuerpo).map_err(|_| mala())?;
        if !d.is_object() {
            return Err(mala());
        }
        let web = d["web"] == true;
        if web && (p.ruta == "/renueva" || p.ruta == "/salir") {
            d["renovacion"] = json!(cookie(galletas, "stz_renueva"));
        }
        let (r, galletas) = match p.ruta.as_str() {
            "/entra" | "/renueva" => {
                let r = if p.ruta == "/entra" { self.entra(&d, ip)? } else { self.renueva(&d, ip)? };
                if web {
                    let g = cookies_de(&r);
                    (json!({"sesion": r["sesion"], "recordar": r["recordar"], "caduca": r["caduca"], "acceso_dura": r["acceso_dura"]}), g)
                } else {
                    (r, vec![])
                }
            }
            "/salir" => (self.salir(&d, &cabecera)?, if web { sin_cookies() } else { vec![] }),
            "/revoca" => (self.con_sesion("/revoca", &d, &cabecera)?, vec![]),
            _ => return Err(fallo(404, "No existe.")),
        };
        Ok((200, Some(r), galletas))
    }
}

struct Pedido {
    metodo: String,
    ruta: String,
    cabeceras: Vec<(String, String)>,
    cuerpo: Vec<u8>,
}

impl Pedido {
    fn cabecera(&self, nombre: &str) -> Option<&str> {
        self.cabeceras.iter().find(|(k, _)| k == nombre).map(|(_, v)| v.as_str())
    }

    fn lee(c: &mut UnixStream) -> Option<Pedido> {
        let mut leido = Vec::new();
        let mut t = [0u8; 4096];
        let fin = loop {
            if let Some(p) = leido.windows(4).position(|w| w == b"\r\n\r\n") {
                break p + 4;
            }
            let n = c.read(&mut t).ok()?;
            if n == 0 || leido.len() > 32 * 1024 {
                return None;
            }
            leido.extend_from_slice(&t[..n]);
        };
        let cabeza = String::from_utf8_lossy(&leido[..fin]).into_owned();
        let mut lineas = cabeza.lines();
        let mut primera = lineas.next()?.split(' ');
        let (metodo, ruta) = (primera.next()?.to_string(), primera.next()?.to_string());
        let cabeceras = lineas.filter_map(|l| l.split_once(':')).map(|(k, v)| (k.to_ascii_lowercase(), v.trim().to_string())).collect();
        let mut p = Pedido { metodo, ruta, cabeceras, cuerpo: Vec::new() };
        let largo: usize = p.cabecera("content-length").and_then(|v| v.parse().ok()).unwrap_or(0);
        // un cuerpo vacío o enorme no se lee: la ruta lo rechaza al no poder entenderlo
        if p.metodo == "POST" && (1..=4000).contains(&largo) {
            let mut cuerpo = leido[fin..].to_vec();
            while cuerpo.len() < largo {
                let n = c.read(&mut t).ok()?;
                if n == 0 {
                    return None;
                }
                cuerpo.extend_from_slice(&t[..n]);
            }
            cuerpo.truncate(largo);
            p.cuerpo = cuerpo;
        }
        Some(p)
    }
}

fn atiende(s: &Servicio, mut c: UnixStream) -> std::io::Result<()> {
    c.set_read_timeout(Some(Duration::from_secs(30)))?;
    let Some(p) = Pedido::lee(&mut c) else { return Ok(()) };
    let (codigo, cuerpo, galletas) = s.ruta(&p).unwrap_or_else(|e| {
        let mut r = json!({"error": e.texto});
        if let Some(espera) = e.espera {
            r["espera"] = json!(espera);
        }
        (e.codigo, Some(r), vec![])
    });
    let cuerpo = cuerpo.map(|v| v.to_string()).unwrap_or_default();
    let mut r = format!("HTTP/1.1 {codigo} -\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n", cuerpo.len());
    for g in galletas {
        r.push_str(&format!("Set-Cookie: {g}\r\n"));
    }
    r.push_str("\r\n");
    r.push_str(&cuerpo);
    c.write_all(r.as_bytes())
}

pub fn sirve() -> std::io::Result<()> {
    let socket = crate::entorno("STZ_SOCKET", "/run/stormz-auth/auth.sock");
    let s = Arc::new(Servicio {
        carpeta: crate::entorno("STZ_CARPETA", "/var/lib/stormz-auth"),
        htpasswd: crate::entorno("STZ_HTPASSWD", "/etc/nginx/stormz.htpasswd"),
        candado: Mutex::default(),
    });
    std::fs::DirBuilder::new().recursive(true).mode(0o700).create(&s.carpeta)?;
    let _ = std::fs::remove_file(&socket);
    let escucha = UnixListener::bind(&socket)?;
    std::fs::set_permissions(&socket, std::fs::Permissions::from_mode(0o660))?;
    for c in escucha.incoming().flatten() {
        let s = s.clone();
        std::thread::spawn(move || {
            let _ = atiende(&s, c);
        });
    }
    Ok(())
}
