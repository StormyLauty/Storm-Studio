//! Saca lo que arma Rust para que `prueba_paridad.py` lo compare con lo que armaba Python.
use serde_json::{json, Value};

#[test]
fn para_python() {
    let Ok(dir) = std::env::var("STZ_PARIDAD") else { return };
    let casos: Value = serde_json::from_slice(&std::fs::read(format!("{dir}/casos.json")).unwrap()).unwrap();
    let s = crate::llamada::Sitio { datos: dir.clone(), web: format!("{dir}/web"), apps: format!("{dir}/apps"), chats: vec![format!("{dir}/chats"); 3] };
    let mut r = json!({});
    r["ordenes"] = casos["mensajes"].as_array().unwrap().iter().map(|d| match crate::llamada::mensaje(&s, d) {
        Ok(m) => match crate::llamada::orden(&s, &m) {
            Ok(o) => json!({"orden": o.partes, "carpeta": o.carpeta, "plazo": o.plazo, "visible": m.visible, "titulo": m.titulo, "texto": m.texto}),
            Err(e) => json!({"error": e}),
        },
        Err(e) => json!({"error": e}),
    }).collect();
    r["lineas"] = casos["adjuntos"].as_array().unwrap().iter().map(|a| {
        let ids: Vec<String> = a["ids"].as_array().unwrap().iter().map(|i| i.as_str().unwrap().to_string()).collect();
        let l = crate::llamada::linea(&s, a["ambito"].as_str().unwrap(), "u1", "mira", &ids).unwrap();
        serde_json::from_str::<Value>(&l).unwrap()
    }).collect();
    r["mapa"] = json!(crate::mapas::texto_md("Mi *chat*", casos["hilo"].as_array().unwrap()));
    r["citas"] = json!(crate::agenda::revisa(&dir));
    r["gym"] = json!(crate::gym::revisa(&dir).iter().map(|t| json!([t.0, t.1, t.2])).collect::<Vec<_>>());
    std::fs::write(format!("{dir}/rust.json"), r.to_string()).unwrap();
}
