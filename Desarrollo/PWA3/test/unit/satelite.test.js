"use strict";

/**
 * REQ-089 - Vista satelital (NDVI): geometria, URL, parcelas del usuario y opciones de la interfaz.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const s = require("../../assets/js/logic/satelite.js");
const geo = require("../../assets/js/logic/geo.js");

const RAIZ = path.join(__dirname, "..", "..");
const HTML = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8").replace(/\r\n/g, "\n");
const CORE = fs.readFileSync(path.join(RAIZ, "assets", "js", "core.js"), "utf8").replace(/\r\n/g, "\n");
const plantilla = n => fs.readFileSync(path.join(RAIZ, "assets", "js", "components", "sistema", n, n + ".html"), "utf8");

const P = [[28.60, -106.10], [28.61, -106.10], [28.61, -106.09], [28.60, -106.09]];

test("REQ-089 Web Mercator ida y vuelta", () => {
  for (const [lat, lng] of [[28.6, -106.1], [-34.6, -58.4], [0, 0], [60, 10]]) {
    const m = s.aMercator(lat, lng);
    const g = s.aLatLng(m[0], m[1]);
    assert.ok(Math.abs(g[0] - lat) < 1e-9 && Math.abs(g[1] - lng) < 1e-9, lat + "," + lng);
  }
});

test("REQ-089 caja, tamaño (~5 m/px, acotado) y recorte del poligono dentro de la imagen", () => {
  const caja = s.cajaDePuntos(P);
  const [w, h] = s.tamanoImagen(caja);
  assert.ok(w > 150 && w < 260 && h > 180 && h < 300, w + "x" + h);   // ~1 km x 1.1 km + 4 % de margen, a 5 m/px
  const puntos = s.puntosEnImagen(P, caja, w, h).split(" ").map(p => p.split(",").map(Number));
  puntos.forEach(([x, y]) => assert.ok(x > 0 && x < w && y > 0 && y < h, "dentro de la imagen"));
  assert.ok(puntos[1][1] < puntos[0][1], "el norte queda arriba (y hacia abajo)");
  assert.deepEqual(s.tamanoImagen(s.cajaDePuntos([[28.6, -106.1], [28.6001, -106.0999], [28.6, -106.0999]])), [32, 32], "minimo 32 px");
  const grande = s.cajaDePuntos([[28, -107], [29, -106]]);
  assert.ok(s.tamanoImagen(grande).every(n => n === 1024), "maximo 1024 px");
  assert.equal(s.cajaDePuntos([]), null);
});

test("REQ-089 circulo del pivote: centrado y con el radio en metros sobre el terreno", () => {
  const caja = s.cajaDeCirculo(28.6, -106.1, 400);
  const [w, h] = s.tamanoImagen(caja);
  const c = s.circuloEnImagen(28.6, -106.1, 400, caja, w, h);
  assert.ok(Math.abs(c.cx - w / 2) < 1 && Math.abs(c.cy - h / 2) < 1, "centrado");
  assert.ok(Math.abs(c.r * 2 - w / 1.08) < 2, "el diametro ocupa la imagen menos el margen");
});

test("REQ-089 URL: servicio, render NDVI, rectangulo en EPSG:3857 y PNG transparente", () => {
  const caja = s.cajaDePuntos(P);
  const url = s.urlNdvi(caja, 211, 240);
  assert.match(url, /^https:\/\/sentinel\.arcgis\.com\/arcgis\/rest\/services\/Sentinel2\/ImageServer\/exportImage\?/);
  assert.match(url, /bboxSR=3857&imageSR=3857&size=211,240&format=png&transparent=true/);
  // REQ-112: paleta propia (NDVI B4/B8 -> Remap -> Colormap); el render de Esri queda de respaldo.
  assert.ok(url.includes("renderingRule=" + encodeURIComponent(JSON.stringify(s.reglaNdvi()))));
  assert.ok(s.urlNdvi(caja, 211, 240, true).includes("renderingRule=" + encodeURIComponent('{"rasterFunction":"NDVI Colormap"}')));
  assert.ok(url.length < 2500, "URL corta: " + url.length);
  const [[sur, oeste], [norte, este]] = s.limites(caja);
  assert.ok(sur < 28.6 && norte > 28.61 && oeste < -106.1 && este > -106.09);
});

test("REQ-089 parcelas del usuario: areas de sensores y parcelas de estacionarios con contorno valido", () => {
  const sistemas = {
    RED: { type: "Sensor", sensors: { sensorNumber: 2, S0: { poligon: P }, S1: { poligon: [[1, 1], [2, 2]] } } },
    EST: { type: "Estacionario", plots: { p0: { poligon: P }, p1: { poligon: "" }, nombre: {} } },
    PIV: { type: "PC", plans: {} }
  };
  const lista = s.parcelasDelUsuario(sistemas, geo.normalizarPoligono, geo.esPoligonoValido);
  assert.deepEqual(lista.map(x => x.clave), ["REDS0", "ESTp0"]);
  assert.deepEqual(s.parcelasDelUsuario(null, geo.normalizarPoligono, geo.esPoligonoValido), []);
});

test("REQ-089 menu lateral: 'Vista satelital' antes de 'Usuarios', solo en pivote central, red de sensores y estacionario", () => {
  const vista = HTML.indexOf("</i> Vista satelital");
  const usuarios = HTML.indexOf('href="#modalUsuarios" ng-show="authUser && selectedWindow == \'sistema\'"');
  assert.ok(vista > 0 && vista < usuarios);
  assert.match(HTML, /ng-click="alternarVistaSatelital\(\)"\s+ng-show="authUser && selectedWindow == 'sistema' && \(actualSystem\.type == 'PC' \|\| actualSystem\.type == 'Sensor' \|\| actualSystem\.type == 'Estacionario'\)"/);
});

test("REQ-089 barras flotantes: Satelite entre Sensores/Planes y Usuarios; Usuarios oculto en el celular", () => {
  for (const n of ["panel-sensores", "panel-estacionario"]) {
    const t = plantilla(n);
    const config = t.indexOf("modalConfig"), sat = t.indexOf("<b>Satélite</b>"), usuarios = t.indexOf("modalUsuarios");
    assert.ok(config > 0 && config < sat && sat < usuarios, n + ": orden");
    assert.match(t, /<td class="panel-s-e30 hide-on-small-only" ng-click="vm\.alAbrir\(\{ \$modal: 'modalUsuarios' \}\)"/, n);
    assert.match(t, /ng-click="vm\.alSatelite\(\)" role="button" ng-class="\{ 'panel-opcion-activa': vm\.sateliteActivo \}"/, n);
    // REQ-090: el texto se alinea con "Historial" (mismo tipo de icono, misma compensacion).
    assert.match(t, /<div class="center-align panel-s-e24">\s*<b>Satélite<\/b>/, n);
  }
  assert.equal((HTML.match(/satelite-activo="vistaSatelital" al-satelite="alternarVistaSatelital\(\)"/g) || []).length, 2);
});

test("REQ-089/196 core: solo las areas del equipo seleccionado; capa debajo de las parcelas", () => {
  assert.match(CORE, /satelite\.areasDelEquipo\(\$scope\.actualSystem, geo\.normalizarPoligono, geo\.esPoligonoValido, geo\.esCoordenadaValida\)/);
  assert.ok(!/satelite\.areasDelUsuario\(\$scope\.systems/.test(CORE), "ya no se piden las de todos los equipos");
  assert.match(CORE, /capaNdviDe\(satelite\.cajaDeArea\(a\), a\.circulo \? a\.circulo : \{ puntos: a\.puntos \}, pedida === true\)/);   // REQ-158/159
  assert.match(CORE, /map\.getPane\("ndvi"\)\.style\.zIndex = 350;/);
  assert.match(CORE, /L\.svgOverlay\(svgNdvi\(url, ancho, alto, forma, respaldo, satelite\.urlFechaReciente\(caja\), pedida\), satelite\.limites\(caja\), \{ pane: "ndvi", interactive: false \}\)/);
  assert.match(CORE, /imagen\.setAttribute\("clip-path", `url\(#\$\{id\}\)`\);/, "recortada al contorno");
  assert.match(CORE, /al cambiar de sistema se apaga/);
});

test("REQ-092 con la imagen satelital, las parcelas solo muestran el borde (sin relleno que cambie sus colores)", () => {
  const css = fs.readFileSync(path.join(RAIZ, "assets", "css", "style.css"), "utf8");
  // REQ-110: el estado de la parcela vuelve encima de la imagen, tenue (0.2), para que se vean ambos.
  assert.match(css, /\.mapa-ndvi \.leaflet-overlay-pane path \{\s*fill-opacity: 0\.12 !important;/);
});

test("REQ-112 paleta NDVI rojo-amarillo-verde (como los servicios satelitales), tramos de 0.05 y respaldo", () => {
  const rojo = s.colorDeNdvi(0.05), amarillo = s.colorDeNdvi(0.42), verde = s.colorDeNdvi(0.85);
  assert.ok(rojo[0] > 150 && rojo[1] < 90 && rojo[2] < 90, "bajo: rojo " + rojo);
  assert.ok(amarillo[0] > 220 && amarillo[1] > 200 && amarillo[2] < 160, "medio: amarillo " + amarillo);
  assert.ok(verde[1] > verde[0] && verde[1] > verde[2], "alto: verde " + verde);
  const r = s.reglaNdvi();
  assert.equal(r.rasterFunction, "Colormap");
  const remap = r.rasterFunctionArguments.Raster;
  assert.equal(remap.rasterFunction, "Remap");
  assert.deepEqual(remap.rasterFunctionArguments.Raster, { rasterFunction: "NDVI", rasterFunctionArguments: { VisibleBandID: 3, InfraredBandID: 7 } });
  assert.equal(remap.rasterFunctionArguments.OutputValues.length, r.rasterFunctionArguments.Colormap.length);
  assert.deepEqual(remap.rasterFunctionArguments.InputRanges.slice(0, 4), [0, 80, 80, 85]);
  assert.equal(remap.rasterFunctionArguments.InputRanges.at(-1), 201);
  assert.match(CORE, /if \(respaldo && !imagen\.dataset\.respaldo\) \{/, "si falla, el render de Esri");
});

test("REQ-112 numero en el centro de cada parcela del estacionario y barra verde en el listado", () => {
  assert.match(CORE, /marker\[campo\.key \+ idx \+ "-num"\] = L\.marker\(poligons\[campo\.key \+ idx\]\.getCenter\(\), \{[\s\S]*?interactive: false/);
  // REQ-113: el mismo verde en el listado y en los sistemas.
  const css = fs.readFileSync(path.join(RAIZ, "assets", "css", "style.css"), "utf8");
  assert.match(css, /\.top-navbar\.barra-superior \{[^}]*background: linear-gradient\(90deg, #12392a 0%, #1b4d38 100%\) !important;/);
  assert.doesNotMatch(HTML, /barra-listado/);
});
