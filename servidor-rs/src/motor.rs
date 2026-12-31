//! Ejecutar a Claude: enviar, la cola, «enviar ahora», detener y el estado en vivo. Cómo se arma cada llamada está en
//! `llamada.rs`. Las respuestas en marcha viven aquí: reiniciar `stormz-front` las corta.
use crate::llamada::{self, Mensaje, Orden, Sitio};
use crate::pasos::{ahora, corta, texto, Turno};
use serde_json::{json, Value};
use std::io::{BufRead, Write};
use std::os::unix::fs::OpenOptionsExt;
use std::os::unix::process::CommandExt;
use std::process::{Command, Stdio};
use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

const MAXIMO_TAREAS: usize = 4;
const SIGTERM: i32 = 15;
const SIGKILL: i32 = 9;

extern "C" {
    fn kill(pid: i32, sig: i32) -> i32;
}

enum Carta {
    Usuario { ident: String, texto: String, adjuntos: Vec<String> },
    Control(Value),
    Cierra,
}

struct Pendiente {
    ident: String,
    texto: String,
    adjuntos: Vec<String>,
}

struct Tarea {
    /// Lo que ven la web y las apps.
    v: Value,
    pendientes: Vec<Pendiente>,
    buzon: Sender<Carta>,
    cerrada: bool,
    interrumpe: bool,
    parada: bool,
    bien: bool,
    grupo: Option<i32>,
    vence: Option<Instant>,
    plazo: Duration,
}

impl Tarea {
    fn es(&self, clave: &str, valor: &str) -> bool {
        self.v[clave].as_str() == Some(valor)
    }
    /// Termina el proceso y todo lo que haya lanzado.
    fn mata(&self, señal: i32) {
        if let Some(g) = self.grupo.filter(|g| *g > 1) {
            // SAFETY: `kill` solo recibe números; el grupo es el del proceso que lanzamos nosotros
            unsafe { kill(-g, señal) };
        }
    }
    fn renueva(&mut self) {
        self.vence = Some(Instant::now() + self.plazo);
    }
}

static TAREAS: Mutex<Vec<Tarea>> = Mutex::new(Vec::new());

fn tareas() -> MutexGuard<'static, Vec<Tarea>> {
    TAREAS.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

fn con<R>(id: &str, f: impl FnOnce(&mut Tarea) -> R) -> Option<R> {
    tareas().iter_mut().find(|t| t.es("id", id)).map(f)
}

fn error(t: &str) -> Value {
    json!({"error": t})
}

/// MB disponibles; cada respuesta de Claude ocupa unos 150-300.
fn memoria_libre() -> u64 {
    std::fs::read_to_string("/proc/meminfo")
        .ok()
        .and_then(|t| t.lines().find_map(|l| l.strip_prefix("MemAvailable:")?.split_whitespace().next()?.parse::<u64>().ok()))
        .map_or(10_000, |kb| kb / 1024)
}

pub fn uuid() -> String {
    let h = crate::adjuntos::identificador().unwrap_or_else(|_| format!("{:032x}", std::time::UNIX_EPOCH.elapsed().map_or(0, |d| d.as_nanos())));
    format!("{}-{}-{}-{}-{}", &h[..8], &h[8..12], &h[12..16], &h[16..20], &h[20..])
}

fn encola(t: &mut Tarea, m: &Mensaje) -> Value {
    let Some(cola) = t.v["cola"].as_array_mut() else { return error("No se pudo hacer.") };
    if cola.len() >= 50 {
        return error("Ya hay muchos mensajes esperando.");
    }
    let ident = uuid();
    cola.push(json!({"id": ident, "texto": m.visible}));
    let p = Pendiente { ident: ident.clone(), texto: m.texto.clone(), adjuntos: m.adjuntos.clone() };
    if !t.cerrada {
        // si ya terminó de escuchar, se manda como mensaje nuevo al acabar
        let _ = t.buzon.send(Carta::Usuario { ident, texto: p.texto.clone(), adjuntos: p.adjuntos.clone() });
    }
    t.pendientes.push(p);
    t.v.clone()
}

pub fn envia(s: &'static Sitio, d: &Value) -> Value {
    let m = match llamada::mensaje(s, d) {
        Ok(m) => m,
        Err(e) => return error(&e),
    };
    let (chat, ambito) = (m.chat.clone(), m.ambito.clone());
    let id = uuid().replace('-', "")[..12].to_string();
    let (buzon, cartas) = channel();
    {
        let mut l = tareas();
        if let Some(t) = l.iter_mut().find(|t| t.es("chat", &chat)) {
            return encola(t, &m); // está trabajando: queda en cola y lo lee en cuanto pueda
        }
        if l.len() >= MAXIMO_TAREAS {
            return error(&format!("Ya hay {MAXIMO_TAREAS} respuestas en marcha. Espera a que termine una."));
        }
        if l.len() >= 2 && memoria_libre() < 600 {
            return error("La VPS tiene poca memoria libre ahora. Espera a que termine alguna respuesta.");
        }
        if llamada::edita(&ambito) && l.iter().any(|t| t.es("ambito", &ambito)) {
            return error(if ambito == "web" { "Ya hay un cambio de la web en marcha." } else { "Ya hay un cambio de las apps en marcha." });
        }
        // va al buzón antes de que nadie pueda encolar detrás: así llega primero
        let _ = buzon.send(Carta::Usuario { ident: uuid(), texto: m.texto.clone(), adjuntos: m.adjuntos.clone() });
        let v = json!({"id": id, "chat": chat, "ambito": ambito, "titulo": m.titulo, "modelo": m.modelo, "esfuerzo": m.esfuerzo, "inicio": ahora(), "fin": null,
                       "estado": "corriendo", "haciendo": "Pensando", "texto": "", "sub": [], "bloques": [], "tokens": 0, "error": "", "cola": []});
        l.push(Tarea { v, pendientes: Vec::new(), buzon, cerrada: false, interrumpe: false, parada: false, bien: false, grupo: None, vence: None, plazo: Duration::from_secs(600) });
    }
    if m.nuevo {
        if let Err(e) = crate::acciones::apunta(&s.datos, &chat, &ambito) {
            eprintln!("secciones.json: {e}"); // ya, para que no asome en otra sección mientras contesta
        }
    }
    match llamada::orden(s, &m) {
        Ok(mut o) => {
            // solo para las pruebas: un mensaje con esa palabra tiene un plazo de 7 s
            if std::env::var("STZ_PLAZO_CORTO").is_ok_and(|p| m.texto.contains(&p)) {
                o.plazo = 7;
            }
            let visto = con(&id, |t| t.v.clone());
            let id = id.clone();
            std::thread::spawn(move || {
                corre(s, &id, &o, cartas);
                termina(s, &id);
            });
            visto.unwrap_or_else(|| error("No se pudo hacer."))
        }
        Err(e) => {
            con(&id, |t| t.v["error"] = json!(e));
            let visto = con(&id, |t| t.v.clone());
            termina(s, &id);
            visto.unwrap_or_else(|| error("No se pudo hacer."))
        }
    }
}

/// Un solo hilo escribe a Claude: preparar imágenes tarda y nadie más debe esperar por eso.
fn cartero(s: &'static Sitio, id: String, ambito: String, cartas: Receiver<Carta>, mut entrada: std::process::ChildStdin) {
    for carta in cartas {
        let linea = match carta {
            Carta::Cierra => break,
            Carta::Control(v) => format!("{v}\n"),
            Carta::Usuario { ident, texto, adjuntos } => match llamada::linea(s, &ambito, &ident, &texto, &adjuntos) {
                Ok(l) => l,
                Err(e) => {
                    con(&id, |t| t.v["error"] = json!(e));
                    break;
                }
            },
        };
        if entrada.write_all(linea.as_bytes()).and_then(|()| entrada.flush()).is_err() {
            break;
        }
    }
}

fn corre(s: &'static Sitio, id: &str, o: &Orden, cartas: Receiver<Carta>) {
    let ambito = con(id, |t| texto(&t.v["ambito"])).unwrap_or_default();
    let Some((programa, resto)) = o.partes.split_first() else { return };
    let proceso = Command::new(programa)
        .args(resto)
        .env_clear()
        .envs(crate::claude::entorno())
        .current_dir(&o.carpeta)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn();
    let Ok(mut p) = proceso else {
        con(id, |t| t.v["error"] = json!("No se pudo iniciar Claude."));
        return;
    };
    let (Some(entrada), Some(salida)) = (p.stdin.take(), p.stdout.take()) else { return };
    con(id, |t| {
        t.grupo = i32::try_from(p.id()).ok();
        t.plazo = Duration::from_secs(o.plazo);
        t.renueva();
        if t.parada {
            t.mata(SIGTERM); // la detuvieron mientras arrancaba
        }
    });
    let (cual, donde) = (id.to_string(), ambito.clone());
    std::thread::spawn(move || cartero(s, cual, donde, cartas, entrada));
    for linea in std::io::BufReader::new(salida).split(b'\n') {
        let Ok(linea) = linea else { break };
        let Ok(e) = serde_json::from_str::<Value>(&String::from_utf8_lossy(&linea)) else { continue };
        con(id, |t| recibe(t, &e));
    }
    let _ = p.wait();
    let bien = con(id, |t| {
        t.cerrada = true;
        t.grupo = None; // el proceso ya no existe: su número puede ser de otro
        t.vence = None;
        let _ = t.buzon.send(Carta::Cierra);
        t.bien
    })
    .unwrap_or(false);
    if !bien || o.huella.is_none() || llamada::huella(s, &ambito) == o.huella {
        return;
    }
    let paso = json!("publica");
    con(id, |t| {
        t.v["haciendo"] = json!("Probando y publicando");
        if let Some(b) = t.v["bloques"].as_array_mut() {
            Turno(b).paso(&paso, "Publicar", &json!({}), 0.0);
            if let Some(x) = b.last_mut() {
                for (k, v) in [("ico", "subir"), ("g", "publicar"), ("v", "Probando y publicando"), ("p", "Probó y publicó"), ("o", "los cambios")] {
                    x[k] = json!(v);
                }
            }
        }
    });
    let r = llamada::publica(s, &ambito);
    con(id, |t| {
        let (ok, dicho) = (r["ok"] == true, r["texto"].as_str().unwrap_or(""));
        if let Some(b) = t.v["bloques"].as_array_mut() {
            Turno(b).resultado(&paso, &json!(dicho), !ok, 0.0);
        }
        t.v["texto"] = json!(format!("{}\n\n{} {dicho}", t.v["texto"].as_str().unwrap_or(""), if ok { "✅" } else { "⚠️" }));
    });
}

/// Una línea de lo que va contando Claude.
fn recibe(t: &mut Tarea, e: &Value) {
    let tipo = e["type"].as_str().unwrap_or("");
    if tipo == "user" && e["isReplay"] == true {
        // acaba de leer un mensaje de la cola
        if let Some(n) = t.pendientes.iter().position(|p| e["uuid"] == p.ident.as_str()) {
            let p = t.pendientes.remove(n);
            let mut visto = None;
            if let Some(cola) = t.v["cola"].as_array_mut() {
                if let Some(i) = cola.iter().position(|m| m["id"] == p.ident.as_str()) {
                    visto = Some(cola.remove(i));
                }
            }
            if let (Some(m), Some(b)) = (visto, t.v["bloques"].as_array_mut()) {
                Turno(b).tu(m["texto"].as_str().unwrap_or(""));
            }
            t.renueva(); // cada mensaje nuevo trae su propio plazo
        }
        return;
    }
    if tipo == "result" {
        let cortado = std::mem::take(&mut t.interrumpe) && e["subtype"] == "error_during_execution";
        if !cortado {
            evento(t, e);
        }
        if t.pendientes.is_empty() {
            t.cerrada = true;
            let _ = t.buzon.send(Carta::Cierra);
        }
        return;
    }
    evento(t, e);
}

fn haciendo(grupo: &str) -> &'static str {
    match grupo {
        "leer" => "Leyendo",
        "editar" => "Editando",
        "buscar" => "Buscando",
        "web" => "Buscando en internet",
        "studio" => "Trabajando en Studio",
        "agenda" => "Revisando tu agenda",
        _ => "Trabajando",
    }
}

fn evento(t: &mut Tarea, e: &Value) {
    let tipo = e["type"].as_str().unwrap_or("");
    let hijo = &e["parent_tool_use_id"];
    let es_hijo = !texto(hijo).is_empty();
    let v = &mut t.v;
    let mut bloques = std::mem::take(v["bloques"].as_array_mut().unwrap_or(&mut Vec::new()));
    let mut turno = Turno(&mut bloques);
    if tipo == "stream_event" && !es_hijo {
        let ev = &e["event"];
        let clase = ev["type"].as_str().unwrap_or("");
        let delta = &ev["delta"];
        let bloque = &ev["content_block"];
        if clase == "content_block_delta" && delta["type"] == "text_delta" {
            let trozo = delta["text"].as_str().unwrap_or("");
            añade(v, "texto", trozo);
            turno.sigue(trozo);
            v["haciendo"] = json!("Escribiendo");
        } else if clase == "content_block_delta" && delta["type"] == "thinking_delta" {
            turno.pensando(delta["thinking"].as_str().unwrap_or(""));
        } else if clase == "content_block_start" && bloque["type"] == "thinking" {
            turno.pensar(0.0);
            v["haciendo"] = json!("Razonando");
        } else if clase == "content_block_start" && bloque["type"] == "text" {
            turno.texto("");
        } else if clase == "content_block_start" && bloque["type"] == "tool_use" {
            // aparece ya; los datos llegan enseguida
            let nombre = bloque["name"].as_str().unwrap_or("");
            turno.paso(&bloque["id"], nombre, &json!({}), 0.0);
            v["haciendo"] = json!(if nombre == "mcp__agenda__plan" { "Organizando las tareas" } else { haciendo(crate::pasos::grupo(nombre)) });
        } else if clase == "content_block_stop" {
            turno.deja_de_pensar(0.0);
        } else if clase == "message_delta" {
            v["tokens"] = json!(v["tokens"].as_u64().unwrap_or(0) + ev["usage"]["output_tokens"].as_u64().unwrap_or(0));
        } else if clase == "message_start" && v["texto"].as_str().is_some_and(|x| !x.is_empty() && !x.ends_with("\n\n")) {
            añade(v, "texto", "\n\n");
        }
    } else if tipo == "assistant" || tipo == "user" {
        for b in e["message"]["content"].as_array().into_iter().flatten() {
            if b["type"] == "tool_use" {
                let nombre = b["name"].as_str().unwrap_or("");
                let i = &b["input"];
                if es_hijo {
                    turno.hijo(hijo, nombre, i);
                    continue;
                }
                turno.paso(&b["id"], nombre, i, 0.0);
                if nombre == "mcp__agenda__plan" {
                    continue;
                }
                v["haciendo"] = json!(haciendo(crate::pasos::grupo(nombre)));
                if nombre == "Agent" || nombre == "Task" {
                    let agente = Some(texto(&i["subagent_type"])).filter(|x| !x.is_empty()).unwrap_or_else(|| "agente".to_string());
                    v["haciendo"] = json!(format!("Trabajando con {agente}"));
                    if let Some(sub) = v["sub"].as_array_mut() {
                        sub.push(json!({"id": b["id"], "agente": agente, "que": corta(&texto(&i["description"]), 80), "inicio": ahora(), "fin": null, "estado": "corriendo"}));
                    }
                }
            } else if b["type"] == "tool_result" && !es_hijo {
                let fallo = b["is_error"] == true;
                turno.resultado(&b["tool_use_id"], &b["content"], fallo, 0.0);
                v["haciendo"] = json!("Pensando");
                for sub in v["sub"].as_array_mut().into_iter().flatten() {
                    if sub["id"] == b["tool_use_id"] {
                        sub["fin"] = json!(ahora());
                        sub["estado"] = json!(if fallo { "fallido" } else { "listo" });
                    }
                }
            }
        }
    } else if tipo == "result" {
        if e["is_error"] == true {
            let fallo = Some(texto(&e["result"])).filter(|x| !x.is_empty()).or_else(|| (!e["errors"].is_null()).then(|| e["errors"].to_string())).unwrap_or_else(|| "Claude no respondió.".to_string());
            v["error"] = json!(if fallo.contains("logged in") || fallo.contains("/login") { "Falta iniciar sesión de Claude en la VPS.".to_string() } else { corta(&fallo, 300) });
            t.bien = false;
        } else {
            t.bien = true;
            let r = texto(&e["result"]);
            if !r.is_empty() {
                v["texto"] = json!(r);
            }
        }
    }
    t.v["bloques"] = Value::Array(bloques);
}

fn añade(v: &mut Value, clave: &str, trozo: &str) {
    if let Value::String(s) = &mut v[clave] {
        s.push_str(trozo);
    }
}

fn hechas(s: &Sitio) -> Vec<Value> {
    crate::lee_json(&format!("{}/tareas.json", s.datos)).and_then(|v| v.as_array().cloned()).unwrap_or_default()
}

/// Con el candado tomado: es el único que escribe `tareas.json`.
fn guarda_hechas(s: &Sitio, l: &[Value]) -> std::io::Result<()> {
    let tmp = format!("{}/tareas.json.tmp", s.datos);
    let mut f = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o644).open(&tmp)?;
    f.write_all(json!(l).to_string().as_bytes())?;
    std::fs::rename(tmp, format!("{}/tareas.json", s.datos))
}

fn termina(s: &'static Sitio, id: &str) {
    let (mut t, sigue) = {
        let mut l = tareas();
        let Some(n) = l.iter().position(|t| t.es("id", id)) else { return };
        let mut t = l.remove(n);
        if !t.bien && texto(&t.v["error"]).is_empty() {
            t.v["error"] = json!(if t.parada { "Detenida." } else { "Claude no respondió." });
        }
        let fin = ahora();
        t.v["fin"] = json!(fin);
        t.v["estado"] = json!(if t.bien { "listo" } else { "fallido" });
        for sub in t.v["sub"].as_array_mut().into_iter().flatten() {
            if sub["fin"].is_null() {
                sub["fin"] = json!(fin);
                sub["estado"] = json!("fallido");
            }
        }
        if let Some(b) = t.v["bloques"].as_array_mut() {
            Turno(b).cierra();
        }
        let sigue = !t.pendientes.is_empty() && t.bien && !t.parada;
        if !t.pendientes.is_empty() && !sigue {
            // se devuelven a la caja de escribir
            t.v["sin_leer"] = json!(t.pendientes.iter().map(|p| &p.texto).collect::<Vec<_>>());
        }
        t.v["cola"] = json!([]);
        let mut resumen = t.v.clone();
        if let Some(o) = resumen.as_object_mut() {
            o.shift_remove("bloques"); // el detalle de los pasos se lee del historial
        }
        let mut lista = hechas(s);
        lista.insert(0, resumen);
        lista.truncate(30);
        if let Err(e) = guarda_hechas(s, &lista) {
            eprintln!("tareas.json: {e}");
        }
        (t, sigue)
    };
    if sigue {
        // llegaron cuando ya no escuchaba: se contestan enseguida
        let dicho = t.pendientes.iter().map(|p| p.texto.as_str()).filter(|x| !x.is_empty()).collect::<Vec<_>>().join("\n\n");
        let adj: Vec<String> = t.pendientes.drain(..).flat_map(|p| p.adjuntos).collect();
        let r = envia(s, &json!({"id": t.v["chat"], "ambito": t.v["ambito"], "modelo": t.v["modelo"], "esfuerzo": t.v["esfuerzo"], "texto": dicho, "adjuntos": adj}));
        if let Some(e) = r["error"].as_str().filter(|_| r["chat"].is_null()) {
            eprintln!("cola: {e}");
        }
    }
    crate::mapas::encola(&texto(&t.v["chat"]), &texto(&t.v["ambito"]), &texto(&t.v["titulo"]));
}

pub fn parar(d: &Value) -> Value {
    let id = texto(&d["tarea"]);
    con(&id, |t| {
        t.parada = true;
        t.mata(SIGTERM);
    });
    json!({"ok": true})
}

/// «Enviar ahora»: corta lo que está haciendo para que atienda ya lo que está en cola.
pub fn al_momento(d: &Value) -> Value {
    let id = texto(&d["tarea"]);
    con(&id, |t| {
        if !t.pendientes.is_empty() && !t.cerrada {
            t.interrumpe = true;
            let _ = t.buzon.send(Carta::Control(json!({"type": "control_request", "request_id": uuid(), "request": {"subtype": "interrupt"}})));
        }
    });
    json!({"ok": true})
}

/// El estado de una categoría: lo de las tareas es de aquí; el resto (agentes, uso, ofertas) lo pone Python.
pub fn estado(s: &Sitio, ambito: &str) -> Value {
    if !crate::acciones::es_ambito(ambito) {
        return error("Categoría no válida.");
    }
    let activas: Vec<Value> = tareas().iter().filter(|t| t.es("ambito", ambito)).map(|t| t.v.clone()).collect();
    let hechas: Vec<Value> = hechas(s).into_iter().filter(|t| t["ambito"] == ambito).take(12).collect();
    json!({"activas": activas, "hechas": hechas, "agentes": crate::acciones::agentes(&s.datos, &json!(ambito)), "uso": crate::claude::uso(&s.datos),
           "ofertas": crate::claude::ofertas(&s.datos), "categorias": crate::util::lee(&s.datos, "categorias.json", json!([])), "carpeta": s.datos, "ahora": ahora()})
}

pub fn ocupada(ambito: &str) -> bool {
    tareas().iter().any(|t| t.es("ambito", ambito))
}

/// Detiene lo que pase de su plazo; si no hace caso, a la fuerza.
pub fn vigila() {
    std::thread::spawn(|| loop {
        std::thread::sleep(Duration::from_secs(2));
        let ya = Instant::now();
        for t in tareas().iter_mut() {
            if t.vence.is_some_and(|v| ya >= v) {
                let señal = if t.parada { SIGKILL } else { SIGTERM };
                t.parada = true;
                t.mata(señal);
                t.vence = Some(ya + Duration::from_secs(20));
            }
        }
    });
}
