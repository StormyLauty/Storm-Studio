//! El historial de un chat: tus mensajes y, por cada respuesta, un turno con su texto y sus pasos. Copia de `chat.mensajes`.
use crate::pasos::{texto, Turno};
use serde_json::{json, Value};
use std::io::BufRead;

/// Segundos desde 1970 de una fecha ISO como `2026-12-30T08:00:00.123Z`; 0 si no se entiende.
fn hora(v: &Value) -> f64 {
    fn lee(s: &str) -> Option<f64> {
        let n = |a: usize, b: usize| -> Option<i64> { s.get(a..b)?.parse().ok() };
        let (mut a, m, d) = (n(0, 4)?, n(5, 7)?, n(8, 10)?);
        let (h, mi, se) = (n(11, 13)?, n(14, 16)?, n(17, 19)?);
        let mut resto = s.get(19..)?;
        let mut fraccion = 0.0;
        if let Some(r) = resto.strip_prefix('.') {
            let k = r.bytes().take_while(u8::is_ascii_digit).count();
            fraccion = format!("0.{}", &r[..k]).parse().ok()?;
            resto = &r[k..];
        }
        let zona = match resto {
            "Z" => 0,
            z if z.len() == 6 => {
                let signo = if z.starts_with('-') { -1 } else { 1 };
                signo * (z.get(1..3)?.parse::<i64>().ok()? * 3600 + z.get(4..6)?.parse::<i64>().ok()? * 60)
            }
            _ => return None,
        };
        // días civiles desde 1970 (algoritmo de Howard Hinnant)
        a -= i64::from(m <= 2);
        let era = a.div_euclid(400);
        let ya = a - era * 400;
        let dy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
        let dias = era * 146097 + ya * 365 + ya / 4 - ya / 100 + dy - 719468;
        Some((dias * 86400 + h * 3600 + mi * 60 + se - zona) as f64 + fraccion)
    }
    v.as_str().and_then(lee).unwrap_or(0.0)
}

/// Los trozos de texto que se ven: las notas de los adjuntos empiezan con un separador invisible.
fn texto_propio(c: &[Value]) -> String {
    c.iter().filter(|x| x["type"] == "text").map(|x| x["text"].as_str().unwrap_or("")).filter(|t| !t.starts_with('\u{2063}')).collect::<Vec<_>>().join("\n")
}

fn dicho_por_ti(v: &Value) -> String {
    match v {
        Value::String(s) => texto_propio(&[json!({"type": "text", "text": s})]),
        Value::Array(l) => texto_propio(l),
        _ => String::new(),
    }
}

struct Mensaje {
    yo: bool,
    t: String,
    b: Vec<Value>,
    dur: f64,
}

pub fn mensajes(carpetas: &[String], id: &str) -> Vec<Value> {
    let ultima = carpetas.len() - 1;
    let base = carpetas.iter().take(ultima).find(|b| std::path::Path::new(&format!("{b}/{id}.jsonl")).exists()).unwrap_or(&carpetas[ultima]);
    let mut salida: Vec<Mensaje> = Vec::new();
    let (mut turno, mut antes, mut pedido): (Option<usize>, f64, f64) = (None, 0.0, 0.0);
    if let Ok(f) = std::fs::File::open(format!("{base}/{id}.jsonl")) {
        for linea in std::io::BufReader::new(f).split(b'\n') {
            let Ok(linea) = linea else { break };
            let Ok(d) = serde_json::from_str::<Value>(&String::from_utf8_lossy(&linea)) else { break };
            let tipo = d["type"].as_str().unwrap_or("");
            let marcado = |k: &str| d[k].as_bool().unwrap_or(false);
            let a = &d["attachment"];
            if tipo == "attachment" && a["type"] == "queued_command" && a["commandMode"] == "prompt" && !marcado("isSidechain") {
                // mensaje que mandaste mientras trabajaba: va en su sitio, dentro de la respuesta
                let t = dicho_por_ti(&a["prompt"]);
                if !t.trim().is_empty() {
                    match turno {
                        Some(n) => Turno(&mut salida[n].b).tu(&t),
                        None => {
                            salida.push(Mensaje { yo: true, t, b: Vec::new(), dur: 0.0 });
                            pedido = hora(&d["timestamp"]);
                        }
                    }
                }
                continue;
            }
            if (tipo != "user" && tipo != "assistant") || marcado("isMeta") || marcado("isSidechain") {
                continue;
            }
            let c: Vec<Value> = match &d["message"]["content"] {
                Value::String(s) => vec![json!({"type": "text", "text": s})],
                Value::Array(l) => l.clone(),
                _ => Vec::new(),
            };
            let ahora = hora(&d["timestamp"]);
            if tipo == "user" {
                for x in &c {
                    if x["type"] == "tool_result" {
                        if let Some(n) = turno {
                            let error = x["is_error"].as_bool().unwrap_or(false);
                            Turno(&mut salida[n].b).resultado(&x["tool_use_id"], &x["content"], error, ahora);
                        }
                    }
                }
                let t = texto_propio(&c);
                if !t.trim().is_empty() && !t.starts_with("[Request interrupted by user") {
                    salida.push(Mensaje { yo: true, t, b: Vec::new(), dur: 0.0 });
                    turno = None;
                    pedido = ahora;
                }
            } else {
                for x in &c {
                    let n = *turno.get_or_insert_with(|| {
                        salida.push(Mensaje { yo: false, t: String::new(), b: Vec::new(), dur: 0.0 });
                        salida.len() - 1
                    });
                    let m = &mut salida[n];
                    let tipo = x["type"].as_str().unwrap_or("");
                    let dicho = x["text"].as_str().unwrap_or("");
                    if tipo == "text" && !dicho.trim().is_empty() {
                        Turno(&mut m.b).texto(dicho);
                        if !m.t.is_empty() {
                            m.t.push_str("\n\n");
                        }
                        m.t.push_str(dicho);
                    } else if tipo == "thinking" {
                        let mut w = Turno(&mut m.b);
                        w.pensar(if antes != 0.0 { antes } else { ahora });
                        w.pensando(&texto(&x["thinking"]));
                        w.deja_de_pensar(ahora);
                    } else if tipo == "tool_use" {
                        Turno(&mut m.b).paso(&x["id"], x["name"].as_str().unwrap_or(""), &x["input"], ahora);
                    }
                }
                if let Some(n) = turno {
                    if pedido != 0.0 && ahora != 0.0 {
                        salida[n].dur = (ahora - pedido).max(0.0);
                    }
                }
            }
            antes = ahora;
        }
    }
    salida
        .into_iter()
        .filter_map(|mut m| {
            if m.yo {
                return Some(json!({"yo": true, "t": m.t}));
            }
            Turno(&mut m.b).cierra();
            let hay = !m.t.is_empty() || m.b.iter().any(|x| x["k"] == "paso" || x["k"] == "yo");
            hay.then(|| json!({"yo": false, "t": m.t, "b": m.b, "dur": m.dur}))
        })
        .collect()
}
