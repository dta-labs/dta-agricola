"use strict";

/**
 * REQ-184 - Estaciones de varias redes (UNIFRUT, JCAS/UACJ, CONAGUA SIH, NOAA NCEI, Meteostat, Synoptic) via WS/meteo.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const est = require("../../assets/js/logic/estaciones.js");

const RAIZ = path.join(__dirname, "..", "..");
const HTML = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");
const CORE = fs.readFileSync(path.join(RAIZ, "assets", "js", "core.js"), "utf8");
const CSS = fs.readFileSync(path.join(RAIZ, "assets", "css", "style.css"), "utf8");

test("REQ-184.1 seis redes con nombre y color; clave unica fuente:id", () => {
  assert.deepEqual(Object.keys(est.FUENTES), ["unifrut", "jcas", "sih", "noaa", "meteostat", "synoptic"]);
  assert.equal(est.claveDe({ fuente: "jcas", id: "2" }), "jcas:2");
  assert.equal(est.claveDe({ id: "_qtl" }), "unifrut:_qtl");      // el catalogo local (UNIFRUT) no trae fuente
  for (const f of Object.keys(est.FUENTES)) assert.match(CSS, new RegExp("\\.marcador-estacion-" + f + " \\{ background: #"));
});

test("REQ-184.2 catalogo del servidor: solo estaciones validas; celdas de 2 grados", () => {
  const lista = est.desdeServidor({ estaciones: [
    { fuente: "jcas", id: 2, name: "CHIH_JCAS", latitude: 28.64, longitude: -106.078, region: "Chihuahua", altitude: 1415 },
    { fuente: "otra", id: "x", latitude: 28, longitude: -106 },
    { fuente: "sih", id: "AGZCH", latitude: "", longitude: "" },
    { fuente: "noaa", id: "MXM00076840", name: "Temosachi Obs", latitude: 28.95, longitude: -107.8167, actualizada: "2026-12-09" }
  ] });
  assert.equal(lista.length, 2);
  assert.deepEqual(lista[0], { fuente: "jcas", id: "2", name: "CHIH_JCAS", region: "Chihuahua", latitude: 28.64, longitude: -106.078, altitude: 1415 });
  assert.equal(lista[1].actualizada, "2026-12-09");
  assert.deepEqual(est.desdeServidor(null), []);
  const c = est.celdas({ s: 28.3, w: -107.2, n: 29.1, e: -105.5 }, 2);
  assert.deepEqual(c.map(x => x.clave), ["28,-108", "28,-106"]);
  assert.equal(est.urlDeCatalogo("https://x/meteo/estaciones.php", c[0]), "https://x/meteo/estaciones.php?accion=catalogo&bbox=28,-108,30,-106");
  assert.equal(est.urlDeDatos("https://x/m.php", { fuente: "sih", id: "AGZCH" }, "2026-12-14", "2026-12-21"),
    "https://x/m.php?accion=datos&fuente=sih&id=AGZCH&fi=2026-12-14&ff=2026-12-21");
});

test("REQ-184.3 filas con humedad promedio, evaporacion, presion, dia estimado y periodo; solo parametros con dato", () => {
  const filas = est.filasDeRespuesta([
    { fecha: "2026-12-20", tmax: 17, tmin: -4, tprom: -3, pret: 0, evap: 1.2, hprom: null },
    { fecha: "2026-12-21", tprom: 10.9, hprom: 38.4, pres: 1016.4, pret: 0, modelo: true, periodo: "últimas 24 h" }
  ]);
  assert.equal(filas[0].evap, 1.2);
  assert.equal(filas[1].modelo, true);
  assert.equal(filas[1].periodo, "últimas 24 h");
  assert.deepEqual(est.parametros(filas[0]).map(p => p.clave), ["tmax", "tmin", "tprom", "pret", "evap"]);
  assert.deepEqual(est.parametros(filas[1]).map(p => p.clave), ["tprom", "hprom", "pret", "pres"]);
  // un dia solo con lluvia 0 no cuenta como dia con datos
  assert.equal(est.filasDeRespuesta([{ fecha: "2026-12-19", pret: 0 }])[0].vacia, true);
});

test("REQ-184.4 la app pide el catalogo por zona y los datos al servidor WS/meteo", () => {
  assert.match(CORE, /const METEO_URL = "https:\/\/dtaamerica\.com\/ws\/meteo\/estaciones\.php";/);
  assert.match(CORE, /reglasEstaciones\(\)\.celdas\(zona, CELDA_CATALOGO_GRADOS\)\.filter\(c => !celdasPedidas\.has\(c\.clave\)\)\s*\.sort\(\(a, b\) => distancia\(a\) - distancia\(b\)\)\.slice\(0, maximo\)/);
  assert.match(CORE, /pedirCatalogoDeZona\(\{ s: b\.getSouth\(\), w: b\.getWest\(\), n: b\.getNorth\(\), e: b\.getEast\(\) \}, 16\);/);   // REQ-188
  assert.match(CORE, /if \(!map \|\| map\.getZoom\(\) < ZOOM_MINIMO_CATALOGO\) return;/);
  assert.match(CORE, /reglasEstaciones\(\)\.urlDeDatos\(METEO_URL, estacion, desde, hasta\)/);
  assert.match(CORE, /consultarEstacion\(vista\.estacion, reglasEstaciones\(\)\.diasAntes\(new Date\(\), 7\), vista\.hoy\)/);
  const m = HTML.slice(HTML.indexOf('<div id="modalEstacion"'), HTML.indexOf('<div id="modalNotificaciones"'));
  assert.match(m, /ng-if="estacionVista\.modo == 'hoy' && estacionVista\.actual && !estacionVista\.cargando"/);
  assert.match(m, /\{\{ estacionVista\.nota \}\}/);
  assert.match(m, /Fuente: \{\{ estacionVista\.fuente \}\}/);
  assert.match(m, /\{\{ humedadDeFila\(f\) \}\}/);
  assert.doesNotMatch(m, /\sstyle="/);
});

test("REQ-184.5 WS/meteo: punto de acceso, seis fuentes, CORS y claves fuera de public_html", () => {
  const WS = path.join(RAIZ, "..", "WS", "meteo");
  const php = fs.readFileSync(path.join(WS, "estaciones.php"), "utf8");
  assert.match(php, /header\('Access-Control-Allow-Origin: \*'\);/);
  assert.match(php, /\$accion === 'catalogo'/);
  assert.match(php, /\$accion === 'datos'/);
  for (const f of ["Unifrut", "Jcas", "Sih", "Noaa", "Meteostat", "Synoptic"]) assert.ok(fs.existsSync(path.join(WS, "fuentes", f + ".php")), f);
  const cfg = fs.readFileSync(path.join(WS, "config.php"), "utf8");
  assert.match(cfg, /define\('METEO_CLAVES_FILE', dirname\(__DIR__, 3\) \. '\/meteo_claves\.json'\);/);
  for (const d of ["cache", "tools", "test"]) assert.match(fs.readFileSync(path.join(WS, d, ".htaccess"), "utf8"), /Require all denied/);
});
