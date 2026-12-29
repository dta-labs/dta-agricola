"use strict";

/**
 * REQ-206 - Zoom del mapa base: Esri World Imagery hasta su ultimo nivel con imagen en la zona (18, o 19-20 donde lo
 * tiene) y, pasado ese nivel, ampliacion de la ultima imagen hasta el nivel 21 (Leaflet maxNativeZoom), con aviso.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const sat = require("../../assets/js/logic/satelite.js");

const RAIZ = path.join(__dirname, "..", "..");
const leer = (...p) => fs.readFileSync(path.join(RAIZ, ...p), "utf8").replace(/\r\n/g, "\n");

test("REQ-206 tesela y URL de disponibilidad de Esri", () => {
  assert.deepEqual(sat.teselaDe(0, 0, 1), { x: 1, y: 1 });
  const t = sat.teselaDe(28.19, -105.47, 19);
  assert.equal(sat.urlDisponibilidadEsri(28.19, -105.47, 19),
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tilemap/19/" + t.y + "/" + t.x + "/1/1?f=json");
  assert.equal(sat.hayImagenEsri({ data: [1] }), true);
  assert.equal(sat.hayImagenEsri({ data: [0] }), false);
  assert.equal(sat.hayImagenEsri({ error: {} }), null);
});

test("REQ-206 ultimo nivel con imagen (sin saltos) y factor de ampliacion", () => {
  assert.equal(sat.nivelNativo({}), 18);
  assert.equal(sat.nivelNativo({ 19: true, 20: false }), 19);
  assert.equal(sat.nivelNativo({ 19: true, 20: true }), 20);
  assert.equal(sat.nivelNativo({ 19: false, 20: true }), 18);   // si falta el 19 no vale el 20
  assert.equal(sat.nivelNativo({ 19: null }), 18);              // no se sabe: lo seguro
  assert.deepEqual([sat.factorAmpliacion(17, 18), sat.factorAmpliacion(18, 18), sat.factorAmpliacion(20, 18), sat.factorAmpliacion(21, 19)], [1, 1, 4, 4]);
  assert.equal(sat.ZOOM_MAXIMO, 21);
});

test("REQ-206 mapa: capa con maxZoom 21 y maxNativeZoom por zona, aviso de ampliacion y CSP", () => {
  const core = leer("assets", "js", "core.js");
  assert.match(core, /maxZoom: sat\.ZOOM_MAXIMO,\n            maxNativeZoom: sat\.ZOOM_NATIVO_BASE,/);
  assert.match(core, /map\.setMaxZoom\(sat\.ZOOM_MAXIMO\);/);
  assert.match(core, /capaBase\.options\.maxNativeZoom = nivel; capaBase\.redraw\(\);/);
  assert.match(core, /"Imagen ampliada ×" \+ factor \+ " · sin más detalle"/);
  assert.match(core, /map\.on\("zoomend moveend", revisarNitidez\);/);
  const csp = leer("index.html").match(/connect-src[^;]*/)[0];
  assert.ok(csp.includes("https://server.arcgisonline.com"));
});
