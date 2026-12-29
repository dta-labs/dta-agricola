"use strict";

/**
 * REQ-188 - Iconos en la ventana de la estacion y fuente meteorologica del sistema (estacion cercana, Open-Meteo o ninguna).
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const est = require("../../assets/js/logic/estaciones.js");

const RAIZ = path.join(__dirname, "..", "..");
const HTML = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");
const CSS = fs.readFileSync(path.join(RAIZ, "assets", "css", "ventana.css"), "utf8");

test("REQ-188.1 Cada variable de la estacion tiene icono y tono; la ventana los muestra", () => {
  est.PARAMETROS.forEach(p => { assert.ok(p.icono, p.clave); assert.ok(p.tono, p.clave); });
  const fila = {};
  est.PARAMETROS.forEach(p => { fila[p.clave] = null; });
  Object.assign(fila, { tmax: 21, tmin: -2, pret: 0 });
  const ps = est.parametros(fila);
  assert.deepEqual(ps.map(p => [p.clave, p.icono, p.tono]), [["tmax", "thermostat", "calor"], ["tmin", "ac_unit", "frio"], ["pret", "umbrella", "agua"]]);
  assert.match(HTML, /<i class="material-icons estacion-parametro-icono" aria-hidden="true">\{\{ p\.icono \}\}<\/i>/);
  assert.match(HTML, /class="estacion-parametro tono-\{\{ p\.tono \}\}"/);
  assert.equal((HTML.match(/estacion-parametro-icono/g) || []).length >= 5, true, "actuales y del dia");
  assert.match(HTML, /<th class="tono-frio"><i class="material-icons estacion-th-icono" aria-hidden="true">ac_unit<\/i> T mín<\/th>/);
  assert.match(CSS, /\.bs \.estacion-parametro-icono \{/);
  assert.match(CSS, /\.bs \.tono-agua \{ --tono-estacion:/);
});

test("REQ-188.2 fuenteMeteo: elegida, o station/openmeteo segun lo guardado antes", () => {
  assert.equal(est.fuenteMeteo({ weatherSource: "none", station: { id: "_osm" } }), "none");
  assert.equal(est.fuenteMeteo({ weatherSource: "openmeteo" }), "openmeteo");
  assert.equal(est.fuenteMeteo({ station: { region: "NAMIQUIPA", id: "_osm" } }), "station");
  assert.equal(est.fuenteMeteo({ station: "_fac" }), "station");
  assert.equal(est.fuenteMeteo({}), "openmeteo");
  assert.equal(est.claveGuardada({ region: "NAMIQUIPA", id: "_osm" }), "unifrut:_osm");
  assert.equal(est.claveGuardada({ fuente: "jcas", id: "2" }), "jcas:2");
  assert.equal(est.claveGuardada(null), "");
});

test("REQ-188.3 cercanas: todas las redes, ordenadas por distancia, con texto y radio", () => {
  const lista = [
    { fuente: "jcas", id: "2", name: "JCAS 2", latitude: 28.64, longitude: -106.08 },
    { id: "_osm", name: "OSM", region: "NAMIQUIPA", latitude: 29.2, longitude: -107.4 },
    { fuente: "noaa", id: "X", name: "Lejos", latitude: 25, longitude: -100 },
    { fuente: "sih", id: "S", name: "Sin ubicación" }
  ];
  const c = est.cercanas(lista, { latitude: 28.63, longitude: -106.07 });
  assert.deepEqual(c.map(x => x.clave), ["jcas:2", "unifrut:_osm"]);
  assert.match(c[0].texto, /^JCAS 2 · JCAS \/ UACJ · 1\.\d km$/);
  assert.deepEqual(est.cercanas(lista, { latitude: "", longitude: "" }), []);
  assert.equal(est.cercanas(lista, { latitude: 28.63, longitude: -106.07 }, 1).length, 1);
});

test("REQ-188.4 estacionParaGuardar y normalizar conservan la estacion de otra red", () => {
  assert.deepEqual(est.estacionParaGuardar({ fuente: "jcas", id: "2", name: "JCAS 2", latitude: 28.6412345678, longitude: -106.08 }),
    { fuente: "jcas", id: "2", name: "JCAS 2", latitude: 28.641235, longitude: -106.08 });
  assert.deepEqual(est.estacionParaGuardar({ id: "_osm", region: "NAMIQUIPA", name: "OSM" }), { fuente: "unifrut", id: "_osm", region: "NAMIQUIPA", name: "OSM" });
  assert.equal(est.estacionParaGuardar(null), null);
  assert.equal(est.normalizar({ fuente: "jcas", id: "2", name: "JCAS 2" }, []).name, "JCAS 2");
});

test("REQ-188.5 core.js: estaciones cercanas al abrir Ajustes y al elegir 'Estación meteorológica cercana'", () => {
  const core = fs.readFileSync(path.join(RAIZ, "assets", "js", "core.js"), "utf8");
  assert.match(core, /\$scope\.actualizarEstacionesCercanas = \(\) => \{/);
  assert.match(core, /reglasEstaciones\(\)\.cercanas\(todasLasEstaciones\(\), punto, 12, 150\)/);
  assert.match(core, /closest\('\[href="#modalAdjust"\]'\)/);
  assert.match(core, /system\.weatherSource = __modulo\("estaciones"\)\.fuenteMeteo\(system\);/);
  assert.match(HTML, /ng-change="actualSystem\.weatherSource == 'station' && actualizarEstacionesCercanas\(\)"/);
});
