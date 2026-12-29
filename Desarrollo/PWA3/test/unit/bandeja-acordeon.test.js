"use strict";

/**
 * REQ-181 - Ventana Notificaciones: Sin leer e Historial como acordeon; "Avisos de todos los equipos" para
 * administrador y desarrollador.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const RAIZ = path.join(__dirname, "..", "..");
const HTML = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");
const CORE = fs.readFileSync(path.join(RAIZ, "assets", "js", "core.js"), "utf8");
const CSS = fs.readFileSync(path.join(RAIZ, "assets", "css", "ventana.css"), "utf8");
const M = HTML.slice(HTML.indexOf('<div id="modalNotificaciones"'), HTML.indexOf("REQ-045", HTML.indexOf('<div id="modalNotificaciones"')));

test("REQ-181.1 Sin leer e Historial se abren y cierran; al abrir la ventana: Sin leer abierto, Historial cerrado", () => {
  assert.match(M, /id="acordeonSinLeer" ng-click="alternarSeccionBandeja\('sinLeer'\)"\s*aria-expanded="\{\{ seccionesBandeja\.sinLeer \? 'true' : 'false' \}\}"/);
  assert.match(M, /id="acordeonHistorial" ng-click="alternarSeccionBandeja\('historial'\)"/);
  assert.match(M, /<div id="bandejaSinLeer" ng-show="seccionesBandeja\.sinLeer">/);
  assert.match(M, /<div id="bandejaHistorial" ng-show="seccionesBandeja\.historial">/);
  assert.match(CORE, /\$scope\.abrirNotificaciones = \(\) => \{\s*\$scope\.seccionesBandeja = \{ sinLeer: true, historial: false \};/);
  const $scope = { seccionesBandeja: { sinLeer: true, historial: false } };
  const i = CORE.indexOf("$scope.alternarSeccionBandeja = ");
  new Function("$scope", CORE.slice(i, CORE.indexOf("\n", i)))($scope);
  $scope.alternarSeccionBandeja("historial");
  $scope.alternarSeccionBandeja("sinLeer");
  assert.deepEqual($scope.seccionesBandeja, { sinLeer: false, historial: true });
  assert.match(CSS, /\.bs \.ventana-acordeon \{/);
});

test("REQ-181.2 interruptor 'Avisos de todos los equipos' solo para administrador y desarrollador", () => {
  assert.match(M, /id="opcionAvisosTodos" ng-if="accedeATodosLosEquipos\(\)" ng-click="alternarAvisosDeTodos\(\)"\s*role="switch"/);
  assert.match(M, /Avisos de todos los equipos/);
  const prefs = M.indexOf("> Preferencias");
  assert.ok(prefs > 0 && M.indexOf('id="opcionAvisosTodos"') > prefs);
  assert.match(CORE, /\$scope\.accedeATodosLosEquipos = \(\) => __modulo\("roles"\)\.accedeATodos\(perfilPropio\(\)\);/);
});

test("REQ-181.3 apagado (por defecto): sin avisos locales de equipos a los que no esta vinculado", () => {
  assert.match(CORE, /processingAlerts = \(locationKey\) => \{[\s\S]{0,200}if \(!avisosPermitidos\(locationKey\)\) return;/);
  const i = CORE.indexOf("const avisosPermitidos");
  const f = CORE.slice(i, CORE.indexOf("};", i) + 2);
  const probar = (accede, todos, sistemas, clave) => {
    const $scope = { accedeATodosLosEquipos: () => accede, avisosDeTodos: () => todos, authUser: { email: "a@b.c" },
      userLocations: { "a@b-c": { systems: sistemas } } };
    return new Function("$scope", "convertDotToDash", f + "\nreturn avisosPermitidos;")($scope, (x) => x.replace(/\./g, "-"))(clave);
  };
  assert.equal(probar(false, false, {}, "E1"), true);      // usuario normal: siempre
  assert.equal(probar(true, false, {}, "E1"), false);      // admin/dev con el interruptor apagado
  assert.equal(probar(true, true, {}, "E1"), true);        // encendido
  assert.equal(probar(true, false, { E1: "propietario" }, "E1"), true);   // vinculado a ese equipo
  assert.match(CORE, /"avisosTodosLosEquipos:" \+/);
});
