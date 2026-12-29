/**
 * REQ-057 - <dta-panel-sensores>: panel de la red de sensores (barra y tarjetas) sobre el mapa.
 *
 * Fase S1: mismo marcado y aspecto que antes. Los comandos y los calculos que aun viven en core.js llegan
 * como salidas '&' (ver la etiqueta en index.html); los modales se abren con al-abrir($modal) porque
 * `modal-trigger` no funciona dentro de un componente.
 */
(function (raiz) {
    "use strict";

    var VERSION = "26.12.20.002";

    function Controlador(dtaReglas) {
        var vm = this;
        var panel = dtaReglas.panel;

        // REQ-074: lectura de humedad del suelo, su zona (etiqueta) y la clase de color de la ficha.
        // Clase por zona; el tensiometro (cb) usa las 6 zonas de REQ-070, los sensores en % sus umbrales.
        var CLASE_POR_ETIQUETA = {
            "Suelo saturado": "saturado", "Muy húmedo": "muy-humedo", "Humedad adecuada": "adecuada",
            "Estrés moderado": "estres", "Suelo muy seco": "seco", "Suelo seco": "seco", "Fuera de rango": "fuera"
        };
        var cacheDatos = { fuente: null, datos: [] };

        function datos() {
            var fuente = vm.sistema && vm.sistema.log ? vm.sistema.log.dataRaw : null;
            if (fuente !== cacheDatos.fuente) cacheDatos = { fuente: fuente, datos: dtaReglas.humedad.datosCrudos(vm.sistema) };
            return cacheDatos.datos;
        }

        // REQ-076: por ficha, humedad del suelo (por defecto) o temperatura como valor principal.
        // REQ-078: es un ajuste del SENSOR (sensors.Sx.primaryValue = "temperature"); al cambiarlo se refleja
        // al momento en el sensor y se avisa con al-intercambiar para guardarlo en el equipo.
        vm.esTemperatura = function (clave) {
            var sensor = vm.sistema && vm.sistema.sensors && vm.sistema.sensors[clave];
            return !!sensor && sensor.primaryValue === "temperature";
        };

        vm.alternar = function (clave, evento) {
            if (evento && evento.stopPropagation) evento.stopPropagation();
            var sensor = vm.sistema && vm.sistema.sensors && vm.sistema.sensors[clave];
            if (!sensor) return;
            var temperatura = !vm.esTemperatura(clave);
            if (temperatura) sensor.primaryValue = "temperature"; else delete sensor.primaryValue;
            if (vm.alIntercambiar) vm.alIntercambiar({ $clave: clave, $temperatura: temperatura });
        };

        // REQ-076: bateria en 4 niveles (llena, media, casi vacia, vacia) con su % debajo.
        function bateria(voltaje) {
            if (voltaje === null) return { icono: "battery-empty", texto: "--" };
            var pct = Number(dtaReglas.panel.porcentajeBateria(voltaje));
            var icono = pct > 75 ? "battery-full" : pct > 40 ? "battery-half" : pct > 10 ? "battery-quarter" : "battery-empty";
            return { icono: icono, texto: pct + "%" };
        }

        var ZONA_TEMPERATURA = { frio: "frio", bien: "adecuada", critico: "calor" };

        vm.lectura = function (clave, sensor) {
            var indice = Number(String(clave).replace(/\D/g, ""));
            var valores = dtaReglas.humedad.valoresDeSensor(vm.sistema, indice, datos());
            var resultado = { bateria: bateria(valores.bateria) };
            if (vm.esTemperatura(clave)) {
                var unidad = vm.sistema && vm.sistema.tempUnit === "C" ? "C" : "F";
                var escalaT = dtaReglas.medidor.escalaTemperatura(valores.t, sensor, unidad);
                var sinT = valores.t === null;
                resultado.valor = sinT ? "--" : Math.round(unidad === "C" ? valores.t : valores.t * 9 / 5 + 32);
                resultado.unidad = unidad === "C" ? "°C" : "°F";
                // REQ-083: en la ficha, "Temperatura" se acorta a "Temp." (la ficha del mapa conserva el texto completo).
                resultado.etiqueta = sinT ? "Sin lectura" : escalaT.etiqueta.replace(/^Temperatura\b/, "Temp.");
                resultado.zona = sinT ? "sin-dato" : (ZONA_TEMPERATURA[escalaT.nivel] || "adecuada");
                resultado.titulo = "Temperatura";
                return resultado;
            }
            var escala = dtaReglas.medidor.escalaHumedadSuelo(sensor, valores.ms);
            var sinDato = valores.ms === null;
            resultado.valor = sinDato ? "--" : Math.round(valores.ms);
            resultado.unidad = sensor && (sensor.type === "WM" || sensor.type === "WM3") ? "cb" : "%";   // REQ-173
            resultado.etiqueta = sinDato ? "Sin lectura" : escala.etiqueta;
            resultado.zona = sinDato ? "sin-dato" : (CLASE_POR_ETIQUETA[escala.etiqueta] || "adecuada");
            resultado.titulo = "Humedad del suelo";
            return resultado;
        };

        /** REQ-173: en un WM3, "Ms2 40 · Ms3 50 cb" (la lectura principal es Ms1); vacio en los demas sensores. */
        vm.lecturaWM3 = function (clave, sensor) {
            if (!sensor || sensor.type !== "WM3") return "";
            var nomenclatura = (raiz.DTALogic && raiz.DTALogic.nomenclatura) || (typeof require === "function" ? require("../../../logic/nomenclatura.js") : null);
            var indice = Number(String(clave).replace(/\D/g, ""));
            var l = nomenclatura ? nomenclatura.lecturasWM3(vm.sistema && vm.sistema.log, indice) : null;
            if (!l) return "";
            var texto = function (v) { return v === null ? "--" : Math.round(v); };
            return "Ms2 " + texto(l.ms2) + " · Ms3 " + texto(l.ms3) + " cb";
        };

        /** REQ-147: ciclos que el gateway lleva sin recibir de este sensor (0 = recibe; ver log.lo). */
        vm.ciclosSinRecepcion = function (clave) {
            var nevera = (raiz.DTALogic && raiz.DTALogic.nevera) || (typeof require === "function" ? require("../../../logic/nevera.js") : null);
            var indice = Number(String(clave).replace(/\D/g, ""));
            return nevera ? nevera.ciclosSinRecepcion(vm.sistema && vm.sistema.log, isFinite(indice) ? indice : null) : 0;
        };

        /** Senal del modem en % (logic/panel.js). */
        vm.senal = function () {
            return panel.porcentajeSenal(vm.sistema && vm.sistema.log && vm.sistema.log.signal);
        };
    }
    Controlador.$inject = ["dtaReglas"];

    var definicion = {
        templateUrl: "./assets/js/components/sistema/panel-sensores/panel-sensores.html?v=" + VERSION,
        controller: Controlador,
        controllerAs: "vm",
        bindings: { sistema: "<", sateliteActivo: "<", alSatelite: "&", clima: "<", mostrarLista: "<", valorSensor: "&", alGrafica: "&", alEditarSensor: "&", alAbrir: "&", alIntercambiar: "&", alNotificaciones: "&" }
    };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = { definicion: definicion, Controlador: Controlador, VERSION: VERSION };
    }
    if (raiz.angular) raiz.angular.module("Administracion").component("dtaPanelSensores", definicion);
})(typeof window !== "undefined" ? window : globalThis);
