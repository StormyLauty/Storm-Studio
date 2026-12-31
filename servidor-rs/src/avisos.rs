//! Campanita y avisos al teléfono: recordatorios de la agenda y del GYM, caídas de servidores, monetización y récords.
//! Prioridad 1 = urgente (algo se cayó), 2 = importante (cita, primer dinero), 3 = bueno saberlo (récords).
use crate::fecha::iso;
use crate::pasos::{ahora, corta, hay, texto};
use crate::push::{self, Envio};
use crate::util::{escribe, lee};
use crate::{agenda, gym, ptero, resumen, robux};
use serde_json::{json, Value};
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

const META: [i64; 13] = [10, 50, 100, 500, 1000, 5000, 10_000, 30_000, 50_000, 100_000, 500_000, 1_000_000, 10_000_000];
pub const NOMBRES: [(&str, &str); 6] = [("visitas", "Visitas en tus juegos"), ("jugando", "Jugadores a la vez"), ("robux", "Robux ganados"),
    ("dia_robux", "Mejor día en Robux"), ("youtube", "Suscriptores de YouTube"), ("tiktok", "Seguidores de TikTok")];

static CANDADO: Mutex<()> = Mutex::new(());

fn candado() -> MutexGuard<'static, ()> {
    CANDADO.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn abre(datos: &str) -> Value {
    let mut d = lee(datos, "avisos.json", json!({}));
    for (k, v) in [("lista", json!([])), ("records", json!({})), ("servidores", json!({})), ("hitos", json!([]))] {
        if d[k].is_null() {
            d[k] = v;
        }
    }
    d
}

fn recorta(d: &mut Value, clave: &str, max: usize) {
    if let Some(l) = d[clave].as_array_mut() {
        l.drain(..l.len().saturating_sub(max));
    }
}

/// Apunta un aviso una sola vez por clave.
fn pon(d: &mut Value, clave: &str, tipo: &str, prioridad: i64, titulo: &str, texto: &str, ir: &str, fiesta: i64) -> Option<Value> {
    let hitos = d["hitos"].as_array_mut()?;
    if hitos.iter().any(|h| h == clave) {
        return None;
    }
    hitos.push(json!(clave));
    recorta(d, "hitos", 500);
    let id = corta(&crate::adjuntos::identificador().unwrap_or_default(), 10);
    let a = json!({"id": id, "tipo": tipo, "prioridad": prioridad, "titulo": titulo, "texto": texto, "ir": ir, "fiesta": fiesta, "cuando": ahora() as i64, "leido": false});
    d["lista"].as_array_mut()?.push(a.clone());
    recorta(d, "lista", 60);
    Some(a)
}

fn miles(n: i64) -> String {
    let s = n.unsigned_abs().to_string();
    let mut r = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i) % 3 == 0 {
            r.push(',');
        }
        r.push(c);
    }
    if n < 0 { format!("-{r}") } else { r }
}

fn nivel(v: i64) -> i64 {
    if v >= 100_000 { 3 } else if v >= 1000 { 2 } else { 1 }
}

/// Compara con lo mejor visto. La primera lectura solo sirve de base: no se festeja lo que ya estaba.
fn mide(d: &mut Value, metricas: &[(&str, Option<i64>)]) -> Vec<Value> {
    let hoy = iso(crate::fecha::ahora().0);
    let mut nuevos = Vec::new();
    for &(k, v) in metricas {
        let Some(v) = v else { continue };
        let antes = d["records"][k].as_i64();
        let nombre = NOMBRES.iter().find(|n| n.0 == k).map_or("", |n| n.1);
        if let Some(antes) = antes.filter(|a| v > *a) {
            if k == "jugando" || k == "dia_robux" {
                // picos: cada récord propio cuenta, como mucho uno al día
                if v >= 2 {
                    nuevos.extend(pon(d, &format!("pico-{k}-{hoy}"), "record", 3, "🏆 Récord nuevo", &format!("{nombre}: {}", miles(v)), "", nivel(v * if k == "jugando" { 10 } else { 1 })));
                }
            } else if let Some(meta) = META.iter().copied().filter(|m| antes < *m && *m <= v).max() {
                // acumulados: solo al cruzar una cifra redonda
                nuevos.extend(pon(d, &format!("meta-{k}-{meta}"), "record", 3, "🎯 Meta alcanzada", &format!("{nombre}: {}", miles(meta)), "", nivel(meta)));
            }
        }
        d["records"][k] = json!(v.max(antes.unwrap_or(0)));
    }
    nuevos
}

type Metricas = Vec<(&'static str, Option<i64>)>;

fn metricas(datos: &str, chats: &str) -> (Metricas, Vec<(&'static str, String)>) {
    let r = resumen::resumen(datos, chats);
    let (juegos, g) = (r["juegos"].as_array().cloned().unwrap_or_default(), &r["ganancias"]);
    let suma = |k: &str| (!juegos.is_empty()).then(|| juegos.iter().filter_map(|j| j[k].as_i64()).sum::<i64>());
    let mut robux_total = None;
    let mut mejor = None;
    let mut dinero = Vec::new();
    if let Some(n) = g["roblox"]["robux"].as_i64() {
        robux_total = Some(n);
        let lista = robux::datos(datos)["juegos"].as_array().cloned().unwrap_or_default();
        let series: Vec<&Vec<Value>> = lista.iter().filter_map(|j| j["robux"].as_array()).filter(|s| !s.is_empty()).collect();
        let dias = series.iter().map(|s| s.len()).min().unwrap_or(0);
        mejor = Some((0..dias).map(|i| series.iter().filter_map(|s| s[i].as_i64()).sum::<i64>()).max().unwrap_or(0));
        if n > 0 {
            dinero.push(("Roblox", format!("{} Robux", miles(n))));
        }
    }
    if let Some(t) = g["tiktok"].as_f64().filter(|t| *t != 0.0) {
        let centavos = (t * 100.0).round() as i64;
        dinero.push(("TikTok", format!("${}.{:02} USD", miles(centavos / 100), centavos % 100)));
    }
    let m = vec![("visitas", suma("visitas")), ("jugando", suma("jugando")), ("youtube", r["youtube"]["suscriptores"].as_i64()),
                 ("tiktok", r["tiktok"]["seguidores"].as_i64()), ("robux", robux_total), ("dia_robux", mejor)];
    (m, dinero)
}

/// Caída = un servidor que estaba encendido y ya no, o que el panel marca suspendido o roto.
fn servidores(datos: &str, d: &mut Value) -> Vec<Value> {
    let hora = (ahora() / 3600.0) as i64;
    let mut nuevos = Vec::new();
    for p in ptero::leer(datos) {
        let panel = texto(&p["nombre"]);
        let lista = match ptero::servidores(&p) {
            Ok(l) => l,
            Err(e) => {
                nuevos.extend(pon(d, &format!("panel-{panel}-{}", hora / 6), "error", 1, &format!("⚠️ No responde el panel {panel}"), &e, "#/minecraft", 0));
                continue;
            }
        };
        for s in lista {
            let (id, nombre) = (texto(&s["id"]), texto(&s["nombre"]));
            let k = format!("{panel}/{id}");
            let estado = if hay(&s["mal"]) { Some("roto".to_string()) } else { ptero::estado(&p, &id) };
            let Some(estado) = estado.filter(|e| !e.is_empty()) else { continue };
            let antes = texto(&d["servidores"][k.as_str()]);
            if estado == "roto" && antes != "roto" {
                nuevos.extend(pon(d, &format!("roto-{k}-{hora}"), "error", 1, &format!("⛔ Error en {nombre}"), "El panel lo marca suspendido o con la instalación fallida.", "#/minecraft", 0));
            } else if estado == "offline" && antes == "running" {
                nuevos.extend(pon(d, &format!("caido-{k}-{hora}"), "error", 1, &format!("⛔ Se apagó {nombre}"), "Estaba encendido y ahora no responde.", "#/minecraft", 0));
            }
            d["servidores"][k.as_str()] = json!(estado);
        }
    }
    nuevos
}

/// Manda un aviso a todos los teléfonos suscritos; devuelve a cuántos llegó.
pub fn envia_telefonos(datos: &str, titulo: &str, mensaje: &str, ir: &str) -> usize {
    let telefonos = agenda::telefonos(datos);
    if telefonos.is_empty() {
        return 0;
    }
    let Some(llave) = push::vapid(datos) else { return 0 };
    let cuerpo = json!({"titulo": titulo, "texto": mensaje, "ir": ir}).to_string();
    let (mut enviados, mut muertos) = (0, Vec::new());
    for t in &telefonos {
        match push::envia(&llave, t, cuerpo.as_bytes()) {
            Envio::Bien => enviados += 1,
            Envio::Muerto => muertos.push(t["endpoint"].clone()),
            Envio::Fallo => {}
        }
    }
    if !muertos.is_empty() {
        agenda::olvida(datos, &muertos);
    }
    enviados
}

fn campanita(datos: &str, chats: &str) {
    let (m, dinero) = metricas(datos, chats);
    let mut nuevos = Vec::new();
    {
        let _c = candado();
        let mut d = abre(datos);
        for (red, cuanto) in dinero {
            nuevos.extend(pon(&mut d, "primer-dinero", "dinero", 2, "💰 ¡Tu primera monetización!", &format!("{red}: {cuanto}"), "#/roblox/dinero", 3));
        }
        nuevos.extend(mide(&mut d, &m));
        let _ = escribe(datos, "avisos.json", &d);
    }
    // los paneles tardan: se consultan sin tener el candado puesto
    let mut copia = abre(datos);
    let caidas = servidores(datos, &mut copia);
    {
        let _c = candado();
        let mut d = abre(datos);
        d["servidores"] = copia["servidores"].clone();
        let nuevos_hitos: Vec<Value> = copia["hitos"].as_array().into_iter().flatten().filter(|h| !d["hitos"].as_array().is_some_and(|l| l.contains(h))).cloned().collect();
        if let Some(l) = d["hitos"].as_array_mut() {
            l.extend(nuevos_hitos);
        }
        if let Some(l) = d["lista"].as_array_mut() {
            l.extend(caidas.iter().cloned());
        }
        recorta(&mut d, "hitos", 500);
        recorta(&mut d, "lista", 60);
        let _ = escribe(datos, "avisos.json", &d);
    }
    nuevos.extend(caidas);
    for a in nuevos {
        if a["prioridad"].as_i64().unwrap_or(3) <= 2 || hay(&a["fiesta"]) {
            envia_telefonos(datos, &texto(&a["titulo"]), &texto(&a["texto"]), "#/agenda");
        }
    }
}

fn recordatorios(datos: &str) {
    for t in agenda::revisa(datos) {
        envia_telefonos(datos, "Recordatorio", &t, "#/agenda");
    }
}

fn del_gym(datos: &str) {
    for (clave, titulo, mensaje) in gym::revisa(datos) {
        {
            let _c = candado();
            let mut d = abre(datos);
            pon(&mut d, &format!("gym-{clave}"), "gym", 2, &titulo, &mensaje, "#/gym", 0);
            let _ = escribe(datos, "avisos.json", &d);
        }
        envia_telefonos(datos, &titulo, &mensaje, "#/gym");
    }
}

pub fn leido(datos: &str, x: &Value) -> Value {
    let ids: Vec<Value> = x["ids"].as_array().into_iter().flatten().take(100).map(|i| json!(corta(&texto(i), 20))).collect();
    let _c = candado();
    let mut d = abre(datos);
    for a in d["lista"].as_array_mut().into_iter().flatten() {
        if ids.contains(&a["id"]) {
            a["leido"] = json!(true);
        }
    }
    if let Some(l) = d["hitos"].as_array_mut() {
        for i in ids {
            if !l.contains(&i) {
                l.push(i);
            }
        }
    }
    recorta(&mut d, "hitos", 500);
    match escribe(datos, "avisos.json", &d) {
        Ok(()) => json!({"ok": true}),
        Err(_) => json!({"error": "No se pudo hacer."}),
    }
}

pub fn prueba(datos: &str) -> Value {
    match envia_telefonos(datos, "Stormz Studio", "Así se verán tus recordatorios ✨", "#/agenda") {
        0 => json!({"error": "No se pudo enviar. Activa los avisos en el teléfono."}),
        n => json!({"enviados": n}),
    }
}

/// Los relojes de los avisos. Solo en el servidor de verdad: las copias de prueba no deben mandar nada.
pub fn vigila(datos: &'static str, chats: &'static str) {
    let cada = |espera: u64, pausa: u64, f: Box<dyn Fn() + Send>| {
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_secs(espera));
            loop {
                if std::panic::catch_unwind(std::panic::AssertUnwindSafe(&f)).is_err() {
                    eprintln!("avisos: falló una pasada");
                }
                std::thread::sleep(Duration::from_secs(pausa));
            }
        });
    };
    cada(30, 300, Box::new(move || campanita(datos, chats)));
    cada(5, 60, Box::new(move || recordatorios(datos)));
    cada(7, 20, Box::new(move || del_gym(datos)));
}
