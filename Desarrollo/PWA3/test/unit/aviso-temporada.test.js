"use strict";

/** REQ-208 - Aviso de temporada (Navidad 2026): ventana con la imagen al iniciar la app, en su periodo. */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const a = require("../../assets/js/components/comunes/aviso-temporada/aviso-temporada.component.js");

const RAIZ = path.join(__dirname, "..", "..");
const leer = (...p) => fs.readFileSync(path.join(RAIZ, ...p), "utf8").replace(/\r\n/g, "\n");

test("REQ-208 solo en su periodo y si no se oculto", () => {
  assert.equal(a.avisoVigente(a.AVISOS, "2026-12-25").id, "navidad-2026");
  assert.equal(a.avisoVigente(a.AVISOS, "2027-01-06").id, "navidad-2026");
  assert.equal(a.avisoVigente(a.AVISOS, "2026-12-19"), null);
  assert.equal(a.avisoVigente(a.AVISOS, "2027-01-07"), null);
  assert.equal(a.avisoVigente(a.AVISOS, "2026-12-25", id => id === "navidad-2026"), null);
  assert.ok(fs.existsSync(path.join(RAIZ, "assets", "images", "avisos", "navidad-2026.jpg")));
});

test("REQ-208 se abre al terminar la carga, una vez por sesion; 'No volver a mostrar' lo oculta", () => {
  const almacen = () => { const d = {}; return { getItem: k => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = v; }, d }; };
  const local = almacen(), sesion = almacen();
  const $window = { localStorage: local, sessionStorage: sesion, document: { getElementById: () => null, querySelector: () => null } };
  const $timeout = (fn) => fn();
  const $document = Object.assign([{ querySelector: () => null }], { on() {}, off() {} });
  const RealDate = Date;
  global.Date = class extends RealDate { constructor(...x) { super(...(x.length ? x : [2026, 11, 25, 20])); } };
  try {
    const vm = new a.Controlador($window, $timeout, $document);
    vm.$onInit();
    assert.equal(vm.abierto, true);
    assert.equal(sesion.d["dta-aviso-visto:navidad-2026"], "1");
    vm.noVolver = true;
    vm.cerrar();
    assert.equal(vm.abierto, false);
    assert.equal(local.d["dta-aviso-oculto:navidad-2026"], "1");
    const otra = new a.Controlador({ ...$window, sessionStorage: almacen() }, $timeout, $document);
    otra.$onInit();
    assert.equal(otra.abierto, false);   // ocultado en este dispositivo
  } finally {
    global.Date = RealDate;
  }
  const html = leer("index.html");
  assert.match(html, /<dta-aviso-temporada><\/dta-aviso-temporada>/);
  assert.match(html, /aviso-temporada\.component\.js\?v=/);
  assert.match(html, /aviso-temporada\.css\?v=/);
  const plantilla = leer("assets", "js", "components", "comunes", "aviso-temporada", "aviso-temporada.html");
  assert.match(plantilla, /ng-click="vm\.cerrar\(\)" role="dialog" aria-modal="true"/);
  assert.match(plantilla, /<span>No volver a mostrar<\/span>/);
});
