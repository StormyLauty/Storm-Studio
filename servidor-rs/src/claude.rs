//! Llamadas sueltas a Claude (no dejan chat guardado): uso del plan, ofertas vigentes e ideas de agentes.
use crate::fecha::{dia, iso};
use crate::pasos::{ahora, corta, texto};
use crate::util::{candado, ejecuta, escribe, lee};
use serde_json::{json, Value};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

/// El entorno con el que se lanza Claude (el mismo que `ENTORNO` en `motor.py`).
pub fn entorno() -> [(&'static str, String); 5] {
    [("HOME", crate::entorno("HOME", "/home/usuario")), ("PATH", "/usr/bin:/bin".into()), ("CLAUDE_CODE_DISABLE_BACKGROUND_TASKS", "1".into()),
     ("MCP_TIMEOUT", "90000".into()), ("MCP_TOOL_TIMEOUT", "240000".into())]
}

pub fn corto(datos: &str, resto: &[&str], entrada: &str, plazo: u64) -> Result<String, String> {
    let mut c = Command::new("/usr/bin/claude");
    c.args(["-p", "--output-format", "json", "--setting-sources", "", "--strict-mcp-config", "--no-session-persistence"]);
    c.args(resto).env_clear().envs(entorno()).current_dir(datos);
    let (_, salida, _) = ejecuta(c, entrada, plazo).ok_or("Claude no respondió.")?;
    let d: Value = serde_json::from_str(salida.trim()).map_err(|_| "Claude no respondió.")?;
    if d["is_error"] == true {
        return Err(corta(&texto(&d["result"]), 200));
    }
    Ok(texto(&d["result"]))
}

/// El primer objeto JSON que haya en un texto.
pub fn objeto(t: &str) -> Option<Value> {
    serde_json::from_str(&t[t.find('{')?..=t.rfind('}')?]).ok()
}

// ---------- uso del plan ----------
struct Uso {
    datos: Value,
    a: f64,
    pidiendo: bool,
}
static USO: Mutex<Uso> = Mutex::new(Uso { datos: Value::Null, a: 0.0, pidiendo: false });

const MESES: [&str; 12] = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/// «Jan 3, 3pm», «Dec 30, 11:59pm» o «Jan 3, 2027, 1am», en UTC.
fn epoca(t: &str) -> Option<f64> {
    let partes: Vec<&str> = t.split(',').map(str::trim).collect();
    let (fecha, año, hora) = match partes[..] {
        [f, h] => (f, None, h),
        [f, a, h] => (f, Some(a.parse::<i64>().ok()?), h),
        _ => return None,
    };
    let (mes, d) = fecha.split_once(' ')?;
    let mes = MESES.iter().position(|m| m.eq_ignore_ascii_case(mes))? as i64 + 1;
    let d: i64 = d.trim().parse().ok()?;
    let minus = hora.to_ascii_lowercase();
    let (reloj, tarde) = minus.strip_suffix("pm").map(|r| (r, true)).or_else(|| minus.strip_suffix("am").map(|r| (r, false)))?;
    let (h, m) = reloj.split_once(':').unwrap_or((reloj, "0"));
    let h: i64 = h.parse::<i64>().ok()? % 12 + if tarde { 12 } else { 0 };
    let m: i64 = m.parse().ok()?;
    let en = |a: i64| (dia(a, mes, d) * 86400 + h * 3600 + m * 60) as f64;
    Some(match año {
        Some(a) => en(a),
        None => {
            let este: i64 = iso((ahora() / 86400.0) as i64).get(..4)?.parse().ok()?;
            if en(este) < ahora() - 86400.0 { en(este + 1) } else { en(este) }
        }
    })
}

fn lee_uso(t: &str) -> serde_json::Map<String, Value> {
    let mut salida = serde_json::Map::new();
    for (clave, patron) in [("cinco", "Current session:"), ("semana", "Current week (all models):")] {
        let hallado = (|| {
            let linea = t[t.find(patron)? + patron.len()..].lines().next()?.trim_start();
            let (pct, resto) = linea.split_once("% used")?;
            let pct: u64 = pct.parse().ok()?;
            let cuando = resto.split_once("resets ")?.1.split_once(" (UTC)")?.0;
            Some(json!({"pct": pct, "reinicia": epoca(cuando)}))
        })();
        if let Some(v) = hallado {
            salida.insert(clave.into(), v);
        }
    }
    salida
}

/// Lo último que se sabe; si tiene más de un minuto, lo vuelve a preguntar de fondo.
pub fn uso(datos: &str) -> Value {
    let mut u = USO.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    if ahora() - u.a > 60.0 && !u.pidiendo {
        u.pidiendo = true;
        let datos = datos.to_string();
        std::thread::spawn(move || {
            let nuevo = corto(&datos, &["/usage"], "", 90).map(|t| lee_uso(&t)).unwrap_or_default();
            let mut u = USO.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
            if !nuevo.is_empty() {
                let mut v = nuevo;
                v.insert("visto".into(), json!(ahora()));
                u.datos = Value::Object(v);
            }
            u.a = ahora();
            u.pidiendo = false;
        });
    }
    if u.datos.is_null() { json!({}) } else { u.datos.clone() }
}

// ---------- ofertas ----------
static BUSCANDO: AtomicBool = AtomicBool::new(false);
const OFICIAL: [&str; 3] = ["https://support.claude.com/", "https://claude.com/", "https://www.anthropic.com/"];

/// `AAAA-MM-DDTHH:MM[:SS[.f]](Z|±HH:MM)` → segundos.
pub fn iso8601(t: &str) -> Option<f64> {
    let (fecha, resto) = (t.get(..10)?, t.get(11..)?);
    let z = crate::fecha::de_iso(fecha)?;
    let (reloj, zona) = if let Some(r) = resto.strip_suffix('Z') {
        (r, 0)
    } else {
        let p = resto.rfind(['+', '-'])?;
        let (h, m) = resto[p + 1..].split_once(':')?;
        let s = h.parse::<i64>().ok()? * 3600 + m.parse::<i64>().ok()? * 60;
        (&resto[..p], if resto.as_bytes()[p] == b'-' { -s } else { s })
    };
    let mut n = reloj.split(':');
    let h: f64 = n.next()?.parse().ok()?;
    let m: f64 = n.next()?.parse().ok()?;
    let s: f64 = n.next().map_or(Some(0.0), |x| x.parse().ok())?;
    Some((z * 86400 - zona) as f64 + h * 3600.0 + m * 60.0 + s)
}

fn busca(datos: &str) {
    let mut guardado = lee(datos, "ofertas.json", json!({"ofertas": []}));
    let pregunta = format!("Hoy es {}. ¿Qué promociones hay?", iso((ahora() / 86400.0) as i64));
    let r = corto(datos, &["--tools", "WebSearch", "--allowedTools", "WebSearch", "--model", "claude-haiku-5-5", "--system-prompt",
        "Buscas promociones VIGENTES de límites de uso de los planes de Claude, solo en páginas oficiales de claude.com o anthropic.com. \
         Responde SOLO un JSON: {\"ofertas\":[{\"nombre\":str,\"veces\":número,\"inicio\":ISO8601 con zona,\"fin\":ISO8601 con zona,\"url\":str}]}. \
         Si no hay ninguna, {\"ofertas\":[]}."], &pregunta, 200);
    if let Some(l) = r.ok().and_then(|t| objeto(&t)).and_then(|v| v["ofertas"].as_array().cloned()) {
        let halladas: Vec<Value> = l
            .iter()
            .take(4)
            .filter_map(|o| {
                let (veces, url) = (o["veces"].as_f64()?, o["url"].as_str()?);
                let (a, b) = (iso8601(o["inicio"].as_str()?)?, iso8601(o["fin"].as_str()?)?);
                (OFICIAL.iter().any(|p| url.strip_prefix(p).is_some_and(|r| !r.is_empty() && !r.contains(char::is_whitespace))) && veces > 1.0 && veces <= 10.0 && a < b)
                    .then(|| json!({"nombre": corta(&texto(&o["nombre"]), 60), "veces": veces, "inicio": o["inicio"], "fin": o["fin"], "url": url}))
            })
            .collect();
        guardado = json!({"ofertas": halladas});
    }
    guardado["a"] = json!(ahora());
    let _c = candado();
    let _ = escribe(datos, "ofertas.json", &guardado);
}

pub fn ofertas(datos: &str) -> Vec<Value> {
    let guardado = lee(datos, "ofertas.json", json!({"ofertas": [], "a": 0}));
    if ahora() - guardado["a"].as_f64().unwrap_or(0.0) > 86400.0 && !BUSCANDO.swap(true, Ordering::SeqCst) {
        let datos = datos.to_string();
        std::thread::spawn(move || {
            busca(&datos);
            BUSCANDO.store(false, Ordering::SeqCst);
        });
    }
    // comprobada a mano en la página oficial el 29-12-2026
    let navidad = json!({"nombre": "x2 navideño", "veces": 2, "inicio": "2026-12-21T19:00:00+00:00", "fin": "2027-01-04T00:00:00+00:00",
                         "url": "https://support.claude.com/en/articles/19096155-holiday-2026-usage-promotion"});
    let mut vivas: Vec<Value> = Vec::new();
    for o in std::iter::once(&navidad).chain(guardado["ofertas"].as_array().into_iter().flatten()) {
        let (Some(a), Some(b)) = (o["inicio"].as_str().and_then(iso8601), o["fin"].as_str().and_then(iso8601)) else { continue };
        if a <= ahora() && ahora() < b && !vivas.iter().any(|v| v["url"] == o["url"]) {
            let mut v = o.clone();
            v["desde"] = json!(a);
            v["hasta"] = json!(b);
            vivas.push(v);
        }
    }
    vivas
}
