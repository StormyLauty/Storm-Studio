//! Cosas que usan varios módulos.
use serde_json::Value;
use std::io::{Read, Write};
use std::os::unix::fs::OpenOptionsExt;
use std::process::{Command, Stdio};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

/// Un solo escritor a la vez de los archivos sin candado propio (categorías, secciones, agentes, ofertas).
static ARCHIVOS: Mutex<()> = Mutex::new(());

pub fn candado() -> MutexGuard<'static, ()> {
    ARCHIVOS.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

pub fn lee(carpeta: &str, nombre: &str, defecto: Value) -> Value {
    crate::lee_json(&format!("{carpeta}/{nombre}")).unwrap_or(defecto)
}

/// Escritura completa o ninguna.
pub fn escribe(carpeta: &str, nombre: &str, v: &Value) -> std::io::Result<()> {
    let tmp = format!("{carpeta}/{nombre}.tmp");
    let mut f = std::fs::OpenOptions::new().write(true).create(true).truncate(true).mode(0o644).open(&tmp)?;
    f.write_all(v.to_string().as_bytes())?;
    std::fs::rename(tmp, format!("{carpeta}/{nombre}"))
}

/// Como `escribe`, pero solo lo puede leer el servidor (claves y permisos).
pub fn privado(carpeta: &str, nombre: &str, v: &Value) -> std::io::Result<()> {
    let tmp = format!("{carpeta}/{nombre}.tmp");
    let _ = std::fs::remove_file(&tmp);
    let mut f = std::fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&tmp)?;
    f.write_all(v.to_string().as_bytes())?;
    std::fs::rename(tmp, format!("{carpeta}/{nombre}"))
}

/// Todos los espacios seguidos quedan en uno.
pub fn unido(t: &str) -> String {
    t.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Como `ejecuta`, pero la salida son bytes (una imagen).
pub fn ejecuta_bytes(mut orden: Command, plazo: u64) -> Option<Vec<u8>> {
    let mut p = orden.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
    let mut s = p.stdout.take()?;
    let lee = std::thread::spawn(move || {
        let mut v = Vec::new();
        let _ = s.read_to_end(&mut v);
        v
    });
    espera(&mut p, plazo)?;
    lee.join().ok()
}

fn espera(p: &mut std::process::Child, plazo: u64) -> Option<bool> {
    let limite = Instant::now() + Duration::from_secs(plazo);
    loop {
        match p.try_wait() {
            Ok(Some(fin)) => return Some(fin.success()),
            Ok(None) if Instant::now() < limite => std::thread::sleep(Duration::from_millis(50)),
            _ => {
                let _ = p.kill();
                let _ = p.wait();
                return None;
            }
        }
    }
}

/// Ejecuta sin shell y devuelve (salió bien, salida, errores). `None` si no arrancó o pasó del plazo.
pub fn ejecuta(mut orden: Command, entrada: &str, plazo: u64) -> Option<(bool, String, String)> {
    let mut p = orden.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().ok()?;
    let (mut e, s, r) = (p.stdin.take()?, p.stdout.take()?, p.stderr.take()?);
    let entrada = entrada.to_string();
    std::thread::spawn(move || {
        let _ = e.write_all(entrada.as_bytes());
    });
    let lee = |mut f: Box<dyn Read + Send>| {
        std::thread::spawn(move || {
            let mut v = Vec::new();
            let _ = f.read_to_end(&mut v);
            String::from_utf8_lossy(&v).into_owned()
        })
    };
    let (s, r) = (lee(Box::new(s)), lee(Box::new(r)));
    let bien = espera(&mut p, plazo)?;
    Some((bien, s.join().ok()?, r.join().ok()?))
}
