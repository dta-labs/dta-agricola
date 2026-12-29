"use strict";

/**
 * REQ-194 - Resumen, fase 3: agua aplicada (registros de los pivotes x caudal) frente a la demanda del cultivo
 * (ET0 x Kc - lluvia efectiva) y hasta 3 recomendaciones con su respaldo.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const agua = require("../../assets/js/logic/agua.js");
const t = require("../../assets/js/logic/tablero.js");
const comp = require("../../assets/js/components/tablero/tablero.component.js");

const RAIZ = path.join(__dirname, "..", "..");
const leer = (...p) => fs.readFileSync(path.join(RAIZ, ...p), "utf8").replace(/\r\n/g, "\n");
const deps = {
  agua, resumen: require("../../assets/js/logic/resumen.js"), panel: require("../../assets/js/logic/panel.js"),
  humedad: require("../../assets/js/logic/humedad.js"), medidor: require("../../assets/js/logic/medidor.js"),
  geo: require("../../assets/js/logic/geo.js"), frio: require("../../assets/js/logic/frio.js")
};
const ahora = new Date(2026, 5, 15, 12, 0).getTime();   // junio: sin reposo
const marca = (dia, h, m) => {   // "AAAAMMDD hhmmam" del 2026-06-<dia>
  const hh = h % 12 || 12;
  return "202606" + String(dia).padStart(2, "0") + " " + String(hh).padStart(2, "0") + String(m).padStart(2, "0") + (h >= 12 ? "pm" : "am");
};
const reg = (dia, h, m, extra) => Object.assign({ date: marca(dia, h, m), status: "ON", voltage: "true", safety: "true" }, extra);

test("REQ-194 Kc FAO-56 por cultivo (sin acentos ni mayusculas); desconocido = null", () => {
  assert.equal(agua.kcDe("Maíz"), 1.2);
  assert.equal(agua.kcDe("NOGAL pecanero"), 1.1);
  assert.equal(agua.kcDe("Alfalfa verde"), 0.95);
  assert.equal(agua.kcDe("Pitahaya"), null);
});

test("REQ-194 horas de riego: solo encendido con energia; huecos de mas de 30 min no cuentan enteros", () => {
  const r = { a: reg(14, 8, 0), b: reg(14, 8, 20), c: reg(14, 8, 40, { voltage: "false" }), d: reg(14, 9, 0),
    e: reg(15, 6, 0), f: reg(15, 9, 0), g: reg(15, 9, 10, { status: "OFF" }), h: reg(15, 11, 30), x: reg(10, 8, 0) };
  const h = agua.horasDeRiego(r, ahora, 3);
  // ventana (12, 13 y 14 de junio): 8:00-8:40 (40 min) + 9:00 al siguiente (tope 30 min) = 70 min; el dia 10 no cuenta
  // hoy: 6:00 (tope 30) + 9:00-9:10 (10) + 11:30-12:00 (30) = 70 min
  assert.deepEqual([h.ventana, h.hoy, h.diasConRegistros], [1.17, 1.17, 1]);
});

/** Registros cada 30 min de `desde` a `hasta` (horas) en los dias dados; el ultimo apagado. */
const cada30 = (dias, desde, hasta) => {
  const r = {};
  dias.forEach(d => {
    for (let m = desde * 60; m <= hasta * 60; m += 30) r["d" + d + "m" + m] = reg(d, Math.floor(m / 60), m % 60, m === hasta * 60 ? { status: "OFF" } : {});
  });
  return r;
};
const maiz = { key: "p", name: "Norte", type: "PC", length: "300", caudal: "50", caudalUnidad: "L/s", plans: { a: { culture: "Maíz", starAngle: "0", endAngle: "360" } } };

test("REQ-194 balance de 3 dias: lamina aplicada frente a ETc neta de lluvia", () => {
  // 28.3 ha de maiz, 180 m3/h, 10 h diarias los dias 12, 13 y 14 = 5400 m3 = 19.1 mm
  const registros = cada30([12, 13, 14], 8, 18);
  const b = agua.balanceDeEquipo(maiz, registros, ahora, { caudalM3h: t.caudalM3h, meteo: { et0: 18, lluvia: 5, dias: 3 } });
  assert.deepEqual([b.ha, b.kc, b.horas.ventana, b.m3.ventana, b.aplicadoMm], [28.3, 1.2, 30, 5400, 19.1]);
  assert.deepEqual([b.etcMm, b.lluviaMm, b.demandaMm, b.porcentaje], [21.6, 4, 17.6, 109]);
  // un dia sin registros: no se compara (no reporto, no "dejo de regar")
  const incompleto = agua.balanceDeEquipo(maiz, cada30([13, 14], 8, 18), ahora, { caudalM3h: t.caudalM3h, meteo: { et0: 18, dias: 3 } });
  assert.deepEqual([incompleto.porcentaje, incompleto.motivo], [null, "registros incompletos"]);
  assert.equal(agua.balanceDeEquipo(Object.assign({}, maiz, { caudal: "" }), registros, ahora, { caudalM3h: t.caudalM3h }).motivo, "sin caudal");
  assert.equal(agua.balanceDeEquipo(Object.assign({}, maiz, { plans: { a: { culture: "Pitahaya" } } }), registros, ahora, { caudalM3h: t.caudalM3h, meteo: { et0: 18, dias: 3 } }).motivo, "sin cultivo");
  const reposo = agua.balanceDeEquipo(maiz, registros, ahora, { caudalM3h: t.caudalM3h, meteo: { et0: 18, dias: 3 }, enReposo: () => true });
  assert.deepEqual([reposo.reposo, reposo.porcentaje], [true, null]);
});

test("REQ-194 recomendaciones: falta y exceso de agua, lluvia y suelo seco; maximo 3 y con su respaldo", () => {
  const b = (nombre, porcentaje) => ({ clave: nombre, nombre, cultivo: "Maíz", porcentaje, aplicadoMm: porcentaje / 10, demandaMm: 10, kc: 1.2, lluviaMm: 0, dias: 3 });
  let r = agua.recomendaciones({ balances: [b("Norte", 40), b("Sur", 180), b("Este", 100)], secos: [], clima: { max: 30, lluviaMm: 0 } });
  // la falta (40 %, 20 puntos bajo el umbral de 60) pesa mas que el exceso (180 %, sobre el umbral de 150)
  assert.deepEqual(r.map(x => [x.tipo, x.donde, x.que]), [
    ["falta", "Norte · Maíz", "Recibió 40 % del agua que necesitó en 3 días"],
    ["exceso", "Sur · Maíz", "Recibió 180 % del agua que necesitó en 3 días"]
  ]);
  assert.equal(r[0].porque, "Últimos 3 días: 4 mm aplicados de 10 mm que pidió el cultivo (ET0 × Kc 1.2)");
  // un equipo con falla o sin comunicacion ya esta en "Requiere tu atención": no se repite como recomendacion
  assert.deepEqual(agua.recomendaciones({ balances: [b("Norte", 40)], excluir: ["Norte"] }), []);
  assert.ok(r.every(x => x.accion && x.porque));
  // con lluvia fuerte: no se pide regar mas y se sugiere posponer
  r = agua.recomendaciones({ balances: [b("Norte", 40)], secos: [{ nombre: "Sector 4", red: "Huerta", cultivo: "Manzana", valorTexto: "120 cb", gravedad: 3, clave: "h" }],
    clima: { lluviaMm: 18 }, regando: [{ clave: "n", nombre: "Norte" }] });
  assert.deepEqual(r.map(x => x.tipo), ["lluvia"]);
  assert.equal(r[0].que, "Se esperan 18 mm de lluvia en 24 h");
  // suelo seco con calor: regar temprano, el sensor mas seco primero
  r = agua.recomendaciones({ secos: [{ nombre: "S1", valorTexto: "70 cb", gravedad: 1, clave: "h" }, { nombre: "Sector 4", red: "Huerta", cultivo: "Manzana", valorTexto: "120 cb", gravedad: 3, clave: "h" }], clima: { max: 36, lluviaMm: 0 } });
  assert.deepEqual([r[0].donde, r[0].que, r[0].accion, r[0].porque], ["Sector 4 · Manzana (y 1 más)", "El suelo está seco: 120 cb", "Regar temprano: hoy llega a 36 °C", "Lectura del sensor de suelo en Huerta"]);
  // nunca mas de 3
  assert.equal(agua.recomendaciones({ balances: [b("A", 10), b("B", 20), b("C", 200), b("D", 300)] }).length, 3);
});

test("REQ-194 resumen: agua de hoy, porcentaje de 3 dias y recomendaciones antes que las sugerencias", () => {
  const registros = Object.assign(cada30([12, 13, 14], 8, 10), cada30([15], 10, 12));
  const s = Object.assign({}, maiz, { caudal: "180", caudalUnidad: "m³/h" });
  const opciones = { resumenDe: () => ({ estado: "ok", mensaje: "Sin alertas", linea: "Operando (3°)" }), ahora,
    registrosDeRiego: { p: registros }, meteoDiario: { et0: 18, lluvia: 0, dias: 3 }, clima: { max: 28, lluviaMm: 0, riesgos: [] } };
  const d = t.tablero({ p: s }, deps, opciones);
  // 3 dias x 2 h x 180 = 1080 m3 = 3.8 mm de 21.6 mm (18 %); hoy 10:00-12:00 = 2 h = 360 m3
  assert.deepEqual([d.kpis.aguaDia.hoyM3, d.kpis.aguaDia.ventanaM3, d.kpis.aguaDia.porcentaje], [360, 1080, 18]);
  assert.equal(d.recomendaciones[0].tipo, "falta");
  assert.ok(d.sugerencias.length <= 2);
  assert.ok(!d.sugerencias.some(x => t.CONSEJOS.indexOf(x) >= 0));
  // con falla: el aviso esta en la lista; no hay recomendacion repetida
  const conFalla = t.tablero({ p: s }, deps, Object.assign({}, opciones, { resumenDe: () => ({ estado: "emergencia", mensaje: "Falla eléctrica" }) }));
  assert.deepEqual(conFalla.recomendaciones, []);
  // sin deps.agua (o sin registros) todo sigue como antes
  const sin = t.tablero({ p: s }, Object.assign({}, deps, { agua: undefined }), { ahora });
  assert.deepEqual([sin.kpis.aguaDia, sin.recomendaciones], [null, []]);
  const vm = new comp.Controlador();
  vm.datos = { kpis: { agua: { m3h: 180, activos: 1, sinCaudal: 0, medidos: 0 }, aguaDia: d.kpis.aguaDia } };
  assert.equal(vm.notaAgua(), "3 días: 18 % de lo que pidió el cultivo · ahora 180 m³/h");
});

test("REQ-194 conexion: modulo cargado antes del tablero, Open-Meteo diario y registros de riego", () => {
  const html = leer("index.html");
  assert.ok(html.indexOf("logic/agua.js?v=") > 0 && html.indexOf("logic/agua.js?v=") < html.indexOf("logic/tablero.js?v="));
  const core = leer("assets", "js", "core.js");
  assert.match(core, /daily=et0_fao_evapotranspiration,precipitation_sum/);
  assert.match(core, /&past_days=3&forecast_days=2/);
  assert.match(core, /pedirRegistrosDeRiego\(sistema, locationKey\);/);
  assert.match(core, /leerLogsPorRango\(clave, "logs", dia\(desde\), dia\(hoy\)\)/);
  assert.match(core, /agua: __modulo\("agua"\)/);
  const vista = leer("assets", "js", "components", "tablero", "tablero.html");
  // REQ-195: las recomendaciones del balance pasan a ser parte de "Decisiones de hoy" (evidencia "Riego")
  assert.match(vista, /Decisiones de hoy/);
});
