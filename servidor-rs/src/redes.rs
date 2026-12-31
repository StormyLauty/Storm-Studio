//! YouTube y TikTok por la vía oficial (OAuth, solo lectura). Las credenciales nunca vuelven al navegador.
use crate::fecha::iso;
use crate::pasos::{ahora, corta, hay, texto};
use crate::red::{self, formulario, Error};
use crate::util::{lee, privado};
use serde_json::{json, Map, Value};
use std::sync::{Mutex, MutexGuard};

const VUELTA_YT: &str = "https://tu-servidor.example.com/stormz/api/youtube/vuelta";
const VUELTA_TT: &str = "https://tu-servidor.example.com/stormz/api/tiktok/vuelta";
const PERMISOS: &str = "https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/yt-analytics-monetary.readonly";
const API_TT: &str = "https://open.tiktokapis.com/v2/";

/// El `state` pendiente de un permiso y la última lectura.
struct Red {
    state: String,
    cuando: f64,
    leido: f64,
    valor: Value,
}
const VACIA: Red = Red { state: String::new(), cuando: 0.0, leido: 0.0, valor: Value::Null };
static YT: Mutex<Red> = Mutex::new(VACIA);
static TT: Mutex<Red> = Mutex::new(VACIA);

fn abre(m: &Mutex<Red>) -> MutexGuard<'_, Red> {
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn solo(t: &str, largos: std::ops::RangeInclusive<usize>, mas: &str) -> bool {
    largos.contains(&t.len()) && t.chars().all(|c| c.is_ascii_alphanumeric() || mas.contains(c))
}

fn nuevo_state(r: &mut Red) {
    r.state = crate::adjuntos::identificador().unwrap_or_default();
    r.cuando = ahora();
}

/// El valor de la vuelta; `Err` con lo que se le dice al usuario.
fn permiso(r: &mut Red, consulta: &str, boton: &str) -> Result<String, String> {
    let state = crate::adjuntos::del_query(consulta, "state");
    if r.state.is_empty() || state != r.state || ahora() - r.cuando > 900.0 {
        return Err(format!("El enlace caducó. Vuelve a pulsar «{boton}» en la web."));
    }
    r.state.clear();
    Ok(crate::adjuntos::del_query(consulta, "code"))
}

// ---------- YouTube ----------
pub fn prepara_youtube(datos: &str, d: &Value) -> Result<Value, String> {
    let (id, secreto) = (texto(&d["client_id"]).trim().to_string(), texto(&d["secreto"]).trim().to_string());
    if !id.strip_suffix(".apps.googleusercontent.com").is_some_and(|n| solo(n, 1..=200, "_-")) {
        return Err("El ID de cliente termina en .apps.googleusercontent.com".into());
    }
    if !solo(&secreto, 10..=120, "_-") {
        return Err("Falta el secreto del cliente.".into());
    }
    let mut r = abre(&YT);
    privado(datos, "youtube.json", &json!({"client_id": id, "secreto": secreto})).map_err(|_| "No se pudo hacer.")?;
    r.leido = 0.0;
    nuevo_state(&mut r);
    let consulta = formulario(&[("client_id", &id), ("redirect_uri", VUELTA_YT), ("response_type", "code"), ("scope", PERMISOS), ("access_type", "offline"),
                                ("prompt", "select_account consent"), ("state", &r.state)]);
    Ok(json!({"url": format!("https://accounts.google.com/o/oauth2/v2/auth?{consulta}")}))
}

fn token_google(campos: &[(&str, &str)]) -> Result<Value, Error> {
    red::json("https://oauth2.googleapis.com/token", &[("Content-Type", "application/x-www-form-urlencoded")], Some(formulario(campos).as_bytes()), 20)
}

pub fn vuelta_youtube(datos: &str, consulta: &str) -> String {
    let mut r = abre(&YT);
    let codigo = match permiso(&mut r, consulta, "Conectar ingresos") {
        Ok(c) if c.is_empty() => return "No se dio el permiso. No se conectó nada.".into(),
        Ok(c) => c,
        Err(e) => return e,
    };
    let mut d = lee(datos, "youtube.json", json!({}));
    let renueva = token_google(&[("code", &codigo), ("client_id", &texto(&d["client_id"])), ("client_secret", &texto(&d["secreto"])), ("redirect_uri", VUELTA_YT), ("grant_type", "authorization_code")])
        .ok()
        .and_then(|x| x["refresh_token"].as_str().map(str::to_string));
    let Some(renueva) = renueva else { return "Google no aceptó las credenciales. Revisa el ID y el secreto.".into() };
    d["refresh"] = json!(renueva);
    if privado(datos, "youtube.json", &d).is_err() {
        return "No se pudo guardar la conexión.".into();
    }
    r.leido = 0.0;
    "Listo: YouTube quedó conectado.".into()
}

pub fn quita_youtube(datos: &str) -> Result<Value, String> {
    let mut r = abre(&YT);
    privado(datos, "youtube.json", &json!({})).map_err(|_| "No se pudo hacer.")?;
    r.leido = 0.0;
    Ok(json!({"ok": true}))
}

fn informe(token: &str, base: &[(&str, &str)], mas: &[(&str, &str)]) -> Result<Vec<Value>, Error> {
    let campos: Vec<(&str, &str)> = base.iter().chain(mas).copied().collect();
    let r = red::json(&format!("https://youtubeanalytics.googleapis.com/v2/reports?{}", formulario(&campos)), &[("Authorization", token)], None, 20)?;
    let nombres: Vec<String> = r["columnHeaders"].as_array().ok_or(Error::Red)?.iter().map(|c| texto(&c["name"])).collect();
    Ok(r["rows"].as_array().into_iter().flatten().map(|f| Value::Object(nombres.iter().cloned().zip(f.as_array().into_iter().flatten().cloned()).collect())).collect())
}

fn mete(salida: &mut Value, de: Option<&Value>) {
    for (k, v) in de.and_then(Value::as_object).into_iter().flatten() {
        salida[k.as_str()] = v.clone();
    }
}

fn consulta_youtube(d: &Value) -> Result<Value, Error> {
    let t = token_google(&[("client_id", &texto(&d["client_id"])), ("client_secret", &texto(&d["secreto"])), ("refresh_token", &texto(&d["refresh"])), ("grant_type", "refresh_token")])?;
    let token = format!("Bearer {}", t["access_token"].as_str().ok_or(Error::Red)?);
    let canales = red::json("https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true", &[("Authorization", &token)], None, 20)?;
    let Some(canal) = canales["items"].as_array().and_then(|l| l.first()) else {
        return Ok(json!({"conectado": true, "error": "La cuenta que elegiste no tiene canal de YouTube. Pulsa Reconectar y elige la cuenta o el canal correcto."}));
    };
    let hoy = (ahora() / 86400.0) as i64;
    let (desde, hasta) = (iso(hoy - 28), iso(hoy));
    let base = [("ids", "channel==MINE"), ("startDate", desde.as_str()), ("endDate", hasta.as_str())];
    let mut salida = json!({"conectado": true, "monetizado": true, "canal": canal["snippet"]["title"]});
    let con_dinero = (|| -> Result<(), Error> {
        let todo = informe(&token, &base, &[("metrics", "estimatedRevenue,views,estimatedMinutesWatched"), ("currency", "USD")])?;
        mete(&mut salida, todo.first());
        let dias = informe(&token, &base, &[("metrics", "estimatedRevenue"), ("dimensions", "day"), ("currency", "USD"), ("sort", "-day"), ("maxResults", "1")])?;
        if let Some(d) = dias.first() {
            salida["ultimo"] = d.clone();
        }
        Ok(())
    })();
    match con_dinero {
        Ok(()) => {}
        // sin Programa de Socios no hay ingresos, pero sí vistas
        Err(Error::Codigo(401 | 403)) => {
            let vistas = informe(&token, &base, &[("metrics", "views,estimatedMinutesWatched")])?;
            mete(&mut salida, vistas.first());
            salida["monetizado"] = json!(false);
        }
        Err(e) => return Err(e),
    }
    Ok(salida)
}

pub fn youtube(datos: &str) -> Value {
    let d = lee(datos, "youtube.json", json!({}));
    if !hay(&d["refresh"]) {
        return json!({"conectado": false, "vuelta": VUELTA_YT});
    }
    let mut r = abre(&YT);
    if ahora() - r.leido > 600.0 {
        r.valor = consulta_youtube(&d).unwrap_or_else(|e| {
            let dicho = match e {
                Error::Codigo(400 | 401 | 403) => "Google rechazó el acceso. Vuelve a conectar y revisa que las dos API estén activadas.".to_string(),
                Error::Codigo(n) => format!("Google respondió {n}."),
                Error::Red => "No pude leer YouTube ahora.".into(),
            };
            json!({"conectado": true, "error": dicho})
        });
        r.leido = ahora();
    }
    let mut v = r.valor.clone();
    v["vuelta"] = json!(VUELTA_YT);
    v
}

// ---------- TikTok ----------
fn pide_tt(ruta: &str, campos: Option<&[(&str, &str)]>, cuerpo: Option<&Value>, token: &str) -> Result<Value, Error> {
    let mut cab = Vec::new();
    if !token.is_empty() {
        cab.push(("Authorization", token));
    }
    let enviado = match (campos, cuerpo) {
        (Some(c), _) => {
            cab.push(("Content-Type", "application/x-www-form-urlencoded"));
            Some(formulario(c))
        }
        (_, Some(j)) => {
            cab.push(("Content-Type", "application/json"));
            Some(j.to_string())
        }
        _ => None,
    };
    red::json(&format!("{API_TT}{ruta}"), &cab, enviado.as_ref().map(String::as_bytes), 20)
}

pub fn prepara_tiktok(datos: &str, d: &Value) -> Result<Value, String> {
    let (clave, secreto) = (texto(&d["client_key"]).trim().to_string(), texto(&d["secreto"]).trim().to_string());
    if !solo(&clave, 8..=60, "") {
        return Err("La Client key son solo letras y números.".into());
    }
    if !solo(&secreto, 8..=120, "_-") {
        return Err("Falta el Client secret.".into());
    }
    let mut r = abre(&TT);
    privado(datos, "tiktok.json", &json!({"client_key": clave, "secreto": secreto})).map_err(|_| "No se pudo hacer.")?;
    r.leido = 0.0;
    nuevo_state(&mut r);
    let consulta = formulario(&[("client_key", &clave), ("scope", "user.info.basic,user.info.stats,video.list"), ("response_type", "code"),
                                ("redirect_uri", VUELTA_TT), ("state", &r.state), ("disable_auto_auth", "1")]);
    Ok(json!({"url": format!("https://www.tiktok.com/v2/auth/authorize/?{consulta}")}))
}

pub fn vuelta_tiktok(datos: &str, consulta: &str) -> String {
    let mut r = abre(&TT);
    let codigo = match permiso(&mut r, consulta, "Conexión oficial") {
        Ok(c) if c.is_empty() => return "TikTok no dio el permiso. No se conectó nada.".into(),
        Ok(c) => c,
        Err(e) => return e,
    };
    let mut d = lee(datos, "tiktok.json", json!({}));
    let campos = [("client_key", texto(&d["client_key"])), ("client_secret", texto(&d["secreto"]))];
    let renueva = pide_tt("oauth/token/", Some(&[(campos[0].0, &campos[0].1), (campos[1].0, &campos[1].1), ("code", &codigo), ("grant_type", "authorization_code"), ("redirect_uri", VUELTA_TT)]), None, "")
        .ok()
        .and_then(|x| x["refresh_token"].as_str().map(str::to_string));
    let Some(renueva) = renueva else { return "TikTok no aceptó las credenciales. Revisa que sean las del Sandbox.".into() };
    d["refresh"] = json!(renueva);
    if privado(datos, "tiktok.json", &d).is_err() {
        return "No se pudo guardar la conexión.".into();
    }
    r.leido = 0.0;
    "Listo: TikTok quedó conectado.".into()
}

pub fn quita_tiktok(datos: &str) -> Result<Value, String> {
    let mut r = abre(&TT);
    privado(datos, "tiktok.json", &json!({})).map_err(|_| "No se pudo hacer.")?;
    r.leido = 0.0;
    Ok(json!({"ok": true}))
}

fn consulta_tiktok(datos: &str) -> Result<Value, Error> {
    let mut d = lee(datos, "tiktok.json", json!({}));
    let r = pide_tt("oauth/token/", Some(&[("client_key", &texto(&d["client_key"])), ("client_secret", &texto(&d["secreto"])), ("grant_type", "refresh_token"), ("refresh_token", &texto(&d["refresh"]))]), None, "")?;
    // TikTok cambia el token de renovación en cada uso: se guarda el nuevo antes de seguir
    d["refresh"] = r.get("refresh_token").ok_or(Error::Red)?.clone();
    let token = format!("Bearer {}", r["access_token"].as_str().ok_or(Error::Red)?);
    privado(datos, "tiktok.json", &d).map_err(|_| Error::Red)?;
    let u = pide_tt("user/info/?fields=display_name,follower_count,likes_count,video_count", None, None, &token)?["data"]["user"].clone();
    if !u.is_object() {
        return Err(Error::Red);
    }
    let ultimos: Vec<Value> = pide_tt("video/list/?fields=title,video_description,view_count", None, Some(&json!({"max_count": 5})), &token)
        .ok()
        .and_then(|v| v["data"]["videos"].as_array().cloned())
        .unwrap_or_default()
        .iter()
        .map(|x| {
            let t = Some(texto(&x["title"])).filter(|t| !t.is_empty()).unwrap_or_else(|| texto(&x["video_description"]));
            json!({"titulo": corta(if t.is_empty() { "Sin título" } else { &t }, 80), "vistas": x["view_count"]})
        })
        .collect();
    let nombre = u.get("display_name").cloned().unwrap_or_else(|| json!(""));
    Ok(json!({"conectado": true, "usuario": nombre, "seguidores": u["follower_count"], "gustas": u["likes_count"], "videos": u["video_count"], "ultimos": ultimos}))
}

pub fn tiktok(datos: &str) -> Value {
    let mut r = abre(&TT);
    if !hay(&lee(datos, "tiktok.json", json!({}))["refresh"]) {
        let mut v = Map::new();
        v.insert("conectado".into(), json!(false));
        v.insert("vuelta".into(), json!(VUELTA_TT));
        return Value::Object(v);
    }
    if ahora() - r.leido > 600.0 {
        r.valor = consulta_tiktok(datos).unwrap_or_else(|e| {
            let dicho = match e {
                Error::Codigo(400 | 401 | 403) => "TikTok rechazó el acceso. Vuelve a conectar.".to_string(),
                Error::Codigo(n) => format!("TikTok respondió {n}."),
                Error::Red => "No pude leer TikTok. Vuelve a conectar y marca todos los permisos.".into(),
            };
            json!({"conectado": true, "error": dicho})
        });
        r.leido = ahora();
    }
    let mut v = r.valor.clone();
    v["vuelta"] = json!(VUELTA_TT);
    v
}
