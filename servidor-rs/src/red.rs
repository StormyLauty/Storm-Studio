//! Peticiones a internet.
use serde_json::Value;
use std::time::Duration;
use ureq::Agent;

pub const NAVEGADOR: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36";

pub enum Error {
    /// El servidor contestó con este código.
    Codigo(u16),
    Red,
}

fn agente(segundos: u64, saltos: u32) -> Agent {
    Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(segundos)))
        .http_status_as_error(false)
        .max_redirects(saltos)
        .max_redirects_will_error(false)
        .build()
        .into()
}

/// GET si no hay cuerpo, POST si lo hay. Sin `saltos` no sigue redirecciones (una llevaría las claves a otro sitio).
pub fn pide(url: &str, cabeceras: &[(&str, &str)], cuerpo: Option<&[u8]>, segundos: u64, saltos: u32) -> Result<Vec<u8>, Error> {
    let a = agente(segundos, saltos);
    let r = match cuerpo {
        None => {
            let mut p = a.get(url);
            for (k, v) in cabeceras {
                p = p.header(*k, *v);
            }
            p.call()
        }
        Some(c) => {
            let mut p = a.post(url);
            for (k, v) in cabeceras {
                p = p.header(*k, *v);
            }
            p.send(c)
        }
    };
    let mut r = r.map_err(|_| Error::Red)?;
    let codigo = r.status().as_u16();
    if !(200..300).contains(&codigo) {
        return Err(Error::Codigo(codigo));
    }
    r.body_mut().with_config().limit(8_000_000).read_to_vec().map_err(|_| Error::Red)
}

pub fn json(url: &str, cabeceras: &[(&str, &str)], cuerpo: Option<&[u8]>, segundos: u64) -> Result<Value, Error> {
    serde_json::from_slice(&pide(url, cabeceras, cuerpo, segundos, 5)?).map_err(|_| Error::Red)
}

pub fn codifica(t: &str) -> String {
    t.bytes().map(|b| if b.is_ascii_alphanumeric() || b"_.-~".contains(&b) { (b as char).to_string() } else if b == b' ' { "+".into() } else { format!("%{b:02X}") }).collect()
}

pub fn formulario(campos: &[(&str, &str)]) -> String {
    campos.iter().map(|(k, v)| format!("{}={}", codifica(k), codifica(v))).collect::<Vec<_>>().join("&")
}
