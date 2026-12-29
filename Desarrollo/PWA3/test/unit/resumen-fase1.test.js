"use strict";

/**
 * REQ-192 - Resumen, fase 1: suelo saturado como exceso de agua, caudal con unidad explicita, "Riesgo bajo" en
 * plagas y equipos inactivos (7 dias o mas sin reportar) fuera de la lista diaria, visibles en Campo y Administración.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const t = require("../../assets/js/logic/tablero.js");
const componente = require("../../assets/js/components/tablero/tablero.component.js");

const RAIZ = path.join(__dirname, "..", "..");
const leer = (...p) => fs.readFileSync(path.join(RAIZ, ...p), "utf8").replace(/\r\n/g, "\n");
const deps = {
  estado: require("../../assets/js/logic/estado.js"),
  resumen: require("../../assets/js/logic/resumen.js"), panel: require("../../assets/js/logic/panel.js"),
  humedad: require("../../assets/js/logic/humedad.js"), medidor: require("../../assets/js/logic/medidor.js"),
  geo: require("../../assets/js/logic/geo.js"), frio: require("../../assets/js/logic/frio.js")
};
const ahora = new Date(2026, 5, 15, 12).getTime();
const con = (mapa) => (s) => Object.assign({ linea: "" }, mapa[s.key]);
const fecha = (dias) => {   // formato del equipo: AAAAMMDD hhmmam
  const d = new Date(ahora - dias * 86400000);
  const h = d.getHours() % 12 || 12;
  return "" + d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0") + " " +
    String(h).padStart(2, "0") + String(d.getMinutes()).padStart(2, "0") + (d.getHours() >= 12 ? "pm" : "am");
};

test("REQ-192 caudal: con unidad la conversion es exacta; sin unidad, la regla anterior", () => {
  assert.equal(t.caudalM3h("50", "L/s"), 180);
  assert.equal(t.caudalM3h("180", "m³/h"), 180);
  assert.equal(t.caudalM3h("0.05", "m³/s"), 180);
  assert.equal(t.caudalM3h("0.5", "L/s"), 1.8);            // antes 0.5 se tomaba como m³/s: 1800 m³/h
  assert.equal(t.caudalM3h("50"), 180);                     // equipos guardados sin unidad
  assert.equal(t.caudalLps("180", "m³/h"), 50);
  const sistemas = { a: { key: "a", name: "Pivote", type: "PC", caudal: "200", caudalUnidad: "m³/h" } };
  const agua = t.tablero(sistemas, deps, { resumenDe: con({ a: { estado: "ok", mensaje: "Sin alertas", linea: "Operando (3°)" } }), ahora }).kpis.agua;
  assert.equal(agua.m3h, 200);
});

test("REQ-192 inactivos: 7 dias o mas sin reportar salen de la lista diaria y del banner", () => {
  const sistemas = {
    a: { key: "a", name: "Abraham", type: "PC", log: { update: fecha(1) } },
    b: { key: "b", name: "Viejo 1", type: "PC", log: { update: fecha(30) } },
    c: { key: "c", name: "Viejo 2", type: "PC", log: { update: fecha(8) } }
  };
  const sinCom = { estado: "atencion", mensaje: "Sin comunicación" };
  const d = t.tablero(sistemas, deps, { resumenDe: con({ a: sinCom, b: sinCom, c: sinCom }), ahora });
  const cats = d.atiende.map(a => [a.categoria, a.titulo]);
  assert.deepEqual(cats, [["comunicacion", "Abraham · Sin comunicación"], ["inactivo", "2 equipos inactivos · 7 días o más sin reportar"]]);
  assert.deepEqual(d.tocaHoy.map(i => i.texto), ["Revisar la conexión de Abraham"]);
  assert.deepEqual([d.alertas.revision, d.alertas.inactivos], [1, 2]);
  assert.equal(d.semaforo.detalle, "1 equipo pendiente de revisión");
  // tambien con hora de 24 h ("AAAAMMDD HH:MM")
  const d24 = t.tablero({ z: { key: "z", name: "Z", type: "PC", log: { update: "20260601 18:30" } } }, deps, { resumenDe: con({ z: sinCom }), ahora });
  assert.equal(d24.atiende[0].categoria, "inactivo");
  // sin la fecha no se puede saber: sigue como "sin comunicacion"
  const sinFecha = t.tablero({ x: { key: "x", name: "X", type: "PC" } }, deps, { resumenDe: con({ x: sinCom }), ahora });
  assert.equal(sinFecha.atiende[0].categoria, "comunicacion");
});

test("REQ-192 roles: los inactivos solo en Campo y Administración", () => {
  const ve = {};
  componente.ENFOQUES.forEach(e => { ve[e.clave] = !e.avisos || e.avisos.indexOf("inactivo") >= 0; });
  assert.deepEqual(ve, { todo: false, riego: false, agronomia: false, campo: true, admin: true });
  // Todo sigue viendo lo demas
  const todo = componente.ENFOQUES.filter(e => e.clave === "todo")[0].avisos;
  ["critico", "agronomia", "comunicacion", "confirmacion"].forEach(c => assert.ok(todo.indexOf(c) >= 0, c));
});

test("REQ-192 suelo saturado: exceso de agua en Mis cultivos y en el indicador", () => {
  const red = { key: "r", name: "Huerta", type: "Sensor", latitude: 28.6,
    sensors: { sensorNumber: 2, S0: { id: "1", type: "WM", culture: "Maíz" }, S1: { id: "2", type: "WM", culture: "Maíz" } },
    log: { dataRaw: JSON.stringify(["5", "NaN", "NaN", "NaN", "NaN", "NaN", "NaN", "NaN", "45", "NaN", "NaN", "NaN", "NaN", "NaN", "NaN", "NaN"]) } };
  const d = t.tablero({ r: red }, deps, { resumenDe: con({ r: { estado: "ok", mensaje: "Sin alertas" } }), ahora });
  assert.deepEqual([d.kpis.sectoresActivos, d.kpis.sectoresOptimos, d.kpis.sectoresSecos, d.kpis.sectoresExceso], [2, 1, 0, 1]);
  const maiz = d.cultivos.filter(c => c.nombre === "Maíz")[0];
  assert.deepEqual([maiz.estado, maiz.texto], ["exceso", "Exceso de agua"]);
});

test("REQ-192 vista: nota del suelo, unidad del caudal y versiones", () => {
  const html = leer("assets", "js", "components", "tablero", "tablero.html");
  assert.match(html, /vm\.datos\.kpis\.estados\.suelo\.texto/);   // REQ-198: el estado en palabras sustituye a la nota
  assert.match(html, /c\.estado == 'exceso' \? 'water'/);
  const Ctrl = componente.Controlador;
  const vm = new Ctrl();
  vm.datos = { kpis: { sectoresActivos: 24, sectoresOptimos: 14, sectoresSecos: 6, sectoresExceso: 2, sectoresEnReposo: 0 } };
  assert.equal(vm.notaSuelo(), "14 de 24 sectores bien · 6 secos · 2 con exceso");
  const index = leer("index.html");
  assert.match(index, /id="editCaudalUnidad" ng-model="actualSystem\.caudalUnidad"/);
  assert.doesNotMatch(index, /Caudal \(m<sup>3<\/sup>\/s\)/);
  const core = leer("assets", "js", "core.js");
  assert.match(core, /system\.caudal = parseFloat\(system\.caudal\)/);
  assert.match(core, /caudalLps\(sistema\.caudal, sistema\.caudalUnidad\)/);
  assert.match(leer("assets", "js", "logic", "equipos.js"), /"caudal", "caudalUnidad"/);
});
