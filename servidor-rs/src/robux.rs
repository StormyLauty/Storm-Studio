//! Ingresos de los juegos de Roblox con la Analytics Query API (clave propia, solo lectura). La clave nunca vuelve al navegador.
use crate::fecha::iso;
use crate::pasos::{ahora, texto};
use crate::red::{self, Error};
use crate::util::{lee, privado};
use serde_json::{json, Map, Value};
use std::sync::Mutex;

const BASE: &str = "https://apis.roblox.com/analytics-query-api/";
const DIAS: i64 = 28;
const DEVEX: f64 = 0.0038; // USD por Robux ganado, tasa estándar de DevEx desde sep-2025
const MINIMO: i64 = 30000;

static CAMBIO: Mutex<(f64, Option<f64>)> = Mutex::new((0.0, None));
static CACHE: Mutex<(f64, Option<Value>)> = Mutex::new((0.0, None));

fn abre<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// Pesos por dólar, se consulta cada 12 h.
fn peso() -> Option<f64> {
    let mut c = abre(&CAMBIO);
    if ahora() - c.0 > 43200.0 {
        match red::json("https://open.er-api.com/v6/latest/USD", &[("User-Agent", "stormz-web")], None, 12).ok().and_then(|r| r["rates"]["MXN"].as_f64()) {
            Some(v) => *c = (ahora(), Some(v)),
            None => c.0 = ahora() - 42600.0,
        }
    }
    c.1
}

fn baja(url: &str, clave: &str, cuerpo: Option<&Value>) -> Result<Value, String> {
    let mut cab = vec![("User-Agent", "stormz-web")];
    if !clave.is_empty() {
        cab.push(("x-api-key", clave));
    }
    let c = cuerpo.map(Value::to_string);
    if c.is_some() {
        cab.push(("Content-Type", "application/json"));
    }
    red::json(url, &cab, c.as_ref().map(String::as_bytes), 12).map_err(|e| match e {
        Error::Codigo(401 | 403) => "La clave no tiene permiso para este juego.".into(),
        Error::Codigo(429) => "Roblox pidió esperar un momento.".into(),
        Error::Codigo(n) => format!("Roblox respondió {n}."),
        Error::Red => "No se pudo conectar con Roblox.".into(),
    })
}

fn serie(clave: &str, universo: i64, metrica: &str) -> Result<Vec<i64>, String> {
    let fin = (ahora() / 86400.0) as i64 + 1;
    let hora = |z: i64| format!("{}T00:00:00Z", iso(z));
    let cuerpo = json!({"metric": metrica, "granularity": "OneDay", "startTime": hora(fin - DIAS), "endTime": hora(fin)});
    let mut r = baja(&format!("{BASE}v1/universes/{universo}/metrics"), clave, Some(&cuerpo))?;
    let limite = ahora() + 25.0;
    while r["done"] != true {
        if ahora() > limite {
            return Err("Roblox tardó demasiado.".into());
        }
        std::thread::sleep(std::time::Duration::from_millis(1500));
        let camino = r["path"].as_str().ok_or("No se pudo conectar con Roblox.")?.trim_start_matches('/').to_string();
        r = baja(&format!("{BASE}{camino}"), clave, None)?;
    }
    if !r["error"].is_null() {
        return Err("Roblox no dio ese dato.".into());
    }
    let mut dias = vec![0.0; DIAS as usize];
    for s in r["response"]["values"].as_array().into_iter().flatten() {
        for p in s["dataPoints"].as_array().into_iter().flatten() {
            let dia = texto(&p["time"]).get(..10).and_then(crate::fecha::de_iso);
            if let Some(i) = dia.map(|d| d - (fin - DIAS)).filter(|i| (0..DIAS).contains(i)) {
                dias[i as usize] += p["value"].as_f64().unwrap_or(0.0);
            }
        }
    }
    Ok(dias.iter().map(|v: &f64| v.round_ties_even() as i64).collect())
}

/// Los juegos que publica `datos.py` para la web.
pub fn juegos() -> Vec<Value> {
    crate::lee_json(&crate::entorno("STZ_JUEGOS", "/var/www/stormz/datos.json")).and_then(|v| v["juegos"].as_array().cloned()).unwrap_or_default()
}

fn clave_guardada(datos: &str) -> String {
    lee(datos, "roblox.json", json!({}))["clave"].as_str().unwrap_or("").to_string()
}

fn uno(clave: &str, j: &Value) -> Value {
    let u = j["id"].as_i64().or_else(|| j["id"].as_str()?.parse().ok()).unwrap_or(0);
    let pases = baja(&format!("https://apis.roblox.com/game-passes/v1/universes/{u}/game-passes?passView=Full&pageSize=50"), "", None).ok().and_then(|r| {
        r["gamePasses"].as_array()?.iter().map(|p| Some(json!({"nombre": p.get("name")?, "precio": p["price"], "venta": p["isForSale"]}))).collect::<Option<Vec<_>>>()
    });
    let mut d: Map<String, Value> = Map::new();
    d.insert("id".into(), json!(u));
    d.insert("nombre".into(), j["nombre"].clone());
    d.insert("grupo".into(), j["grupo"].clone());
    d.insert("pases".into(), json!(pases));
    if !clave.is_empty() {
        for (nombre, metrica) in [("robux", "DailyRevenue"), ("jugadores", "DailyActiveUsers"), ("pagan", "PayingUsers")] {
            match serie(clave, u, metrica) {
                Ok(v) => {
                    d.insert(nombre.into(), json!(v));
                }
                Err(e) => {
                    d.insert("error".into(), json!(e));
                    break;
                }
            }
        }
    }
    Value::Object(d)
}

fn arma(clave: &str) -> Value {
    let lista = juegos();
    // cuatro a la vez
    let hechos: Vec<Value> = lista
        .chunks(4)
        .flat_map(|g| std::thread::scope(|s| g.iter().map(|j| s.spawn(move || uno(clave, j))).collect::<Vec<_>>().into_iter().filter_map(|h| h.join().ok()).collect::<Vec<_>>()))
        .collect();
    json!({"conectado": !clave.is_empty(), "juegos": hechos, "dias": DIAS, "devex": DEVEX, "mxn": peso(), "minimo": MINIMO, "cuando": ahora() as i64})
}

/// Se guarda 10 minutos.
pub fn datos(carpeta: &str) -> Value {
    let mut c = abre(&CACHE);
    if let Some(v) = c.1.as_ref().filter(|_| ahora() - c.0 <= 600.0) {
        return v.clone();
    }
    let v = arma(&clave_guardada(carpeta));
    *c = (ahora(), Some(v.clone()));
    v
}

pub fn conecta(carpeta: &str, d: &Value) -> Result<Value, String> {
    let clave = texto(&d["clave"]).trim().to_string();
    if !(20..=4000).contains(&clave.len()) || !clave.is_ascii() || clave.chars().any(char::is_whitespace) {
        return Err("Eso no parece una clave de Roblox. Cópiala completa.".into());
    }
    let v = arma(&clave);
    let lista = v["juegos"].as_array().cloned().unwrap_or_default();
    if !lista.iter().any(|j| j.get("robux").is_some()) {
        return Err(lista.iter().find_map(|j| j["error"].as_str()).unwrap_or("Roblox no aceptó la clave.").to_string());
    }
    privado(carpeta, "roblox.json", &json!({"clave": clave})).map_err(|_| "No se pudo hacer.")?;
    *abre(&CACHE) = (ahora(), Some(v));
    Ok(json!({"ok": true}))
}

pub fn quita(carpeta: &str) -> Result<Value, String> {
    let _ = std::fs::remove_file(format!("{carpeta}/roblox.json"));
    *abre(&CACHE) = (0.0, None);
    Ok(json!({"ok": true}))
}
