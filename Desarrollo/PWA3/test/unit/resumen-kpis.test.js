"use strict";

/**
 * REQ-198 - Indicadores: estado en palabras, detalle que los respalda (al tocarlos) y KPI "Inteligencia agronómica".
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
  decision: require("../../assets/js/logic/decision.js"), agua: require("../../assets/js/logic/agua.js"),
  resumen: require("../../assets/js/logic/resumen.js"), panel: require("../../assets/js/logic/panel.js"),
  humedad: require("../../assets/js/logic/humedad.js"), medidor: require("../../assets/js/logic/medidor.js"),
  geo: require("../../assets/js/logic/geo.js"), frio: require("../../assets/js/logic/frio.js")
};
const junio = new Date(2026, 5, 15, 9).getTime();

function escenario(mapa, extra) {
  const sistemas = {
    a: { key: "a", name: "Abraham 8", type: "PC", caudal: "", plans: { x: { culture: "Alfalfa", starAngle: "0", endAngle: "360" } } },
    n: { key: "n", name: "Norte", type: "PC", length: "300", caudal: "26", caudalUnidad: "L/s", plans: { x: { culture: "Maíz", starAngle: "0", endAngle: "360" } } },
    r: { key: "r", name: "Huerta", type: "Sensor", latitude: 28.63, longitude: -106.07,
      sensors: { sensorNumber: 2, S0: { id: "1", type: "WM", alias: "Sector 4", culture: "Maíz", phenologicalStage: "Floración" }, S1: { id: "2", type: "WM", alias: "Sector 7", culture: "Maíz" } },
      log: { dataRaw: JSON.stringify(["150", "40", "20", "0", "0", "0", "0", "3.9", "45", "40", "20", "0", "0", "0", "0", "3.9"]) } }
  };
  const resumenDe = (s) => Object.assign({ estado: "ok", mensaje: "Sin alertas", linea: "" }, mapa[s.key]);
  return t.tablero(sistemas, deps, Object.assign({ resumenDe, ahora: junio, climaPorCelda: { "28.6,-106.1": { et0Hoy: 6, lluviaProx: 0 } } }, extra));
}

test("REQ-198 agua: regando sin registros ya no dice '0 m³': explica que falta el volumen", () => {
  const d = escenario({ n: { linea: "Operando (3°) · Velocidad 40 %" } });
  assert.deepEqual(d.kpis.estados.agua, { nivel: "info", texto: "Regando ahora a 94 m³/h" });
  const vm = new comp.Controlador();
  vm.datos = d;
  assert.equal(vm.aguaHoy(), false);              // se muestra el caudal (m³/h), no "0 m³"
  // con registros que si comparan: falta agua
  const reg = (dia, h, m) => ({ date: "202606" + dia + " " + String(h % 12 || 12).padStart(2, "0") + String(m).padStart(2, "0") + (h >= 12 ? "pm" : "am"), status: "ON" });
  const registros = {};
  [12, 13, 14].forEach(dd => [8, 9].forEach(h => [0, 30].forEach(m => { registros[dd + "-" + h + m] = reg(dd, h, m); })));
  [12, 13, 14].forEach(dd => { registros[dd + "-fin"] = Object.assign(reg(dd, 10, 0), { status: "OFF" }); });
  const d2 = escenario({ n: { linea: "Operando (3°)" } }, { registrosDeRiego: { n: registros }, meteoDiario: { et0: 18, lluvia: 0, dias: 3 } });
  assert.equal(d2.kpis.estados.agua.nivel, "atencion");
  assert.match(d2.kpis.estados.agua.texto, /^Faltó agua: se aplicó \d+ % de lo que pidió el cultivo en 3 días$/);
  // REQ-200: el agua comparada va en su grupo, con barra frente a la demanda
  assert.deepEqual(d2.kpis.detalles.agua.map(g => [g.titulo, g.barras || false, g.items.map(x => x.titulo)]), [["Comparados con lo que pidió el cultivo", true, ["Norte · Maíz"]]]);
  assert.ok(d2.kpis.detalles.agua[0].items[0].barra > 0);
});

test("REQ-198 cada indicador dice su estado en palabras", () => {
  const d = escenario({ a: { estado: "emergencia", mensaje: "Falla eléctrica", linea: "Detenido" } });
  const e = d.kpis.estados;
  assert.deepEqual(e.riego, { nivel: "critico", texto: "1 equipo detenido por falla" });
  assert.deepEqual(e.suelo, { nivel: "atencion", texto: "1 sector necesita agua" });
  assert.deepEqual(e.clima, { nivel: "sin-dato", texto: "Sin pronóstico" });
  assert.deepEqual(e.sanidad, { nivel: "sin-dato", texto: "Ningún sensor vigila plagas: actívalas en sus alertas" });
  assert.equal(e.inteligencia.nivel, "critico");
  assert.match(e.inteligencia.texto, /parcelas? necesitan? una decisión hoy$/);
  assert.equal(e.inteligencia.analizadas, d.decisiones.length);
});

test("REQ-198/200 detalle de cada indicador agrupado segun lo que responde", () => {
  const d = escenario({ a: { estado: "emergencia", mensaje: "Falla eléctrica", linea: "Detenido" }, n: { linea: "Operando (3°) · Velocidad 40 %" } });
  const det = d.kpis.detalles;
  // Riego: por estado del equipo
  assert.deepEqual(det.riego.map(g => [g.titulo, g.items.map(x => [x.titulo, x.clave])]), [
    ["Con falla", [["Abraham 8", "a"]]], ["Regando ahora", [["Norte", "n"]]]
  ]);
  // Suelo: por zona de humedad
  assert.deepEqual(det.suelo.map(g => [g.titulo, g.items.map(x => x.titulo)]), [
    ["Necesitan agua", ["Sector 4 · Huerta"]], ["Con humedad adecuada", ["Sector 7 · Huerta"]]
  ]);
  assert.match(det.suelo[0].items[0].texto, /^150 cb · Suelo muy seco · Maíz$/);
  // Recomendaciones: por confianza, con las fuentes reales de cada grupo
  const alta = det.inteligencia.filter(g => g.confianza === "alta")[0];
  assert.match(alta.titulo, /^\d+ recomendaci(ón|ones) de confianza alta$/);
  assert.equal(alta.texto, "Con la medición directa del sensor de suelo. Basada en: sensor, cultivo y clima.");
  // los pivotes sin ubicacion no tienen clima: confianza baja, y el grupo dice en que se basa
  const baja = det.inteligencia.filter(g => g.confianza === "baja")[0];
  assert.equal(baja.texto, "Modelo con pocos datos (falta la fase del cultivo o la imagen satelital). Basada en: cultivo.");
  assert.deepEqual(det.inteligencia.map(g => g.confianza), ["alta", "baja"]);
  assert.equal(alta.items[0].clave, "r");
  assert.match(alta.items[0].texto, /^Regar ya · ~\d+ mm · Hoy, lo antes posible$/);
  assert.deepEqual(det.agua, []);   // sin registros de riego cargados aun
});

test("REQ-200 clima en mosaico de valores", () => {
  const d = escenario({}, { pronostico: { min: 4, instante: junio + 12 * 3600000 }, clima: { max: 31, lluviaMm: 2, probLluvia: 40, viento: 28, riesgos: [] } });
  const g = d.kpis.detalles.clima[0];
  assert.equal(g.mosaico, true);
  assert.deepEqual(g.items.map(x => [x.titulo, x.valor, x.nivel]), [["Mínima esta noche", "4 °C", "ok"], ["Máxima", "31 °C", "ok"], ["Lluvia", "2 mm", "ok"], ["Viento", "28 km/h", "atencion"]]);
});

test("REQ-200 secciones plegables del mismo nivel, recordadas en el dispositivo", () => {
  const vista = leer("assets", "js", "components", "tablero", "tablero.html");
  for (const sec of ["atiende", "decisiones", "cultivos", "config", "actividad"]) {
    assert.match(vista, new RegExp(`<button type="button" class="tablero-plegable" ng-click="vm\\.alternarSeccion\\('${sec}'\\)" aria-expanded="\\{\\{ vm\\.abierta\\('${sec}'\\) \\}\\}">`), sec);
    assert.match(vista, new RegExp(`ng-if="vm\\.abierta\\('${sec}'\\)"`), sec);
  }
  assert.ok(!/<h3 class="tablero-titulo">/.test(vista));   // ningun titulo suelto de otro tamaño
  const vm = new comp.Controlador();
  // REQ-205: en "Todo", Mis cultivos empieza contraida
  vm.elegirEnfoque("todo");
  assert.deepEqual(["atiende", "decisiones", "cultivos", "config", "actividad"].map(vm.abierta), [true, true, false, false, false]);
  vm.alternarSeccion("atiende"); vm.alternarSeccion("actividad");
  assert.deepEqual([vm.abierta("atiende"), vm.abierta("actividad")], [false, true]);
  vm.elegirEnfoque("admin");
  assert.equal(vm.abierta("config"), true);   // Administración: configuración abierta por defecto
  assert.equal(vm.abierta("cultivos"), true);   // en los demas enfoques, abierta
  assert.equal(vm.abierta("atiende"), true);    // cada enfoque recuerda lo suyo
  vm.elegirEnfoque("todo");
  assert.equal(vm.abierta("atiende"), false);
  const css = leer("assets", "js", "components", "tablero", "tablero.css");
  assert.match(css, /\.bs \.tablero \.tablero-plegable \.tablero-titulo \{ margin: 0; color: #263238; font-size: 1\.15rem;/);
});

test("REQ-201 Decisiones y Mis cultivos: todo de una vez en un cuadro con desplazamiento; franja de color en los cultivos", () => {
  const vista = leer("assets", "js", "components", "tablero", "tablero.html");
  assert.match(vista, /<div class="tablero-lista-fija" ng-if="vm\.decisionesVisibles\(\)\.length">/);
  assert.match(vista, /<div class="tablero-cultivos tablero-lista-fija">/);
  assert.match(vista, /ng-repeat="c in vm\.cultivosVisibles\(\) track by c\.clave" ng-class="'franja-' \+ c\.franja"/);   // REQ-203
  assert.ok(!/Ver todas las parcelas|Ver todos \(/.test(vista));
  const css = leer("assets", "js", "components", "tablero", "tablero.css");
  assert.match(css, /\.tablero-lista-fija \{ max-height: 560px; overflow-y: auto;/);
  // REQ-202: sin barra de desplazamiento visible
  assert.match(css, /\.tablero-lista-fija \{[^}]*scrollbar-width: none;/);
  assert.match(css, /\.tablero-lista-fija::-webkit-scrollbar \{ display: none;/);
  for (const e of ["helada", "seco", "exceso", "adecuado", "reposo", "sin-dato"]) assert.match(css, new RegExp(`\\.tablero-cultivo\\.franja-${e} \\{ border-left-color:`), e);
});

test("REQ-204 Recomendaciones y Decisiones de hoy por URGENCIA (lo principal: cuantas necesitan una decision hoy)", () => {
  const vista = leer("assets", "js", "components", "tablero", "tablero.html");
  assert.match(vista, /\{\{ vm\.decisionesUrgentes\(\) \}\} <small>\{\{ vm\.decisionesUrgentes\(\) == 1 \? 'parcela necesita una decisión hoy' : 'parcelas necesitan una decisión hoy' \}\}<\/small>/);
  assert.match(vista, /Urgencia: <span ng-repeat="n in vm\.URGENCIAS track by n" ng-class="'urgencia-' \+ n"><b>\{\{ vm\.porUrgencia\(n\) \}\}<\/b> \{\{ n \}\}<\/span>/);
  assert.match(vista, /Urgencia \{\{ n \}\} <b>\{\{ vm\.porUrgencia\(n\) \}\}<\/b>/);
  assert.ok(!/vm\.CONFIANZAS|Confianza \{\{ n \}\}/.test(vista));
  const vm = new comp.Controlador();
  const d = (id, urgencia) => ({ id, urgencia, confianza: "alta" });
  vm.datos = { decisiones: [d("ya", 5), d("hoy", 4), d("24h", 3), d("lluvia", 2), d("no", 1), d("sin", 0)] };
  assert.deepEqual(vm.URGENCIAS.map(vm.porUrgencia), [2, 2, 2]);
  assert.deepEqual(vm.decisionesVisibles().map(x => x.id), ["ya", "hoy"]);   // por defecto la mas urgente con parcelas
  assert.equal(vm.decisionesVisibles(), vm.decisionesVisibles());           // sin infdig
  vm.elegirUrgencia("baja");
  assert.deepEqual(vm.decisionesVisibles().map(x => x.id), ["no", "sin"]);
  // sin urgencia alta: empieza en media
  const vm2 = new comp.Controlador();
  vm2.datos = { decisiones: [d("24h", 3), d("no", 1)] };
  assert.equal(vm2.urgenciaElegida(), "media");
});

test("REQ-203 Mis cultivos: el estado junta sensor, recomendacion, vigor e incidencias de sus equipos", () => {
  const vista = leer("assets", "js", "components", "tablero", "tablero.html");
  assert.ok(!/sin problemas\./.test(vista));   // sin el mensaje que contradecia lo demas
  assert.match(vista, /m in c\.motivos track by \$index/);
  assert.match(vista, /vm\.iconoEquipo\(c\.equipo\.nivel\)/);
  assert.ok(!/tablero-cultivo-punto/.test(vista));
  // en reposo con el suelo muy seco: hay recomendacion (mantenimiento) => pide atencion, franja naranja
  const d = escenario({ a: { estado: "emergencia", mensaje: "Falla eléctrica", linea: "Detenido" } });
  const alfalfa = d.cultivos.filter(c => c.nombre === "Alfalfa")[0];
  assert.deepEqual([alfalfa.nivel, alfalfa.franja, alfalfa.atencion], ["critico", "critico", true]);
  assert.deepEqual(alfalfa.motivos.map(m => m.texto), ["Abraham 8: Falla eléctrica"]);
  const maiz = d.cultivos.filter(c => c.nombre === "Maíz")[0];
  assert.equal(maiz.nivel, "critico");   // el sensor marca muy seco y la recomendacion es regar ya
  assert.match(maiz.motivos[0].texto, /^Regar ya · ~\d+ mm \(Huerta\)$/);
  // los que piden atencion van primero
  assert.ok(d.cultivos.every((c, i, l) => i === 0 || ({ critico: 3, atencion: 2, ok: 1, neutro: 0 })[l[i - 1].nivel] >= ({ critico: 3, atencion: 2, ok: 1, neutro: 0 })[c.nivel]));
});

test("REQ-198 vista: indicadores tocables, detalle y KPI de Inteligencia agronómica en cada enfoque", () => {
  const vista = leer("assets", "js", "components", "tablero", "tablero.html");
  for (const k of ["inteligencia", "riego", "suelo", "agua", "clima", "sanidad"]) {
    assert.match(vista, new RegExp(`<button type="button" class="tablero-kpi" ng-if="vm\\.kpi\\('${k}'\\)"[^>]*ng-click="vm\\.abrirKpi\\('${k}'\\)"`), k);
    if (k !== "inteligencia") assert.match(vista, new RegExp(`vm\\.datos\\.kpis\\.estados\\.${k}\\.texto`), k);   // REQ-204: Recomendaciones da la urgencia
  }
  // REQ-199: "Recomendaciones" con la etiqueta "Analítica"; detalle en ventana modal; sin "Ver detalle"
  assert.match(vista, /tips_and_updates<\/i> Recomendaciones<\/span>/);
  assert.match(vista, /<span class="tablero-kpi-certeza">Analítica<\/span>/);
  assert.ok(!vista.includes("Ver detalle"));
  assert.match(vista, /<div class="tablero-modal-fondo" ng-if="vm\.kpiAbierto" ng-click="vm\.abrirKpi\(null\)">/);
  assert.match(vista, /role="dialog" aria-modal="true"/);
  assert.match(vista, /ng-keydown="\$event\.key == 'Escape' && vm\.abrirKpi\(null\)"/);
  assert.match(vista, /g in vm\.detalleKpi\(\)/);
  assert.match(vista, /it in g\.items/);
  assert.match(vista, /ng-click="it\.clave && vm\.abrirEquipoDesdeKpi\(it\.clave\)"/);
  // la certeza arriba a la derecha (hija directa de la tarjeta) y tarjetas redondeadas con seleccion sutil
  assert.equal((vista.match(/\n                <span class="tablero-kpi-certeza">/g) || []).length, 6);
  const css = leer("assets", "js", "components", "tablero", "tablero.css");
  assert.match(css, /border-radius: 14px; background-color: #ffffff;/);
  assert.match(css, /button\.tablero-kpi\.abierto:focus \{\n    border: 2px solid #1b4d38; padding: 9px 11px; background-color: #f3f9f6; \}/);
  assert.ok(!/certeza va abajo/.test(css));
  const vm = new comp.Controlador();
  vm.datos = { kpis: { detalles: { riego: [{ titulo: "Con falla", items: [{ titulo: "A" }] }] } } };
  vm.abrirKpi("riego");
  assert.deepEqual([vm.kpiAbierto, vm.detalleKpi().length, vm.tituloKpi("riego"), vm.tituloKpi("inteligencia")], ["riego", 1, "Riego", "Recomendaciones"]);
  let abierto = null;
  vm.alAbrirEquipo = (x) => { abierto = x.$clave; };
  vm.abrirEquipoDesdeKpi("n");
  assert.deepEqual([abierto, vm.kpiAbierto], ["n", null]);   // abrir un equipo cierra la ventana
  vm.abrirKpi("riego");
  vm.abrirKpi("riego");
  assert.equal(vm.kpiAbierto, null);   // tocar otra vez lo cierra
  vm.abrirKpi("riego"); vm.elegirEnfoque("campo");
  assert.equal(vm.kpiAbierto, null);   // al cambiar de enfoque se cierra
  comp.ENFOQUES.forEach(e => assert.ok(e.kpis.indexOf("inteligencia") >= 0, e.clave));
});
