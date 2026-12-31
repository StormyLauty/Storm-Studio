//! Categorías propias, agentes, «abrir Studio» y deshacer un cambio de la web o de las apps.
use crate::claude;
use crate::pasos::{corta, texto};
use crate::util::{candado, escribe, lee, unido};
use serde_json::{json, Value};

const MAXIMO_CATEGORIAS: usize = 12;
const DE_SIEMPRE: [&str; 7] = ["claude", "las apps", "apps", "la web", "minecraft", "roblox", "studio"];
const COLORES: [&str; 8] = ["#ffd166", "#ff7ab6", "#8ce9ff", "#b8f36b", "#c59bff", "#ff8f6b", "#6b9dff", "#4ff0b7"];
const MODELOS: [&str; 7] = ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5", "claude-fable-5-2", "claude-opus-5-5", "claude-sonnet-5-5", "claude-opus-4-8"];
const FIJOS: [&str; 6] = ["general-purpose", "explore", "plan", "claude", "claude-code-guide", "statusline-setup"];

fn error(t: &str) -> Value {
    json!({"error": t})
}
fn roto(_: std::io::Error) -> Value {
    error("No se pudo hacer.")
}

fn modelo(v: &Value) -> &str {
    v.as_str().filter(|m| MODELOS.contains(m)).unwrap_or("claude-sonnet-5-6")
}

pub fn es_ambito(a: &str) -> bool {
    matches!(a, "roblox" | "roblox/studio" | "minecraft" | "claude" | "web" | "apps")
        || a.strip_prefix("roblox/g").is_some_and(|n| (1..=20).contains(&n.len()) && n.bytes().all(|b| b.is_ascii_digit()))
        || a.strip_prefix("mia/").is_some_and(|n| (1..=24).contains(&n.chars().count()) && !n.chars().any(|c| "\"\\<>/".contains(c) || c < ' '))
}

// ---------- categorías ----------
pub fn categorias(datos: &str) -> Value {
    let lista = lee(datos, "categorias.json", json!([]));
    let nombres: Vec<String> = lista.as_array().into_iter().flatten().filter_map(|c| c["n"].as_str().map(str::to_string)).collect();
    let chats: serde_json::Map<String, Value> = lee(datos, "secciones.json", json!({}))
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(_, v)| v.as_str().and_then(|s| s.strip_prefix("mia/")).is_some_and(|n| nombres.iter().any(|x| x == n)))
        .map(|(k, v)| (k.clone(), v.clone()))
        .collect();
    json!({"categorias": lista, "chats": chats})
}

/// En qué sección vive un chat.
pub fn apunta(datos: &str, chat: &str, ambito: &str) -> std::io::Result<()> {
    let _c = candado();
    let mut todas = lee(datos, "secciones.json", json!({}));
    if let Some(o) = todas.as_object_mut() {
        o.insert(chat.to_string(), json!(ambito));
    }
    escribe(datos, "secciones.json", &todas)
}

pub fn crea_categoria(datos: &str, d: &Value) -> Value {
    let limpio: String = texto(&d["nombre"]).chars().filter(|c| !("\"\\<>/".contains(*c) || (*c < ' '))).collect();
    let nombre = corta(&unido(&limpio), 24).trim().to_string();
    if nombre.is_empty() {
        return error("Escribe un nombre.");
    }
    let creada = {
        let _c = candado();
        let mut lista = lee(datos, "categorias.json", json!([]));
        let Some(l) = lista.as_array_mut() else { return error("No se pudo hacer.") };
        let minus = nombre.to_lowercase();
        let ya = l.iter().filter_map(|c| c["n"].as_str()).find(|n| n.to_lowercase() == minus).map(str::to_string);
        let mover: Vec<String> = d["chats"].as_array().into_iter().flatten().take(200).map(texto).collect();
        let hay_mover = d["chats"].as_array().is_some_and(|x| !x.is_empty());
        if DE_SIEMPRE.contains(&minus.as_str()) || (ya.is_some() && !hay_mover) {
            return error("Ya hay una categoría con ese nombre.");
        }
        let ya = match ya {
            Some(n) => n,
            None => {
                if l.len() >= MAXIMO_CATEGORIAS {
                    return error(&format!("Puedes tener hasta {MAXIMO_CATEGORIAS} categorías propias."));
                }
                let color = d["color"].as_str().filter(|c| COLORES.contains(c)).unwrap_or(COLORES[l.len() % COLORES.len()]);
                l.push(json!({"n": nombre, "c": color}));
                if let Err(e) = escribe(datos, "categorias.json", &lista) {
                    return roto(e);
                }
                nombre
            }
        };
        // al pasar las categorías que vivían en un dispositivo, sus chats (que eran de Claude) se mudan con ellas
        if hay_mover {
            let mut todas = lee(datos, "secciones.json", json!({}));
            for c in mover {
                if todas[c.as_str()] == "claude" {
                    todas[c.as_str()] = json!(format!("mia/{ya}"));
                }
            }
            if let Err(e) = escribe(datos, "secciones.json", &todas) {
                return roto(e);
            }
        }
        ya
    };
    let mut r = categorias(datos);
    r["creada"] = json!(creada);
    r
}

pub fn quita_categoria(datos: &str, d: &Value) -> Value {
    let nombre = texto(&d["nombre"]);
    let ambito = format!("mia/{nombre}");
    if crate::motor::ocupada(&ambito) {
        return error("Espera a que termine la respuesta que está en marcha en esa categoría.");
    }
    {
        let _c = candado();
        let mut lista = lee(datos, "categorias.json", json!([]));
        if let Some(l) = lista.as_array_mut() {
            l.retain(|c| c["n"] != nombre.as_str());
        }
        let mut todas = lee(datos, "secciones.json", json!({}));
        for v in todas.as_object_mut().into_iter().flat_map(|o| o.values_mut()) {
            if v.as_str() == Some(&ambito) {
                *v = json!("claude");
            }
        }
        if let Err(e) = escribe(datos, "categorias.json", &lista).and_then(|()| escribe(datos, "secciones.json", &todas)) {
            return roto(e);
        }
    }
    categorias(datos)
}

// ---------- agentes ----------
pub fn agentes(datos: &str, ambito: &Value) -> Vec<Value> {
    lee(datos, "agentes.json", json!([])).as_array().into_iter().flatten().filter(|a| a["ambito"] == *ambito).cloned().collect()
}

pub fn idea(datos: &str, d: &Value) -> Value {
    let que = corta(texto(&d["idea"]).trim(), 1500);
    if que.is_empty() {
        return error("Cuenta qué agente buscas.");
    }
    let r = claude::corto(datos, &["--tools", "", "--disable-slash-commands", "--model", "claude-sonnet-5-6", "--effort", "low", "--system-prompt",
        "Diseñas subagentes. Responde SOLO un objeto JSON con las claves: nombre (minúsculas y guiones, máx 30), \
         descripcion (cuándo usarlo, una frase), prompt (instrucciones completas del agente en español, máx 1500 caracteres), \
         modelo (claude-haiku-5-5 para tareas simples, claude-sonnet-5-6 lo normal, claude-opus-5-6 lo difícil), \
         buscar (true solo si necesita buscar en internet). El agente solo puede escribir texto y, si buscar es true, buscar en internet."], &que, 120);
    let t = match r {
        Ok(t) => t,
        Err(e) => return error(&e),
    };
    let Some(a) = claude::objeto(&t) else { return error("Claude no devolvió un agente. Inténtalo de nuevo.") };
    let campo = |k: &str, n: usize| corta(&texto(&a[k]), n);
    json!({"agente": {"nombre": campo("nombre", 40), "descripcion": campo("descripcion", 300), "prompt": campo("prompt", 4000),
                      "modelo": modelo(&a["modelo"]), "buscar": a["buscar"].as_bool().unwrap_or(false)}})
}

pub fn guarda_agente(datos: &str, d: &Value) -> Value {
    let ambito = texto(&d["ambito"]);
    let nombre = texto(&d["nombre"]).trim().to_lowercase().replace(' ', "-");
    let descripcion = corta(&unido(&texto(&d["descripcion"])), 300);
    let prompt = corta(texto(&d["prompt"]).trim(), 4000);
    if !es_ambito(&ambito) {
        return error("Categoría no válida.");
    }
    let bien = |b: u8| b.is_ascii_lowercase() || b.is_ascii_digit();
    let valido = (2..=41).contains(&nombre.len()) && bien(nombre.as_bytes()[0]) && nombre.bytes().all(|b| bien(b) || b == b'-');
    if !valido || FIJOS.contains(&nombre.as_str()) {
        return error("Nombre: minúsculas, números y guiones.");
    }
    if descripcion.is_empty() || prompt.is_empty() {
        return error("Faltan la descripción o las instrucciones.");
    }
    let a = json!({"ambito": ambito, "nombre": nombre, "descripcion": descripcion, "prompt": prompt, "modelo": modelo(&d["modelo"]), "buscar": crate::pasos::hay(&d["buscar"])});
    {
        let _c = candado();
        let mut l = lee(datos, "agentes.json", json!([])).as_array().cloned().unwrap_or_default();
        l.retain(|x| (&x["ambito"], &x["nombre"]) != (&a["ambito"], &a["nombre"]));
        l.push(a.clone());
        if let Err(e) = escribe(datos, "agentes.json", &json!(l)) {
            return roto(e);
        }
    }
    json!({"agentes": agentes(datos, &a["ambito"])})
}

pub fn quita_agente(datos: &str, d: &Value) -> Value {
    {
        let _c = candado();
        let mut l = lee(datos, "agentes.json", json!([])).as_array().cloned().unwrap_or_default();
        l.retain(|x| (&x["ambito"], &x["nombre"]) != (&d["ambito"], &d["nombre"]));
        if let Err(e) = escribe(datos, "agentes.json", &json!(l)) {
            return roto(e);
        }
    }
    json!({"agentes": agentes(datos, &d["ambito"])})
}

// ---------- recados ----------
/// La web pide abrir Studio en la VPS: se deja un recado que recoge `stormz-studio.path`.
pub fn abre_studio(datos: &str, d: &Value) -> Value {
    let lugar = d["lugar"].as_i64().or_else(|| d["lugar"].as_str()?.trim().parse().ok()).unwrap_or(0);
    match std::fs::write(format!("{datos}/abre-studio"), lugar.to_string()) {
        Ok(()) => json!({"ok": true}),
        Err(e) => roto(e),
    }
}

/// Pide al publicador (de root) que publique o deshaga, y espera su respuesta.
pub fn publicador(carpeta: &str, accion: &str, intentos: u32) -> Value {
    let id = crate::adjuntos::identificador().unwrap_or_default();
    let tmp = format!("{carpeta}/.pedido.tmp");
    if std::fs::write(&tmp, json!({"id": id, "accion": accion}).to_string()).and_then(|()| std::fs::rename(&tmp, format!("{carpeta}/.pedido"))).is_err() {
        return json!({"ok": false, "texto": "No se pudo pedir la publicación."});
    }
    for _ in 0..intentos {
        std::thread::sleep(std::time::Duration::from_millis(500));
        if let Some(r) = crate::lee_json(&format!("{carpeta}/.resultado")).filter(|r| r["id"] == id.as_str()) {
            return r;
        }
    }
    json!({"ok": false, "texto": "El publicador no respondió."})
}

pub fn deshacer(carpeta: &str, intentos: u32) -> Value {
    let r = publicador(carpeta, "deshacer", intentos);
    if r["ok"] == true { json!({"ok": true, "texto": r["texto"]}) } else { json!({"error": r["texto"]}) }
}
