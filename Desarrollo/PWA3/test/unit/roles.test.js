"use strict";

/**
 * REQ-180 - Roles: Administrador (root), Desarrollador, Tecnico; eliminar (ocultar) solo propietario y administrador.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const roles = require("../../assets/js/logic/roles.js");

const RAIZ = path.join(__dirname, "..", "..");
const HTML = fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");
const CORE = fs.readFileSync(path.join(RAIZ, "assets", "js", "core.js"), "utf8");
const FUNCIONES = fs.readFileSync(path.join(RAIZ, "functions", "index.js"), "utf8");

test("REQ-180.1 equivalencias: administrador = propietario, desarrollador = trabajador, tecnico = observador", () => {
  assert.equal(roles.equivalente("administrador"), "propietario");
  assert.equal(roles.equivalente("desarrollador"), "trabajador");
  assert.equal(roles.equivalente("tecnico"), "observador");
  assert.equal(roles.equivalente("Técnico"), "observador");
  assert.equal(roles.equivalente("cualquiera"), "observador");
  assert.equal(roles.equivalente(""), "propietario");   // recien creado, aun sin roles cargados
});

test("REQ-180.2 permisos por rol", () => {
  const tabla = {
    propietario:   [true, true, true, false],
    administrador: [true, true, true, true],
    desarrollador: [false, true, false, false],
    trabajador:    [false, true, false, false],
    observador:    [false, false, false, false],
    tecnico:       [false, false, false, false],
  };
  for (const rol of Object.keys(tabla)) {
    assert.deepEqual([roles.puedeGestionar(rol), roles.puedeOperar(rol), roles.puedeEliminarEquipo(rol), roles.veEliminados(rol)], tabla[rol], rol);
  }
});

test("REQ-180.3 administrador y desarrollador no aparecen en la ventana Usuarios", () => {
  const usuarios = {
    "a@x-com": { alias: "Ana", role: "propietario" }, "r@x-com": { alias: "Root", role: "administrador" },
    "d@x-com": { alias: "Dev", role: "desarrollador" }, "t@x-com": { alias: "Tec", role: "tecnico" }
  };
  assert.deepEqual(Object.keys(roles.usuariosVisibles(usuarios)).sort(), ["a@x-com", "t@x-com"]);
  assert.match(HTML, /ng-repeat="reg in usuariosVisibles\(actualSystem\.key\)"/);
  assert.match(HTML, /\[\{\{ nombreRol\(reg\.role\) \}\}\]/);
  assert.ok(!HTML.includes("isSystemOfRole("));
});

test("REQ-180.4 el tecnico solo llega por invitacion; administrador y desarrollador no se invitan", () => {
  assert.deepEqual(roles.INVITABLES, ["propietario", "trabajador", "observador", "tecnico"]);
  const inv = HTML.slice(HTML.indexOf('<select id="newUserRole"'), HTML.indexOf("</select>", HTML.indexOf('<select id="newUserRole"')));
  assert.match(inv, /value="tecnico"/);
  assert.ok(!/value="administrador"|value="desarrollador"/.test(inv));
  assert.match(CORE, /reglasRoles\(\)\.INVITABLES\.indexOf\(\$scope\.newUserRole\) < 0/);
});

test("REQ-180.5 rol global solo en profile.role: el administrador siempre control total; el desarrollador = trabajador", () => {
  assert.equal(roles.rolGlobal({ role: "Administrador" }), "administrador");
  assert.equal(roles.rolGlobal({ role: "desarrollador" }), "desarrollador");
  assert.equal(roles.rolGlobal({ rol: "Propietario" }), "");          // profile.rol no se emplea
  assert.equal(roles.rolGlobal(null), "");
  for (const r of ["", "observador", "tecnico", "trabajador", "propietario"]) {
    const admin = roles.rolEfectivo(r, "administrador");
    assert.equal(admin, "administrador", r);
    assert.ok(roles.puedeGestionar(admin) && roles.puedeOperar(admin) && roles.puedeEliminarEquipo(admin) && roles.veEliminados(admin));
    const dev = roles.rolEfectivo(r, "desarrollador");
    assert.equal(dev, "desarrollador", r);
    assert.deepEqual([roles.puedeGestionar(dev), roles.puedeOperar(dev), roles.puedeEliminarEquipo(dev), roles.veEliminados(dev)],
      [roles.puedeGestionar("trabajador"), roles.puedeOperar("trabajador"), roles.puedeEliminarEquipo("trabajador"), roles.veEliminados("trabajador")]);
  }
  assert.equal(roles.rolEfectivo("tecnico", ""), "tecnico");
  assert.ok(roles.accedeATodos({ role: "administrador" }) && roles.accedeATodos({ role: "Desarrollador" }));
  assert.ok(!roles.accedeATodos({ rol: "Propietario" }) && !roles.accedeATodos(undefined));
  assert.match(CORE, /reglasRoles\(\)\.rolEfectivo\(enEquipo, reglasRoles\(\)\.rolGlobal\(ubicaciones && ubicaciones\.profile\)\)/);
  assert.match(CORE, /veEliminados\(rolEnSistema\(locationKey\)\)/);
});

test("REQ-180.6 observador y tecnico no pueden actuar: se bloquean las escrituras", () => {
  assert.match(CORE, /if \(system && bloquearSiNoPuedeOperar\(system\.key\)\) return Promise\.resolve\(false\);/);
  assert.match(CORE, /if \(\$scope\.actualSystem && bloquearSiNoPuedeOperar\(\$scope\.actualSystem\.key\)\) return;/);
});

test("REQ-180.7 eliminar: propietario y administrador; el administrador ve los eliminados con punto rojo y puede restaurar", () => {
  assert.match(HTML, /id="btnEliminarEquipo" ng-click="ocultarEquipo\(\)"\s*ng-show="puede\('eliminar'\) && !esEquipoEliminado\(actualSystem\)"/);
  assert.match(HTML, /id="btnRestaurarEquipo" ng-click="restaurarEquipo\(\)"/);
  assert.match(HTML, /<span class="tarjeta-equipo-eliminado" ng-if="esEquipoEliminado\(system\)"/);
  assert.match(CORE, /if \(!reglasRoles\(\)\.puedeEliminarEquipo\(rolEnSistema\(sistema\.key\)\)\) return;/);
  const css = fs.readFileSync(path.join(RAIZ, "assets", "css", "style.css"), "utf8");
  assert.match(css, /\.tarjeta-equipo-eliminado \{[^}]*right: 10px;[^}]*bottom: 10px;[^}]*background: #e53935;/);
});

test("REQ-180.8 administrador y desarrollador ven todos los equipos sin estar vinculados", () => {
  const FB = fs.readFileSync(path.join(RAIZ, "assets", "js", "firebaseComm.js"), "utf8");
  assert.match(FB, /function listarTodosLosSistemas\(\)/);
  assert.match(FB, /\/systems\.json\?shallow=true&auth=/);
  assert.match(FB, /firebase\.database\(\)\.ref\("users"\)\.once\("value"\)/);   // si las reglas aun no lo permiten
  assert.match(CORE, /if \(__modulo\("roles"\)\.accedeATodos\(usuario && usuario\.profile\)\) \{\s*listarTodosLosSistemas\(\)/);
  assert.match(CORE, /__equipos\(\)\.cargar\(claves, \{/);
  // al crear un equipo no se vinculan (ni users/{email}/systems ni systems/{id}/users)
  assert.match(CORE, /if \(!reglasRoles\(\)\.accedeATodos\(\$scope\.userProfile\)\) \{\s*await updateDeviceUsers\(/);
  assert.ok(!/linkGlobalRolesOnNewSystem|syncGlobalRoles|roles-globales/.test(FUNCIONES));
  assert.ok(!fs.existsSync(path.join(RAIZ, "functions", "roles-globales.js")));
  // reglas: solo administrador/desarrollador leen la lista de /systems
  const reglas = JSON.parse(fs.readFileSync(path.join(RAIZ, "database.rules.json"), "utf8"));
  assert.match(reglas.rules.systems[".read"], /child\('profile'\)\.child\('role'\)\.val\(\)\.matches\(\/\^\(administrador\|Administrador\|desarrollador\|Desarrollador\)\$\/\)/);
  assert.equal(reglas.rules.users[".indexOn"], undefined);
});
