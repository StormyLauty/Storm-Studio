//! GYM: plan, racha, XP, rangos, logros y peso. Copia de `gym.py`; los avisos por hora los sigue mandando Python.
//! Los dos comparten `gym.json` con el mismo candado de archivo (`flock`), así que pueden convivir.
use crate::fecha::{ahora, de_iso, iso, semana, Dia};
use serde_json::{json, Map, Value};
use std::io::Write;
use std::os::unix::fs::OpenOptionsExt;

const RANGOS: [(&str, i64, &str); 8] = [("Hierro", 0, "#9aa3b2"), ("Bronce", 300, "#d08a52"), ("Plata", 900, "#cfd8e6"), ("Oro", 2000, "#ffcf4a"), ("Platino", 3800, "#6ff0d8"), ("Diamante", 6500, "#6cc4ff"), ("Maestro", 10000, "#c58bff"), ("Leyenda", 15000, "#ff5c7a")];
const NIVELES: [&str; 6] = ["Bronce", "Plata", "Oro", "Platino", "Diamante", "Leyenda"];
const LOGROS: [(&str, &str, &str, &str, [f64; 6]); 7] = [
    ("racha", "🔥", "Imparable", "entrenos seguidos", [3., 7., 14., 30., 60., 100.]),
    ("entrenos", "💪", "Constancia", "entrenos", [1., 10., 25., 50., 100., 200.]),
    ("perfectas", "🗓️", "Semana perfecta", "semanas sin faltar", [1., 4., 8., 12., 26., 52.]),
    ("comidas", "🍽️", "Buen diente", "comidas marcadas", [1., 25., 100., 250., 500., 1000.]),
    ("completos", "🥗", "Día redondo", "días con todas las comidas", [1., 7., 30., 60., 120., 365.]),
    ("pesajes", "⚖️", "Báscula amiga", "pesadas", [1., 4., 8., 12., 26., 52.]),
    ("kilos", "🎯", "Rumbo a la meta", "kg hacia tu meta", [1., 3., 5., 8., 12., 20.]),
];
const CADA: [i64; 5] = [1, 3, 7, 14, 30];

pub enum Fallo {
    /// Un mensaje para el usuario.
    Dicho(&'static str),
    /// Algo interno: se responde sin detalles.
    Roto,
}
use Fallo::{Dicho, Roto};
impl From<std::io::Error> for Fallo {
    fn from(_: std::io::Error) -> Self {
        Roto
    }
}

struct Candado(#[allow(dead_code)] std::fs::File);

fn abre(carpeta: &str) -> Result<(Candado, Value), Fallo> {
    let c = std::fs::OpenOptions::new().create(true).append(true).open(format!("{carpeta}/gym.candado"))?;
    c.lock()?;
    let mut d: Value = match std::fs::read(format!("{carpeta}/gym.json")) {
        Ok(b) => serde_json::from_slice(&b).map_err(|_| Roto)?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => json!({}),
        Err(_) => return Err(Roto),
    };
    let o = d.as_object_mut().ok_or(Roto)?;
    for (k, v) in [("plan", json!(null)), ("planes", json!([])), ("gym", json!({})), ("comidas", json!({})), ("avisado", json!([])), ("pesos", json!({})), ("pesaje", json!(null))] {
        o.entry(k).or_insert(v);
    }
    Ok((Candado(c), d))
}

fn guarda(carpeta: &str, d: &Value) -> Result<(), Fallo> {
    let tmp = format!("{carpeta}/gym.tmp");
    let mut f = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).open(&tmp)?;
    f.write_all(d.to_string().as_bytes())?;
    std::fs::rename(tmp, format!("{carpeta}/gym.json"))?;
    Ok(())
}

fn dias_de(v: &Value) -> Vec<i64> {
    v.as_array().into_iter().flatten().filter_map(Value::as_i64).collect()
}
fn pesos(d: &Value) -> Vec<(String, f64)> {
    let mut l: Vec<(String, f64)> = d["pesos"].as_object().into_iter().flatten().filter_map(|(k, v)| Some((k.clone(), v.as_f64()?))).collect();
    l.sort_by(|a, b| a.0.cmp(&b.0));
    l
}
fn redondo(k: f64) -> f64 {
    format!("{k:.1}").parse().unwrap_or(k)
}

fn kilos_ganados(d: &Value) -> f64 {
    let l = pesos(d);
    match d["pesaje"]["meta"].as_f64() {
        Some(meta) if l.len() >= 2 => {
            let (primero, ultimo) = (l[0].1, l[l.len() - 1].1);
            redondo((ultimo - primero) * if meta >= primero { 1.0 } else { -1.0 }).max(0.0)
        }
        _ => 0.0,
    }
}

/// XP, racha y rango salen siempre del historial: no hay contadores que se desajusten.
fn calcula(d: &Value, hoy: Dia) -> Value {
    let (mut xp, mut racha, mut mejor, mut entrenos, mut perfectas) = (0i64, 0i64, 0i64, 0i64, 0i64);
    let (mut semana_bien, mut semana_toca, mut total_comidas, mut completos) = (0i64, 0i64, 0i64, 0i64);
    let planes = d["planes"].as_array().cloned().unwrap_or_default();
    if let Some(desde) = planes.first().and_then(|p| p["desde"].as_str()) {
        // un «sí fui» de antes de armar el plan también cuenta; antes del plan no hay faltas
        let primero = d["gym"].as_object().into_iter().flatten().filter(|(_, v)| *v == "si").map(|(f, _)| f.as_str()).chain([desde]).min().unwrap_or(desde);
        let mut n = 0;
        let mut dia = de_iso(primero).unwrap_or(hoy + 1);
        while dia <= hoy {
            let f = iso(dia);
            while n + 1 < planes.len() && planes[n + 1]["desde"].as_str().is_some_and(|x| x <= f.as_str()) {
                n += 1;
            }
            let plan = &planes[n];
            let toca = f.as_str() >= desde && dias_de(&plan["dias"]).contains(&semana(dia));
            let fue = d["gym"][&f].as_str();
            if semana(dia) == 0 {
                semana_bien = 0;
                semana_toca = 0;
            }
            semana_toca += i64::from(toca);
            if fue == Some("si") {
                racha += 1;
                entrenos += 1;
                semana_bien += i64::from(toca);
                mejor = mejor.max(racha);
                xp += 100 + 10 * (racha - 1).min(20);
            } else if toca && (fue == Some("no") || dia < hoy - 1) {
                // ayer todavía se puede marcar
                racha = 0;
                xp = (xp - 50).max(0);
            }
            let comidas = d["comidas"][&f].as_array().map_or(0, Vec::len) as i64;
            let completo = comidas >= plan["comidas"].as_i64().unwrap_or(0);
            xp += 10 * comidas + if completo { 20 } else { 0 };
            total_comidas += comidas;
            completos += i64::from(completo);
            if semana(dia) == 6 && semana_toca > 0 && semana_bien >= semana_toca {
                perfectas += 1;
            }
            dia += 1;
        }
    }
    let kilos = kilos_ganados(d);
    let logros: Vec<Value> = LOGROS
        .iter()
        .map(|(id, ico, nombre, que, metas)| {
            let v = match *id {
                "racha" => mejor as f64,
                "entrenos" => entrenos as f64,
                "perfectas" => perfectas as f64,
                "comidas" => total_comidas as f64,
                "completos" => completos as f64,
                "pesajes" => pesos(d).len() as f64,
                _ => kilos,
            };
            let nivel = metas.iter().filter(|m| v >= **m).count();
            let entero = |x: f64| if x.fract() == 0.0 { json!(x as i64) } else { json!(x) };
            json!({"id": id, "ico": ico, "nombre": nombre, "que": que, "valor": entero(v), "nivel": nivel, "metas": metas.iter().map(|m| entero(*m)).collect::<Vec<_>>(),
                   "medalla": if nivel > 0 { NIVELES[nivel - 1] } else { "" }, "sigue": metas.get(nivel).map(|m| entero(*m))})
        })
        .collect();
    let nivel = RANGOS.iter().rposition(|r| xp >= r.1).unwrap_or(0);
    let r = RANGOS[nivel];
    let sigue = RANGOS.get(nivel + 1).map(|s| json!({"nombre": s.0, "xp": s.1, "color": s.2}));
    json!({"xp": xp, "racha": racha, "mejor": mejor, "entrenos": entrenos, "perfectas": perfectas, "logros": logros,
           "rango": {"nivel": nivel, "nombre": r.0, "color": r.2, "base": r.1, "sigue": sigue}})
}

/// Ajuste, próximo día de pesarse y hora del aviso si toca ese día.
fn bascula(d: &Value, dia: Dia) -> (Value, Dia, Option<String>) {
    let a = if d["pesaje"].is_object() { d["pesaje"].clone() } else { json!({"cada": 7, "hora": "08:00", "meta": null}) };
    let cada = a["cada"].as_i64().unwrap_or(7);
    let hoy = iso(dia);
    let l = pesos(d);
    let antes = l.iter().rev().find(|(f, _)| f.as_str() < hoy.as_str()).and_then(|(f, _)| de_iso(f));
    let mut proximo = antes.map_or(dia, |f| f + cada);
    let pesado = !d["pesos"][&hoy].is_null();
    let activo = d["pesaje"].is_object() || !l.is_empty();
    let toca = activo && (pesado || dia >= proximo);
    if pesado {
        proximo = dia + cada;
    }
    let hora = toca.then(|| a["hora"].as_str().unwrap_or("08:00").to_string());
    (a, proximo.max(dia), hora)
}

fn eventos(plan: &Value, dia: Dia, pesar: Option<&str>) -> Vec<Value> {
    let s = semana(dia);
    let mut l: Vec<Value> = plan["comidas"].as_array().into_iter().flatten().enumerate().map(|(i, c)| json!({"hora": c["hora"], "tipo": "comida", "i": i, "nombre": c["nombre"]})).collect();
    if dias_de(&plan["dias"]).contains(&s) {
        let nombre = plan["rutina"][s.to_string()].as_str().unwrap_or("Entrenamiento");
        l.push(json!({"hora": plan["hora_gym"], "tipo": "gym", "nombre": nombre}));
    }
    l.extend(plan["otras"].as_array().into_iter().flatten().filter(|a| dias_de(&a["dias"]).contains(&s)).map(|a| json!({"hora": a["hora"], "tipo": "otra", "nombre": a["nombre"]})));
    if let Some(h) = pesar {
        l.push(json!({"hora": h, "tipo": "peso", "nombre": "Pesarte"}));
    }
    l.sort_by(|a, b| a["hora"].as_str().cmp(&b["hora"].as_str()));
    l
}

pub fn datos(carpeta: &str) -> Result<Value, Fallo> {
    let (hoy, hora) = ahora();
    let (_c, d) = abre(carpeta)?;
    let mut r = calcula(&d, hoy);
    let plan = d["plan"].clone();
    let hay = plan.is_object();
    let ayer = hoy - 1;
    let inicio = d["planes"][0]["desde"].as_str().map_or_else(|| iso(hoy), str::to_string);
    let lunes = hoy - (semana(hoy) + 28);
    let toca_dia = |x: Dia| hay && dias_de(&plan["dias"]).contains(&semana(x));
    let dias: Vec<Value> = (0..35)
        .map(|k| {
            let x = lunes + k;
            let f = iso(x);
            json!({"fecha": f, "toca": toca_dia(x) && f >= inicio, "fue": d["gym"][&f].as_str().unwrap_or(""), "comidas": d["comidas"][&f].as_array().map_or(0, Vec::len)})
        })
        .collect();
    let (ajuste, proximo, pesar) = bascula(&d, hoy);
    let f_hoy = iso(hoy);
    let l = pesos(&d);
    let mut peso = ajuste.as_object().cloned().unwrap_or_else(Map::new);
    peso.insert("lista".into(), json!(l.iter().skip(l.len().saturating_sub(400)).map(|(f, k)| json!([f, k])).collect::<Vec<_>>()));
    peso.insert("proximo".into(), json!(iso(proximo)));
    peso.insert("hoy".into(), d["pesos"][&f_hoy].clone());
    peso.insert("toca".into(), json!(pesar.is_some()));
    let o = r.as_object_mut().ok_or(Roto)?;
    let o_vacio = |v: &Value, defecto: Value| if v.is_null() { defecto } else { v.clone() };
    o.insert("peso".into(), Value::Object(peso));
    o.insert("eventos".into(), json!(if hay { eventos(&plan, hoy, pesar.as_deref()) } else { Vec::new() }));
    o.insert("comidas_hoy".into(), o_vacio(&d["comidas"][&f_hoy], json!([])));
    o.insert("gym_hoy".into(), o_vacio(&d["gym"][&f_hoy], json!("")));
    o.insert("falta_ayer".into(), json!(toca_dia(ayer) && iso(ayer) >= inicio && d["gym"][iso(ayer)].is_null()));
    o.insert("plan".into(), plan);
    o.insert("hoy".into(), json!(f_hoy));
    o.insert("ahora".into(), json!(hora));
    o.insert("dias".into(), json!(dias));
    Ok(r)
}

// ---------- cambios ----------
fn frase(v: &Value, largo: usize) -> String {
    crate::pasos::corta(&crate::pasos::texto(v).split_whitespace().collect::<Vec<_>>().join(" "), largo)
}
fn hora(v: &Value) -> Result<String, Fallo> {
    let s = v.as_str().unwrap_or("");
    let b = s.as_bytes();
    let bien = b.len() == 5 && b[2] == b':' && [0, 1, 3, 4].iter().all(|i| b[*i].is_ascii_digit()) && s[0..2] < *"24" && b[3] <= b'5';
    if bien { Ok(s.to_string()) } else { Err(Dicho("Revisa las horas: van como HH:MM.")) }
}
/// Días de la semana 0–6, sin repetir y en orden.
fn dias_pedidos(l: &[Value]) -> Vec<i64> {
    let mut v: Vec<i64> = l.iter().filter_map(|x| x.as_i64().or_else(|| x.as_str().and_then(|s| s.parse().ok()))).filter(|n| (0..7).contains(n)).collect();
    v.sort_unstable();
    v.dedup();
    v
}
pub fn entero(v: &Value) -> Option<i64> {
    match v {
        Value::Bool(b) => Some(i64::from(*b)),
        Value::Number(n) => n.as_i64().or_else(|| n.as_f64().map(|f| f.trunc() as i64)),
        Value::String(s) => s.trim().parse().ok(),
        _ => None,
    }
}

pub fn guarda_plan(carpeta: &str, x: &Value) -> Result<Value, Fallo> {
    const FALTAN: Fallo = Dicho("Faltan datos en el plan.");
    let mut comidas = Vec::new();
    for c in x["comidas"].as_array().ok_or(FALTAN)? {
        let h = hora(c.get("hora").ok_or(FALTAN)?)?;
        let n = frase(&c["nombre"], 40);
        comidas.push((h, if n.is_empty() { "Comida".to_string() } else { n }));
    }
    comidas.sort_by(|a, b| a.0.cmp(&b.0));
    let dias = dias_pedidos(x["dias"].as_array().ok_or(FALTAN)?);
    let rutina: Map<String, Value> = dias
        .iter()
        .map(|d| {
            let n = frase(&x["rutina"][d.to_string()], 40);
            (d.to_string(), json!(if n.is_empty() { "Entrenamiento".to_string() } else { n }))
        })
        .collect();
    let mut otras = Vec::new();
    for a in x["otras"].as_array().into_iter().flatten() {
        if frase(&a["nombre"], 40).is_empty() {
            continue;
        }
        let todos: Vec<Value> = (0..7).map(Value::from).collect();
        let pedidos = a["dias"].as_array().filter(|l| !l.is_empty()).unwrap_or(&todos);
        otras.push(json!({"hora": hora(a.get("hora").ok_or(FALTAN)?)?, "nombre": frase(&a["nombre"], 40), "dias": dias_pedidos(pedidos)}));
    }
    let duracion = match entero(&x["duracion"]) {
        Some(0) => 75,
        Some(n) => n.clamp(15, 300),
        None if x["duracion"].is_null() || x["duracion"] == "" => 75,
        None => return Err(FALTAN),
    };
    let hora_gym = if crate::pasos::texto(&x["hora_gym"]).is_empty() { "18:00".to_string() } else { hora(&x["hora_gym"])? };
    if !(1..=8).contains(&comidas.len()) {
        return Err(Dicho("Pon entre 1 y 8 comidas al día."));
    }
    if dias.is_empty() {
        return Err(Dicho("Elige al menos un día de gimnasio."));
    }
    otras.truncate(12);
    let n = comidas.len();
    let plan = json!({"comidas": comidas.iter().map(|(h, n)| json!({"hora": h, "nombre": n})).collect::<Vec<_>>(), "dias": dias, "rutina": rutina,
                      "hora_gym": hora_gym, "duracion": duracion, "otras": otras});
    {
        let (_c, mut d) = abre(carpeta)?;
        let desde = iso(ahora().0);
        d["plan"] = plan;
        // para no cambiar el pasado: se guarda desde cuándo vale cada calendario de días
        let mut planes: Vec<Value> = d["planes"].as_array().into_iter().flatten().filter(|p| p["desde"].as_str().is_some_and(|x| x < desde.as_str())).cloned().collect();
        planes.push(json!({"desde": desde, "dias": dias, "comidas": n}));
        d["planes"] = json!(planes);
        guarda(carpeta, &d)?;
    }
    datos(carpeta)
}

fn medallas_nuevas(antes: &Value, despues: &Value) -> Vec<String> {
    despues["logros"]
        .as_array()
        .into_iter()
        .flatten()
        .zip(antes["logros"].as_array().into_iter().flatten())
        .filter(|(d, a)| d["nivel"].as_i64() > a["nivel"].as_i64())
        .map(|(d, _)| format!("{} {} · {}", d["ico"].as_str().unwrap_or(""), d["nombre"].as_str().unwrap_or(""), d["medalla"].as_str().unwrap_or("")))
        .collect()
}

pub fn marca(carpeta: &str, x: &Value) -> Result<Value, Fallo> {
    let hoy = ahora().0;
    let fecha = Some(crate::pasos::texto(&x["fecha"])).filter(|s| !s.is_empty()).unwrap_or_else(|| iso(hoy));
    if fecha != iso(hoy) && fecha != iso(hoy - 1) {
        return Err(Dicho("Solo puedes marcar hoy o ayer. La disciplina es al día 😉"));
    }
    let (antes, despues) = {
        let (_c, mut d) = abre(carpeta)?;
        if !d["plan"].is_object() {
            return Err(Dicho("Primero arma tu plan."));
        }
        let antes = calcula(&d, hoy);
        if let Some(g) = x.get("gym") {
            let m = d["gym"].as_object_mut().ok_or(Roto)?;
            if g == "si" || g == "no" {
                m.insert(fecha.clone(), g.clone());
            } else {
                m.remove(&fecha);
            }
        }
        if let Some(c) = x.get("comida") {
            const NO: Fallo = Dicho("Esa comida no existe.");
            let i = entero(c).ok_or(NO)?;
            if i < 0 || i >= d["plan"]["comidas"].as_array().map_or(0, Vec::len) as i64 {
                return Err(NO);
            }
            let mut hechas = dias_de(&d["comidas"][&fecha]);
            let hecha = !matches!(&x["hecha"], Value::Null | Value::Bool(false)) && x["hecha"] != 0 && x["hecha"] != "";
            hechas.retain(|n| *n != i);
            if hecha {
                hechas.push(i);
            }
            hechas.sort_unstable();
            d["comidas"].as_object_mut().ok_or(Roto)?.insert(fecha.clone(), json!(hechas));
        }
        let despues = calcula(&d, hoy);
        guarda(carpeta, &d)?;
        (antes, despues)
    };
    let mut r = datos(carpeta)?;
    r["nuevos"] = json!(medallas_nuevas(&antes, &despues));
    r["ganado"] = json!(despues["xp"].as_i64().unwrap_or(0) - antes["xp"].as_i64().unwrap_or(0));
    r["subio"] = json!(despues["rango"]["nivel"].as_i64() > antes["rango"]["nivel"].as_i64());
    Ok(r)
}

fn kg(v: &Value) -> Result<f64, Fallo> {
    let k = match v {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.replace(',', ".").trim().parse().ok(),
        _ => None,
    };
    match k.map(redondo) {
        Some(k) if (25.0..=350.0).contains(&k) => Ok(k),
        _ => Err(Dicho("Escribe tu peso en kilos, por ejemplo 72.5")),
    }
}

pub fn peso(carpeta: &str, x: &Value) -> Result<Value, Fallo> {
    let hoy = ahora().0;
    let (antes, despues) = {
        let (_c, mut d) = abre(carpeta)?;
        let antes = calcula(&d, hoy);
        let m = d["pesos"].as_object_mut().ok_or(Roto)?;
        if let Some(b) = x.get("borra") {
            m.remove(b.as_str().unwrap_or(""));
        } else {
            let pedida = Some(crate::pasos::texto(&x["fecha"])).filter(|s| !s.is_empty()).unwrap_or_else(|| iso(hoy));
            let f = de_iso(&pedida).ok_or(Dicho("Esa fecha no es válida."))?;
            if f < hoy - 1100 || f > hoy {
                return Err(Dicho("La fecha tiene que ser de hoy o de antes."));
            }
            m.insert(iso(f), json!(kg(&x["kg"])?));
        }
        let despues = calcula(&d, hoy);
        guarda(carpeta, &d)?;
        (antes, despues)
    };
    let mut r = datos(carpeta)?;
    r["nuevos"] = json!(medallas_nuevas(&antes, &despues));
    Ok(r)
}

pub fn pesaje(carpeta: &str, x: &Value) -> Result<Value, Fallo> {
    let cada = entero(&x["cada"]).filter(|n| CADA.contains(n)).ok_or(Dicho("Elige cada cuándo te quieres pesar."))?;
    let meta = if x["meta"].is_null() || x["meta"] == "" { None } else { Some(kg(&x["meta"])?) };
    let h = if crate::pasos::texto(&x["hora"]).is_empty() { "08:00".to_string() } else { hora(&x["hora"])? };
    {
        let (_c, mut d) = abre(carpeta)?;
        d["pesaje"] = json!({"cada": cada, "hora": h, "meta": meta});
        guarda(carpeta, &d)?;
    }
    datos(carpeta)
}

/// (clave, título, texto) de lo que toca avisar en este minuto: 5 minutos antes y a la hora. Los marca como avisados.
pub fn revisa(carpeta: &str) -> Vec<(String, String, String)> {
    let Ok((_c, mut d)) = abre(carpeta) else { return Vec::new() };
    if !crate::pasos::hay(&d["plan"]) {
        return Vec::new();
    }
    let (hoy, reloj) = ahora();
    let en_minutos = |h: &str| h.split_once(':').and_then(|(a, b)| Some(a.parse::<i64>().ok()? * 60 + b.parse::<i64>().ok()?));
    let Some(ya) = en_minutos(&reloj) else { return Vec::new() };
    let f = iso(hoy);
    let pesar = bascula(&d, hoy).2;
    let dura = d["plan"]["duracion"].as_i64().unwrap_or(60);
    let mut tocan = Vec::new();
    for e in eventos(&d["plan"], hoy, pesar.as_deref()) {
        let (tipo, hora, nombre) = (crate::pasos::texto(&e["tipo"]), crate::pasos::texto(&e["hora"]), crate::pasos::texto(&e["nombre"]));
        let Some(h) = en_minutos(&hora) else { continue };
        let hecho = match tipo.as_str() {
            "comida" => d["comidas"][f.as_str()].as_array().is_some_and(|l| l.contains(&e["i"])),
            "gym" => crate::pasos::hay(&d["gym"][f.as_str()]),
            "peso" => d["pesos"].get(&f).is_some(),
            _ => false,
        };
        if hecho {
            continue;
        }
        let base = format!("{f}-{tipo}-{hora}");
        if (h - 5..h).contains(&ya) {
            tocan.push((format!("{base}-antes"), "⏳ En 5 minutos".to_string(), format!("{hora} · {nombre}")));
        } else if (h..h + 4).contains(&ya) {
            let titulo = match tipo.as_str() {
                "comida" => "🍽️ ¡Ya toca comer!",
                "gym" => "💪 ¡Hora del gym!",
                "peso" => "⚖️ Toca pesarte",
                _ => "🔔 Es hora",
            };
            tocan.push((base.clone(), titulo.to_string(), nombre));
        }
        if tipo == "gym" && (h + dura..h + dura + 10).contains(&ya) {
            tocan.push((format!("{base}-fin"), "🔥 ¿Cómo te fue?".to_string(), "Marca tu entrenamiento para no perder la racha.".to_string()));
        }
    }
    let avisado = d["avisado"].as_array().cloned().unwrap_or_default();
    tocan.retain(|t| !avisado.iter().any(|a| a == t.0.as_str()));
    if tocan.is_empty() {
        return tocan;
    }
    let mut l = avisado;
    l.extend(tocan.iter().map(|t| json!(t.0)));
    l.drain(..l.len().saturating_sub(80));
    d["avisado"] = json!(l);
    if guarda(carpeta, &d).is_err() {
        return Vec::new();
    }
    tocan
}
