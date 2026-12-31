//! Subida de adjuntos: copia de `adjuntos.guarda`. Lo que Claude ve de cada archivo lo sigue preparando Python.
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::os::unix::fs::DirBuilderExt;

const MAXIMO: u64 = 200_000_000;
const LIBRE: u64 = 8_000_000_000; // no hay tope de archivos: solo se deja sitio libre en el disco

/// El valor de una clave en la consulta, como lo entiende `parse_qs`.
pub fn del_query(consulta: &str, clave: &str) -> String {
    let crudo = consulta.split('&').filter_map(|p| p.split_once('=')).find(|(k, v)| *k == clave && !v.is_empty()).map_or("", |(_, v)| v);
    let b = crudo.as_bytes();
    let (mut v, mut i) = (Vec::with_capacity(b.len()), 0);
    while i < b.len() {
        let hex = |x: u8| (x as char).to_digit(16);
        match b[i] {
            b'%' if i + 2 < b.len() && hex(b[i + 1]).is_some() && hex(b[i + 2]).is_some() => {
                v.push((hex(b[i + 1]).unwrap_or(0) * 16 + hex(b[i + 2]).unwrap_or(0)) as u8);
                i += 3;
                continue;
            }
            b'+' => v.push(b' '),
            c => v.push(c),
        }
        i += 1;
    }
    String::from_utf8_lossy(&v).into_owned()
}

fn limpio(nombre: &str) -> String {
    let base = nombre.rsplit('/').next().unwrap_or("");
    let n: String = base.chars().map(|c| if c.is_alphanumeric() || "_.- ".contains(c) { c } else { '_' }).collect();
    let n = n.trim_matches(|c| c == ' ' || c == '.');
    if n.is_empty() {
        return "archivo".to_string();
    }
    n.chars().skip(n.chars().count().saturating_sub(80)).collect()
}

fn libre(carpeta: &str) -> std::io::Result<u64> {
    let r = std::process::Command::new("/usr/bin/stat").args(["-f", "-c", "%a %S", carpeta]).output()?;
    let t = String::from_utf8_lossy(&r.stdout);
    let mut n = t.split_whitespace().filter_map(|x| x.parse::<u64>().ok());
    match (n.next(), n.next()) {
        (Some(bloques), Some(tamano)) => Ok(bloques * tamano),
        _ => Err(std::io::Error::other("stat")),
    }
}

pub fn identificador() -> std::io::Result<String> {
    let mut b = [0u8; 16];
    std::fs::File::open("/dev/urandom")?.read_exact(&mut b)?;
    b[6] = b[6] & 0x0f | 0x40;
    b[8] = b[8] & 0x3f | 0x80;
    Ok(b.iter().map(|x| format!("{x:02x}")).collect())
}

fn intenta(datos: &str, nombre: &str, origen: &mut dyn Read, largo: u64) -> std::io::Result<Value> {
    let carpeta = format!("{datos}/adjuntos");
    std::fs::DirBuilder::new().recursive(true).mode(0o700).create(&carpeta)?;
    if libre(&carpeta)?.saturating_sub(largo) < LIBRE {
        // se lee lo que viene antes de contestar: si no, el navegador ve un corte en vez del aviso
        std::io::copy(&mut origen.take(largo), &mut std::io::sink())?;
        return Ok(json!({"error": "Queda poco espacio en la VPS para adjuntos."}));
    }
    let (id, nombre) = (identificador()?, limpio(nombre));
    let dir = format!("{carpeta}/{id}");
    std::fs::DirBuilder::new().mode(0o700).create(&dir)?;
    let mut f = std::fs::File::create(format!("{dir}/{nombre}"))?;
    let mut trozo = vec![0u8; 1 << 16];
    let mut falta = largo;
    while falta > 0 {
        let tope = trozo.len().min(falta as usize);
        let n = origen.read(&mut trozo[..tope]).unwrap_or(0);
        if n == 0 {
            std::fs::remove_dir_all(&dir)?;
            return Ok(json!({"error": "La subida se cortó."}));
        }
        f.write_all(&trozo[..n])?;
        falta -= n as u64;
    }
    Ok(json!({"id": id, "nombre": nombre}))
}

pub fn guarda(datos: &str, nombre: &str, origen: &mut dyn Read, largo: u64) -> Value {
    if largo == 0 || largo > MAXIMO {
        return json!({"error": "El archivo pasa de 200 MB."});
    }
    intenta(datos, nombre, origen, largo).unwrap_or_else(|_| json!({"error": "No se pudo guardar el archivo."}))
}

/// (camino, nombre) de un adjunto ya subido.
pub fn ruta(datos: &str, id: &str) -> Result<(String, String), String> {
    if !(id.len() == 32 && id.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))) {
        return Err("Adjunto no válido.".into());
    }
    let carpeta = format!("{datos}/adjuntos/{id}");
    let nombre = std::fs::read_dir(&carpeta).ok().and_then(|mut d| d.next()?.ok()).map(|e| e.file_name().to_string_lossy().into_owned()).ok_or("Ese adjunto ya no existe.")?;
    Ok((format!("{carpeta}/{nombre}"), nombre))
}
