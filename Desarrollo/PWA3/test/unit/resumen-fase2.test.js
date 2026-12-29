"use strict";

/**
 * REQ-193 - Resumen, fase 2: estado general en el banner, una sola lista "Requiere tu atención" con la accion de cada
 * aviso, 5 indicadores (sin Pendientes) que cada enfoque por rol ve en su orden, clima con riesgos y "Mis cultivos" con
 * los que piden atencion primero.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const t = require("../../assets/js/logic/tablero.js");
const comp = require("../../assets/js/components/tablero/tablero.component.js");

const RAIZ = path.join(__dirname, "..", "..");
const leer = (...p) => fs.readFileSync(path.join(RAIZ, ...p), "utf8").replace(/\r\n/g, "\n");
const deps = {
  resumen: require("../../assets/js/logic/resumen.js"), panel: require("../../assets/js/logic/panel.js"),
  humedad: require("../../assets/js/logic/humedad.js"), medidor: require("../../assets/js/logic/medidor.js"),
  geo: require("../../assets/js/logic/geo.js"), frio: require("../../assets/js/logic/frio.js")
};
const ahora = new Date(2026, 5, 15, 12).getTime();
const con = (mapa) => (s) => Object.assign({ linea: "" }, mapa[s.key]);
const horas = Array.from({ length: 30 }, (_, i) => ahora + i * 3600000);

test("REQ-193 una sola lista: cada aviso lleva su accion y un id para marcarlo", () => {
  const sistemas = { a: { key: "a", name: "Abraham 8", type: "PC" }, b: { key: "b", name: "Belisario", type: "Estacionario" } };
  const d = t.tablero(sistemas, deps, { resumenDe: con({ a: { estado: "emergencia", mensaje: "Falla eléctrica" }, b: { estado: "atencion", mensaje: "Esperando confirmación" } }), ahora });
  assert.deepEqual(d.atiende.map(a => [a.titulo, a.accion]), [
    ["Abraham 8 · Falla eléctrica", "Revisar falla eléctrica en Abraham 8"],
    ["Belisario · Esperando confirmación", "Confirmar el riego en Belisario"]
  ]);
  assert.ok(d.atiende.every(a => a.id));
  assert.deepEqual([d.semaforo.titulo, d.semaforo.detalle], ["Atención necesaria", "1 problema crítico · 1 por revisar"]);
  // la falla es de un equipo de riego: el indicador de riego la cuenta
  assert.equal(d.kpis.fallasRiego, 1);
});

test("REQ-193 la helada de una red de sensores no es una falla del riego", () => {
  const red = { key: "r", name: "Huerta", type: "Sensor" };
  const d = t.tablero({ r: red }, deps, { resumenDe: con({ r: { estado: "emergencia", mensaje: "Helada en Sensor 1" } }), ahora });
  assert.deepEqual([d.kpis.fallasCriticas, d.kpis.fallasRiego], [1, 0]);
});

test("REQ-193 clima: calor, lluvia y viento de las proximas 24 h; la helada primero", () => {
  const n = (v) => horas.map(() => v);
  let c = t.riesgosDelClima(horas, { temperatura: n(20), lluvia: n(0), probLluvia: n(10), viento: n(8) }, ahora);
  assert.deepEqual(c, { max: 20, lluviaMm: 0, probLluvia: 10, viento: 8, riesgos: [] });
  c = t.riesgosDelClima(horas, { temperatura: n(39), lluvia: n(0.5), probLluvia: n(20), viento: n(30) }, ahora);
  assert.deepEqual(c.riesgos.map(r => r.tipo), ["calor", "lluvia", "viento"]);   // 24 h x 0.5 mm = 12 mm
  assert.equal(c.riesgos[2].texto, "Viento de 30 km/h: no aplicar agroquímicos");
  assert.equal(t.riesgosDelClima([], {}, ahora), null);

  const sistemas = { a: { key: "a", name: "A", type: "PC" } };
  const resumenDe = con({ a: { estado: "ok", mensaje: "Sin alertas" } });
  let k = t.tablero(sistemas, deps, { resumenDe, ahora, clima: c, pronostico: { min: 12, instante: ahora + 6 * 3600000 } }).kpis.clima;
  assert.deepEqual([k.nivel, k.titulo, k.nota], ["atencion", "Calor extremo: 39 °C", "+2 riesgo · Mínima 12 °C · Máxima 39 °C"]);
  k = t.tablero(sistemas, deps, { resumenDe, ahora, clima: c, pronostico: { min: 0, instante: ahora + 6 * 3600000 }, umbralHelada: 2 }).kpis.clima;
  assert.deepEqual([k.nivel, k.titulo], ["emergencia", "Riesgo de helada"]);
  k = t.tablero(sistemas, deps, { resumenDe, ahora, clima: { max: 22, riesgos: [] }, pronostico: { min: 6, instante: ahora } }).kpis.clima;
  assert.deepEqual([k.nivel, k.titulo, k.nota], ["ok", "Sin riesgos próximos", "Mínima 6 °C · Máxima 22 °C"]);
  assert.equal(t.tablero(sistemas, deps, { resumenDe, ahora }).kpis.clima.titulo, "Sin pronóstico");
});

test("REQ-193 roles: cada enfoque tiene sus indicadores en su orden y nadie ve Pendientes", () => {
  const kpis = {};
  comp.ENFOQUES.forEach(e => { kpis[e.clave] = e.kpis; });
  assert.deepEqual(kpis, {
    todo: ["inteligencia", "riego", "suelo", "agua", "clima", "sanidad"], riego: ["inteligencia", "riego", "agua", "suelo", "clima"],
    agronomia: ["inteligencia", "suelo", "clima", "sanidad", "agua"], campo: ["riego", "inteligencia", "clima", "suelo"],
    admin: ["riego", "agua", "suelo", "sanidad", "clima", "inteligencia"]
  });
  comp.ENFOQUES.forEach(e => assert.ok(e.secciones.indexOf("toca") < 0, e.clave));
  const vm = new comp.Controlador();
  vm.elegirEnfoque("agronomia");
  assert.equal(vm.kpi("riego"), false);
  assert.equal(vm.ordenKpi("suelo"), 1);
  vm.elegirEnfoque("todo");
  vm.datos = { kpis: { fallasRiego: 1 } };
  assert.equal(vm.notaRiego(), "1 detenido por falla");
  const vista = leer("assets", "js", "components", "tablero", "tablero.html");
  for (const k of ["riego", "suelo", "agua", "clima", "sanidad"]) assert.match(vista, new RegExp(`ng-if="vm\\.kpi\\('${k}'\\)" ng-style="\\{ order: vm\\.ordenKpi\\('${k}'\\) \\}"`), k);
  assert.ok(!vista.includes("tablero-semaforo-cuentas"));   // el banner ya no repite cuentas
});

test("REQ-193/201 Mis cultivos: todos de una vez, los que piden atencion primero", () => {
  const vm = new comp.Controlador();
  vm.datos = { cultivos: [{ clave: "m", atencion: true }, { clave: "n", atencion: false }, { clave: "p", atencion: false }] };
  assert.deepEqual(vm.cultivosVisibles().map(c => c.clave), ["m", "n", "p"]);   // REQ-201: sin "Ver todos"
  assert.equal(vm.cultivosVisibles(), vm.cultivosVisibles());   // sin infdig
  assert.equal(vm.cultivosBien(), 2);
  const pivote = { key: "p", name: "Pivote", type: "PC", length: "100", plans: { a: { culture: "Nuez", starAngle: "0", endAngle: "360" } } };
  const d = t.tablero({ p: pivote }, deps, { resumenDe: con({ p: { estado: "ok", mensaje: "Sin alertas" } }), ahora });
  assert.equal(d.cultivos[0].atencion, false);
});

test("REQ-193 core pide calor, lluvia y viento a Open-Meteo y los pasa al resumen", () => {
  const core = leer("assets", "js", "core.js");
  assert.match(core, /hourly=temperature_2m,precipitation,precipitation_probability,wind_speed_10m/);
  assert.match(core, /clima: pronosticoClima, meteoDiario, registrosDeRiego, climaPorCelda, climaPorEstacion, ndviPorParcela, umbralHelada: umbral/);
  assert.match(core, /\[pronosticoNoche, pronosticoClima, meteoDiario, registrosDeRiego, climaPorCelda, climaPorEstacion, ndviPorParcela, eventosDelDia,/);
});
