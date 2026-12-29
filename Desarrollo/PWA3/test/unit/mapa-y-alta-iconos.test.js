"use strict";

/**
 * REQ-189 - "Agregar equipo" con los iconos del listado de equipos y onda en el mapa sobre el equipo seleccionado.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const RAIZ = path.join(__dirname, "..", "..");
const HTML = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");
const CORE = fs.readFileSync(path.join(RAIZ, "assets", "js", "core.js"), "utf8");
const CSS = fs.readFileSync(path.join(RAIZ, "assets", "css", "style.css"), "utf8");

test("REQ-189.1 Agregar equipo usa los iconos del listado (no las fotos)", () => {
  const i = HTML.indexOf('<div class="col s12 nuevo-equipo-tipos"');
  const alta = HTML.slice(i, HTML.indexOf("<!-- Paso 2: identificacion -->", i));
  assert.equal((alta.match(/class="card-image nuevo-equipo-icono tarjeta-equipo-icono"/g) || []).length, 6);
  ["Pv66.png", "AG7-Xtreme.png", "Gateway.png", "sensores.png", "Eq1.png"].forEach(f => assert.ok(!alta.includes(f), f));
  ["parcela.png", "Red-Sensores.png", "nieve.png", "pozo.png", "local_florist", 'class="pivote tarjeta-pivote"'].forEach(f => assert.ok(alta.includes(f), f));
});

test("REQ-189.2 El equipo seleccionado emite una onda suave en el mapa", () => {
  assert.match(CORE, /const marcarEquipoSeleccionado = \(\) => \{/);
  assert.match(CORE, /el\.classList\.toggle\("marcador-equipo-seleccionado", clave === actual\)/);
  assert.match(CORE, /m\.setIcon\(crearIconoDeEquipo\(html\)\);\s*marcarEquipoSeleccionado\(\);/);
  assert.match(CORE, /\$timeout\(\(\) => marcarEquipoSeleccionado\(\), 0\);/);
  assert.match(CSS, /\.marcador-equipo-seleccionado \.marcador-equipo::before,/);
  assert.match(CSS, /animation: senal-equipo 2\.4s/);
  // REQ-189 (ajuste): contraste con cualquier fondo: trazo del color del estado, borde blanco y sombra oscura
  assert.match(CSS, /border: 3px solid var\(--estado, #20b2aa\);/);
  assert.match(CSS, /box-shadow: 0 0 0 1px rgba\(255, 255, 255, 0\.9\), 0 0 6px 2px rgba\(0, 0, 0, 0\.55\);/);
  assert.doesNotMatch(CSS, /\.marcador-equipo-seleccionado \.marcador-equipo-pin \{/, "el pin seleccionado queda como siempre");
  assert.match(CSS, /@keyframes senal-equipo/);
  assert.match(CSS, /@media \(prefers-reduced-motion: reduce\) \{\s*\.marcador-equipo-seleccionado/);
});
