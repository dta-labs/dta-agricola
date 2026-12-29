"use strict";

/**
 * REQ-178 - Al eliminar un sensor de una red, su marcador y su parcela salen del mapa sin recargar.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const CORE = fs.readFileSync(path.join(__dirname, "..", "..", "assets", "js", "core.js"), "utf8");

function cargarLimpieza() {
  const ini = CORE.indexOf("    const quitarSensoresQueYaNoEstan = (campo) => {");
  const fin = CORE.indexOf("\n    };", ini) + 7;
  const codigo = CORE.slice(ini, fin) + "\nreturn quitarSensoresQueYaNoEstan;";
  const quitados = [];
  const map = { removeLayer: (capa) => quitados.push(capa.nombre) };
  const marker = {}, poligons = {};
  const fn = new Function("map", "marker", "poligons", codigo)(map, marker, poligons);
  return { fn, marker, poligons, quitados };
}

test("REQ-178.1 quita el marcador del sensor eliminado y deja los demas y los de otras redes", () => {
  const { fn, marker, quitados } = cargarLimpieza();
  marker.RED = { nombre: "equipo" };
  marker["0xA1"] = { nombre: "A1", _dtaRed: "RED" };
  marker["0xA2"] = { nombre: "A2", _dtaRed: "RED" };
  marker["0xB1"] = { nombre: "B1", _dtaRed: "OTRA" };
  fn({ key: "RED", type: "Sensor", sensors: { sensorNumber: 1, S0: { id: "0xA2" } } });
  assert.deepEqual(quitados, ["A1"]);
  assert.deepEqual(Object.keys(marker).sort(), ["0xA2", "0xB1", "RED"]);
});

test("REQ-178.2 sin sensores quita todos los de la red; quita las parcelas de posiciones que ya no existen", () => {
  const { fn, marker, poligons, quitados } = cargarLimpieza();
  marker["0xA1"] = { nombre: "A1", _dtaRed: "RED" };
  ["S0", "S1", "S1-rayas"].forEach(c => { poligons["RED" + c] = { nombre: c }; });
  poligons.REDXS1 = { nombre: "otra red" };
  fn({ key: "RED", type: "Sensor", sensors: { sensorNumber: 1, S0: { id: "0xA2" } } });
  assert.deepEqual(quitados.sort(), ["A1", "S1", "S1-rayas"]);
  assert.ok(poligons.REDS0 && poligons.REDXS1);
  fn({ key: "RED", type: "Sensor", sensors: { sensorNumber: 0 } });
  assert.ok(!poligons.REDS0);
});

test("REQ-178.3 se limpia al actualizar el mapa y el pin abre su sensor por Id (no por posicion)", () => {
  assert.match(CORE, /quitarSensoresQueYaNoEstan\(campo\);\s*\/\/ REQ-178[^\n]*\n\s*agregarMarcadoresDeSensores\(campo\);/);
  assert.match(CORE, /marker\[sensor\.id\]\._dtaRed = campo\.key;/);
  assert.match(CORE, /sensorVivoPorId\(campo\.key, id\)/);
});
