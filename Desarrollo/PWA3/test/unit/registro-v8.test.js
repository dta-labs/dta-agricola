"use strict";

/**
 * REQ-186 - Registro versión 8 de WS/v8 (version, sensorCounter, sensorList, un arreglo por sensor) y su conversión
 * al formato anterior al leerlo (app y Cloud Functions).
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const registro = require("../../assets/js/logic/registro.js");

const RAIZ = path.join(__dirname, "..", "..");
const leer = f => fs.readFileSync(path.join(RAIZ, f), "utf8");
const plano = r => JSON.parse(r.dataRaw);

const RED = {
  version: 8, sensorCounter: 4, sensorList: ["WM", "PT", "HT", "WM3"],
  dataRaw: JSON.stringify([[30, 50, -1, 0.07, 1, 4.0], [350, 3.8], [55, -127, 3.9], [10, 20, 30, 40, 5, 0.1, 1, 3.7]]),
  date: "20261221 1000am", lo: "[1,1,1,1]"
};

test("REQ-186.1 Los registros anteriores (sin version) pasan sin cambios", () => {
  const viejo = { date: "x", dataRaw: "[1,2,3]" };
  assert.equal(registro.aFormatoAnterior(viejo, "Sensor"), viejo);
  assert.equal(registro.esV8(viejo), false);
  assert.equal(registro.esV8(RED), true);
});

test("REQ-186.2 Red de sensores: 8 valores por sensor, al menos 10 posiciones, WM3 en dataWM3", () => {
  const r = registro.aFormatoAnterior(RED, "Sensor");
  const d = plano(r);
  assert.equal(d.length, 80);
  // Texto, como escribía WS/v7 (convertStrToJSON y las vistas lo esperan así)
  assert.deepEqual(d.slice(0, 8), ["30", "50", "-1", "-1", "-1", "0.07", "1", "4"]);   // -1 °C es lectura
  assert.deepEqual(d.slice(8, 16), ["350", "NaN", "NaN", "NaN", "NaN", "NaN", "NaN", "3.8"]);   // PT: psi en Ms
  assert.deepEqual(d.slice(16, 24), ["NaN", "55", "NaN", "NaN", "NaN", "NaN", "NaN", "3.9"]);   // HT: T -127 = sin dato
  assert.deepEqual(d.slice(24, 32), ["10", "40", "5", "5", "5", "0.1", "1", "3.7"]);
  assert.equal(r.dataRaw.startsWith('["'), true);
  assert.deepEqual(JSON.parse(r.dataWM3), { S3: [20, 30] });
  assert.equal(r.lo, "[1,1,1,1]");
  assert.equal(RED.dataRaw.startsWith("[["), true, "no cambia el original");
});

test("REQ-186.3 Resumen del día (Tmin, Tmax, Tprom) y errores de presión", () => {
  const r = registro.aFormatoAnterior({ version: 8, sensorList: ["WM", "HT", "PT"],
    dataRaw: JSON.stringify([[30, 50, -2, 12, 5, 1.6, 10, 3.9], [60, -2, 12, 5, 3.8], [-1, 3.8]]) }, "Sensor");
  const d = plano(r);
  assert.deepEqual(d.slice(0, 8), ["30", "50", "-2", "12", "5", "1.6", "10", "3.9"]);
  assert.deepEqual(d.slice(8, 16), ["NaN", "60", "-2", "12", "5", "NaN", "NaN", "3.8"]);
  assert.equal(d[16], "NaN", "psi -1 = falla");
});

test("REQ-186.4 Neveras, invernaderos y SCT: 3 valores por sensor (null = sin dato)", () => {
  const r = registro.aFormatoAnterior({ version: 8, sensorList: ["SHT2", "PT", "Contact", "Irms"],
    dataRaw: JSON.stringify([[-1, -127, 3.6], [25, 3.7], [1, 3.5], [3.2, 3.1, 3.4]]) }, "Nevera");
  const d = plano(r);
  assert.equal(d.length, 30);
  assert.deepEqual(d.slice(0, 12), [null, null, 3.6, 25, null, 3.7, 1, null, 3.5, 3.2, 3.1, 3.4]);   // HT en falla: sin dato (ver fallas)
  assert.deepEqual(plano(registro.aFormatoAnterior({ version: 8, sensorList: ["SCT"], dataRaw: "[[12.3,-1,3.3]]" }, "SCT")).slice(0, 3), [12.3, -1, 3.3]);
});

test("REQ-186.5 envolverSnapshot: val() devuelve los registros convertidos", () => {
  const snap = { key: "dayLogs", val: () => ({ a: RED, b: { date: "y", dataRaw: "[]" } }) };
  const w = registro.envolverSnapshot(snap, "Sensor");
  assert.equal(w.key, "dayLogs");
  assert.equal(plano(w.val().a).length, 80);
  assert.equal(w.val().b.dataRaw, "[]");
  assert.equal(registro.envolverSnapshot(null, "Sensor"), null);
});

test("REQ-186.6 La app y las Cloud Functions convierten al leer; functions/registro.js es idéntico", () => {
  assert.equal(leer("functions/registro.js"), leer("assets/js/logic/registro.js"));
  const core = leer("assets/js/core.js");
  assert.match(core, /const logsV8 = \(clave, snapshot\) => __modulo\("registro"\)\.envolverSnapshot/);
  assert.equal((core.match(/logsV8\(/g) || []).length >= 5, true);
  assert.match(leer("index.html"), /logic\/registro\.js\?v=/);
  const fn = leer("functions/index.js");
  assert.match(fn, /registro\.aFormatoAnterior\(log, SENSOR_SYSTEM_TYPE\)/);
  assert.match(fn, /alertasDeNevera\(registro\.aFormatoAnterior\(currentLog, settings\.type\)/);
});

test("REQ-186.7 Códigos de error: sin dato en los valores y aparte en fallas; la tarjeta de la nevera dice Falla del sensor", () => {
  const r = registro.aFormatoAnterior({ version: 8, sensorList: ["SHT2", "PT", "SHT2"],
    dataRaw: JSON.stringify([[-1, -127, 3.9], [-1, 3.8], [80, -1.0, 3.9]]) }, "Nevera");
  assert.deepEqual(plano(r).slice(0, 9), [null, null, 3.9, null, null, 3.8, 80, -1, 3.9]);   // -1 °C con Hr real sí es lectura
  assert.deepEqual(r.fallas, { 0: ["Hr", "T"], 1: ["psi"] });
  const nevera = require("../../assets/js/logic/nevera.js");
  const t0 = nevera.tarjeta({ type: "SHT2" }, plano(r), 0, "C", { fallas: r.fallas });
  assert.equal(t0.estado.texto, "Falla del sensor");
  assert.equal(t0.estado.tono, "alerta");
  assert.equal(t0.principal.valorTexto, "--");
  assert.equal(nevera.tarjeta({ type: "Psi" }, plano(r), 1, "C", { fallas: r.fallas }).estado.texto, "Falla del sensor");
  assert.equal(nevera.tarjeta({ type: "SHT2" }, plano(r), 2, "C", { fallas: r.fallas }).estado.texto, "Helado");
  assert.equal(nevera.tarjeta({ type: "SHT2" }, plano(r), 0, "C").estado.texto, "Sin lectura", "sin fallas: como antes");
  const red = registro.aFormatoAnterior({ version: 8, sensorList: ["WM", "HT"], dataRaw: "[[30,-1,-127,0.1,1,3.9],[55,4.5,3.9]]" }, "Sensor");
  assert.deepEqual(red.fallas, { 0: ["Hr", "T"] });
  assert.equal(registro.aFormatoAnterior({ version: 8, sensorList: ["WM"], dataRaw: "[[30,50,10,0.1,1,3.9]]" }, "Sensor").fallas, undefined);
});
