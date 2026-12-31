//! La agenda y la tarjeta de tareas. Solo tocan eso.
use super::{Juego, Resultado, Salida};
use crate::gym::Fallo;
use crate::pasos::texto;
use serde_json::{json, Value};

pub struct Agenda {
    carpeta: String,
}

impl Agenda {
    pub fn nueva() -> Self {
        Agenda { carpeta: crate::entorno("STZ_AGENDA", "/var/lib/stormz-chat") }
    }
}

fn dicho(f: Fallo) -> String {
    match f {
        Fallo::Dicho(t) => t.into(),
        Fallo::Roto => "No se pudo abrir la agenda.".into(),
    }
}

impl Juego for Agenda {
    fn nombre(&self) -> &'static str {
        "agenda"
    }

    fn lista(&self) -> Value {
        let cadena = |d: &str| json!({"type": "string", "description": d});
        let campos = json!({"titulo": cadena("Nombre corto de la cita"), "fecha": cadena("AAAA-MM-DD"), "hora": cadena("HH:MM en 24 h"),
                            "duracion": {"type": "integer", "description": "Minutos"}, "nota": {"type": "string"},
                            "color": {"type": "string", "enum": crate::agenda::COLORES}});
        let mut con_id = campos.clone();
        con_id["id"] = json!({"type": "string"});
        json!([
            {"name": "ver_citas", "description": "Lista las citas de la agenda, opcionalmente entre dos fechas.",
             "inputSchema": {"type": "object", "properties": {"desde": campos["fecha"], "hasta": campos["fecha"]}}},
            {"name": "agendar", "description": "Crea una cita nueva. El aviso de un día antes se programa solo.",
             "inputSchema": {"type": "object", "properties": campos, "required": ["titulo", "fecha", "hora"]}},
            {"name": "cambiar_cita", "description": "Cambia una cita existente (usa su id de ver_citas). Manda solo lo que cambia.",
             "inputSchema": {"type": "object", "properties": con_id, "required": ["id"]}},
            {"name": "borrar_cita", "description": "Borra una cita por su id. Solo si el usuario lo pide.",
             "inputSchema": {"type": "object", "properties": {"id": {"type": "string"}}, "required": ["id"]}},
            {"name": "plan", "description": "Muestra al usuario tu lista de tareas en una tarjeta del chat. Úsala antes de empezar un trabajo de varios pasos y vuelve a llamarla, \
con la lista completa, cada vez que cambie el estado de un paso. No la uses para preguntas o respuestas simples.",
             "inputSchema": {"type": "object", "required": ["pasos"], "properties": {
                 "intro": {"type": "string", "description": "Una frase corta: qué vas a hacer"},
                 "pasos": {"type": "array", "items": {"type": "object", "required": ["texto", "estado"], "properties": {
                     "texto": {"type": "string", "description": "El paso, en pocas palabras"},
                     "estado": {"type": "string", "enum": ["pendiente", "haciendo", "hecho"]}}}}}}}
        ])
    }

    fn usa(&self, nombre: &str, a: &Value) -> Resultado {
        let mut a = if a.is_object() { a.clone() } else { json!({}) };
        let c = &self.carpeta;
        let r = match nombre {
            "plan" => json!("Se ve en el chat."),
            "ver_citas" => json!(crate::agenda::entre(c, a["desde"].as_str(), a["hasta"].as_str()).map_err(dicho)?),
            "agendar" | "cambiar_cita" => {
                if nombre == "agendar" {
                    a.as_object_mut().map(|o| o.remove("id"));
                } else if texto(&a["id"]).is_empty() {
                    return Err("Falta el id.".into());
                }
                crate::agenda::guarda_por(c, &a, "claude").map_err(dicho)?["cita"].take()
            }
            "borrar_cita" => crate::agenda::quita(c, &a).map_err(dicho)?,
            _ => return Err("No existe esa herramienta.".into()),
        };
        Ok(Salida::Texto(r.to_string()))
    }
}
