"use strict";

/**
 * REQ-176 - Alta de redes de sensores, invernaderos y neveras: valores por defecto, ubicacion obligatoria y mapa robusto.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const equipos = require("../../assets/js/logic/equipos.js");

const CORE = fs.readFileSync(path.join(__dirname, "..", "..", "assets", "js", "core.js"), "utf8");

test("REQ-176.1 tieneUbicacion solo acepta coordenadas numericas validas", () => {
  assert.ok(equipos.tieneUbicacion({ latitude: 28.63, longitude: -106.07 }));
  assert.ok(equipos.tieneUbicacion({ latitude: "28.63", longitude: "-106.07" }));
  assert.ok(!equipos.tieneUbicacion({}));
  assert.ok(!equipos.tieneUbicacion({ latitude: "", longitude: "" }));
  assert.ok(!equipos.tieneUbicacion({ latitude: NaN, longitude: NaN }));
  assert.ok(!equipos.tieneUbicacion({ latitude: "NaN", longitude: "NaN" }));
  assert.ok(!equipos.tieneUbicacion({ latitude: 0, longitude: 0 }));
  assert.ok(!equipos.tieneUbicacion({ latitude: 95, longitude: 10 }));
  assert.ok(!equipos.tieneUbicacion(null));
});

test("REQ-176.2 nevera e invernadero nuevos traen sensores vacios, unidad y periodo", () => {
  const e = equipos.completarPorDefecto({ type: "Nevera" });
  assert.deepEqual(e.sensors, { sensorNumber: 0 });
  assert.equal(e.tempUnit, "C");
  assert.equal(e.operationMode, 5);
  const ya = equipos.completarPorDefecto({ tempUnit: "F", operationMode: 10, sensors: { sensorNumber: 2 } });
  assert.equal(ya.tempUnit, "F");
  assert.equal(ya.operationMode, 10);
  assert.equal(ya.sensors.sensorNumber, 2);
});

test("REQ-176.3 el asistente aplica los valores por defecto del tipo antes de guardar", () => {
  const i = CORE.indexOf("$scope.agregarEquipoDelAsistente");
  const bloque = CORE.slice(i, CORE.indexOf("};", CORE.indexOf("$scope.updateNewDevice();", i)));
  assert.ok(bloque.indexOf("$scope.setNewDeviceParams();") >= 0);
  assert.ok(bloque.indexOf("$scope.setNewDeviceParams();") < bloque.indexOf("$scope.updateNewDevice();"));
  assert.match(CORE, /case "Nevera":\s*case "Invernadero":\s*newColdRoom\(\)/);
});

test("REQ-176.4 una red de sensores nueva no trae un S0 de relleno", () => {
  const i = CORE.indexOf("newSensor = () =>");
  const bloque = CORE.slice(i, i + 600);
  assert.ok(bloque.indexOf('"0x0"') < 0);
  assert.match(bloque, /"sensorNumber": 0/);
});

test("REQ-176.5 la ubicacion es obligatoria en el alta", () => {
  const i = CORE.indexOf("$scope.faltaEnEquipo");
  assert.match(CORE.slice(i, i + 1500), /tieneUbicacion\(d\)\) faltan\.push\("ubicación"\)/);
});

test("REQ-176.6 el mapa no rompe la vista del equipo y crea los sensores nuevos", () => {
  assert.ok(CORE.indexOf('system.latitude != "NaN"') < 0);
  assert.match(CORE, /try \{\s*initializeSystemMap\(\$scope\.actualSystem\);\s*\} catch/);
  const i = CORE.indexOf("const addMarker = (campo) =>");
  const fin = CORE.indexOf("const agregarMarcadoresDeSensores", i);
  const bloque = CORE.slice(i, fin);
  // el menu del equipo se asigna antes de recorrer los sensores
  assert.ok(bloque.indexOf("bindPopup(getMarkerText(campo))") < bloque.lastIndexOf("agregarMarcadoresDeSensores(campo)"));
  // con el marcador ya existente tambien se agregan los sensores nuevos
  const existe = bloque.slice(bloque.indexOf("if (marker[campo.key]) {"), bloque.indexOf("return;"));
  assert.match(existe, /agregarMarcadoresDeSensores\(campo\)/);
  const f = CORE.slice(fin, fin + 600);
  assert.match(f, /!campo\.sensors\) return/);
});

test("REQ-176.7 maxVelocity se lee como numero (campo numerico de Ajustes)", () => {
  assert.match(CORE, /system\.maxVelocity = parseInt\(system\.maxVelocity\)/);
});
