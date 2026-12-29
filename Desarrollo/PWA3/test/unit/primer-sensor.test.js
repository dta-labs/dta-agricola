"use strict";

/**
 * REQ-177 - Red de sensores, nevera o invernadero sin sensores: se abre solo el asistente "Agregar sensor".
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const equipos = require("../../assets/js/logic/equipos.js");

const CORE = fs.readFileSync(path.join(__dirname, "..", "..", "assets", "js", "core.js"), "utf8");

test("REQ-177.1 solo los equipos de sensores sin sensores piden el primero", () => {
  for (const tipo of ["Sensor", "Nevera", "Invernadero"]) {
    assert.ok(equipos.necesitaPrimerSensor({ type: tipo }, "propietario"), tipo + " sin sensors");
    assert.ok(equipos.necesitaPrimerSensor({ type: tipo, sensors: { sensorNumber: 0 } }, "propietario"));
    assert.ok(equipos.necesitaPrimerSensor({ type: tipo, sensors: { sensorNumber: "0" } }, ""));
    assert.ok(!equipos.necesitaPrimerSensor({ type: tipo, sensors: { sensorNumber: 1 } }, "propietario"));
  }
  for (const tipo of ["PC", "PL", "Estacionario", "Pozo"]) {
    assert.ok(!equipos.necesitaPrimerSensor({ type: tipo }, "propietario"), tipo);
  }
  assert.ok(!equipos.necesitaPrimerSensor(null, "propietario"));
});

test("REQ-177.2 solo para quien puede agregar sensores", () => {
  const red = { type: "Sensor", sensors: { sensorNumber: 0 } };
  // REQ-180: quien puede operar el equipo (el trabajador tambien agrega sensores)
  for (const rol of ["propietario", "administrador", "desarrollador", "trabajador", "", undefined]) assert.ok(equipos.necesitaPrimerSensor(red, rol), String(rol));
  for (const rol of ["observador", "tecnico", "invitado"]) assert.ok(!equipos.necesitaPrimerSensor(red, rol), rol);
});

test("REQ-177.3 se ofrece al abrir el equipo, no en cada actualizacion de datos", () => {
  assert.match(CORE, /\$scope\.selectSystem = \(system, desdeActualizacion = false\) =>/);
  assert.match(CORE, /if \(!desdeActualizacion\) ofrecerPrimerSensor\(\);/);
  assert.match(CORE, /\$scope\.selectSystem\(sistema, true\);/);
  const i = CORE.indexOf("const ofrecerPrimerSensor");
  const f = CORE.slice(i, i + 800);
  assert.match(f, /\$scope\.iniciarNuevoSensor\(\);\s*abrirModal\("modalNuevoSensor"\);/);
});

test("REQ-177.4 tras el alta se abre el equipo nuevo; tras eliminar el ultimo sensor se pide otro", () => {
  const alta = CORE.indexOf("sessionStorage.setItem(ABRIR_TRAS_ALTA, String($scope.newDevice.key))");
  assert.ok(alta > 0 && CORE.indexOf("location.reload();", alta) - alta < 200);
  assert.match(CORE, /equipoPorAbrirTrasAlta\(\) === locationKey/);
  const i = CORE.indexOf("$scope.deleteActualSensor = () =>");
  const f = CORE.slice(i, CORE.indexOf("function deleteActualSensor()", i));
  assert.match(f, /ofrecerPrimerSensor\(\);/);
});
