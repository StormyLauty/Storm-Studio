//! Resumen del día: juegos de Roblox, uso de Claude y canales de YouTube y TikTok. Solo datos públicos.
use crate::fecha::iso;
use crate::pasos::{ahora, corta, hay, texto};
use crate::red;
use crate::util::{escribe, lee};
use crate::{claude, redes, robux};
use regex::Regex;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Mutex;

static CACHE: Mutex<Option<HashMap<String, (f64, Option<Value>)>>> = Mutex::new(None);
static CANDADO: Mutex<()> = Mutex::new(());

fn baja(url: &str, galleta: &str) -> Option<String> {
    let mut cab = vec![("User-Agent", red::NAVEGADOR), ("Accept-Language", "en")];
    if !galleta.is_empty() {
        cab.push(("Cookie", galleta));
    }
    red::pide(url, &cab, None, 15, 8).ok().map(|b| String::from_utf8_lossy(&b).into_owned())
}

/// Devuelve lo último que funcionó; si nunca funcionó, `None`.
fn guardado(clave: &str, segundos: f64, f: impl FnOnce() -> Option<Value>) -> Option<Value> {
    let antes = CACHE.lock().unwrap_or_else(std::sync::PoisonError::into_inner).get_or_insert_default().get(clave).cloned();
    let (a, mut valor) = antes.unwrap_or((0.0, None));
    if ahora() - a > segundos {
        valor = f().or(valor);
        CACHE.lock().unwrap_or_else(std::sync::PoisonError::into_inner).get_or_insert_default().insert(clave.into(), (ahora(), valor.clone()));
    }
    valor
}

fn juegos() -> Option<Value> {
    let propios = robux::juegos();
    let ids = propios.iter().map(|j| j["id"].as_i64().or_else(|| j["id"].as_str()?.parse().ok()).map(|n| n.to_string())).collect::<Option<Vec<_>>>()?.join(",");
    let por_id = |url: String| -> Option<HashMap<i64, Value>> {
        let v: Value = serde_json::from_str(&baja(&url, "")?).ok()?;
        v["data"].as_array()?.iter().map(|g| Some((g["id"].as_i64()?, g.clone()))).collect()
    };
    let info = por_id(format!("https://games.roblox.com/v1/games?universeIds={ids}"))?;
    let votos = por_id(format!("https://games.roblox.com/v1/games/votes?universeIds={ids}"))?;
    // de los juegos privados Roblox no da cifras (responde con id 0): salen con su nombre y en cero
    let de = |m: &HashMap<i64, Value>, id: &Value, k: &str| id.as_i64().and_then(|i| m.get(&i)).and_then(|g| g.get(k)).cloned().unwrap_or(json!(0));
    Some(Value::Array(
        propios.iter().map(|j| json!({"id": j["id"], "nombre": j["nombre"], "jugando": de(&info, &j["id"], "playing"), "visitas": de(&info, &j["id"], "visits"),
                                      "favoritos": de(&info, &j["id"], "favoritedCount"), "gusta": de(&votos, &j["id"], "upVotes")})).collect(),
    ))
}

fn busca<'a>(patron: &str, t: &'a str) -> Option<&'a str> {
    Some(Regex::new(patron).ok()?.captures(t)?.get(1)?.as_str())
}

/// «1.2K» → 1200.
fn corto(t: &str) -> Option<i64> {
    let limpio = t.replace(',', "");
    let c = Regex::new(r"^([\d.]+)([KMB]?)").ok()?.captures(&limpio)?;
    let por = match &c[2] {
        "K" => 1e3,
        "M" => 1e6,
        "B" => 1e9,
        _ => 1.0,
    };
    Some((c[1].parse::<f64>().ok()? * por).round_ties_even() as i64)
}

fn youtube(usuario: &str) -> Option<Value> {
    let html = baja(&format!("https://www.youtube.com/@{usuario}"), "SOCS=CAI")?;
    let canal = busca(r#""externalId":"(UC[\w-]+)""#, &html)?.to_string();
    let subs = busca(&format!(r"(?i)@{}\W{{0,12}}•\W{{0,12}}([\d.,]+[KMB]?) subscribers?", regex::escape(usuario)), &html)
        .or_else(|| busca(r#""content":"([\d.,]+[KMB]?) subscribers?""#, &html));
    let videos = busca(r#""content":"([\d.,]+[KMB]?) videos?""#, &html);
    let mut ultimos = Vec::new();
    if let Some(rss) = baja(&format!("https://www.youtube.com/feeds/videos.xml?channel_id={canal}"), "") {
        let entrada = Regex::new(r"(?s)<entry>(.*?)</entry>").ok()?;
        for e in entrada.captures_iter(&rss).take(3) {
            let vistas = busca(r#"<media:statistics views="(\d+)""#, &e[1]).and_then(|v| v.parse::<i64>().ok());
            ultimos.push(json!({"titulo": corta(busca(r"<title>(.*?)</title>", &e[1])?, 80), "vistas": vistas}));
        }
    }
    let cifra = |v: Option<&str>| v.map(corto).map_or(Some(None), |n| n.map(Some));
    Some(json!({"usuario": usuario, "suscriptores": cifra(subs)?, "videos": cifra(videos)?, "ultimos": ultimos}))
}

fn tiktok(usuario: &str) -> Option<Value> {
    let html = baja(&format!("https://www.tiktok.com/@{usuario}"), "")?;
    let n = |k: &str| busca(&format!(r#""{k}":(\d+)"#), &html)?.parse::<i64>().ok();
    if !html.to_lowercase().contains(&format!("\"uniqueid\":\"{}\"", usuario.to_lowercase())) {
        return None;
    }
    Some(json!({"usuario": usuario, "seguidores": n("followerCount")?, "gustas": n("heartCount")?, "videos": n("videoCount")?}))
}

fn claude_hoy(chats: &str, hoy: i64) -> u64 {
    let mut mensajes = 0;
    for f in std::fs::read_dir(chats).into_iter().flatten().flatten() {
        let ruta = f.path();
        let de_hoy = f.metadata().ok().and_then(|m| m.modified().ok()).and_then(|m| m.duration_since(std::time::UNIX_EPOCH).ok())
            .is_some_and(|d| (d.as_secs() as i64 - 6 * 3600).div_euclid(86400) == hoy);
        if ruta.extension().is_none_or(|e| e != "jsonl") || !de_hoy {
            continue;
        }
        let Ok(bytes) = std::fs::read(&ruta) else { continue };
        for linea in String::from_utf8_lossy(&bytes).lines() {
            let Ok(d) = serde_json::from_str::<Value>(linea) else { continue };
            let propio = d["type"] == "user" && !hay(&d["isMeta"]) && d["message"]["content"].as_str().is_some_and(|c| !c.starts_with('<'));
            // la hora viene en UTC: el día de México empieza 6 horas después
            if propio && d["timestamp"].as_str().and_then(crate::claude::iso8601).is_some_and(|s| (s as i64 - 6 * 3600).div_euclid(86400) == hoy) {
                mensajes += 1;
            }
        }
    }
    mensajes
}

fn resta(a: &Value, b: &Value) -> Value {
    json!(a.as_i64().unwrap_or(0) - b.as_i64().unwrap_or(0))
}

fn arma(datos: &str, chats: &str) -> Value {
    let hoy = crate::fecha::ahora().0;
    let cuentas = lee(datos, "redes.json", json!({}));
    let mut j = guardado("juegos", 25.0, juegos).and_then(|v| v.as_array().cloned()).unwrap_or_default();
    let mut yt = cuentas["youtube"].as_str().filter(|u| !u.is_empty()).and_then(|u| guardado(&format!("yt{u}"), 300.0, || youtube(u)));
    let mut tt = cuentas["tiktok"].as_str().filter(|u| !u.is_empty()).and_then(|u| guardado(&format!("tt{u}"), 300.0, || tiktok(u)));
    let oficial = redes::tiktok(datos);
    if hay(&oficial["conectado"]) && !hay(&oficial["error"]) && !oficial["seguidores"].is_null() {
        tt = Some(json!({"usuario": oficial["usuario"], "seguidores": oficial["seguidores"], "gustas": oficial["gustas"], "videos": oficial["videos"], "ultimos": oficial["ultimos"]}));
    }
    // la primera lectura de cada día sirve de base para "hoy +N"
    let mut historia = lee(datos, "historia.json", json!({}));
    let dia = iso(hoy);
    if !historia[dia.as_str()].is_object() {
        historia[dia.as_str()] = json!({});
    }
    let mut actuales: Vec<(String, Value)> = j.iter().map(|g| (format!("v{}", texto_id(&g["id"])), g["visitas"].clone())).collect();
    if let Some(y) = yt.as_ref().filter(|y| !y["suscriptores"].is_null()) {
        actuales.push((format!("yt{}", texto(&y["usuario"])), y["suscriptores"].clone()));
    }
    if let Some(t) = &tt {
        actuales.push((format!("tt{}", texto(&t["usuario"])), t["seguidores"].clone()));
    }
    if let Some(base) = historia[dia.as_str()].as_object_mut() {
        for (k, v) in actuales {
            base.entry(k).or_insert(v);
        }
    }
    let base = historia[dia.as_str()].clone();
    if let Some(o) = historia.as_object() {
        let mut dias: Vec<&String> = o.keys().collect();
        dias.sort();
        let ultimos: serde_json::Map<String, Value> = dias[dias.len().saturating_sub(60)..].iter().map(|k| ((*k).clone(), o[k.as_str()].clone())).collect();
        let _ = escribe(datos, "historia.json", &Value::Object(ultimos));
    }
    for g in &mut j {
        g["hoy"] = resta(&g["visitas"], &base[format!("v{}", texto_id(&g["id"])).as_str()]);
    }
    if let Some(y) = yt.as_mut() {
        if let Some(b) = base.get(format!("yt{}", texto(&y["usuario"]))) {
            y["hoy"] = resta(&y["suscriptores"], b);
        }
    }
    if let Some(t) = tt.as_mut() {
        t["hoy"] = resta(&t["seguidores"], &base[format!("tt{}", texto(&t["usuario"])).as_str()]);
    }
    let uso = claude::uso(datos);
    json!({"juegos": j, "claude": {"mensajes": claude_hoy(chats, hoy), "cinco": uso["cinco"], "semana": uso["semana"]}, "youtube": yt, "tiktok": tt, "redes": cuentas,
           "ingresos": redes::youtube(datos), "tiktok_oficial": {"conectado": oficial["conectado"], "error": oficial["error"], "vuelta": oficial["vuelta"]}, "actualizado": ahora()})
}

/// El id tal como lo escribe Python al armar una clave.
fn texto_id(v: &Value) -> String {
    v.as_str().map_or_else(|| v.to_string(), str::to_string)
}

fn ganancias(datos: &str) -> Value {
    let mut g = json!({"roblox": null, "mxn": null, "tiktok": lee(datos, "ganancias.json", json!({}))["tiktok"]});
    let r = robux::datos(datos);
    g["mxn"] = r["mxn"].clone();
    let lista = r["juegos"].as_array().cloned().unwrap_or_default();
    if hay(&r["conectado"]) && lista.iter().any(|j| j.get("robux").is_some()) {
        let total: i64 = lista.iter().flat_map(|j| j["robux"].as_array().into_iter().flatten()).filter_map(Value::as_i64).sum();
        g["roblox"] = json!({"robux": total, "usd": total as f64 * r["devex"].as_f64().unwrap_or(0.0)});
    }
    g
}

pub fn resumen(datos: &str, chats: &str) -> Value {
    let mut todo = {
        let _c = CANDADO.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        arma(datos, chats)
    };
    todo["ganancias"] = ganancias(datos);
    todo
}

pub fn anota(datos: &str, chats: &str, d: &Value) -> Result<Value, String> {
    let v = d["usd"].as_f64().or_else(|| d["usd"].as_str()?.trim().parse().ok()).ok_or("Escribe una cantidad en dólares.")?;
    let v = (v * 100.0).round_ties_even() / 100.0;
    if !(0.0..=10_000_000.0).contains(&v) {
        return Err("Esa cantidad no es válida.".into());
    }
    escribe(datos, "ganancias.json", &json!({"tiktok": v})).map_err(|_| "No se pudo hacer.")?;
    Ok(resumen(datos, chats))
}

pub fn conecta(datos: &str, chats: &str, d: &Value) -> Result<Value, String> {
    let red = d["red"].as_str().unwrap_or("");
    if red != "youtube" && red != "tiktok" {
        return Err("Red no válida.".into());
    }
    let dado = texto(&d["usuario"]);
    let limpio = dado.trim().trim_end_matches('/');
    let usuario = limpio.rsplit('@').next().unwrap_or("").split('/').next().unwrap_or("").split('?').next().unwrap_or("").to_string();
    {
        let _c = CANDADO.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
        let mut cuentas = lee(datos, "redes.json", json!({}));
        if usuario.is_empty() {
            if let Some(o) = cuentas.as_object_mut() {
                o.shift_remove(red);
            }
        } else {
            if dado.split('/').next().unwrap_or("").contains(".com") && dado.contains('@') && !dado.contains('/') {
                return Err("Eso es un correo. Escribe tu @usuario del canal.".into());
            }
            if !(2..=40).contains(&usuario.len()) || !usuario.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c)) {
                return Err("Escribe tu @usuario o pega el enlace de tu canal.".into());
            }
            let hallado = if red == "youtube" { youtube(&usuario) } else { tiktok(&usuario) };
            if hallado.is_none() {
                return Err(format!("No encontré @{usuario} en {}.", if red == "youtube" { "YouTube" } else { "TikTok" }));
            }
            cuentas[red] = json!(usuario);
        }
        escribe(datos, "redes.json", &cuentas).map_err(|_| "No se pudo hacer.")?;
    }
    Ok(resumen(datos, chats))
}
