/**
 * REQ-114 - <dta-tablero>: vista de resumen (pagina de entrada). Los datos los calcula logic/tablero.js (core.js los
 * pasa ya cacheados).
 *
 *   <dta-tablero datos="tableroActual()" hoy="hoyActual()" al-abrir-equipo="abrirEquipo($clave)"
 *       al-ver-equipos="cambiarVistaPrincipal('equipos')" al-agregar-equipo="..."></dta-tablero>
 * REQ-115: sugerencias del dia y, sin equipos registrados, bienvenida con las sugerencias de inicio.
 * REQ-155: enfoques por rol (Todo, Riego, Agronomía, Campo, Administración), "Qué atender primero" con maximo 5
 *   visibles, "Lo que toca hoy" como lista de verificacion (marcas del dia en este dispositivo) y la actividad del
 *   dia plegada.
 */
(function (raiz) {
    "use strict";

    var VERSION = "26.12.22.003";
    var CLAVE_ENFOQUE = "dta-resumen-enfoque";
    var VISIBLES = 5;
    var CLAVE_SECCIONES = "dta-resumen-secciones-v2";   // REQ-200; v2 (REQ-205): por enfoque ("todo|cultivos")
    var SECCIONES_ABIERTAS = { atiende: true, decisiones: true, cultivos: true, config: false, actividad: false };

    // Secciones y avisos de cada enfoque (categorias de logic/tablero.js)
    // REQ-192: los equipos inactivos (7 dias o mas sin reportar) solo los ven Campo (ir a revisarlos) y Administración
    // (darlos de baja); en Todo, Riego y Agronomía serian ruido diario.
    // REQ-193: cada enfoque es como un tecnico a disposicion del productor: sus secciones, sus avisos y sus indicadores
    // (en el orden en que ese tecnico los mira). "Lo que toca hoy" ya no existe: cada aviso de "Requiere tu atención"
    // lleva su accion y se marca como hecho.
    var ENFOQUES = [
        { clave: "todo", nombre: "Todo", icono: "dashboard", secciones: ["atiende", "sugerencias", "cultivos", "actividad", "config"],
            avisos: ["critico", "agronomia", "comunicacion", "confirmacion"], kpis: ["inteligencia", "riego", "suelo", "agua", "clima", "sanidad"] },
        { clave: "riego", nombre: "Riego", icono: "water_drop", secciones: ["atiende", "sugerencias"],
            avisos: ["critico", "confirmacion", "comunicacion", "agronomia"], kpis: ["inteligencia", "riego", "agua", "suelo", "clima"] },
        { clave: "agronomia", nombre: "Agronomía", icono: "eco", secciones: ["atiende", "cultivos", "sugerencias"],
            avisos: ["critico", "agronomia"], kpis: ["inteligencia", "suelo", "clima", "sanidad", "agua"] },
        { clave: "campo", nombre: "Campo", icono: "engineering", secciones: ["atiende", "actividad"],
            avisos: null, kpis: ["riego", "inteligencia", "clima", "suelo"] },
        { clave: "admin", nombre: "Administración", icono: "insights", secciones: ["config", "atiende", "cultivos"],
            avisos: ["critico", "inactivo"], kpis: ["riego", "agua", "suelo", "sanidad", "clima", "inteligencia"] }
    ];

    function hoyTexto() {
        var d = new Date();
        return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
    }

    function leer(clave, defecto) {
        try { var v = raiz.localStorage && raiz.localStorage.getItem(clave); return v === null || v === undefined ? defecto : v; }
        catch (e) { return defecto; }
    }

    function guardar(clave, valor) {
        try { if (raiz.localStorage) raiz.localStorage.setItem(clave, valor); } catch (e) { /* sin almacenamiento */ }
    }

    function ControladorTablero() {
        var vm = this;

        vm.enfoques = ENFOQUES;
        vm.enfoque = ENFOQUES.some(function (e) { return e.clave === leer(CLAVE_ENFOQUE, "todo"); }) ? leer(CLAVE_ENFOQUE, "todo") : "todo";
        vm.verTodos = false;
        // REQ-200: todas las secciones se pliegan y despliegan; la eleccion se recuerda en este dispositivo.
        // Por defecto abiertas las de accion (atencion, decisiones, cultivos); Configuracion abierta solo en Administracion.
        var elegidas = {};
        try { elegidas = JSON.parse(leer(CLAVE_SECCIONES, "{}")) || {}; } catch (e) { elegidas = {}; }
        vm.abierta = function (seccion) {
            // REQ-205: cada enfoque recuerda lo suyo; en "Todo", Mis cultivos empieza contraida
            var propia = elegidas[vm.enfoque + "|" + seccion];
            if (propia !== undefined) return !!propia;
            if (seccion === "cultivos" && vm.enfoque === "todo") return false;
            if (seccion === "config") return vm.enfoque === "admin";
            return !!SECCIONES_ABIERTAS[seccion];
        };
        vm.alternarSeccion = function (seccion) {
            elegidas[vm.enfoque + "|" + seccion] = !vm.abierta(seccion);
            guardar(CLAVE_SECCIONES, JSON.stringify(elegidas));
        };

        function enfoqueActual() {
            return ENFOQUES.filter(function (e) { return e.clave === vm.enfoque; })[0] || ENFOQUES[0];
        }

        vm.elegirEnfoque = function (clave) {
            vm.enfoque = clave;
            vm.kpiAbierto = null;   // REQ-198
            vm.verTodos = false;
            guardar(CLAVE_ENFOQUE, clave);
        };

        vm.configAbierta = function () { return vm.abierta("config"); };

        vm.muestra = function (seccion) {
            return enfoqueActual().secciones.indexOf(seccion) >= 0;
        };

        // Avisos del enfoque (misma lista mientras no cambien los datos ni el enfoque: sin infdig)
        var cacheAvisos = { datos: null, enfoque: null, lista: [] };
        vm.avisos = function () {
            var datos = vm.datos;
            if (cacheAvisos.datos !== datos || cacheAvisos.enfoque !== vm.enfoque) {
                var permitidos = enfoqueActual().avisos;
                var todos = (datos && datos.atiende) || [];
                cacheAvisos = { datos: datos, enfoque: vm.enfoque, lista: permitidos ? todos.filter(function (a) { return permitidos.indexOf(a.categoria) >= 0; }) : todos };
            }
            return cacheAvisos.lista;
        };
        vm.limite = function () { return vm.verTodos ? 1000 : VISIBLES; };

        // ---------- REQ-198: detalle de cada indicador ----------
        vm.kpiAbierto = null;
        vm.abrirKpi = function (clave) { vm.kpiAbierto = clave && vm.kpiAbierto !== clave ? clave : null; };
        var TITULOS_KPI = { inteligencia: "Recomendaciones", riego: "Riego", suelo: "Suelo", agua: "Agua", clima: "Clima", sanidad: "Sanidad" };
        var EXPLICA_KPI = {
            inteligencia: "Analítica de DTA-Agrícola: una decisión por parcela. Con sensor manda la medición; sin sensor, el modelo con la imagen satelital, la fase del cultivo, la época y el clima.",
            riego: "Estado que reportan tus equipos de riego ahora.",
            suelo: "Lectura de cada sensor de suelo; los cultivos en reposo invernal no cuentan como urgentes.",
            agua: "Volumen = horas regando según los registros × caudal configurado. Se compara con lo que pidió el cultivo (evapotranspiración × Kc, menos la lluvia) en los últimos 3 días. Es una estimación.",
            clima: "Pronóstico de Open-Meteo para las próximas 24 h en la ubicación de tus equipos.",
            sanidad: "Avisos del modelo de plagas y enfermedades (cultivo y clima) de las últimas 48 h."
        };
        var SIN_DETALLE = {
            inteligencia: "Aún no hay parcelas con cultivo registrado.", riego: "No tienes equipos de riego.", suelo: "No hay sensores de suelo con lectura.",
            agua: "Ningún pivote tiene caudal configurado: captúralo en Ajustes del sistema para calcular el agua.", clima: "Aún no llega el pronóstico.",
            sanidad: "Sin avisos de plagas en las últimas 48 h."
        };
        vm.tituloKpi = function (clave) { return TITULOS_KPI[clave] || ""; };
        var ICONOS_KPI = { inteligencia: "tips_and_updates", riego: "water_drop", suelo: "grass", agua: "waves", clima: "wb_sunny", sanidad: "bug_report" };
        vm.iconoKpi = function (clave) { return clave === "clima" && vm.datos && vm.datos.kpis && vm.datos.kpis.clima ? vm.datos.kpis.clima.icono : ICONOS_KPI[clave] || "info"; };
        /** REQ-199: al abrir un equipo desde la ventana, la ventana se cierra. */
        vm.abrirEquipoDesdeKpi = function (clave) { vm.kpiAbierto = null; vm.alAbrirEquipo({ $clave: clave }); };
        vm.explicaKpi = function (clave) { return EXPLICA_KPI[clave] || ""; };
        vm.sinDetalle = function (clave) { return SIN_DETALLE[clave] || ""; };
        /** REQ-200: grupos del detalle del indicador abierto ([{ titulo, texto, nivel, items, mosaico?, barras? }]). */
        vm.detalleKpi = function () {
            var d = vm.datos && vm.datos.kpis && vm.datos.kpis.detalles;
            return (d && vm.kpiAbierto && d[vm.kpiAbierto]) || [];
        };
        /** El volumen de hoy se muestra solo si hay agua medida hoy (si no, "0 m³" con equipos regando confundia). */
        vm.aguaHoy = function () {
            var dia = vm.datos && vm.datos.kpis && vm.datos.kpis.aguaDia;
            return !!(dia && dia.hoyM3);
        };

        /** REQ-193: indicadores del enfoque y su posicion. */
        vm.kpi = function (clave) { return enfoqueActual().kpis.indexOf(clave) >= 0; };
        vm.ordenKpi = function (clave) { return enfoqueActual().kpis.indexOf(clave); };

        /** REQ-193: avisos con accion que faltan por marcar (en este dispositivo, hoy). */
        vm.porHacer = function () {
            return vm.avisos().filter(function (a) { return a.id && !hechos[a.id]; }).length;
        };

        // REQ-201: todos los cultivos de una vez (los que piden atencion primero: ya vienen ordenados) en un cuadro con
        // desplazamiento; la franja de color dice cual tiene problemas
        vm.cultivosVisibles = function () { return (vm.datos && vm.datos.cultivos) || []; };
        vm.cultivosBien = function () {
            return ((vm.datos && vm.datos.cultivos) || []).filter(function (c) { return !c.atencion; }).length;
        };

        // REQ-195: "Decisiones de hoy": las que piden accion (urgencia 2+), hasta 3; Agronomía ve todas las parcelas
        // REQ-201: todas las decisiones de una vez (las que piden accion primero) en un cuadro de alto fijo con desplazamiento.
        // REQ-204: filtradas por URGENCIA (antes por confianza, REQ-203). Alta: regar ya, regar hoy, detener; media:
        // regar en 24 h, aumentar/reducir, esperar la lluvia, mantenimiento; baja: no regar, programar, sin riego.
        // Por defecto, el nivel mas urgente que tenga parcelas (hasta que el usuario elija otro).
        vm.URGENCIAS = ["alta", "media", "baja"];
        vm.filtroUrgencia = null;
        function nivelUrgencia(d) { return d.urgencia >= 4 ? "alta" : d.urgencia >= 2 ? "media" : "baja"; }
        vm.nivelUrgencia = nivelUrgencia;
        vm.porUrgencia = function (nivel) { return ((vm.datos && vm.datos.decisiones) || []).filter(function (d) { return nivelUrgencia(d) === nivel; }).length; };
        vm.urgenciaElegida = function () {
            if (vm.filtroUrgencia) return vm.filtroUrgencia;
            return vm.URGENCIAS.filter(function (n) { return vm.porUrgencia(n) > 0; })[0] || "alta";
        };
        vm.elegirUrgencia = function (nivel) { vm.filtroUrgencia = nivel; };
        var cacheDecisiones = { datos: null, filtro: null, lista: [] };
        vm.decisionesVisibles = function () {
            var datos = vm.datos, filtro = vm.urgenciaElegida();
            if (cacheDecisiones.datos !== datos || cacheDecisiones.filtro !== filtro) {
                var todas = (datos && datos.decisiones) || [];
                cacheDecisiones = { datos: datos, filtro: filtro, lista: todas.filter(function (d) { return nivelUrgencia(d) === filtro; }) };
            }
            return cacheDecisiones.lista;
        };
        vm.decisionesTotal = function () { return ((vm.datos && vm.datos.decisiones) || []).length; };
        vm.decisionesUrgentes = function () { return ((vm.datos && vm.datos.decisiones) || []).filter(function (d) { return d.urgencia >= 2; }).length; };
        /** REQ-203: icono del estado del equipo donde esta el cultivo (antes un punto de color que no decia que era). */
        var ICONO_EQUIPO = { emergencia: "error", atencion: "warning", ok: "check_circle", inactivo: "remove_circle_outline" };
        vm.iconoEquipo = function (nivel) { return ICONO_EQUIPO[nivel] || "remove_circle_outline"; };
        vm.nivelDecision = function (d) { return d.urgencia >= 4 ? "emergencia" : d.urgencia >= 2 ? "atencion" : d.urgencia === 1 ? "ok" : "neutro"; };
        var ICONO_FUENTE = { Sensor: "sensors", "Satélite": "satellite_alt", Cultivo: "eco", Clima: "cloud", Riego: "water_drop" };
        vm.iconoFuente = function (fuente) { return ICONO_FUENTE[fuente] || "info"; };

        /** REQ-193: nota del riego: fallas de los equipos de riego. */
        vm.notaRiego = function () {
            var k = vm.datos && vm.datos.kpis;
            if (!k) return "";
            return k.fallasRiego ? k.fallasRiego + (k.fallasRiego === 1 ? " detenido por falla" : " detenidos por falla") : "Sin fallas en el riego";
        };

        // "Lo que toca hoy": marcas del dia (se reinician cada dia)
        var claveHecho = function () { return "dta-toca-hoy:" + hoyTexto(); };
        var hechos = {};
        try { hechos = JSON.parse(leer(claveHecho(), "{}")) || {}; } catch (e) { hechos = {}; }
        vm.hecho = function (item) { return !!(item && hechos[item.id]); };
        vm.marcar = function (item) {
            if (!item) return;
            if (hechos[item.id]) delete hechos[item.id]; else hechos[item.id] = true;
            guardar(claveHecho(), JSON.stringify(hechos));
        };
        vm.pendientes = function () {
            var lista = (vm.datos && vm.datos.tocaHoy) || [];
            return lista.filter(function (i) { return !hechos[i.id]; }).length;
        };

        /** REQ-115: accion de una sugerencia (abrir equipo, ver equipos, agregar equipo o pagina externa). */
        vm.sugerencia = function (s) {
            var a = s && s.accion;
            if (!a) return;
            if (a.tipo === "equipo" && a.clave) vm.alAbrirEquipo({ $clave: a.clave });
            else if (a.tipo === "agregar") vm.alAgregarEquipo();
            else if (a.tipo === "equipos") vm.alVerEquipos();
            else if (a.tipo === "url" && /^https:\/\//.test(a.url || "")) raiz.open(a.url, "_blank", "noopener");
            else vm.alVerEquipos();
        };

        vm.abrir = function (item) {
            if (item && item.clave) vm.alAbrirEquipo({ $clave: item.clave });
            else if (item && item.tipo === "helada") vm.alAbrirNotificaciones();
            else vm.alVerEquipos();
        };

        /** "−2 °C" con el signo menos tipografico. */
        vm.grados = function (valor) {
            if (valor === null || valor === undefined) return "—";
            return String(valor).replace("-", "−") + " °C";
        };

        vm.titulo = function (texto) {
            return String(texto || "").replace(/ -(\d)/g, " −$1");
        };

        /** REQ-156: "14,500" (miles con coma, como en Mexico). */
        vm.miles = function (n) {
            return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
        };

        /** REQ-156: contexto del consumo de agua (equipos activos, sin caudal configurado, caudalimetros). */
        vm.notaAgua = function () {
            var a = vm.datos && vm.datos.kpis && vm.datos.kpis.agua;
            if (!a) return "";
            // REQ-194: con registros de riego, el porcentaje de ayer frente a la demanda y el caudal de ahora
            var dia = vm.datos.kpis.aguaDia;
            if (dia && dia.hoyM3 !== null) {
                var partes194 = [];
                if (dia.porcentaje !== null) partes194.push(dia.dias + " días: " + dia.porcentaje + " % de lo que pidió el cultivo");
                else if (dia.ventanaM3 !== null) partes194.push(dia.dias + " días: " + vm.miles(dia.ventanaM3) + " m³");
                partes194.push(a.m3h ? "ahora " + vm.miles(a.m3h) + " m³/h" : "sin riego ahora");
                return partes194.join(" · ");
            }
            if (!a.activos && !a.medidos) return "Sin riego en curso";
            var partes = [];
            if (a.activos) partes.push(a.activos + (a.activos === 1 ? " equipo activo" : " equipos activos"));
            if (a.sinCaudal) partes.push(a.sinCaudal + " sin caudal configurado");
            if (a.medidos) partes.push(a.medidos + (a.medidos === 1 ? " caudalímetro" : " caudalímetros"));
            return partes.join(" · ");
        };

        /** REQ-192: nota del suelo: cuantos sectores activos estan bien, secos o con exceso de agua. */
        vm.notaSuelo = function () {
            var k = vm.datos && vm.datos.kpis;
            if (!k) return "";
            if (!k.sectoresActivos) return k.sectoresEnReposo ? "Todo en reposo" : "Sin sensores de suelo";
            var partes = [k.sectoresOptimos + " de " + k.sectoresActivos + (k.sectoresActivos === 1 ? " sector bien" : " sectores bien")];
            if (k.sectoresSecos) partes.push(k.sectoresSecos + (k.sectoresSecos === 1 ? " seco" : " secos"));
            if (k.sectoresExceso) partes.push(k.sectoresExceso + " con exceso");
            return partes.join(" · ");
        };

        /** Ancho (%) de la barra de superficie de un cultivo respecto al mayor. */
        vm.barra = function (cultivo) {
            var lista = (vm.datos && vm.datos.cultivos) || [];
            var max = lista.reduce(function (m, c) { return Math.max(m, c.hectareas || 0); }, 0);
            return max && cultivo.hectareas ? Math.max(3, Math.round(cultivo.hectareas * 100 / max)) : 0;
        };
    }

    var definicion = {
        templateUrl: "./assets/js/components/tablero/tablero.html?v=" + VERSION,
        controller: ControladorTablero,
        controllerAs: "vm",
        bindings: { datos: "<", hoy: "<", alAbrirEquipo: "&", alVerEquipos: "&", alAgregarEquipo: "&", alAbrirNotificaciones: "&" }
    };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = { definicion: definicion, Controlador: ControladorTablero, VERSION: VERSION, ENFOQUES: ENFOQUES };
    }
    if (raiz.angular) raiz.angular.module("Administracion").component("dtaTablero", definicion);
})(typeof window !== "undefined" ? window : globalThis);
