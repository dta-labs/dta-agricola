"use strict";

/**
 * REQ-195 - Motor de decision de riego por parcela: con sensor manda la medicion directa; sin sensor, el modelo
 * (satelite, fase fenologica, epoca y clima; estacion asociada o Open-Meteo). Evidencias por fuente y confianza.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const dec = require("../../assets/js/logic/decision.js");
const sat = require("../../assets/js/logic/satelite.js");
const t = require("../../assets/js/logic/tablero.js");
const comp = require("../../assets/js/components/tablero/tablero.component.js");

const RAIZ = path.join(__dirname, "..", "..");
const leer = (...p) => fs.readFileSync(path.join(RAIZ, ...p), "utf8").replace(/\r\n/g, "\n");
const geo = require("../../assets/js/logic/geo.js");
const deps = {
  decision: dec, agua: require("../../assets/js/logic/agua.js"), resumen: require("../../assets/js/logic/resumen.js"),
  panel: require("../../assets/js/logic/panel.js"), humedad: require("../../assets/js/logic/humedad.js"),
  medidor: require("../../assets/js/logic/medidor.js"), geo, frio: require("../../assets/js/logic/frio.js")
};
const junio = new Date(2026, 5, 15, 9).getTime();
const clima = { et0Hoy: 6, lluviaProx: 0, lluvia24: 0, fuente: "Open-Meteo" };
const lectura = (zona, valorTexto, extra) => Object.assign({ zona, valorTexto, sensor: { id: "s1", alias: "Sector 4", type: "WM" }, red: { key: "r", name: "Huerta" } }, extra);
const parcela = (extra) => Object.assign({ id: "x", tipo: "sensor", nombre: "Sector 4", equipo: { clave: "r", nombre: "Huerta" }, cultivo: "Maíz", fase: "Floración", sensores: [] }, extra);

test("REQ-195 Kc: por fase (FAO-56), por NDVI y combinados; reposo manda", () => {
  assert.deepEqual(["Germinación / emergencia", "Desarrollo vegetativo", "Floración", "Desarrollo / llenado de fruto", "Maduración", "Postcosecha / reposo", ""].map(dec.etapaDeFase),
    ["ini", "des", "mid", "mid", "fin", "reposo", null]);
  assert.deepEqual(dec.kcDeCultivo("Maíz", "Desarrollo vegetativo"), { kc: 0.75, etapa: "des", conFase: true });
  assert.deepEqual(dec.kcDeCultivo("Maíz", ""), { kc: 1.2, etapa: "mid", conFase: false });
  assert.equal(dec.kcDeCultivo("Nogal", "Floración", true).kc, 0.2);
  assert.equal(dec.kcDeCultivo("Pitahaya", "Floración"), null);
  assert.deepEqual([dec.kcDeNdvi(0.8), dec.kcDeNdvi(0.1), dec.kcDeNdvi(NaN)], [1.05, 0.15, null]);
  assert.deepEqual(dec.kcCombinado({ kc: 1.2, etapa: "mid" }, 0.8), { kc: 1.13, fuente: "fase y satélite" });
  assert.deepEqual(dec.kcCombinado(null, 0.6), { kc: 0.76, fuente: "satélite" });
  assert.deepEqual(dec.kcCombinado({ kc: 0.2, etapa: "reposo" }, 0.7), { kc: 0.2, fuente: "fase" });
});

test("REQ-195 con sensor: la medicion directa decide; clima, fase y satelite dicen cuanto y cuando", () => {
  let d = dec.decidir(parcela({ sensores: [lectura("Suelo seco", "85 cb")] }), { clima, ndvi: { valor: 0.7, fecha: "imagen del 18 dic" }, ahora: junio });
  // Kc = (1.2 de floracion + 0.9 del NDVI 0.7) / 2 = 1.05 -> 6.3 mm/dia -> 3 dias = 19 mm
  assert.deepEqual([d.accion, d.cuando, d.lamina, d.confianza, d.urgencia], ["Regar hoy", "Hoy, de preferencia temprano", 19, "alta", 4]);
  assert.equal(d.kc, 1.05);
  assert.deepEqual(d.evidencias.map(e => e.fuente), ["Sensor", "Satélite", "Cultivo", "Clima"]);
  assert.equal(d.evidencias[0].texto, "Sector 4: 85 cb · Suelo seco");
  assert.equal(d.evidencias[1].texto, "NDVI 0.7 · vigor alto (imagen del 18 dic)");
  assert.match(d.evidencias[3].texto, /^ET0 6 mm\/día · lluvia 0 mm en 3 días \(Open-Meteo\) → consumo 6\.3 mm\/día$/);
  // con lluvia suficiente en el pronostico: esperar
  d = dec.decidir(parcela({ sensores: [lectura("Estrés moderado", "70 cb")] }), { clima: Object.assign({}, clima, { lluviaProx: 15 }), ahora: junio });
  assert.deepEqual([d.accion, d.cuando], ["Esperar la lluvia", "Se esperan 15 mm"]);
  // muy seco: regar ya, aunque llueva
  assert.equal(dec.decidir(parcela({ sensores: [lectura("Suelo muy seco", "180 cb")] }), { clima: Object.assign({}, clima, { lluviaProx: 15 }), ahora: junio }).accion, "Regar ya");
  // saturado y regando: detener
  assert.equal(dec.decidir(parcela({ sensores: [lectura("Suelo saturado", "5 cb")] }), { clima, regandoAhora: true, ahora: junio }).accion, "Detener el riego");
  // adecuado en fase sensible: no regar, con nota
  d = dec.decidir(parcela({ sensores: [lectura("Humedad adecuada", "40 cb")] }), { clima, ahora: junio });
  assert.deepEqual([d.accion, d.cuando, d.notas], ["No regar hoy", "Revisar el sensor mañana", ["Fase sensible al estrés: no dejar secar el suelo"]]);
  // el mas seco de varios sensores
  d = dec.decidir(parcela({ sensores: [lectura("Humedad adecuada", "40 cb"), lectura("Suelo seco", "90 cb", { sensor: { id: "s2", alias: "Sector 5" } })] }), { clima, ahora: junio });
  assert.equal(d.evidencias[0].texto, "Sector 5: 90 cb · Suelo seco (el más seco de 2)");
});

test("REQ-195 sin sensor: modelo con satelite, fase, epoca y clima; balance del equipo si hay registros", () => {
  // sin registros de riego: programa por consumo
  let d = dec.decidir(parcela({ tipo: "riego", fase: "" }), { clima, ndvi: { valor: 0.6 }, ahora: junio });
  assert.deepEqual([d.accion, d.cuando, d.confianza], ["Programar el riego", "~18 mm cada 3 días (consumo de 5.9 mm/día)", "media"]);
  // con balance (REQ-194): falta agua
  d = dec.decidir(parcela({ tipo: "riego", radio: 300 }), { clima, balance: { porcentaje: 30, dias: 3, aplicadoMm: 6, demandaMm: 20 }, caudalM3h: 180, ahora: junio });
  assert.deepEqual([d.accion, d.cuando, d.lamina], ["Aumentar el riego", "Faltan 14 mm de los últimos 3 días", 14]);
  assert.deepEqual(d.notas, ["≈ 22 h con el caudal configurado (180 m³/h)"]);
  assert.equal(d.evidencias[d.evidencias.length - 1].fuente, "Riego");
  // exceso
  assert.equal(dec.decidir(parcela({ tipo: "riego" }), { clima, balance: { porcentaje: 190, dias: 3, aplicadoMm: 38, demandaMm: 20 }, ahora: junio }).accion, "Reducir el riego");
  // en reposo pero con el suelo seco: riego de mantenimiento (no urgente)
  d = dec.decidir(parcela({ cultivo: "Manzana", sensores: [lectura("Suelo muy seco", "150 cb")] }), { clima, reposo: true, ahora: new Date(2026, 11, 21).getTime() });
  assert.deepEqual([d.accion, d.urgencia, d.lamina], ["Riego de mantenimiento", 2, 10]);
  // equipo con falla: sin sensor no se pide regar (primero resolver); con sensor seco se avisa
  d = dec.decidir(parcela({ tipo: "riego" }), { clima, bloqueo: "Falla eléctrica", ahora: junio });
  assert.deepEqual([d.accion, d.urgencia, d.notas[0]], ["Programar el riego", 1, "Antes: resolver «Falla eléctrica» del equipo"]);
  d = dec.decidir(parcela({ tipo: "riego", sensores: [lectura("Suelo seco", "90 cb")] }), { clima, bloqueo: "Falla eléctrica", ahora: junio });
  assert.deepEqual([d.accion, d.urgencia, d.notas[0]], ["Regar hoy", 4, "El equipo reporta «Falla eléctrica»: repararlo o regar por otro medio"]);
  // en reposo (epoca): sin riego
  d = dec.decidir(parcela({ tipo: "riego", cultivo: "Nogal" }), { clima, reposo: true, ahora: new Date(2026, 11, 21).getTime() });
  assert.deepEqual([d.accion, d.cuando], ["Sin riego", "Cultivo en reposo invernal"]);
  assert.match(d.evidencias.filter(e => e.fuente === "Cultivo")[0].texto, /en reposo \(diciembre\)/);
  // sin cultivo conocido ni satelite: no se inventa
  d = dec.decidir(parcela({ tipo: "riego", cultivo: "Pitahaya" }), { clima, ahora: junio });
  assert.deepEqual([d.accion, d.confianza], ["Sin datos para decidir", "baja"]);
  // vigor bajo en plena temporada: nota
  d = dec.decidir(parcela({ tipo: "riego" }), { clima, ndvi: { valor: 0.3 }, ahora: junio });
  assert.ok(d.notas.indexOf("Vigor bajo para la fase: revisar el cultivo en campo") >= 0);
});

test("REQ-195 clima: estacion asociada si la hay; si no, Open-Meteo", () => {
  assert.deepEqual(dec.climaDeParcela({ et0Hoy: 5, lluviaProx: 2, lluvia24: 1 }, null), { et0Hoy: 5, lluviaProx: 2, lluvia24: 1, fuente: "Open-Meteo" });
  assert.deepEqual(dec.climaDeParcela({ et0Hoy: 5, lluviaProx: 2 }, { et0: 6.4, nombre: "El Molino" }),
    { et0Hoy: 6.4, lluviaProx: 2, lluvia24: undefined, fuente: "estación El Molino y pronóstico Open-Meteo" });
  assert.deepEqual(dec.climaDeParcela(null, null), {});
  assert.equal(dec.celda(28.637, -106.074), "28.6,-106.1");
});

test("REQ-195 parcelas: sensores dentro del pivote son del pivote; los demas, parcelas de monitoreo", () => {
  const pivote = { key: "p", name: "Norte", type: "PC", latitude: "28.6", longitude: "-106.1", length: "300", plans: { a: { culture: "Alfalfa", starAngle: "0", endAngle: "360" } } };
  const red = { key: "r", name: "Huerta", type: "Sensor", latitude: 28.7, longitude: -106.2 };
  const medidas = [
    { red, sensor: { id: "1", type: "WM", culture: "Alfalfa", latitude: 28.601, longitude: -106.1 }, zona: "Suelo seco", valorTexto: "90 cb" },   // ~110 m del centro
    { red, sensor: { id: "2", type: "WM", culture: "Nogal", latitude: 28.7, longitude: -106.2 }, zona: "Humedad adecuada", valorTexto: "35 cb" },
    { red, sensor: { id: "3", type: "PT", culture: "Nogal" }, zona: null },          // presion: no es suelo
    { red, sensor: { id: "4", type: "WM" }, zona: "Suelo seco" }                     // sin cultivo y fuera de un equipo
  ];
  const ps = dec.parcelas([pivote, red], medidas, { geo });
  assert.deepEqual(ps.map(p => [p.id, p.tipo, p.cultivo, p.sensores.length]), [["p", "riego", "Alfalfa", 1], ["r|2", "sensor", "Nogal", 1]]);
});

test("REQ-195 satelite: NDVI promedio de un poligono o del circulo del pivote", () => {
  const url = sat.urlNdviPromedio({ lat: 28.6, lng: -106.1, radio: 300 });
  assert.match(url, /^https:\/\/sentinel\.arcgis\.com\/arcgis\/rest\/services\/Sentinel2\/ImageServer\/computeStatisticsHistograms\?/);
  assert.ok(decodeURIComponent(url).includes('"rasterFunction":"NDVI Raw"'));
  assert.equal(sat.anilloDeArea({ lat: 28.6, lng: -106.1, radio: 300 }).length, 25);
  assert.equal(sat.urlNdviPromedio({ poligono: [[1, 1]] }), null);
  assert.equal(sat.ndviDeRespuesta({ statistics: [{ count: 2295, mean: 0.5547 }] }), 0.55);
  assert.equal(sat.ndviDeRespuesta({ statistics: [{ count: 0, mean: 0 }] }), null);
  assert.equal(sat.ndviDeRespuesta({ error: {} }), null);
});

test("REQ-195 resumen: decisiones ordenadas por urgencia; Agronomía ve todas", () => {
  const red = { key: "r", name: "Huerta", type: "Sensor", latitude: 28.63, longitude: -106.07, tempUnit: "C",
    sensors: { sensorNumber: 2, S0: { id: "1", type: "WM", alias: "Sector 4", culture: "Maíz", phenologicalStage: "Floración", latitude: 28.63, longitude: -106.07 },
      S1: { id: "2", type: "WM", alias: "Sector 7", culture: "Maíz", latitude: 28.631, longitude: -106.07 } },
    log: { dataRaw: JSON.stringify(["150", "40", "20", "0", "0", "0", "0", "3.9", "45", "40", "20", "0", "0", "0", "0", "3.9"]) } };
  const d = t.tablero({ r: red }, deps, { resumenDe: () => ({ estado: "ok", mensaje: "Sin alertas" }), ahora: junio,
    climaPorCelda: { "28.6,-106.1": { et0Hoy: 6, lluviaProx: 0, lluvia24: 0 } } });
  assert.deepEqual(d.decisiones.map(x => [x.nombre, x.accion]), [["Sector 4", "Regar ya"], ["Sector 7", "No regar hoy"]]);
  assert.equal(d.parcelasGeo.length, 2);
  const vm = new comp.Controlador();
  vm.datos = d;
  // REQ-204: por urgencia: la alta por defecto; las demas con su etiqueta
  vm.elegirEnfoque("todo");
  assert.deepEqual(vm.decisionesVisibles().map(x => x.nombre), ["Sector 4"]);
  vm.elegirUrgencia("baja");
  assert.deepEqual(vm.decisionesVisibles().map(x => x.nombre), ["Sector 7"]);
  vm.elegirEnfoque("todo");
  assert.equal(vm.nivelDecision(d.decisiones[0]), "emergencia");
  // el aviso de suelo seco de la red lleva la accion de su decision
  const resumenSeco = () => ({ estado: "atencion", mensaje: "Suelo seco en Sector 4" });
  const d2 = t.tablero({ r: red }, deps, { resumenDe: resumenSeco, ahora: junio, climaPorCelda: { "28.6,-106.1": { et0Hoy: 6, lluviaProx: 0 } } });
  assert.equal(d2.atiende[0].accion, "Regar ya · Maíz · ~22 mm");
});

test("REQ-196 una tarjeta por red, cultivo y decision (sin el alias del sensor en el titulo)", () => {
  const base = (id, alias, valor) => ({ id: "r|" + id, tipo: "sensor", nombre: alias, equipo: { clave: "r", nombre: "FJTeran" }, cultivo: "Manzana", accion: "Riego de mantenimiento",
    urgencia: 2, lamina: 10, confianza: "alta", conSensor: true, notas: ["En las horas templadas del día"],
    evidencias: [{ fuente: "Sensor", texto: alias + ": " + valor + " · Suelo muy seco" }, { fuente: "Cultivo", texto: "Manzana · en reposo" }] });
  const otra = Object.assign(base("c", "Pantera", "150 cb"), { accion: "No regar", urgencia: 1, lamina: null });
  const g = dec.agrupar([base("a", "Oso", "169 cb"), base("b", "Marias 1", "134 cb"), otra]);
  assert.equal(g.length, 2);
  assert.deepEqual([g[0].sensores, g[0].urgencia, g[0].lamina, g[0].notas], [2, 2, 10, ["En las horas templadas del día"]]);
  assert.deepEqual(g[0].evidencias.map(e => e.texto), ["Oso: 169 cb · Suelo muy seco", "Marias 1: 134 cb · Suelo muy seco", "Manzana · en reposo"]);
  const vista = leer("assets", "js", "components", "tablero", "tablero.html");
  assert.match(vista, /\{\{ d\.cultivo \}\} · \{\{ d\.tipo == 'sensor' \? d\.equipo\.nombre : d\.nombre \}\}/);
  assert.ok(!vista.includes("{{ d.nombre }} · {{ d.cultivo }}"));
});

test("REQ-196 satelite: solo las areas del equipo seleccionado", () => {
  const sistemas = {
    p: { key: "p", type: "PC", latitude: "28.6", longitude: "-106.1", length: "300" },
    r: { key: "r", type: "Sensor", sensors: { S0: { poligon: [[28.6, -106.1], [28.61, -106.1], [28.61, -106.11]] } } }
  };
  assert.deepEqual(sat.areasDelEquipo(sistemas.p, geo.normalizarPoligono, geo.esPoligonoValido, geo.esCoordenadaValida).map(a => a.clave), ["p"]);
  assert.deepEqual(sat.areasDelEquipo(sistemas.r, geo.normalizarPoligono, geo.esPoligonoValido, geo.esCoordenadaValida).map(a => a.clave), ["rS0"]);
  assert.deepEqual(sat.areasDelEquipo(null, geo.normalizarPoligono, geo.esPoligonoValido, geo.esCoordenadaValida), []);
});

test("REQ-195 conexion: modulos, carga del clima por zona, estacion y NDVI", () => {
  const html = leer("index.html");
  assert.ok(html.indexOf("logic/decision.js?v=") > 0 && html.indexOf("logic/decision.js?v=") < html.indexOf("logic/tablero.js?v="));
  const core = leer("assets", "js", "core.js");
  assert.match(core, /decision: __modulo\("decision"\)/);
  assert.match(core, /pedirDatosDeParcelas\(datos\.parcelasGeo \|\| \[\]\)/);
  assert.match(core, /daily=et0_fao_evapotranspiration,precipitation_sum&past_days=1&forecast_days=4/);
  assert.match(core, /fuenteMeteo\(red\) !== "station"/);
  assert.match(core, /"dta-ndvi:" \+ p\.id/);
  const vista = leer("assets", "js", "components", "tablero", "tablero.html");
  assert.match(vista, /Decisiones de hoy/);
  assert.match(vista, /d in vm\.decisionesVisibles\(\)/);
  assert.match(vista, /Confianza \{\{ d\.confianza \}\}/);
});
