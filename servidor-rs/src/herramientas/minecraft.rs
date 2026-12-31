//! Constructor de Minecraft: escribe build.py, lo corre en una caja aislada y entrega el .schem.
//!
//! El código de Claude corre con bwrap: sin internet y viendo solo /usr, la skill (solo lectura) y la carpeta de su obra.
//! Fuera de la caja nunca se siguen enlaces: lo que la obra deje ahí no puede apuntar a archivos del servidor.
use super::{Juego, Resultado, Salida};
use regex::Regex;
use serde_json::{json, Map, Value};
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::os::unix::process::CommandExt;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const CASA: &str = "/opt/stormz-mc";
const O_NONBLOCK: i32 = 0o4000;
const ESCRIBIBLE: [&str; 4] = [".py", ".md", ".json", ".txt"];
const ENTREGABLE: [&str; 5] = [".schem", ".png", ".py", ".md", ".zip"];
const ADJUNTOS: [&str; 6] = [".schem", ".obj", ".mtl", ".png", ".jpg", ".jpeg"];

pub struct Minecraft {
    datos: String,
    chat: String,
}

fn nombre_valido(a: &str) -> bool {
    Regex::new(r"^[A-Za-z0-9_][A-Za-z0-9_.\- ]{0,70}$").expect("fija").is_match(a)
}

fn termina(a: &str, tipos: &[&str]) -> bool {
    let a = a.to_lowercase();
    tipos.iter().any(|t| a.ends_with(t))
}

fn ruta(d: &str, archivo: &str, tipos: &[&str]) -> Result<String, String> {
    if !nombre_valido(archivo) || (!tipos.is_empty() && !termina(archivo, tipos)) {
        return Err(format!("Nombre de archivo no permitido: {archivo}"));
    }
    Ok(format!("{d}/{archivo}"))
}

fn lee(camino: &str, tope: u64) -> Result<Vec<u8>, String> {
    let nombre = camino.rsplit('/').next().unwrap_or("");
    let f = std::fs::OpenOptions::new().read(true).custom_flags(crate::O_NOFOLLOW | O_NONBLOCK).open(camino).map_err(|_| format!("No existe {nombre}."))?;
    const NO: &str = "Ese archivo no se puede abrir.";
    let m = f.metadata().map_err(|_| NO)?;
    if !m.is_file() || m.len() > tope {
        return Err(NO.into());
    }
    let mut v = Vec::new();
    f.take(tope).read_to_end(&mut v).map_err(|_| NO)?;
    Ok(v)
}

fn escribe(camino: &str, datos: &[u8]) -> Result<(), String> {
    let mal = || format!("No se pudo escribir {}.", camino.rsplit('/').next().unwrap_or(""));
    let mut f = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o600).custom_flags(crate::O_NOFOLLOW | O_NONBLOCK).open(camino).map_err(|_| mal())?;
    f.write_all(datos).map_err(|_| mal())
}

fn crea_carpeta(d: &str) -> Result<(), String> {
    std::fs::DirBuilder::new().recursive(true).mode(0o700).create(d).map_err(|_| "No se pudo crear la carpeta.".into())
}

fn lista(d: &str) -> String {
    let mut l: Vec<(String, u64)> = std::fs::read_dir(d)
        .map(|l| l.flatten().filter_map(|x| x.metadata().ok().filter(std::fs::Metadata::is_file).map(|m| (x.file_name().to_string_lossy().into_owned(), m.len()))).collect())
        .unwrap_or_default();
    l.sort();
    Value::Object(l.into_iter().map(|(n, p)| (n, json!(p))).collect::<Map<_, _>>()).to_string()
}

/// Corre el script dentro del encierro. Devuelve (salió bien, lo que imprimió).
fn caja(d: &str, script: &str) -> Result<(bool, String), String> {
    let mal = |_| "No se pudo abrir la caja de pruebas.".to_string();
    let skill = "/casa/.claude/skills/minecraft-builder";
    let (venv, origen, camino, python) = (format!("{CASA}/venv"), format!("{CASA}/skill"), format!("{skill}/scripts:/obra"), format!("{CASA}/venv/bin/python"));
    let mut c = Command::new("/usr/bin/bwrap");
    c.args(["--unshare-all", "--die-with-parent", "--new-session", "--clearenv"])
        .args(["--ro-bind", "/usr", "/usr", "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64", "--symlink", "usr/bin", "/bin"])
        .args(["--ro-bind", &venv, &venv, "--ro-bind", &origen, skill, "--bind", d, "/obra"])
        .args(["--proc", "/proc", "--dev", "/dev", "--size", "200000000", "--tmpfs", "/tmp", "--chdir", "/obra"])
        .args(["--setenv", "HOME", "/casa", "--setenv", "OPENBLAS_NUM_THREADS", "1", "--setenv", "PYTHONDONTWRITEBYTECODE", "1"])
        .args(["--setenv", "PYTHONPATH", &camino, "--setenv", "LANG", "C.UTF-8"])
        .args(["/usr/bin/nice", "-n", "10", "/usr/bin/prlimit", "--as=1600000000", "--fsize=100000000", "--cpu=600", &python, script]);
    let (mut entra, sale) = std::io::pipe().map_err(mal)?;
    c.stdin(Stdio::null()).stdout(sale.try_clone().map_err(mal)?).stderr(sale).process_group(0);
    let mut p = c.spawn().map_err(mal)?;
    drop(c); // suelta la otra punta del tubo para que la lectura termine
    let lee = std::thread::spawn(move || {
        // se guarda el principio y el final: un script que imprime sin parar no puede llenar la memoria
        let (mut v, mut t) = (Vec::new(), [0u8; 8192]);
        while let Ok(n @ 1..) = entra.read(&mut t) {
            v.extend_from_slice(&t[..n]);
            if v.len() > 200_000 {
                v.drain(20_000..v.len() - 40_000);
            }
        }
        v
    });
    let limite = Instant::now() + Duration::from_secs(420);
    let (bien, lento) = loop {
        match p.try_wait().map_err(mal)? {
            Some(fin) => break (fin.success(), false),
            None if Instant::now() < limite => std::thread::sleep(Duration::from_millis(100)),
            None => {
                let _ = p.kill();
                let _ = p.wait();
                break (false, true);
            }
        }
    };
    let mut salida = lee.join().unwrap_or_default();
    if lento {
        salida.extend_from_slice(b"\nSe paso de 7 minutos: hazla por partes o mas pequena.");
    }
    let texto: Vec<char> = String::from_utf8_lossy(&salida).chars().collect();
    let texto = if texto.len() > 6500 {
        format!("{}\n…\n{}", texto[..1500].iter().collect::<String>(), texto[texto.len() - 5000..].iter().collect::<String>())
    } else {
        texto.into_iter().collect()
    };
    Ok((bien, texto))
}

impl Minecraft {
    pub fn nuevo(chat: &str) -> Self {
        let chat = if chat.len() == 36 && chat.bytes().all(|b| b == b'-' || b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) { chat } else { "sin-chat" };
        Minecraft { datos: crate::entorno("STZ_MC", "/var/lib/stormz-chat"), chat: chat.into() }
    }

    fn obra(&self, nombre: &str) -> Result<String, String> {
        if !Regex::new(r"^[a-z0-9_\-]{1,40}$").expect("fija").is_match(nombre) {
            return Err("El nombre de la obra va en minúsculas, sin espacios.".into());
        }
        let d = format!("{}/minecraft/{}/{nombre}", self.datos, self.chat);
        crea_carpeta(&d)?;
        Ok(d)
    }

    fn entrega(&self, d: &str, obra: &str, archivos: &[String]) -> Result<String, String> {
        let huella = Sha256::digest(format!("{}/{obra}", self.chat).as_bytes());
        let ident: String = huella[..6].iter().map(|b| format!("{b:02x}")).collect();
        let destino = format!("{}/construido/{ident}", self.datos);
        crea_carpeta(&destino)?;
        let mut enlaces = Vec::new();
        for a in archivos.iter().take(12) {
            let origen = ruta(d, a, &ENTREGABLE)?;
            let seguro = a.replace(' ', "-");
            escribe(&format!("{destino}/{seguro}"), &lee(&origen, 80_000_000)?)?;
            let foto = if seguro.ends_with(".png") { "!" } else { "" };
            enlaces.push(format!("{foto}[{seguro}](construido/{ident}/{seguro})"));
        }
        Ok(format!("Pega estas líneas tal cual en tu respuesta (cada una en su renglón); el usuario verá las fotos y podrá descargar:\n{}", enlaces.join("\n")))
    }

    /// Copia a la obra un archivo que el usuario adjuntó (referencia .schem, modelo .obj o imagen).
    fn trae(&self, d: &str, nombre: &str) -> Result<String, String> {
        const NO: &str = "No encuentro ese adjunto (.schem, .obj, .mtl o imagen).";
        if !nombre_valido(nombre) || !termina(nombre, &ADJUNTOS) {
            return Err(NO.into());
        }
        let mas_nuevo = std::fs::read_dir(format!("{}/adjuntos", self.datos))
            .map_err(|_| NO)?
            .flatten()
            .filter_map(|c| {
                let p = c.path().join(nombre);
                let m = std::fs::metadata(&p).ok().filter(std::fs::Metadata::is_file)?;
                Some((m.modified().ok()?, p))
            })
            .max()
            .ok_or(NO)?;
        escribe(&format!("{d}/{nombre}"), &lee(&mas_nuevo.1.to_string_lossy(), 100_000_000)?)?;
        Ok(format!("Copiado a la obra como {nombre}."))
    }
}

impl Juego for Minecraft {
    fn nombre(&self) -> &'static str {
        "minecraft"
    }

    fn lista(&self) -> Value {
        let cadena = json!({"type": "string"});
        let h = |nombre: &str, que: &str, campos: Value, obligatorias: &[&str]| {
            let mut p = json!({"obra": {"type": "string", "description": "Nombre corto de la obra, p. ej. isla_pirata"}});
            for (k, v) in campos.as_object().expect("fijo") {
                p[k] = v.clone();
            }
            let mut pide = vec!["obra"];
            pide.extend(obligatorias);
            json!({"name": nombre, "description": que, "inputSchema": {"type": "object", "properties": p, "required": pide}})
        };
        json!([
            h("escribir", "Crea o reemplaza un archivo de la obra (plano.md, build.py, zonas .py).", json!({"archivo": cadena, "contenido": cadena}), &["archivo", "contenido"]),
            h("cambiar", "Cambia un trozo exacto (que aparezca una sola vez) de un archivo de la obra.", json!({"archivo": cadena, "viejo": cadena, "nuevo": cadena}), &["archivo", "viejo", "nuevo"]),
            h("leer", "Lee un archivo de texto de la obra. Sin archivo, lista lo que hay.", json!({"archivo": cadena}), &[]),
            h("construir", "Ejecuta un script de la obra (normalmente build.py) con mc y kit disponibles. Sin internet. Máximo 7 minutos.", json!({"script": cadena}), &[]),
            h("ver", "Te enseña una imagen de la obra (una vista previa que generaste) para criticarla.", json!({"imagen": cadena}), &["imagen"]),
            h("traer", "Copia a la obra un archivo que el usuario adjuntó: .schem de referencia, .obj o imagen.", json!({"nombre": cadena}), &["nombre"]),
            h("entregar", "Publica para el usuario el .schem y las vistas previas. Devuelve las líneas que debes poner en tu respuesta.",
              json!({"archivos": {"type": "array", "items": cadena}}), &["archivos"]),
        ])
    }

    fn usa(&self, nombre: &str, a: &Value) -> Resultado {
        let obra = a["obra"].as_str().unwrap_or("");
        let d = self.obra(obra)?;
        let campo = |k: &str| a[k].as_str().unwrap_or("");
        let texto = match nombre {
            "escribir" => {
                let t = campo("contenido");
                if t.chars().count() > 200_000 {
                    return Err("Archivo demasiado grande: pártelo en zonas.".into());
                }
                escribe(&ruta(&d, campo("archivo"), &ESCRIBIBLE)?, t.as_bytes())?;
                "Guardado.".into()
            }
            "cambiar" => {
                let c = ruta(&d, campo("archivo"), &ESCRIBIBLE)?;
                let t = String::from_utf8_lossy(&lee(&c, 20_000_000)?).into_owned();
                let viejo = campo("viejo");
                let veces = if viejo.is_empty() { 0 } else { t.matches(viejo).count() };
                if veces != 1 {
                    return Err(format!("El texto a cambiar aparece {veces} veces; debe aparecer una."));
                }
                escribe(&c, t.replace(viejo, campo("nuevo")).as_bytes())?;
                "Cambiado.".into()
            }
            "leer" if campo("archivo").is_empty() => lista(&d),
            "leer" => String::from_utf8_lossy(&lee(&ruta(&d, campo("archivo"), &[])?, 20_000_000)?).chars().take(30000).collect(),
            "construir" => {
                let script = if campo("script").is_empty() { "build.py" } else { campo("script") };
                lee(&ruta(&d, script, &[".py"])?, 20_000_000)?;
                let (bien, salida) = caja(&d, script)?;
                format!("{}.\n{salida}\nArchivos: {}", if bien { "Terminó bien" } else { "FALLÓ" }, lista(&d))
            }
            "ver" => {
                let c = ruta(&d, campo("imagen"), &[".png", ".jpg", ".jpeg"])?;
                let mut b = crate::agenda::base64_url(&lee(&c, 4_000_000)?).replace('-', "+").replace('_', "/");
                while b.len() % 4 != 0 {
                    b.push('=');
                }
                return Ok(Salida::Imagen(b, if c.to_lowercase().ends_with(".png") { "image/png" } else { "image/jpeg" }));
            }
            "traer" => self.trae(&d, campo("nombre"))?,
            "entregar" => {
                let l: Vec<String> = a["archivos"].as_array().map_or_else(Vec::new, |l| l.iter().filter_map(|x| x.as_str().map(str::to_string)).collect());
                self.entrega(&d, obra, &l)?
            }
            _ => return Err("No existe esa herramienta.".into()),
        };
        Ok(Salida::Texto(texto))
    }
}
