//! Fechas sin dependencias. La hora de la app es la de Ciudad de México, que desde octubre de 2022 es UTC−6 fijo.
use std::time::{SystemTime, UNIX_EPOCH};

const DESFASE: i64 = -6 * 3600;

/// Días desde el 1 de enero de 1970.
pub type Dia = i64;

pub fn dia(a: i64, m: i64, d: i64) -> Dia {
    let a = a - i64::from(m <= 2);
    let era = a.div_euclid(400);
    let ya = a - era * 400;
    let dy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    era * 146097 + ya * 365 + ya / 4 - ya / 100 + dy - 719468
}

pub fn civil(z: Dia) -> (i64, i64, i64) {
    let z = z + 719468;
    let era = z.div_euclid(146097);
    let de = z - era * 146097;
    let ya = (de - de / 1460 + de / 36524 - de / 146096) / 365;
    let dy = de - (365 * ya + ya / 4 - ya / 100);
    let mp = (5 * dy + 2) / 153;
    let d = dy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (ya + era * 400 + i64::from(m <= 2), m, d)
}

pub fn iso(z: Dia) -> String {
    let (a, m, d) = civil(z);
    format!("{a:04}-{m:02}-{d:02}")
}

/// Solo `AAAA-MM-DD` de un día que exista.
pub fn de_iso(s: &str) -> Option<Dia> {
    if s.len() != 10 || !s.is_ascii() {
        return None;
    }
    let z = dia(s[0..4].parse().ok()?, s[5..7].parse().ok()?, s[8..10].parse().ok()?);
    (iso(z) == s).then_some(z)
}

/// Lunes = 0.
pub fn semana(z: Dia) -> i64 {
    (z + 3).rem_euclid(7)
}

/// (día de hoy, hora "HH:MM").
pub fn ahora() -> (Dia, String) {
    let s = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs() as i64).unwrap_or(0) + DESFASE;
    let resto = s.rem_euclid(86400);
    (s.div_euclid(86400), format!("{:02}:{:02}", resto / 3600, resto % 3600 / 60))
}
