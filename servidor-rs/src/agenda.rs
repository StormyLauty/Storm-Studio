//! Agenda y campanita: copia de las rutas de `agenda.py` y de la lectura de `avisos.py`.
//! Comparte `agenda.json` con Python y con la herramienta de Claude con el mismo candado (`flock`).
//! Los recordatorios, los avisos al teléfono y marcar como leído siguen en Python.
use crate::fecha::{ahora, dia, iso};
use crate::gym::{entero, Fallo};
use crate::pasos::corta;
use serde_json::{json, Map, Value};
use std::io::Write;
use std::os::unix::fs::OpenOptionsExt;
use Fallo::{Dicho, Roto};

pub const COLORES: [&str; 5] = ["rosa", "violeta", "azul", "verde", "naranja"];
const SERVICIOS: [&str; 4] = [".push.apple.com", "fcm.googleapis.com", "updates.push.services.mozilla.com", ".notify.windows.com"];
use crate::avisos::NOMBRES;

struct Candado(#[allow(dead_code)] std::fs::File);

fn abre(carpeta: &str) -> Result<(Candado, Value), Fallo> {
    let c = std::fs::OpenOptions::new().create(true).append(true).open(format!("{carpeta}/agenda.candado"))?;
    c.lock()?;
    let mut d: Value = match std::fs::read(format!("{carpeta}/agenda.json")) {
        Ok(b) => serde_json::from_slice(&b).map_err(|_| Roto)?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => json!({}),
        Err(_) => return Err(Roto),
    };
    let o = d.as_object_mut().ok_or(Roto)?;
    for k in ["citas", "avisos", "telefonos"] {
        if !o.entry(k).or_insert(json!([])).is_array() {
            return Err(Roto);
        }
    }
    Ok((Candado(c), d))
}

fn guarda_archivo(carpeta: &str, d: &Value) -> Result<(), Fallo> {
    let tmp = format!("{carpeta}/agenda.tmp");
    let mut f = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(&tmp)?;
    f.write_all(d.to_string().as_bytes())?;
    std::fs::rename(tmp, format!("{carpeta}/agenda.json"))?;
    Ok(())
}

fn lista<'a>(d: &'a Value, k: &str) -> &'a [Value] {
    d[k].as_array().map_or(&[], Vec::as_slice)
}

fn publica(c: &Value) -> Value {
    let mut o = Map::new();
    for k in ["id", "titulo", "fecha", "hora", "duracion", "nota", "color", "por"] {
        o.insert(k.into(), c[k].clone());
    }
    Value::Object(o)
}

fn citas(d: &Value) -> Vec<Value> {
    let mut l: Vec<Value> = lista(d, "citas").iter().map(publica).collect();
    l.sort_by(|a, b| (a["fecha"].as_str(), a["hora"].as_str()).cmp(&(b["fecha"].as_str(), b["hora"].as_str())));
    l
}

pub fn base64(t: &str) -> Option<Vec<u8>> {
    let (mut v, mut acc, mut bits) = (Vec::new(), 0u32, 0);
    for c in t.bytes().filter(|c| !c.is_ascii_whitespace() && *c != b'=') {
        let n = match c {
            b'A'..=b'Z' => c - b'A',
            b'a'..=b'z' => c - b'a' + 26,
            b'0'..=b'9' => c - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            _ => return None,
        };
        acc = (acc << 6 | u32::from(n)) & 0xffffff;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            v.push((acc >> bits) as u8);
        }
    }
    Some(v)
}

pub fn base64_url(b: &[u8]) -> String {
    const A: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    let mut s = String::new();
    for t in b.chunks(3) {
        let n = t.iter().enumerate().fold(0u32, |n, (i, x)| n | u32::from(*x) << (16 - 8 * i));
        for i in 0..=t.len() {
            s.push(A[(n >> (18 - 6 * i) & 63) as usize] as char);
        }
    }
    s
}

pub fn datos(carpeta: &str) -> Result<Value, Fallo> {
    let llave = crate::push::llave_publica(carpeta).ok_or(Fallo::Roto)?;
    abre(carpeta).map(|(_c, d)| {
        let ya = segundos();
        let avisos: Vec<&Value> = lista(&d, "avisos").iter().filter(|a| ya - a["cuando"].as_f64().unwrap_or(0.0) < 172800.0).collect();
        json!({"citas": citas(&d), "avisos": avisos, "telefonos": lista(&d, "telefonos").len(), "llave": llave, "hoy": iso(ahora().0)})
    })
}

fn segundos() -> f64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64())
}

/// `str(x)` de Python para lo que puede llegar en un formulario.
fn cadena(v: &Value) -> String {
    match v {
        Value::String(s) => s.clone(),
        Value::Bool(b) => if *b { "True" } else { "False" }.to_string(),
        Value::Null => String::new(),
        otro => otro.to_string(),
    }
}
fn hay(v: &Value) -> bool {
    !crate::pasos::texto(v).is_empty()
}

/// Como `strptime('%Y-%m-%d %H:%M')`: admite meses, días y horas de una cifra.
fn momento(fecha: &str, hora: &str) -> Option<(String, String)> {
    let numero = |s: &str, max: usize| -> Option<i64> { (!s.is_empty() && s.len() <= max && s.bytes().all(|b| b.is_ascii_digit())).then(|| s.parse().ok()).flatten() };
    let f: Vec<&str> = fecha.split('-').collect();
    let h: Vec<&str> = hora.split(':').collect();
    if f.len() != 3 || h.len() != 2 || f[0].len() != 4 {
        return None;
    }
    let (a, m, d) = (numero(f[0], 4)?, numero(f[1], 2)?, numero(f[2], 2)?);
    let (hh, mm) = (numero(h[0], 2)?, numero(h[1], 2)?);
    let normal = format!("{a:04}-{m:02}-{d:02}");
    (a >= 1 && (1..=12).contains(&m) && hh < 24 && mm < 60 && iso(dia(a, m, d)) == normal).then(|| (normal, format!("{hh:02}:{mm:02}")))
}

/// Las citas entre dos fechas (incluidas), en orden.
pub fn entre(carpeta: &str, desde: Option<&str>, hasta: Option<&str>) -> Result<Vec<Value>, Fallo> {
    let (_c, d) = abre(carpeta)?;
    let dentro = |c: &Value| {
        let f = c["fecha"].as_str().unwrap_or("");
        desde.is_none_or(|x| x.is_empty() || f >= x) && hasta.is_none_or(|x| x.is_empty() || f <= x)
    };
    Ok(citas(&d).into_iter().filter(dentro).collect())
}

pub fn guarda(carpeta: &str, x: &Value) -> Result<Value, Fallo> {
    guarda_por(carpeta, x, "tu")
}

/// `por` queda apuntado solo en las citas nuevas: quién la creó.
pub fn guarda_por(carpeta: &str, x: &Value, por: &str) -> Result<Value, Fallo> {
    let (_c, mut d) = abre(carpeta)?;
    let ident = if hay(&x["id"]) { cadena(&x["id"]) } else { String::new() };
    let vieja = lista(&d, "citas").iter().find(|c| c["id"] == ident.as_str()).cloned();
    if !ident.is_empty() && vieja.is_none() {
        return Err(Dicho("Esa cita ya no existe."));
    }
    let nueva = vieja.is_none();
    let mut c = match vieja {
        Some(c) => c,
        None => json!({"id": &crate::adjuntos::identificador()?[..10], "titulo": "", "fecha": "", "hora": "09:00", "duracion": 60, "nota": "",
                       "color": COLORES[lista(&d, "citas").len() % COLORES.len()], "por": por, "creada": "", "avisada": ""}),
    };
    for (campo, largo) in [("titulo", 120), ("nota", 600)] {
        if !x[campo].is_null() {
            c[campo] = json!(corta(&cadena(&x[campo]).split_whitespace().collect::<Vec<_>>().join(" "), largo));
        }
    }
    for campo in ["fecha", "hora"] {
        if hay(&x[campo]) {
            c[campo] = json!(cadena(&x[campo]));
        }
    }
    if let Some(color) = x["color"].as_str().filter(|c| COLORES.contains(c)) {
        c["color"] = json!(color);
    }
    if !x["duracion"].is_null() {
        c["duracion"] = json!(entero(&x["duracion"]).ok_or(Dicho("La duración va en minutos."))?.clamp(5, 1440));
    }
    if !hay(&c["titulo"]) {
        return Err(Dicho("Falta el nombre de la cita."));
    }
    let (fecha, hora) = momento(c["fecha"].as_str().unwrap_or(""), c["hora"].as_str().unwrap_or("")).ok_or(Dicho("La fecha va como AAAA-MM-DD y la hora como HH:MM."))?;
    let cuando = format!("{fecha} {hora}");
    c["fecha"] = json!(fecha);
    c["hora"] = json!(hora);
    let id = c["id"].clone();
    if nueva || c["para"] != cuando.as_str() {
        let (hoy, reloj) = ahora();
        c["para"] = json!(cuando);
        c["avisada"] = json!("");
        c["creada"] = json!(format!("{}T{reloj}", iso(hoy)));
        d["avisos"].as_array_mut().ok_or(Roto)?.retain(|a| a["cita"] != id);
    }
    let todas = d["citas"].as_array_mut().ok_or(Roto)?;
    if nueva {
        if todas.len() >= 2000 {
            return Err(Dicho("La agenda está llena."));
        }
        todas.push(c.clone());
    } else {
        for o in todas.iter_mut().filter(|o| o["id"] == id) {
            *o = c.clone();
        }
    }
    let r = publica(&c);
    guarda_archivo(carpeta, &d)?;
    Ok(json!({"cita": r}))
}

pub fn quita(carpeta: &str, x: &Value) -> Result<Value, Fallo> {
    let ident = if hay(&x["id"]) { cadena(&x["id"]) } else { String::new() };
    let (_c, mut d) = abre(carpeta)?;
    let antes = lista(&d, "citas").len();
    d["citas"].as_array_mut().ok_or(Roto)?.retain(|c| c["id"] != ident.as_str());
    if lista(&d, "citas").len() == antes {
        return Err(Dicho("Esa cita ya no existe."));
    }
    d["avisos"].as_array_mut().ok_or(Roto)?.retain(|a| a["cita"] != ident.as_str());
    guarda_archivo(carpeta, &d)?;
    Ok(json!({"ok": true}))
}

/// Solo servicios de avisos conocidos: una suscripción falsa no puede hacer que el servidor llame a donde quiera.
fn servicio_conocido(url: &str) -> bool {
    if url.len() > 1000 || url.chars().any(|c| c.is_whitespace() || c.is_control() || c == '\\') {
        return false;
    }
    let Some(resto) = url.get(..8).filter(|p| p.eq_ignore_ascii_case("https://")).and_then(|_| url.get(8..)) else { return false };
    let destino = resto.split(['/', '?', '#']).next().unwrap_or("");
    if destino.contains('@') {
        return false;
    }
    let (host, puerto) = destino.split_once(':').unwrap_or((destino, ""));
    let host = host.to_ascii_lowercase();
    (puerto.is_empty() || puerto == "443") && SERVICIOS.iter().any(|s| host == *s || (s.starts_with('.') && host.ends_with(s)))
}

fn llave_de_telefono(s: &str, de: usize, a: usize) -> bool {
    (de..=a).contains(&s.len()) && s.bytes().all(|b| b.is_ascii_alphanumeric() || b"_=+/-".contains(&b))
}

pub fn suscribe(carpeta: &str, x: &Value) -> Result<Value, Fallo> {
    const MALA: Fallo = Dicho("El teléfono no mandó una suscripción válida.");
    let (Some(url), Some(p256), Some(auth)) = (x["endpoint"].as_str(), x["keys"]["p256dh"].as_str(), x["keys"]["auth"].as_str()) else { return Err(MALA) };
    if !servicio_conocido(url) || !llave_de_telefono(p256, 20, 200) || !llave_de_telefono(auth, 8, 60) {
        return Err(MALA);
    }
    let (_c, mut d) = abre(carpeta)?;
    let t = d["telefonos"].as_array_mut().ok_or(Roto)?;
    t.retain(|t| t["endpoint"] != url);
    t.push(json!({"endpoint": url, "keys": {"p256dh": p256, "auth": auth}}));
    let sobran = t.len().saturating_sub(6);
    t.drain(..sobran);
    guarda_archivo(carpeta, &d)?;
    Ok(json!({"ok": true}))
}

/// La campanita (solo lectura).
pub fn avisos(carpeta: &str) -> Result<Value, Fallo> {
    let d = crate::lee_json(&format!("{carpeta}/avisos.json")).filter(Value::is_object).unwrap_or_else(|| json!({}));
    let ya = segundos();
    let mut l: Vec<Value> = lista(&d, "lista").iter().filter(|a| ya - a["cuando"].as_f64().unwrap_or(0.0) < 14.0 * 86400.0).cloned().collect();
    {
        let (_c, ag) = abre(carpeta)?;
        for r in lista(&ag, "avisos").iter().filter(|r| ya - r["cuando"].as_f64().unwrap_or(0.0) < 172800.0) {
            let visto = lista(&d, "hitos").contains(&r["id"]);
            l.push(json!({"id": r["id"], "tipo": "cita", "prioridad": 2, "titulo": "📅 Recordatorio", "texto": r["texto"], "ir": "#/agenda", "fiesta": 0,
                          "cuando": r["cuando"].as_f64().unwrap_or(0.0) as i64, "leido": visto}));
        }
    }
    let orden = |a: &Value| (a["leido"].as_bool().unwrap_or(false), a["prioridad"].as_i64().unwrap_or(3), -(a["cuando"].as_f64().unwrap_or(0.0) as i64));
    l.sort_by_key(orden);
    let records: Vec<Value> = d["records"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(_, v)| v.as_f64().is_some_and(|n| n != 0.0))
        .filter_map(|(k, v)| NOMBRES.iter().find(|n| n.0 == k).map(|n| json!({"nombre": n.1, "valor": v})))
        .collect();
    Ok(json!({"avisos": l, "records": records}))
}

// ---------- recordatorios ----------
const DIAS: [&str; 7] = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/// Minutos desde 1970 de «AAAA-MM-DD» y «HH:MM».
fn minutos(fecha: &str, hora: &str) -> Option<i64> {
    let (h, m) = hora.split_once(':')?;
    Some(crate::fecha::de_iso(fecha)? * 1440 + h.parse::<i64>().ok()? * 60 + m.parse::<i64>().ok()?)
}

/// Un día antes. Si la cita se apuntó con menos de un día, una hora antes (avisar al crearla no sirve de nada).
/// Marca las que tocan y devuelve el texto de cada aviso.
pub fn revisa(carpeta: &str) -> Vec<String> {
    let Ok((_c, mut d)) = abre(carpeta) else { return Vec::new() };
    let (hoy, reloj) = ahora();
    let marca = format!("{}T{reloj}", iso(hoy));
    let Some(ya) = minutos(&iso(hoy), &reloj) else { return Vec::new() };
    let mut nuevos = Vec::new();
    for c in d["citas"].as_array_mut().into_iter().flatten() {
        let (fecha, hora) = (cadena(&c["fecha"]), cadena(&c["hora"]));
        let Some(m) = minutos(&fecha, &hora) else { continue };
        if hay(&c["avisada"]) || m <= ya {
            continue;
        }
        let creada = cadena(&c["creada"]);
        let tarde = creada.split_once('T').and_then(|(f, h)| minutos(f, h.get(..5)?)).is_some_and(|x| x > m - 1440);
        if ya < m - if tarde { 60 } else { 1440 } {
            continue;
        }
        c["avisada"] = json!(marca);
        let dia = m.div_euclid(1440);
        let cuando = match dia - hoy {
            0 => "Hoy".to_string(),
            1 => "Mañana".to_string(),
            _ => format!("{} {}", DIAS[crate::fecha::semana(dia) as usize], crate::fecha::civil(dia).2),
        };
        let texto = format!("{cuando} {hora} · {}", cadena(&c["titulo"]));
        let id: String = crate::adjuntos::identificador().unwrap_or_default().chars().take(10).collect();
        nuevos.push((json!({"id": id, "cita": c["id"], "texto": texto, "cuando": segundos()}), texto));
    }
    if nuevos.is_empty() {
        return Vec::new();
    }
    if let Some(l) = d["avisos"].as_array_mut() {
        l.extend(nuevos.iter().map(|n| n.0.clone()));
        l.drain(..l.len().saturating_sub(30));
    }
    if guarda_archivo(carpeta, &d).is_err() {
        return Vec::new(); // sin guardar, se avisaría una y otra vez
    }
    nuevos.into_iter().map(|n| n.1).collect()
}

pub fn telefonos(carpeta: &str) -> Vec<Value> {
    abre(carpeta).map(|(_c, d)| lista(&d, "telefonos").to_vec()).unwrap_or_default()
}

pub fn olvida(carpeta: &str, muertos: &[Value]) {
    if let Ok((_c, mut d)) = abre(carpeta) {
        if let Some(l) = d["telefonos"].as_array_mut() {
            l.retain(|t| !muertos.contains(&t["endpoint"]));
        }
        let _ = guarda_archivo(carpeta, &d);
    }
}
