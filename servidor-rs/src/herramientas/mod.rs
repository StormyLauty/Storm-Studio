//! Herramientas que usa Claude en los chats (MCP por stdio): `stormz-chat mcp agenda|enlaces|minecraft <chat>`.
//! Cada una es un proceso aparte que Claude arranca en cada respuesta.
mod agenda;
mod enlaces;
mod minecraft;

use serde_json::{json, Value};
use std::io::{BufRead, Write};

/// Lo que devuelve una herramienta.
pub enum Salida {
    Texto(String),
    Imagen(String, &'static str),
}

/// `Err` es un mensaje para Claude.
pub type Resultado = Result<Salida, String>;

trait Juego {
    fn nombre(&self) -> &'static str;
    fn lista(&self) -> Value;
    fn usa(&self, nombre: &str, a: &Value) -> Resultado;
}

fn atiende(j: &dyn Juego, m: &Value) -> Option<Value> {
    let p = &m["params"];
    Some(match m["method"].as_str()? {
        "initialize" => json!({"protocolVersion": p["protocolVersion"].as_str().unwrap_or("2025-06-18"), "capabilities": {"tools": {}},
                               "serverInfo": {"name": j.nombre(), "version": "1"}}),
        "tools/list" => json!({"tools": j.lista()}),
        "ping" => json!({}),
        "tools/call" => match j.usa(p["name"].as_str().unwrap_or(""), &p["arguments"]) {
            Ok(Salida::Texto(t)) => json!({"content": [{"type": "text", "text": t}]}),
            Ok(Salida::Imagen(d, tipo)) => json!({"content": [{"type": "image", "data": d, "mimeType": tipo}]}),
            Err(t) => json!({"content": [{"type": "text", "text": t}], "isError": true}),
        },
        _ => return None,
    })
}

pub fn sirve(cual: &str, chat: &str) -> std::io::Result<()> {
    let juego: Box<dyn Juego> = match cual {
        "agenda" => Box::new(agenda::Agenda::nueva()),
        "enlaces" => Box::new(enlaces::Enlaces::nuevo()),
        "minecraft" => Box::new(minecraft::Minecraft::nuevo(chat)),
        _ => return Err(std::io::Error::other("no existe esa herramienta")),
    };
    let mut fuera = std::io::stdout().lock();
    for linea in std::io::stdin().lock().split(b'\n') {
        let Ok(m) = serde_json::from_slice::<Value>(&linea?) else { continue };
        if m.get("id").is_none() {
            continue;
        }
        let r = match atiende(juego.as_ref(), &m) {
            Some(r) => json!({"jsonrpc": "2.0", "id": m["id"], "result": r}),
            None => json!({"jsonrpc": "2.0", "id": m["id"], "error": {"code": -32601, "message": "no existe"}}),
        };
        writeln!(fuera, "{r}")?;
        fuera.flush()?;
    }
    Ok(())
}
