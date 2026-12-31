//! Un mapa por chat, hecho con graphify al terminar cada respuesta. graphify corre en local, dentro de bwrap: sin red
//! y viendo solo /usr, su instalación y la carpeta de ese chat.
use crate::pasos::{corta, texto};
use regex::Regex;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::io::{Read, Write};
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::path::Path;
use std::process::Command;
use std::sync::mpsc::{channel, Sender};
use std::sync::OnceLock;

const GRAPHIFY: &str = "/opt/stormz-graphify";
const CODIGO: [&str; 12] = [".py", ".js", ".ts", ".css", ".html", ".json", ".md", ".lua", ".luau", ".java", ".sh", ".rs"];

pub struct Pedido {
    pub chat: String,
    pub ambito: String,
    pub titulo: String,
}

pub struct Lugares {
    pub datos: String,
    pub chats: Vec<String>,
    pub web: String,
    pub apps: String,
}

static COLA: OnceLock<Sender<Pedido>> = OnceLock::new();

fn linea(t: &str, largo: usize) -> String {
    let limpio: String = t.chars().map(|c| if "#`*_[]<>|".contains(c) { ' ' } else { c }).collect();
    let l = corta(&crate::util::unido(&limpio), largo);
    if l.is_empty() { "…".into() } else { l }
}

fn sin_repetir(mut l: Vec<String>) -> Vec<String> {
    let mut vistos = std::collections::HashSet::new();
    l.retain(|x| vistos.insert(x.clone()));
    l
}

/// Cada pregunta es un apartado; dentro, los títulos y puntos en negrita de la respuesta y lo que hizo.
pub fn texto_md(titulo: &str, mensajes: &[Value]) -> String {
    let Ok(temas_de) = Regex::new(r"(?m)^(?:#{1,4}\s+(.+)|\s*(?:[-*]|\d+\.)\s+\*\*(.+?)\*\*|\*\*([^*\n]{3,70})\*\*:?\s*$)") else { return String::new() };
    let mut s = vec![format!("# {}", linea(titulo, 80))];
    let mut n = 0;
    for m in mensajes {
        let t = texto(&m["t"]);
        if crate::pasos::hay(&m["yo"]) {
            n += 1;
            s.push(format!("\n## {n}. {}", linea(t.trim().split('\n').next().unwrap_or(""), 80)));
            continue;
        }
        let mut temas: Vec<String> = temas_de.captures_iter(&t).filter_map(|c| c.get(1).or_else(|| c.get(2)).or_else(|| c.get(3))).map(|x| linea(x.as_str(), 60)).collect();
        if temas.is_empty() {
            let limpio = t.trim();
            let mut fin = limpio.len();
            let mut antes = ' ';
            for (i, c) in limpio.char_indices() {
                if c == '\n' || (c.is_whitespace() && ".!?:".contains(antes)) {
                    fin = i;
                    break;
                }
                antes = c;
            }
            if !limpio[..fin].is_empty() {
                temas.push(linea(&limpio[..fin], 60));
            }
        }
        let hechos: Vec<String> = m["b"].as_array().into_iter().flatten().filter(|b| b["k"] == "paso")
            .map(|b| linea(&format!("{} {}", Some(texto(&b["p"])).filter(|p| !p.is_empty()).unwrap_or_else(|| texto(&b["v"])), texto(&b["o"])), 60))
            .collect();
        s.extend(sin_repetir(temas).iter().take(8).map(|t| format!("\n### {t}")));
        s.extend(sin_repetir(hechos).iter().take(6).map(|t| format!("\n### ⚙ {t}")));
    }
    s.join("\n") + "\n"
}

/// Copia el código de ese chat, sin seguir enlaces y con tope de tamaño.
fn copia(origen: &Path, destino: &Path, total: &mut u64) {
    let Ok(dir) = std::fs::read_dir(origen) else { return };
    for e in dir.flatten() {
        let nombre = e.file_name().to_string_lossy().into_owned();
        let Ok(tipo) = e.file_type() else { continue };
        if tipo.is_dir() {
            if !nombre.starts_with('.') && !["node_modules", "__pycache__", "graphify-out", "medios"].contains(&nombre.as_str()) {
                copia(&e.path(), &destino.join(&nombre), total);
            }
            continue;
        }
        let largo = e.metadata().map_or(u64::MAX, |m| m.len());
        if !tipo.is_file() || largo > 600_000 || !CODIGO.iter().any(|x| nombre.to_lowercase().ends_with(x)) || *total + largo > 6_000_000 {
            continue;
        }
        *total += largo;
        if std::fs::create_dir_all(destino).is_ok() {
            let _ = std::fs::copy(e.path(), destino.join(&nombre));
        }
    }
}

fn genera(l: &Lugares, p: &Pedido) -> std::io::Result<bool> {
    let en = format!("{}/mapas/{}/en", l.datos, p.chat);
    std::fs::DirBuilder::new().recursive(true).mode(0o700).create(&en)?;
    let _ = std::fs::remove_dir_all(format!("{en}/codigo"));
    let mensajes = crate::historial::mensajes(&l.chats, &p.chat);
    let mut f = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o644).open(format!("{en}/conversacion.md"))?;
    f.write_all(texto_md(&p.titulo, &mensajes).as_bytes())?;
    let minecraft = format!("{}/minecraft/{}", l.datos, p.chat);
    let origen = match p.ambito.as_str() {
        "web" => Some(l.web.as_str()),
        "apps" => Some(l.apps.as_str()),
        _ => Path::new(&minecraft).is_dir().then_some(minecraft.as_str()),
    };
    if let Some(o) = origen {
        copia(Path::new(o), Path::new(&format!("{en}/codigo")), &mut 0);
    }
    let mut c = Command::new("/usr/bin/bwrap");
    c.args(["--unshare-all", "--die-with-parent", "--new-session", "--clearenv", "--ro-bind", "/usr", "/usr", "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64",
            "--symlink", "usr/bin", "/bin", "--ro-bind", GRAPHIFY, GRAPHIFY, "--bind", &en, "/chat", "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--chdir", "/chat",
            "--setenv", "HOME", "/tmp", "--setenv", "LANG", "C.UTF-8", "/usr/bin/nice", "-n", "10", "/usr/bin/prlimit", "--as=2500000000", "--fsize=60000000", "--cpu=120"])
        .arg(format!("{GRAPHIFY}/bin/graphify"))
        .args(["update", ".", "--force"]);
    Ok(crate::util::ejecuta(c, "", 180).is_some_and(|r| r.0))
}

/// Un solo hilo los hace, uno detrás de otro.
pub fn arranca(l: Lugares) {
    let (envia, recibe) = channel::<Pedido>();
    if COLA.set(envia).is_err() {
        return;
    }
    std::thread::spawn(move || {
        for p in recibe {
            // el mapa nunca debe tumbar el chat
            let hecho = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| genera(&l, &p)));
            if !matches!(hecho, Ok(Ok(true))) {
                eprintln!("mapa {}: no se pudo generar", p.chat);
            }
        }
    });
}

pub fn encola(chat: &str, ambito: &str, titulo: &str) {
    if let Some(c) = COLA.get() {
        let _ = c.send(Pedido { chat: chat.into(), ambito: ambito.into(), titulo: titulo.into() });
    }
}

/// El mapa que dejó graphify, listo para pintar. `None` si todavía no hay.
pub fn datos(carpeta: &str, chat: &str) -> Option<Value> {
    let ruta = format!("{carpeta}/mapas/{chat}/en/graphify-out/graph.json");
    let f = std::fs::OpenOptions::new().read(true).custom_flags(crate::O_NOFOLLOW).open(&ruta).ok()?;
    let hecho = f.metadata().ok()?.modified().ok()?.duration_since(std::time::UNIX_EPOCH).ok()?.as_secs_f64();
    let mut b = Vec::new();
    f.take(8_000_000).read_to_end(&mut b).ok()?;
    let g: Value = serde_json::from_slice(&b).ok()?;
    let corto = |v: &Value| crate::pasos::corta(&crate::pasos::texto(v), 90);
    let nodos: Vec<Value> = g["nodes"].as_array()?.iter().take(700).map(|n| json!({"id": n["id"], "t": corto(&n["label"]), "f": corto(&n["source_file"])})).collect();
    if nodos.is_empty() {
        return None;
    }
    let hay: HashSet<String> = nodos.iter().map(|n| n["id"].to_string()).collect();
    let lados = g.get("links").or_else(|| g.get("edges")).and_then(Value::as_array);
    let union: Vec<Value> = lados
        .into_iter()
        .flatten()
        .filter(|e| hay.contains(&e["source"].to_string()) && hay.contains(&e["target"].to_string()))
        .take(1500)
        .map(|e| json!([e["source"], e["target"], crate::pasos::texto(&e["relation"])]))
        .collect();
    Some(json!({"nodos": nodos, "union": union, "hecho": hecho}))
}
