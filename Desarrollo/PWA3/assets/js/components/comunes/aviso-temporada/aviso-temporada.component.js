/**
 * REQ-208 - <dta-aviso-temporada>: ventana que se abre sola al iniciar la app con una imagen de temporada
 * (felicitacion de Navidad 2026). Cada aviso tiene su periodo; fuera de el no se muestra.
 *
 *   - Se abre al terminar la pantalla de carga (una vez por sesion: las recargas por actualizacion no la repiten).
 *   - Se cierra con la X, "Cerrar", tocando fuera o con Escape.
 *   - "No volver a mostrar" lo oculta para siempre en este dispositivo.
 *
 *   <dta-aviso-temporada></dta-aviso-temporada>
 */
(function (raiz) {
    "use strict";

    var VERSION = "26.12.25.001";

    // Avisos de temporada (el primero vigente y no ocultado es el que se muestra). Fechas locales, inclusivas.
    var AVISOS = [
        {
            id: "navidad-2026",
            imagen: "./assets/images/avisos/navidad-2026.jpg",
            alt: "Feliz Navidad. Gracias por acompañarnos este año. Que 2027 llegue con salud y prosperidad para ti, tu familia y tu tierra. DTA-Agrícola.",
            desde: "2026-12-20",
            hasta: "2027-01-06"
        }
    ];

    function dos(n) { return (n < 10 ? "0" : "") + n; }
    function diaDe(fecha) { return fecha.getFullYear() + "-" + dos(fecha.getMonth() + 1) + "-" + dos(fecha.getDate()); }

    /** Aviso a mostrar hoy ("AAAA-MM-DD"), o null. ocultos/vistos(id) -> true si no se debe mostrar. */
    function avisoVigente(avisos, hoy, noMostrar) {
        return (avisos || []).filter(function (a) {
            return a && a.id && hoy >= a.desde && hoy <= a.hasta && !(noMostrar && noMostrar(a.id));
        })[0] || null;
    }

    function leer(almacen, clave) {
        try { return almacen && almacen.getItem(clave); } catch (e) { return null; }
    }
    function guardar(almacen, clave, valor) {
        try { if (almacen) almacen.setItem(clave, valor); } catch (e) { /* sin almacenamiento */ }
    }

    function ControladorAviso($window, $timeout, $document) {
        var vm = this;
        var esperas = 0;
        var alTeclear = function (evento) {
            if (vm.abierto && evento.key === "Escape") $timeout(function () { vm.cerrar(); });
        };

        vm.abierto = false;
        vm.noVolver = false;
        vm.aviso = null;

        vm.$onInit = function () {
            vm.aviso = avisoVigente(AVISOS, diaDe(new Date()), function (id) {
                return leer($window.localStorage, "dta-aviso-oculto:" + id) === "1" || leer($window.sessionStorage, "dta-aviso-visto:" + id) === "1";
            });
            if (vm.aviso) esperarCarga();
            $document.on("keydown", alTeclear);
        };

        vm.$onDestroy = function () { $document.off("keydown", alTeclear); };

        // Se abre cuando termina la pantalla de carga (#splash oculto); como mucho se espera ~8 s
        function esperarCarga() {
            var doc = $document[0];
            var splash = doc && doc.querySelector && doc.querySelector("#splash");
            var visible = splash && splash.style.display !== "none" && !splash.classList.contains("oculto");
            if (visible && esperas++ < 27) { $timeout(esperarCarga, 300); return; }
            $timeout(function () {
                vm.abierto = true;
                guardar($window.sessionStorage, "dta-aviso-visto:" + vm.aviso.id, "1");
                $timeout(function () {
                    var boton = $document[0] && $document[0].querySelector && $document[0].querySelector(".aviso-temporada-cerrar");
                    if (boton && boton.focus) boton.focus();
                });
            }, 400);
        }

        vm.cerrar = function () {
            if (vm.aviso && vm.noVolver) guardar($window.localStorage, "dta-aviso-oculto:" + vm.aviso.id, "1");
            vm.abierto = false;
        };
    }
    ControladorAviso.$inject = ["$window", "$timeout", "$document"];

    var definicion = {
        templateUrl: "./assets/js/components/comunes/aviso-temporada/aviso-temporada.html?v=" + VERSION,
        controller: ControladorAviso,
        controllerAs: "vm",
        bindings: {}
    };

    if (typeof module !== "undefined" && module.exports) {
        module.exports = { definicion: definicion, Controlador: ControladorAviso, avisoVigente: avisoVigente, AVISOS: AVISOS, VERSION: VERSION };
    }
    if (raiz.angular) raiz.angular.module("Administracion").component("dtaAvisoTemporada", definicion);
})(typeof window !== "undefined" ? window : globalThis);
