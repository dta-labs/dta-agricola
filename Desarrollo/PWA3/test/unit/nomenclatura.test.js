"use strict";

/**
 * REQ-172 - Nomenclatura de sensores: Id nuevos y equivalencia con los nombres que ya estan guardados.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const n = require("../../assets/js/logic/nomenclatura.js");
const equipos = require("../../assets/js/logic/equipos.js");

const HTML = fs.readFileSync(path.join(__dirname, "..", "..", "index.html"), "utf8");

test("REQ-172.1 los nombres anteriores equivalen a los Id nuevos", () => {
  assert.equal(n.canonico("Psi"), "PT");
  assert.equal(n.canonico("PSI"), "PT");
  assert.equal(n.canonico("NPK"), "NS");
  assert.equal(n.canonico("NPKML"), "NS5");
  assert.equal(n.canonico("WM"), "WM");
  assert.equal(n.canonico("SHT4"), "SHT4");               // heredado: sin Id nuevo
  assert.equal(n.canonico(undefined), "");
  assert.ok(n.mismo("NS", "NPK"));
  assert.ok(!n.mismo("NS", "NS5"));
  assert.ok(!n.mismo("WM", "WM3"));
});

test("REQ-172.2 el nombre interno es el que ya usan las plantillas", () => {
  assert.equal(n.interno("NS"), "NPK");
  assert.equal(n.interno("NS5"), "NPKML");
  assert.equal(n.interno("PT"), "Psi");
  assert.equal(n.interno("PSI"), "Psi");
  assert.equal(n.interno("NPK"), "NPK");
  assert.equal(n.interno("WM3"), "WM3");                  // nuevo: sin nombre anterior
  assert.equal(n.interno("SHT2"), "SHT2");                // fuera de la tabla: igual
});

test("REQ-172.3 catalogo con los sensores nuevos y su etiqueta", () => {
  ["WM", "WM3", "HT", "PT", "NS", "NS5", "CP", "CP2"].forEach(id => assert.ok(n.CATALOGO[id], id));
  assert.equal(n.CATALOGO.NS5.modelo, "DTA-NS-05");
  assert.equal(n.etiqueta("NPKML"), "NS5 · DTA-NS-05");
  assert.equal(n.etiqueta("Psi"), "PT · DTA-PT-01");
  assert.equal(n.etiqueta("SHT4"), "SHT4");
  assert.deepEqual([...n.HEREDADOS], ["SHT", "SHT4", "Ms"]);
});

test("REQ-172.4 un equipo con tipos nuevos se lee con los nombres internos sin tocar el original", () => {
  const settings = { type: "Sensor", sensors: { sensorNumber: 3, S0: { id: "0x1", type: "NS" },
    S1: { id: "0x2", type: "PT" }, S2: { id: "0x3", type: "SHT4" } } };
  const s = equipos.normalizarSistema(settings, "k1");
  assert.equal(s.sensors.S0.type, "NPK");
  assert.equal(s.sensors.S1.type, "Psi");
  assert.equal(s.sensors.S2.type, "SHT4");
  assert.equal(s.sensors.sensorNumber, 3);
  assert.equal(settings.sensors.S0.type, "NS");           // el original no cambia
  assert.equal(s.key, "k1");
});

test("REQ-172.5 sin tipos nuevos el equipo queda igual que antes", () => {
  const sensors = { sensorNumber: 1, S0: { id: "0x1", type: "WM" } };
  const s = equipos.normalizarSistema({ type: "Sensor", sensors }, "k1");
  assert.equal(s.sensors, sensors);
  assert.deepEqual(equipos.normalizarSistema({ name: "Bomba 1" }, "k1"), { name: "Bomba 1", key: "k1" });
});

test("REQ-172.6 logic/nomenclatura.js se carga antes de logic/equipos.js", () => {
  const pos = HTML.indexOf("./assets/js/logic/nomenclatura.js?v=");
  assert.ok(pos > 0, "falta <script> de logic/nomenclatura.js");
  assert.ok(pos < HTML.indexOf("./assets/js/logic/equipos.js?v="));
});

test("REQ-173.1 el WM3 es un tensiometro y sus Ms2, Ms3 se leen de log.dataWM3", () => {
  assert.ok(n.esTensiometro("WM3"));
  assert.ok(n.esTensiometro("WM"));
  assert.ok(!n.esTensiometro("SHT4"));
  const log = { dataWM3: JSON.stringify({ S1: [40, 55.5] }) };
  assert.deepEqual(n.lecturasWM3(log, 1), { ms2: 40, ms3: 55.5 });
  assert.equal(n.lecturasWM3(log, 0), null);
  assert.equal(n.lecturasWM3({}, 1), null);
  assert.equal(n.lecturasWM3({ dataWM3: "no es json" }, 1), null);
  assert.deepEqual(n.lecturasWM3({ dataWM3: { S2: ["NaN", 30] } }, 2), { ms2: null, ms3: 30 });
});

test("REQ-173.2 humedad: el WM3 usa cb y las zonas del tensiometro", () => {
  const h = require("../../assets/js/logic/humedad.js");
  const e = h.estadoHumedad({ type: "WM3" }, 80);
  assert.equal(e.unidad, "cb");
  assert.equal(e.estado, "seco");                                // > 60 cb, como el WM
});

test("REQ-173.3 alta y edicion: el WM3 se puede elegir y las condiciones del WM lo incluyen", () => {
  assert.ok(HTML.includes("newSensor.type='WM3'"), "falta la tarjeta del WM3 en el asistente");
  assert.equal((HTML.match(/<option value="WM3"/g) || []).length, 2);
  assert.ok(!/type == 'WM'(?!3)(?![^"]*'WM3')/.test(HTML.replace(/<option value="WM"[^>]*>/g, "")), "queda una condicion solo para 'WM'");
});

test("REQ-173.4 la ficha del WM3 muestra Ms2 y Ms3 en cb", () => {
  const { Controlador } = require("../../assets/js/components/sistema/panel-sensores/panel-sensores.component.js");
  const vm = new Controlador({ panel: {}, humedad: {}, medidor: {} });
  vm.sistema = { log: { dataWM3: JSON.stringify({ S1: [40, 55.5] }) } };
  assert.equal(vm.lecturaWM3("S1", { type: "WM3" }), "Ms2 40 · Ms3 56 cb");
  assert.equal(vm.lecturaWM3("S1", { type: "WM" }), "");
  assert.equal(vm.lecturaWM3("S0", { type: "WM3" }), "");
});

test("REQ-175.1 series de Ms2 y Ms3 del WM3 alineadas con los registros del historial", () => {
  const registros = [
    { dataWM3: JSON.stringify({ S1: [40, 50] }) },
    { dataRaw: "[]" },                                         // sin dataWM3: hueco en la grafica
    { dataWM3: JSON.stringify({ S1: ["NaN", 60] }) },
    { dataWM3: JSON.stringify({ S0: [10, 20] }) }               // otro sensor
  ];
  assert.deepEqual(n.seriesWM3(registros, 1), { ms2: [40, null, null, null], ms3: [50, null, 60, null] });
  assert.deepEqual(n.seriesWM3([], 1), { ms2: [], ms3: [] });
  assert.deepEqual(n.seriesWM3(undefined, 1), { ms2: [], ms3: [] });
});

test("REQ-175.2 la grafica del WM3 dibuja 3 series de agua disponible", () => {
  const CORE = fs.readFileSync(path.join(__dirname, "..", "..", "assets", "js", "core.js"), "utf8");
  assert.ok(CORE.includes('__modulo("nomenclatura").seriesWM3(result, i)'));
  assert.ok(CORE.includes("label: 'Agua disponible 2'") && CORE.includes("label: 'Agua disponible 3'"));
  assert.ok(CORE.includes("datosDeGrafica.datasets[0].label = 'Agua disponible 1';"));
  assert.ok(/chart\(moisture, humidity, temp_min, temp_max, temperature, labels, title, i, threshold, chartLabel, \$scope\.chartType, sensorType, result, weatherByDate, extra\);/.test(CORE));
});
