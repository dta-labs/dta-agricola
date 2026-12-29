"use strict";

/**
 * REQ-207 - BD de cultivos v3 (datos/cultivos/cultivos.json) y su lectura en la PWA y las Cloud Functions.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const cultivos = require("../../assets/js/logic/cultivos.js");
const decision = require("../../assets/js/logic/decision.js");

const RAIZ = path.join(__dirname, "..", "..");
const BD = JSON.parse(fs.readFileSync(path.join(RAIZ, "datos", "cultivos", "cultivos.json"), "utf8"));
const FICHAS = Object.keys(BD).filter(k => k !== "metadata").map(k => [k, BD[k]]);
const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const sinAcentos = t => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

test("REQ-207 metadata: version 3 con notas, tipos de plan y grupos", () => {
  assert.equal(BD.metadata.schemaVersion, 3);
  assert.equal(BD.metadata.version, "3.0");
  assert.ok(BD.metadata.notes.length >= 5);
  assert.deepEqual(Object.keys(BD.metadata.tiposPlan).sort(), ["c", "f", "m", "n", "p", "r", "s"]);
  const enGrupos = Object.values(BD.metadata.grupos).flat().sort();
  assert.deepEqual(enGrupos, FICHAS.map(([k]) => k).sort());
});

test("REQ-207 cada ficha conserva los campos de v2.3 y agrega los nuevos", () => {
  for (const [k, c] of FICHAS) {
    for (const campo of ["culture", "detail", "diseases", "plan", "price", "owner", "calendar", "Kc", "indices", "rootDepth", "p", "biomass"]) {
      assert.ok(campo in c, k + " sin " + campo);
    }
    for (const campo of ["grupo", "cientifico", "familia", "ciclo", "satelite", "temperaturas", "nutricion", "revision"]) {
      assert.ok(campo in c, k + " sin " + campo);
    }
    for (const e of ["EMERGENCIA", "VEGETATIVO", "PRODUCCION", "MADUREZ"]) {
      assert.ok(c.Kc[e] >= 0.1 && c.Kc[e] <= 1.4, k + " Kc " + e);
    }
    for (const [ik, r] of Object.entries(c.indices)) assert.ok(r[0] < r[1], k + " indice " + ik);
  }
});

test("REQ-207 plagas: nombre valido como clave de Firebase, sin repetir, con sintomas y rangos coherentes", () => {
  for (const [k, c] of FICHAS) {
    assert.ok(c.diseases.length > 0, k + " sin plagas");
    const nombres = new Set();
    for (const d of c.diseases) {
      assert.doesNotMatch(d.name, /[.#$/[\]]/, k + ": " + d.name);
      assert.ok(!nombres.has(d.name), k + " repetida " + d.name);
      nombres.add(d.name);
      assert.ok(d.sintomas && d.manejo && d.phase, k + ": " + d.name + " sin sintomas, manejo o fase");
      for (const [a, b] of [["Tmin", "Tmax"], ["Rhmin", "Rhmax"], ["Msmin", "Msmax"]]) {
        assert.equal(a in d, b in d, k + " " + d.name + " " + a);
        if (a in d) assert.ok(d[a] < d[b], k + " " + d.name + " " + a + " >= " + b);
      }
    }
  }
  // errores de la BD anterior corregidos
  assert.ok(BD.agave.diseases.every(d => !("Tmax" in d) || d.Tmax <= 50), "agave Tmax 100");
  assert.ok(BD.cana_azucar.diseases.every(d => !("Tmin" in d) || d.Tmin < d.Tmax), "caña Tmin > Tmax");
  assert.ok(FICHAS.every(([, c]) => c.diseases.every(d => !/cebblanca/i.test(d.name))));
});

test("REQ-207 plan: dias ascendentes o meses validos; riego con lamina numerica; anuales con siembra y cosecha", () => {
  for (const [k, c] of FICHAS) {
    for (const e of c.plan) {
      assert.ok(["n", "p", "s", "r", "f", "m", "c"].includes(e.type), k + " tipo " + e.type);
      const dia = String(e.day);
      if (e.type === "n" || dia === "") continue;
      const m = dia.match(/^(-?\d+)(~(-?\d+))?$/);
      if (m) assert.ok(m[3] === undefined || Number(m[1]) <= Number(m[3]), k + " rango invertido " + dia + " " + e.action);
      else assert.ok(dia.split("~").every(x => MESES.includes(x)), k + " dia no reconocido " + dia);
      if (e.type === "r") assert.match(e.dose, /^\d+(~\d+)?$/, k + " " + e.action);
    }
    if (c.ciclo === "anual") {
      assert.ok(c.plan.some(e => e.type === "s") && c.plan.some(e => e.type === "c"), k);
    }
  }
});

test("REQ-207 cultivos pedidos: presentes y con hortalizas, legumbres y berries por separado", () => {
  const nombres = new Set(FICHAS.map(([, c]) => sinAcentos(c.culture)));
  for (const n of ["alfalfa", "pino", "zacate", "mezquite", "roble", "cafe", "banana", "platano", "cana de azucar", "cardamomo", "mango", "aguacate",
    "fresa", "frambuesa", "zarzamora", "arandano", "arroz", "pina", "cacao", "apio", "repollo", "melon", "sandia", "calabaza", "chile",
    "frijol", "garbanzo", "chicharo", "haba", "ejote", "lenteja", "soya", "cacahuate", "tomate", "lechuga", "brocoli", "zanahoria", "papa", "cebolla"]) {
    assert.ok(nombres.has(n), "falta " + n);
  }
  const grupos = BD.metadata.grupos;
  assert.ok(grupos.hortaliza.length >= 20 && grupos.leguminosa.length >= 7 && grupos.berry.length === 4 && grupos.forestal.length === 3);
});

test("REQ-207 compatibilidad: todos los cultivos de la BD anterior siguen existiendo con el mismo nombre", () => {
  const anteriores = ["Agave", "Aguacate", "Algodón", "Avena", "Brócoli", "Café", "Caña de azúcar", "Cebada", "Cebolla", "Chile", "Cítricos",
    "Durazno", "Frambuesa", "Fresa", "Frijol", "Jalapeño", "Jalapeno", "Lechuga", "Maíz", "Manzana", "Nuéz", "Papa", "Plátano", "Sorgo", "Tomate", "Trigo", "Vid", "Zanahoria"];
  const unico = cultivos.catalogoUnico(BD);
  for (const n of anteriores) assert.ok(cultivos.cultivoPorNombre(unico, n), "no se encuentra " + n);
  assert.equal(cultivos.corregirNombre("Nuéz"), "Nuez");
});

test("REQ-207 catalogoUnico: un cultivo por nombre, sin metadata, con las plagas de todas sus variantes", () => {
  const unico = cultivos.catalogoUnico(BD);
  const nombres = Object.values(unico).map(c => c.culture);
  assert.equal(new Set(nombres).size, nombres.length);
  assert.ok(!("metadata" in unico));
  const manzana = cultivos.cultivoPorNombre(unico, "manzana");
  assert.deepEqual(manzana.variantes.sort(), ["manzana_est", "manzana_prod"]);
  assert.equal(manzana.variante, "establecimiento", "el plan con dias (para programar el riego) es el de establecimiento");
  const todas = new Set(BD.manzana_est.diseases.concat(BD.manzana_prod.diseases).map(d => d.name));
  assert.equal(manzana.diseases.length, todas.size);
  assert.equal(cultivos.cultivoPorNombre(unico, "Arroz").variante, "ciclo medio");
  assert.equal(cultivos.cultivoPorNombre(unico, "Jalapeño").variantes.length, 2);
  // idempotente (la PWA lo aplica sobre el catalogo ya unificado)
  assert.deepEqual(Object.keys(cultivos.catalogoUnico(unico)).sort(), Object.keys(unico).sort());
  assert.deepEqual(cultivos.catalogoUnico(null), {});
});

test("REQ-207 alertas: un nombre anterior de la plaga pasa al nombre actual", () => {
  const manzana = cultivos.cultivoPorNombre(cultivos.catalogoUnico(BD), "Manzana");
  const r = cultivos.alertasConNombresActuales({ "Mancha de fuego (Erwinia amylovora)": true, "Otra": false }, manzana);
  assert.equal(r.cambios, 1);
  assert.deepEqual(r.alertas, { "Tizón de fuego": true, "Otra": false });
  assert.equal(cultivos.alertasConNombresActuales({ "Tizón de fuego": true }, manzana).cambios, 0);
  assert.deepEqual(cultivos.alertasConNombresActuales(null, null), { alertas: {}, cambios: 0 });
});

test("REQ-207 ficha completa: meses en perennes, dosis, plagas con sintomas y datos tecnicos", () => {
  const prod = cultivos.prepararFichaCompleta(BD.nuez_prod);
  assert.ok(prod.etapas.length > 10);
  const riego = prod.etapas.find(e => e.tipo === "r");
  assert.match(riego.dosis, / mm$/);
  assert.match(riego.margen, /^[A-Z][a-z]+ a [A-Z][a-z]+$|^[A-Z][a-z]+$/);
  const meses = prod.etapas.filter(e => e.mes !== null).map(e => e.mes);
  assert.deepEqual(meses, meses.slice().sort((a, b) => a - b), "ordenadas por mes");
  assert.ok(prod.plagas.length >= 5 && prod.plagas.every(p => p.sintomas && p.manejo));
  assert.ok(prod.plagas.some(p => /°C/.test(p.condiciones)));
  assert.ok(prod.datos.some(d => d.etiqueta === "Coeficiente de cultivo (Kc)"));
  const maiz = cultivos.prepararFichaCompleta(BD.maiz);
  assert.equal(maiz.etapas[0].dia, -60);
  assert.equal(cultivos.rangoTexto("10~15"), "10 a 15 días");
  assert.equal(cultivos.rangoTexto("Marzo~Abril"), "Marzo a Abril");
  assert.equal(cultivos.rangoTexto(""), "");
  // no modifica el original
  const copia = JSON.stringify(BD.maiz);
  cultivos.prepararFichaCompleta(BD.maiz);
  assert.equal(JSON.stringify(BD.maiz), copia);
});

test("REQ-207 decision: el Kc de la ficha manda sobre la tabla y sirve para cultivos que no estaban", () => {
  const pino = cultivos.cultivoPorNombre(cultivos.catalogoUnico(BD), "Pino");
  assert.equal(decision.kcDeCultivo("Pino", "Desarrollo vegetativo", false), null, "sin ficha no hay Kc");
  const k = decision.kcDeCultivo("Pino", "Desarrollo vegetativo", false, pino);
  assert.equal(k.kc, pino.Kc.VEGETATIVO);
  assert.equal(k.fuente, "ficha");
  const maiz = cultivos.cultivoPorNombre(cultivos.catalogoUnico(BD), "Maíz");
  assert.equal(decision.kcDeCultivo("Maíz", "Floración", false, maiz).kc, maiz.Kc.PRODUCCION);
  assert.equal(decision.kcDeCultivo("Maíz", "", true, maiz).etapa, "reposo");
  // sin ficha, igual que antes
  assert.equal(decision.kcDeCultivo("Maíz", "Floración", false).kc, 1.2);
});

test("REQ-207 Cloud Functions: plagas de todas las variantes y nombres anteriores (aliases)", () => {
  const fuente = fs.readFileSync(path.join(RAIZ, "functions", "index.js"), "utf8");
  const extraer = nombre => {
    const i = fuente.indexOf("function " + nombre + "(");
    const j = fuente.indexOf("\n}\n", i);
    return fuente.slice(i, j + 2);
  };
  const f = new Function(extraer("normalizeSearchText") + extraer("findCulture") + extraer("findDisease") + "return { findCulture, findDisease };")();
  const manzana = f.findCulture(BD, "manzana");
  assert.ok(manzana && manzana.diseases.length >= BD.manzana_prod.diseases.length);
  assert.equal(f.findDisease(manzana, "Mancha de fuego (Erwinia amylovora)").name, "Tizón de fuego");
  assert.equal(f.findDisease(manzana, "tizon de fuego").name, "Tizón de fuego");
  assert.equal(f.findCulture(BD, "metadata"), null);
  assert.equal(f.findCulture(BD, "Maíz").culture, "Maíz");
});

test("REQ-207 fichas tecnicas: filtro por grupo y por texto", () => {
  const fichas = require("../../assets/js/components/fichas-tecnicas/fichas-tecnicas.component.js");
  const vm = new fichas.Controlador({ when: v => Promise.resolve(v) }, fn => fn(), [{ querySelector: () => null }],
    { leerCultivos: () => Promise.resolve({ val: () => BD }) }, { cultivos }, { abrirModal() {}, cerrarModal() {}, destruirModal() {} });
  return vm.$onInit().then(() => {
    assert.ok(vm.grupos.length >= 8);
    vm.elegirGrupo("berry");
    assert.equal(vm.cultivos.filter(vm.visible).length, 4);
    vm.elegirGrupo("berry");
    assert.equal(vm.grupo, "");
    vm.filtro = "arroz";
    assert.equal(vm.cultivos.filter(vm.visible).length, 3);
    vm.filtro = "";
    assert.equal(vm.abrir(vm.cultivos.find(c => c.culture === "Mango" && c.variante === "produccion")), true);
    assert.ok(vm.ficha.plagas.length > 0 && vm.ficha.datos.length > 0);
    assert.equal(vm.pestana, "plan");
  });
});
