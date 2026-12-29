"use strict";

/**
 * REQ-182 - Estaciones meteorologicas en el mapa: icono, agrupacion por zona visible y menu (dia, historial, como llegar).
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const est = require("../../assets/js/logic/estaciones.js");

const RAIZ = path.join(__dirname, "..", "..");
const HTML = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");
const CORE = fs.readFileSync(path.join(RAIZ, "assets", "js", "core.js"), "utf8");
const CATALOGO = JSON.parse(fs.readFileSync(path.join(RAIZ, "assets", "data", "estaciones.json"), "utf8"));

test("REQ-182.1 las 29 estaciones del respaldo tienen coordenadas en la zona de UNIFRUT", () => {
  assert.equal(est.conUbicacion(CATALOGO).length, 29);
  CATALOGO.forEach(e => {
    assert.ok(e.latitude > 27.5 && e.latitude < 30 && e.longitude > -108.5 && e.longitude < -106, e.id);
  });
  const qtl = est.buscar(CATALOGO, "_qtl");
  assert.deepEqual([qtl.latitude, qtl.longitude, qtl.altitude], [28.444819, -106.87776, 2029]);
});

test("REQ-182.2 /stations sin coordenadas toma las del respaldo; con coordenadas propias se respetan", () => {
  const firebase = est.desdeFirebase({ NAMIQUIPA: { _osm: "Óscar Soto Maynez", _x: { name: "Nueva", lat: 29.1, lng: -107.2 } } });
  assert.deepEqual(firebase[1], { id: "_x", name: "Nueva", region: "NAMIQUIPA", latitude: 29.1, longitude: -107.2 });
  const completo = est.completarCoordenadas(firebase, CATALOGO);
  assert.equal(completo[0].latitude, 29.037127);
  assert.equal(completo[0].longitude, -107.50185);
  assert.equal(completo[1].latitude, 29.1);
  assert.ok(!("latitude" in firebase[0]));   // no modifica el original
  assert.equal(est.coordenadasDe({ latitude: "", longitude: "" }), null);
  assert.equal(est.coordenadasDe({ latitude: 0, longitude: 0 }), null);
});

test("REQ-182.3 agrupar por celdas de pantalla: juntas se agrupan, separadas no", () => {
  const g = est.agrupar([{ x: 10, y: 10, estacion: "a" }, { x: 40, y: 30, estacion: "b" }, { x: 300, y: 10, estacion: "c" }, { x: NaN, y: 1, estacion: "x" }], 56);
  assert.deepEqual(g.map(x => x.estaciones), [["a", "b"], ["c"]]);
  assert.deepEqual([g[0].x, g[0].y], [25, 20]);
  assert.deepEqual(est.agrupar([], 56), []);
  // solo las de la zona visible, y se recalcula al mover o acercar el mapa
  assert.match(CORE, /\.filter\(e => limites\.contains\(\[e\.latitude, e\.longitude\]\)\)/);
  // REQ-184: al mover o acercar se redibuja y se pide el catalogo de las redes para la zona nueva
  assert.match(CORE, /map\.on\("moveend zoomend", \(\) => \{\s*dibujarEstaciones\(\);\s*clearTimeout\(esperaCatalogo\);\s*esperaCatalogo = setTimeout\(pedirCatalogoDeRedes, 600\);/);
  assert.match(CORE, /iniciarCapaEstaciones\(\);   \/\/ REQ-182/);
});

test("REQ-182.4 respuesta de estaciones.php: numeros, dia mas reciente con datos y parametros", () => {
  const filas = est.filasDeRespuesta([
    { estacion: "Quinta Lupita", fecha: "2026-12-20", tmax: "19.71", htmax: "15:20", tmin: "-3.225", htmin: "7:01", tprom: "7.09", hmax: "71.7", hmin: "8.76", vprom: "4.3", vmax: "30.1", vdir: "Oeste", rad: ".178", pret: "0", eto: "2.355" },
    { estacion: "Quinta Lupita", fecha: "2026-12-21", tmax: "0", tmin: "0", tprom: "0", hmax: "0", hmin: "0", rad: "0", pret: "0", eto: "0" },
    { estacion: "Promedio / Totales", fecha: "", tmax: "1" }
  ]);
  assert.equal(filas.length, 2);
  assert.equal(filas[0].rad, 0.178);
  assert.equal(filas[1].vacia, true);
  const dia = est.ultimoDia(filas);
  assert.equal(dia.fecha, "2026-12-20");
  const p = est.parametros(dia);
  assert.deepEqual(p.map(x => x.clave), ["tmax", "tmin", "tprom", "hmax", "hmin", "vprom", "vmax", "rad", "pret", "eto"]);
  assert.equal(p[0].detalle, "a las 15:20");
  assert.equal(p.find(x => x.clave === "vmax").detalle, "Oeste");
  assert.equal(p.find(x => x.clave === "rad").unidad, "kW/m²");
  // sin viento (estaciones.php anterior) no se muestran esas filas
  assert.ok(!est.parametros(est.filasDeRespuesta([{ fecha: "2026-12-20", tmax: "1" }])[0]).some(x => x.clave === "vprom"));
  assert.equal(est.urlDeConsulta("https://dtaamerica.com/ws/estaciones.php", { id: "_qtl", region: "CUAUHTEMOC" }, "2026-12-14", "2026-12-21"),
    "https://dtaamerica.com/ws/estaciones.php?fi=2026-12-14&ff=2026-12-21&tp=Hora&re=CUAUHTEMOC&es=_qtl");
  assert.equal(est.fechaIso(new Date(2026, 0, 5)), "2026-01-05");
  assert.equal(est.diasAntes(new Date(2026, 0, 1), 1), "2025-12-31");
});

test("REQ-182.5 menu de la estacion: parametros del dia, historial y como llegar; ventana y CSP", () => {
  assert.match(CORE, /opcion\("hoy", "today", "Parámetros del día"\)/);
  assert.match(CORE, /opcion\("historial", "equalizer", "Historial"\)/);
  assert.match(CORE, /<span>Cómo llegar<\/span><small>Google Maps<\/small>/);
  assert.equal(est.urlComoLlegar({ latitude: 28.444819, longitude: -106.87776 }),
    "https://www.google.com/maps/dir/?api=1&destination=28.444819,-106.877760&travelmode=driving");
  const m = HTML.slice(HTML.indexOf('<div id="modalEstacion"'), HTML.indexOf('<div id="modalNotificaciones"'));
  assert.match(m, /ng-click="verModoEstacion\('hoy'\)"/);
  assert.match(m, /ng-click="verModoEstacion\('historial'\)"/);
  assert.match(m, /<canvas id="graficaEstacion"><\/canvas>/);
  assert.match(m, /type="date" class="form-control" ng-model="estacionVista\.desde"/);
  assert.doesNotMatch(m, /\sstyle="/);
  assert.match(HTML, /connect-src[^;"]*https:\/\/dtaamerica\.com/);
  assert.match(CORE, /const METEO_URL = "https:\/\/dtaamerica\.com\/ws\/meteo\/estaciones\.php";/);   // REQ-184
  assert.match(CORE, /if \(error instanceof TypeError\) throw new Error\("no se pudo conectar con el servidor de estaciones"\);/);
});

test("REQ-182.6 estaciones.php: CORS para la app y viento/horas", () => {
  const php = fs.readFileSync(path.join(RAIZ, "..", "WS", "estaciones.php"), "utf8");
  assert.match(php, /header\("Access-Control-Allow-Origin: \*"\);/);   // REQ-183: datos publicos, cualquier origen
  assert.match(php, /"vdir"\s*=> \$celda\(11\)/);
  assert.match(php, /"htmax"\s*=> \$celda\(3\)/);
});
