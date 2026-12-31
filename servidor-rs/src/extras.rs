//! Complementos de Claude (usuario roblox): plugins, conectores MCP y skills. Nunca usa la shell.
use crate::pasos::{ahora, corta, texto};
use crate::util::{ejecuta, unido};
use regex::Regex;
use serde_json::{json, Value};
use std::io::Read;
use std::process::Command;
use std::sync::Mutex;

/// Un cambio a la vez.
static CAMBIOS: Mutex<()> = Mutex::new(());
static CATALOGO: Mutex<(f64, Option<Value>)> = Mutex::new((0.0, None));

const NOMBRE: &str = r"^[a-z0-9][a-z0-9-]{0,48}$";
const PLUGIN: &str = r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,80}@[A-Za-z0-9][A-Za-z0-9_.-]{0,80}$";
const REPO: &str = r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,60}/[A-Za-z0-9][A-Za-z0-9_.-]{0,80}$";
const URL: &str = r"^https://[A-Za-z0-9.-]+(:\d+)?(/[A-Za-z0-9_./~%?=&+-]*)?$";

fn casa() -> String {
    crate::entorno("HOME", "/home/usuario")
}
fn skills() -> std::path::PathBuf {
    std::path::PathBuf::from(casa()).join(".claude/skills")
}
fn vale(patron: &str, v: &str) -> bool {
    Regex::new(patron).is_ok_and(|r| r.is_match(v))
}
fn exige(patron: &str, v: &Value, dicho: &str) -> Result<String, String> {
    let v = texto(v).trim().to_string();
    if vale(patron, &v) { Ok(v) } else { Err(dicho.into()) }
}

fn claude(datos: &str, args: &[&str]) -> Result<String, String> {
    let mut c = Command::new("/usr/bin/claude");
    c.args(args).current_dir(datos).env_clear().env("HOME", casa()).env("PATH", "/usr/bin:/bin");
    let (bien, salida, errores) = ejecuta(c, "", 200).ok_or("El comando falló.")?;
    if !bien {
        let dicho = if errores.trim().is_empty() { &salida } else { &errores };
        return Err(dicho.trim().lines().last().map_or("El comando falló.".into(), |l| corta(l, 200)));
    }
    Ok(salida)
}

fn plugins(datos: &str) -> Result<Value, String> {
    let mut c = CATALOGO.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    if let Some(v) = c.1.as_ref().filter(|_| ahora() - c.0 <= 3600.0) {
        return Ok(v.clone());
    }
    let v: Value = serde_json::from_str(&claude(datos, &["plugin", "list", "--json", "--available"])?).map_err(|_| "No se pudo leer.")?;
    *c = (ahora(), Some(v.clone()));
    Ok(v)
}

fn olvida() {
    CATALOGO.lock().unwrap_or_else(std::sync::PoisonError::into_inner).0 = 0.0;
}

pub fn busca(datos: &str, q: &str) -> Result<Value, String> {
    let q = corta(q.to_lowercase().trim(), 60);
    let todo = plugins(datos)?;
    let usos = |p: &Value| p["installCount"].as_i64().or_else(|| p["installCount"].as_str()?.parse().ok()).unwrap_or(0);
    let mut hay: Vec<&Value> = todo["available"].as_array().into_iter().flatten().filter(|p| format!("{} {}", texto(&p["name"]), texto(&p["description"])).to_lowercase().contains(&q)).collect();
    hay.sort_by_key(|p| -usos(p));
    let mut vistos = std::collections::HashSet::new();
    hay.retain(|p| vistos.insert(texto(&p["name"])));
    Ok(json!({"plugins": hay.iter().take(24).map(|p| json!({"id": p["pluginId"], "nombre": p["name"], "texto": texto(&p["description"]), "usos": usos(p)})).collect::<Vec<_>>()}))
}

pub fn puesto(datos: &str) -> Result<Value, String> {
    let mcp: Vec<Value> = crate::lee_json(&format!("{}/.claude.json", casa()))
        .and_then(|v| v["mcpServers"].as_object().cloned())
        .unwrap_or_default()
        .iter()
        .map(|(n, v)| json!({"nombre": n, "url": v.get("url").cloned().unwrap_or_else(|| json!("programa local"))}))
        .collect();
    let propios: Vec<String> = plugins(datos)?["installed"].as_array().into_iter().flatten().map(|p| texto(&p["id"])).filter(|i| !i.ends_with("@builtin")).collect();
    let mut nombres: Vec<String> = std::fs::read_dir(skills()).into_iter().flatten().flatten().filter(|d| d.path().join("SKILL.md").is_file()).map(|d| d.file_name().to_string_lossy().into_owned()).collect();
    nombres.sort();
    Ok(json!({"plugins": propios, "mcp": mcp, "skills": nombres}))
}

pub fn haz(datos: &str, accion: &str, d: &Value) -> Result<Value, String> {
    let _c = CAMBIOS.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let io = |_: std::io::Error| "No se pudo hacer.".to_string();
    match accion {
        "plugin" => drop(claude(datos, &["plugin", "install", &exige(PLUGIN, &d["id"], "Plugin no válido.")?, "--scope", "user"])?),
        "quita-plugin" => drop(claude(datos, &["plugin", "uninstall", &exige(PLUGIN, &d["id"], "Plugin no válido.")?, "--scope", "user"])?),
        "catalogo" => drop(claude(datos, &["plugin", "marketplace", "add", &exige(REPO, &d["repo"], "Escríbelo como usuario/repositorio.")?])?),
        "mcp" => {
            let nombre = exige(NOMBRE, &d["nombre"], "Nombre: minúsculas, números y guiones.")?;
            let url = exige(URL, &d["url"], "La dirección debe empezar por https://")?;
            let via = if url.trim_end_matches('/').ends_with("/sse") { "sse" } else { "http" };
            let mut args = vec!["mcp", "add", "--scope", "user", "--transport", via, &nombre, &url];
            let clave = texto(&d["clave"]).trim().to_string();
            let cabecera = format!("Authorization: Bearer {clave}");
            if !clave.is_empty() {
                if clave.len() > 500 || !clave.bytes().all(|b| (0x21..=0x7e).contains(&b)) {
                    return Err("La clave tiene caracteres no válidos.".into());
                }
                args.extend(["--header", &cabecera]);
            }
            claude(datos, &args)?;
        }
        "quita-mcp" => drop(claude(datos, &["mcp", "remove", "--scope", "user", &exige(NOMBRE, &d["nombre"], "Conector no válido.")?])?),
        "skill" => {
            let nombre = exige(NOMBRE, &d["nombre"], "Nombre: minúsculas, números y guiones.")?;
            let para = corta(&unido(&texto(&d["para"])), 300);
            let pasos = corta(texto(&d["pasos"]).trim(), 20000);
            if para.is_empty() || pasos.is_empty() {
                return Err("Falta decir para qué sirve y las instrucciones.".into());
            }
            let carpeta = skills().join(&nombre);
            if carpeta.exists() {
                return Err("Ya existe una skill con ese nombre.".into());
            }
            std::fs::create_dir_all(&carpeta).map_err(io)?;
            std::fs::write(carpeta.join("SKILL.md"), format!("---\nname: {nombre}\ndescription: {}\n---\n\n{pasos}\n", json!(para))).map_err(io)?;
        }
        "quita-skill" => {
            let carpeta = skills().join(exige(NOMBRE, &d["nombre"], "Skill no válida.")?);
            if carpeta.is_dir() && !carpeta.is_symlink() {
                std::fs::remove_dir_all(carpeta).map_err(io)?;
            }
        }
        _ => return Err("Acción desconocida.".into()),
    }
    olvida();
    puesto(datos)
}

/// Los archivos de una skill dentro de un zip, y el nombre de la carpeta que los contiene.
fn abre_zip(datos: &[u8]) -> Result<(Vec<(String, Vec<u8>)>, String), String> {
    let no = |_| "No se pudo abrir el zip.".to_string();
    let mut z = zip::ZipArchive::new(std::io::Cursor::new(datos)).map_err(no)?;
    let mut nombres = Vec::new();
    let mut total = 0;
    for i in 0..z.len() {
        let f = z.by_index_raw(i).map_err(no)?;
        if !f.is_dir() && !f.name().starts_with("__MACOSX/") {
            total += f.size();
            nombres.push((i, f.name().to_string()));
        }
    }
    let grande = "El zip es demasiado grande (máximo 300 archivos y 20 MB).";
    if nombres.len() > 300 || total > 20_000_000 {
        return Err(grande.into());
    }
    let raiz = nombres.iter().filter(|n| n.1.rsplit('/').next() == Some("SKILL.md")).map(|n| n.1[..n.1.len() - 8].to_string()).min_by_key(|r| r.chars().count()).ok_or("El zip no contiene ningún SKILL.md.")?;
    let mut ficheros = Vec::new();
    let mut queda: u64 = 20_000_000; // lo declarado puede mentir
    for (i, nombre) in nombres {
        let Some(relativo) = nombre.strip_prefix(&raiz) else { continue };
        if relativo.split('/').any(|p| p.is_empty() || p == "." || p == ".." || p.contains('\\') || p.contains('\0')) {
            return Err("El zip trae rutas no válidas.".into());
        }
        let mut v = Vec::new();
        z.by_index(i).map_err(no)?.take(queda + 1).read_to_end(&mut v).map_err(|_| "No se pudo abrir el zip.")?;
        queda = queda.checked_sub(v.len() as u64).ok_or(grande)?;
        ficheros.push((relativo.to_string(), v));
    }
    let de = raiz.trim_end_matches('/').rsplit('/').next().unwrap_or("").to_string();
    Ok((ficheros, de))
}

/// Instala una skill desde un .md o un .zip. No ejecuta nada ni marca archivos como ejecutables.
pub fn sube(datos_dir: &str, archivo: &str, datos: &[u8]) -> Result<Value, String> {
    let _c = CAMBIOS.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
    let archivo = archivo.replace('\\', "/");
    let archivo = archivo.rsplit('/').next().unwrap_or("");
    let (mut base, ext) = match archivo.rsplit_once('.') {
        Some((b, e)) if !b.is_empty() => (b.to_string(), e.to_lowercase()),
        _ => (archivo.to_string(), String::new()),
    };
    let mut ficheros = match ext.as_str() {
        "md" => vec![("SKILL.md".to_string(), datos.to_vec())],
        "zip" | "skill" => {
            let (f, de) = abre_zip(datos)?;
            if !de.is_empty() {
                base = de;
            }
            f
        }
        _ => return Err("Solo se aceptan archivos .md, .zip o .skill.".into()),
    };
    let principal = ficheros.iter().position(|f| f.0 == "SKILL.md").ok_or("El zip no contiene ningún SKILL.md.")?;
    let escrito = std::str::from_utf8(&ficheros[principal].1).map_err(|_| "SKILL.md no es un archivo de texto.")?.trim_start_matches('\u{feff}').to_string();
    let cabecera = Regex::new(r"(?s)^---\r?\n(.*?)\r?\n---").ok().and_then(|r| r.captures(&escrito).map(|c| c[1].to_string()));
    let propio = cabecera.as_ref().and_then(|c| Regex::new(r#"(?m)^name:\s*["']?([^"'\r\n]+)"#).ok()?.captures(c).map(|c| c[1].to_string()));
    let mut nombre = String::new();
    for c in propio.unwrap_or(base).to_lowercase().chars() {
        if c.is_ascii_lowercase() || c.is_ascii_digit() {
            nombre.push(c);
        } else if !nombre.ends_with('-') {
            nombre.push('-');
        }
    }
    let nombre = corta(nombre.trim_matches('-'), 48).trim_end_matches('-').to_string();
    if !vale(NOMBRE, &nombre) || nombre == "skill" {
        return Err("No pude sacar un nombre: renombra el archivo, por ejemplo mis-guiones.md.".into());
    }
    if cabecera.is_none() {
        let primera = escrito.lines().map(|l| l.trim_matches(|c| c == '#' || c == ' ').trim()).find(|l| !l.is_empty()).unwrap_or(&nombre).to_string();
        ficheros[principal].1 = format!("---\nname: {nombre}\ndescription: {}\n---\n\n{escrito}", json!(corta(&primera, 200))).into_bytes();
    }
    let carpeta = skills().join(&nombre);
    if carpeta.exists() {
        return Err(format!("Ya existe la skill «{nombre}». Quítala primero."));
    }
    for (ruta, contenido) in ficheros {
        let destino = carpeta.join(ruta);
        let hecho = destino.parent().map_or(Ok(()), std::fs::create_dir_all).and_then(|()| std::fs::write(&destino, contenido));
        hecho.map_err(|_| "No se pudo instalar el archivo.")?;
    }
    let mut r = puesto(datos_dir)?;
    r["nueva"] = json!(nombre);
    Ok(r)
}
