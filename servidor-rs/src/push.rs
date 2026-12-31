//! Avisos al teléfono (Web Push): cifrado RFC 8291 (`aes128gcm`) y firma VAPID (RFC 8292).
use crate::agenda::{base64, base64_url};
use crate::pasos::ahora;
use crate::red::{self, Error};
use aes_gcm::aead::Aead;
use aes_gcm::{Aes128Gcm, KeyInit, Nonce};
use hkdf::Hkdf;
use p256::ecdsa::signature::Signer;
use p256::ecdsa::{Signature, SigningKey};
use p256::elliptic_curve::sec1::ToEncodedPoint;
use p256::pkcs8::{DecodePrivateKey, EncodePrivateKey, LineEnding};
use p256::{PublicKey, SecretKey};
use serde_json::{json, Value};
use sha2::Sha256;
use std::io::{Read, Write};
use std::os::unix::fs::OpenOptionsExt;

const CONTACTO: &str = "https://tu-servidor.example.com";

fn azar<const N: usize>() -> Option<[u8; N]> {
    let mut b = [0; N];
    std::fs::File::open("/dev/urandom").ok()?.read_exact(&mut b).ok()?;
    Some(b)
}

fn llave_nueva() -> Option<SecretKey> {
    loop {
        if let Ok(k) = SecretKey::from_slice(&azar::<32>()?) {
            return Some(k);
        }
    }
}

fn punto(k: &PublicKey) -> Vec<u8> {
    k.to_encoded_point(false).as_bytes().to_vec()
}

/// La llave del servidor; se crea la primera vez y no vuelve a cambiar (los teléfonos se suscriben con ella).
pub fn vapid(carpeta: &str) -> Option<SecretKey> {
    let ruta = format!("{carpeta}/vapid.pem");
    if !std::path::Path::new(&ruta).exists() {
        let pem = llave_nueva()?.to_pkcs8_pem(LineEnding::LF).ok()?;
        if let Ok(mut f) = std::fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&ruta) {
            f.write_all(pem.as_bytes()).ok()?;
        }
    }
    SecretKey::from_pkcs8_pem(&std::fs::read_to_string(ruta).ok()?).ok()
}

pub fn llave_publica(carpeta: &str) -> Option<String> {
    Some(base64_url(&punto(&vapid(carpeta)?.public_key())))
}

fn expande(hk: &Hkdf<Sha256>, info: &[u8], n: usize) -> Option<Vec<u8>> {
    let mut v = vec![0; n];
    hk.expand(info, &mut v).ok()?;
    Some(v)
}

/// El mensaje cifrado que solo ese teléfono puede abrir.
fn cifra(p256dh: &str, auth: &str, datos: &[u8]) -> Option<Vec<u8>> {
    let abajo = |t: &str| base64(&t.replace('-', "+").replace('_', "/"));
    let (suyo, auth) = (abajo(p256dh)?, abajo(auth)?);
    let suya = PublicKey::from_sec1_bytes(&suyo).ok()?;
    let mia = llave_nueva()?;
    let mia_publica = punto(&mia.public_key());
    let comun = p256::ecdh::diffie_hellman(mia.to_nonzero_scalar(), suya.as_affine());
    let info = [b"WebPush: info\0".as_slice(), &suyo, &mia_publica].concat();
    let ikm = expande(&Hkdf::<Sha256>::new(Some(&auth), comun.raw_secret_bytes()), &info, 32)?;
    let sal = azar::<16>()?;
    let hk = Hkdf::<Sha256>::new(Some(&sal), &ikm);
    let clave = expande(&hk, b"Content-Encoding: aes128gcm\0", 16)?;
    let nonce = expande(&hk, b"Content-Encoding: nonce\0", 12)?;
    let claro = [datos, &[2]].concat(); // 2 = último (y único) registro
    let nonce: [u8; 12] = nonce.try_into().ok()?;
    let cifrado = Aes128Gcm::new_from_slice(&clave).ok()?.encrypt(&Nonce::from(nonce), claro.as_slice()).ok()?;
    Some([&sal[..], &4096u32.to_be_bytes(), &[mia_publica.len() as u8], &mia_publica, &cifrado].concat())
}

/// La cabecera `Authorization` para el servicio de ese teléfono.
fn firma(llave: &SecretKey, destino: &str) -> Option<String> {
    let resto = destino.strip_prefix("https://")?;
    let aud = format!("https://{}", resto.split('/').next()?);
    let parte = |v: Value| base64_url(v.to_string().as_bytes());
    let cuerpo = format!("{}.{}", parte(json!({"typ": "JWT", "alg": "ES256"})), parte(json!({"aud": aud, "exp": ahora() as i64 + 43200, "sub": CONTACTO})));
    let s: Signature = SigningKey::from(llave).sign(cuerpo.as_bytes());
    Some(format!("vapid t={cuerpo}.{}, k={}", base64_url(&s.to_bytes()), base64_url(&punto(&llave.public_key()))))
}

pub enum Envio {
    Bien,
    /// El teléfono ya no existe: hay que olvidarlo.
    Muerto,
    Fallo,
}

pub fn envia(llave: &SecretKey, telefono: &Value, datos: &[u8]) -> Envio {
    let hecho = (|| {
        let url = telefono["endpoint"].as_str()?;
        let cuerpo = cifra(telefono["keys"]["p256dh"].as_str()?, telefono["keys"]["auth"].as_str()?, datos)?;
        let auth = firma(llave, url)?;
        let cab = [("Authorization", auth.as_str()), ("Content-Encoding", "aes128gcm"), ("Content-Type", "application/octet-stream"), ("TTL", "86400")];
        Some(red::pide(url, &cab, Some(&cuerpo), 15, 0))
    })();
    match hecho {
        Some(Ok(_)) => Envio::Bien,
        Some(Err(Error::Codigo(404 | 410))) => Envio::Muerto,
        _ => Envio::Fallo,
    }
}

#[cfg(test)]
mod pruebas {
    /// Deja un mensaje cifrado y firmado para que `prueba_push.py` lo abra con la biblioteca de Python.
    #[test]
    fn para_python() {
        let Ok(carpeta) = std::env::var("STZ_PRUEBA_PUSH") else { return };
        let lee = |n: &str| std::fs::read_to_string(format!("{carpeta}/{n}")).unwrap();
        let cuerpo = super::cifra(&lee("p256dh"), &lee("auth"), lee("mensaje").as_bytes()).unwrap();
        std::fs::write(format!("{carpeta}/cifrado"), cuerpo).unwrap();
        let k = super::vapid(&carpeta).unwrap();
        std::fs::write(format!("{carpeta}/firma"), super::firma(&k, "https://web.push.apple.com/abc").unwrap()).unwrap();
    }
}
