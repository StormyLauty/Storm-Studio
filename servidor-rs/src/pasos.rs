//! Lo que hace Claude en un turno, en bloques ordenados. Copia fiel de `pasos.py`.
use serde_json::{json, Map, Value};

const CORTE: usize = 700;

pub fn ahora() -> f64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs_f64()).unwrap_or(0.0)
}
fn o_ahora(t: f64) -> f64 {
    if t != 0.0 { t } else { ahora() }
}

/// Lo que Python considera falso.
fn falso(v: &Value) -> bool {
    match v {
        Value::Null => true,
        Value::Bool(b) => !b,
        Value::Number(n) => n.as_f64() == Some(0.0),
        Value::String(s) => s.is_empty(),
        Value::Array(a) => a.is_empty(),
        Value::Object(o) => o.is_empty(),
    }
}
/// `str(x or '')`
/// ¿Tiene algo? (como la verdad de Python)
pub fn hay(v: &Value) -> bool {
    !falso(v)
}
pub fn texto(v: &Value) -> String {
    match v {
        _ if falso(v) => String::new(),
        Value::String(s) => s.clone(),
        Value::Bool(_) => "True".into(),
        otro => otro.to_string(),
    }
}
pub fn corta(s: &str, n: usize) -> String {
    s.chars().take(n).collect()
}
fn base(camino: &str) -> String {
    camino.trim_end_matches('/').rsplit('/').next().unwrap_or("").to_string()
}
fn una(t: &str, largo: usize) -> String {
    let t = t.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.chars().count() <= largo { t } else { corta(&t, largo - 1) + "…" }
}
fn primero<'a>(i: &'a Value, claves: &[&str]) -> &'a Value {
    claves.iter().map(|c| &i[*c]).find(|v| !falso(v)).unwrap_or(&Value::Null)
}

fn studio(n: &str) -> Option<(&'static str, &'static str, &'static str)> {
    Some(match n {
        "list_roblox_studios" => ("Buscando", "Buscó", "Roblox Studio"),
        "get_studio_state" => ("Revisando", "Revisó", "el estado de Studio"),
        "search_game_tree" => ("Explorando", "Exploró", "el juego"),
        "inspect_instance" => ("Inspeccionando", "Inspeccionó", ""),
        "script_read" => ("Leyendo", "Leyó", ""),
        "script_search" => ("Buscando scripts", "Buscó scripts", ""),
        "script_grep" => ("Buscando en los scripts", "Buscó en los scripts", ""),
        "multi_edit" => ("Editando", "Editó", ""),
        "execute_luau" => ("Ejecutando código", "Ejecutó código", "en Studio"),
        "screen_capture" => ("Mirando", "Miró", "la pantalla"),
        "get_console_output" => ("Leyendo", "Leyó", "la consola"),
        "start_stop_play" => ("Probando", "Probó", "el juego"),
        "insert_asset" => ("Insertando", "Insertó", "un modelo"),
        "search_asset" => ("Buscando", "Buscó", "modelos"),
        "save_place" => ("Guardando", "Guardó", "el juego"),
        _ => return None,
    })
}

struct Desc {
    ico: &'static str,
    grupo: &'static str,
    v: String,
    p: String,
    o: Value,
    d: Value,
}
fn desc(ico: &'static str, grupo: &'static str, v: &str, p: &str, o: impl Into<Value>, d: impl Into<Value>) -> Desc {
    Desc { ico, grupo, v: v.into(), p: p.into(), o: o.into(), d: d.into() }
}

fn describe(nombre: &str, entrada: &Value) -> Desc {
    let vacio = Value::Object(Map::new());
    let i = if entrada.is_object() { entrada } else { &vacio };
    let camino_v = primero(i, &["file_path", "target_file", "path", "instance_path"]).clone();
    let camino = texto(&camino_v);
    let camino_o = if camino_v.is_null() { json!("") } else { camino_v };
    let o_vacio = |v: &Value| if v.is_null() { json!("") } else { v.clone() };
    match nombre {
        "Read" => return desc("leer", "leer", "Leyendo", "Leyó", base(&camino), camino_o),
        "Edit" | "Write" => {
            let nuevo = nombre == "Write";
            let detalle = if nuevo {
                i["content"].clone()
            } else {
                let lineas = |k: &str, signo: &str| -> Vec<String> {
                    let s = match i.get(k) { Some(Value::String(s)) => s.clone(), Some(v) => v.to_string(), None => String::new() };
                    s.split('\n').take(8).map(|l| format!("{signo} {l}")).collect()
                };
                let mut l = lineas("old_string", "-");
                l.extend(lineas("new_string", "+"));
                json!(l.join("\n"))
            };
            let d = if falso(i) { json!("") } else { detalle };
            let (v, p) = if nuevo { ("Escribiendo", "Escribió") } else { ("Editando", "Editó") };
            return desc("editar", "editar", v, p, base(&camino), d);
        }
        "Grep" | "Glob" => return desc("buscar", "buscar", "Buscando", "Buscó", una(&texto(&i["pattern"]), 70), i.get("path").cloned().unwrap_or(json!(""))),
        "WebSearch" => return desc("web", "web", "Buscando en internet", "Buscó en internet", una(&texto(&i["query"]), 70), ""),
        "Agent" | "Task" => {
            let t = texto(&i["subagent_type"]);
            let t = if t.is_empty() { "un agente".to_string() } else { t };
            return desc("agente", "agente", "Trabajando con", "Trabajó con", una(&t, 40), i.get("description").cloned().unwrap_or(json!("")));
        }
        _ => {}
    }
    if let Some(c) = nombre.strip_prefix("mcp__studio__") {
        let (v, p, o) = match studio(c) {
            Some((v, p, o)) => (v, p, o.to_string()),
            None => ("Usando", "Usó", c.replace('_', " ")),
        };
        let mut d = primero(i, &["code", "query", "pattern"]).clone();
        if falso(&d) {
            d = camino_o;
        }
        let o = if !o.is_empty() {
            o
        } else if !camino.is_empty() {
            base(&camino.replace('.', "/"))
        } else {
            una(&texto(primero(i, &["query", "pattern"])), 50)
        };
        return desc("studio", "studio", v, p, o, d);
    }
    if let Some(que) = nombre.strip_prefix("mcp__minecraft__") {
        let (v, p, o) = match que {
            "escribir" => ("Programando", "Programó", i["archivo"].clone()),
            "cambiar" => ("Corrigiendo", "Corrigió", i["archivo"].clone()),
            "leer" => ("Leyendo", "Leyó", if falso(&i["archivo"]) { json!("la obra") } else { i["archivo"].clone() }),
            "construir" => ("Construyendo", "Construyó", i["obra"].clone()),
            "ver" => ("Mirando", "Miró", i["imagen"].clone()),
            "traer" => ("Abriendo", "Abrió", i["nombre"].clone()),
            "entregar" => ("Entregando", "Entregó", json!("la obra")),
            _ => ("Usando", "Usó", json!("el constructor")),
        };
        let dibujo = match que { "leer" | "ver" | "traer" => "leer", "entregar" => "subir", _ => "editar" };
        let grupo = match dibujo { "editar" => "editar", "leer" => "leer", _ => "otro" };
        return desc(dibujo, grupo, v, p, una(&texto(&o), 50), "");
    }
    if let Some(c) = nombre.strip_prefix("mcp__enlaces__") {
        let (v, p) = match c {
            "abrir" => ("Abriendo", "Abrió"),
            "repo" => ("Analizando", "Analizó"),
            "repo_leer" => ("Leyendo", "Leyó"),
            "repo_buscar" => ("Buscando en", "Buscó en"),
            _ => ("Usando", "Usó"),
        };
        let que = if falso(&i["ruta"]) { &i["url"] } else { &i["ruta"] };
        return desc("buscar", "buscar", v, p, una(&texto(que), 70), "");
    }
    if let Some(c) = nombre.strip_prefix("mcp__agenda__") {
        let (v, p, o) = match c {
            "ver_citas" => ("Revisando", "Revisó", "tu agenda"),
            "agendar" => ("Agendando", "Agendó", ""),
            "cambiar_cita" => ("Cambiando", "Cambió", "una cita"),
            "borrar_cita" => ("Borrando", "Borró", "una cita"),
            _ => ("Usando", "Usó", "la agenda"),
        };
        let o = if o.is_empty() { una(&texto(&i["titulo"]), 50) } else { o.to_string() };
        return desc("agenda", "agenda", v, p, o, "");
    }
    let o = if nombre.is_empty() { "una herramienta".to_string() } else { nombre.to_string() };
    let _ = o_vacio;
    desc("otro", "otro", "Usando", "Usó", o, "")
}

/// La familia de una herramienta («leer», «editar», «agenda»…).
pub fn grupo(nombre: &str) -> &'static str {
    describe(nombre, &json!({})).grupo
}

pub struct Turno<'a>(pub &'a mut Vec<Value>);

impl Turno<'_> {
    fn ultimo(&mut self, k: &str) -> Option<&mut Value> {
        self.0.last_mut().filter(|b| b["k"] == k)
    }
    fn busca(&mut self, id: &Value) -> Option<&mut Value> {
        self.0.iter_mut().rev().find(|x| x["k"] == "paso" && x["id"] == *id)
    }
    pub fn texto(&mut self, trozo: &str) {
        // el historial siempre abre un bloque nuevo
        self.0.push(json!({"k": "texto", "t": trozo}));
    }
    /// En vivo el texto llega a trozos y se va juntando en el último bloque.
    pub fn sigue(&mut self, trozo: &str) {
        match self.ultimo("texto") {
            Some(b) => {
                if let Value::String(s) = &mut b["t"] {
                    s.push_str(trozo);
                }
            }
            None => self.texto(trozo),
        }
    }
    /// Lo que va haciendo un subagente, dentro de su paso.
    pub fn hijo(&mut self, padre: &Value, nombre: &str, entrada: &Value) {
        let d = describe(nombre, entrada);
        let que = format!("{} {}", d.v, texto(&d.o)).trim().to_string();
        if let Some(l) = self.busca(padre).and_then(|x| x["hijos"].as_array_mut()) {
            l.push(json!(que));
            let sobran = l.len().saturating_sub(6);
            l.drain(..sobran);
        }
    }
    /// Un mensaje tuyo que leyó sin dejar de trabajar.
    pub fn tu(&mut self, t: &str) {
        self.deja_de_pensar(0.0);
        self.0.push(json!({"k": "yo", "t": corta(t, 4000)}));
    }

    pub fn pensar(&mut self, t: f64) {
        self.0.push(json!({"k": "pensar", "t": "", "inicio": o_ahora(t), "fin": null}));
    }
    pub fn pensando(&mut self, trozo: &str) {
        if let Some(b) = self.ultimo("pensar") {
            let actual = b["t"].as_str().unwrap_or("").to_string();
            if actual.chars().count() < CORTE * 3 {
                b["t"] = json!(actual + trozo);
            }
        }
    }
    pub fn deja_de_pensar(&mut self, t: f64) {
        if let Some(b) = self.ultimo("pensar") {
            if falso(&b["fin"]) {
                b["fin"] = json!(o_ahora(t));
            }
        }
    }
    fn plan(&mut self, entrada: &Value) {
        let pasos: Vec<Value> = entrada["pasos"]
            .as_array()
            .map(|l| l.iter().filter(|p| p.is_object()).map(|p| json!({"t": una(&texto(&p["texto"]), 120), "e": p["estado"]})).take(12).collect())
            .unwrap_or_default();
        if pasos.is_empty() {
            return;
        }
        let pos = match self.0.iter().position(|b| b["k"] == "plan") {
            Some(n) => n,
            None => {
                self.0.push(json!({"k": "plan", "intro": "", "pasos": []}));
                self.0.len() - 1
            }
        };
        let intro = una(&texto(&entrada["intro"]), 240);
        self.0[pos]["pasos"] = Value::Array(pasos);
        if !intro.is_empty() {
            self.0[pos]["intro"] = json!(intro);
        }
    }
    pub fn paso(&mut self, id: &Value, nombre: &str, entrada: &Value, t: f64) {
        if nombre == "mcp__agenda__plan" {
            return self.plan(entrada);
        }
        let d = describe(nombre, entrada);
        if self.busca(id).is_none() {
            self.0.push(json!({"k": "paso", "id": id, "e": "corriendo", "r": "", "inicio": o_ahora(t), "fin": null, "hijos": []}));
        }
        if let Some(x) = self.busca(id) {
            x["ico"] = json!(d.ico);
            x["g"] = json!(d.grupo);
            x["v"] = json!(d.v);
            x["p"] = json!(d.p);
            x["o"] = d.o;
            x["d"] = json!(corta(&texto(&d.d), CORTE));
        }
    }
    pub fn resultado(&mut self, id: &Value, contenido: &Value, error: bool, t: f64) {
        let Some(x) = self.busca(id) else { return };
        let c = match contenido {
            Value::Array(l) => l
                .iter()
                .filter(|c| c.is_object())
                .map(|c| if c["type"] == "text" { c["text"].as_str().unwrap_or("").to_string() } else { "[imagen]".to_string() })
                .collect::<Vec<_>>()
                .join("\n"),
            otro => texto(otro),
        };
        let c = if c.starts_with("The user doesn't want to proceed") { "Lo cortaste para mandar tu mensaje.".to_string() } else { c };
        x["e"] = json!(if error { "fallido" } else { "listo" });
        x["r"] = json!(corta(&c, CORTE));
        x["fin"] = json!(o_ahora(t));
    }
    pub fn cierra(&mut self) {
        for x in self.0.iter_mut() {
            if x["k"] == "paso" && x["e"] == "corriendo" {
                x["e"] = json!("fallido");
                x["fin"] = json!(ahora());
            } else if x["k"] == "pensar" && falso(&x["fin"]) {
                x["fin"] = json!(ahora());
            }
        }
    }
}
