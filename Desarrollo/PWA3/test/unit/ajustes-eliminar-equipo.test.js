"use strict";

/**
 * REQ-179 - Ajustes del sistema: boton Eliminar (oculta el equipo) entre Cancelar y Editar; Editar actua sobre todos los
 * campos menos Instalacion e Id del equipo.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const equipos = require("../../assets/js/logic/equipos.js");

const RAIZ = path.join(__dirname, "..", "..");
const HTML = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");
const CORE = fs.readFileSync(path.join(RAIZ, "assets", "js", "core.js"), "utf8");
const FUNCIONES = fs.readFileSync(path.join(RAIZ, "functions", "index.js"), "utf8");
const AJUSTES = HTML.slice(HTML.indexOf('<div id="modalAdjust"'), HTML.indexOf('<div id="modalSuelo"'));

test("REQ-179.1 / REQ-183 estaOculto: deleted = true (active = false solo si ademas tiene deletedAt)", () => {
  assert.ok(equipos.estaOculto({ deleted: true }));
  assert.ok(equipos.estaOculto({ deleted: "true" }));
  assert.ok(equipos.estaOculto({ active: false, deletedAt: "2026-12-20T10:00:00Z" }));   // eliminado con REQ-179
  // REQ-183: "active" ya existia en los equipos; un false sin deletedAt NO es eliminado
  assert.ok(!equipos.estaOculto({ active: false }));
  assert.ok(!equipos.estaOculto({ active: "false" }));
  assert.ok(!equipos.estaOculto({ active: true }));
  assert.ok(!equipos.estaOculto({}));
  assert.ok(!equipos.estaOculto(null));
});

test("REQ-179.2 los botones van Cancelar, Eliminar, Editar, Confirmar", () => {
  const c = AJUSTES.indexOf('aria-label="Cancelar"');
  const e = AJUSTES.indexOf('id="btnEliminarEquipo"');
  const ed = AJUSTES.indexOf('aria-label="Editar"');
  const ok = AJUSTES.indexOf('ng-click="setMachineConfig()"');
  assert.ok(c > 0 && c < e && e < ed && ed < ok);
  assert.match(AJUSTES, /id="btnEliminarEquipo" ng-click="ocultarEquipo\(\)"/);
});

test("REQ-179.3 Editar bloquea y desbloquea todos los campos; Instalacion e Id no son campos", () => {
  const campos = AJUSTES.match(/<(input|select)\b[^>]*ng-model="[^"]+"[^>]*>/g);
  assert.ok(campos.length >= 13);
  for (const c of campos) {
    if (c.startsWith("<select")) assert.match(c, /ng-disabled="ajustes\.bloqueados"/, c);
    else assert.match(c, /ng-readonly="ajustes\.bloqueados"/, c);
  }
  assert.ok(!/ng-model="actualSystem\.(key|installation)"/.test(AJUSTES));
  assert.match(AJUSTES, /\{\{ actualSystem\.installation\s*\}\}/);
  assert.match(AJUSTES, /\{\{ actualSystem\.key \}\}/);
  assert.ok(!/"edit"|edit = /.test(AJUSTES));
  assert.deepEqual(equipos.CAMPOS_DE_AJUSTES.filter(c => c === "key" || c === "installation"), []);
});

test("REQ-179.4 Cancelar deshace lo editado sin guardar", () => {
  const sis = { key: "K", name: "Uno", latitude: 1, station: { region: "A", id: "1" } };
  const copia = equipos.copiaDeAjustes(sis);
  sis.name = "Dos"; sis.station.id = "2"; sis.tempUnit = "F";
  equipos.restaurarAjustes(sis, copia);
  assert.equal(sis.name, "Uno");
  assert.equal(sis.station.id, "1");
  assert.ok(!("tempUnit" in sis));
  assert.equal(sis.key, "K");
  assert.match(AJUSTES, /aria-label="Cancelar"|ng-click="bloquearAjustes\(\)"/);
});

test("REQ-179.5 eliminar marca deleted = true (sin borrar) y la app y las alertas ignoran el equipo", () => {
  const i = CORE.indexOf("$scope.ocultarEquipo = () =>");
  const f = CORE.slice(i, CORE.indexOf("$scope.setMachineConfig = () =>", i));
  assert.match(f, /sistema\.deleted = true;/);
  assert.ok(!/sistema\.active = false;/.test(f));
  assert.match(f, /\$scope\.setMachineSettings\(sistema\)/);
  assert.ok(!/\.remove\(|eliminarSistema|delete \$scope\.systems/.test(f.replace(/quitarEquipoDeLaVista[\s\S]*?\)\)/, "")));
  // REQ-180: el administrador si los ve
  assert.match(CORE, /if \(__modulo\("equipos"\)\.estaOculto\(sistema\) && !__modulo\("roles"\)\.veEliminados\(rolEnSistema\(locationKey\)\)\) \{[^\n]*\n\s*quitarEquipoDeLaVista\(locationKey\);/);
  assert.match(FUNCIONES, /const estaOculto = \(settings\) =>/);
  assert.equal((FUNCIONES.match(/estaOculto\(/g) || []).length, 4);   // los 4 disparadores de alertas
});
