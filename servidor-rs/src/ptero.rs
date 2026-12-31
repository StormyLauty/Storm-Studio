//! Paneles Pterodactyl añadidos desde la web. Solo lectura: lista servidores. La clave nunca vuelve al navegador.
use crate::pasos::{corta, hay, texto};
use crate::red::{self, Error};
use crate::util::{candado, lee, privado};
use serde_json::{json, Value};
use std::net::{IpAddr, ToSocketAddrs};

pub fn leer(datos: &str) -> Vec<Value> {
    lee(datos, "paneles.json", json!([])).as_array().cloned().unwrap_or_default()
}

/// ¿Es una dirección de internet? Nunca la propia VPS ni una red privada.
pub fn de_internet(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => {
            let [a, b, c, _] = v.octets();
            !(v.is_private() || v.is_loopback() || v.is_link_local() || v.is_broadcast() || v.is_documentation() || v.is_multicast() || a == 0 || a >= 240
                || (a == 100 && (64..128).contains(&b)) || (a == 198 && (b == 18 || b == 19)) || (a == 192 && b == 0 && c == 0))
        }
        IpAddr::V6(v) => match v.to_ipv4_mapped() {
            Some(m) => de_internet(IpAddr::V4(m)),
            None => {
                let s = v.segments();
                // solo el espacio global, sin documentación, Teredo ni 6to4 (que puede envolver una dirección privada)
                s[0] & 0xe000 == 0x2000 && s[0] != 0x2002 && !(s[0] == 0x2001 && (s[1] < 0x200 || s[1] == 0x0db8))
            }
        },
    }
}

/// Solo https hacia direcciones de internet.
fn publica(url: &str) -> Result<String, String> {
    let mal = || "Escribe la dirección del panel, por ejemplo https://panel.midominio.com".to_string();
    let resto = url.get(..8).filter(|p| p.eq_ignore_ascii_case("https://")).map(|_| &url[8..]).ok_or_else(mal)?;
    let sitio = resto.split(['/', '?', '#']).next().unwrap_or("");
    // nada que dos lectores de direcciones puedan entender distinto
    if sitio.is_empty() || !sitio.chars().all(|c| c.is_ascii_alphanumeric() || ".-:[]".contains(c)) {
        return Err(mal());
    }
    let (nombre, puerto) = match sitio.rsplit_once(':').filter(|(_, p)| !p.contains(']')) {
        Some((n, p)) => (n, p.parse::<u16>().map_err(|_| mal())?),
        None => (sitio, 443),
    };
    let ips: Vec<IpAddr> = (nombre.trim_start_matches('[').trim_end_matches(']'), puerto).to_socket_addrs().map_err(|_| mal())?.map(|a| a.ip()).collect();
    if ips.is_empty() {
        return Err(mal());
    }
    if !ips.into_iter().all(de_internet) {
        return Err("Esa dirección no es pública.".into());
    }
    Ok(format!("https://{sitio}"))
}

fn pide(p: &Value, ruta: &str, segundos: u64) -> Result<Value, String> {
    let base = publica(&texto(&p["url"]))?;
    let auth = format!("Bearer {}", texto(&p["clave"]));
    let (id, secreto) = (texto(&p["cf_id"]), texto(&p["cf_secreto"]));
    let mut cab = vec![("Authorization", auth.as_str()), ("Accept", "application/json"), ("User-Agent", "StormzStudio")];
    if !id.is_empty() {
        cab.extend([("CF-Access-Client-Id", id.as_str()), ("CF-Access-Client-Secret", secreto.as_str())]);
    }
    let no = || "No se pudo leer el panel. Revisa la dirección.".to_string();
    let cuerpo = red::pide(&format!("{base}{ruta}"), &cab, None, segundos, 0).map_err(|e| match e {
        Error::Codigo(401) => "El panel rechazó la clave. Usa una clave de cuenta (empieza por ptlc_).".into(),
        Error::Codigo(403) => "El panel negó el acceso (403). Si usa Cloudflare Access, añade su token de servicio.".into(),
        Error::Codigo(302) => "El panel pide iniciar sesión (Cloudflare Access). Añade su token de servicio.".into(),
        Error::Codigo(n) => format!("El panel respondió {n}."),
        Error::Red => no(),
    })?;
    serde_json::from_slice(&cuerpo).map_err(|_| no())
}

pub fn servidores(p: &Value) -> Result<Vec<Value>, String> {
    let r = pide(p, "/api/client", 15)?;
    let lista = r["data"].as_array().and_then(|l| {
        l.iter()
            .map(|s| {
                let a = s.get("attributes")?;
                let mal = hay(&a["is_suspended"]) || ["suspended", "install_failed", "reinstall_failed"].contains(&texto(&a["status"]).as_str());
                Some(json!({"nombre": a.get("name")?, "id": a.get("identifier")?, "texto": corta(&texto(&a["description"]), 120), "mal": mal}))
            })
            .collect::<Option<Vec<_>>>()
    });
    lista.ok_or_else(|| "No se pudo leer el panel. Revisa la dirección.".into())
}

/// "running", "offline"… o `None` si el panel no lo dice.
pub fn estado(p: &Value, id: &str) -> Option<String> {
    if !(1..=40).contains(&id.len()) || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return None;
    }
    pide(p, &format!("/api/client/servers/{id}/resources"), 10).ok()?["attributes"]["current_state"].as_str().map(str::to_string)
}

pub fn lista(datos: &str) -> Value {
    let paneles: Vec<Value> = leer(datos)
        .iter()
        .map(|p| {
            let (s, e) = match servidores(p) {
                Ok(s) => (s, String::new()),
                Err(e) => (Vec::new(), e),
            };
            json!({"nombre": p["nombre"], "url": p["url"], "servidores": s, "error": e})
        })
        .collect();
    json!({"paneles": paneles})
}

pub fn agrega(datos: &str, d: &Value) -> Result<Value, String> {
    let campo = |k: &str| texto(&d[k]).trim().to_string();
    let nombre = corta(&campo("nombre"), 40);
    let (clave, cf_id, cf_secreto) = (campo("clave"), campo("cf_id"), campo("cf_secreto"));
    if nombre.is_empty() || clave.is_empty() {
        return Err("Faltan el nombre o la clave de API.".into());
    }
    if ![&clave, &cf_id, &cf_secreto].iter().all(|v| v.len() <= 500 && v.bytes().all(|b| (0x21..=0x7e).contains(&b))) {
        return Err("La clave tiene caracteres no válidos.".into());
    }
    let p = json!({"nombre": nombre, "url": publica(&campo("url"))?, "clave": clave, "cf_id": cf_id, "cf_secreto": cf_secreto});
    if leer(datos).iter().any(|x| texto(&x["nombre"]).to_lowercase() == nombre.to_lowercase()) {
        return Err("Ya hay un panel con ese nombre.".into());
    }
    servidores(&p)?; // solo se guarda si conecta
    {
        let _c = candado();
        let mut l = leer(datos);
        l.push(p);
        privado(datos, "paneles.json", &json!(l)).map_err(|_| "No se pudo hacer.")?;
    }
    Ok(lista(datos))
}

pub fn quita(datos: &str, d: &Value) -> Result<Value, String> {
    {
        let _c = candado();
        let mut l = leer(datos);
        l.retain(|p| p["nombre"] != d["nombre"]);
        privado(datos, "paneles.json", &json!(l)).map_err(|_| "No se pudo hacer.")?;
    }
    Ok(lista(datos))
}
