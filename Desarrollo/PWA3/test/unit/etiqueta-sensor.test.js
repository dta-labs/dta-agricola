"use strict";

/**
 * REQ-187 - Etiqueta flotante del sensor en el mapa según lo que mide (antes un sensor de presión decía
 * "-- Humedad adecuada").
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const humedad = require("../../assets/js/logic/humedad.js");

const escala = () => ({ etiqueta: "Humedad adecuada" });
const e = (type, v, enC = true) => humedad.etiquetaFlotante({ type }, v, enC, escala);

test("REQ-187.1 Presión: el valor en psi, o 'Presión no medida'", () => {
  assert.deepEqual(e("Psi", { ms: 42, hr: null, t: null }), { principal: "42 psi", secundario: "Presión" });
  assert.deepEqual(e("PT", { ms: 41.25, hr: null, t: null }), { principal: "41.3 psi", secundario: "Presión" });
  assert.deepEqual(e("Psi", { ms: null, hr: null, t: null }), { principal: "", secundario: "Presión no medida" });
  assert.deepEqual(e("Psi", { ms: -1, hr: null, t: null }), { principal: "", secundario: "Presión no medida" });
});

test("REQ-187.2 Caudal y sensores de ambiente no hablan de humedad del suelo", () => {
  assert.deepEqual(e("Fl", { ms: 18.5 }), { principal: "18.5 L/min", secundario: "Caudal" });
  assert.deepEqual(e("Fl", { ms: null }), { principal: "", secundario: "Caudal no medido" });
  assert.deepEqual(e("HT", { ms: null, hr: 55.4, t: -2 }), { principal: "-2 °C", secundario: "Hr 55 %" });
  assert.deepEqual(e("HT", { ms: null, hr: null, t: null }, false), { principal: "--", secundario: "Humedad no medida" });
});

test("REQ-187.3 Sensores de suelo: igual que antes (temperatura y zona de humedad)", () => {
  assert.deepEqual(e("WM", { ms: 30, hr: 50, t: 14 }, false), { principal: "57 °F", secundario: "Humedad adecuada" });
  assert.deepEqual(e("WM", { ms: null, hr: 50, t: null }), { principal: "--", secundario: "Sin lectura" });
});

test("REQ-187.4 El mapa usa humedad.etiquetaFlotante", () => {
  const core = fs.readFileSync(path.join(__dirname, "..", "..", "assets", "js", "core.js"), "utf8");
  assert.match(core, /__modulo\("humedad"\)\.etiquetaFlotante\(sensor, valores, campo\.tempUnit === "C"/);
});
