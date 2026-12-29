"use strict";

/**
 * REQ-185 - "Detener busqueda" deja la red en automatico (10 min) y las alertas leen dataRaw como lo escribe WS/v8
 * (ETc en la posicion 5, horas frio en la 6) en los 20 sensores posibles.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const RAIZ = path.join(__dirname, "..", "..");
const CORE = fs.readFileSync(path.join(RAIZ, "assets", "js", "core.js"), "utf8");
const FUNCIONES = fs.readFileSync(path.join(RAIZ, "functions", "index.js"), "utf8");

test("REQ-185.1 Detener la busqueda de sensores vuelve al modo automatico (10), no a 3 min", () => {
  const cuerpo = CORE.slice(CORE.indexOf("$scope.stopSearchSensor"), CORE.indexOf("$scope.updateSensingScheme"));
  assert.match(cuerpo, /operationMode = "10"/);
  assert.doesNotMatch(cuerpo, /operationMode = "3"/);
});

test("REQ-185.2 Las alertas leen los 8 valores en el orden de WS/v8 y hasta 20 sensores", () => {
  assert.match(FUNCIONES, /SENSOR_DATA_FIELDS = \["Ms", "Hr", "Tmin", "Tmax", "Tmed", "ETc", "Hf", "Vcc"\]/);
  assert.match(FUNCIONES, /const SENSOR_COUNT = 20;/);
  assert.match(FUNCIONES, /ETc: toNumber\(data\[offset \+ 5\]\),\s*Hf: toNumber\(data\[offset \+ 6\]\)/);
});
