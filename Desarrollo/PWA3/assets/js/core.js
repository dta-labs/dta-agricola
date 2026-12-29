var subscriptionJSON = null;
var userTokenList = [];
var authUser = null;
var map = null;
var canvas = L.canvas();
var svg = L.svg();
var marker = {};
var shape = {};
var indicator = {};
var poligons = {};
var milatitud;
var milongitud;
var miaccuracy;
var charts = [];

/**
 * Puente hacia los modulos de logica (assets/js/logic/*).
 * Esos scripts deben cargarse ANTES de core.js en index.html. Si faltan, falla de forma
 * explicita en la primera llamada: nunca en silencio.
 */
function __modulo(nombre) {
    if (typeof DTALogic === "undefined" || !DTALogic[nombre]) {
        throw new Error("Modulo de logica no cargado: " + nombre +
            ". Revisa el orden de los <script> en index.html.");
    }
    return DTALogic[nombre];
}

/** Acceso al repositorio de datos creado en firebaseComm.js. Falla claro si falta. */
function __repo() {
    if (typeof repoDTA === "undefined" || !repoDTA) {
        throw new Error("Repositorio no inicializado: revisa el orden de los <script> "
            + "(services/repositorio.js y services/adaptadorFirebase.js antes de firebaseComm.js).");
    }
    return repoDTA;
}

/** Acceso al servicio de autenticacion creado en firebaseComm.js. */
function __auth() {
    if (typeof authDTA === "undefined" || !authDTA) {
        throw new Error("Servicio de autenticacion no inicializado: revisa el orden de los <script>.");
    }
    return authDTA;
}

/** Acceso al servicio de dominio de equipos creado en firebaseComm.js. */
function __equipos() {
    if (typeof equiposDTA === "undefined" || !equiposDTA) {
        throw new Error("Servicio de equipos no inicializado: revisa el orden de los <script>.");
    }
    return equiposDTA;
}

// Marca de version: si no ves esto en consola, el navegador sirve un core.js viejo.
console.log("[app] core.js 26.11.20.018");

// #region Controlador Angular

var app = angular.module("Administracion", ["ngRoute"]);

app.config(function ($routeProvider) {
    $routeProvider
        .when("/", {
            template: "<p ng-init='showListado()' style='display: none;'>listado</p>"
        })
        .when("/listado", {
            template: "<p ng-init='showListado()' style='display: none;'>listado</p>"
        })
        .when("/sistema", {
            template: "<p ng-init='showSistema()' style='display: none;'>sistema</p>"
        })
        .when("/mapas", {
            template: "<p ng-init='showMapas()' style='display: none;'>mapas</p>"
        })
        .when("/servicios", {
            template: "<p ng-init='showServicios()' style='display: none;'>servicios</p>"
        })
        .when("/estadisticas", {
            template: "<p ng-init='showEstadisticas()' style='display: none;'>estadisticas</p>"
        })
        .when("/ayuda", {
            template: "<p ng-init='showAyuda()' style='display: none;'>ayuda</p>"
        })
        .when("/login", {
            template: "<p ng-init='showLogin()' style='display: none;'>servicios</p>"
        });
});

app.controller("ControladorPrincipal", function ($scope, $timeout) {

    // #region Variables
    
    $scope.selectedWindow = 'intro';
    $scope.systems = {};
    // REQ-186: WS/v8 guarda registros versión 8 (un arreglo por sensor); se convierten al formato anterior al leerlos
    const logsV8 = (clave, snapshot) => __modulo("registro").envolverSnapshot(snapshot, ($scope.systems[clave] || {}).type);
    // $scope.systemsFails = {};
    $scope.showMore = false;
    // $scope.statisticSelectedSystem = {};
    let sendCommand = {};
    $scope.limitRegisters = 10;
    $scope.logs = {};
    let logRequestSequence = 0;
    let historyRequestId = 0;
    const latestLogRequestBySystem = {};
    $scope.historyLoadingOption = null;
    // $scope.logDetail = {};
    $scope.users = {};
    $scope.meteo = [];
    const OPENWEATHER_ICON_URL = "https://openweathermap.org/img/w";
    const historicalWeatherCache = new Map();
    $scope.as_config = false;
    $scope.as_adjust = false;
    $scope.as_more = false;
    $scope.as_hist = false;
    $scope.as_users = false;
    $scope.isPlanning = false;
    $scope.listOfCultures = {};   // nunca undefined: los <select ng-options> revientan con undefined
    $scope.tiposSuelos = [
        {"id": "1", "type": "Arcilloso limoso"},
        {"id": "2", "type": "Arcilloso arenoso"},
        {"id": "3", "type": "Franco arcilloso"},
        {"id": "4", "type": "Franco arcillo limoso"},
        {"id": "5", "type": "Franco arcillo arenoso"},
        {"id": "6", "type": "Franco"},
        {"id": "7", "type": "Franco limoso"},
        {"id": "8", "type": "Franco arenoso"},
        {"id": "9", "type": "Limoso"},
        {"id": "10", "type": "Areno Franco"},
        {"id": "11", "type": "Arenoso"}
    ];
    $scope.programaEstacionario = {
        nombre: '',
        fecha_inicio: '',
        fecha_fin: '',
        hora_inicio: '',
        cada: 1,
        periodo: 0,
        t: [0, 0, 0, 0, 0, 0, 0]
    };
    $scope.chartItems = 24;
    // Variable para controlar el tipo de gráfico seleccionado: 'moisture', 'humidity' o 'temperature'
    $scope.chartType = 'moisture';
    $scope.tempUnit = "F";
    
    // Método para cambiar el tipo de gráfico seleccionado
    $scope.setChartType = (type) => {
        $scope.chartType = type;
    }
    $scope.sensorNetworks = [];
    $scope.sensorsList = [];
    $scope.showSensorMapView = true;

    // REQ-078: la vista (mapa/mosaico) es de la RED de sensores y el valor principal (Ms/temperatura) de cada
    // SENSOR: se guardan en los ajustes del equipo, asi todos los que comparten la red ven lo mismo.
    //   systems/{red}/settings/viewMode = "map" | "tiles"
    //   systems/{red}/settings/sensors/S0/primaryValue = "temperature"   (sin campo = humedad del suelo)
    // REQ-121/122: catalogo de estaciones meteorologicas locales (region -> estacion) para los ajustes de la red de
    // sensores. Fuente: Firebase /stations (requiere sesion); mientras tanto, o si no se puede leer, el respaldo
    // assets/data/estaciones.json.
    let catalogoEstaciones = [];
    let respaldoEstaciones = [];   // REQ-182: assets/data/estaciones.json, con las coordenadas de UNIFRUT REM
    let estacionesDeFirebase = false;
    let leyendoEstaciones = false;
    const usarCatalogoEstaciones = lista => {
        // REQ-182: si /stations no trae coordenadas, se toman del respaldo (para ver las estaciones en el mapa)
        catalogoEstaciones = __modulo("estaciones").completarCoordenadas(lista, respaldoEstaciones);
        if (typeof dibujarEstaciones === "function") dibujarEstaciones();
        const sistema = $scope.actualSystem;
        if (sistema && sistema.type == "Sensor") {
            sistema.station = __modulo("estaciones").normalizar(sistema.station, catalogoEstaciones);
        }
        $scope.$evalAsync();
    };
    fetch("./assets/data/estaciones.json?v=26.12.21.001")
        .then(r => r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)))
        .then(lista => {
            respaldoEstaciones = Array.isArray(lista) ? lista : [];
            usarCatalogoEstaciones(estacionesDeFirebase ? catalogoEstaciones : respaldoEstaciones);
        })
        .catch(error => console.warn("[estaciones] no se pudo cargar el catalogo de respaldo:", error));
    const cargarEstaciones = () => {
        if (estacionesDeFirebase || leyendoEstaciones) return;
        leyendoEstaciones = true;
        __repo().leerEstaciones().then(datos => {
            leyendoEstaciones = false;
            const valor = datos && typeof datos.val === "function" ? datos.val() : datos;
            const lista = __modulo("estaciones").desdeFirebase(valor);
            if (lista.length) {
                estacionesDeFirebase = true;
                usarCatalogoEstaciones(lista);
            } else {
                console.warn("[estaciones] /stations vacio o con formato no reconocido; se usa el catalogo de respaldo");
            }
        }).catch(error => {
            leyendoEstaciones = false;
            console.warn("[estaciones] no se pudo leer /stations; se usa el catalogo de respaldo:", (error && error.message) || error);
        });
    };
    // REQ-143: Nevera e Invernadero comparten panel, sensores y logs (logic/nevera.js).
    const esTipoNevera = tipo => __modulo("nevera").esTipoNevera(tipo);
    $scope.esTipoNevera = esTipoNevera;
    $scope.regionesEstacion = () => __modulo("estaciones").regiones(catalogoEstaciones);
    $scope.estacionesDeRegion = region => __modulo("estaciones").deRegion(catalogoEstaciones, region);

    const guardarAjustes = (clave, cambios) => {
        try {
            __repo().actualizarAjustesSistema(clave, cambios)
                .catch(error => console.warn("[ajustes] no se pudo guardar la vista:", error));
        } catch (error) {
            console.warn("[ajustes] no se pudo guardar la vista:", error);
        }
    };

    $scope.guardarIntercambioSensor = (clave, temperatura) => {
        const sistema = $scope.actualSystem;
        if (!sistema || !sistema.key || !sistema.sensors || !sistema.sensors[clave]) return;
        if (temperatura) sistema.sensors[clave].primaryValue = "temperature";
        else delete sistema.sensors[clave].primaryValue;
        const cambios = {};
        cambios[`sensors/${clave}/primaryValue`] = temperatura ? "temperature" : null;
        guardarAjustes(sistema.key, cambios);
    };

    $scope.toggleSensorMapView = () => {
        $scope.showSensorMapView = !$scope.showSensorMapView;
        if ($scope.actualSystem && $scope.actualSystem.key) {
            $scope.actualSystem.viewMode = $scope.showSensorMapView ? "map" : "tiles";
            guardarAjustes($scope.actualSystem.key, { viewMode: $scope.actualSystem.viewMode });
        }

        if ($scope.showSensorMapView) {
            pedirEncuadre($scope.actualSystem);   // REQ-117: al volver a la vista de mapa, encuadrar la red
            volverAMostrarMapa();
        }
    };

    // ===================== REQ-089: vista satelital (NDVI) =====================
    // Pivote: el circulo del pivote seleccionado. Red de sensores y estacionario: todas las parcelas del usuario.
    // Imagen de logic/satelite.js (fuente provisional) recortada al contorno de cada area con un SVG.
    $scope.vistaSatelital = false;
    let capaNdvi = null;
    let leyendaNdvi = null;
    let recortesNdvi = 0;

    // REQ-157: progreso de carga (las imagenes tardan) y copia local (services/cache-satelite.js)
    let progresoNdvi = null;
    let objetosNdvi = [];
    const cacheSatelite = () => (window.DTAServicios && window.DTAServicios.cacheSatelite) || null;

    const pintarProgresoNdvi = () => {
        const p = progresoNdvi;
        if (!p || !p.div) return;
        const hechas = p.listas + p.fallidas;
        const terminado = hechas >= p.total;
        p.div.classList.toggle("terminado", terminado);
        if (!terminado) {
            p.div.innerHTML = '<span class="ndvi-spinner" aria-hidden="true"></span><span class="ndvi-progreso-texto">Cargando imágenes satelitales ' +
                hechas + ' de ' + p.total + '</span><span class="ndvi-progreso-barra"><i style="width:' + Math.round(hechas * 100 / p.total) + '%"></i></span>';
            return;
        }
        if (!p.fallidas) { p.div.remove(); progresoNdvi.div = null; return; }
        p.div.innerHTML = '<span class="ndvi-progreso-texto">' + p.fallidas + (p.fallidas === 1 ? ' imagen no se pudo cargar' : ' imágenes no se pudieron cargar') +
            '</span><button type="button" class="ndvi-reintentar">Reintentar</button>';
        const boton = p.div.querySelector(".ndvi-reintentar");
        if (boton) boton.addEventListener("click", () => { $scope.$evalAsync(() => { $scope.vistaSatelital = mostrarNdvi(); }); });
    };

    const imagenNdviTermino = (ok) => {
        if (!progresoNdvi) return;
        if (ok) progresoNdvi.listas += 1; else progresoNdvi.fallidas += 1;
        pintarProgresoNdvi();
    };

    const svgNdvi = (url, ancho, alto, recorte, respaldo, urlFecha, pedida) => {
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("viewBox", `0 0 ${ancho} ${alto}`);
        svg.setAttribute("preserveAspectRatio", "none");
        const id = "recorte-ndvi-" + (++recortesNdvi);
        const defs = document.createElementNS(ns, "defs");
        const clip = document.createElementNS(ns, "clipPath");
        clip.setAttribute("id", id);
        const forma = document.createElementNS(ns, recorte.circulo ? "circle" : "polygon");
        if (recorte.circulo) ["cx", "cy", "r"].forEach(k => forma.setAttribute(k, recorte.circulo[k]));
        else forma.setAttribute("points", recorte.puntos);
        clip.appendChild(forma);
        defs.appendChild(clip);
        svg.appendChild(defs);
        const imagen = document.createElementNS(ns, "image");
        const fuente = (src) => {
            imagen.setAttribute("href", src);
            imagen.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", src);
            if (/^blob:/.test(src)) objetosNdvi.push(src);
        };
        imagen.setAttribute("width", ancho);
        imagen.setAttribute("height", alto);
        imagen.setAttribute("preserveAspectRatio", "none");
        imagen.setAttribute("clip-path", `url(#${id})`);
        let contada = false;
        const terminar = (ok) => { if (contada) return; contada = true; imagenNdviTermino(ok); };
        imagen.addEventListener("load", () => terminar(true));
        imagen.addEventListener("error", () => {
            // REQ-112: si la paleta propia falla, se pide con el render de Esri antes de avisar.
            if (respaldo && !imagen.dataset.respaldo) {
                imagen.dataset.respaldo = "1";
                fuente(respaldo);
                return;
            }
            terminar(false);
        });
        svg.appendChild(imagen);
        // REQ-157: la copia guardada si la hay (y la nueva si el catalogo tiene una mas reciente)
        const cache = cacheSatelite();
        if (cache) cache.obtener(url, urlFecha, fuente, pedida).then(fuente, () => fuente(url));   // REQ-159
        else fuente(url);
        return svg;
    };

    const capaNdviDe = (caja, recorte, pedida) => {
        const satelite = __modulo("satelite");
        const [ancho, alto] = satelite.tamanoImagen(caja);
        const url = satelite.urlNdvi(caja, ancho, alto);
        const respaldo = satelite.urlNdvi(caja, ancho, alto, true);
        const forma = recorte.puntos ? { puntos: satelite.puntosEnImagen(recorte.puntos, caja, ancho, alto) }
            : { circulo: satelite.circuloEnImagen(recorte.lat, recorte.lng, recorte.radio, caja, ancho, alto) };
        return L.svgOverlay(svgNdvi(url, ancho, alto, forma, respaldo, satelite.urlFechaReciente(caja), pedida), satelite.limites(caja), { pane: "ndvi", interactive: false });
    };

    let alMoverMapaNdvi = null;
    const quitarNdvi = () => {
        if (alMoverMapaNdvi && map) map.off("moveend", alMoverMapaNdvi);
        alMoverMapaNdvi = null;
        if (capaNdvi && map) map.removeLayer(capaNdvi);
        if (leyendaNdvi && map) map.removeControl(leyendaNdvi);
        if (progresoNdvi && progresoNdvi.div) progresoNdvi.div.remove();
        progresoNdvi = null;
        objetosNdvi.forEach(u => { try { URL.revokeObjectURL(u); } catch (error) { /* ya liberada */ } });
        objetosNdvi = [];
        capaNdvi = null;
        leyendaNdvi = null;
        if (map) map.getContainer().classList.remove("mapa-ndvi");
    };

    const mostrarNdvi = () => {
        if (!map) return false;
        quitarNdvi();
        if (!map.getPane("ndvi")) {
            map.createPane("ndvi");
            map.getPane("ndvi").style.zIndex = 350;          // debajo de las parcelas (400): se siguen pudiendo tocar
            map.getPane("ndvi").style.pointerEvents = "none";
        }
        const satelite = __modulo("satelite");
        const geo = __modulo("geo");
        // REQ-196: solo las areas del equipo seleccionado (antes, REQ-157, las de todos los equipos del usuario)...
        const areas = satelite.areasDelEquipo($scope.actualSystem, geo.normalizarPoligono, geo.esPoligonoValido, geo.esCoordenadaValida);
        if (!areas.length) {
            if (window.M && M.toast) M.toast({ html: "Este equipo aún no tiene parcelas dibujadas en el mapa." });
            return false;
        }
        const contenedor = map.getContainer();
        capaNdvi = L.layerGroup().addTo(map);
        // REQ-158: ...pero solo se piden las que SE VEN en el mapa (cada imagen consume creditos del servicio). Al
        // mover o acercar el mapa se agregan las nuevas que entran en la vista; las ya pedidas no se repiten.
        const pedidas = new Set();
        // REQ-159: solo la carga que pide el usuario (activar Satelite o Reintentar) consulta si hay imagenes mas
        // recientes; las que entran al mover el mapa usan la copia guardada si la hay.
        const cargarVisibles = (pedida) => {
            if (!capaNdvi || !map) return;
            const b = map.getBounds();
            const vista = { sur: b.getSouth(), oeste: b.getWest(), norte: b.getNorth(), este: b.getEast() };
            const nuevas = satelite.areasEnVista(areas, vista).filter(a => !pedidas.has(a.clave));
            if (!nuevas.length) return;
            if (nuevas.length > satelite.MAXIMO_POR_VISTA) {
                // mapa muy alejado: no se piden decenas de imagenes de golpe
                if (window.M && M.toast) M.toast({ html: "Acerca el mapa para ver la imagen satelital (" + nuevas.length + " parcelas a la vista)." });
                return;
            }
            if (!progresoNdvi || !progresoNdvi.div) {
                const div = document.createElement("div");
                div.className = "mapa-progreso-ndvi";
                div.setAttribute("role", "status");
                div.setAttribute("aria-live", "polite");
                contenedor.appendChild(div);
                progresoNdvi = { total: 0, listas: 0, fallidas: 0, div };
            }
            progresoNdvi.total += nuevas.length;
            pintarProgresoNdvi();
            nuevas.forEach(a => {
                pedidas.add(a.clave);
                capaNdvi.addLayer(capaNdviDe(satelite.cajaDeArea(a), a.circulo ? a.circulo : { puntos: a.puntos }, pedida === true));
            });
        };
        cargarVisibles(true);
        alMoverMapaNdvi = () => cargarVisibles(false);
        map.on("moveend", alMoverMapaNdvi);
        leyendaNdvi = L.control({ position: "bottomright" });
        leyendaNdvi.onAdd = () => {
            const leyenda = L.DomUtil.create("div", "mapa-leyenda-ndvi");
            leyenda.innerHTML = '<b>Vigor (NDVI)</b><span class="leyenda-ndvi-barra"></span>' +
                '<span class="leyenda-ndvi-extremos"><span>Escaso</span><span>Vigoroso</span></span>' +
                '<small>Sentinel-2 · Esri, ESA</small>';
            return leyenda;
        };
        leyendaNdvi.addTo(map);
        contenedor.classList.add("mapa-ndvi");
        const cache = cacheSatelite();
        if (cache) cache.limpiar();
        return true;
    };

    $scope.alternarVistaSatelital = () => {
        if ($scope.vistaSatelital) {
            quitarNdvi();
            $scope.vistaSatelital = false;
            return;
        }
        // En una red de sensores en mosaico, la imagen se ve en el mapa.
        if ($scope.actualSystem && $scope.actualSystem.type == "Sensor" && !$scope.showSensorMapView) $scope.toggleSensorMapView();
        $scope.vistaSatelital = mostrarNdvi();
    };

    // REQ-080: al volver a la vista de mapa. Con el mapa oculto (0x0) los datos siguen llegando y Leaflet recorta
    // cada poligono al area visible, que es nula: las parcelas quedaban vacias aunque siguieran en el mapa.
    // Tras recalcular el tamano se redibujan las capas vectoriales (no las teselas) y las areas de la red.
    const volverAMostrarMapa = () => {
        $timeout(() => {
            if (!map) return;
            map.invalidateSize();
            map.eachLayer(capa => { if (capa instanceof L.Path) capa.redraw(); });
            const actual = $scope.actualSystem;
            if (actual && actual.type == "Sensor") dibujarAreasDeSensores(($scope.systems && $scope.systems[actual.key]) || actual);
            encuadrarSiPendiente();   // REQ-117
        });
    };

    // #endregion Variables

    // #region NAVEGACION

    $scope.showListado = () => {
        $scope.showWindow('listado');
    }

    $scope.showSistema = () => {
        $scope.showWindow('sistema');
    }

    $scope.showMapas = () => {
        $scope.showWindow('mapas');
    }

    $scope.showServicios = () => {
        $scope.showWindow('servicios');
    }

    $scope.showEstadisticas = () => {
        $scope.showWindow('estadisticas');
    }

    $scope.showAyuda = () => {
        $scope.abrirAyuda();   // REQ-050: la ruta #!/ayuda abre el modal
    }

    $scope.showLogin = () => {
        $scope.login();
    }

    // REQ-117: encuadre del mapa en el equipo (ver encuadrarEnEquipo)
    let encuadrePendiente = null;      // clave del equipo por encuadrar
    let ultimoEncuadre = null;         // clave del ultimo equipo encuadrado (no se re-encuadra con cada ajuste)

    $scope.showWindow = windowsName => {
        $scope.showMore = false;
        if (!$scope.authUser) {
            $scope.selectedWindow = 'login';
            showContent();
            return;
        }
        $scope.selectedWindow = windowsName;
        if (windowsName == "listado") {
            ultimoEncuadre = null;   // REQ-117: al volver a entrar a un equipo, el mapa se encuadra de nuevo
            systemsETL();
        }
        // window.scrollTo(0, 0);
        showContent();
        volverArriba();                              // REQ-137
        if (windowsName == "sistema") $timeout(ajustarAltoDelSistema);
    }

    // ===================== REQ-137: la cabecera ya no se corta al trabajar con el mapa =====================
    // El mapa media calc(100vh - 40px) y quedaba debajo de la cabecera y de un margen de 40 px: la vista del sistema era
    // ~50 px (en el celular, mas: 100vh es la pantalla sin barras del navegador) mas alta que la pantalla. #contenido
    // tiene overflow: hidden, pero el navegador igual lo desplaza al enfocar el mapa, abrir un popup o el teclado: la
    // cabecera quedaba cortada (titulo y controles fuera de la vista) y la barra de controles de abajo, tapada.
    // 1) El alto del mapa se calcula con el espacio que de verdad queda debajo de la cabecera.
    // 2) #contenido y la pagina vuelven arriba si algo los desplaza (salvo mientras se escribe en un campo).
    // (declaraciones de funcion: showWindow puede llamarlas antes de llegar a esta linea)
    function editandoCampo() {
        const activo = document.activeElement;
        return !!activo && (/^(INPUT|TEXTAREA|SELECT)$/.test(activo.tagName) || activo.isContentEditable);
    }
    function volverArriba() {
        const contenido = document.getElementById("contenido");
        if (contenido && (contenido.scrollTop || contenido.scrollLeft)) { contenido.scrollTop = 0; contenido.scrollLeft = 0; }
        if (!editandoCampo() && (window.scrollY || window.scrollX)) window.scrollTo(0, 0);
    }
    function ajustarAltoDelSistema() {
        const fila = document.querySelector("#sistema .contentEstacionario");
        if (!fila || !fila.offsetParent) return;                  // la vista del sistema no se ve
        volverArriba();
        const altoVisible = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
        const alto = Math.max(260, Math.floor(altoVisible - fila.getBoundingClientRect().top));
        [fila, document.querySelector("#sistema .main-container.map"), document.getElementById("map")]
            .forEach(el => { if (el) el.style.height = alto + "px"; });
    }
    (() => {
        const contenido = document.getElementById("contenido");
        if (contenido) contenido.addEventListener("scroll", volverArriba, { passive: true });
        window.addEventListener("scroll", () => { if (!editandoCampo()) volverArriba(); }, { passive: true });
        document.addEventListener("focusout", () => setTimeout(volverArriba, 150));   // al cerrar el teclado (iOS)
        let pendiente = null;
        const alCambiarTamano = () => { clearTimeout(pendiente); pendiente = setTimeout(ajustarAltoDelSistema, 120); };
        window.addEventListener("resize", alCambiarTamano);
        window.addEventListener("orientationchange", alCambiarTamano);
        if (window.visualViewport) window.visualViewport.addEventListener("resize", alCambiarTamano);
    })();

    systemsETL = () => {
        if ($scope.systems) {
            for (let locationKey in $scope.systems) {
                $scope.systems[locationKey].status = $scope.systems[locationKey].status == true || $scope.systems[locationKey].status == "ON" ? "ON" : "OFF";
                $scope.systems[locationKey].sensorSecurity = $scope.systems[locationKey].sensorSecurity == true || $scope.systems[locationKey].sensorSecurity == "ON" ? "ON" : "OFF";
                $scope.systems[locationKey].sensorVoltage = $scope.systems[locationKey].sensorVoltage == true || $scope.systems[locationKey].sensorVoltage == "ON" ? "ON" : "OFF";
                $scope.systems[locationKey].sensorPosition = $scope.systems[locationKey].sensorPosition == true || $scope.systems[locationKey].sensorPosition == "ON" ? "ON" : "OFF";
                $scope.systems[locationKey].direction = $scope.systems[locationKey].direction == true || $scope.systems[locationKey].direction == "FF" ? "FF" : "RR";
            }
        }
    }

    showContent = () => {
        // document.getElementById("intro").style.display = "none";
        const contenido = document.getElementById("contenido");
        if (contenido) contenido.style.display = "block";
        // $scope.$apply();
    }

    // #endregion NAVEGACION

    // #region USER

    $scope.updateUserInfo = () => {
        let profile = {
            "direccion": document.getElementById("inputAddress").value,
            "estado": document.getElementById("inputLocation").value,
            "zipCode": document.getElementById("inputZip").value,
            "bankAccount": document.getElementById("inputCBancaria").value
        };
        updateUserInfo(convertDotToDash($scope.authUser.email), profile);
        swal({
            title: "Perfil de usuario",
            text: "Sus datos personales han sido actualiados",
            icon: "warning",
            button: true,
            dangerMode: true,
        });

    }

    // REQ-019: un solo observador y sin revertir una sesion ya establecida.
    // REQ-035: pero si el usuario PIDE salir, el evento nulo se respeta.
    let observandoSesion = false;
    let huboSesionEnEstaCarga = false;
    let cierreDeSesionPedido = false;

    const reglasLogin = () => (typeof DTALogic !== "undefined" && DTALogic.login) ? DTALogic.login : null;

    // REQ-165: correo del usuario cuyos datos se cargaron en esta pagina. Si entra OTRO (alta de cuenta nueva, o salir
    // y entrar con otra cuenta), se recarga la app: equipos, perfil, bandeja y escuchas eran del anterior.
    let correoCargadoEnEstaPagina = null;
    // REQ-177: clave del equipo recien creado, para abrirlo despues de recargar
    const ABRIR_TRAS_ALTA = "dta-abrir-tras-alta";
    const equipoPorAbrirTrasAlta = () => {
        try { return sessionStorage.getItem(ABRIR_TRAS_ALTA); } catch (error) { return null; }
    };
    const avisoTrasAlta = () => {
        let texto = null;
        try { texto = sessionStorage.getItem("dta-aviso-tras-alta"); sessionStorage.removeItem("dta-aviso-tras-alta"); } catch (error) { /* sin sessionStorage */ }
        if (texto && typeof swal === "function") swal({ title: "¡Bienvenido a DTA-Agrícola!", text: texto, icon: "success" });
    };

    listenUserStatus = () => {
        if (observandoSesion) return;
        observandoSesion = true;
        console.log("[auth] registrando observador de sesion");
        __auth().observar(sesion => {
            if (sesion.autenticado) {
                // REQ-167: cuenta nueva con el correo sin verificar: no entra (se cierra la sesion y queda el acceso)
                if (reglasLogin() && reglasLogin().requiereVerificacion && reglasLogin().requiereVerificacion(sesion.usuario)) {
                    console.log("[auth] correo sin verificar:", sesion.usuario.email, "- no se entra");
                    cierreDeSesionPedido = true;
                    pantallaDeInicio("listo");
                    __auth().cerrarSesion().catch(error => console.warn("[auth] no se pudo cerrar la sesion:", error));
                    return;
                }
                const correo = sesion.usuario && sesion.usuario.email;
                if (correoCargadoEnEstaPagina && correo && correo !== correoCargadoEnEstaPagina) {
                    console.log("[auth] cambio de usuario (" + correoCargadoEnEstaPagina + " -> " + correo + "): se recarga la app");
                    location.reload();
                    return;
                }
                correoCargadoEnEstaPagina = correo || correoCargadoEnEstaPagina;
                huboSesionEnEstaCarga = true;
                cierreDeSesionPedido = false;
                console.log("[sesion] autenticado:", sesion.usuario && sesion.usuario.email);
                // REQ-035 C-5: el callback de Firebase esta fuera del ciclo de Angular.
                $scope.$evalAsync(() => {
                    $scope.fotoUsuarioFallo = false;
                    $scope.authUser = sesion.usuario;
                    authUser = $scope.authUser;
                    getUserData();
                    $scope.vistaPrincipal = "resumen";   // REQ-114: la app entra por el resumen
                    $scope.showWindow('listado');
                    avisoTrasAlta();                      // REQ-165
                });
                // REQ-105: se retira al llegar el primer equipo (o a los 5 s si no tiene ninguno).
                pantallaDeInicio("avance", 92, "Cargando tus equipos…");
                setTimeout(() => pantallaDeInicio("listo"), 5000);
                return;
            }

            // Un evento nulo despues de una sesion valida es transitorio (el popup se esta
            // cerrando o expiro una peticion anterior): NO debe devolver al login ni borrar nada.
            // REQ-035 C-4: salvo que el usuario haya pedido salir.
            const ignorar = reglasLogin()
                ? reglasLogin().debeIgnorarSesionNula({ huboSesion: huboSesionEnEstaCarga, cierrePedido: cierreDeSesionPedido })
                : (huboSesionEnEstaCarga && !cierreDeSesionPedido);
            if (ignorar) {
                console.warn("[auth] evento nulo ignorado: la sesion ya estaba establecida");
                return;
            }

            console.log("[auth] sin sesion: se muestra el login");
            pantallaDeInicio("listo");   // REQ-105: sin sesion, se muestra el acceso
            huboSesionEnEstaCarga = false;
            cierreDeSesionPedido = false;
            removeFirebaseListeners();
            $scope.$evalAsync(() => {
                $scope.authUser = null;
                authUser = null;
                $scope.tipoUsuario = 0;
                $scope.showWindow('login');
            });
        });
    };

    getUserData = () => {
        // loadUserData($scope.authUser.email).then(result => {
        loadUserLocations($scope.authUser.email).then(result => {
            $scope.userLocations = result;
            if (typeof syncFirebaseMessagingIfAuthorized === "function") {
                syncFirebaseMessagingIfAuthorized($scope.authUser.email);
            }
            if (result[convertDotToDash($scope.authUser.email)]) {
                $scope.userProfile = result[convertDotToDash($scope.authUser.email)].profile;
                // REQ-101: bandeja de este usuario y lo que llego con la app cerrada.
                cargarBandeja();
                recogerNotificacionesPendientes();
                loadSystems();
            } else {
                // REQ-168: usuario sin registro (cuenta recien creada): no tiene equipos -> bienvenida, no el resumen en cero
                $scope.systems = [];
                $scope.sinEquipos = true;
                pantallaDeInicio("listo");
            }
            $scope.showWindow('listado');
            $scope.$apply();
        }).catch(error => {
            // REQ-017: sin esto, un fallo de permisos dejaba la app colgada en el login.
            console.error("[login] no se pudieron leer los datos del usuario:", error);
            $scope.userLocations = {};
            $scope.showWindow('listado');
            try { $scope.$apply(); } catch (ignorado) { /* ya en digest */ }
            if (typeof swal === "function") {
                swal({
                    title: "No se pudieron cargar tus datos",
                    text: (error && error.message) || String(error),
                    icon: "warning"
                });
            }
        });
    }

    $scope.login = () => {
        // if (!ui) {
        //     initializeFirebaseUI();
        // }
        $scope.showWindow("login");
    }

    /**
     * REQ-035: UNA sola salida. Cierra la sesion de Firebase, cancela los listeners de RTDB,
     * limpia la sesion local (conserva preferencias del dispositivo) y muestra el login.
     * Todos los botones "Salir" llaman a esta funcion.
     */
    $scope.salir = () => {
        cierreDeSesionPedido = true;
        console.log("[auth] cierre de sesion pedido por el usuario");
        try { removeFirebaseListeners(); } catch (error) { console.warn("[auth] listeners:", error); }
        limpiarSesionLocal();
        return __auth().cerrarSesion().then(() => {
            $scope.$evalAsync(() => {
                $scope.authUser = null;
                authUser = null;
                $scope.tipoUsuario = 0;
                $scope.showWindow('login');
            });
        }).catch(error => {
            cierreDeSesionPedido = false;
            console.error("[auth] no se pudo cerrar la sesion:", error);
            if (typeof swal === "function") {
                swal({ title: "No se pudo cerrar la sesión", text: (error && error.message) || String(error), icon: "warning" });
            }
        });
    };

    // Compatibilidad: el nombre antiguo apunta a la salida unica.
    $scope.logout = () => $scope.salir();

    $scope.isSystemOfRole = (role) => {
        let userRole = "";
        if ($scope.actualSystem && $scope.userLocations && $scope.authUser && $scope.userLocations[convertDotToDash($scope.authUser.email)] && $scope.userLocations[convertDotToDash($scope.authUser.email)].systems) {
            userRole = $scope.userLocations[convertDotToDash($scope.authUser.email)].systems[$scope.actualSystem.key];
        }
        let result = (userRole == role) ? true : false;
        return result;
    }

    // #endregion USER

    /**
     * REQ-019: limpia solo lo de la sesion, conservando las preferencias del dispositivo.
     * Antes se hacia localStorage.clear(), que borraba tambien notificaciones y sonido.
     */
    const limpiarSesionLocal = () => {
        const preferencias = {};
        ["notificacionesHabilitadas", "sonidoHabilitado"].forEach(clave => {
            preferencias[clave] = localStorage.getItem(clave);
        });
        localStorage.clear();
        Object.keys(preferencias).forEach(clave => {
            if (preferencias[clave] !== null) localStorage.setItem(clave, preferencias[clave]);
        });
    };

    // #region DEVICES

    const removeFirebaseListeners = () => {
        // REQ-013: las suscripciones de equipos las posee el servicio; aqui solo se delega.
        __equipos().detenerTodo();
    };

    const listenLatestSystemLog = (locationKey, logDirectory) => {
        // REQ-013: el servicio no re-suscribe si la ruta no cambio.
        __equipos().escucharUltimoLog(locationKey, logDirectory, crudo => {
            const logs = logsV8(locationKey, crudo);   // REQ-186
            if (!logs.val() || !$scope.systems[locationKey]) return;
            processSystemLogSnapshot(locationKey, logs, false);
        }, error => {
            console.error(`Error al escuchar los datos de ${locationKey}:`, error);
        });
    };

    // REQ-151: nombres de cultivo mal escritos en la base ("Jalape��o", "Manazana"): se corrigen en la base la
    // primera vez que se leen (catalogo /cultivos y cultivos de cada equipo) y en memoria. Una vez por sesion y ruta.
    const correccionesIntentadas = new Set();
    const corregirNombresDeCultivos = (sistema, clave) => {
        const cultivos = __modulo("cultivos");
        const cambios = {};
        ["sensors", "plots", "plans"].forEach(rama => {
            const parcial = cultivos.correccionesDeNombres(sistema && sistema[rama], ["culture"]);
            Object.keys(parcial).forEach(ruta => { cambios[rama + "/" + ruta] = parcial[ruta]; });
        });
        if (!Object.keys(cambios).length || correccionesIntentadas.has("systems/" + clave)) return;
        correccionesIntentadas.add("systems/" + clave);
        cultivos.aplicarCorrecciones(sistema, cambios);
        Promise.resolve(__repo().actualizarAjustesSistema(clave, cambios))
            .then(() => console.info("[cultivos] nombres corregidos en " + clave + ":", cambios))
            .catch(error => console.warn("[cultivos] no se pudieron corregir los nombres de " + clave + ":", (error && error.message) || error));
    };
    const corregirNombresDelCatalogo = (catalogo) => {
        const cultivos = __modulo("cultivos");
        const cambios = cultivos.correccionesDeNombres(catalogo, ["culture", "detail"]);
        if (!Object.keys(cambios).length || correccionesIntentadas.has("cultivos")) return;
        correccionesIntentadas.add("cultivos");
        cultivos.aplicarCorrecciones(catalogo, cambios);
        Promise.resolve(__repo().actualizarCultivos(cambios))
            .then(() => console.info("[cultivos] catalogo corregido:", cambios))
            .catch(error => console.warn("[cultivos] no se pudo corregir el catalogo:", (error && error.message) || error));
    };

    let esperaDeEquipos = null;
    const ESPERA_DE_EQUIPOS_MS = 10000;
    loadSystems = () => {
        if (!$scope.authUser) return;
        const usuario = $scope.userLocations[convertDotToDash($scope.authUser.email)];
        // REQ-180: administrador y desarrollador (profile.role) ven todos los equipos sin estar vinculados
        if (__modulo("roles").accedeATodos(usuario && usuario.profile)) {
            listarTodosLosSistemas()
                .then(claves => cargarEquipos(claves))   // cargarEquipos hace su propio $apply
                .catch(error => {
                    console.error("[roles] no se pudo obtener la lista de equipos:", error);
                    cargarEquipos(Object.keys((usuario && usuario.systems) || {}));
                });
            return;
        }
        cargarEquipos(Object.keys((usuario && usuario.systems) || {}));
    }

    const cargarEquipos = (claves) => {
        // REQ-115: bienvenida en el resumen. REQ-168: tambien con la lista de equipos vacia (antes, {} contaba como
        // "con equipos" y se veia el resumen en cero)
        if (!claves || !claves.length) { $scope.systems = []; $scope.sinEquipos = true; pantallaDeInicio("listo"); return; }
        $scope.sinEquipos = false;
        // REQ-168: si ninguno de sus equipos llega (borrados o sin permiso), es como no tener equipos
        clearTimeout(esperaDeEquipos);
        esperaDeEquipos = setTimeout(() => {
            if (!Object.keys($scope.systems || {}).length) $scope.$evalAsync(() => { $scope.sinEquipos = true; });
        }, ESPERA_DE_EQUIPOS_MS);

        // REQ-013: el servicio sostiene las suscripciones; aqui se hace el trabajo de vista.
        __equipos().cargar(claves, {
            alCambiarSistema: (sistema, locationKey) => {
                pantallaDeInicio("listo");   // REQ-105: ya hay equipos que mostrar
                // REQ-179: equipo eliminado (oculto): fuera de la app para todos sus usuarios
                if (__modulo("equipos").estaOculto(sistema) && !__modulo("roles").veEliminados(rolEnSistema(locationKey))) {   // REQ-180
                    quitarEquipoDeLaVista(locationKey);
                    $scope.$evalAsync();
                    return;
                }
                pedirPronostico();           // REQ-114: minima de la noche para el resumen
                pedirRegistrosDeRiego(sistema, locationKey);   // REQ-194: agua aplicada hoy y ayer
                // REQ-081: los ajustes llegan SIN el log (va en otra ruta). Sin esto, cualquier cambio de ajustes
                // (p. ej. guardar la vista mapa/mosaico, REQ-078) dejaba el sistema sin lecturas y el mapa en gris.
                const anterior = $scope.systems[locationKey];
                if (anterior && anterior.log && !sistema.log) sistema.log = anterior.log;
                $scope.systems[locationKey] = sistema;
                corregirNombresDeCultivos(sistema, locationKey);   // REQ-151
                loadSystemUsers(locationKey);
                getMetorologicalData(locationKey);
                const dir = __modulo("equipos").carpetaDeLogs(sistema.type);
                $scope.loadSystemLog(locationKey, 1, `/${dir}`);
                listenLatestSystemLog(locationKey, dir);
                if ($scope.actualSystem && locationKey === $scope.actualSystem.key) {
                    $scope.selectSystem(sistema, true);
                } else if (equipoPorAbrirTrasAlta() === locationKey) {
                    // REQ-177: el equipo recien creado se abre solo (y, sin sensores, pide el primero)
                    try { sessionStorage.removeItem(ABRIR_TRAS_ALTA); } catch (error) { /* sin sessionStorage */ }
                    $scope.selectSystem(sistema);
                }
                $scope.$evalAsync();
            },
            alError: (locationKey, error) => {
                console.error(`Error al escuchar los datos de ${locationKey}:`, error);
            },
        });
        $scope.$apply();
    }

    loadSystemUsers = (locationKey) => {
        __equipos().escucharUsuarios(locationKey, users => {
            if (users.val()) {
                $scope.users[locationKey] = users.val();
            }
        });
    }

    $scope.loadSystemLog = (locationKey, registers, set = "/logs", requestId = null, updateCurrentLog = true, dateRange = null) => {
        requestId = requestId === null ? ++logRequestSequence : requestId;
        latestLogRequestBySystem[locationKey] = requestId;
        const consulta = dateRange
            ? __repo().leerLogsPorRango(locationKey, set, dateRange.start, dateRange.end)
            : __repo().leerLogs(locationKey, set, registers);
        return consulta.then(crudo => {
            const logs = logsV8(locationKey, crudo);   // REQ-186: registros versión 8 al formato que usa la app
            // Una respuesta de un periodo anterior no debe reemplazar la ultima
            // seleccion del usuario si hizo clic de nuevo antes de que terminara.
            if (requestId !== latestLogRequestBySystem[locationKey]) return;
            if (logs.val()) {
                $scope.logs[locationKey] = logs.val();
                $scope.logsArray = {};
                $scope.logsArray = Object.values($scope.logs);
                // Las consultas históricas alimentan las gráficas, pero no deben
                // sustituir el registro en vivo ni reconstruir un popup abierto.
                if (updateCurrentLog) {
                    processSystemLogSnapshot(locationKey, logs, true);
                }
                invertLog();
            }
        });
    }

    const processSystemLogSnapshot = (locationKey, logs, updateHistory) => {
        const system = $scope.systems[locationKey];
        const logValues = Object.values(logs.val() || {});
        if (!system || !logValues.length) return;

        const log = logValues[logValues.length - 1];
        let position = parseInt(log.position || 0);
        position -= parseInt(system.magneticDesv || "0");
        position -= parseInt(system.posManualAdj || "0");
        log.position = position;
        log.statusTime = calcStatusTime(log.date, log.update);
        system.log = log;

        processingSensors(locationKey);
        registrarCambioDeEquipo(system);   // REQ-114: "Hoy" (cambios de estado de cada equipo)
        if (map && marker[locationKey]) {
            actualizarIconoDeEquipo(system);   // REQ-088: el color del pin sigue al estado
            refreshSensorMapContent(system);
            // REQ-081: con cada lectura nueva, tambien el color de las parcelas y de los marcadores de sensor
            // (antes solo cambiaban al recibir ajustes).
            if (system.type == "Sensor") dibujarAreasDeSensores(system);
        }
        findCommErrors();
        const positionElement = document.getElementById('pos_' + locationKey);
        if (positionElement) {
            positionElement.style.transform = 'rotate(' + position + 'deg)';
        }
        updateCompass(system);
        hideSpinner(locationKey, log.state);
        processingAlerts(locationKey);
        updateNeveraDataRaw(locationKey);
        if (updateHistory) setDeviceSpecificData();
        $scope.$evalAsync();
    };

    const updateNeveraDataRaw = locationKey => {
        const system = $scope.systems[locationKey];
        if (!esTipoNevera(system?.type) || $scope.actualSystem?.key !== locationKey || !system.log?.dataRaw) return;

        try {
            $scope.actualSystemDataRaw = JSON.parse(system.log.dataRaw);
        } catch (error) {
            console.error(`dataRaw inválido en la nevera ${locationKey}:`, error);
        }
    };

    processingAlerts = (locationKey) => {
        const sistema = $scope.systems[locationKey];
        if (!sistema || !sistema.log) return;
        if (!avisosPermitidos(locationKey)) return;   // REQ-181

        // REQ-013: el servicio decide y deduplica; aqui solo se muestran los efectos.
        // REQ-101: sin avisos emergentes (al iniciar llegaban todos a la vez): cada alarma va a la bandeja de
        // notificaciones y solo suena si es nueva (no la que ya estaba de una sesion anterior).
        const evaluacion = __equipos().evaluarAlertas(sistema, sistema.log.date);
        const instanteLog = __modulo("estado").instanteDeFechaDispositivo(sistema.log.date);
        const nuevas = evaluacion.alarmas.filter(alarma => agregarNotificacion(
            __modulo("notificaciones").desdeAlarmaDeHelada(alarma, sistema, sistema.log.date, isFinite(instanteLog) ? instanteLog : Date.now())));
        if (evaluacion.sonar && nuevas.length) activarAlarma();

        // REQ-142: sensores de neveras/invernaderos de los que el gateway no recibe datos (log.lo negativo)
        // REQ-147: tambien las redes de sensores (el WS guarda lo en el registro de dayLogs)
        if ((esTipoNevera(sistema.type) || sistema.type === "Sensor") && sistema.log.lo) {
            __modulo("nevera").sensoresSinRecepcion(sistema, sistema.log, instanteLog)
                .forEach(item => agregarNotificacion(__modulo("notificaciones").desdeSensorSinRecepcion(item, sistema)));
        }
    }

    processingSensors = (locationKey) => {
        // if ($scope.systems[locationKey].type == "Sensor") {
        //     let log = $scope.systems[locationKey].log;
        //     log.dataRaw = normalize(JSON.parse(log.dataRaw), locationKey);
        //     log.voltages = JSON.parse(log.voltages);
        // }
    }

    normalize = (arr, key) => {
        for (idx = 0; idx < arr.length; idx++) {
            val = arr[idx];
            if (val != -99) {
                let index = "S" + idx;
                let system = $scope.systems[key];
                let min = parseFloat(system.sensors[index].minValue);
                let max = parseFloat(system.sensors[index].maxValue);
                let result = ((val - min) / (max - min)) * 100;
                arr[idx] = 100 - (result > 100 ? 100 : result);
            }
        }
        return arr;
    }

    showAlert = (locationKey, log) => {
        let name = $scope.systems[locationKey].name;
        if ((log.safety == "false" || log.voltage == "false") && $scope.systems[locationKey].status == "ON") {
            let alarms = localStorage.getItem("alarms");
            if (!alarms || !alarms[name] || (alarms && alarms[name] && alarms[name] != log.date)) {
                localStorage.setItem(name, log.date);
                let txt = log.voltage == "false" ? "electricidad" : "seguridad";
                let htmlMsg = '<b>' + name + ': Falla de ' + txt + '!</b>';
                M.toast({ html: htmlMsg });
                let alertSound = document.getElementById("alertSound");
                alertSound.play();
                setTimeout(function () {
                    alertSound.pause();
                }, 5000);
            }
        }
    }

    findCommErrors = () => {
        // REQ-013: la regla vive en logic/equipos.js; aqui solo se aplica a la vista.
        __equipos().marcarRetrasos(undefined, $scope.systems).forEach(resultado => {
            const sistema = $scope.systems[resultado.clave];
            if (sistema && sistema.log) sistema.log.commDelay = resultado.etiqueta;
        });
    }

    calcStatusTime = (date, update) => {
        // Extraido a assets/js/logic/estado.js (REQ-004). Delegacion 1:1.
        return __modulo("estado").calcStatusTime(date, update);
    }

    getTimeDiference = (date, update = null) => {
        // Extraido a assets/js/logic/estado.js (REQ-004). Delegacion 1:1.
        return __modulo("estado").getTimeDiference(date, update);
    }

    sendAlertSMS = (celular, name, cmd) => {
        let msg = `DTA-Agrícola: Alerta ${name} ${cmd}!!!`;
        sendSMS_XMLHttp(celular, msg);
    }

    $scope.setProgramacionRiego = (ciclic, schedule) => {
        $scope.actualSystem.autoreverse = ciclic;
        $scope.actualSystem.isScheduled = schedule;
        $scope.setMachineSettings();
    }

    $scope.showSelectdSystem = (systemKey) => {
        showSpinner();
        $scope.selectSystem($scope.systems[systemKey]);
    }

    let periodoCargado = null;   // REQ-132 (ver abrirSensorDelHistorial)

    $scope.selectSystem = (system, desdeActualizacion = false) => {
        if (!desdeActualizacion && $scope.ajustes) { $scope.ajustes.bloqueados = true; ajustesAntesDeEditar = null; }   // REQ-179
        setDeviceData(system);
        $timeout(() => marcarEquipoSeleccionado(), 0);   // REQ-189
        setActualSystemPlans();
        $scope.actualizarListaCultivos();
        let dir = "/" + __modulo("equipos").carpetaDeLogs(system.type);
        let items = __modulo("equipos").registrosIniciales(system.type, $scope.limitRegisters);
        if (esTipoNevera(system.type)) {
            $scope.setChartType('humidity');
            $scope.selectedTimeOption = 'DIA';
            $scope.limitRegisters = 300;
            $scope.chartItems = 300;
            items = 300;
        }
        periodoCargado = null;   // REQ-132: las lecturas iniciales no son un periodo del historial
        $scope.loadSystemLog(system.key, items, dir);
        // invertLog();
        // $scope.actualSystem.posicionActual = parseInt($scope.actualSystem.log.position ? $scope.actualSystem.log.position : "0") + parseInt($scope.actualSystem.summerHour ? $scope.actualSystem.summerHour : "0");
        // showPlanRiegoPie();
        hideTheSpinner();
        $scope.showWindow('sistema');
        updateCompass();
        try {
            initializeSystemMap($scope.actualSystem);
        } catch (error) {
            // REQ-176: un equipo con datos incompletos no debe dejar a medias la vista (clima, datos del tipo, redes)
            console.error("[mapa] no se pudo dibujar el equipo:", error);
        }
        getMetorologicalData($scope.actualSystem.key);
        setDeviceSpecificData();
        $scope.getSensorNetworks();
        // REQ-177: al abrir (no en cada actualizacion de datos, que reiniciaria el asistente) un equipo sin sensores
        if (!desdeActualizacion) ofrecerPrimerSensor();
    }

    // REQ-177: red de sensores, nevera o invernadero sin sensores: se abre solo el asistente "Agregar sensor"
    // REQ-180: rol del usuario en un equipo (users/{email}/systems/{equipo}); "" si aun no se cargo
    const rolEnSistema = (clave) => {
        const correo = $scope.authUser && $scope.authUser.email ? convertDotToDash($scope.authUser.email) : null;
        const ubicaciones = correo && $scope.userLocations && $scope.userLocations[correo];
        const enEquipo = (ubicaciones && ubicaciones.systems && clave && ubicaciones.systems[clave]) || "";
        // el rol global del perfil (administrador / desarrollador) vale en todos los equipos
        return reglasRoles().rolEfectivo(enEquipo, reglasRoles().rolGlobal(ubicaciones && ubicaciones.profile));
    };
    const rolEnEquipoActual = () => rolEnSistema($scope.actualSystem && $scope.actualSystem.key);
    const reglasRoles = () => __modulo("roles");
    // REQ-180: permisos en el equipo abierto: "gestionar" (usuarios, ajustes, eliminar), "operar" (actuar), "eliminar"
    $scope.puede = (accion) => {
        const rol = rolEnEquipoActual();
        if (accion === "gestionar") return reglasRoles().puedeGestionar(rol);
        if (accion === "operar") return reglasRoles().puedeOperar(rol);
        if (accion === "eliminar") return reglasRoles().puedeEliminarEquipo(rol);
        return false;
    };
    $scope.nombreRol = (rol) => reglasRoles().nombre(rol);
    // Ventana Usuarios: sin administradores ni desarrolladores (nadie los ve ni los puede quitar)
    $scope.usuariosVisibles = (clave) => reglasRoles().usuariosVisibles($scope.users && $scope.users[clave]);
    $scope.esEquipoEliminado = (sistema) => __modulo("equipos").estaOculto(sistema);
    // Observador y tecnico: sin capacidad de accion. Se avisa (una vez cada pocos segundos) y se deshace lo cambiado.
    let ultimoAvisoSinPermiso = 0;
    const bloquearSiNoPuedeOperar = (clave) => {
        const rol = rolEnSistema(clave);
        if (reglasRoles().puedeOperar(rol)) return false;
        if (Date.now() - ultimoAvisoSinPermiso > 4000 && window.M && M.toast) {
            M.toast({ html: "Tu rol (" + reglasRoles().nombre(rol) + ") solo permite consultar este equipo." });
            ultimoAvisoSinPermiso = Date.now();
        }
        // se deshace lo cambiado en pantalla con lo que esta guardado
        Promise.resolve().then(() => __repo().leerSettingsSistema(clave)).then(snapshot => {
            const valor = snapshot && typeof snapshot.val === "function" ? snapshot.val() : snapshot;
            const sistema = __modulo("equipos").normalizarSistema(valor, clave);
            if (!sistema) return;
            const anterior = $scope.systems && $scope.systems[clave];
            if (anterior && anterior.log && !sistema.log) sistema.log = anterior.log;
            $scope.$evalAsync(() => {
                if ($scope.systems) $scope.systems[clave] = sistema;
                if ($scope.actualSystem && $scope.actualSystem.key === clave) $scope.selectSystem(sistema, true);
            });
        }).catch(error => console.warn("[roles] no se pudo recargar " + clave + ":", error));
        return true;
    };
    const ofrecerPrimerSensor = () => {
        if (!__modulo("equipos").necesitaPrimerSensor($scope.actualSystem, rolEnEquipoActual())) return;
        const clave = $scope.actualSystem.key;
        setTimeout(() => $scope.$evalAsync(() => {
            if (!$scope.actualSystem || $scope.actualSystem.key !== clave || $scope.selectedWindow !== "sistema") return;
            if (!__modulo("equipos").necesitaPrimerSensor($scope.actualSystem, rolEnEquipoActual())) return;
            $scope.iniciarNuevoSensor();
            abrirModal("modalNuevoSensor");
        }), 400);
    };

    $scope.selectedTimeOption = 'SEMANA'; // "DIA", "SEMANA" (por defecto), "MES", "CICLO" (último ciclo de riego), "AÑO" (último año)

    // REQ-132: periodo del historial cargado de verdad ("clave|SEMANA"). Al abrir el equipo se cargan las ultimas
    // lecturas del dia (no la semana) aunque el boton "Semana" se vea elegido: al abrir un sensor del historial se
    // carga el periodo elegido si aun no esta (antes la grafica y la tabla mostraban solo el dia, con un icono).
    $scope.abrirSensorDelHistorial = (idx) => {
        const sistema = $scope.actualSystem;
        if (!sistema) return;
        if (periodoCargado === sistema.key + "|" + $scope.selectedTimeOption) $scope.setChart(idx, 'myChartH' + idx);
        else $scope.reloadSystemLog(sistema.key, $scope.selectedTimeOption, idx);
    };

    $scope.reloadSystemLog = (systemKey, option = 'DIA', chartId = null, chartLabel = null) => {
        $scope.selectedTimeOption = option;
        $scope.limitRegisters = option == 'DIA' ? 300 : option == 'SEMANA' ? 7 : option == 'MES' ? 30 : option == 'CICLO' ? 180 : 365;
        $scope.chartItems = $scope.limitRegisters;
        const requestId = ++logRequestSequence;
        historyRequestId = requestId;
        // Las neveras conservan sus lecturas intradía en /logs; /dayLogs se
        // utiliza para el detalle diario de las redes de sensores.
        // REQ-013: la regla del historico vive en logic/equipos.js.
        const source = "/" + __modulo("equipos").carpetaDeHistorico($scope.actualSystem?.type, option);
        let dateRange = null;
        if (esTipoNevera($scope.actualSystem?.type)) {
            const now = new Date();
            const formatDate = date => `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
            const start = new Date(now);
            if (option === "DIA") start.setHours(0, 0, 0, 0);
            if (option === "MES") start.setDate(1);
            if (option === "CICLO") start.setMonth(start.getMonth() - 6);
            dateRange = { start: formatDate(start), end: formatDate(now) };
        }
        $scope.historyLoadingOption = option;

        return $scope.loadSystemLog(systemKey, $scope.limitRegisters, source, requestId, false, dateRange)
            .then(() => {
                if (requestId === historyRequestId) periodoCargado = systemKey + "|" + option;   // REQ-132
                if (requestId === historyRequestId &&
                    requestId === latestLogRequestBySystem[systemKey] &&
                    chartId !== null) {
                    // Esperar a que Angular refleje los nuevos registros antes de
                    // reemplazar la instancia visible de Chart.js.
                    $timeout(() => $scope.setChart(chartId, chartLabel || ('myChartH' + chartId)));
                }
            })
            .catch(error => console.error('Error al cargar el historial:', error))
            .finally(() => {
                if (requestId === historyRequestId) {
                    $scope.$evalAsync(() => {
                        $scope.historyLoadingOption = null;
                    });
                }
            });
    }

    const renderColdRoomSensorChart = (attempt = 0) => {
        const canvas = document.getElementById("coldRoomSensorChart");
        if ((!canvas || canvas.clientWidth === 0 || canvas.clientHeight === 0) && attempt < 10) {
            $timeout(() => renderColdRoomSensorChart(attempt + 1), 50);
            return;
        }
        if (canvas && $scope.coldRoomChartAvailable) {
            $scope.setChart($scope.coldRoomChartIndex, "coldRoomSensorChart");
        }
    };

    $scope.openColdRoomSensorChart = (sensor, sensorKey) => {
        if (!sensor) return;
        const keyMatch = /^S([0-9])$/.exec(String(sensorKey));
        const numericMatch = /^([0-9])$/.exec(String(sensorKey));
        let index = keyMatch ? Number(keyMatch[1]) : numericMatch ? Number(numericMatch[1]) : -1;
        if ($scope.actualSystem?.sensors?.[`S${index}`] !== sensor) {
            index = Array.from({ length: 10 }, (_, i) => i)
                .find(i => $scope.actualSystem?.sensors?.[`S${i}`] === sensor);
        }
        if (!Number.isInteger(index) || index < 0 || index > 9) return;

        $scope.coldRoomChartSensor = sensor;
        $scope.coldRoomChartIndex = index;
        const isSensorNetwork = $scope.actualSystem?.type === "Sensor";
        $scope.coldRoomChartAvailable = isSensorNetwork
            ? ["Ms", "SHT4", "WM", "WM3"].includes(sensor.type)
            : (!sensor.type || sensor.type === "SHT2");
        // REQ-085: en una red de sensores, la grafica de la medicion principal de la ficha (REQ-076/078):
        // temperatura si el sensor la tiene como principal; si no, humedad del suelo (como antes).
        $scope.setChartType(isSensorNetwork
            ? (sensor.primaryValue === "temperature" ? "temperature" : "moisture")
            : "temperature");

        const modalElement = document.getElementById("modalColdRoomSensorChart");
        if (modalElement && window.M && M.Modal) {
            const modal = M.Modal.getInstance(modalElement) || M.Modal.init(modalElement);
            modal.open();
        }

        if ($scope.coldRoomChartAvailable) {
            $timeout(() => {
                $scope.reloadSystemLog(
                    $scope.actualSystem.key,
                    isSensorNetwork ? "CICLO" : "DIA",
                    index,
                    "coldRoomSensorChart"
                );
            }, 300);
        }
    };

    $scope.setColdRoomChartType = chartType => {
        if ($scope.coldRoomChartIndex === null || $scope.coldRoomChartIndex === undefined) return;
        $scope.setChartType(chartType);
        $timeout(() => $scope.setChart($scope.coldRoomChartIndex, "coldRoomSensorChart"));
    };

    $scope.reloadColdRoomSensorChart = option => {
        if ($scope.coldRoomChartIndex === null || $scope.coldRoomChartIndex === undefined) return;
        return $scope.reloadSystemLog(
            $scope.actualSystem.key,
            option,
            $scope.coldRoomChartIndex,
            "coldRoomSensorChart"
        );
    };

    setDeviceData = system => {
        system.caudal = parseFloat(system.caudal);   // REQ-192: antes parseInt perdia los decimales (0.05 -> 0)
        system.delayTime = parseInt(system.delayTime);
        system.latitude = parseFloat(system.latitude);
        system.longitude = parseFloat(system.longitude);
        system.length = parseInt(system.length);
        system.plansLength = parseInt(system.plansLength);
        system.velocity = parseInt(system.velocity);
        system.zona = parseInt(system.zona);
        system.sensorPresion = parseInt(system.sensorPresion);
        system.maxVelocity = parseInt(system.maxVelocity);   // REQ-176: llegaba "100" (texto) y el campo numerico fallaba (ngModel:numfmt)
        // REQ-121: los selectores de region/estacion siempre trabajan sobre { region, id }.
        if (system.type == "Sensor") {
            // REQ-188: fuente meteorologica (estacion cercana / Open-Meteo / ninguna) y estacion elegida ("fuente:id")
            system.weatherSource = __modulo("estaciones").fuenteMeteo(system);
            system.stationKey = __modulo("estaciones").claveGuardada(system.station);
            system.station = __modulo("estaciones").normalizar(system.station, catalogoEstaciones);
            cargarEstaciones();   // REQ-122: ya hay sesion; lee /stations una vez
        }
        // REQ-089: la vista satelital es del sistema que se mira: al cambiar de sistema se apaga.
        if ($scope.vistaSatelital && (!$scope.actualSystem || $scope.actualSystem.key !== system.key)) {
            quitarNdvi();
            $scope.vistaSatelital = false;
        }
        $scope.actualSystem = system;
        // REQ-078: cada red de sensores recuerda su vista (mapa o mosaico).
        if (system.type == "Sensor") {
            const estabaOculto = !$scope.showSensorMapView;
            $scope.showSensorMapView = system.viewMode !== "tiles";
            if (estabaOculto && $scope.showSensorMapView) volverAMostrarMapa();   // REQ-080
        }
        $scope.actualSystem.status = $scope.actualSystem.status == "ON" || $scope.actualSystem.status == true ? true : false;
        $scope.actualSystem.sensorSecurity = $scope.actualSystem.sensorSecurity == "ON" || $scope.actualSystem.sensorSecurity == true ? true : false;
        $scope.actualSystem.sensorVoltage = $scope.actualSystem.sensorVoltage == "ON" || $scope.actualSystem.sensorVoltage == true ? true : false;
        $scope.actualSystem.sensorPosition = $scope.actualSystem.sensorPosition == "ON" || $scope.actualSystem.sensorPosition == true ? true : false;
        $scope.actualSystem.autoreverse = $scope.actualSystem.autoreverse == "ON" || $scope.actualSystem.autoreverse == true ? true : false;
        $scope.actualSystem.direction = $scope.actualSystem.direction == "FF" || $scope.actualSystem.direction == true ? true : false;
    }

    const setDeviceSpecificData = () => {
        switch ($scope.actualSystem.type) {
            case "Sensor":
                // $scope.chartItems = 24;
                // showChart();
                break;
            case "PC":
                $scope.showSystemTable($scope.actualSystem.brand);
                break;
            case "PL":
                $scope.showSystemTable($scope.actualSystem.brand);
                break;
        }
    }

    setActualSystemPlans = () => {
        $scope.actualSystemPlans = [];
        let length = parseInt($scope.actualSystem.plansLength);
        for (let i = 0; i < length; i++) {
            let idx = "p" + i;
            $scope.actualSystemPlans.push($scope.actualSystem.plans[idx]);
        }
    }

    invertLog = () => {
        $scope.invertedRegisters = [];
        if ($scope.actualSystem && $scope.logs[$scope.actualSystem.key]) {
            registers = $scope.logs[$scope.actualSystem.key];
            registersArr = Object.values(registers);
            $scope.invertedRegisters = registersArr.reverse();
        }
    }

    const updateCompass = (system = $scope.actualSystem) => {
        if (!system || system.type !== "PC" || !system.log) return;

        const listCompass = document.getElementById('pos_' + system.key);
        if (listCompass) {
            listCompass.style.transform = `rotate(${system.log.position || 0}deg)`;
        }

        // La vista del mapa solo representa el sistema seleccionado. Al recibir
        // un log nuevo, reconstruir su brazo con las coordenadas más recientes.
        if (map && $scope.actualSystem?.key === system.key) {
            showPCPosition(system);
        }
    };

    // REQ-032: cache por ubicacion. Varios sistemas de la misma finca comparten coordenadas,
    // asi que pedir el tiempo por sistema repetia peticiones identicas a OpenWeather.
    const cacheMeteo = (typeof DTALogic !== "undefined" && DTALogic.meteo)
        ? DTALogic.meteo.crearCache()
        : null;

    getMetorologicalData = (key) => {
        const sistema = $scope.systems[key];
        if (!sistema || !sistema.latitude || !sistema.longitude) return;

        $scope.meteo[key] = $scope.meteo[key] || {};

        const pedir = () => new Promise((resolver, rechazar) => {
            $.ajax({
                url: `https://api.openweathermap.org/data/2.5/weather?lat=${sistema.latitude}&lon=${sistema.longitude}&appid=${OPENWEATHER_API_KEY}`,
                success: resolver,
                error: (xhr, estado, error) => rechazar(new Error(error || estado || "sin respuesta")),
            });
        });

        const clave = cacheMeteo
            ? DTALogic.meteo.claveDeCache(sistema.latitude, sistema.longitude)
            : null;

        const consulta = (cacheMeteo && clave) ? cacheMeteo.obtener(clave, pedir) : pedir();

        consulta.then((resultado) => {
            $scope.meteo[key] = resultado;

            if (resultado && resultado.weather && resultado.weather["0"]) {
                resultado.weather.iconUrl = `${OPENWEATHER_ICON_URL}/${resultado.weather["0"].icon}.png`;
            }

            $scope.$applyAsync();
        }).catch((error) => {
            console.warn(`[meteo] no se pudo cargar el tiempo de ${key}:`, error && error.message);
        });
    };

    $scope.stopSystem = () => {
        if ($scope.actualSystem.status) {
            swal({
                title: "Control de riego",
                text: "¿Desea detener el riego?",
                icon: "warning",
                // buttons: true,
                buttons: {
                    cancel: "Cancelar",
                    confirm: {
                      text: "Detener",
                      value: true,
                      visible: true,
                      className: "btn-confirmar",
                      closeModal: true
                    }
                },
                dangerMode: true,
            })
                .then((confirm) => {
                    if (confirm) {
                        $scope.actualSystem.status = false;
                        stopStationarySystem();
                        $scope.setMachineState();
                        hideHourglass();
                        $scope.setMachineSettings($scope.actualSystem);
                        swal("Orden confirmada!", {
                            icon: "success",
                        });
                    } else {
                        swal("No se inició el riego!");
                    }
                });
        }
    }

    stopStationarySystem = () => {
        if ($scope.actualSystem.plots) {
            for (plot in $scope.actualSystem.plots) {
                $scope.actualSystem.plots[plot].irrigationPlan = 0;
                $scope.actualSystem.plots[plot].forcedStart = -1;
            }
        }
    }

    $scope.setActualSystemStatus = () => {
        swal({
            title: "Control del pozo",
            text: "¿Desea " + ($scope.actualSystem.status ? "iniciar" : "detener") + " el pozo?",
            icon: "warning",
            // buttons: true,
            buttons: {
                cancel: "Cancelar",
                confirm: {
                  text: $scope.actualSystem.status ? "Iniciar" : "Detener",
                  value: true,
                  visible: true,
                  className: "btn-confirmar",
                  closeModal: true
                }
            }
        })
            .then((confirm) => {
                if (confirm) {
                    if (!$scope.actualSystem.status) {
                        for (let i = 0; i < $scope.actualSystem.length; i++) {
                            let idx = "p" + i;
                            $scope.actualSystem.plots[idx].forcedStart = -1;
                        }
                    }
                    $scope.setMachineState();
                    $scope.setMachineSettings($scope.actualSystem);
                    swal("El pozo se ha " + ($scope.actualSystem.status ? "iniciado" : "detenido") + " correctamente!", {
                        icon: "success",
                    });
                } else {
                    $scope.actualSystem.status = !$scope.actualSystem.status;
                    $scope.$apply();
                    swal("No se cambió el estado del pozo!");
                }
            });
}

    $scope.playForward = () => {
        if (!$scope.actualSystem.direction || !$scope.actualSystem.status) {
            swal({
                title: "Control de riego",
                text: "¿Desea iniciar el riego?",
                icon: "warning",
                // buttons: true,
                buttons: {
                    cancel: "Cancelar",
                    confirm: {
                      text: "Iniciar",
                      value: true,
                      visible: true,
                      className: "btn-confirmar",
                      closeModal: true
                    }
                }
            })
                .then((confirm) => {
                    if (confirm) {
                        $scope.actualSystem.position = $scope.actualSystem.type == "Estacionario" && !$scope.actualSystem.autoreverse && !$scope.actualSystem.isScheduled ? -1 : $scope.actualSystem.position ? $scope.actualSystem.position : 0;
                        $scope.actualSystem.status = true;
                        $scope.actualSystem.direction = true;
                        $scope.setMachineState();
                        $scope.setMachineSettings($scope.actualSystem);
                        swal("El riego ha iniciado correctamente!", {
                            icon: "success",
                        });
                    } else {
                        swal("No se inició el riego!");
                    }
                });
        }
    }

    $scope.playBackward = () => {
        if ($scope.actualSystem.direction || !$scope.actualSystem.status) {
            swal({
                title: "Control de riego",
                text: "¿Desea iniciar el riego?",
                icon: "warning",
                // buttons: true,
                buttons: {
                    cancel: "Cancelar",
                    confirm: {
                      text: "Iniciar",
                      value: true,
                      visible: true,
                      className: "btn-confirmar",
                      closeModal: true
                    }
                }
            })
                .then((confirm) => {
                    if (confirm) {
                        $scope.actualSystem.status = true;
                        $scope.actualSystem.direction = false;
                        $scope.setMachineState();
                        $scope.setMachineSettings($scope.actualSystem);
                        swal("El riego ha iniciado correctamente!", {
                            icon: "success",
                        });
                    } else {
                        swal("No se inició el riego!");
                    }
                });
        }
    }

    $scope.stopStationaryProgram = () => {
        swal({
            title: "Programa de riego",
            text: "¿Desea detener la programación del riego?",
            icon: "warning",
            // buttons: true,
            buttons: {
                cancel: "Cancelar",
                confirm: {
                  text: "Confirmar",
                  value: true,
                  visible: true,
                  className: "btn-confirmar",
                  closeModal: true
                }
            },
            dangerMode: true,
        }).then((confirm) => {
                if (confirm) {
                    stopStationaryProgram();
                    $scope.setMachineSettings($scope.actualSystem);
                    // REQ-009b: el mensaje se calcula en la logica de riego, la vista solo lo pinta.
                    const mensaje = __modulo("riego").mensajeDeResultado(programa);
                    if (mensaje.detalle) {
                        swal(mensaje.titulo, mensaje.detalle, { icon: mensaje.icono });
                    } else {
                        swal(mensaje.titulo, { icon: mensaje.icono });
                    }
                } else {
                    swal("No se detuvo el programa!");
                }
            });
    }

    stopStationaryProgram = () => {
        for (let i = 0; i < 7; i++) {
            $scope.actualSystem.plots[`p${i}`].forcedStart = -1;
            $scope.actualSystem.plots[`p${i}`].irrigationPlan = 0;
            $scope.actualSystem.plots[`p${i}`].schedule = [];
        }
        let a = 0;
    }

    $scope.startStationaryProgram = (p) => {
        // let p = $scope.programaEstacionario;
        if ($scope.actualSystem.type != "Estacionario" || !p.nombre || !p.fecha_inicio || !p.hora_inicio || !p.fecha_fin  || (!p.t[0] && !p.t[1] && !p.t[2] && !p.t[3] && !p.t[4] && !p.t[5] && !p.t[6])) {
            swal("Por favor, completa los datos marcados con *");
            return;
        }
        swal({
            title: "Programa de riego",
            text: "¿Desea iniciar con la programación del riego? Esta acción eliminará la programación anterior",
            icon: "warning",
            // buttons: true,
            buttons: {
                cancel: "Cancelar",
                confirm: {
                  text: "Confirmar",
                  value: true,
                  visible: true,
                  className: "btn-confirmar",
                  closeModal: true
                }
            },
            dangerMode: true,
        }).then((confirm) => {
                if (confirm) {
                    stopStationaryProgram();
                    $scope.setMachineSettings($scope.actualSystem);
                    const programa = createStationaryProgram(p);
                    if (!p.id) p.id = programa.id;
                    $scope.saveIrrigationPlan(p);
                    $scope.setMachineSettings($scope.actualSystem);
                    swal("Programa de riego iniciado correctamente!", {
                        icon: "success",
                    });
                } else {
                    swal("No se inicializó el programa!");
                }
            });
    }

    $scope.newStationaryProgram = () => {
        $scope.programaEstacionario  = {
            nombre: '',
            fecha_inicio: '',
            fecha_fin: '',
            hora_inicio: '',
            cada: 1,
            periodo: "0",   // REQ-050: texto, como las opciones (con 0 numerico el selector salia vacio)
            t: [0, 0, 0, 0, 0, 0, 0]
        };
        $scope.erroresPrograma = {};
        $scope.confirmarBorradoPrograma = false;
    }

    $scope.editStationaryProgram = (programa) => {
        $scope.programaEstacionario = __modulo("riego").normalizarPrograma(programa);
        $scope.erroresPrograma = {};
        $scope.confirmarBorradoPrograma = false;
    }

    $scope.saveIrrigationPlan = (p) => {
        if (!$scope.actualSystem.irrigationPlan) $scope.actualSystem.irrigationPlan = {};
        $scope.actualSystem.irrigationPlan[p.id] = p;
        $scope.setMachineSettings($scope.actualSystem);
    }

    $scope.deleteStationaryProgram = (programa) => {
        let p = programa;
        delete $scope.actualSystem.irrigationPlan[p.id];
        $scope.setMachineSettings($scope.actualSystem);
    }

    createStationaryProgram = (p) => {
        // Logica extraida a assets/js/logic/riego.js (REQ-006). Aqui solo se aplica a $scope.
        const resultado = __modulo("riego").programar(p, { generarId: generarIdUnico });
        if (resultado.aviso) console.warn("[riego] " + resultado.aviso);
        resultado.entradas.forEach((entrada) => {
            const parcela = $scope.actualSystem.plots["p" + entrada.parcela];
            if (!parcela.schedule) parcela.schedule = [];
            parcela.schedule.push({
                id: entrada.id, nombre: entrada.nombre, date: entrada.date,
                t: entrada.t, time: entrada.time, value: entrada.value
            });
            parcela.forcedStart = 1;
            parcela.irrigationPlan = 1;
        });
        return { id: resultado.id, aviso: resultado.aviso };
    }

    generarIdUnico = () => {
        // Extraido a assets/js/logic/ids.js (REQ-004). Delegacion 1:1.
        return __modulo("ids").generarIdUnico();
    }

    function generarSecuenciaParcelas(fecha_inicio, hora_inicio, tiempos) {
        // Extraido a assets/js/logic/secuencias.js (REQ-001..003). Delegacion 1:1.
        return __modulo("secuencias").generarSecuenciaParcelas(fecha_inicio, hora_inicio, tiempos);
    }

    function parseFechaHora2(fechaStr) {
        // Extraido a assets/js/logic/fechas.js (REQ-001..003). Delegacion 1:1.
        return __modulo("fechas").parseFechaHora2(fechaStr);
    }

    function parseFechaHora(fechaStr, horaStr) {
        // Extraido a assets/js/logic/fechas.js (REQ-001..003). Delegacion 1:1.
        return __modulo("fechas").parseFechaHora(fechaStr, horaStr);
    }

    function menorIgual(f1, f2) {
        // Extraido a assets/js/logic/fechas.js (REQ-001..003). Delegacion 1:1.
        return __modulo("fechas").menorIgual(f1, f2);
    }

    $scope.getLogDataRaw = () => {
        return JSON.parse($scope.actualSystem.log.dataRaw);
    }

    $scope.voltageToPercent = (V) => {
        const Vmin = 2.8, Vmax = 3.3;
        return (Math.max(0, Math.min(100, ((V - Vmin) / (Vmax - Vmin)) * 100))).toFixed(0);
    }

    let sensorPanelRawSource = null;
    let sensorPanelRawData = [];

    const getSensorPanelRawData = () => {
        const source = $scope.actualSystem?.log?.dataRaw;
        if (source === sensorPanelRawSource) return sensorPanelRawData;

        sensorPanelRawSource = source;
        try {
            sensorPanelRawData = source ? JSON.parse(source) : [];
        } catch (error) {
            console.error("dataRaw inválido en el panel de sensores:", error);
            sensorPanelRawData = [];
        }
        return sensorPanelRawData;
    };

    const getValidSensorNumber = value => {
        const number = Number(value);
        return value !== null && value !== "" &&
            String(value).toUpperCase() !== "NAN" &&
            Number.isFinite(number) && number !== -99
            ? number
            : null;
    };

    $scope.getSensorPanelValue = (sensorKey, metric, sensor) => {
        const match = /^S(\d+)$/.exec(String(sensorKey));
        if (!match) {
            if (metric === "batteryIcon") return "battery-unknown";
            return metric === "tileColor" ? "#0000003d" : "--";
        }

        const baseIndex = Number(match[1]) * 8;
        const data = getSensorPanelRawData();
        const offsets = { soilMoisture: 0, soilStatus: 0, tileColor: 0, humidity: 1, temperature: 4, battery: 7 };
        const value = getValidSensorNumber(data[baseIndex + offsets[metric]]);

        if (metric === "batteryIcon") {
            const voltage = getValidSensorNumber(data[baseIndex + offsets.battery]);
            if (voltage === null) return "battery-unknown";
            const percent = Number($scope.voltageToPercent(voltage));
            return percent > 75 ? "battery-full" :
                percent > 50 ? "battery-three-quarters" :
                percent > 25 ? "battery-half" : "battery-empty";
        }
        if (value === null) return metric === "tileColor" ? "#0000003d" : "--";

        switch (metric) {
            case "tileColor": {
                const min = getValidSensorNumber(sensor?.h?.minValue) ?? 25;
                const max = getValidSensorNumber(sensor?.h?.maxValue) ?? 60;
                const color = (sensor?.type === "WM" || sensor?.type === "WM3")
                    ? (value <= 10 ? "#0000ff" : value <= 60 ? "#00ff00" : "#ff0000")
                    : (value <= min ? "#ff0000" : value >= max ? "#0000ff" : "#00ff00");
                return `${color}3d`;
            }
            case "soilStatus": {
                const min = getValidSensorNumber(sensor?.h?.minValue) ?? 25;
                const max = getValidSensorNumber(sensor?.h?.maxValue) ?? 60;
                return (sensor?.type === "WM" || sensor?.type === "WM3")
                    ? (value <= 10 ? "Saturado" : value <= 60 ? "Adecuado" : "Seco")
                    : (value <= min ? "Seco" : value >= max ? "Saturado" : "Adecuado");
            }
            case "soilMoisture":
                return `${value.toFixed(0)}${(sensor?.type === "WM" || sensor?.type === "WM3") ? "cb" : "%"}`;
            case "humidity":
                return `${value.toFixed(0)}%Hr`;
            case "temperature":
                return $scope.actualSystem?.tempUnit === "C"
                    ? `${value.toFixed(0)}°C`
                    : `${(value * 9 / 5 + 32).toFixed(0)}°F`;
            case "battery":
                return `${$scope.voltageToPercent(value)}%`;
            default:
                return "--";
        }
    };

    $scope.signalToPercent = (si) => {
        const Simin = 6, Simax = 31;
        return (Math.max(0, Math.min(100, ((si - Simin) / (Simax - Simin)) * 100))).toFixed(0);
    }

    $scope.setMachineState = () => {                                       // New *******************
            if ($scope.actualSystem && bloquearSiNoPuedeOperar($scope.actualSystem.key)) return;   // REQ-180
            $scope.setMachineSettings($scope.actualSystem);
            sendCommand[$scope.actualSystem.key] = $scope.actualSystem.status ? "ON" : "OFF";
            if ($scope.actualSystem.type == "Estacionario" && !$scope.actualSystem.autoreverse && $scope.actualSystem.isScheduled) {
                $scope.actualSystem.status ? showHourglass($scope.actualSystem.key) : hideHourglass($scope.actualSystem.key);
            } else {
                showSpinner();
            }
    }

    // ===================== REQ-179: Ajustes del sistema: Editar, Cancelar y Eliminar =====================
    $scope.ajustes = { bloqueados: true };
    let ajustesAntesDeEditar = null;
    $scope.alternarEdicionDeAjustes = () => {
        if ($scope.ajustes.bloqueados) {
            ajustesAntesDeEditar = __modulo("equipos").copiaDeAjustes($scope.actualSystem);
            $scope.ajustes.bloqueados = false;
        } else {
            $scope.ajustes.bloqueados = true;   // se pueden guardar igual con el boton de confirmar
        }
    };
    // Cancelar: se deshacen los cambios sin guardar y los campos vuelven a quedar bloqueados
    $scope.bloquearAjustes = () => {
        if (ajustesAntesDeEditar && $scope.actualSystem) __modulo("equipos").restaurarAjustes($scope.actualSystem, ajustesAntesDeEditar);
        ajustesAntesDeEditar = null;
        $scope.ajustes.bloqueados = true;
    };

    // Quita un equipo de la vista (listado, resumen, mapa); si es el abierto, vuelve al listado
    const quitarEquipoDeLaVista = (clave) => {
        if ($scope.systems && $scope.systems[clave]) delete $scope.systems[clave];
        if (typeof map !== "undefined" && map && marker[clave]) {
            Object.keys(marker).forEach(id => {
                if (id === clave || (marker[id] && marker[id]._dtaRed === clave)) { map.removeLayer(marker[id]); delete marker[id]; }
            });
        }
        if ($scope.actualSystem && $scope.actualSystem.key === clave) {
            cerrarModal("modalAdjust");
            $scope.showWindow("listado");
        }
    };

    // Eliminar = ocultar: settings.deleted = true (no se borra nada; se recupera quitando deleted). REQ-183: no se usa
    // "active", que ya existia en los equipos.
    $scope.ocultarEquipo = () => {
        const sistema = $scope.actualSystem;
        if (!sistema || !sistema.key) return;
        if (!reglasRoles().puedeEliminarEquipo(rolEnSistema(sistema.key))) return;   // REQ-180: propietario y administrador
        swal({
            title: "Eliminar equipo",
            text: "«" + (sistema.name || sistema.key) + "» dejará de mostrarse en la app para todos sus usuarios. " +
                "Sus datos no se borran.",
            icon: "warning",
            buttons: {
                cancel: "Cancelar",
                confirm: { text: "Eliminar", value: true, visible: true, className: "btn-confirmar", closeModal: true }
            },
            dangerMode: true,
        }).then((confirmar) => {
            if (!confirmar) return;
            $scope.bloquearAjustes();   // no se guardan cambios a medias junto con la eliminacion
            sistema.deleted = true;
            sistema.deletedAt = new Date().toISOString();
            sistema.deletedBy = $scope.authUser ? $scope.authUser.email : "";
            Promise.resolve($scope.setMachineSettings(sistema)).then(() => {
                $scope.$evalAsync(() => {
                    // REQ-180: el administrador lo sigue viendo (con el punto rojo); los demas, no
                    if (reglasRoles().veEliminados(rolEnSistema(sistema.key))) return;
                    quitarEquipoDeLaVista(sistema.key);
                    if ($scope.systems && !Object.keys($scope.systems).length) $scope.sinEquipos = true;
                });
                swal("Equipo eliminado", { icon: "success" });
            }).catch((error) => {
                console.error("No fue posible eliminar el equipo:", error);
                delete sistema.deleted;
                delete sistema.deletedAt;
                delete sistema.deletedBy;
                swal("No fue posible eliminar el equipo.", { icon: "error" });
            });
        });
    };

    // REQ-180: el administrador puede restaurar un equipo eliminado (active = true)
    $scope.restaurarEquipo = () => {
        const sistema = $scope.actualSystem;
        if (!sistema || !sistema.key || !reglasRoles().veEliminados(rolEnSistema(sistema.key))) return;
        delete sistema.deleted;
        delete sistema.deletedAt;
        delete sistema.deletedBy;
        // tambien active, por si se elimino con la version que usaba active = false
        const cambios = { deleted: null, deletedAt: null, deletedBy: null };
        if (sistema.active === false || sistema.active === "false") { sistema.active = true; cambios.active = true; }
        Promise.resolve(__repo().actualizarAjustesSistema(sistema.key, cambios))
            .then(() => swal("Equipo restaurado", { icon: "success" }))
            .catch((error) => {
                console.error("No fue posible restaurar el equipo:", error);
                swal("No fue posible restaurar el equipo.", { icon: "error" });
            });
    };

    $scope.setMachineConfig = () => {
        swal({
            title: "Ajustes",
            text: "¿Desea confirmar los cambios realizados?",
            icon: "warning",
            // buttons: true,
            buttons: {
                cancel: "Cancelar",
                confirm: {
                  text: "Confirmar",
                  value: true,
                  visible: true,
                  className: "btn-confirmar",
                  closeModal: true
                }
            },
            dangerMode: true,
        })
            .then((confirm) => {
                if (confirm) {
                    ajustesAntesDeEditar = null;          // REQ-179: los cambios quedan guardados
                    $scope.ajustes.bloqueados = true;
                    if ($scope.actualSystem.type == "Sensor") $scope.actualSystem.operationMode = $scope.actualSystem.sleepingTime;
                    $scope.setMachineSettings($scope.actualSystem);
                    swal("Sistema actualizado correctamente!", {
                        icon: "success",
                    });
                } else {
                    swal("No se realizó la actualización!");
                }
            });

    }

    const showSpinner = () => {
        document.getElementById("spinner").style.display = "flex";
    }

    const hideSpinner = (locationKey, status) => {
        if (sendCommand[locationKey] == status) {
            hideTheSpinner();
        }
    }

    const showHourglass = (key) => {
        if (document.getElementById("hourglass_" + key)) {
            document.getElementById("hourglass_" + key).style.display = "block";
        }
    }

    const hideHourglass = (key) => {
        if (document.getElementById("hourglass_" + key)) {
            document.getElementById("hourglass_" + key).style.display = "none";
        }
    }

    const hideTheSpinner = () => {
        const spiner = document.getElementById("spinner");
        if (spiner) spiner.style.display = "none";
    }

    $scope.setMachineSettings = (system = $scope.actualSystem) => {
        if (system && bloquearSiNoPuedeOperar(system.key)) return Promise.resolve(false);   // REQ-180
        // Serializar una copia para no convertir temporalmente los booleanos que
        // utiliza la vista en los textos que espera Firebase (ON/OFF y FF/RR).
        const settings = angular.copy(system);
        settings.status = settings.status ? "ON" : "OFF";
        settings.sensorSecurity = settings.sensorSecurity ? "ON" : "OFF";
        settings.sensorVoltage = settings.sensorVoltage ? "ON" : "OFF";
        settings.sensorPosition = settings.sensorPosition ? "ON" : "OFF";
        settings.isScheduled = settings.autoreverse ? false : settings.isScheduled;
        settings.autoreverse = settings.autoreverse ? "ON" : "OFF";
        settings.direction = settings.direction ? "FF" : "RR";
        settings.operationMode = settings.operationMode ? settings.operationMode : "";
        settings.isScheduled = settings.isScheduled ? settings.isScheduled : "";
        settings.caudal = "" + (settings.caudal && !isNaN(settings.caudal) ? settings.caudal : "");
        settings.delayTime = "" + (settings.delayTime && !isNaN(settings.delayTime) ? settings.delayTime : "");
        settings.length = "" + (settings.length && !isNaN(settings.length) ? settings.length : "");
        settings.latitude = "" + (settings.latitude && !isNaN(settings.latitude) ? settings.latitude : "");
        settings.longitude = "" + (settings.longitude && !isNaN(settings.longitude) ? settings.longitude : "");
        settings.plansLength = "" + (settings.plansLength && !isNaN(settings.plansLength) ? settings.plansLength : "");
        settings.velocity = "" + (settings.velocity && !isNaN(settings.velocity) ? settings.velocity : "");
        settings.maxVelocity = "" + (settings.maxVelocity <= 100 ? settings.maxVelocity : 100);
        settings.sensorPresion = "" + (settings.sensorPresion && !isNaN(settings.sensorPresion) ? settings.sensorPresion : "");
        // REQ-121: estacion meteorologica local { region, id } del catalogo; null = sin estacion (Firebase quita la clave).
        if (settings.type == "Sensor") {
            // REQ-188: weatherSource = "station" | "openmeteo" | "none"; station = la estacion elegida de cualquier red
            const est = __modulo("estaciones");
            settings.weatherSource = est.fuenteMeteo(settings);
            if (settings.weatherSource === "station") {
                const elegida = settings.stationKey ? estacionPorClave(settings.stationKey) : null;
                const guardada = est.claveGuardada(settings.station) === settings.stationKey ? settings.station : null;
                settings.station = elegida ? est.estacionParaGuardar(elegida)
                    : guardada && guardada.fuente && guardada.fuente !== "unifrut" ? est.estacionParaGuardar(guardada)
                    : est.paraGuardar(guardada, catalogoEstaciones);
            } else {
                settings.station = null;
            }
            delete settings.stationKey;
        }
        // system.irrigation = document.querySelector('input[name=groupRiego]:checked').getAttribute("data");
        if (settings.type == "Estacionario") { verifyPlots(settings); }
        const updatePromise = setMachineSettings(settings);
        // updateAudit($scope.authUser, system);
        $scope.$evalAsync();
        return updatePromise;
        //sendSMS_XMLHttp($scope.campoActual.cell, cmd);
        // sendSMS_XMLHttp("+526251208106", cmd);
    }

    const verifyPlots = (system) => {
        if (system.plots) {
            for (plot in system.plots) {
                for (pol in system.plots[plot].poligon) {
                    system.plots[plot].poligon[pol][0] = system.plots[plot].poligon[pol][0] ? "" + system.plots[plot].poligon[pol][0] : "";
                    system.plots[plot].poligon[pol][1] = system.plots[plot].poligon[pol][1] ? "" + system.plots[plot].poligon[pol][1] : "";
                }
            }
        }
    }

    $scope.setMyPossition = () => {
        // getLocation();
    }

    $scope.showMoreSettings = () => {
        $scope.showMore = true;
        document.getElementById("riegoSelector").click();
        document.getElementById("sistemaSelector").click();
    }

    $scope.actualSystemWindows = (win) => {
        $scope.as_config = win == "as_config" ? !$scope.as_config : false;
        $scope.as_adjust = win == "as_adjust" ? !$scope.as_adjust : false;
        $scope.as_more = win == "as_more" ? !$scope.as_more : false;
        $scope.as_hist = win == "as_hist" ? !$scope.as_hist : false;
        $scope.as_users = win == "as_users" ? !$scope.as_users : false;
        window.scrollTo(0, 1000);
    }

    $scope.convertStrToJSON = (str) => {
        // return str ? JSON.parse(str.replace(/""/g, '"","",""')) : null;
        if (!str) return null;
        if (Array.isArray(str)) return str;
        try { return JSON.parse(str); } catch (e) { /* formato antiguo con comillas de mas: se recorta abajo */ }   // REQ-186
        if (!str.startsWith('["') && !str.endsWith('"]')) {
            str = str.slice(1, -1); // elimina una comilla de cada lado
        }
        return str ? JSON.parse(str) : null;
    }

    // #endregion DEVICES

    // #region CONFIGURACIONES

    // REQ-056: tabla de velocidades del pivote. Antes fallaba sin marca (type.toLowerCase sobre undefined)
    // y no avisaba si la lectura fallaba; "Nuevo plan" ni siquiera la cargaba.
    $scope.pivoteTabla = { estado: "vacia", marca: "", filas: [], valorActual: null };
    $scope.showSystemTable = (type, valorActual) => {
        const pivote = __modulo("pivote");
        const marca = pivote.marcaDeConfiguracion(type);
        $scope.pivoteTabla = {
            estado: marca ? "cargando" : "sin-marca",
            marca: marca ? marca.nombre : "",
            filas: [],
            valorActual: valorActual === undefined || valorActual === null || valorActual === "" ? null : Number(valorActual)
        };
        if (!marca) return;
        $scope.systemConfig = {};
        __repo().leerConfiguracion(marca.clave).then(config => {
            const datos = config && typeof config.val === "function" ? config.val() : null;
            $scope.$evalAsync(() => {
                $scope.systemConfig = datos;          // lo usa showSystemVelocity
                $scope.systemConfigType = marca.clave;
                $scope.pivoteTabla.filas = pivote.filasDeConfiguracion(datos);
                $scope.pivoteTabla.estado = $scope.pivoteTabla.filas.length ? "lista" : "vacia";
            });
        }).catch(error => {
            console.warn("[pivote] no se pudo leer la tabla de velocidades:", error);
            $scope.$evalAsync(() => { $scope.pivoteTabla.estado = "error"; });
        });
    }

    $scope.showSystemVelocity = (percent) => {
        let result = 0;
        let sc = $scope.systemConfig;
        for (let idx = 0; idx < sc.length; idx++) {
            if (sc[idx].timer == percent) {
                result = sc[idx].wather;
            }
        }
        return result;
    }

    $scope.createNewDevice = () => {
        getLocation();
        $scope.newDevice = {
            "active": true,
            "booleanStatus": false,
            "installation": new Date(),
            "irrigation": "0",
            "key": "",
            "latitude": milatitud,
            "longitude": milongitud,
            "name": "",
            "password": "",
            "status": "OFF",
            "summerHour": "0",
            "type": "",
            // REQ-162: zona como texto con signo ("-6", "+0"), igual que las opciones del selector (un numero no las
            // seleccionaba y UTC+0 contaba como vacio)
            "zona": __modulo("fechas").zonaHorariaLocal()
        };
        // REQ-176: la ubicacion del navegador llega despues (getLocation es asincrono): antes el equipo se guardaba sin
        // latitud ni longitud y el mapa fallaba al abrirlo (sin marcador ni su menu Historial/Sensores/Usuarios/Ajustes).
        if (navigator.geolocation) {
            const nuevo = $scope.newDevice;
            navigator.geolocation.getCurrentPosition(pos => $scope.$applyAsync(() => {
                if ($scope.newDevice === nuevo && !__modulo("equipos").tieneUbicacion(nuevo)) {
                    nuevo.latitude = pos.coords.latitude;
                    nuevo.longitude = pos.coords.longitude;
                }
            }), () => {}, { maximumAge: 60000, timeout: 4000 });
        }
        $scope.showWindow('listado');
    }

    // REQ-052: los lectores de QR de equipo y sensor pasaron al componente <dta-lector-codigo>
    // (QR, codigos de barras y NFC).

    $scope.setNewDeviceParams = () => {
        switch ($scope.newDevice.type) {
            case "PC":
            case "PL":
                newPivot();
                break;
            case "Estacionario":
                newStationary();
                break;
            case "Pozo":
                newPump();
                break;
            case "Sensor":
                newSensor();
                break;
            case "Nevera":
            case "Invernadero":
                newColdRoom();   // REQ-176
                break;
        }
    }

    // REQ-176: nevera e invernadero (sin sensores; se agregan con "Agregar sensor")
    const newColdRoom = () => {
        __modulo("equipos").completarPorDefecto($scope.newDevice);
    }

    newPivot = () => {
        Object.assign($scope.newDevice, {
            "autoreverse": "OFF",
            "brand": "",
            "caudal": "0",
            "caudalUnidad": "L/s",   // REQ-192
            "direction": "FF",
            "fertilization": "OFF",
            "length": "",
            "plansLength": "1",
            "plans": {
                "p0": {
                    "endAngle": "360",
                    "starAngle": "0",
                    "type": "velocity",
                    "value": "0"
                }
            },
            "startDate": " ",
            "sensorPresion": "0",
            "velocity": "0"
        });
    }

    let newPlot = {
        "caudal": "0",
        "caudalUnidad": "L/s",   // REQ-192
        "culture": " ",
        "forcedStart": -1,
        "irrigationConfig": {
            "incrementPercent": 50,
            "isAdjustFrecuency": true,
            "isAdjustIncrement": true,
            "isAdjustReduction": true,
            "isStopByRainDay": true,
            "isStopByRainProbability": true,
            "isStopByRainWeek": true,
            "isStopByTemp": true,
            "isStopByWind": true,
            "reductionPercent": -30,
            "reductionTemp": 25,
            "stopByRainDay": 3,
            "stopByRainProbability": 80,
            "stopByRainWeek": 25,
            "stopByTemp": 20,
            "stopByWind": 100
        },
        "irrigationPlan":  0,
        "name": " ",
        "poligon": [],
        "schedule": {},
        "soil": "",
        "startDate": " ",
        "value": "86400000",
        "valve": "F"
    };

    newStationary = () => {
        Object.assign($scope.newDevice, {
            "autoreverse": "OFF",
            "caudal": "0",
            "caudalUnidad": "L/s",   // REQ-192
            "plots": {
                "p0": newPlot,
                "p1": newPlot,
                "p2": newPlot,
                "p3": newPlot,
                "p4": newPlot,
                "p5": newPlot,
                "p6": newPlot,
                "p7": newPlot
            },
            "position": "0",
            "sensorPresion": "0"
        });
    }

    newPump = () => {
        Object.assign($scope.newDevice, {
            "caudal": "0",
            "caudalUnidad": "L/s",   // REQ-192
            "sensorPresion": "0"
        });
    }

    newSensor = () => {
        Object.assign($scope.newDevice, {
            // REQ-176: sin sensores (antes traia un S0 de relleno que aparecia como sensor y desplazaba al primero real)
            "sensors": {
                "operation": "mean",
                "sensorNumber": 0
            },
            "sensingScheme": {
                "F1_dry_value": 15,
                "F1_wet_value": 30,
                "F2_dry_value": 15,
                "F2_wet_value": 30,
                "F3_dry_value": 15,
                "F3_wet_value": 30,
                "F4_dry_value": 15,
                "F4_wet_value": 30,
                "F5_dry_value": 15,
                "F5_wet_value": 30
            },
            "sensingMode": "1",
            "operationMode": "10",
            "sleepingTime": "10",
            "sensingProcess": false
        });
    }

    $scope.starSearchSensor = () => {
        $scope.actualSystem.operationMode = "0";
        $scope.setMachineSettings($scope.actualSystem);
    }

    $scope.stopSearchSensor = () => {
        $scope.actualSystem.operationMode = "10";        // REQ-185: automatico (10 min antes de las 7 h, 30 despues); antes 3 min
        $scope.setMachineSettings($scope.actualSystem);
    }

    $scope.updateSensingScheme = () => {
        swal({
            title: "",
            text: "Actualizar esquema de sensado",
            icon: "warning",
            // buttons: true,
            buttons: {
                cancel: "Cancelar",
                confirm: {
                  text: "Actualizar",
                  value: true,
                  visible: true,
                  className: "btn-confirmar",
                  closeModal: true
                }
            },
            dangerMode: true,
        })
            .then((confirm) => {
                if (confirm) {
                    delete $scope.actualSystem.caudal;
                    delete $scope.actualSystem.delayTime;
                    delete $scope.actualSystem.direction;
                    delete $scope.actualSystem.length;
                    delete $scope.actualSystem.plansLength;
                    delete $scope.actualSystem.sensorPresion;
                    delete $scope.actualSystem.velocity;
                    delete $scope.actualSystem.log;
                    $scope.actualSystem.operationMode = $scope.actualSystem.sleepingTime;
                    // $scope.actualSystem.operationMode = sleepingTimeToOperationMode($scope.actualSystem.sleepingTime);
                    updateNewDevice($scope.actualSystem);
                    document.getElementById("modalConfig").style.display = "none";
                    swal("Esquema actualizado correctamente!", {
                        icon: "success",
                    });
                } else {
                    swal("Actualización cancelada!");
                }
            });
    }

    sleepingTimeToOperationMode = (st) => {
        st = parseInt(st);
        let op;
        switch (st) {
            case 15:
            case 30:
            case 45:
            case 60:
                op = parseInt(st / 15);
                break;
            case 90:
            case 120:
                op = parseInt(st / 18);
                break;
            case 480:
                op = 7;
                break;
            case 720:
                op = 8;
                break;
            case 1440:
                op = 9;
                break;
        }
        return op;
    }

    // REQ-162: asistente "Agregar equipo" (Tipo, Identificacion, Configuracion)
    const NOMBRES_TIPO_EQUIPO = { PC: "Pivote central", PL: "Pivote lineal", Estacionario: "Riego sectorial", Sensor: "Red de sensores",
        Nevera: "Nevera", Invernadero: "Invernadero", Pozo: "Bombeo" };
    $scope.nombreTipoEquipo = (tipo) => NOMBRES_TIPO_EQUIPO[tipo] || "";
    /** Lo que falta para poder agregar el equipo ("" si nada). */
    $scope.faltaEnEquipo = (d) => {
        if (!d || !d.type) return "tipo de equipo";
        const faltan = [];
        if (!String(d.name || "").trim()) faltan.push("nombre");
        if (!String(d.key || "").trim()) faltan.push("identificación");
        if (d.zona === undefined || d.zona === null || d.zona === "") faltan.push("zona horaria");
        if (!__modulo("equipos").tieneUbicacion(d)) faltan.push("ubicación");   // REQ-176: sin ella el mapa fallaba
        return faltan.join(", ");
    };
    // REQ-163: sin tipo no se avanza; a Configuracion, sin nombre e identificacion tampoco
    $scope.puedeIrPasoEquipo = (i) => {
        const d = $scope.newDevice;
        if (i <= 0) return true;
        if (!d || !d.type) return false;
        return i === 1 || !!(String(d.name || "").trim() && String(d.key || "").trim());
    };
    $scope.irAPasoEquipo = (i) => {
        if (!$scope.puedeIrPasoEquipo(i)) {
            // REQ-176: la ubicacion se marca en Configuracion; aqui solo se avisa de lo que falta para llegar
            const falta = $scope.faltaEnEquipo($scope.newDevice).split(", ").filter(f => f !== "ubicación").join(", ");
            if (falta && window.M && M.toast) M.toast({ html: "Falta: " + falta });
            return;
        }
        $scope.steep = i;
    };
    $scope.agregarEquipoDelAsistente = () => {
        const falta = $scope.faltaEnEquipo($scope.newDevice);
        if (falta) {
            if (window.M && M.toast) M.toast({ html: "Falta: " + falta });
            if (/nombre|identificaci/.test(falta)) $scope.steep = 1;
            return;
        }
        $scope.steep = 0;
        $scope.setNewDeviceParams();   // REQ-176: valores por defecto del tipo (antes nunca se aplicaban)
        $scope.updateNewDevice();
    };

    // REQ-162: asistente "Agregar sensor": 0 Tipo, 1 Identificacion, 2 Ubicacion (solo redes de sensores), 3 Cultivo y
    // alertas. Las neveras e invernaderos saltan la ubicacion.
    const conUbicacionDeSensor = () => !!($scope.actualSystem && $scope.actualSystem.type === "Sensor");
    $scope.pasoSensorSiguiente = (i) => Math.min(3, (i === 1 && !conUbicacionDeSensor()) ? 3 : i + 1);
    $scope.pasoSensorAnterior = (i) => Math.max(0, (i === 3 && !conUbicacionDeSensor()) ? 1 : i - 1);
    // REQ-163: cada "Agregar sensor" empieza de cero (antes quedaba el tipo y los datos del anterior y, como el sensor
    // agregado era el MISMO objeto, editarlo en el asistente cambiaba tambien el sensor ya guardado en la red)
    $scope.iniciarNuevoSensor = () => {
        $scope.newSensor = { type: "", alerts: {} };
        $scope.steepSensor = 0;
    };

    // REQ-163: sin tipo no se navega; despues de Identificacion, sin nombre e identificador tampoco
    const identificacionDeSensorCompleta = (s) => !!(s && String(s.alias || "").trim() && String(s.id || "").trim());
    $scope.puedeIrPasoSensor = (i) => {
        const s = $scope.newSensor;
        if (i <= 0) return true;
        if (!s || !s.type) return false;
        return i === 1 || identificacionDeSensorCompleta(s);
    };
    $scope.irAPasoSensor = (i) => {
        if (!$scope.puedeIrPasoSensor(i)) {
            const falta = $scope.faltaEnSensor($scope.newSensor);
            if (falta && window.M && M.toast) M.toast({ html: "Falta: " + falta });
            return;
        }
        $scope.steepSensor = (i === 2 && !conUbicacionDeSensor()) ? 3 : i;
    };
    $scope.faltaEnSensor = (s) => {
        if (!s || !s.type) return "tipo de sensor";
        const faltan = [];
        if (!String(s.alias || "").trim()) faltan.push("nombre");
        if (!String(s.id || "").trim()) faltan.push("identificador");
        if (conUbicacionDeSensor() && !(s.latitude && s.longitude)) faltan.push("ubicación");
        return faltan.join(", ");
    };
    $scope.agregarSensorDelAsistente = () => {
        const falta = $scope.faltaEnSensor($scope.newSensor);
        if (falta) {
            if (window.M && M.toast) M.toast({ html: "Falta: " + falta });
            $scope.steepSensor = /nombre|identificador/.test(falta) ? 1 : /ubicaci/.test(falta) ? 2 : 0;
            return;
        }
        $scope.steepSensor = 0;
        cerrarModal("modalNuevoSensor");
        $scope.addNewSensorToNet();
    };

    $scope.updateNewDevice = async () => {
        if ($scope.newDevice.key && $scope.newDevice.name && $scope.newDevice.type && $scope.newDevice.zona) {
            try {
                await updateNewDevice($scope.newDevice);
                // REQ-180: el creador queda como propietario. Administrador y desarrollador (profile.role) no se vinculan:
                // ya ven todos los equipos
                if (!reglasRoles().accedeATodos($scope.userProfile)) {
                    await updateDeviceUsers(convertDotToDash($scope.authUser.email), $scope.newDevice.key, $scope.authUser.displayName, "propietario");
                }
                // REQ-177: tras recargar se abre el equipo nuevo (si es de sensores, con "Agregar sensor")
                try { sessionStorage.setItem(ABRIR_TRAS_ALTA, String($scope.newDevice.key)); } catch (error) { /* sin sessionStorage */ }
                location.reload();
            } catch (error) {
                console.error("No fue posible actualizar el equipo:", error);
                swal("No fue posible actualizar el equipo.", {
                    icon: "error",
                });
            }
        }
    }

    $scope.addNewUserToDevice = () => {
        updateDeviceUsers(convertDotToDash($scope.newUserEmail), $scope.actualSystem.key, $scope.newUserName, $scope.newUserRole);
    }

    $scope.addNewSensorToNet = () => {
        let s = $scope.newSensor;
        if (s.id && ($scope.actualSystem.type == 'Sensor' && s.latitude && s.longitude || esTipoNevera($scope.actualSystem.type))) {
            swal({
                title: "",
                text: "Agrear nuevo sensor",
                icon: "warning",
                // buttons: true,
                buttons: {
                    cancel: "Cancelar",
                    confirm: {
                    text: "Agregar",
                    value: true,
                    visible: true,
                    className: "btn-confirmar",
                    closeModal: true
                    }
                },
                dangerMode: true,
            })
            .then((confirm) => {
                if (confirm) {
                    let sensorNumber = 1;
                    let idx = "S0";
                    if ($scope.actualSystem.sensors) {
                        sensorNumber = parseInt($scope.actualSystem.sensors.sensorNumber);
                        idx = "S" + sensorNumber;
                        sensorNumber += 1;
                    } else {
                        $scope.actualSystem["sensors"] = {};
                        $scope.actualSystem.sensors["sensorNumber"] = 1;
                    }
                    normalizarCultivosSiInvernadero($scope.newSensor);   // REQ-144
                    $scope.actualSystem.sensors[idx] = $scope.newSensor;
                    $scope.newSensor = { type: "", alerts: {} };   // REQ-163: el siguiente no comparte objeto con este
                    $scope.actualSystem.sensors.sensorNumber = sensorNumber;
                    // updateSensorNet($scope.actualSystem.key, $scope.actualSystem.sensors);
                    $scope.setMachineSettings($scope.actualSystem);
                    //location.reload();
                    document.getElementById("modalNuevoSensor").style.display = "none";
                    swal("Asignación completada!", {
                        icon: "success",
                    })
                    . then (() => {
                        initializeSystemMap($scope.actualSystem);
                        // $scope.selectSystem($scope.actualSystem);
                    });
                } else {
                    swal("Asignación cancelada!");
                }
            });
        } else {
            swal("Completa la información del sensor!");
        }
    }

    $scope.deleteActualSensor = () => {
        swal({
            title: "",
            text: "Eliminar sensor",
            icon: "warning",
            // buttons: ["Cancelar", true],
            buttons: {
                cancel: "Cancelar",
                confirm: {
                  text: "Eliminar",
                  value: true,
                  visible: true,
                  className: "btn-confirmar",
                  closeModal: true
                }
            },
            dangerMode: true,
        })
            .then((confirm) => {
                if (confirm) {
                    // document.getElementById("modalEditSensor").style.display = "none";
                    // $scope.actualSensor.alias ="";
                    // $scope.actualSensor.id ="0x0";
                    // $scope.actualSensor.culture ="";
                    // $scope.actualSensor.latitude ="";
                    // $scope.actualSensor.longitude ="";
                    // if ($scope.actualSensor.t) delete $scope.actualSensor.t;
                    // if ($scope.actualSensor.h) delete $scope.actualSensor.h;
                    deleteActualSensor();
                    $scope.setMachineSettings($scope.actualSystem);
                    cerrarModal("modalEditSensor");
                    swal("Eliminación completada!", {
                        icon: "success",
                    }).then(() => {
                        try { initializeSystemMap($scope.actualSystem); } catch (error) { console.error("[mapa]", error); }
                        ofrecerPrimerSensor();   // REQ-177: si era el ultimo, se pide uno nuevo
                    });
                } else {
                    swal("Eliminación cancelada!");
                }
            });
    }

    function deleteActualSensor() {
        const sensors = $scope.actualSystem.sensors;
        const actualSensor = $scope.actualSensor;
        const newSensors = {};
        let validCount = 0;
        for (let i = 0; i < sensors.sensorNumber; i++) {
            const key = `S${i}`;
            if (sensors[key].id === actualSensor.id) continue;
            const newKey = `S${validCount}`;
            newSensors[newKey] = sensors[key];
            validCount++;
        }
        newSensors.sensorNumber = validCount;
        if (sensors.operation) newSensors.operation = sensors.operation;
        $scope.actualSystem.sensors = newSensors;
    }

    $scope.editActualSensor = () => {
        swal({
            title: "",
            text: "Editar sensor",
            icon: "warning",
            // buttons: ["Cancelar", true],
            buttons: {
                cancel: "Cancelar",
                confirm: {
                  text: "Editar",
                  value: true,
                  visible: true,
                  className: "btn-confirmar",
                  closeModal: true
                }
            },
            dangerMode: true,
        })
        .then((confirm) => {
            if (confirm) {
                document.getElementById("modalEditSensor").style.display = "none";
                normalizarCultivosSiInvernadero($scope.actualSensor);   // REQ-144
                $scope.setMachineSettings($scope.actualSystem);
                swal("Edición completada!", {
                    icon: "success",
                });
            } else {
                swal("Edición cancelada!");
            }
        });
    }

    $scope.editSensor = (sensor) => {
        $scope.actualSensor = sensor;
        cargarCultivosSiFaltan();
        alertasConNombresActuales(sensor);   // REQ-207
    }

    // REQ-207: las alertas activadas con el nombre anterior de una plaga (aliases de la BD v3) pasan al nombre actual
    // al abrir el sensor; se guardan cuando el usuario guarda el sensor.
    const alertasConNombresActuales = (sensor) => {
        if (!sensor || !sensor.alerts || !Object.keys($scope.listOfCultures || {}).length) return;
        const cultivos = __modulo("cultivos");
        const cultivo = cultivos.cultivoPorNombre($scope.listOfCultures, sensor.culture);
        const r = cultivos.alertasConNombresActuales(sensor.alerts, cultivo);
        if (r.cambios) sensor.alerts = r.alertas;
    };

    $scope.deleteUser = (key, user) => {
        let deviceUserList = $scope.users[key];
        for (idx in deviceUserList) {
            if (deviceUserList[idx].alias == user) {
                deleteUser(key, idx);
            }
        }
    }

    $scope.reload = () => {
        document.location.reload();
    }

    // #endregion CONFIGURACIONES

    // #region PLAN DE RIEGO

    $scope.setNewPlan = (starAngle, endAngle, value, endGun, culture, sensor) => {
        if (!$scope.actualSystem.plans) {
            $scope.actualSystem["plans"] = {};
        }
        // REQ-059: ya no lee el DOM (el formulario es <dta-plan-pivote>); solo lo usa deletePlan para el
        // plan por defecto. Comparacion NUMERICA: antes "50" <= "100" (texto) era falso y guardaba la maxima.
        if (starAngle != endAngle) {
            let length = Object.keys($scope.actualSystem.plans).length;
            let index = `p${length}`;
            let finalValue = (Number(value) <= Number($scope.actualSystem.maxVelocity)) ? value : $scope.actualSystem.maxVelocity;
            let newPlan = {
                starAngle: "" + starAngle,
                endAngle: "" + endAngle,
                value: "" + finalValue,
                endGun: endGun,
                culture: culture,
                sensor: sensor
            }
            swal({
                title: "Plan de riego",
                text: "¿Desea confirmar los cambios realizados?",
                icon: "warning",
                // buttons: true,
                buttons: {
                    cancel: "Cancelar",
                    confirm: {
                      text: "Confirmar",
                      value: true,
                      visible: true,
                      className: "btn-confirmar",
                      closeModal: true
                    }
                },
                dangerMode: true,
            })
                .then((confirm) => {
                    if (confirm) {
                        $scope.actualSystem.plans[index] = newPlan;
                        $scope.actualSystem.plansLength = length + 1;
                        // showPlanRiegoPie();
                        $scope.setMachineSettings($scope.actualSystem);
                        swal("Plan de riego actualizado correctamente!", {
                            icon: "success",
                        });
                    } else {
                        swal("No se realizó la actualización!");
                    }
                });
        }
    }

    $scope.selectProgram = (programId) => {
        selectProgram(programId);
    }

    selectProgram = (programId) => {
        let plot = document.getElementById("planEstacionarioId").value;
        $scope.actualSystem.plots[plot]["irrigationPlan"] =  programId;
        $scope.setMachineSettings($scope.actualSystem);
        // $scope.$apply();
    }

    // REQ-059: la fila elegida en la tabla de velocidades pasa al plan que se esta editando.
    $scope.setTimer = (value) => {
        if ($scope.planPivote && $scope.planPivote.plan) $scope.planPivote.plan.velocidad = Number(value);
        if ($scope.pivoteTabla) $scope.pivoteTabla.valorActual = Number(value);
    }

    // REQ-059: "Nuevo plan" y "Planificacion" del pivote son ahora un solo componente <dta-plan-pivote>.
    $scope.planPivote = null;
    $scope.redesDeSensores = [];
    $scope.abrirPlanPivote = (indice) => {
        const pivote = __modulo("pivote");
        const planes = $scope.actualSystem.plans;
        const clave = (indice === null || indice === undefined || indice === "") ? null
            : (("" + indice).indexOf("p") === 0 ? "" + indice : "p" + indice);
        $scope.actualizarListaCultivos();
        $scope.redesDeSensores = Object.keys($scope.systems || {})
            .map(k => $scope.systems[k]).filter(s => s && s.type == "Sensor");
        $scope.planPivote = {
            indice: clave,
            plan: clave && planes && planes[clave] ? pivote.planDesdeGuardado(planes[clave]) : pivote.planNuevo(planes)
        };
        abrirModal("modalPlanPivote");
    };

    // REQ-060: sectores ya guardados que se solapan (para avisar en la lista de planes).
    // Se usa en un ng-repeat: debe devolver la MISMA lista mientras los planes no cambien. Si devuelve
    // una lista nueva en cada digest, Angular entra en bucle ($rootScope:infdig) y la pantalla deja de
    // responder (paso en la compilacion 26.11.07.005).
    let solapesEnCache = { clave: null, lista: [] };
    $scope.solapamientosPivote = () => {
        const planes = $scope.actualSystem ? $scope.actualSystem.plans : null;
        const clave = JSON.stringify(planes || null);
        if (clave !== solapesEnCache.clave) {
            solapesEnCache = { clave: clave, lista: planes ? __modulo("pivote").solapamientos(planes) : [] };
        }
        return solapesEnCache.lista;
    };

    $scope.verVelocidadesPivote = (velocidad) => {
        $scope.showSystemTable($scope.actualSystem.brand, velocidad);
        abrirModal("systemConfigModal");
    };

    // Guardar (con la confirmacion de siempre). El plan ya viene validado por el componente.
    $scope.guardarPlanPivote = (plan, indice) => {
        swal({
            title: "Plan de riego",
            text: "¿Desea confirmar los cambios realizados?",
            icon: "warning",
            buttons: {
                cancel: "Cancelar",
                confirm: { text: "Confirmar", value: true, visible: true, className: "btn-confirmar", closeModal: true }
            },
            dangerMode: true,
        }).then((confirm) => {
            if (!confirm) {
                swal("No se realizó la actualización!");
                return;
            }
            const sistema = $scope.actualSystem;
            if (!sistema.plans || typeof sistema.plans !== "object") sistema.plans = {};
            const clave = indice || __modulo("pivote").claveNueva(sistema.plans);
            sistema.plans[clave] = plan;
            sistema.plansLength = Object.keys(sistema.plans).length;
            $scope.setMachineSettings(sistema);
            swal("Plan de riego actualizado correctamente!", { icon: "success" });
        });
    };

    $scope.setEditPlanEstacionario = (index) => {
        $scope.editedPlan = index;
        if (index == "p7") {
            $scope.actualSystem.length = 8;
            if (!$scope.actualSystem.plots[index]) {
                $scope.actualSystem.plots[index] = newPlot;
            }
        }
        let asEpPlot = $scope.actualSystem.plots[index];
        asEpPlot["startDate"] = asEpPlot["startDate"] ? asEpPlot["startDate"] : " ";
        // REQ-061 E1: los valores por defecto del riego a demanda los ponian unos ng-init que solo se
        // ejecutaban al cargar la pagina (sobre un objeto vacio): nunca llegaban a una parcela real.
        asEpPlot.irrigationConfig = __modulo("parcela").normalizarConfiguracion(asEpPlot.irrigationConfig);
        $scope.actualizarListaCultivos();
        // $scope.sensorsList = $scope.getSensors();
        $scope.editedCulture = $scope.actualSystem.plots[index].culture ? $scope.actualSystem.plots[index].culture : "";
        M.Dropdown.init(document.querySelectorAll('.dropdown-trigger'));
        document.getElementById("planEstacionarioId").value = index;
        document.getElementById("editName").value = $scope.actualSystem.plots[index].name ? $scope.actualSystem.plots[index].name : "";
        document.getElementById("startDate").value = $scope.actualSystem.plots[index].startDate ? dateTimeToString($scope.actualSystem.plots[index].startDate.substr(0,16)) : "";
        document.getElementById("editPlotCaudal").value = $scope.actualSystem.plots[index].caudal ? $scope.actualSystem.plots[index].caudal : "0";
        // REQ-051: el poligono se edita en el mapa (<dta-mapa-selector>), no en un <textarea>.
        $scope.edicionParcela = { poligono: __modulo("geo").normalizarPoligono($scope.actualSystem.plots[index].poligon) };
        document.getElementById("editEqSensor").selectedIndex = $scope.actualSystem.plots[index].sensor ? $scope.actualSystem.plots[index].sensor : "";
        document.getElementById("editSoil").selectedIndex = $scope.actualSystem.plots[index].soil ? $scope.actualSystem.plots[index].soil : "";
        // document.getElementById("editDay").value = $scope.getDayFromMs($scope.actualSystem.plots[index].value);
        // document.getElementById("editHour").value = $scope.getHourFromMs($scope.actualSystem.plots[index].value);
        // document.getElementById("editMinutes").value = $scope.getMinutesFromMs($scope.actualSystem.plots[index].value);
        document.getElementById("editType").value = $scope.actualSystem.plots[index].valve ? $scope.actualSystem.plots[index].valve : "F";
    }

    $scope.getSensorNetworks = () => {
        $scope.sensorNetworks = [];
        for (let idx in $scope.systems) {
            if ($scope.systems[idx].type == "Sensor") {
                $scope.sensorNetworks.push($scope.systems[idx]);
            }
        }
        $scope.sensorNetworks;
    }

    $scope.getSensors = () => {
        let sensorId = $scope.actualSystem.plots[$scope.editedPlan].sensor;
        if (!sensorId) return;
        $scope.sensorsList = [];
        $scope.actualSystem.plots[$scope.editedPlan][sensorId] = $scope.actualSystem.plots[$scope.editedPlan][sensorId] || null;
        let sensorsList = [];
        let sensorNetwork = $scope.systems[sensorId];
        let count = 0;
        for (let idx in sensorNetwork.sensors) {
            sensorsList.push(sensorNetwork.sensors[idx]);
            count++;
            if (count == sensorNetwork.sensors.sensorNumber) break;
        }
        $scope.sensorsList = sensorsList;
    }

    $scope.getSensorImage = (sensorType) => {
        return sensorType == 'NPKML' ? 'assets/images/sNPKML.png' :
            sensorType == 'NPK' ? 'assets/images/sNPK.png' : 
            sensorType == 'WM' || sensorType == 'WM3' ? 'assets/images/sWM.png' : 
            sensorType == 'SHT4' ? 'assets/images/sVWC.png' : 
            sensorType == 'Tr' ? 'assets/images/sTemp.png' : 
            sensorType == 'Psi' ? 'assets/images/sPSI.png' : 
            sensorType == 'Fl' ? 'assets/images/sCaudal.png' :
            sensorType == 'SHT2' ? 'assets/images/sSHT_2.png' :
            sensorType == 'Irms' ? 'assets/images/sIrms.png' :
            sensorType == 'Contact' ? 'assets/images/sContacto.jpeg' : '';
    }

    $scope.getSensorName = (sensorType) => {
        return sensorType == 'NPKML' ? 'Perfil' :
        sensorType == 'NPK' ? 'Nutrientes' : 
        sensorType == 'WM' ? 'Tensiómetro' : 
        sensorType == 'SHT4' ? 'WVC' : 
        sensorType == 'Tr' ? 'Temperatura' : 
        sensorType == 'Psi' ? 'Presión' : 
        sensorType == 'Fl' ? 'Caudal' : '';
    }

    $scope.getSensorName = (sensor, sensorId) => {
        if (!sensor) return "";
        let sensorList = $scope.systems[sensor].sensors;
        let count = 0;
        for (let idx in sensorList) {
            if (sensorList[idx].id == sensorId) return sensorList[idx].alias;
            count++;
            if (count == sensorList.sensorNumber) break;
        }
        return "";
    }

    $scope.updateSelectedSensor = () => {
        // $scope.actualSystem.plots[$scope.editedPlan].sensorId = parseInt($scope.actualSystem.plots[$scope.editedPlan].sensorId);
        // $scope.actualSystem.plots[$scope.editedPlan].sensor = parseInt($scope.actualSystem.plots[$scope.editedPlan].sensor);
        $scope.setMachineSettings($scope.actualSystem);
    }

    $scope.createPlanEstacionario = () => {
        let aux = document.getElementById("schDate").value.split("T");
        let date = aux[0];
        let time = aux[1];
        let cultureList = document.getElementById("selectPlotCulture");
        let nombreCultivo = cultureList.options[cultureList.selectedIndex].text;
        nombreCultivo = nombreCultivo == "Seleccionar nuevo cultivo" ? ($scope.editedCulture != "" ? $scope.editedCulture : "") : nombreCultivo;
        if (date && time && nombreCultivo) {
            $scope.dataEditionPlanEstacionario();
            $scope.confirmPlanEstacionario();
        }
    }

    $scope.editPlanEstacionario = () => {
        $scope.dataEditionPlanEstacionario();
        $scope.confirmPlanEstacionario();
    }

    $scope.confirmPlanEstacionario = () => {
        swal({
            title: "Plan de riego",
            text: "¿Desea confirmar los cambios realizados?",
            icon: "warning",
            // buttons: ["Cancelar", true],
            buttons: {
                cancel: "Cancelar",
                confirm: {
                  text: "Confirmar",
                  value: true,
                  visible: true,
                  className: "btn-confirmar",
                  closeModal: true
                }
            },
            dangerMode: true,
        })
            .then((confirm) => {
                if (confirm) {
                    $scope.setMachineSettings($scope.actualSystem);
                    $scope.$apply();
                    swal("Plan de riego actualizado correctamente!", {
                        icon: "success",
                    });
                } else {
                    swal("No se realizó la actualización!");
                }
            });
    }

    $scope.addNewDateToSchedule = () => {
        let delay = $scope.getMsFromDay(document.getElementById("setDay").value);
        delay += $scope.getMsFromHour(document.getElementById("setHour").value);
        delay += $scope.getMsFromMinutes(document.getElementById("setMinutes").value);
        let aux = document.getElementById("schDate").value.split("T");
        let date = aux[0];
        let time = aux[1];
        if (date && time) {
            let data = {
                "t": "",
                "date": date,
                "time": time,
                "value": delay
            }
            if (!$scope.actualSystem.plots[$scope.editedPlan].schedule) {
                $scope.actualSystem.plots[$scope.editedPlan].schedule = [];
            }
            $scope.actualSystem.plots[$scope.editedPlan].schedule.push(data);
            $scope.setMachineSettings($scope.actualSystem);
            document.getElementById("schDate").value = null;
        }
    }

    $scope.deleteSchedule = (index = "") => {
        swal({
            title: "Eliminar riego",
            text: "¿Seguro desea eliminar este riego?",
            icon: "error",
            // buttons: ["Cancelar", true],
            buttons: {
                cancel: "Cancelar",
                confirm: {
                  text: "Eliminar",
                  value: true,
                  visible: true,
                  className: "btn-confirmar",
                  closeModal: true
                }
            },
            dangerMode: true,
        })
            .then((confirm) => {
                if (confirm) {
                    // $scope.$apply();
                    if ($scope.actualSystem.plots[$scope.editedPlan].schedule) {
                        let idx = index != "" || index == 0? index : document.getElementById("editScheduleIndex").value;
                        delete $scope.actualSystem.plots[$scope.editedPlan].schedule[idx];
                        let data = [].concat($scope.actualSystem.plots[$scope.editedPlan].schedule);
                        $scope.actualSystem.plots[$scope.editedPlan].schedule = [];
                        data.forEach((item) => {
                            $scope.actualSystem.plots[$scope.editedPlan].schedule.push(item);
                        });
                        $scope.setMachineSettings($scope.actualSystem);
                        swal("Plan de riego actualizado correctamente!", {
                            icon: "success",
                        });
                        M.Modal.getInstance(document.querySelector('#modalEditFechaRiego')).close();
                    }
                } else {
                    swal("No se realizó la actualización!");
                }
            });
    }

    $scope.initEstationaryVars = () => {
        $scope.planSetSensor = ''; 
        $scope.actualEqSensor = $scope.actualSystem.plots[$scope.editedPlan].sensor;
        $scope.actualSoil = $scope.actualSystem.plots[$scope.editedPlan].soil;
        $scope.actualValve = $scope.actualSystem.plots[$scope.editedPlan].valve;
        let a = 0;
    }

    // REQ-061 E1: "Aceptar" en Configurar parcela guardaba tambien los campos del modal "Editar fecha"
    // (vacios) y dejaba en 0 la duracion del PRIMER riego programado (schedule[0].value = 0).
    // Ahora guardar la parcela no toca los riegos; la fecha editada se guarda con guardarFechaRiego().
    $scope.dataEditionPlanEstacionario = () => {
        updatePoligon();
        validateIrrigationconfig();
        $scope.actualSystem.plots[$scope.editedPlan].caudal = document.getElementById("editPlotCaudal").value;
        $scope.actualSystem.plots[$scope.editedPlan].valve = document.getElementById("editType").value;
        $scope.setMachineSettings($scope.actualSystem);
    }

    // Guardar el riego programado que se edito en "Editar fecha de riego".
    $scope.guardarFechaRiego = () => {
        const plot = $scope.actualSystem.plots[$scope.editedPlan];
        const indice = document.getElementById("editScheduleIndex").value;
        if (!plot || !plot.schedule || indice === "" || !plot.schedule[parseInt(indice)]) return;
        const riego = plot.schedule[parseInt(indice)];
        riego.value = __modulo("parcela").msDesdeDuracion({
            dias: document.getElementById("editDay").value,
            horas: document.getElementById("editHour").value,
            minutos: document.getElementById("editMinutes").value
        });
        const aux = document.getElementById("scheduleDate").value.split("T");
        riego.date = aux[0] ? aux[0] : riego.date;
        riego.time = aux[1] ? aux[1] : riego.time;
        $scope.setMachineSettings($scope.actualSystem);
    }

    updatePoligon = () => {
        const geo = __modulo("geo");
        const poligono = geo.normalizarPoligono($scope.edicionParcela && $scope.edicionParcela.poligono);
        $scope.actualSystem.plots[$scope.editedPlan].poligon = geo.esPoligonoValido(poligono) ? poligono : "";
    }

    // REQ-061 E1: mismos valores por defecto y limites, pero un 0 escrito se respeta
    // (antes `!valor ? defecto`: 0 °C de paro -> 20 °C, 0 % de reduccion -> -30 %, 0 mm -> 3 mm...).
    validateIrrigationconfig = () => {
        const plot = $scope.actualSystem.plots[$scope.editedPlan];
        plot.irrigationConfig = __modulo("parcela").normalizarConfiguracion(plot.irrigationConfig);
    }
    
    $scope.startPlotIrrigation = () => {
        let text = "";
        if ($scope.editedPlan == "p7") {
            text = "¿Desea iniciar el pozo?";
        } else {
            text = "¿Desea iniciar el riego de " + ($scope.actualSystem.plots[$scope.editedPlan].name ? $scope.actualSystem.plots[$scope.editedPlan].name : "la Sección " + (parseInt($scope.editedPlan.slice(-1)) + 1)) + "?";
        }  
        swal({
            title: "Plan de riego",
            text: text,
            icon: "warning",
            // buttons: ["Cancelar", true],
            buttons: {
                cancel: "Cancelar",
                confirm: {
                  text: "Iniciar",
                  value: true,
                  visible: true,
                  className: "btn-confirmar",
                  closeModal: true
                }
              }
            // dangerMode: true,
        })
        .then((confirm) => {
            if (confirm) {
                $scope.actualSystem.status = true;
                let plot = $scope.actualSystem.plots[$scope.editedPlan];
                plot["forcedStart"] = 1;
                // validateIrrigationCapacity();
                $scope.setMachineSettings($scope.actualSystem);
                initializeSystemMap($scope.actualSystem);
                $scope.$apply();
                swal("Riego iniciado!", {
                    icon: "success",
                });
            } else {
                swal("Acción cancelada!");
            }
        });
    }

    $scope.stopPlotIrrigation = () => {
        let text = "";
        if ($scope.editedPlan == "p7") {
            text = "¿Desea detener el pozo?";
        } else {
            text = "¿Desea detener el riego de " + ($scope.actualSystem.plots[$scope.editedPlan].name ? $scope.actualSystem.plots[$scope.editedPlan].name : "la Sección " + (parseInt($scope.editedPlan.slice(-1)) + 1)) + "?";
        }  
        swal({
            title: "Plan de riego",
            text: text,
            icon: "warning",
            // buttons: ["Cancelar", true],
            buttons: {
                cancel: "Cancelar",
                confirm: {
                  text: "Detener",
                  value: true,
                  visible: true,
                  className: "btn-confirmar",
                  closeModal: true
                }
              }
            // dangerMode: true,
        })
        .then((confirm) => {
            if (confirm) {
                let plot = $scope.actualSystem.plots[$scope.editedPlan];
                plot["forcedStart"] = -1;
                setStatusOFF();
                $scope.setMachineSettings($scope.actualSystem);
                initializeSystemMap($scope.actualSystem);
                $scope.$apply();
                swal("Riego detenido!", {
                    icon: "success",
                });
            } else {
                swal("Acción cancelada!");
            }
        });
    }

    setStatusOFF = () => {
        actualStatus = 0;
        for (plot in $scope.actualSystem.plots) {
            actualStatus |= $scope.actualSystem.plots[plot].forcedStart == 1 ? 1 : 0;
        }
        $scope.actualSystem.status = actualStatus;
    }

    $scope.getSystemTextColor = (system) => {
        let color = "#d3d3d3e0";
        if (system) {
            switch (system.type) {
                case 'PC':
                case 'PL':
                    color = system.status == 'OFF' ? "#000" :                                                          // Apagado
                            system.log && (system.log.voltage == 'false' || system.log.voltage == false ) ? "#fff" :   // Falla elétrica
                            system.log && (system.log.safety  == 'false' ||  system.log.safety == false)  ? '#000' :   // Falla de seguridad
                            system.log && (system.log.commDelay != '-1') ? '#fff' :                                    // Comunicación inestable
                            system.log && (system.log.status == 'OFF') ? 'yellow' : "#fff";                                                                                    // Encendido
                    break;
                case 'Estacionario':
                case 'Pump':
                case 'Sensor':
                    color = "#000";
                    break;
                case 'Nevera':
                case 'Invernadero':
                    color = "#fff";
                    break;
            }
        }
        return color;
    }

    $scope.getSystemBackgroundColor = (system) => {
        let color = "#d3d3d3e0";
        if (system) {
            switch (system.type) {
                case 'PC':
                case 'PL':
                    color = system.status == 'OFF' ? "#d3d3d3e0" :                                                          // Apagado
                            system.log && (system.log.voltage == 'false' || system.log.voltage == false ) ? "#ff0000c0" :   // Falla elétrica
                            system.log && (system.log.safety  == 'false' ||  system.log.safety == false)  ? '#db7093c0' :   // Falla de seguridad
                            system.log && (system.log.commDelay != '-1') ? '#808080e0' :                                    // Comunicación inestable
                            system.log && (system.log.status == 'OFF') ? 'yellow' : "#20b2aab0";                                                                                    // Encendido
                    break;
                case 'Estacionario':
                case 'Pump':
                    color = system.status == 'OFF' ? "#d3d3d3e0" : "#20b2aab0";
                    break;
                case 'Sensor':
                    color = "#20b2aab0";
                    break;
                case 'Nevera':
                case 'Invernadero':
                    color = "#204eb2b0";
                    break;
            }
        }
        return color;
    }

    $scope.getSystemColor = (system) => {
        return $scope.getSystemBackgroundColor(system) == "#d3d3d3e0" ? 'grey' : 'white';
    }

    // REQ-064: codigo de colores de parcelas y motor del estacionario (logic/panel.js -> estadoParcela):
    //   gris = apagado confirmado, amarillo = orden de encender/apagar sin confirmar en los logs,
    //   verde = encendido confirmado. Mismo estado en el panel, el listado y el borde de la parcela en el mapa.
    const COLORES_PARCELA = { apagado: "lightgray", pendiente: "yellow", encendido: "springgreen" };
    // En el listado el encendido es blanco: contrasta con el fondo de la tarjeta (decision del usuario).
    const COLORES_PARCELA_LISTADO = { apagado: "gray", pendiente: "yellow", encendido: "white" };

    $scope.getPlotColor = (system, index) => {
        const paleta = $scope.selectedWindow == "listado" ? COLORES_PARCELA_LISTADO : COLORES_PARCELA;
        return paleta[__modulo("panel").estadoParcela(system, index)];
    }

    // REQ-139: datos de la tarjeta de cada parcela del estacionario (logic/parcela.js), en cache mientras no cambien
    // las parcelas, la lectura del equipo ni las redes de sensores
    let cacheParcelas = { huella: null, porClave: {} };
    $scope.tarjetaParcela = (clave) => {
        const sistema = $scope.actualSystem;
        if (!sistema) return {};
        // (los cambios de la propia app, p. ej. encender una parcela, se hacen sobre el mismo objeto: se incluyen
        // los campos que cambian)
        const campos = Object.keys(sistema.plots || {}).map(k => {
            const p = sistema.plots[k] || {};
            return [k, p.forcedStart, p.name, p.culture, p.value, p.sensor, p.sensorId].join("|");
        }).join(";");
        const huella = [sistema, sistema.plots, sistema.log, $scope.systems, campos];
        if (!cacheParcelas.huella || cacheParcelas.huella.some((v, i) => v !== huella[i])) cacheParcelas = { huella, porClave: {} };
        if (!cacheParcelas.porClave[clave]) {
            cacheParcelas.porClave[clave] = __modulo("parcela").tarjeta(sistema, clave,
                { panel: __modulo("panel"), humedad: __modulo("humedad"), geo: __modulo("geo") }, $scope.systems);
        }
        return cacheParcelas.porClave[clave];
    };

    $scope.isPlotActive = (system, index) => {
        let active = false;
        if (index && system && system.plots) {
            // let dateTime = getDateAndTime();
            let plot = system.plots[index];
            if (plot) {
                if (plot.forcedStart && plot.forcedStart == 1) {
                    active = true;
                // } else if (plot.schedule) {
                //     plot.schedule.forEach ((sch, index) => {
                //         let newTime = $scope.msToTime(sch.value).split(":");
                //         if (sch.value > 0 && ((sch.date == dateTime.date) && (dateTime.time <= sch.time || sch.time <= sumTimes(dateTime.time, "" + newTime[1] + ":" + newTime[2])))) {
                //             active = true;
                //         }
                //     });
                }
            }
        }
        return active;
    }

    $scope.deleteEditedPlan = () => {
        $scope.deletePlan($scope.editedPlan);
    }

    $scope.deletePlan = (index) => {
        if (index) {
            delete $scope.actualSystem.plans[index];
        } else {
            $scope.actualSystem.plans = "";
        }
        $scope.setNewPlan(0, 360, 0, false);
    }

    $scope.clearPlanEstacionario = () => {
        swal({
            title: "Eliminar parcela",
            text: "Todos los dato de la parcela serán eliminados. ¿Seguro desea continuar?",
            icon: "error",
            // buttons: ["Cancelar", true],
            buttons: {
                cancel: "Cancelar",
                confirm: {
                  text: "Eliminar",
                  value: true,
                  visible: true,
                  className: "btn-confirmar",
                  closeModal: true
                }
            },
            dangerMode: true,
        })
            .then((confirm) => {
                if (confirm) {
                    $scope.actualSystem.plots[$scope.editedPlan] = newPlot;
                    $scope.setMachineSettings($scope.actualSystem);
                    $scope.$apply();
                    swal("Parcela eliminada!", {
                        icon: "success",
                    });
                } else {
                    swal("No se realizó la acción!");
                }
            });

    }

    showPlanRiegoPie = () => {
        let dataPie = [];
        let maxAngle = 0;
        if ($scope.actualSystem.plans) {
            for (let i in $scope.actualSystem.plans) {
                let label = $scope.actualSystem.plans[i].value + '%';
                let data = parseFloat(($scope.actualSystem.plans[i].endAngle - $scope.actualSystem.plans[i].starAngle) * 100 / 360);
                dataPie.push({ "label": label, "data": data, "backgroundColor": 'rgba(255, 99, 132, 1)' });
                maxAngle = maxAngle < parseInt($scope.actualSystem.plans[i].endAngle) ? parseInt($scope.actualSystem.plans[i].endAngle) : maxAngle;
            }
            if (maxAngle < 360) {
                dataPie.push({ "label": "-1", "data": 100 - maxAngle * 100 / 360 });
            }
        } else {
            dataPie = [{ "label": "0%", "data": 100 }];
        }
        // drawPieGraph(dataPie);
    }

    drawPieGraph = (dataPie) => {
        $.plot('#placeholderPie', dataPie, {
            series: {
                pie: {
                    show: true,
                    radius: 1,
                    label: {
                        show: false,
                        radius: 2 / 3,
                        threshold: 0.1
                    }
                }
            },
            legend: {
                show: false
            }
        });
    }

    // REQ-040 F-5: listOfCultures arranca en {} (nunca falsy), asi que "if (!$scope.listOfCultures)"
    // no cargaba nunca los cultivos. Ahora se cargan una vez, la primera vez que se necesitan.
    let cultivosCargados = false;
    let leyendoCultivos = false;
    const cargarCultivosSiFaltan = () => {
        if (cultivosCargados || leyendoCultivos) return;
        getCultures();
    };

    $scope.actualizarListaCultivos = () => {
        cargarCultivosSiFaltan();
    }

    $scope.showDiseaseDetails = (disease) => {
        $scope.isShowDiseaseDetails = !$scope.isShowDiseaseDetails;
        $scope.selectedDisease = disease;
    }

    $scope.selectPlanRiego = () => {
        $scope.actualizarListaCultivos();
        M.Dropdown.init(document.querySelectorAll('.dropdown-trigger'));
        $scope.showWindow('planificarRiego');
    }

    getCultures = () => {
        leyendoCultivos = true;
        __repo().leerCultivos().then(cultivos => {
            leyendoCultivos = false;
            cultivosCargados = true;
            // Nunca null/undefined: si no hay datos, objeto vacio (evita el TypeError del <select>).
            const crudo = (cultivos && typeof cultivos.val === 'function' && cultivos.val()) || {};
            corregirNombresDelCatalogo(crudo);   // REQ-151
            // REQ-207: BD v3 -> un cultivo por nombre en los selectores (variantes juntas, sin "metadata")
            $scope.listOfCultures = __modulo("cultivos").catalogoUnico(crudo);
            // REQ-042/043: los select son nativos (browser-default): basta con el digest.
            $scope.$apply();
            M.AutoInit();
        }).catch(error => {
            leyendoCultivos = false;
            // Las reglas desplegadas pueden denegar /cultivos; no debe romper la vista.
            console.warn("[cultivos] no se pudieron leer:", (error && error.message) || error);
            $scope.listOfCultures = {};
            try { $scope.$apply(); } catch (ignorado) { /* ya en digest */ }
        });
    }

    $scope.getCultureList = () => {
        cargarCultivosSiFaltan();
        M.AutoInit();
    }

    $scope.selectCulture = (_nombreSistema, _nombreCultivo) => {
        let cultureList = document.getElementById("selectPlotCulture");
        let nombreCultivo = cultureList.options[cultureList.selectedIndex].text;
        nombreCultivo = nombreCultivo == "Seleccionar nuevo cultivo" ? ($scope.editedCulture != "" ? $scope.editedCulture : "") : nombreCultivo;
        swal({
            title: $scope.actualSystem.plots[$scope.editedPlan].name,
            text: "Asignar el plan de riego de " + nombreCultivo,
            icon: "warning",
            icon: "warning",
            // buttons: ["Cancelar", true],
            buttons: {
                cancel: "Cancelar",
                confirm: {
                  text: "Asignar",
                  value: true,
                  visible: true,
                  className: "btn-confirmar",
                  closeModal: true
                }
            },
            dangerMode: true,
        })
            .then((confirm) => {
                let aux = document.getElementById("startDate").value.split("T");
                let date = aux[0];
                let time = aux[1];
                if (confirm && date && time && nombreCultivo) {
                    $scope.actualSystem.plots[$scope.editedPlan].culture = nombreCultivo;
                    let cultivo = getCultivo($scope.actualSystem.plots[$scope.editedPlan].culture);
                    let plot = document.getElementById("planEstacionarioId").value;
                    setCulturePlanningToSystem($scope.actualSystem, plot, cultivo);
                    $scope.setMachineSettings($scope.actualSystem);
                } else {
                    if (!date || !time || !nombreCultivo) {
                        swal("Debe definir el cultivo, la fecha y la hora para generar la planificación!");
                    } else {
                        swal("Asignación cancelada!");
                    }
                }
            });
    }

    asignCulture = () => {
        $scope.setMachineSettings($scope.actualSystem);
        $scope.$apply();
        swal("Plan de riego actualizado correctamente!", {
            icon: "success",
        });
    }

    getCultivo = (nombreCultivo) => {
        let cultivo = {};
        for (idx in $scope.listOfCultures) {
            if ($scope.listOfCultures[idx].culture == nombreCultivo) {
                cultivo = $scope.listOfCultures[idx];
            }
        }
        return cultivo;
    }

    setCulturePlanningToSystem = (sistema, plot, cultivo) => {
        let aux = document.getElementById("startDate").value.split("T");
        let date = aux[0];
        let time = aux[1];
        if (date && time) {
            if (!sistema.plots[plot].schedule) {
                sistema.plots[plot].schedule = [];
            }
            for (idx in cultivo.plan) {
                if (cultivo.plan[idx].type == "r") {
                    let newDate = new Date(date);
                    newDate.setDate(newDate.getDate() + 1 + parseInt(cultivo.plan[idx].day))
                    let month = newDate.getMonth() + 1;
                    let day = newDate.getDate();
                    let dose = convertDoseToTime(sistema, parseInt(cultivo.plan[idx].dose.split("~")[0]));
                    let data = {
                        "t": parseInt(cultivo.plan[idx].day),
                        "date": dateTimeToString(newDate.getFullYear() + '-' + month + '-' + day),
                        "time": time,
                        "value": dose
                    }
                    sistema.plots[plot].schedule.push(data);
                }
            }
            $scope.$apply();
        }
    }

    convertDoseToTime = (sistema, dose) => {
        let time = "00:00:" + dose;
        if (sistema.caudal) {
            // Caudal (Q) = Volumen (litros) / Tiempo (segundos)
            // Tiempo (segundos) = Volumen (litros) / Caudal (Q)
            // 1 mm de agua = 1 l/m2 
            //let auxTime = dose / sistema.caudal;
            // time = $scope.getDayFromMs(auxTime) + ":" + $scope.getHourFromMs(auxTime) + ":" + $scope.getMinutesFromMs(auxTime);
            // REQ-192: la dosis usa el caudal en L/s (convertido segun su unidad)
            time = dose / (__modulo("tablero").caudalLps(sistema.caudal, sistema.caudalUnidad) || sistema.caudal);
        }
        return time;
    }

    $scope.automatizaciones = () => {
        swal({
            title: "Automatización",
            text: "Esta es una característica de pago",
            icon: "warning",
            button: true,
            dangerMode: true,
        });
    }

    $scope.editFechaRiego = (schedule, index) => {
        let data = schedule.value ? schedule.value : 0;
        document.getElementById("editDay").value = $scope.getDayFromMs(data);
        document.getElementById("editHour").value = $scope.getHourFromMs(data);
        document.getElementById("editMinutes").value = $scope.getMinutesFromMs(data);
        document.getElementById("editScheduleIndex").value = index;
        document.getElementById("scheduleDate").value = dateTimeToString(schedule.date) + "T" + schedule.time;
    }

    $scope.editTiempoRiegoManual = () => {
        let data = $scope.getMsFromDay(document.getElementById("editDayManual").value);
        data += $scope.getMsFromHour(document.getElementById("editHourManual").value);
        data += $scope.getMsFromMinutes(document.getElementById("editMinutesManual").value);
        $scope.actualSystem.plots[$scope.editedPlan].value = data;
    }

    dateTimeToString = dateTime => {
        let date = dateTime.split("-");
        let month = date[1] < 10 && date[1].length < 2 ? "0" + date[1] : date[1];
        let day = date[2] < 10 && date[2].length < 2 ? "0" + date[2] : date[2]; 
        return date[0] + "-" + month + "-" + day;
    }

    // #endregion PLAN DE RIEGO

    // #region NOTICIACIÓN
    $scope.notificationsEnabled = () => {
        return localStorage.getItem('notificacionesHabilitadas') === 'true' &&
            typeof Notification !== 'undefined' && Notification.permission === 'granted';
    }

    $scope.toggleNotifications = () => {
        if (!$scope.authUser) return;

        if ($scope.notificationsEnabled()) {
            localStorage.setItem('notificacionesHabilitadas', 'false');
            return Promise.resolve($scope.deleteToken()).finally(() => $scope.$applyAsync());
        }

        if (typeof enableFirebaseMessaging !== "function") return;
        return enableFirebaseMessaging($scope.authUser.email).then(result => {
            if (result.token) {
                console.log("Token FCM activo:", result.token);
            } else if (result.permission === 'granted') {
                console.error("El permiso fue concedido, pero Firebase no pudo generar el token FCM.");
                if (typeof swal === 'function') {
                    swal({
                        title: "No se pudo registrar el dispositivo",
                        text: "El permiso de notificaciones está activo, pero no se pudo generar el token FCM. Verifica la conexión y vuelve a intentarlo.",
                        icon: "warning",
                    });
                }
            }
            $scope.$applyAsync();
        }).catch(error => {
            console.error("Error al activar notificaciones:", error);
            $scope.$applyAsync();
        });
    }

    // Conserva compatibilidad con llamadas anteriores.
    $scope.setToken = $scope.toggleNotifications;

    $scope.deleteToken = () => {
        return unSuscribeToNotifications($scope.authUser.email);
    }
    // #endregion NOTICIACIÓN

    // #region Leaflet 
    //https://leaflet-extras.github.io/leaflet-providers/preview/ 

    initializeMap = () => {
        if (!map) {
            map = L.map('map', {keyboard: false});   // evita que el mapa se enfoque y mueva la página
            addLayers();
            rosanautica();
            leyendaHumedad();
            // REQ-088: con zoom lejano se ocultan los nombres de los equipos (se taparian entre si).
            const nombresSegunZoom = () => map.getContainer().classList.toggle("mapa-sin-nombres", map.getZoom() < 14);
            map.on("zoomend", nombresSegunZoom);
            iniciarCapaEstaciones();   // REQ-182
            // REQ-110: el mapa se crea con la pantalla del sistema oculta (0x0). Leaflet no se entera cuando se
            // muestra: no pedia las imagenes del satelite y recortaba las parcelas a un area nula (mapa a medias y
            // parcelas sin dibujar la primera vez). Cada vez que el contenedor cambia de tamaño (pasa a visible,
            // gira el telefono, cambia la barra) se recalcula y se redibuja.
            if (typeof ResizeObserver !== "undefined") {
                let pendiente = false;
                new ResizeObserver(() => {
                    const contenedor = map.getContainer();
                    if (pendiente || !contenedor.offsetWidth || !contenedor.offsetHeight) return;
                    pendiente = true;
                    requestAnimationFrame(() => {
                        pendiente = false;
                        map.invalidateSize({ pan: false });
                        map.eachLayer(capa => { if (capa instanceof L.Path) capa.redraw(); });
                        const actual = $scope.actualSystem;
                        if (actual && actual.type == "Sensor") dibujarAreasDeSensores(($scope.systems && $scope.systems[actual.key]) || actual);
                        encuadrarSiPendiente();   // REQ-117: el mapa acaba de hacerse visible
                    });
                }).observe(map.getContainer());
            }
        }
    }

    // ===================== REQ-182/184: estaciones meteorologicas en el mapa (varias redes) =====================
    // Icono por estacion (color de su red); las que caen juntas en pantalla se agrupan (con el numero). Solo se dibujan
    // las de la zona visible y se recalcula al mover o acercar. El catalogo de las redes se pide al servidor (WS/meteo)
    // por celdas de 2 grados conforme se recorre el mapa. Menu: Parametros del dia, Historial, Como llegar.
    const METEO_URL = "https://dtaamerica.com/ws/meteo/estaciones.php";
    const CELDA_ESTACIONES_PX = 56;
    const CELDA_CATALOGO_GRADOS = 2;
    const ZOOM_MINIMO_CATALOGO = 6;
    let capaEstaciones = null;
    const reglasEstaciones = () => __modulo("estaciones");
    const estacionesDeRedes = new Map();          // "fuente:id" -> estacion (catalogo del servidor)
    const celdasPedidas = new Set();
    const todasLasEstaciones = () => {
        const todas = new Map();
        reglasEstaciones().conUbicacion(catalogoEstaciones).forEach(e => {
            const u = Object.assign({ fuente: "unifrut" }, e);
            todas.set(reglasEstaciones().claveDe(u), u);
        });
        estacionesDeRedes.forEach((e, clave) => { if (!todas.has(clave)) todas.set(clave, e); });
        return Array.from(todas.values());
    };
    const estacionPorClave = (clave) => todasLasEstaciones().find(e => reglasEstaciones().claveDe(e) === clave) || null;
    const nombreDeFuente = (e) => (reglasEstaciones().FUENTES[reglasEstaciones().fuenteDe(e)] || {}).nombre || "";
    const iconoEstacion = (n, fuente) => L.divIcon({
        className: "marcador-estacion-icono",
        html: `<span class="marcador-estacion marcador-estacion-${fuente}${n > 1 ? " marcador-estacion-grupo" : ""}" title="${n > 1 ? n + " estaciones meteorológicas" : "Estación meteorológica"}">` +
            `<i class="material-icons" aria-hidden="true">thermostat</i>${n > 1 ? `<b>${n}</b>` : ""}</span>`,
        iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14]
    });
    const fichaDeEstacion = (e) => {
        const clave = escaparHtml(reglasEstaciones().claveDe(e));
        const opcion = (accion, icono, texto) =>
            `<button type="button" class="ficha-equipo-opcion" data-estacion-accion="${accion}" data-estacion="${clave}"><i class="material-icons" aria-hidden="true">${icono}</i><span>${texto}</span></button>`;
        const ruta = reglasEstaciones().urlComoLlegar(e);
        const detalle = [nombreDeFuente(e), e.region].filter(Boolean).map(escaparHtml).join(" · ");
        return `<div class="ficha-equipo ficha-estacion ficha-estacion-${reglasEstaciones().fuenteDe(e)}">` +
            `<div class="ficha-equipo-cabecera">` +
            `<span class="ficha-equipo-pin"><i class="material-icons" aria-hidden="true">thermostat</i></span>` +
            `<div class="ficha-equipo-titulos"><b>${escaparHtml(e.name)}</b><small>${detalle}</small></div>` +
            `</div>` +
            `<div class="ficha-equipo-opciones">` +
            opcion("hoy", "today", "Parámetros del día") +
            opcion("historial", "equalizer", "Historial") +
            `</div>` +
            (ruta ? `<a class="ficha-equipo-ir" href="${ruta}" target="_blank" rel="noopener"><i class="material-icons" aria-hidden="true">directions</i><span>Cómo llegar</span><small>Google Maps</small></a>` : "") +
            `</div>`;
    };
    const fichaDeGrupo = (estaciones) => `<div class="ficha-equipo ficha-estacion">` +
        `<div class="ficha-equipo-cabecera"><span class="ficha-equipo-pin"><i class="material-icons" aria-hidden="true">thermostat</i></span>` +
        `<div class="ficha-equipo-titulos"><b>${estaciones.length} estaciones</b><small>Elige una</small></div></div>` +
        `<div class="ficha-estacion-lista">` + estaciones.map(e =>
            `<button type="button" class="ficha-equipo-opcion" data-estacion-accion="ver" data-estacion="${escaparHtml(reglasEstaciones().claveDe(e))}"><i class="material-icons" aria-hidden="true">place</i><span>${escaparHtml(e.name)} <small>${escaparHtml(nombreDeFuente(e))}</small></span></button>`).join("") +
        `</div></div>`;
    let estacionesDibujadas = {};   // clave -> marcador (para abrir su ficha desde un grupo)
    dibujarEstaciones = () => {
        if (!map || !capaEstaciones) return;
        let limites;
        try { limites = map.getBounds().pad(0.1); } catch (error) { return; }   // mapa aun sin vista
        capaEstaciones.clearLayers();
        estacionesDibujadas = {};
        const puntos = todasLasEstaciones()
            .filter(e => limites.contains([e.latitude, e.longitude]))
            .map(e => { const p = map.latLngToContainerPoint([e.latitude, e.longitude]); return { x: p.x, y: p.y, estacion: e }; });
        reglasEstaciones().agrupar(puntos, CELDA_ESTACIONES_PX).forEach(grupo => {
            const n = grupo.estaciones.length;
            const fuentes = new Set(grupo.estaciones.map(e => reglasEstaciones().fuenteDe(e)));
            const color = fuentes.size === 1 ? Array.from(fuentes)[0] : "varias";
            const centro = n === 1 ? [grupo.estaciones[0].latitude, grupo.estaciones[0].longitude] : map.containerPointToLatLng([grupo.x, grupo.y]);
            const marcador = L.marker(centro, { icon: iconoEstacion(n, color), keyboard: false, zIndexOffset: -100 });
            if (n === 1) {
                marcador.bindPopup(fichaDeEstacion(grupo.estaciones[0]));
                estacionesDibujadas[reglasEstaciones().claveDe(grupo.estaciones[0])] = marcador;
            } else {
                // grupo: acercar hasta separarlas; si ya no se puede acercar, lista para elegir
                const caja = L.latLngBounds(grupo.estaciones.map(e => [e.latitude, e.longitude]));
                marcador.on("click", () => {
                    if (map.getZoom() >= __modulo("satelite").ZOOM_NATIVO_BASE || caja.getNorthEast().equals(caja.getSouthWest())) {   // REQ-206
                        marcador.bindPopup(fichaDeGrupo(grupo.estaciones)).openPopup();
                    } else {
                        map.fitBounds(caja, { padding: [40, 40], maxZoom: __modulo("satelite").ZOOM_NATIVO_BASE });
                    }
                });
            }
            capaEstaciones.addLayer(marcador);
        });
    };
    // REQ-184: catalogo de las redes para la zona visible (por celdas, una sola vez cada una)
    let esperaCatalogo = null;
    const pedirCatalogoDeRedes = () => {
        if (!map || map.getZoom() < ZOOM_MINIMO_CATALOGO) return;
        let b;
        try { b = map.getBounds(); } catch (error) { return; }
        pedirCatalogoDeZona({ s: b.getSouth(), w: b.getWest(), n: b.getNorth(), e: b.getEast() }, 16);
    };
    // REQ-188: tambien para las estaciones cercanas de los ajustes del sistema; alTerminar tras cada celda
    const pedirCatalogoDeZona = (zona, maximo, alTerminar) => {
        // primero las celdas del centro de la zona; como maximo `maximo` por llamada (el resto, en la siguiente)
        const cLat = (zona.s + zona.n) / 2, cLng = (zona.w + zona.e) / 2;
        const distancia = c => Math.hypot((c.s + c.n) / 2 - cLat, (c.w + c.e) / 2 - cLng);
        reglasEstaciones().celdas(zona, CELDA_CATALOGO_GRADOS).filter(c => !celdasPedidas.has(c.clave))
            .sort((a, b) => distancia(a) - distancia(b)).slice(0, maximo).forEach(celda => {
            celdasPedidas.add(celda.clave);
            fetch(reglasEstaciones().urlDeCatalogo(METEO_URL, celda))
                .then(r => r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)))
                .then(datos => {
                    reglasEstaciones().desdeServidor(datos).forEach(e => estacionesDeRedes.set(reglasEstaciones().claveDe(e), e));
                    Object.keys((datos && datos.fuentes) || {}).forEach(f => {
                        if (datos.fuentes[f].error) console.warn("[estaciones] " + f + ": " + datos.fuentes[f].error);
                    });
                    dibujarEstaciones();
                    if (alTerminar) alTerminar();
                })
                .catch(error => {
                    celdasPedidas.delete(celda.clave);   // se reintenta al volver a mover el mapa
                    console.warn("[estaciones] no se pudo obtener el catalogo de las redes:", (error && error.message) || error);
                });
        });
    };
    // REQ-188: estaciones mas cercanas al sistema (todas las redes) para elegir en Ajustes
    $scope.estacionesCercanas = [];
    // al abrir Ajustes (menu o ficha del equipo, enlaces a #modalAdjust) se actualiza la lista
    document.addEventListener("click", (evento) => {
        const enlace = evento.target && evento.target.closest && evento.target.closest('[href="#modalAdjust"]');
        if (enlace) $scope.actualizarEstacionesCercanas();
    }, true);
    $scope.actualizarEstacionesCercanas = () => {
        const sistema = $scope.actualSystem;
        if (!sistema || sistema.type !== "Sensor") return;
        const punto = { latitude: sistema.latitude, longitude: sistema.longitude };
        const calcular = () => {
            const lista = reglasEstaciones().cercanas(todasLasEstaciones(), punto, 12, 150);
            // la estacion guardada siempre aparece, aunque su red aun no haya respondido
            if (sistema.stationKey && !lista.some(x => x.clave === sistema.stationKey) && sistema.station && sistema.station.id) {
                lista.unshift({ clave: sistema.stationKey, texto: (sistema.station.name || sistema.station.id) + " · guardada" });
            }
            $scope.estacionesCercanas = lista;
            $scope.$evalAsync();
        };
        calcular();
        const c = reglasEstaciones().coordenadasDe(punto);
        if (c) pedirCatalogoDeZona({ s: c.latitude - 1, n: c.latitude + 1, w: c.longitude - 1, e: c.longitude + 1 }, 4, calcular);
    };
    const iniciarCapaEstaciones = () => {
        capaEstaciones = L.layerGroup().addTo(map);
        map.on("moveend zoomend", () => {
            dibujarEstaciones();
            clearTimeout(esperaCatalogo);
            esperaCatalogo = setTimeout(pedirCatalogoDeRedes, 600);
        });
        // botones de la ficha (el popup es HTML fuera de AngularJS)
        map.on("popupopen", (evento) => {
            const contenedor = evento.popup && evento.popup.getElement && evento.popup.getElement();
            if (!contenedor) return;
            contenedor.querySelectorAll("[data-estacion-accion]").forEach(boton => {
                boton.onclick = () => {
                    const accion = boton.getAttribute("data-estacion-accion");
                    const clave = boton.getAttribute("data-estacion");
                    if (accion === "ver") {
                        const e = estacionPorClave(clave);
                        map.closePopup();
                        if (e) {
                            map.setView([e.latitude, e.longitude], Math.max(map.getZoom(), 15));
                            setTimeout(() => { if (estacionesDibujadas[clave]) estacionesDibujadas[clave].openPopup(); }, 350);
                        }
                        return;
                    }
                    map.closePopup();
                    $scope.$evalAsync(() => $scope.abrirEstacion(clave, accion));
                };
            });
        });
        dibujarEstaciones();
    };

    // Ventana de la estacion: "hoy" (parametros del dia) o "historial" (rango de fechas, tabla y grafica)
    $scope.estacionVista = null;
    let graficaEstacion = null;
    let consultaEstacion = 0;
    const consultarEstacion = (estacion, desde, hasta) => {
        const url = reglasEstaciones().urlDeDatos(METEO_URL, estacion, desde, hasta);
        return fetch(url, { cache: "no-store" })
            .then(r => r.json().catch(() => ({})).then(datos => {
                if (!r.ok) throw new Error((datos && datos.error) || (r.status === 502 ? "la red no respondió" : "HTTP " + r.status));
                return datos;
            }))
            .then(datos => ({ filas: reglasEstaciones().filasDeRespuesta(datos.filas), actual: datos.actual || null, nota: datos.nota || null }))
            .catch(error => {
                // "Failed to fetch": el navegador no pudo leer el servidor (sin red, o WS/meteo sin publicar)
                if (error instanceof TypeError) throw new Error("no se pudo conectar con el servidor de estaciones");
                throw error;
            });
    };
    $scope.abrirEstacion = (clave, modo) => {
        const estacion = estacionPorClave(clave);
        if (!estacion) return;
        const hoy = reglasEstaciones().fechaIso();
        $scope.estacionVista = {
            estacion, fuente: nombreDeFuente(estacion), modo: modo === "historial" ? "historial" : "hoy", hoy,
            // input type="date" de AngularJS 1.6 trabaja con Date (con texto daria ngModel:datefmt)
            desde: new Date(reglasEstaciones().diasAntes(new Date(), 7) + "T00:00:00"), hasta: new Date(hoy + "T00:00:00"),
            cargando: false, error: null, dia: null, actual: null, nota: null, parametros: [], filas: [],
            rutaUrl: reglasEstaciones().urlComoLlegar(estacion)
        };
        abrirModal("modalEstacion");
        $scope.verModoEstacion($scope.estacionVista.modo);
    };
    $scope.verModoEstacion = (modo) => {
        const vista = $scope.estacionVista;
        if (!vista) return;
        vista.modo = modo;
        if (modo === "hoy") cargarDiaEstacion(); else $scope.cargarHistorialEstacion();
    };
    const cargarDiaEstacion = () => {
        const vista = $scope.estacionVista;
        const turno = ++consultaEstacion;
        vista.cargando = true; vista.error = null;
        // ultima semana: hay redes que publican con dias de atraso; se muestra el ultimo dia con datos (con su fecha)
        consultarEstacion(vista.estacion, reglasEstaciones().diasAntes(new Date(), 7), vista.hoy).then(res => {
            if (turno !== consultaEstacion) return;
            $scope.$evalAsync(() => {
                vista.cargando = false;
                vista.dia = reglasEstaciones().ultimoDia(res.filas);
                vista.actual = res.actual;
                vista.nota = res.nota;
                vista.parametros = reglasEstaciones().parametros(vista.dia);
                if (!vista.dia && !vista.actual) vista.error = "La estación no tiene datos en la última semana.";
            });
        }).catch(error => {
            if (turno !== consultaEstacion) return;
            console.warn("[estaciones] no se pudo consultar " + reglasEstaciones().claveDe(vista.estacion) + ":", error);
            $scope.$evalAsync(() => { vista.cargando = false; vista.error = "No se pudieron obtener los datos de la estación (" + ((error && error.message) || "sin conexión") + ")."; });
        });
    };
    $scope.cargarHistorialEstacion = () => {
        const vista = $scope.estacionVista;
        if (!vista) return;
        const aIso = (v) => typeof v === "string" ? v : (v instanceof Date && !isNaN(v) ? reglasEstaciones().fechaIso(v) : "");
        const desde = aIso(vista.desde);
        const hasta = aIso(vista.hasta);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(desde || "") || !/^\d{4}-\d{2}-\d{2}$/.test(hasta || "") || desde > hasta) {
            vista.error = "Elige un rango de fechas válido.";
            return;
        }
        if ((new Date(hasta) - new Date(desde)) / 86400000 > 366) {
            vista.error = "El rango máximo es de un año.";
            return;
        }
        const turno = ++consultaEstacion;
        vista.cargando = true; vista.error = null;
        consultarEstacion(vista.estacion, desde, hasta).then(res => {
            if (turno !== consultaEstacion) return;
            $scope.$evalAsync(() => {
                vista.cargando = false;
                vista.nota = res.nota;
                vista.filas = res.filas.filter(f => !f.vacia || f.pret);
                if (!vista.filas.length) vista.error = "La estación no tiene datos en esas fechas.";
                $timeout(dibujarGraficaEstacion);
            });
        }).catch(error => {
            if (turno !== consultaEstacion) return;
            console.warn("[estaciones] no se pudo consultar el historial de " + reglasEstaciones().claveDe(vista.estacion) + ":", error);
            $scope.$evalAsync(() => { vista.cargando = false; vista.error = "No se pudo obtener el historial (" + ((error && error.message) || "sin conexión") + ")."; });
        });
    };
    $scope.humedadDeFila = (f) => (f.hmin !== null && f.hmax !== null) ? Math.round(f.hmin) + "–" + Math.round(f.hmax)
        : (f.hprom !== null ? String(Math.round(f.hprom)) : "—");
    const dibujarGraficaEstacion = () => {
        const lienzo = document.getElementById("graficaEstacion");
        const vista = $scope.estacionVista;
        if (graficaEstacion) { graficaEstacion.destroy(); graficaEstacion = null; }
        if (!lienzo || !vista || !vista.filas.length || typeof Chart === "undefined") return;
        const hay = (clave) => vista.filas.some(f => f[clave] !== null);
        const serie = (clave, etiqueta, color, eje) => ({ label: etiqueta, data: vista.filas.map(f => f[clave]), borderColor: color,
            backgroundColor: color, yAxisID: eje, tension: 0.3, pointRadius: 2, spanGaps: true });
        const series = [];
        if (hay("tmax")) series.push(serie("tmax", "T máx (°C)", "#e53935", "t"));
        if (hay("tprom")) series.push(serie("tprom", "T prom (°C)", "#fb8c00", "t"));
        if (hay("tmin")) series.push(serie("tmin", "T mín (°C)", "#1e88e5", "t"));
        series.push(Object.assign(serie("pret", "Lluvia (mm)", "#26a69a", "mm"), { type: "bar" }));
        graficaEstacion = new Chart(lienzo, {
            type: "line",
            data: { labels: vista.filas.map(f => f.fecha.slice(5)), datasets: series },
            options: {
                responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
                scales: { t: { position: "left", title: { display: true, text: "°C" } },
                    mm: { position: "right", beginAtZero: true, grid: { drawOnChartArea: false }, title: { display: true, text: "mm" } } },
                plugins: { legend: { position: "bottom" } }
            }
        });
    };

    // REQ-052: leyenda de colores de humedad de las parcelas sombreadas.
    const leyendaHumedad = () => {
        const control = L.control({ position: "bottomleft" });
        control.onAdd = () => {
            const div = L.DomUtil.create("div", "mapa-leyenda-humedad");
            // REQ-072: el color de la parcela es una estimacion a partir del sensor (punto).
            div.innerHTML = '<b>Humedad del suelo</b><small class="leyenda-nota">estimada con el sensor</small>' +
                __modulo("humedad").leyenda().map(e => `<span><i style="background:${e.color}"></i>${e.texto}</span>`).join("") +
                '<span><img class="leyenda-icono" src="./assets/images/marcador_sensor_verde.png" alt="">Sensor (color de su lectura)</span>' +
                '<span><i class="leyenda-rayas"></i>Lectura de más de 24 h</span>';
            L.DomEvent.disableClickPropagation(div);
            return div;
        };
        control.addTo(map);
    };

    // REQ-052: texto seguro para tooltips del mapa (nombres escritos por el usuario).
    const escaparHtml = (texto) => String(texto == null ? "" : texto)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

    // REQ-052/064: relleno = humedad del suelo; borde = estado del riego (gris apagado, amarillo sin
    // confirmar, verde encendido confirmado). `riego` es el estado de logic/panel.js o true/false.
    const BORDES_PARCELA = { apagado: "#bdbdbd", pendiente: "#ffd600", encendido: "#00e676" };
    const estiloParcela = (estado, riego) => {
        const clave = riego === true ? "encendido" : (riego === false || !riego ? "apagado" : riego);
        return {
            color: BORDES_PARCELA[clave] || BORDES_PARCELA.apagado,
            weight: clave === "apagado" ? 2 : 4,
            dashArray: clave === "pendiente" ? "8 6" : null,
            fillColor: estado.color,
            fillOpacity: 0.35      // REQ-072: estimacion (antes 0.45); el dato exacto es el punto del sensor
        };
    };

    const textoHumedad = (estado) => estado.valor === null
        ? "Humedad: sin dato"
        : `Humedad: <b>${estado.texto}</b> (${estado.valor}${estado.unidad})`;

    // REQ-052: tocar una parcela abre "Editar parcela".
    const abrirEdicionDeParcela = (idx) => {
        $scope.$evalAsync(() => {
            $scope.setEditPlanEstacionario(idx);
            abrirModal("modalEditRiegoEstacionario");
        });
    };

    // REQ-072: rayas grises (patron SVG) sobre el color de una parcela cuya lectura tiene mas de 24 h:
    // se ve que es vieja y tambien que fue lo ultimo que se midio.
    const asegurarPatronRayas = (capa) => {
        const svg = capa && capa._renderer && capa._renderer._container;
        if (!svg || svg.querySelector("#rayas-lectura-vieja")) return;
        const ns = "http://www.w3.org/2000/svg";
        let defs = svg.querySelector("defs");
        if (!defs) defs = svg.insertBefore(document.createElementNS(ns, "defs"), svg.firstChild);
        const patron = document.createElementNS(ns, "pattern");
        patron.setAttribute("id", "rayas-lectura-vieja");
        patron.setAttribute("patternUnits", "userSpaceOnUse");
        patron.setAttribute("width", "10");
        patron.setAttribute("height", "10");
        patron.setAttribute("patternTransform", "rotate(45)");
        const raya = document.createElementNS(ns, "rect");
        raya.setAttribute("width", "4");
        raya.setAttribute("height", "10");
        raya.setAttribute("fill", "#616161");
        raya.setAttribute("fill-opacity", "0.75");
        patron.appendChild(raya);
        defs.appendChild(patron);
    };

    /** Pone, mueve o quita las rayas de lectura vieja sobre un area. */
    const rayasDeLecturaVieja = (clave, area, vieja) => {
        if (!vieja) {
            if (poligons[clave]) { map.removeLayer(poligons[clave]); delete poligons[clave]; }
            return;
        }
        if (poligons[clave]) {
            poligons[clave].setLatLngs(area);
            poligons[clave].bringToFront();   // la parcela se redibuja con cada dato: las rayas quedan encima
            return;
        }
        poligons[clave] = L.polygon(area, { stroke: false, fillColor: "url(#rayas-lectura-vieja)", fillOpacity: 1, interactive: false });
        map.addLayer(poligons[clave]);
        asegurarPatronRayas(poligons[clave]);
    };

    // REQ-098: sobre cada sensor, su temperatura y la etiqueta de humedad, flotando (sin recuadro, siempre visibles).
    // REQ-187: según lo que mide el sensor (presión, caudal, ambiente o humedad del suelo), ver humedad.etiquetaFlotante
    const etiquetaFlotanteDeSensor = (campo, sensor, indice) => {
        const valores = __modulo("humedad").valoresDeSensor(campo, indice);
        const e = __modulo("humedad").etiquetaFlotante(sensor, valores, campo.tempUnit === "C",
            (s, ms) => __modulo("medidor").escalaHumedadSuelo(s, ms));
        return (e.principal ? `<span class="etiqueta-sensor-temp">${escaparHtml(e.principal)}</span>` : "") +
            `<span class="etiqueta-sensor-zona">${escaparHtml(e.secundario)}</span>`;
    };

    const ponerEtiquetaFlotante = (marcador, html) => {
        if (marcador._dtaEtiqueta === html) return;
        if (marcador.getTooltip()) marcador.setTooltipContent(html);
        else marcador.bindTooltip(html, { permanent: true, direction: "top", offset: [0, -24], opacity: 1, interactive: false, className: "etiqueta-sensor" });
        marcador._dtaEtiqueta = html;
    };

    // REQ-073: marcador del sensor segun su lectura: rojo seco, verde adecuado, azul saturado; sin dato, el de siempre.
    const ICONOS_SENSOR = {
        seco: "./assets/images/marcador_sensor_rojo.png",
        adecuado: "./assets/images/marcador_sensor_verde.png",
        saturado: "./assets/images/marcador_sensor_azul.png"
    };
    const iconosDeSensor = {};
    const iconoDeSensor = (estado) => {
        const url = ICONOS_SENSOR[estado] || "./assets/images/marcador_sensor.png";
        if (!iconosDeSensor[url]) {
            iconosDeSensor[url] = L.icon({
                iconUrl: url, iconSize: [20, 20], iconAnchor: [10, 20], popupAnchor: [0, -20]
            });
        }
        return iconosDeSensor[url];
    };

    /** Antiguedad de la lectura de una red de sensores (log.date). */
    const antiguedadDeRed = (red) => __modulo("estado").antiguedadDeLectura(red && red.log && red.log.date);

    const textoLecturaVieja = (antiguedad) => antiguedad.vieja
        ? `<br><span class="texto-lectura-vieja">Última lectura ${__modulo("estado").textoAntiguedad(antiguedad.horas)}</span>` : "";

    // REQ-052/067: abre "Editar sensor" (ahora al tocar el marcador del sensor).
    const abrirEdicionDeSensor = (sensor) => {
        $scope.$evalAsync(() => {
            $scope.editSensor(sensor);
            abrirModal("modalEditSensor");
        });
    };

    // Sensor con los datos actuales (el objeto del sistema se reemplaza con cada actualizacion).
    const sensorVivoPorId = (claveSistema, id) => {
        const sistema = ($scope.actualSystem && $scope.actualSystem.key === claveSistema)
            ? $scope.actualSystem : ($scope.systems && $scope.systems[claveSistema]);
        if (!sistema || !sistema.sensors) return null;
        const total = parseInt(sistema.sensors.sensorNumber) || 0;
        for (let i = 0; i < total; i++) {
            const s = sistema.sensors["S" + i];
            if (s && s.id === id) return s;
        }
        return null;
    };
    const sensorVivo = (claveSistema, indice) => {
        const sistema = ($scope.actualSystem && $scope.actualSystem.key === claveSistema)
            ? $scope.actualSystem : ($scope.systems && $scope.systems[claveSistema]);
        return sistema && sistema.sensors ? sistema.sensors["S" + indice] : null;
    };

    // Ficha con los datos del sensor (la que antes salia en el marcador) y sus botones de grafica.
    const fichaDeSensor = (campo, sensor, indice) => {
        const contenido = document.createElement("div");
        contenido.style.width = "240px";
        contenido.innerHTML = getSensorText(campo, sensor, indice);
        return contenido;
    };

    // REQ-052/067: areas (poligonos) de los sensores de una red, sombreadas por su humedad. Tocar el area
    // muestra los datos del sensor. Si el area ya esta dibujada se actualiza en su sitio, para que una ficha
    // abierta no se cierre cada vez que llegan datos nuevos.
    const dibujarAreasDeSensores = (campo) => {
        if (!map || campo.type != "Sensor" || !campo.sensors) return;
        const geo = __modulo("geo");
        const humedad = __modulo("humedad");
        const antiguedad = antiguedadDeRed(campo);
        const sensores = humedad.sensoresDeRed(campo).map(x => Object.assign({}, x, {
            punto: geo.punto(x.sensor.latitude, x.sensor.longitude)
        }));
        sensores.forEach(({ indice, clave, sensor, punto }) => {
            const capa = campo.key + clave;
            const estado = humedad.estadoEnRed(campo, indice);

            // REQ-073: el marcador del sensor toma el color de su lectura (el dato exacto, en su punto).
            if (marker[sensor.id]) {
                marker[sensor.id].setIcon(iconoDeSensor(estado.estado));
                ponerEtiquetaFlotante(marker[sensor.id], etiquetaFlotanteDeSensor(campo, sensor, indice));
            }

            let area = geo.normalizarPoligono(sensor.poligon);
            // REQ-072: si otros sensores estan dentro de esta parcela, cada uno sombrea la zona mas cercana a el.
            if (punto && geo.esPoligonoValido(area)) {
                const otros = sensores.filter(o => o.indice !== indice && o.punto && geo.puntoEnPoligono([o.punto.lat, o.punto.lng], area))
                    .map(o => [o.punto.lat, o.punto.lng]);
                if (otros.length) area = geo.recortarPorCercania(area, [punto.lat, punto.lng], otros);
            }
            if (!geo.esPoligonoValido(area)) {
                ["", "-rayas"].forEach(sufijo => {
                    if (poligons[capa + sufijo]) { map.removeLayer(poligons[capa + sufijo]); delete poligons[capa + sufijo]; }
                });
                return;
            }
            const vieja = antiguedad.vieja && estado.valor !== null;
            const etiqueta = `<b>${escaparHtml(sensor.alias || "Sensor " + (indice + 1))}</b><br>${textoHumedad(estado)}` +
                (vieja ? textoLecturaVieja(antiguedad) : "") + `<br><small>Toca para ver los datos</small>`;
            if (poligons[capa]) {
                poligons[capa].setLatLngs(area);
                poligons[capa].setStyle(estiloParcela(estado, false));
                poligons[capa].setTooltipContent(etiqueta);
                if (poligons[capa].isPopupOpen()) {
                    poligons[capa].setPopupContent(fichaDeSensor(campo, sensor, indice));
                    setTimeout(() => bindSensorPopupActions(indice), 0);
                }
            } else {
                poligons[capa] = L.polygon(area, estiloParcela(estado, false));
                poligons[capa].bindTooltip(etiqueta, { sticky: true, direction: "top", className: "parcela-tooltip" });
                poligons[capa].bindPopup(() => fichaDeSensor(campo, sensorVivo(campo.key, indice) || sensor, indice));
                poligons[capa].on("popupopen", () => setTimeout(() => bindSensorPopupActions(indice), 0));
                map.addLayer(poligons[capa]);
                poligons[capa].bringToBack();
            }
            rayasDeLecturaVieja(capa + "-rayas", area, vieja);
        });
    };

    rosanautica = () => {
        let north = L.control({ position: "topright" });
        north.onAdd = function (map) {
            var div = L.DomUtil.create("div", "info legend");
            div.innerHTML = '<img src="./assets/images/rosa-nautica.png" style="width: 45px;" alt="norte">';
            return div;
        }
        north.addTo(map);
        // north.addTo(map2);
    }

    // ===================== REQ-206: zoom mas alla del ultimo nivel de imagen =====================
    let capaBase = null, avisoAmpliado = null;
    const nivelesPorZona = {};   // tesela de nivel 12 -> ultimo nivel con imagen de Esri (se pregunta una vez)
    const pintarAmpliacion = () => {
        if (!map || !capaBase || !avisoAmpliado) return;
        const factor = __modulo("satelite").factorAmpliacion(map.getZoom(), capaBase.options.maxNativeZoom);
        const div = avisoAmpliado.getContainer();
        if (!div) return;
        div.style.display = factor > 1 ? "" : "none";
        div.textContent = "Imagen ampliada ×" + factor + " · sin más detalle";
    };
    const revisarNitidez = () => {
        if (!map || !capaBase) return;
        const sat = __modulo("satelite");
        const c = map.getCenter();
        const zona = sat.teselaDe(c.lat, c.lng, 12);
        const clave = zona.x + "," + zona.y;
        const aplicar = (nivel) => {
            if (capaBase.options.maxNativeZoom !== nivel) { capaBase.options.maxNativeZoom = nivel; capaBase.redraw(); }
            pintarAmpliacion();
        };
        if (nivelesPorZona[clave] !== undefined) { if (nivelesPorZona[clave] !== null) aplicar(nivelesPorZona[clave]); else pintarAmpliacion(); return; }
        if (map.getZoom() < sat.ZOOM_NATIVO_BASE) { pintarAmpliacion(); return; }   // solo se pregunta al acercarse
        nivelesPorZona[clave] = null;   // en curso
        const niveles = [];
        for (let z = sat.ZOOM_NATIVO_BASE + 1; z <= sat.ZOOM_NATIVO_TOPE; z += 1) niveles.push(z);
        Promise.all(niveles.map(z => fetch(sat.urlDisponibilidadEsri(c.lat, c.lng, z)).then(r => r.json()).then(sat.hayImagenEsri).catch(() => null)))
            .then(resultados => {
                const disponibles = {};
                niveles.forEach((z, i) => { disponibles[z] = resultados[i]; });
                nivelesPorZona[clave] = sat.nivelNativo(disponibles);
                aplicar(nivelesPorZona[clave]);
            });
    };
    const iniciarNitidez = () => {
        avisoAmpliado = L.control({ position: "bottomleft" });
        avisoAmpliado.onAdd = () => {
            const div = L.DomUtil.create("div", "mapa-aviso-ampliado");
            div.setAttribute("role", "status");
            div.style.display = "none";
            return div;
        };
        avisoAmpliado.addTo(map);
        map.on("zoomend moveend", revisarNitidez);
    };

    addLayers = () => {
        // REQ-206: antes sin maxZoom (Leaflet lo dejaba en 18: no se podia acercar mas). Ahora hasta el nivel 21: Esri
        // da imagen hasta su ultimo nivel en la zona (18, o 19-20 donde lo tiene) y pasado ese nivel Leaflet AMPLIA la
        // ultima imagen (maxNativeZoom), con las parcelas y sensores alineados.
        const sat = __modulo("satelite");
        let Satelite = L.tileLayer(sat.ESRI_IMAGERY + '/tile/{z}/{y}/{x}', {
            maxZoom: sat.ZOOM_MAXIMO,
            maxNativeZoom: sat.ZOOM_NATIVO_BASE,
            attribution: 'Tiles &copy; Esri &mdash; Source: Esri, i-cubed, USDA, USGS, AEX, GeoEye, Getmapping, Aerogrid, IGN, IGP, UPR-EGP, and the GIS User Community'
        }).addTo(map);
        capaBase = Satelite;
        map.setMaxZoom(sat.ZOOM_MAXIMO);
        iniciarNitidez();

        // let Calles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        //     attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        // });

        // let Calles_Terreno = L.tileLayer('https://stamen-tiles-{s}.a.ssl.fastly.net/terrain/{z}/{x}/{y}{r}.{ext}', {
        //     attribution: 'Map tiles by <a href="http://stamen.com">Stamen Design</a>, <a href="http://creativecommons.org/licenses/by/3.0">CC BY 3.0</a> &mdash; Map data &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        //     subdomains: 'abcd',
        //     minZoom: 0,
        //     maxZoom: 15,
        //     ext: 'png'
        // });

        // let Geologico = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/NatGeo_World_Map/MapServer/tile/{z}/{y}/{x}', {
        //     attribution: 'Tiles &copy; Esri &mdash; National Geographic, Esri, DeLorme, NAVTEQ, UNEP-WCMC, USGS, NASA, ESA, METI, NRCAN, GEBCO, NOAA, iPC',
        //     maxZoom: 16
        // });

        // let Flubial = L.tileLayer('http://t{s}.freemap.sk/T/{z}/{x}/{y}.jpeg', {
        //     minZoom: 8,
        //     maxZoom: 16,
        //     subdomains: '1234',
        //     bounds: [
        //         [47.204642, 15.996093],
        //         [49.830896, 22.576904]
        //     ],
        //     attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, vizualization CC-By-SA 2.0 <a href="http://freemap.sk">Freemap.sk</a>'
        // });

        let baseLayers = {
            // "Calles  ": Calles,
            // "Calles y terreno": Calles_Terreno,
            "Satélite": Satelite,
            // "Geológico": Geologico,
            // "Flubial": Flubial
        }

        // L.control.layers(baseLayers).addTo(map);

    }

    // REQ-117: al entrar a un equipo (o volver a su vista de mapa) el mapa se encuadra en su zona: sensores y parcelas,
    // parcelas del estacionario o circulo del pivote. Antes se centraba con el mapa aun oculto (0x0) y, al hacerse
    // visible, Leaflet recalculaba el tamaño sin desplazar: el equipo quedaba en la esquina o fuera de la vista.
    // Si el mapa esta oculto, se deja pendiente y se encuadra cuando el contenedor ya tiene tamaño.
    // (encuadrePendiente / ultimoEncuadre: declarados junto a showWindow)
    const encuadrarEnEquipo = (system) => {
        if (!map || !system) return;
        const contenedor = map.getContainer();
        if (!contenedor.offsetWidth || !contenedor.offsetHeight) { encuadrePendiente = system.key; return; }
        encuadrePendiente = null;
        ultimoEncuadre = system.key;
        map.invalidateSize({ pan: false });
        const caja = __modulo("geo").limitesDeEquipo(($scope.systems && $scope.systems[system.key]) || system);
        if (!caja) return;
        if (caja.sur === caja.norte && caja.oeste === caja.este) map.setView([caja.sur, caja.oeste], 16);
        else map.fitBounds([[caja.sur, caja.oeste], [caja.norte, caja.este]], { padding: [40, 40], maxZoom: 17 });
    };
    const encuadrarSiPendiente = () => {
        const actual = $scope.actualSystem;
        if (encuadrePendiente && actual && actual.key === encuadrePendiente) encuadrarEnEquipo(actual);
    };
    // Pedir el encuadre (al entrar al equipo o al volver a la vista de mapa): ahora si se ve, o al mostrarse.
    const pedirEncuadre = (system) => {
        if (!system) return;
        encuadrePendiente = system.key;
        $timeout(encuadrarSiPendiente, 0);
    };

    const initializeSystemMap = (system) => {
        // REQ-176: antes comparaba con el texto "NaN" (NaN != "NaN" es verdadero) y Leaflet fallaba sin coordenadas
        if (system && __modulo("equipos").tieneUbicacion(system)) {
            // REQ-117: solo al entrar a otro equipo (los ajustes que llegan del mismo equipo no mueven el mapa)
            if (ultimoEncuadre !== system.key) {
                map.setView([system.latitude, system.longitude], 16);
                pedirEncuadre(system);
            }
            volverAMostrarMapa();   // REQ-110: por si el contenedor acaba de hacerse visible
            //geoLocation(system.key);
            addMarker(system);
            addShape(system);
        }
    }

    // REQ-088: marcador de equipo = pin del color de su estado con el icono del tipo, borde blanco y su nombre
    // (antes el logo de 50 px). Solo se cambia el icono cuando cambia su aspecto.
    const crearIconoDeEquipo = (html) => L.divIcon({
        className: "marcador-equipo-icono", html: html, iconSize: [34, 40], iconAnchor: [17, 39], popupAnchor: [0, -36]
    });

    const htmlDeEquipo = (campo) => {
        const panel = __modulo("panel");
        const vieja = campo.type == "Sensor" ? antiguedadDeRed(campo).vieja : false;
        return panel.htmlMarcadorEquipo(campo, panel.estadoDeEquipo(campo, vieja));
    };

    const actualizarIconoDeEquipo = (campo) => {
        const m = marker[campo.key];
        if (!m) return;
        const html = htmlDeEquipo(campo);
        if (m._dtaHtml === html) return;
        m._dtaHtml = html;
        m.setIcon(crearIconoDeEquipo(html));
        marcarEquipoSeleccionado();   // REQ-189: setIcon crea un elemento nuevo
    };

    // REQ-189: el equipo seleccionado emite una onda suave en el mapa (clase en el elemento de su marcador)
    const marcarEquipoSeleccionado = () => {
        const actual = $scope.actualSystem && $scope.actualSystem.key;
        Object.keys($scope.systems || {}).forEach(clave => {
            const m = marker[clave];
            const el = m && typeof m.getElement === "function" ? m.getElement() : null;
            if (el) el.classList.toggle("marcador-equipo-seleccionado", clave === actual);
        });
    };

    const addMarker = (campo) => {
        let coord = [campo.latitude, campo.longitude];

        if (marker[campo.key]) {
            marker[campo.key].setLatLng(coord);
            actualizarIconoDeEquipo(campo);
            marker[campo.key].setPopupContent(getMarkerText(campo));
            quitarSensoresQueYaNoEstan(campo);    // REQ-178: un sensor eliminado deja el mapa sin recargar
            agregarMarcadoresDeSensores(campo);   // REQ-176: un sensor recien agregado aparece sin recargar
            refreshSensorMapContent(campo);
            dibujarAreasDeSensores(campo);
            return;
        }

        const html = htmlDeEquipo(campo);
        marker[campo.key] = L.marker(coord, { icon: crearIconoDeEquipo(html) });
        marker[campo.key]._dtaHtml = html;
        map.addLayer(marker[campo.key]);
        // REQ-176: el menu del equipo (Historial, Sensores, Usuarios, Ajustes) se asigna ANTES de los sensores: si algo
        // fallaba al recorrerlos (p. ej. una red nueva sin "sensors"), el icono quedaba sin menu.
        marker[campo.key].bindPopup(getMarkerText(campo));
        marcarEquipoSeleccionado();   // REQ-189
        agregarMarcadoresDeSensores(campo);
        dibujarAreasDeSensores(campo);
    };

    // Marcadores de los sensores de una red que aun no estan en el mapa (REQ-067: tocar abre "Editar sensor")
    const agregarMarcadoresDeSensores = (campo) => {
        if (campo.type != "Sensor" || !campo.sensors) return;
        const total = parseInt(campo.sensors.sensorNumber) || 0;
        for (let i = 0; i < total; i++) {
            const sensor = campo.sensors["S" + i];
            if (!sensor || !sensor.id || marker[sensor.id] || !__modulo("equipos").tieneUbicacion(sensor)) continue;
            greenIcon = getMarkerIcon(campo.type);
            marker[sensor.id] = L.marker([Number(sensor.latitude), Number(sensor.longitude)], { icon: greenIcon });
            marker[sensor.id]._dtaRed = campo.key;   // REQ-178: para quitarlo si se elimina el sensor
            map.addLayer(marker[sensor.id]);
            // Se busca el sensor vivo al tocar, porque los datos del sistema se reemplazan con cada actualizacion.
            // REQ-178: por su Id (al eliminar un sensor los demas cambian de posicion S0, S1...)
            const id = sensor.id;
            marker[id].on("click", () => {
                const vivo = sensorVivoPorId(campo.key, id) || sensor;
                abrirEdicionDeSensor(vivo);
            });
        }
    };

    // REQ-178: quita del mapa los marcadores y parcelas de sensores que ya no estan en la red (eliminados)
    const quitarSensoresQueYaNoEstan = (campo) => {
        if (!map || !campo || campo.type != "Sensor") return;
        const total = campo.sensors ? (parseInt(campo.sensors.sensorNumber) || 0) : 0;
        const vigentes = {};
        for (let i = 0; i < total; i++) {
            const sensor = campo.sensors["S" + i];
            if (sensor && sensor.id) vigentes[sensor.id] = true;
        }
        Object.keys(marker).forEach(id => {
            const m = marker[id];
            if (m && m._dtaRed === campo.key && !vigentes[id]) {
                map.removeLayer(m);
                delete marker[id];
            }
        });
        Object.keys(poligons).forEach(capa => {
            if (capa.indexOf(campo.key + "S") !== 0) return;
            const resto = /^S(\d+)(-rayas)?$/.exec(capa.slice(campo.key.length));
            if (resto && parseInt(resto[1], 10) >= total) {
                map.removeLayer(poligons[capa]);
                delete poligons[capa];
            }
        });
    };

    const refreshSensorMapContent = (campo) => {
        if (campo.type != "Sensor" || !campo.sensors) return;

        for (let i = 0; i < campo.sensors.sensorNumber; i++) {
            const sensor = campo.sensors["S" + i];
            if (!sensor || !marker[sensor.id]) continue;

            const sensorMarker = marker[sensor.id];
            if (sensor.latitude && sensor.longitude) {
                sensorMarker.setLatLng([sensor.latitude, sensor.longitude]);
            }


        }
    };

    const bindSensorPopupActions = (index) => {
        ["Home", "Ms", "T", "Hr", "Hf", "Indicaciones"].forEach(action => {
            const button = document.getElementById(`btn${action}${index}`);
            if (button) button.onclick = () => showPopupChart(action, index);
        });
    };

    const getMarkerIcon = (deviceType) => {
        let icon = "./assets/images/marcador.png";
        switch (deviceType) {
            case "PC":
                icon = "./assets/images/marcador.png";
                break;
            case "PL":
                icon = "./assets/images/marcador.png";
                break;
            case "Sensor":
                icon = "./assets/images/marcador_sensor.png";
                return L.icon({
                    iconUrl: icon,
                    shadowUrl: '',
                    iconSize: [20, 20],       // tamaño del icono
                    shadowSize: [20, 20],     // opcional, ajusta si usas sombra
                    iconAnchor: [10, 20],     // punto del icono que corresponde a la ubicación
                    shadowAnchor: [10, 20],   // ajusta si usas sombra
                    popupAnchor: [0, -20]     // punto desde el cual se abre el popup
                });
        }
        return L.icon({
            iconUrl: icon,
            shadowUrl: '',
            iconSize: [50, 50],       // tamaño del icono
            shadowSize: [50, 50],     // opcional, ajusta si usas sombra
            iconAnchor: [25, 50],     // punto del icono que corresponde a la ubicación
            shadowAnchor: [25, 50],   // ajusta si usas sombra
            popupAnchor: [0, -50]     // punto desde el cual se abre el popup
        });
    }

    // REQ-100: menu del equipo (ficha al tocar su marcador) con el estilo nuevo: cabecera con el pin del equipo (color del
    // estado, icono del tipo), nombre y estado; cuatro opciones alineadas (Historial, Sensores/Planes, Usuarios, Ajustes) y
    // "Como llegar" al pie (antes "Ir" era una opcion mas). HTML fijo: las opciones abren los modales con modal-trigger.
    const NOMBRES_DE_EQUIPO = { PC: "Pivote central", PL: "Pivote lineal", Pozo: "Pozo", Pump: "Pozo", Sensor: "Red de sensores", Estacionario: "Estacionario", Nevera: "Nevera", Invernadero: "Invernadero" };
    const ICONOS_DE_EQUIPO = { PC: "fa-dot-circle-o", PL: "fa-arrows-h", Pozo: "fa-tint", Pump: "fa-tint", Sensor: "fa-wifi", Estacionario: "fa-th", Nevera: "fa-snowflake-o", Invernadero: "fa-leaf" };

    const getMarkerText = (campo) => {
        const lat = Number(campo.latitude), lng = Number(campo.longitude);
        const rutaUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(5)},${lng.toFixed(5)}&travelmode=driving`;
        const panel = __modulo("panel");
        const estado = panel.estadoDeEquipo(campo, campo.type == "Sensor" ? antiguedadDeRed(campo).vieja : false);
        const tipo = NOMBRES_DE_EQUIPO[campo.type] || "Equipo";
        const opcion = (modal, icono, texto) =>
            `<a class="ficha-equipo-opcion modal-trigger" href="#${modal}" role="button"><i class="material-icons" aria-hidden="true">${icono}</i><span>${texto}</span></a>`;
        return `<div class="ficha-equipo" style="--estado:${estado.color}">` +
            `<div class="ficha-equipo-cabecera">` +
            `<span class="ficha-equipo-pin${estado.estado === "pendiente" ? " ficha-equipo-claro" : ""}"><i class="fa ${ICONOS_DE_EQUIPO[campo.type] || "fa-map-marker"}" aria-hidden="true"></i></span>` +
            `<div class="ficha-equipo-titulos"><b>${escaparHtml(campo.name || "Equipo")}</b><small>${escaparHtml(tipo)} · ${escaparHtml(estado.texto)}</small></div>` +
            `</div>` +
            `<div class="ficha-equipo-opciones">` +
            opcion("modalHistorial", "equalizer", "Historial") +
            opcion("modalConfig", "format_list_bulleted", campo.type == "Sensor" ? "Sensores" : "Planes") +
            opcion("modalUsuarios", "group", "Usuarios") +
            opcion("modalAdjust", "settings", "Ajustes") +
            `</div>` +
            (Number.isFinite(lat) && Number.isFinite(lng)
                ? `<a class="ficha-equipo-ir" href="${rutaUrl}" target="_blank" rel="noopener"><i class="material-icons" aria-hidden="true">directions</i><span>Cómo llegar</span><small>Google Maps</small></a>`
                : "") +
            `</div>`;
    }

    const setSensorList = (campo) => {
    }

    const getSensorText = (campo, sensor, idx) => {
        const drivingUrl = `https://www.google.com/maps/dir/?api=1&origin=Current+Location&destination=${sensor.latitude},${sensor.longitude}&travelmode=driving`;
        const walkingUrl = `https://www.google.com/maps/dir/?api=1&origin=Current+Location&destination=${sensor.latitude},${sensor.longitude}&travelmode=walking`;

        let data = campo.log ? JSON.parse(campo.log.dataRaw) : [];
        let text = ``;
        text += `<div style="padding: 5px 10px;">`;
        text += `    <div class="row" style="margin-bottom: 5px;">`;
        text += `        <div class="col s12">`;
        text += `            <i class="material-icons">place</i>`;
        text += `            <b><span style="font-size: 1.4em;">${ sensor.alias ? sensor.alias : sensor.id }</span></b>`;
        text += `        </div>`;
        text += `    </div>`;
        text += `    <div id="showPopupGraphics" style="display:none;">`;
        text += `       <div class="row" style="margin-bottom: 5px;">`;
        text += `           <div class="col s12" style="border-bottom: 1px solid #ccc;">`;
        text += `               <b><span style="font-size: 1.2em; color: gray;">Gráficas</span></b>`;
        text += `           </div>`;
        text += `           <div class="col s12" style="height: 250px !important;">`;
        text += `               <canvas id="myChart${idx}"></canvas>`;
        text += `           </div>`;
        text += `       </div>`;
        text += `    </div>`;

        // Suelo

        text += `    <div id="showPopupSueloClima" style="display: block;">`;
        text += `       <div class="row" style="margin-bottom: 5px; border-bottom: 1px solid #ccc;">`;
        text += `           <div class="col s12">`;
        text += `               <b><span style="font-size: 1.2em; color: gray;">Suelo</span></b>`;
        text += `           </div>`;
        text += `       </div>`;
        // REQ-071: fila flex para centrar el icono en vertical respecto a la etiqueta y la barra.
        text += `       <div class="row medidor-fila" style="margin-bottom: 5px; padding: 10px; border-radius: 3px; background-color: #f5f5f5;">`;
        text += `           <div class="col s2 medidor-icono"><img src="./assets/images/Hr.png" alt="Humedad del suelo" style="width: 30px;"></div>`;
        // REQ-068: barra 0..100 % (WM: 240 cb = 0 %, 0 cb = 100 %), degradado rojo-verde-azul, umbrales y medicion.
        const medidorSuelo = __modulo("medidor").escalaHumedadSuelo(sensor, data[idx * 8]);
        // REQ-069/070: zona y valor en una linea y, justo debajo, la barra de todo el ancho; misma altura que antes.
        text += `           <div class="col s10 medidor-bloque">`;
        text += `              <div class="medidor-cabecera"><span class="medidor-etiqueta">${escaparHtml(medidorSuelo.etiqueta)}</span>` +
            `<b class="medidor-valor medidor-${medidorSuelo.nivel}">${medidorSuelo.valorTexto}</b></div>`;
        text += __modulo("medidor").htmlMedidor(medidorSuelo);
        text += `           </div>`;
        text += `       </div>`;

        // Clima
        
        text += `       <div class="row" style="margin-bottom: 5px; border-bottom: 1px solid #ccc;">`;
        text += `           <div class="col s12">`;
        text += `               <b><span style="font-size: 1.2em; color: gray;">Clima</span></b>`;
        text += `           </div>`;
        text += `       </div>`;
        text += `       <div class="row medidor-fila" style="margin-bottom: 5px; padding: 10px; border-radius: 6px; background-color: #f5f5f5;">`;
        text += `           <div class="col s2 medidor-icono"><img src="./assets/images/termometro.png" alt="Temperatura" style="width: 30px;"></div>`;
        // REQ-068: barra -50..+125 °C, degradado azul-rojo, umbrales y medicion, en la unidad del sistema.
        const medidorTemperatura = __modulo("medidor").escalaTemperatura(data[idx * 8 + 4], sensor, campo.tempUnit);
        text += `           <div class="col s10 medidor-bloque">`;
        text += `              <div class="medidor-cabecera"><span class="medidor-etiqueta">${escaparHtml(medidorTemperatura.etiqueta)}</span>` +
            `<b class="medidor-valor medidor-${medidorTemperatura.nivel}">${medidorTemperatura.valorTexto}</b></div>`;
        text += __modulo("medidor").htmlMedidor(medidorTemperatura);
        text += `           </div>`;
        text += `       </div>`;
        text += `       <div class="row" style="margin-bottom: 5px; padding: 10px; border-radius: 6px; background-color: #f5f5f5;">`;
        text += `           <div class="col s2"><img src="./assets/images/agua.png" alt="Termometro" style="width: 25px;"></div>`;
        text += `           <div class="col s7">`;
        text += `              <div style="margin-top: 5px;">Humedad (%)</div>`;
        text += `           </div>`;
        text += `           <div class="col s3" style="text-align: right; padding-top: 2px; font-size: 1.5em;"><b>${data[idx * 8 + 1] !== "NaN" ? parseFloat(data[idx * 8 + 1]).toFixed(0) : "--"}</b></div>`;
        text += `       </div>`;
        text += `    </div>`;

        // Cultivo

        text += `    <div id="showPupupCultivo" style="display: none;">`;
        text += `       <div class="row" style="margin-bottom: 5px; border-bottom: 1px solid #ccc;">`;
        text += `           <div class="col s12">`;
        text += `               <b><span style="font-size: 1.2em; color: gray;">Cultivo</span></b>`;
        text += `           </div>`;
        text += `       </div>`;
        text += `       <div class="row" style="margin-bottom: 5px; padding: 10px; border-radius: 6px; background-color: #f5f5f5;">`;
        // REQ-123: unidades frio ACUMULADAS de la temporada (desde el 1 de noviembre), no el valor de la hora.
        text += `           <div class="col s2"><img src="./assets/images/nieve.png" alt="Unidades frío" style="width: 25px;"></div>`;
        text += `           <div class="col s7">`;
        text += `              <div style="margin-top: 5px;">Unidades frío acumuladas <small style="color: gray;" id="ufTemporada${idx}"></small></div>`;
        text += `           </div>`;
        text += `           <div class="col s3" style="text-align: right; padding-top: 2px; font-size: 1.5em;"><b id="ufAcumulado${idx}">--</b></div>`;
        text += `       </div>`;
        text += `       <div class="row" style="margin-bottom: 5px; padding: 10px; border-radius: 6px; background-color: #f5f5f5;">`;
        text += `           <div class="col s2"><img src="./assets/images/ETo.png" alt="Termometro" style="width: 25px;"></div>`;
        text += `           <div class="col s7">`;
        text += `              <div style="margin-top: 5px;">ETc (mm/día)</div>`;
        text += `           </div>`;
        text += `           <div class="col s3" style="text-align: right; padding-top: 2px; font-size: 1.5em;"><b>${data[idx * 8 + 5] !== "NaN" ? parseFloat(data[idx * 8 + 5]).toFixed(0) : "--"}</b></div>`;
        text += `       </div>`;
        text += `       <div class="row" style="margin-bottom: 5px; padding: 10px; border-radius: 6px; background-color: #f5f5f5;">`;
        text += `           <div class="col s2"><img src="./assets/images/DPV.png" alt="Termometro" style="width: 30px;"></div>`;
        text += `           <div class="col s8">`;
        text += `              <div>DPV (kPa)</div>`;
        text += `              <div style="width: 100%; background-color: lightgrey; height: 6px; border-radius: 3px;">`;
        text += `                  <div style="background-color: ` + ($scope.isOutOfRange(data[idx * 4 + 2], sensor.t.minValue, sensor.t.maxValue) ? `red` : `green`) + `; width: ` + parseFloat(data[idx * 4 + 2]) + `%; height: 6px; border-radius: 3px;"></div>`;
        text += `                  <span style="font-size: .8em; margin-left: ` + sensor.t.minValue + `%"><i class="material-icons" style="font-size: 1.5em;">arrow_upward</i><b>${sensor.t.minValue}</b></span>`;
        text += `                  <span style="font-size: .8em; margin-left: ` + (sensor.t.maxValue - sensor.t.minValue - 15) + `%"><i class="material-icons" style="font-size: 1.5em;">arrow_upward</i><b>${sensor.t.maxValue}</b></span>`;
        text += `              </div>`;
        text += `           </div>`;
        text += `           <div class="col s2" style="text-align: right; padding-top: 7px; font-size: 1.5em; color: ` + ($scope.isOutOfRange(data[idx * 4 + 2], sensor.t.minValue, sensor.t.maxValue) ? `red` : `green`) + `;"><b>${data[idx * 4 + 2] !== "NaN" ? parseFloat(data[idx * 4 + 2]).toFixed(0) : "--"}</b></div>`;
        text += `       </div>`;
        text += `    </div>`;

        // Indicaciones

        text += `    <div id="showPupupIndicaciones" style="display: none;">`;
        text += `       <div class="row" style="margin-bottom: 5px; border-bottom: 1px solid #ccc;">`;
        text += `           <div class="col s12">`;
        text += `               <b><span style="font-size: 1.2em; color: gray;">Indicaciones</span></b>`;
        text += `           </div>`;
        text += `       </div>`;
        text += `       <div class="row" style="margin-bottom: 5px; padding: 10px; border-radius: 6px; background-color: #f5f5f5;">`;
        text += `           <div class="col s4"><i class="material-icons Small">directions</i></div>`;
        text += `           <div class="col s4">`;
        text += `               <a href="${walkingUrl}" target="_blank">`;
        text += `                  <i class="material-icons Small">directions_walk</i>`;
        text += `               </a>`;
        text += `           </div>`;
        text += `           <div class="col s4">`;
        text += `               <a href="${drivingUrl}" target="_blank">`;
        text += `                  <i class="material-icons Small">directions_car</i>`; 
        text += `               </a>`;
        text += `           </div>`;
        text += `       </div>`;
        text += `    </div>`;

        // Opciones

        text += `    <div class="row" style="margin-bottom: 5px; border-bottom: 1px solid #ccc;">`;
        text += `        <div class="col s12">`;
        text += `            <b><span style="font-size: 1.2em; color: gray;">Opciones</span></b>`;
        text += `        </div>`;
        text += `    </div>`;
        text += `    <div class="row" style="margin-bottom: 5px; padding: 10px; border-radius: 6px; background-color: #f5f5f5;">`;
        text += `        <div id="btnHome${idx}" class="col s2 center-align" style="cursor: pointer;"><img src="./assets/images/DTA-Agricola.png" alt="Resumen" style="width: 25px;">Inicio</div>`;
        text += `        <div id="btnMs${idx}" class="col s2 center-align" style="cursor: pointer;"><img src="./assets/images/Hr.png" alt="Humedad del suelo" style="width: 25px;">&nbsp;&nbsp;Hs</div>`;
        text += `        <div id="btnT${idx}" class="col s2 center-align" style="cursor: pointer;"><img src="./assets/images/termometro.png" alt="Temperatura" style="width: 25px;">Temp</div>`;
        text += `        <div id="btnHr${idx}" class="col s2 center-align" style="cursor: pointer;"><img src="./assets/images/agua.png" alt="Humedad relativa" style="width: 25px;">&nbsp;&nbsp;Hr</div>`;
        text += `        <div id="btnHf${idx}" class="col s2 center-align" style="cursor: pointer;"><img src="./assets/images/DPV.png" alt="Horas frío" style="width: 25px;">Cultivo</div>`;
        text += `        <div id="btnIndicaciones${idx}" class="col s2 center-align" style="cursor: pointer;">`;
        text += `           <a href="${drivingUrl}" target="_blank" style="color: #434343;">`;
        text += `               <i class="material-icons Small" style="font-size: 2.5em; margin-top: -5px;">directions</i>&nbsp;&nbsp;&nbsp;Ir`;
        text += `           </a>`;
        text += `        </div>`;
        text += `    </div>`;

        text += `</div>`;
        return text;
    }

    // REQ-123: suma los resumenes diarios (/logs) de la temporada y lo que va del dia (/dayLogs) de un sensor.
    const cargarUnidadesFrio = idx => {
        const sistema = $scope.actualSystem;
        if (!sistema || !sistema.key) return;
        const frio = __modulo("frio");
        const ahora = new Date();
        const hoy = `${ahora.getFullYear()}${String(ahora.getMonth() + 1).padStart(2, "0")}${String(ahora.getDate()).padStart(2, "0")}`;
        const pintar = texto => {
            const celda = document.getElementById("ufAcumulado" + idx);
            if (celda) celda.textContent = texto;
        };
        const valores = r => (r && typeof r.val === "function" ? r.val() : r);
        // REQ-129: solo en la temporada de frio del cultivo del sensor
        const sensor = sistema.sensors && sistema.sensors["S" + idx];
        const temporada = temporadaDeFrio(sensor);
        const nota = document.getElementById("ufTemporada" + idx);
        if (nota) nota.textContent = temporada ? `(${temporada.texto})` : "";
        if (!temporada) { pintar(sensor && sensor.culture ? "No aplica" : "--"); return; }
        if (!frio.rangoDeTemporada(hoy, temporada)) { pintar("Fuera de temporada"); return; }
        pintar("…");
        Promise.all([
            __repo().leerLogsPorRango(sistema.key, "logs", frio.rangoDeTemporada(hoy, temporada).inicio, hoy),
            __repo().leerLogs(sistema.key, "dayLogs", 300)
        ]).then(([logs, dia]) => {
            logs = logsV8(sistema.key, logs);   // REQ-186
            dia = logsV8(sistema.key, dia);
            const uf = frio.acumulado(valores(logs), valores(dia), idx, hoy, temporada);
            pintar(uf === null ? "--" : uf.toFixed(0));
        }).catch(error => {
            console.warn("[frio] no se pudo calcular el acumulado:", (error && error.message) || error);
            pintar("--");
        });
    };

    const showPopupChart = (type, idx) => {
        document.getElementById("showPopupSueloClima").style.display = "none";
        document.getElementById("showPupupCultivo").style.display = "none";
        document.getElementById("showPopupGraphics").style.display = "none";
        document.getElementById("showPupupIndicaciones").style.display = "none";
        switch (type) {
            case "Home": 
                document.getElementById("showPopupSueloClima").style.display = "block";
                break;
            case "Ms": 
                document.getElementById("showPopupGraphics").style.display = "block";
                $scope.setChartType('moisture'); 
                $scope.reloadSystemLog($scope.actualSystem.key, 'CICLO', idx, 'myChart' + idx);
                break;
            case "T": 
                document.getElementById("showPopupGraphics").style.display = "block";
                $scope.setChartType('temperature'); 
                $scope.reloadSystemLog($scope.actualSystem.key, 'CICLO', idx, 'myChart' + idx);
                break;
            case "Hr": 
                document.getElementById("showPopupGraphics").style.display = "block";
                $scope.setChartType('humidity'); 
                $scope.reloadSystemLog($scope.actualSystem.key, 'CICLO', idx, 'myChart' + idx);
                break;
            case "Hf": 
                document.getElementById("showPupupCultivo").style.display = "block";
                cargarUnidadesFrio(idx);   // REQ-123
                break;
            case "Indicaciones": 
                // document.getElementById("showPupupIndicaciones").style.display = "block";
                const drivingUrl = `https://www.google.com/maps/dir/?api=1&origin=Current+Location&destination=${sensor.latitude},${sensor.longitude}&travelmode=driving`;
                break;
        }
    }

    // REQ-128/129: unidades frio acumuladas de cada dia del historial, solo en la temporada de frio del cultivo del
    // sensor (frio.temporadaDeCultivo). El acumulado empieza el primer dia de la temporada: si el periodo mostrado
    // empieza despues, se leen de /logs los dias anteriores de la temporada (una vez por lista y sensor).
    // REQ-150: la temporada propia del sensor (chillSeason) manda sobre la del cultivo
    const temporadaDeFrio = sensor => __modulo("frio").temporadaDeSensor(sensor, $scope.actualSystem && $scope.actualSystem.latitude);
    let cacheUfHistorial = { registros: null, porSensor: {} };
    const ufDelSensor = (indice, sensor) => {
        if (cacheUfHistorial.registros !== $scope.invertedRegisters) cacheUfHistorial = { registros: $scope.invertedRegisters, porSensor: {} };
        const porSensor = cacheUfHistorial.porSensor;
        const temporada = temporadaDeFrio(sensor);
        const firmaTemporada = JSON.stringify([sensor && sensor.culture, sensor && sensor.chillSeason]);
        if (porSensor[indice] && porSensor[indice].cultivo === firmaTemporada) return porSensor[indice];
        const frio = __modulo("frio");
        const registros = $scope.invertedRegisters || [];
        const enTemporada = temporada ? registros.filter(r => r && r.date && frio.rangoDeTemporada(r.date.substring(0, 8), temporada)) : [];
        const entrada = porSensor[indice] = {
            cultivo: firmaTemporada, temporada, visible: enTemporada.length > 0,
            valores: temporada ? frio.acumuladoPorRegistro(registros, indice, temporada) : {}
        };
        if (entrada.visible) {
            // dias de la temporada anteriores al primero mostrado
            const primero = enTemporada.map(r => r.date.substring(0, 8)).sort()[0];
            const rango = frio.rangoDeTemporada(primero, temporada);
            if (rango && rango.inicio < primero && $scope.actualSystem) {
                const listaDe = r => (r && typeof r.val === "function" ? r.val() : r);
                const claveRango = $scope.actualSystem.key;
                __repo().leerLogsPorRango(claveRango, "logs", rango.inicio, primero).then(previos => {
                    previos = logsV8(claveRango, previos);   // REQ-186
                    if (cacheUfHistorial.porSensor[indice] !== entrada) return;   // ya cambio el periodo
                    $scope.$evalAsync(() => { entrada.valores = frio.acumuladoPorRegistro(registros, indice, temporada, listaDe(previos)); });
                }).catch(error => console.warn("[frio] historial sin los dias previos de la temporada:", (error && error.message) || error));
            }
        }
        return entrada;
    };
    /** Columna "U.Frio": solo si el cultivo del sensor necesita frio y el periodo mostrado toca su temporada. */
    $scope.mostrarUF = (sensor, indice) => $scope.selectedTimeOption != 'DIA' && ufDelSensor(indice, sensor).visible;
    $scope.temporadaUF = (sensor, indice) => { const t = ufDelSensor(indice, sensor).temporada; return t ? t.cultivo + ": " + t.texto : ""; };
    // REQ-150: UF del dia (los resumenes anteriores al WS v7 se recalculan con Tmin/Tmax)
    $scope.ufDelDiaDe = (reg, indice) => {
        const uf = reg ? __modulo("frio").ufDelResumen(reg, indice) : null;
        return uf === null ? "--" : (Math.round(uf * 10) / 10).toFixed(1);
    };

    // REQ-150: temporada de frio propia del sensor (ventana Editar sensor). Sin ella, la del cultivo.
    $scope.mesesDelAnio = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
        .map((nombre, i) => ({ valor: i + 1, nombre }));
    $scope.diasDelMes = Array.from({ length: 31 }, (_, i) => i + 1);
    const edicionesDeFrio = new WeakMap();
    $scope.temporadaFrioDelCultivo = (sensor) => {
        const t = sensor && __modulo("frio").temporadaDeCultivo(sensor.culture, $scope.actualSystem && $scope.actualSystem.latitude);
        return t ? t.cultivo + ": " + t.texto : "";
    };
    $scope.edicionTemporadaFrio = (sensor) => {
        if (!sensor) return null;
        const firma = JSON.stringify([sensor.chillSeason, sensor.culture]);
        const previa = edicionesDeFrio.get(sensor);
        if (previa && previa.firma === firma) return previa;
        const frio = __modulo("frio");
        const propia = frio.temporadaPropia(sensor.chillSeason);
        const base = propia || frio.temporadaDeCultivo(sensor.culture, $scope.actualSystem && $scope.actualSystem.latitude) || { inicio: [11, 1], fin: [2, 28] };
        const e = { firma, propia: !!propia, inicioMes: base.inicio[0], inicioDia: base.inicio[1], finMes: base.fin[0], finDia: base.fin[1] };
        edicionesDeFrio.set(sensor, e);
        return e;
    };
    $scope.aplicarTemporadaFrio = (sensor) => {
        const e = $scope.edicionTemporadaFrio(sensor);
        if (!e) return;
        if (!e.propia) { delete sensor.chillSeason; }
        else {
            const frio = __modulo("frio");
            const ajustar = (mes, dia) => [mes, Math.min(dia, new Date(2028, mes, 0).getDate())];
            sensor.chillSeason = { start: frio.aMesDia(ajustar(e.inicioMes, e.inicioDia)), end: frio.aMesDia(ajustar(e.finMes, e.finDia)) };
        }
        e.firma = JSON.stringify([sensor.chillSeason, sensor.culture]);
    };

    $scope.ufAcumuladaDe = (reg, indice, sensor) => {
        const valor = reg ? ufDelSensor(indice, sensor).valores[reg.date] : undefined;
        if (valor === undefined) return "—";          // fuera de la temporada
        return valor === null ? "--" : valor.toFixed(1);
    };

    // REQ-126: color de un dato de la tabla del historial (logic/historial.js)
    $scope.colorHistorial = (sensor, medida, valor) => __modulo("historial").color(sensor, medida, valor);

    $scope.isOutOfRange = function(value, min, max) {
        if (value == "NaN") return false;
        const numValue = parseFloat(value);
        return numValue < parseFloat(min) || numValue > parseFloat(max);
    };

    const addShape = (campo) => {
        switch (campo.type) {
            case "PC":
                showPC(campo);
                break;
            case "PL":
                showPL(campo);
                break;
            case "Estacionario":
                showStationary(campo);
        }
    }

    const showPC = (campo) => {
        let radius = campo.length ? parseInt(campo.length) : 50;
        let coord = [campo.latitude, campo.longitude];
        if (campo.plansLength) {
            for (i in campo.plans) {
                if (shape[campo.key + i]) {
                    map.removeLayer(shape[campo.key + i]);
                }
                // if (campo.plans[i].value > 0) {
                shape[campo.key + i] = semiCircle(coord, radius, parseInt(campo.plans[i].starAngle), parseInt(campo.plans[i].endAngle), getRandomColor(campo.plans[i].value));
                shape[campo.key + i].bindPopup("<a class='modal-trigger' href='#modalConfig' style='color: black;'>" + campo.plans[i].value + "% </a>");
                map.addLayer(shape[campo.key + i]);
                // }
            }
        }
        showPCPosition(campo);
    }

    const messageShape = (key) => {
        console.log("clinck en shape: ", key);
    }

    const coordinateFromBearing = (latitude, longitude, bearing, distance) => {
        const earthRadius = 6371000;
        const angularDistance = distance / earthRadius;
        const bearingRadians = bearing * Math.PI / 180;
        const latitudeRadians = latitude * Math.PI / 180;
        const longitudeRadians = longitude * Math.PI / 180;

        const destinationLatitude = Math.asin(
            Math.sin(latitudeRadians) * Math.cos(angularDistance) +
            Math.cos(latitudeRadians) * Math.sin(angularDistance) * Math.cos(bearingRadians)
        );
        const destinationLongitude = longitudeRadians + Math.atan2(
            Math.sin(bearingRadians) * Math.sin(angularDistance) * Math.cos(latitudeRadians),
            Math.cos(angularDistance) - Math.sin(latitudeRadians) * Math.sin(destinationLatitude)
        );

        return {
            lat: destinationLatitude * 180 / Math.PI,
            lon: destinationLongitude * 180 / Math.PI
        };
    };

    const showPCPosition = (campo) => {
        if (!campo.log) return;

        const position = Number(campo.log.position);
        const length = Number(campo.length) || 50;
        let endCoordinate = null;

        if (Number.isFinite(position)) {
            endCoordinate = coordinateFromBearing(
                Number(campo.latitude),
                Number(campo.longitude),
                position,
                length
            );
        } else if (campo.log.latitude && campo.log.longitude && campo.log.latitude != "0.00000" && campo.log.longitude != "0.00000") {
            endCoordinate = alcNewCocord(
                Number(campo.latitude),
                Number(campo.longitude),
                Number(campo.log.latitude),
                Number(campo.log.longitude),
                length
            );
        }

        if (endCoordinate) {
            const polygon = [
                [campo.latitude, campo.longitude],
                [endCoordinate.lat, endCoordinate.lon]
            ];
            if (indicator[campo.key]) {
                map.removeLayer(indicator[campo.key]);
            }
            let barColor = campo.status == true || campo.status == 'ON' ? 'blue' : 'black';
            indicator[campo.key]  = L.polygon(polygon, {
                                        color: barColor,    // color de la línea
                                        weight: 8,          // ancho en píxeles (por defecto es 3)
                                        opacity: 0.7        // transparencia
                                    });
            map.addLayer(indicator[campo.key]);
        }
    }

    const distanciaCoord = (lat1, lon1, lat2, lon2) => {       // Distancia en metros
        const R = 6371000; // radio de la Tierra en metros
        const toRad = deg => deg * Math.PI / 180;

        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);

        const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
                Math.sin(dLon/2) * Math.sin(dLon/2);

        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        return R * c; // distancia en metros
    }

    const alcNewCocord = (lat1, lon1, lat2, lon2, dist_esperada) => {    // Calcula nuevo punto si la distancia excede dist_esperada
        const d = distanciaCoord(lat1, lon1, lat2, lon2);

        if (d <= dist_esperada) {
            return { lat: lat2, lon: lon2 }; // no hay ajuste
        }

        // Fracción de la distancia a recorrer
        const frac = dist_esperada / d;

        // Interpolación lineal en coordenadas (aprox válida para distancias cortas)
        const latNueva = lat1 + (lat2 - lat1) * frac;
        const lonNueva = lon1 + (lon2 - lon1) * frac;

        return { lat: latNueva, lon: lonNueva };
    }

    const showPL = (campo) => { }

    const showStationary = (campo) => {
        if (campo.plots) {
            for (let i = 0; i < 7; i++) {
                let idx = "p" + i;
                if (campo.plots[idx].poligon) {
                    let newPoligon = campo.plots[idx].poligon;
                    if (poligons[campo.key + idx]) {
                        map.removeLayer(poligons[campo.key + idx]);
                    }
                    // REQ-052: relleno por humedad del suelo (sensor asociado), borde verde si se esta regando;
                    // tocar la parcela abre "Editar parcela".
                    const estado = __modulo("humedad").estadoDeParcela(campo.plots[idx], $scope.systems);
                    const riego = __modulo("panel").estadoParcela(campo, idx);
                    const parcela = campo.plots[idx];
                    // REQ-072: rayas grises si la lectura del sensor asociado tiene mas de 24 h.
                    const antiguedad = antiguedadDeRed($scope.systems && $scope.systems[parcela.sensor]);
                    const vieja = antiguedad.vieja && estado.valor !== null;
                    poligons[campo.key + idx] = L.polygon(newPoligon, estiloParcela(estado, riego));
                    poligons[campo.key + idx].bindTooltip(
                        `<b>${escaparHtml(parcela.name || "Parcela " + (i + 1))}</b>` +
                        (parcela.culture ? `<br>Cultivo: ${escaparHtml(parcela.culture)}` : "") +
                        `<br>${textoHumedad(estado)}` + (vieja ? textoLecturaVieja(antiguedad) : "") +
                        (riego === "encendido" ? "<br><b>Regando</b>" : riego === "pendiente" ? "<br><b>Esperando confirmación del equipo</b>" : "") +
                        `<br><small>Toca para editar</small>`,
                        { sticky: true, direction: "top", className: "parcela-tooltip" });
                    poligons[campo.key + idx].on("click", () => abrirEdicionDeParcela(idx));
                    map.addLayer(poligons[campo.key + idx]);
                    // REQ-112: numero de la parcela en su centro, como referencia (no captura el toque).
                    if (marker[campo.key + idx + "-num"]) map.removeLayer(marker[campo.key + idx + "-num"]);
                    marker[campo.key + idx + "-num"] = L.marker(poligons[campo.key + idx].getCenter(), {
                        icon: L.divIcon({ className: "numero-parcela", html: `<span>${i + 1}</span>`, iconSize: [28, 28], iconAnchor: [14, 14] }),
                        interactive: false, keyboard: false
                    }).addTo(map);
                    rayasDeLecturaVieja(campo.key + idx + "-rayas", newPoligon, vieja);
                }
            }
        }
    }

    const semiCircle = (coord, radius, startAngle, stopAngle, color) => {
        let options = {
            startAngle: startAngle,
            stopAngle: stopAngle
        }
        return L.semiCircle(coord, L.extend({
            radius: radius,
            color: color,
            opacity: 0.5,
            renderer: svg,
            weight: 2
        }, options));
    }

    $scope.getColor = (campo, type) => {
        color = type == "fill" ? "lightseagreen" : "green";
        return campo.log && campo.log.voltage == "false" ? 'red' : campo.log && campo.log.safety == "false" ? 'palevioletred' : campo.log.state == "ON" ? color : 'lightgrey';
    }

    const getRandomColor = (value) => {
        let color = "#ff0000";
        if (value > 0) {
            let colors = ["#00FF00", "#82E0AA", "#2ECC71 ", "#28B463", "#239B56", "#1D8348", "#186A3B", "#1E8449", "#196F3D", "#145A32"];
            color = colors[Math.floor(Math.random() * 10)];
            color = "#00FF00";
        }
        return color;
    }

    // #endregion Leaflet

    // #region Chart.js

    const chartZoom = document.querySelector("#chartZoom");

    // chartZoom.addEventListener("change", e => {
    //     $scope.chartItems = parseInt(chartZoom.value);
    //     showChart();
    // });

    $scope.setChart = (chartId, chartLabel = "myChart" + chartId) => {
        let idx = 'S' + chartId;
        const system = $scope.actualSystem;
        const sensor = system && system.sensors ? system.sensors[idx] : null;
        const systemLogs = system && $scope.logs ? $scope.logs[system.key] : null;
        if (!sensor || !systemLogs) {
            console.warn("No hay datos disponibles para dibujar el sensor", idx);
            return;
        }
        let result = getRegisterValues(systemLogs);
        let title = sensor.alias ? sensor.alias : sensor.id;
        let sensorType = sensor.type || (esTipoNevera(system.type) ? "SHT2" : "");
        let threshold = sensor.t ? sensor.t.minValue : null;
        loadChartWeather(result).then(weatherByDate => {
            switch (sensorType) {
                case "Ms":
                    processResultsFromMsSensors(result, title, chartId, threshold, chartLabel, sensorType, weatherByDate);
                    break;
                case "SHT2":
                    processResultsFromSHT2Sensors(result, title, chartId, threshold, chartLabel, sensorType, weatherByDate);
                    break;
                case "SHT4":
                    processResultsFromSHT4Sensors(result, title, chartId, threshold, chartLabel, sensorType, weatherByDate);
                    break;
                case "WM":
                case "WM3":                                  // REQ-173: tensiometro de 3 mediciones
                    processResultsFromWMSensors(result, title, chartId, threshold, chartLabel, sensorType, weatherByDate);
                    break;
                case "Psi":
                    threshold = null;
                    processResultsFromPsiSensors(result, title, chartId, threshold, chartLabel, sensorType, weatherByDate);
                    break;
            }
        });
    }

    const getLogDateKey = log => log && log.date ? log.date.substring(0, 8) : null;

    const getOpenWeatherIconFromWmo = code => {
        if (code === 0) return "01d";
        if (code === 1) return "02d";
        if (code === 2) return "03d";
        if (code === 3) return "04d";
        if (code === 45 || code === 48) return "50d";
        if (code >= 51 && code <= 57) return "09d";
        if (code >= 61 && code <= 67) return "10d";
        if (code >= 71 && code <= 77) return "13d";
        if (code >= 80 && code <= 82) return "09d";
        if (code >= 85 && code <= 86) return "13d";
        if (code >= 95 && code <= 99) return "11d";
        return "03d";
    };

    const formatWeatherDate = dateKey =>
        `${dateKey.substring(0, 4)}-${dateKey.substring(4, 6)}-${dateKey.substring(6, 8)}`;

    const loadChartWeather = logs => {
        const system = $scope.actualSystem;
        if (!system || system.type !== "Sensor" || !system.latitude || !system.longitude) {
            return Promise.resolve({});
        }

        const dates = [...new Set(logs.map(getLogDateKey).filter(Boolean))].sort();
        const coordinates = `${system.latitude},${system.longitude}`;
        const weatherByDate = {};
        const now = new Date();
        const todayKey = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
        const currentCondition = $scope.meteo[system.key]?.weather?.[0];
        if (dates.includes(todayKey) && currentCondition) {
            const currentWeather = {
                icon: currentCondition.icon,
                description: currentCondition.description,
                iconUrl: `${OPENWEATHER_ICON_URL}/${currentCondition.icon}.png`
            };
            historicalWeatherCache.set(`${coordinates},${todayKey}`, currentWeather);
            weatherByDate[todayKey] = currentWeather;
        }
        const missingDates = dates.filter(dateKey => {
            const cacheKey = `${coordinates},${dateKey}`;
            if (!historicalWeatherCache.has(cacheKey)) return true;
            const cachedWeather = historicalWeatherCache.get(cacheKey);
            if (cachedWeather) weatherByDate[dateKey] = cachedWeather;
            return false;
        });
        const publicar = () => { guardarClimaDelHistorial(system.key, weatherByDate); return weatherByDate; };
        if (!missingDates.length) return Promise.resolve(publicar());

        // REQ-130: el archivo historico de Open-Meteo publica los dias con unos dias de retraso: los ultimos 7 dias se
        // piden al pronostico (past_days) y los anteriores al archivo. Antes la semana salia sin iconos.
        const partes = __modulo("historial").separarDiasRecientes(missingDates, todayKey, 7);
        const pedir = url => new Promise(resolve => {
            $.ajax({
                url,
                success: result => {
                    const resultDates = result && result.daily ? result.daily.time || [] : [];
                    const resultCodes = result && result.daily ? result.daily.weather_code || [] : [];
                    resultDates.forEach((date, index) => {
                        const dateKey = date.replaceAll("-", "");
                        if (resultCodes[index] === null || resultCodes[index] === undefined) return;
                        const icon = getOpenWeatherIconFromWmo(resultCodes[index]);
                        const weather = {
                            icon,
                            description: __modulo("historial").descripcionWmo(resultCodes[index]),
                            iconUrl: `${OPENWEATHER_ICON_URL}/${icon}.png`
                        };
                        historicalWeatherCache.set(`${coordinates},${dateKey}`, weather);
                        if (dates.includes(dateKey)) weatherByDate[dateKey] = weather;
                    });
                    resolve();
                },
                error: error => {
                    console.error("No fue posible cargar el clima histórico de la gráfica:", error);
                    resolve();
                }
            });
        });
        const peticiones = [];
        if (partes.antiguos.length) {
            peticiones.push(pedir(`https://archive-api.open-meteo.com/v1/archive?latitude=${system.latitude}&longitude=${system.longitude}&start_date=${formatWeatherDate(partes.antiguos[0])}&end_date=${formatWeatherDate(partes.antiguos[partes.antiguos.length - 1])}&daily=weather_code&timezone=auto`));
        }
        if (partes.recientes.length) {
            peticiones.push(pedir(`https://api.open-meteo.com/v1/forecast?latitude=${system.latitude}&longitude=${system.longitude}&daily=weather_code&past_days=7&forecast_days=1&timezone=auto`));
        }
        return Promise.all(peticiones).then(() => {
            missingDates.forEach(dateKey => {
                const cacheKey = `${coordinates},${dateKey}`;
                if (!historicalWeatherCache.has(cacheKey)) historicalWeatherCache.set(cacheKey, null);
            });
            return publicar();
        });
    };

    // REQ-130: el mismo clima de la grafica, por dia, para la columna de la tabla del historial
    $scope.climaHistorial = {};
    const guardarClimaDelHistorial = (sistemaKey, porDia) => {
        $scope.$evalAsync(() => {
            const actual = $scope.climaHistorial[sistemaKey] || {};
            $scope.climaHistorial[sistemaKey] = Object.assign({}, actual, porDia);
        });
    };
    $scope.climaDe = reg => {
        const sistema = $scope.actualSystem;
        const porDia = sistema && $scope.climaHistorial[sistema.key];
        return porDia && reg && reg.date ? porDia[reg.date.substring(0, 8)] || null : null;
    };

    getRegisterValues = (items) => {
        let result = [];
        for (let element in items) {
            result.push(items[element]);
        }
        if (esTipoNevera($scope.actualSystem?.type) &&
            $scope.selectedTimeOption === "DIA" && result.length) {
            const latestDate = result
                .map(item => item?.date?.substring(0, 8))
                .filter(Boolean)
                .sort()
                .pop();
            if (latestDate) {
                result = result.filter(item => item?.date?.substring(0, 8) === latestDate);
            }
        }
        return result;
    }

    const processResultsFromMsSensors = (result, title, i, threshold, chartLabel, sensorType, weatherByDate) => {
        const items = result[0] ? JSON.parse(result[0].dataRaw).length : 0;
        let labels = [];
        let moisture = [];
        let temperature = [];
        lastDate = "";
        let idx = 'S' + i;
        getStValues(idx);
        moisture = [];
        temperature = [];
        result.forEach(element => {
            // REQ-127: 8 valores por sensor (antes se leia la posicion i, de otro dato u otro sensor) y la humedad ya
            // llega en % (como en la tabla y en la ficha); -99 o NaN: sin dato.
            const datos = JSON.parse(element.dataRaw);
            const dataValue = datos[i * 8] != "NaN" && datos[i * 8] !== undefined ? parseFloat(datos[i * 8]) : null;
            moisture.push(dataValue === null || !Number.isFinite(dataValue) || dataValue === -99 ? null : Math.max(0, Math.min(100, dataValue)));
            temperature.push(datos[i * 8 + 4] != "NaN" && datos[i * 8 + 4] !== undefined ? parseFloat(datos[i * 8 + 4]) : null);
            date = element.date.substr(6, 2) + "/" + element.date.substr(4, 2);
            if (lastDate != date) {
                lastDate = date;
            } else {
                date = "";
            }
            labels.push($scope.selectedTimeOption == 'DIA' ? $scope.horaDeRegistro(element.date) : date);   // REQ-124: hora legible
        });
        // Código original modificado: ahora pasa $scope.chartType como parámetro
        chart(moisture, [], [], [], temperature, labels, title, i, threshold, chartLabel, $scope.chartType, sensorType, result, weatherByDate);
    }

    const getStValues = (idx) => {
        let deltaVal = $scope.actualSystem.sensors[idx].maxValue - $scope.actualSystem.sensors[idx].minValue;
        let meanVal  = 100 - (($scope.actualSystem.log.meanVal - $scope.actualSystem.sensors[idx].minValue) / deltaVal * 100);
        let minVal   = 100 - (($scope.actualSystem.log.minVal - $scope.actualSystem.sensors[idx].minValue) / deltaVal * 100);
        let maxVal   = 100 - (($scope.actualSystem.log.maxVal - $scope.actualSystem.sensors[idx].minValue) / deltaVal * 100);
        $scope.actualSystem.log["meanValue"] = meanVal < 0 ? 0 : meanVal > 100 ? 100 : meanVal;
        $scope.actualSystem.log["minValue"]  = minVal < 0 ? 0 : minVal > 100 ? 100 : minVal;
        $scope.actualSystem.log["maxValue"]  = maxVal < 0 ? 0 : maxVal > 100 ? 100 : maxVal;
    }

    const processResultsFromSHT2Sensors = (result, title, i, threshold, chartLabel, sensorType, weatherByDate) => {
        const items = result[0] ? parseInt(JSON.parse(result[0].dataRaw).length / 3) : 0;
        let labels = [];
        let moisture = [];
        let humidity = [];
        let temperature = [];
        let temp_min = [];
        let temp_max = [];
        lastDate = "";
        result.forEach(element => {
            let data = JSON.parse(element.dataRaw);
            humidity.push(data[i * 3]);
            temperature.push(data[i * 3 + 1]);
            date = element.date.substr(6, 2) + "/" + element.date.substr(4, 2);
            if (lastDate != date) {
                lastDate = date;
            } else {
                date = "";
            }
            labels.push($scope.selectedTimeOption === 'DIA'
                ? element.date.substr(9, 14)
                : date);
        });
        // chart(moisture, humidity, temperature, labels, title, i, threshold, chartLabel, $scope.chartType);
        chart(moisture, humidity, temp_min, temp_max, temperature, labels, title, i, threshold, chartLabel, $scope.chartType, "SHT2", result, weatherByDate);
    }

    const processResultsFromSHT4Sensors = (result, title, i, threshold, chartLabel, sensorType, weatherByDate) => {
        const items = result[0] ? parseInt(JSON.parse(result[0].dataRaw).length / 8) : 0;
        let labels = [];
        let moisture = [];
        let humidity = [];
        let temp_min = [];
        let temp_max = [];
        let temperature = [];
        lastDate = "";
        result.forEach(element => {
            let data = JSON.parse(element.dataRaw);
            moisture.push(data[i * 8] != "NaN" ? parseFloat(data[i * 8]) : null);
            humidity.push(data[i * 8 + 1] != "NaN" ? parseFloat(data[i * 8 + 1]) : null);
            temp_min.push(data[i * 8 + 2] != "NaN" ? parseFloat(data[i * 8 + 2]) : null);
            temp_max.push(data[i * 8 + 3] != "NaN" ? parseFloat(data[i * 8 + 3]) : null);
            temperature.push(data[i * 8 + 4] != "NaN" ? parseFloat(data[i * 8 + 4]) : null);
            date = element.date.substr(6, 2) + "/" + element.date.substr(4, 2);
            if (lastDate != date) {
                lastDate = date;
            } else {
                date = "";
            }
            labels.push($scope.selectedTimeOption == 'DIA' ? $scope.horaDeRegistro(element.date) : date);   // REQ-124: hora legible
        });
        chart(moisture, humidity, temp_min, temp_max, temperature, labels, title, i, threshold, chartLabel, $scope.chartType, sensorType, result, weatherByDate);
    }

    function mapping(value, inMin, inMax, outMin, outMax) {
        // Extraido a assets/js/logic/formulas.js (REQ-001..003). Delegacion 1:1.
        return __modulo("formulas").mapping(value, inMin, inMax, outMin, outMax);
    }

    function constraining(value, min, max) {
        // Extraido a assets/js/logic/formulas.js (REQ-001..003). Delegacion 1:1.
        return __modulo("formulas").constraining(value, min, max);
    }

    // Conversión de cb a % humedad
    function cbToPercent(cbValue) {
        // Extraido a assets/js/logic/formulas.js (REQ-001..003). Delegacion 1:1.
        return __modulo("formulas").cbToPercent(cbValue);
    }

    const processResultsFromWMSensors = (result, title, i, threshold, chartLabel, sensorType, weatherByDate) => {
        const items = result[0] ? parseInt(JSON.parse(result[0].dataRaw).length / 8) : 0;
        let labels = [];
        let moisture = [];
        let humidity = [];
        let temp_min = [];
        let temp_max = [];
        let temperature = [];
        lastDate = "";
        result.forEach(element => {
            let data = JSON.parse(element.dataRaw);
           
            let cbValue = __modulo("historial").cbValido(data[i * 8]);              // REQ-127: cb valido (0, 240, -99: sin dato)
            let moisturePercent = cbToPercent(cbValue);                             // Normalización a 0–100 %
            moisture.push(moisturePercent);
            humidity.push(data[i * 8 + 1] != "NaN" ? parseFloat(data[i * 8 + 1]) : null);
            temp_min.push(data[i * 8 + 2] != "NaN" ? parseFloat(data[i * 8 + 2]) : null);
            temp_max.push(data[i * 8 + 3] != "NaN" ? parseFloat(data[i * 8 + 3]) : null);
            temperature.push(data[i * 8 + 4] != "NaN" ? parseFloat(data[i * 8 + 4]) : null);
            date = element.date.substr(6, 2) + "/" + element.date.substr(4, 2);
            if (lastDate != date) {
                lastDate = date;
            } else {
                date = "";
            }
            labels.push($scope.selectedTimeOption == 'DIA' ? $scope.horaDeRegistro(element.date) : date);   // REQ-124: hora legible
        });
        // REQ-175: el WM3 grafica sus 3 tensiometros (Ms1 de dataRaw; Ms2 y Ms3 de dataWM3), cada uno en agua disponible
        let extra = [];
        if (sensorType === 'WM3') {
            const series = __modulo("nomenclatura").seriesWM3(result, i);
            const aPorcentaje = cb => cbToPercent(__modulo("historial").cbValido(cb));
            extra = [{ label: 'Agua disponible 2', data: series.ms2.map(aPorcentaje) },
                     { label: 'Agua disponible 3', data: series.ms3.map(aPorcentaje) }];
        }
        chart(moisture, humidity, temp_min, temp_max, temperature, labels, title, i, threshold, chartLabel, $scope.chartType, sensorType, result, weatherByDate, extra);
    }

    const processResultsFromPsiSensors = (result, title, i, threshold, chartLabel, sensorType, weatherByDate) => {
        const items = result[0] ? parseInt(JSON.parse(result[0].dataRaw).length / 8) : 0;
        let labels = [];
        let moisture = [];
        lastDate = "";
        result.forEach(element => {
            let data = JSON.parse(element.dataRaw);
            moisture.push(data[i * 8] != "NaN" ? parseFloat(data[i * 8]) : null);
            date = element.date.substr(6, 2) + "/" + element.date.substr(4, 2);
            if (lastDate != date) {
                lastDate = date;
            } else {
                date = "";
            }
            labels.push($scope.selectedTimeOption == 'DIA' ? $scope.horaDeRegistro(element.date) : date);   // REQ-124: hora legible
        });
        chart(moisture, [], [], [], [], labels, title, i, threshold, chartLabel, $scope.chartType, "Psi", result, weatherByDate);
    }

    const weatherIconImages = new Map();
    const iconosCorsDeClima = new Map();   // REQ-095: solo para exportar la imagen

    const getChartWeatherIcons = (logs, weatherByDate) => {
        const usedDates = new Set();
        return logs.reduce((icons, log, index) => {
            const dateKey = getLogDateKey(log);
            const weather = weatherByDate[dateKey];
            if (!dateKey || !weather || usedDates.has(dateKey)) return icons;

            usedDates.add(dateKey);
            icons.push({ index, ...weather });
            return icons;
        }, []);
    };

    const chartWeatherPlugin = {
        id: "chartWeather",
        afterDraw(chartInstance, args, options) {
            const icons = options && options.icons ? options.icons : [];
            const xScale = chartInstance.scales.x;
            if (!xScale || !icons.length) return;

            const size = 28;
            const minimumSpacing = size + 6;
            const leftLimit = chartInstance.chartArea.left + size / 2;
            const rightLimit = chartInstance.chartArea.right - size / 2;
            // REQ-132: los dias en el borde (primer y ultimo punto de una linea, o una grafica de un solo dia) quedaban
            // fuera por medio icono y no se dibujaban: se acercan al borde en lugar de descartarlos. Los que quedan
            // fuera de la vista al hacer zoom o desplazar se siguen omitiendo.
            const visibleIcons = icons
                .map(weather => ({ ...weather, rawX: xScale.getPixelForValue(weather.index) }))
                .filter(weather => Number.isFinite(weather.rawX) &&
                    weather.rawX >= chartInstance.chartArea.left - 1 && weather.rawX <= chartInstance.chartArea.right + 1)
                .map(weather => ({ ...weather, centerX: Math.min(rightLimit, Math.max(leftLimit, weather.rawX)) }))
                .sort((first, second) => first.centerX - second.centerX);

            const displayedIcons = [];
            visibleIcons.forEach(weather => {
                const previous = displayedIcons[displayedIcons.length - 1];
                if (!previous || weather.centerX - previous.centerX >= minimumSpacing) {
                    displayedIcons.push(weather);
                }
            });

            // Conservar el estado del último día visible cuando haya espacio;
            // si no, reemplazar el último icono sin provocar solapamiento.
            const lastVisible = visibleIcons[visibleIcons.length - 1];
            const lastDisplayed = displayedIcons[displayedIcons.length - 1];
            if (lastVisible && lastDisplayed !== lastVisible) {
                const previous = displayedIcons[displayedIcons.length - 2];
                if (!previous || lastVisible.centerX - previous.centerX >= minimumSpacing) {
                    displayedIcons[displayedIcons.length - 1] = lastVisible;
                }
            }

            displayedIcons.forEach(weather => {
                // REQ-095: la copia para exportar usa iconos pedidos con CORS (si no, el lienzo queda bloqueado).
                if (options.cors) {
                    const imagenCors = iconosCorsDeClima.get(weather.iconUrl);
                    if (imagenCors && imagenCors.complete && imagenCors.naturalWidth) {
                        chartInstance.ctx.drawImage(imagenCors, weather.centerX - size / 2, chartInstance.chartArea.top - size - 4, size, size);
                    }
                    return;
                }
                let image = weatherIconImages.get(weather.iconUrl);
                if (!image) {
                    image = new Image();
                    image.src = weather.iconUrl;
                    // REQ-132: redibujar las graficas que siguen vivas (la que pidio el icono pudo reemplazarse antes de
                    // que cargara y la nueva quedaba sin iconos hasta tocarla)
                    image.onload = () => Object.values(Chart.instances || {}).forEach(g => { try { g.draw(); } catch (error) { /* destruida */ } });
                    weatherIconImages.set(weather.iconUrl, image);
                }
                if (!image.complete || !image.naturalWidth) return;

                const x = weather.centerX - size / 2;
                const y = chartInstance.chartArea.top - size - 4;
                chartInstance.ctx.drawImage(image, x, y, size, size);
            });
        }
    };

    const chartThresholdBandsPlugin = {
        id: "chartThresholdBands",
        afterDraw(chartInstance, args, options) {
            drawChartBackground(options.threshold, chartInstance.canvas, chartInstance,
                options.sensorType, options.chartType, options.sensorIndex);
        }
    };

    // const chart = (moisture, humidity, temperature, labels, title, i, chartLabel, chartType = 'moisture') => {
    // Código original modificado: ahora acepta chartType para mostrar solo un gráfico
    const chart = (moisture, humidity, temp_min, temp_max, temperature, labels, title, i, threshold, chartLabel, chartType = 'moisture', sensorType = '', logs = [], weatherByDate = {}, extraMoisture = []) => {
        try {
            let canvas = document.getElementById(chartLabel);
            if (!canvas) return;
            // La gráfica individual de nevera reutiliza el mismo canvas para
            // S0...S9. Destruir también cualquier instancia anterior asociada
            // al lienzo, aunque pertenezca a otro índice de sensor.
            charts.forEach((chartInstance, chartIndex) => {
                if (chartInstance && chartInstance.canvas === canvas) {
                    chartInstance.destroy();
                    charts[chartIndex] = null;
                }
            });
            if (charts[i]) {
                charts[i].destroy();
                charts[i] = null;
            }
            let type = moisture.length < 14 ? 'bar' : 'line';
            const weatherIcons = getChartWeatherIcons(logs, weatherByDate);
            const scaleValues = chartType === 'temperatureHumidity'
                ? { humidity, temperature: [...temperature, ...temp_min, ...temp_max] }
                : chartType === 'humidity'
                ? humidity
                : chartType === 'temperature'
                    ? [...temperature, ...temp_min, ...temp_max]
                    : [...moisture, ...[].concat(...extraMoisture.map(e => e.data))];   // REQ-175: escala con las 3 series del WM3
            const options = getOptions(title, chartType, sensorType, weatherIcons, scaleValues);
            options.plugins.chartThresholdBands = { threshold, sensorType, chartType, sensorIndex: i };
            const datosDeGrafica = getDataArray(moisture, humidity, temp_min, temp_max, temperature, labels, chartType);
            // REQ-127: en el tensiometro la serie es "Agua disponible" (en %, con su tension en cb en la informacion)
            if ((sensorType === 'WM' || sensorType === 'WM3') && chartType === 'moisture' && datosDeGrafica.datasets[0]) {
                datosDeGrafica.datasets[0].label = 'Agua disponible';
                datosDeGrafica.datasets[0].aguaDisponible = true;
                // REQ-175: WM3 = 3 series (una por tensiometro), con la misma forma y otro color
                if (extraMoisture.length) {
                    datosDeGrafica.datasets[0].label = 'Agua disponible 1';
                    const COLORES_WM3 = [['rgb(255, 159, 64)', 'rgba(255, 159, 64, 0.2)'], ['rgb(153, 102, 255)', 'rgba(153, 102, 255, 0.2)']];
                    extraMoisture.forEach((serie, k) => {
                        const color = COLORES_WM3[k % COLORES_WM3.length];
                        datosDeGrafica.datasets.push(Object.assign({}, datosDeGrafica.datasets[0],
                            { label: serie.label, data: serie.data, borderColor: color[0], backgroundColor: color[1] }));
                    });
                }
            }
            charts[i] = new Chart(canvas, {
                type: type,
                data: datosDeGrafica,
                options,
                plugins: [chartWeatherPlugin, chartThresholdBandsPlugin]
            });
            // REQ-093: registros de la grafica (fecha completa de cada punto) y su barra de herramientas.
            registrosDeGrafica.set(charts[i], { logs: logs || [], tipo: chartType, sensorIndex: i, tipoGrafica: type, opciones: options });
            if (canvas.parentNode) canvas.parentNode.style.height = '250px';
            prepararHerramientasDeGrafica(canvas);
        } catch (error) {
            console.error('Error al crear el gráfico:', error);
        }
    }

    // ===================== REQ-093: herramientas de las graficas del historial =====================
    const registrosDeGrafica = new WeakMap();

    /** Fecha completa del punto (del registro del equipo); las etiquetas del eje se acortan o quedan vacias. */
    const fechaDelPunto = (grafica, indice) => {
        const datos = registrosDeGrafica.get(grafica);
        const log = datos && datos.logs[indice];
        if (log && log.date) return __modulo("grafica").fechaDeRegistro(log.date).texto;
        return String((grafica.data.labels || [])[indice] || "").trim();
    };

    const NOMBRES_DE_TIPO = { moisture: "humedad del suelo", humidity: "humedad relativa", temperature: "temperatura", temperatureHumidity: "temperatura y humedad" };

    const partesDelNombre = (grafica) => {
        const datos = registrosDeGrafica.get(grafica) || {};
        const sensor = $scope.actualSystem && $scope.actualSystem.sensors ? $scope.actualSystem.sensors["S" + datos.sensorIndex] : null;
        return [$scope.actualSystem && $scope.actualSystem.name, sensor && (sensor.alias || sensor.id), NOMBRES_DE_TIPO[datos.tipo] || datos.tipo];
    };

    const descargar = (contenido, nombre) => {
        const enlace = document.createElement("a");
        enlace.download = nombre;
        enlace.href = typeof contenido === "string" ? contenido : URL.createObjectURL(contenido);
        document.body.appendChild(enlace);
        enlace.click();
        enlace.remove();
        if (typeof contenido !== "string") setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
    };

    const aviso = (texto) => { if (window.M && M.toast) M.toast({ html: texto }); };

    const exportarDatosDeGrafica = (grafica) => {
        const g = __modulo("grafica");
        const datos = registrosDeGrafica.get(grafica) || { logs: [] };
        const total = (grafica.data.labels || []).length;
        const fechas = Array.from({ length: total }, (_, k) =>
            datos.logs[k] && datos.logs[k].date ? g.fechaDeRegistro(datos.logs[k].date).iso : String(grafica.data.labels[k] || "").trim());
        const series = grafica.data.datasets.map(d => ({ nombre: d.label, valores: d.data }));
        // BOM: Excel abre el CSV en UTF-8 (acentos y °C correctos).
        const blob = new Blob(["\ufeff" + g.csvDeGrafica(fechas, series)], { type: "text/csv;charset=utf-8" });
        descargar(blob, g.nombreDeArchivo(partesDelNombre(grafica), "csv"));
    };

    /** Carga un icono del clima con CORS; resuelve true si se puede usar en un lienzo exportable. */
    const cargarIconoCors = (url) => new Promise(resolver => {
        const previa = iconosCorsDeClima.get(url);
        if (previa && previa.complete) return resolver(!!previa.naturalWidth);
        const imagen = new Image();
        imagen.crossOrigin = "anonymous";
        const fin = ok => { clearTimeout(espera); resolver(ok); };
        const espera = setTimeout(() => fin(false), 4000);
        imagen.onload = () => fin(true);
        imagen.onerror = () => fin(false);
        iconosCorsDeClima.set(url, imagen);
        imagen.src = url;
    });

    /**
     * REQ-095: PNG con fondo blanco desde una COPIA de la grafica en un lienzo nuevo (misma vista y zoom). La grafica
     * en pantalla dibuja los iconos del clima de otro dominio y el navegador la bloquea para exportar (aunque se
     * redibuje); la copia usa iconos pedidos con CORS y, si no se pueden, sale sin ellos.
     */
    const guardarImagenDeGrafica = (grafica) => {
        const nombre = __modulo("grafica").nombreDeArchivo(partesDelNombre(grafica), "png");
        const datos = registrosDeGrafica.get(grafica);
        if (!datos || !datos.opciones) return aviso("No se pudo guardar la imagen de la gráfica.");
        const iconos = (datos.opciones.plugins.chartWeather && datos.opciones.plugins.chartWeather.icons) || [];
        Promise.all([...new Set(iconos.map(i => i.iconUrl))].map(cargarIconoCors)).then(resultados => {
            const conIconos = !resultados.length || resultados.every(Boolean);
            const ancho = grafica.width, alto = grafica.height;
            const lienzo = document.createElement("canvas");
            lienzo.style.width = ancho + "px";
            lienzo.style.height = alto + "px";
            lienzo.width = ancho;
            lienzo.height = alto;
            const escalas = Object.assign({}, datos.opciones.scales, {
                x: Object.assign({}, (datos.opciones.scales || {}).x, { min: grafica.scales.x.min, max: grafica.scales.x.max })
            });
            const opciones = Object.assign({}, datos.opciones, {
                responsive: false, maintainAspectRatio: false, animation: false, devicePixelRatio: 2, scales: escalas,
                plugins: Object.assign({}, datos.opciones.plugins, {
                    chartWeather: { icons: conIconos ? iconos : [], cors: true },
                    tooltip: { enabled: false }
                })
            });
            let copia = null;
            try {
                copia = new Chart(lienzo, { type: datos.tipoGrafica, data: grafica.data, options: opciones,
                    plugins: [chartWeatherPlugin, chartThresholdBandsPlugin] });
                const final = document.createElement("canvas");
                final.width = lienzo.width;
                final.height = lienzo.height;
                const ctx = final.getContext("2d");
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, final.width, final.height);
                ctx.drawImage(lienzo, 0, 0);
                descargar(final.toDataURL("image/png"), nombre);
                if (!conIconos) aviso("La imagen se guardó sin los iconos del clima.");
            } catch (error) {
                console.error("[grafica] no se pudo exportar la imagen:", error);
                aviso("No se pudo guardar la imagen de la gráfica.");
            } finally {
                if (copia) copia.destroy();
            }
        });
    };

    const irAFechaDeGrafica = (grafica, valorFecha) => {
        if (!valorFecha) return;
        const g = __modulo("grafica");
        const datos = registrosDeGrafica.get(grafica) || { logs: [] };
        const claves = datos.logs.map(l => l && l.date ? String(l.date).substring(0, 8) : "");
        const indice = g.indiceDeFecha(claves, valorFecha.replace(/-/g, ""));
        if (indice < 0) return;
        const escala = grafica.scales.x;
        const visibles = Math.max(3, Math.round(escala.max - escala.min + 1));
        const total = claves.length;
        const ventana = g.ventanaAlrededor(indice, visibles >= total ? Math.max(3, Math.round(total / 6)) : visibles, total);
        grafica.zoomScale("x", ventana, "default");
    };

    /** Barra sobre la grafica: acercar, alejar, restablecer, ir a fecha, exportar datos y guardar imagen. */
    const prepararHerramientasDeGrafica = (canvas) => {
        const contenedor = canvas.parentNode;
        if (!contenedor || !contenedor.parentNode) return;
        // REQ-094: la barra es solo para las ventanas de graficas (historial). En la ficha de la parcela del mapa no
        // cabe: alli quedan el zoom manual (pellizco, rueda, arrastre) y los iconos del clima.
        if (canvas.closest(".leaflet-popup")) {
            const sobrante = contenedor.previousElementSibling;
            if (sobrante && sobrante.classList.contains("grafica-herramientas")) sobrante.remove();
            return;
        }
        let barra = contenedor.previousElementSibling;
        if (!barra || !barra.classList.contains("grafica-herramientas")) {
            barra = document.createElement("div");
            barra.className = "grafica-herramientas";
            barra.innerHTML =
                '<button type="button" data-accion="acercar" title="Acercar" aria-label="Acercar"><i class="material-icons">zoom_in</i></button>' +
                '<button type="button" data-accion="alejar" title="Alejar" aria-label="Alejar"><i class="material-icons">zoom_out</i></button>' +
                '<button type="button" data-accion="restablecer" title="Ver todo" aria-label="Ver todo el periodo"><i class="material-icons">zoom_out_map</i></button>' +
                '<label class="grafica-fecha" title="Ir a una fecha"><i class="material-icons">event</i><input type="date" data-accion="fecha" aria-label="Ir a una fecha"></label>' +
                '<span class="grafica-separador"></span>' +
                '<button type="button" data-accion="datos" title="Exportar datos (CSV)" aria-label="Exportar datos"><i class="material-icons">file_download</i></button>' +
                '<button type="button" data-accion="imagen" title="Guardar imagen (PNG)" aria-label="Guardar imagen"><i class="material-icons">image</i></button>';
            contenedor.parentNode.insertBefore(barra, contenedor);
            barra.addEventListener("click", evento => {
                const boton = evento.target.closest("button[data-accion]");
                const grafica = boton && Chart.getChart(canvas);
                if (!grafica) return;
                evento.stopPropagation();
                const accion = boton.getAttribute("data-accion");
                if (accion === "acercar") grafica.zoom(1.5);
                else if (accion === "alejar") grafica.zoom(1 / 1.5);
                else if (accion === "restablecer") grafica.resetZoom();
                else if (accion === "datos") exportarDatosDeGrafica(grafica);
                else if (accion === "imagen") guardarImagenDeGrafica(grafica);
            });
            // El calendario nativo no siempre se abre al tocar el campo (Chrome de escritorio): se pide explicitamente.
            barra.querySelector('input[data-accion="fecha"]').addEventListener("click", evento => {
                try { if (evento.target.showPicker) evento.target.showPicker(); } catch (error) { /* sin calendario emergente */ }
            });
            barra.querySelector('input[data-accion="fecha"]').addEventListener("change", evento => {
                const grafica = Chart.getChart(canvas);
                if (grafica) irAFechaDeGrafica(grafica, evento.target.value);
            });
        }
        // Rango del selector de fecha = periodo de la grafica
        const grafica = Chart.getChart(canvas);
        const datos = grafica ? registrosDeGrafica.get(grafica) : null;
        const entrada = barra.querySelector('input[data-accion="fecha"]');
        if (datos && datos.logs.length) {
            const iso = l => { const k = String(l.date || "").substring(0, 8); return k.length === 8 ? `${k.substring(0, 4)}-${k.substring(4, 6)}-${k.substring(6, 8)}` : ""; };
            entrada.min = iso(datos.logs[0]);
            entrada.max = iso(datos.logs[datos.logs.length - 1]);
            entrada.value = "";
        }
    };

    const getConfiguredRange = (sensorIndex, chartType) => {
        const index = Number(sensorIndex);
        if (!Number.isInteger(index) || index < 0 || index > 9) return null;

        const sensor = $scope.actualSystem?.sensors?.[`S${index}`];
        const settings = chartType === "humidity" ? sensor?.h : sensor?.t;
        const hasMin = settings?.minValue !== null && settings?.minValue !== undefined && settings?.minValue !== "";
        const hasMax = settings?.maxValue !== null && settings?.maxValue !== undefined && settings?.maxValue !== "";
        const min = Number(settings?.minValue);
        const max = Number(settings?.maxValue);

        return hasMin && hasMax && Number.isFinite(min) && Number.isFinite(max) && min < max
            ? { min, max }
            : null;
    };

    const drawNeveraBands = (ctx, chartArea, yScale, chartType, sensorIndex) => {
        const range = getConfiguredRange(sensorIndex, chartType);
        const graphMin = yScale.min;
        const graphMax = yScale.max;
        if (!range) {
            drawBand(ctx, chartArea, yScale, graphMin, graphMax,
                'rgba(128, 128, 128, 0.12)', 'Sin límites configurados', 'rgba(80, 80, 80, 0.9)');
            return;
        }

        const isHumidity = chartType === "humidity";
        drawBand(ctx, chartArea, yScale, graphMin, range.min,
            isHumidity ? 'rgba(255, 193, 7, 0.15)' : 'rgba(0, 123, 255, 0.15)',
            isHumidity ? 'Baja' : 'Temperatura baja',
            isHumidity ? 'rgba(183, 138, 2, 0.9)' : 'rgba(0, 123, 255, 0.9)');
        drawBand(ctx, chartArea, yScale, range.min, range.max,
            'rgba(40, 167, 69, 0.15)', isHumidity ? 'Adecuada' : 'Temperatura normal',
            'rgba(40, 167, 69, 0.9)');
        drawBand(ctx, chartArea, yScale, range.max, graphMax,
            isHumidity ? 'rgba(0, 123, 255, 0.15)' : 'rgba(255, 123, 0, 0.15)',
            isHumidity ? 'Alta' : 'Temperatura alta',
            isHumidity ? 'rgba(0, 123, 255, 0.9)' : 'rgba(255, 13, 0, 0.9)');

        drawThresholdLine(ctx, yScale, "SHT2", chartType, chartArea, range.min,
            'rgba(54, 162, 235, 0.9)', 'Mín');
        drawThresholdLine(ctx, yScale, "SHT2", chartType, chartArea, range.max,
            'rgba(255, 99, 132, 0.9)', 'Máx');
    };

    const drawChartBackground = (threshold, canvas, charts, sensorType, chartType, sensorIndex) => {
        
            // Agregar franjas de humedad para gráficos de humedad del suelo y humedad ambiental
            // if (chartType === 'moisture' || chartType === 'temperature') {
                // console.log('Dibujando franjas para humedad - chartType:', chartType);
                const drawBands = () => {
                    const ctx = canvas.getContext('2d');
                    const chart = charts;
                    if (!chart || !chart.chartArea) {
                        requestAnimationFrame(drawBands);
                        return;
                    }
                    const yScale = chart.scales.y;
                    const chartArea = chart.chartArea;
                    
                    // Dibujar las tres franjas con etiquetas según el tipo de gráfico
                    if (esTipoNevera($scope.actualSystem.type) && (chartType === "humidity" || chartType === "temperature")) {
                        drawNeveraBands(ctx, chartArea, yScale, chartType, sensorIndex);
                    } else if (chartType === 'moisture' && (sensorType === 'WM' || sensorType === 'WM3')) {
                        // REQ-126: mismas zonas que la tabla (cb): < 10 azul, < 30 verde, < 60 amarillo, 60+ rojo.
                        // El eje esta en % de agua disponible (formulas.cbToPercent: 10 cb = 80 %, 30 cb = 60 %, 60 cb = 40 %).
                        drawBand(ctx, chartArea, yScale, 80, 100, 'rgba(30, 136, 229, 0.15)', 'Saturado (< 10 cb) - No regar', 'rgba(30, 136, 229, 0.9)');
                        drawBand(ctx, chartArea, yScale, 60, 80, 'rgba(46, 125, 50, 0.15)', 'Adecuado (10-30 cb)', 'rgba(46, 125, 50, 0.9)');
                        drawBand(ctx, chartArea, yScale, 40, 60, 'rgba(249, 168, 37, 0.18)', 'Secándose (30-60 cb) - Programar riego', 'rgba(170, 110, 0, 0.95)');
                        drawBand(ctx, chartArea, yScale, 0, 40, 'rgba(211, 47, 47, 0.15)', 'Seco (60+ cb) - Regar', 'rgba(211, 47, 47, 0.9)');
                        // Dibujar línea de umbral de riego
                    } else if (sensorType === 'Psi') {
                        // Etiquetas para temperatura
                        drawBand(ctx, chartArea, yScale, 10, 100, 'rgba(40, 167, 69, 0.15)', 'Encendido', 'rgba(40, 167, 69, 0.9)');
                        drawBand(ctx, chartArea, yScale, 0, 10, 'rgba(255, 123, 0, 0.15)', 'Apagado', 'rgba(255, 13, 0, 0.9)');
                        // Dibujar línea de umbral de helada
                        drawThresholdLine(ctx, yScale, sensorType, chartType, chartArea, 3, 'rgba(255, 13, 0, 0.8)', 'Presión mínima (1psi)');
                    } else if (chartType === 'moisture') {
                        // REQ-126: segun la capacidad de campo del sensor (umbral "No regar") y su umbral de riego.
                        const hum = __modulo("historial").limitesDeHumedad($scope.actualSystem?.sensors?.[`S${sensorIndex}`]);
                        drawBand(ctx, chartArea, yScale, hum.cc, 100, 'rgba(30, 136, 229, 0.15)', `Sobre capacidad de campo (${hum.cc} %)`, 'rgba(30, 136, 229, 0.9)');
                        drawBand(ctx, chartArea, yScale, hum.riego, hum.cc, 'rgba(46, 125, 50, 0.15)', 'Humedad adecuada', 'rgba(46, 125, 50, 0.9)');
                        drawBand(ctx, chartArea, yScale, 0, hum.riego, 'rgba(211, 47, 47, 0.15)', `Regar (< ${hum.riego} %)`, 'rgba(211, 47, 47, 0.9)');
                    } else if (chartType === 'humidity') {
                        // Etiquetas para humedad del suelo
                        drawBand(ctx, chartArea, yScale, 60, 100, 'rgba(0, 123, 255, 0.15)', 'Alta', 'rgba(0, 123, 255, 0.9)');
                        drawBand(ctx, chartArea, yScale, 40, 60, 'rgba(40, 167, 69, 0.15)', 'Adecuada', 'rgba(40, 167, 69, 0.9)');
                        drawBand(ctx, chartArea, yScale, 0, 40, 'rgba(255, 193, 7, 0.15)', 'Baja', 'rgba(255, 131, 7, 0.39)');
                    } else if (chartType === 'temperature') {
                        // Etiquetas para temperatura
                        if ((sensorType === 'WM' || sensorType === 'WM3') || sensorType === 'SHT4' || sensorType === 'Ms') {
                            // REQ-126: umbrales del sensor (o 2 y 20 °C): < Tmin azul, entre medias verde, Tmax+ rojo
                            const tem = __modulo("historial").limitesDeTemperatura($scope.actualSystem?.sensors?.[`S${sensorIndex}`]);
                            drawBand(ctx, chartArea, yScale, tem.max, yScale.max, 'rgba(211, 47, 47, 0.15)', `Calor (≥ ${tem.max} °C)`, 'rgba(211, 47, 47, 0.9)');
                            drawBand(ctx, chartArea, yScale, tem.min, tem.max, 'rgba(46, 125, 50, 0.15)', 'Temperatura adecuada', 'rgba(46, 125, 50, 0.9)');
                            drawBand(ctx, chartArea, yScale, yScale.min, tem.min, 'rgba(30, 136, 229, 0.15)', `Frío (< ${tem.min} °C)`, 'rgba(30, 136, 229, 0.9)');
                            // Dibujar línea de umbral de helada
                            drawThresholdLine(ctx, yScale, sensorType, chartType, chartArea, threshold, 'rgba(54, 162, 235, 0.8)', 'Umbral Helada');
                        } else if (sensorType === 'SHT2') {
                            drawBand(ctx, chartArea, yScale, 3, 10, 'rgba(255, 123, 0, 0.15)', 'Muy caliente', 'rgba(255, 13, 0, 0.9)');
                            drawBand(ctx, chartArea, yScale, 0, 3, 'rgba(40, 167, 69, 0.15)', 'Normal', 'rgba(40, 167, 69, 0.9)');
                            drawBand(ctx, chartArea, yScale, -5, 0, 'rgba(0, 123, 255, 0.15)', 'Muy Fria', 'rgba(0, 123, 255, 0.9)');
                            // Dibujar línea de umbral de helada
                            drawThresholdLine(ctx, yScale, sensorType, chartType, chartArea, 3, 'rgba(255, 13, 0, 0.8)', 'Tmín');
                            drawThresholdLine(ctx, yScale, sensorType, chartType, chartArea, 0, 'rgba(54, 162, 235, 0.8)', 'Tmáx');
                        }
                    }
                };
                
                drawBands();
            // } else {
            //     // console.log('No se dibujan franjas porque chartType no es moisture ni humidity');
            // }
        
    }

    // Función para dibujar una franja
    const drawBand = (ctx, chartArea, yScale, yMin, yMax, color, label, labelColor) => {
        const visibleMin = Math.max(yScale.min, Number(yMin));
        const visibleMax = Math.min(yScale.max, Number(yMax));
        if (!Number.isFinite(visibleMin) || !Number.isFinite(visibleMax) || visibleMax <= visibleMin) return;

        const yTop = yScale.getPixelForValue(visibleMax);
        const yBottom = yScale.getPixelForValue(visibleMin);
        
        // console.log(`Dibujando franja ${label}: yTop=${yTop}, yBottom=${yBottom}`);
        
        // Dibujar rectángulo de fondo
        ctx.fillStyle = color;
        ctx.fillRect(chartArea.left, yTop, chartArea.width, yBottom - yTop);
        
        // Dibujar etiqueta
        ctx.fillStyle = labelColor;
        ctx.font = 'bold 12px Arial';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(label, chartArea.left + 5, yTop + 5);
    };
                        
    // Función para dibujar una línea horizontal de umbral
    const drawThresholdLine = (ctx, yScale, sensorType, chartType, chartArea, thresholdValue, color, label) => {
        thresholdValue = Number(thresholdValue);
        if (!Number.isFinite(thresholdValue) || thresholdValue < yScale.min || thresholdValue > yScale.max) return;
        const yPosition = yScale.getPixelForValue(thresholdValue);
        label = `${label}: ${thresholdValue}${sensorType === 'Psi' ? 'psi' : chartType === 'temperature' ? '°C' : '%'}`;
        
        // console.log(`Dibujando línea umbral ${label}: y=${yPosition}, value=${thresholdValue}`);
        
        // Dibujar línea horizontal discontinua
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(chartArea.left, yPosition);
        ctx.lineTo(chartArea.left + chartArea.width, yPosition);
        ctx.stroke();
        ctx.setLineDash([]); // Reset line dash
        
        // Dibujar etiqueta de la línea
        ctx.fillStyle = color;
        ctx.font = 'bold 11px Arial';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(label, chartArea.left + chartArea.width - 5, yPosition - 5);
    };
                        
    const skipped = (ctx, value) => ctx.p0.skip || ctx.p1.skip ? value : undefined;

    const getDataArray = (_moisture, _humidity, _temp_min, _temp_max,  _temperature, _labels, chartType = 'moisture') => {
        // Dataset para moisture con color azul
        let moisture = {
            label: 'Humedad del Suelo',
            data: _moisture,
            cubicInterpolationMode: 'monotone',
            tension: 0.4,
            borderWidth: 2,
            borderColor: 'rgb(54, 162, 235)',
            backgroundColor: 'rgba(54, 162, 235, 0.2)',
            type: 'line',
            segment: {
            borderDash: ctx => skipped(ctx, [3, 3]),
            },
            spanGaps: true,
            pointRadius: 0
        }
        // Dataset para humidity con color verde
        let humidity = {
            label: 'Humedad Ambiental',
            data: _humidity,
            cubicInterpolationMode: 'monotone',
            tension: 0.4,
            borderWidth: 2,
            borderColor: 'rgb(75, 192, 192)',
            backgroundColor: 'rgba(75, 192, 192, 0.2)',
            type: 'line',
            segment: {
            borderDash: ctx => skipped(ctx, [3, 3]),
            },
            spanGaps: true,
            pointRadius: 0
        }
        // Dataset para temperature con color rojo
        let temperature = {
            label: 'Temperatura Promedio',
            data: _temperature,
            cubicInterpolationMode: 'monotone',
            tension: 0.4,
            borderWidth: 2,
            borderColor: 'rgb(255, 99, 132)',
            backgroundColor: 'rgba(255, 99, 132, 0.2)',
            type: 'line',
            segment: {
            borderDash: ctx => skipped(ctx, [3, 3]),
            },
            spanGaps: true,
            pointRadius: 0
        }
        // Dataset para temperatura máxima con color naranja
        let tempMax = {
            label: 'Temperatura Máxima',
            data: _temp_max,
            cubicInterpolationMode: 'monotone',
            tension: 0.4,
            borderWidth: 2,
            borderColor: 'rgb(255, 159, 64)',
            backgroundColor: 'rgba(255, 159, 64, 0.2)',
            type: 'line',
            segment: {
            borderDash: ctx => skipped(ctx, [3, 3]),
            },
            borderDash: [6, 6],
            spanGaps: true,
            pointRadius: 0
        }
        // Dataset para temperatura mínima con color azul claro
        let tempMin = {
            label: 'Temperatura Mínima',
            data: _temp_min,
            cubicInterpolationMode: 'monotone',
            tension: 0.4,
            borderWidth: 2,
            borderColor: 'rgb(54, 162, 235)',
            backgroundColor: 'rgba(54, 162, 235, 0.2)',
            type: 'line',
            segment: {
            borderDash: ctx => skipped(ctx, [3, 3]),
            },
            borderDash: [6, 6],
            spanGaps: true,
            pointRadius: 0
        }
        
        // Retornar solo el dataset seleccionado
        let selectedDatasets;
        switch(chartType) {
            case 'temperatureHumidity':
                temperature.yAxisID = 'y';
                humidity.yAxisID = 'yHumidity';
                selectedDatasets = [temperature, humidity];
                break;
            case 'humidity':
                selectedDatasets = [humidity];
                break;
            case 'temperature':
                selectedDatasets = [temperature, tempMax, tempMin];
                break;
            case 'moisture':
            default:
                selectedDatasets = [moisture];
                break;
        }
        
        return {
            labels: _labels,
            datasets: selectedDatasets
        }
        
        // Código original comentado que retornaba todos los datasets:
        // return {
        //     labels: _labels,
        //     datasets: [moisture, humidity, temperature]
        // }
    }

    // const getOptions = (_title) => {
    // Código original modificado: ahora oculta leyenda y título y acepta chartType para fondo de humedad
    const getDynamicScaleBounds = (values, margin, absoluteMin = null, absoluteMax = null) => {
        const numericValues = values
            .filter(value => value !== null && value !== "" && Number.isFinite(Number(value)))
            .map(Number);
        if (!numericValues.length) return null;

        let min = Math.round(Math.min(...numericValues) - margin);
        let max = Math.round(Math.max(...numericValues) + margin);
        if (absoluteMin !== null) min = Math.max(absoluteMin, min);
        if (absoluteMax !== null) max = Math.min(absoluteMax, max);
        return { min, max };
    };

    const getOptions = (_title, chartType = 'moisture', sensorType, weatherIcons = [], scaleValues = []) => {
        // Definir escalas fijas según el tipo de gráfico
        let yScaleConfig;
        switch(chartType) {
            case 'temperatureHumidity': {
                const combinedTemperatureBounds = getDynamicScaleBounds(scaleValues.temperature || [], 5);
                yScaleConfig = {
                    beginAtZero: false,
                    type: 'linear',
                    position: 'left',
                    min: combinedTemperatureBounds ? combinedTemperatureBounds.min : -5,
                    max: combinedTemperatureBounds ? combinedTemperatureBounds.max : 10,
                    title: { display: true, text: 'Temperatura (°C)' },
                    ticks: { stepSize: 1 }
                };
                break;
            }
            case 'humidity':
                const humidityBounds = esTipoNevera($scope.actualSystem.type)
                    ? getDynamicScaleBounds(scaleValues, 10, 0, 100)
                    : null;
                yScaleConfig = {
                    beginAtZero: !humidityBounds,
                    type: 'linear',
                    min: humidityBounds ? humidityBounds.min : 0,
                    max: humidityBounds ? humidityBounds.max : 100,
                    ticks: {
                        stepSize: 10
                    }
                };
                break;
            case 'temperature':
                const temperatureBounds = esTipoNevera($scope.actualSystem.type)
                    ? getDynamicScaleBounds(scaleValues, 5)
                    : null;
                yScaleConfig = {
                    beginAtZero: false,
                    type: 'linear',
                    min: temperatureBounds ? temperatureBounds.min : (esTipoNevera($scope.actualSystem.type) ? -5 : -10),
                    max: temperatureBounds ? temperatureBounds.max : (esTipoNevera($scope.actualSystem.type) ? 10 : 50),
                    ticks: {
                        stepSize: esTipoNevera($scope.actualSystem.type) ? 1 : 5
                    }
                };
                break;
            case 'moisture':
                if ((sensorType === 'WM' || sensorType === 'WM3')) {
                    // REQ-127: eje en % de agua disponible, rotulado con su tension (cb), inversa exacta de cbToPercent
                    // (antes 50 % decia 40 cb y 10 % decia 200 cb). Un tick cada 10 %.
                    yScaleConfig =  {
                        type: 'linear',
                        min: 0,
                        max: 100,
                        title: { display: true, text: 'Tensión (cb)' },
                        ticks: {
                            stepSize: 10,
                            callback: value => String(Math.round(__modulo("historial").cbDeAguaDisponible(value)))
                        }
                    }
                } else {
                    yScaleConfig = {
                        beginAtZero: true,
                        type: 'linear',
                        min: 0,
                        max: 100,
                        ticks: {
                            stepSize: 10
                        }
                    };
                }
                break;
            default:
                yScaleConfig = {
                    beginAtZero: true,
                    type: 'linear',
                    min: 0,
                    max: 100,
                    ticks: {
                        stepSize: 10
                    }
                };
                break;
        }

        let options = {
            responsive: true,
            maintainAspectRatio: false,
            layout: {
                padding: {
                    top: weatherIcons.length ? 34 : 0
                }
            },
            scales: chartType === 'temperatureHumidity' ? {
                y: yScaleConfig,
                yHumidity: {
                    beginAtZero: true,
                    type: 'linear',
                    position: 'right',
                    min: 0,
                    max: 100,
                    title: { display: true, text: 'Humedad (%)' },
                    grid: { drawOnChartArea: false },
                    ticks: { stepSize: 10 }
                }
            } : { y: yScaleConfig },
            onClick: (e) => {
                // REQ-096: en Chart.js 4 `e` es un ChartEvent (sin stopPropagation): el evento del navegador es e.native.
                // Antes cada toque en la grafica lanzaba un error.
                if (e && e.native && e.native.stopPropagation) e.native.stopPropagation();
            },
            // REQ-093: al tocar o pasar por cualquier punto de la grafica se ven todas las series en ese momento
            // (antes habia que acertar al punto exacto de la linea).
            interaction: { mode: "index", intersect: false },
            plugins: {
                chartWeather: {
                    icons: weatherIcons
                },
                tooltip: {
                    enabled: true,
                    callbacks: {
                        title: items => items.length ? fechaDelPunto(items[0].chart, items[0].dataIndex) : "",
                        label: item => {
                            const valor = item.parsed && item.parsed.y;
                            if (valor === null || valor === undefined || !Number.isFinite(valor)) return `${item.dataset.label}: sin dato`;
                            if (item.dataset.aguaDisponible) {   // REQ-127
                                const cb = __modulo("historial").cbDeAguaDisponible(valor);
                                return `${item.dataset.label}: ${Math.round(valor)} % (≈ ${Math.round(cb)} cb)`;
                            }
                            return `${item.dataset.label}: ${Math.round(valor * 10) / 10}`;
                        }
                    }
                },
                // Código original comentado que mostraba la leyenda con funcionalidad de clic:
                // legend: {
                //     onClick: (e, legendItem, legend) => {
                //         const index = legendItem.datasetIndex;
                //         const ci = legend.chart;
                //         const meta = ci.getDatasetMeta(index);
                //         
                //         // Toggle the visibility of the dataset
                //         meta.hidden = meta.hidden === null ? !ci.data.datasets[index].hidden : null;
                //         
                //         // Update the chart
                //         ci.update();
                //     }
                // },
                // Ocultar leyenda
                legend: {
                    display: chartType === 'temperatureHumidity',
                    position: 'top'
                },
                // Código original comentado que mostraba el título:
                // title: {
                //     display: true,
                //     text: _title
                // },
                // Ocultar título
                title: {
                    display: false
                },
                zoom: {
                    zoom: {
                        wheel: {
                            enabled: true
                        },
                        pinch: {
                            enabled: true
                        },
                        mode: 'x'
                    },
                    pan: {
                        enabled: true,
                        mode: 'x'
                    },
                    // REQ-093: sin salirse de los datos y con al menos 3 puntos a la vista.
                    limits: { x: { min: "original", max: "original", minRange: 3 } }
                }
            }
        };

        return options;
    }

    const filtroPasoBajo = (valores, factorDeSuavizado) => {
        let valorSuavizado = valores[0];
        for (let i = 1; i < valores.length; i++) {
            valorSuavizado = valorSuavizado * factorDeSuavizado + valores[i] * (1 - factorDeSuavizado);
            valores[i] = valorSuavizado;
        }
        return valores;
    }

    const filtrarDatos = (data, iter) => {
        for (let i = 0; i < iter; i++) {
            data = filtroPasoBajo(data, 0.2);
        }
        return data;
    }

    // #endregion Chart.js

    // #region PERFIL (REQ-023: menu de usuario, perfil y planes)

    const reglasPerfil = () => __modulo("perfil");

    $scope.opcionesProblemas = reglasPerfil().OPCIONES.problemas;
    $scope.opcionesInversion = reglasPerfil().OPCIONES.inversion;
    $scope.opcionesDecision = reglasPerfil().OPCIONES.decision;
    $scope.opcionesEntrevista = reglasPerfil().OPCIONES.entrevista;
    $scope.opcionesRol = reglasPerfil().OPCIONES.rol;
    $scope.planes = reglasPerfil().PLANES;
    // Valores definidos desde el arranque: un ng-model undefined en un <select> hace que
    // la directiva select reviente en writeValue (REQ-014) durante el $digest inicial.
    $scope.perfil = reglasPerfil().perfilDesdeUsuario(null, null);
    $scope.problemasSeleccionados = {};
    $scope.planActual = reglasPerfil().planPorId(null);

    const abrirModal = (id) => {
        const elemento = document.getElementById(id);
        if (!elemento) return;
        const modal = M.Modal.getInstance(elemento) || M.Modal.init(elemento);
        modal.open();
    };

    const cerrarModal = (id) => {
        const elemento = document.getElementById(id);
        if (!elemento) return;
        const modal = M.Modal.getInstance(elemento);
        if (modal) modal.close();
    };

    // REQ-036: el menu de usuario vive en el menu lateral; el avatar solo lo abre.

    // Foto de Google: siempre que se pueda, la foto. Si no carga, se reintenta con otra URL de
    // la misma foto; la inicial solo aparece si tambien falla el reintento (y se deja traza).
    $scope.fotoUsuarioFallo = false;
    $scope.marcarFotoFallida = (img) => {
        const original = $scope.authUser && $scope.authUser.photoURL;
        console.warn("[perfil] no cargo la foto:", img && img.src);
        const alternativa = reglasPerfil().fotoAlternativa(original);
        if (img && alternativa && img.dataset.reintento !== "1") {
            img.dataset.reintento = "1";
            img.src = alternativa;
            return;
        }
        $scope.$evalAsync(() => { $scope.fotoUsuarioFallo = true; });
    };

    $scope.inicialDelUsuario = () => {
        const usuario = $scope.authUser || {};
        const texto = String(usuario.displayName || usuario.email || "?").trim();
        return texto ? texto.charAt(0).toUpperCase() : "?";
    };

    // Plan guardado en el perfil, o el gratuito si nunca eligio uno.
    $scope.planDelUsuario = () => reglasPerfil().planPorId($scope.userProfile && $scope.userProfile.plan);


    $scope.abrirPerfil = () => {
        $scope.perfil = reglasPerfil().perfilDesdeUsuario($scope.authUser, $scope.userProfile);
        $scope.problemasSeleccionados = {};
        $scope.perfil.problemas.forEach(nombre => {
            if (nombre.indexOf("Otros:") === 0) {
                $scope.problemasSeleccionados["Otros"] = true;
                $scope.perfil.otrosProblemas = nombre.slice(6).trim();
            } else {
                $scope.problemasSeleccionados[nombre] = true;
            }
        });
        $scope.perfilError = null;
        $scope.perfilGuardando = false;
        abrirModal("modalMiPerfil");
    };

    // REQ-052: fases fenologicas del selector (conserva lo escrito antes como texto libre).
    $scope.fasesConActual = (actual) => __modulo("cultivos").fasesConActual(actual);

    // REQ-144: invernaderos con varios cultivos por sensor (sensor.cultures; el primero tambien en culture)
    $scope.prepararCultivos = (sensor) => {
        if (!sensor || Array.isArray(sensor.cultures)) return;
        sensor.cultures = __modulo("cultivos").cultivosDeSensor(sensor);
        if (!sensor.cultures.length) sensor.cultures.push({ culture: "", phenologicalStage: "" });
    };
    // misma lista (misma referencia) en cada ciclo de AngularJS
    $scope.cultivosEditables = (sensor) => { $scope.prepararCultivos(sensor); return sensor ? sensor.cultures : []; };
    $scope.agregarCultivo = (sensor) => {
        $scope.prepararCultivos(sensor);
        sensor.cultures.push({ culture: "", phenologicalStage: "" });
    };
    $scope.quitarCultivo = (sensor, indice) => {
        if (!sensor || !Array.isArray(sensor.cultures)) return;
        sensor.cultures.splice(indice, 1);
        if (!sensor.cultures.length) sensor.cultures.push({ culture: "", phenologicalStage: "" });
    };
    const normalizarCultivosSiInvernadero = (sensor) => {
        if ($scope.actualSystem && $scope.actualSystem.type === "Invernadero") __modulo("cultivos").normalizarCultivosDeSensor(sensor);
    };

    // REQ-057: los paneles de "Sistema" (componentes) piden abrir un modal por su id: dentro de un
    // componente no funciona `modal-trigger` (su plantilla llega despues de M.AutoInit).
    $scope.abrirVentana = (id) => abrirModal(id);

    // REQ-050: Notificaciones como modal (antes una pantalla completa).
    // ===================== REQ-109: resumen de cada equipo y reloj de la barra =====================
    // El resumen se recalcula solo cuando cambian el log, el estado o los ajustes del equipo (cache por objeto).
    const cacheDeResumen = new WeakMap();
    const reglasDeResumen = () => ({ panel: __modulo("panel"), humedad: __modulo("humedad"), medidor: __modulo("medidor") });

    $scope.resumenDeEquipo = (sistema) => {
        if (!sistema) return {};
        const huella = [sistema.log, sistema.status, sistema.plots, sistema.sensors, sistema.tempUnit];
        const previo = cacheDeResumen.get(sistema);
        if (previo && previo.huella.every((v, i) => v === huella[i])) return previo.resumen;
        let opciones = {};
        if (sistema.type == "Sensor" || esTipoNevera(sistema.type)) {
            const antiguedad = antiguedadDeRed(sistema);
            opciones = { lecturaVieja: antiguedad.vieja, antiguedad: antiguedad.vieja ? __modulo("estado").textoAntiguedad(antiguedad.horas) : "" };
        }
        const resumen = __modulo("resumen").resumenDeEquipo(sistema, reglasDeResumen(), opciones);
        cacheDeResumen.set(sistema, { huella, resumen });
        return resumen;
    };

    $scope.horaDeRegistro = (fecha) => __modulo("resumen").fechaCorta(fecha).hora;

    // ===================== REQ-114: resumen (pagina de entrada) =====================
    // La pantalla principal ("listado") alterna entre Resumen (entrada) y Equipos (las tarjetas).
    $scope.vistaPrincipal = "resumen";
    $scope.cambiarVistaPrincipal = (vista) => { $scope.vistaPrincipal = vista === "equipos" ? "equipos" : "resumen"; };

    // REQ-115: "Agregar equipo" desde las sugerencias (el mismo formulario que el boton +)
    $scope.agregarEquipoDesdeResumen = () => {
        $scope.createNewDevice();
        abrirModal("modalNuevoEquipo");
    };
    const appInstalada = () => {
        try { return !!(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true; }
        catch (error) { return false; }
    };

    $scope.abrirEquipoDesdeResumen = (clave) => {
        const sistema = $scope.systems && $scope.systems[clave];
        if (!sistema) return;
        $scope.selectSystem(sistema);
        $scope.showWindow("sistema");
    };

    const depsDeTablero = () => ({ cultivos: __modulo("cultivos"), decision: __modulo("decision"), agua: __modulo("agua"), estado: __modulo("estado"), resumen: __modulo("resumen"), panel: __modulo("panel"), humedad: __modulo("humedad"), medidor: __modulo("medidor"), geo: __modulo("geo"), frio: __modulo("frio") });   // REQ-138: frio (reposo)

    // Umbral de helada: el minimo configurado en los sensores (°C); si no hay, 2 °C.
    const umbralDeHelada = () => {
        const minimos = [];
        Object.values($scope.systems || {}).forEach(s => Object.keys((s && s.sensors) || {}).forEach(k => {
            const v = Number(s.sensors[k] && s.sensors[k].t && s.sensors[k].t.minValue);
            if (/^S\d+$/.test(k) && s.sensors[k].t && s.sensors[k].t.minValue !== "" && Number.isFinite(v)) minimos.push(v);
        }));
        return minimos.length ? Math.max(...minimos) : 2;
    };

    // Cache: se recalcula solo si cambia algun equipo (log, estado, ajustes), el pronostico, los eventos o la bandeja
    // (con un objeto nuevo en cada digest, AngularJS entraria en bucle).
    let cacheTablero = { huella: null, datos: null, hoy: [] };
    const huellaDelTablero = () => {
        const sistemas = Object.values($scope.systems || {});
        return sistemas.map(s => s && s.log).concat(sistemas, sistemas.map(s => s && s.status), sistemas.map(s => s && s.plots),
            sistemas.map(s => s && s.sensors), [pronosticoNoche, pronosticoClima, meteoDiario, registrosDeRiego, climaPorCelda, climaPorEstacion, ndviPorParcela, eventosDelDia, bandejaLista, $scope.sinEquipos, $scope.listOfCultures, new Date().toDateString()]);
    };
    const actualizarTablero = () => {
        const huella = huellaDelTablero();
        const previa = cacheTablero.huella;
        if (previa && previa.length === huella.length && previa.every((v, i) => v === huella[i])) return;
        const tablero = __modulo("tablero");
        const umbral = umbralDeHelada();
        const datos = tablero.tablero($scope.systems, depsDeTablero(), { resumenDe: $scope.resumenDeEquipo, pronostico: pronosticoNoche, clima: pronosticoClima, meteoDiario, registrosDeRiego, climaPorCelda, climaPorEstacion, ndviPorParcela, umbralHelada: umbral, catalogoCultivos: $scope.listOfCultures,   // REQ-207
           
            sinEquipos: !!$scope.sinEquipos, instalada: appInstalada(), ahora: Date.now(), notificaciones: bandejaLista });   // REQ-156: plagas
        pedirDatosDeParcelas(datos.parcelasGeo || []);   // REQ-195: clima por zona, estacion y NDVI de cada parcela
        if ((datos.parcelasGeo || []).length) cargarCultivosSiFaltan();   // REQ-207: Kc y NDVI esperado de cada cultivo
        cacheTablero = {
            huella,
            datos,
            hoy: tablero.lineaDeHoy(eventosDelDia, bandejaLista, pronosticoNoche, Date.now(), umbral, datos.reposo)   // REQ-138
        };
    };
    $scope.tableroActual = () => { actualizarTablero(); return cacheTablero.datos; };
    $scope.hoyActual = () => { actualizarTablero(); return cacheTablero.hoy; };

    // "Hoy": eventos por cambio de estado de cada equipo, guardados por usuario en este dispositivo (solo los de hoy).
    let eventosDelDia = [];
    let eventosCargados = null;
    const ultimoResumen = {};
    const claveDeEventos = () => "dta-eventos:" + (($scope.authUser && $scope.authUser.email) || "sin-sesion");
    const cargarEventos = () => {
        const correo = ($scope.authUser && $scope.authUser.email) || "sin-sesion";
        if (eventosCargados === correo) return;
        eventosCargados = correo;
        let guardados = [];
        try { guardados = JSON.parse(localStorage.getItem(claveDeEventos()) || "[]") || []; } catch (error) { guardados = []; }
        const hoy = new Date().toDateString();
        eventosDelDia = guardados.filter(e => new Date(e.instante).toDateString() === hoy);
    };
    const registrarCambioDeEquipo = (sistema) => {
        if (!sistema || !sistema.key) return;
        cargarEventos();
        const ahora = $scope.resumenDeEquipo(sistema);
        const evento = __modulo("tablero").eventoDeCambio(sistema, ultimoResumen[sistema.key], ahora, Date.now());
        ultimoResumen[sistema.key] = { estado: ahora.estado, linea: ahora.linea };
        if (!evento) return;
        eventosDelDia = [evento].concat(eventosDelDia).slice(0, 50);
        try { localStorage.setItem(claveDeEventos(), JSON.stringify(eventosDelDia)); } catch (error) { /* solo en memoria */ }
    };

    // Pronostico de la noche (Open-Meteo, gratuito): en la ubicacion del primer equipo con coordenadas; cada 3 h.
    let pronosticoNoche = null;
    let pronosticoClima = null;   // REQ-193: calor, lluvia y viento de las proximas 24 h
    let meteoDiario = null;       // REQ-194: { et0, lluvia, dias } (mm, sumas de los ultimos 3 dias) de Open-Meteo
    // REQ-194: registros de los ultimos 3 dias y de hoy de los pivotes con caudal (una vez cada 30 min por equipo). Objeto nuevo en cada
    // cambio para que el resumen lo note (huella).
    let registrosDeRiego = {};

    // ===================== REQ-195: datos de cada parcela para el motor de decision =====================
    // Objetos nuevos en cada cambio (la huella del resumen los compara por referencia).
    let climaPorCelda = {};      // "lat,lng" (0.1°) -> { et0Hoy, lluviaProx, lluvia24 } (Open-Meteo)
    let climaPorEstacion = {};   // clave de la red -> { et0, lluvia, nombre } (estacion asociada, WS/meteo)
    let ndviPorParcela = {};     // id de la parcela -> { valor, fecha }
    const climaPedido = {}, estacionesPedidas = {}, ndviPedido = {};
    let ndviEnCurso = 0;
    const NDVI_VIGENCIA = 3 * 86400000, NDVI_MAXIMO_POR_SESION = 30;
    const guardarLocal = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } };
    const leerLocal = k => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
    const fechaCorta = ms => { const d = new Date(ms); return d.getDate() + " " + ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][d.getMonth()]; };

    const pedirClimaDeCeldas = (celdas) => {
        const nuevas = celdas.filter(c => !climaPedido[c] || Date.now() - climaPedido[c] > 3 * 3600000).slice(0, 40);
        if (!nuevas.length) return;
        nuevas.forEach(c => { climaPedido[c] = Date.now(); });
        const lat = nuevas.map(c => c.split(",")[0]).join(","), lng = nuevas.map(c => c.split(",")[1]).join(",");
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
            "&daily=et0_fao_evapotranspiration,precipitation_sum&past_days=1&forecast_days=4&timeformat=unixtime&timezone=auto";
        fetch(url).then(r => r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))).then(datos => {
            const lista = Array.isArray(datos) ? datos : [datos];
            const nuevo = Object.assign({}, climaPorCelda);
            lista.forEach((d, i) => {
                const dia = (d && d.daily) || {};
                const et0 = (dia.et0_fao_evapotranspiration || []).map(Number), lluvia = (dia.precipitation_sum || []).map(Number);
                // con past_days=1: [ayer, hoy, mañana, ...]
                const prox = lluvia.slice(1, 4).filter(isFinite);
                nuevo[nuevas[i]] = { et0Hoy: et0[1], lluvia24: lluvia[1], lluviaProx: prox.length ? prox.reduce((a, b) => a + b, 0) : NaN };
            });
            $scope.$evalAsync(() => { climaPorCelda = nuevo; });
        }).catch(error => {
            nuevas.forEach(c => { climaPedido[c] = Date.now() - 2.5 * 3600000; });
            console.warn("[decision] sin clima por zona:", (error && error.message) || error);
        });
    };

    // Estacion asociada (REQ-188 weatherSource "station"): ET0 medida de los ultimos dias en WS/meteo
    const pedirEstacionesDeRedes = () => {
        Object.values($scope.systems || {}).forEach(red => {
            if (!red || red.type != "Sensor" || __modulo("estaciones").fuenteMeteo(red) !== "station" || !red.station || !red.station.id) return;
            if (estacionesPedidas[red.key] && Date.now() - estacionesPedidas[red.key] < 6 * 3600000) return;
            estacionesPedidas[red.key] = Date.now();
            const est = reglasEstaciones();
            consultarEstacion(red.station, est.diasAntes(new Date(), 3), est.fechaIso()).then(({ filas }) => {
                const conEto = (filas || []).filter(f => f && isFinite(Number(f.eto)) && f.eto !== null);
                if (!conEto.length) return;
                const ultima = conEto[conEto.length - 1];
                const lluvia = (filas || []).map(f => Number(f && f.pret)).filter(isFinite).reduce((a, b) => a + b, 0);
                $scope.$evalAsync(() => { climaPorEstacion = Object.assign({}, climaPorEstacion, { [red.key]: { et0: Number(ultima.eto), lluvia, nombre: red.station.name || red.station.id } }); });
            }).catch(error => console.warn("[decision] sin datos de la estacion:", (error && error.message) || error));
        });
    };

    // NDVI promedio de cada parcela (Sentinel-2, servicio de Esri): guardado 3 dias en este dispositivo, uno a la vez
    const pedirNdviDeParcelas = (parcelas) => {
        const sat = __modulo("satelite");
        const nuevo = {};
        parcelas.forEach(p => {
            const guardado = leerLocal("dta-ndvi:" + p.id);
            if (guardado && Date.now() - guardado.t < NDVI_VIGENCIA && !ndviPorParcela[p.id]) nuevo[p.id] = guardado;
        });
        if (Object.keys(nuevo).length) $scope.$evalAsync(() => { ndviPorParcela = Object.assign({}, ndviPorParcela, nuevo); });
        const pendientes = parcelas.filter(p => !nuevo[p.id] && !ndviPorParcela[p.id] && !ndviPedido[p.id] && sat.urlNdviPromedio(p));
        const siguiente = () => {
            if (ndviEnCurso >= NDVI_MAXIMO_POR_SESION) return;
            const p = pendientes.shift();
            if (!p) return;
            ndviPedido[p.id] = true;
            ndviEnCurso += 1;
            const anillo = sat.anilloDeArea(p);
            Promise.all([
                fetch(sat.urlNdviPromedio(p)).then(r => r.json()),
                fetch(sat.urlFechaReciente(sat.cajaDeAnillo(anillo))).then(r => r.json()).catch(() => null)
            ]).then(([estadistica, fecha]) => {
                const valor = sat.ndviDeRespuesta(estadistica);
                if (valor === null) return;
                const ms = sat.fechaDeRespuesta(fecha);
                const dato = { valor, fecha: ms ? "imagen del " + fechaCorta(ms) : "", t: Date.now() };
                guardarLocal("dta-ndvi:" + p.id, dato);
                $scope.$evalAsync(() => { ndviPorParcela = Object.assign({}, ndviPorParcela, { [p.id]: dato }); });
            }).catch(error => console.warn("[decision] sin NDVI:", (error && error.message) || error))
              .then(() => setTimeout(siguiente, 400));
        };
        siguiente();
    };

    let ultimaHuellaParcelas = "";
    const pedirDatosDeParcelas = (parcelas) => {
        const huella = parcelas.map(p => p.id).join("|");
        const decision = __modulo("decision");
        const celdas = parcelas.map(p => decision.celda(Number(p.lat), Number(p.lng))).filter(Boolean).filter((c, i, l) => l.indexOf(c) === i);
        setTimeout(() => {
            pedirClimaDeCeldas(celdas);
            pedirEstacionesDeRedes();
            if (huella !== ultimaHuellaParcelas) { ultimaHuellaParcelas = huella; pedirNdviDeParcelas(parcelas); }
        }, 0);
    };
    const riegoPedido = {};
    const pedirRegistrosDeRiego = (sistema, clave) => {
        if (!sistema || (sistema.type != "PC" && sistema.type != "PL")) return;
        if (__modulo("tablero").caudalM3h(sistema.caudal, sistema.caudalUnidad) === null) return;
        if (riegoPedido[clave] && Date.now() - riegoPedido[clave] < 30 * 60000) return;
        riegoPedido[clave] = Date.now();
        const dia = d => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
        const hoy = new Date(), desde = new Date(hoy.getTime() - __modulo("agua").DIAS_VENTANA * 86400000);
        __repo().leerLogsPorRango(clave, "logs", dia(desde), dia(hoy)).then(crudo => {
            const valores = crudo && typeof crudo.val === "function" ? crudo.val() : crudo;
            $scope.$evalAsync(() => { registrosDeRiego = Object.assign({}, registrosDeRiego, { [clave]: valores || {} }); });
        }).catch(error => {
            riegoPedido[clave] = Date.now() - 25 * 60000;   // reintentar en 5 min
            console.warn("[resumen] sin registros de riego:", (error && error.message) || error);
        });
    };
    let pronosticoPedido = 0;
    const pedirPronostico = () => {
        if (Date.now() - pronosticoPedido < 3 * 3600000) return;
        const geo = __modulo("geo");
        const sistemas = Object.values($scope.systems || {});
        const conUbicacion = sistemas.filter(s => s && geo.esCoordenadaValida(Number(s.latitude), Number(s.longitude)));
        const base = conUbicacion.find(s => s.type == "Sensor") || conUbicacion[0];
        if (!base) return;
        pronosticoPedido = Date.now();
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${Number(base.latitude).toFixed(3)}&longitude=${Number(base.longitude).toFixed(3)}` +
            "&hourly=temperature_2m,precipitation,precipitation_probability,wind_speed_10m&daily=et0_fao_evapotranspiration,precipitation_sum" +
            "&past_days=3&forecast_days=2&timeformat=unixtime&timezone=auto";   // REQ-194: ET0 y lluvia de los ultimos 3 dias
        fetch(url).then(r => r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status))).then(datos => {
            const horas = ((datos.hourly && datos.hourly.time) || []).map(t => t * 1000);
            const minima = __modulo("tablero").minimaDeLaNoche(horas, (datos.hourly && datos.hourly.temperature_2m) || [], Date.now());
            const h = datos.hourly || {};
            const clima = __modulo("tablero").riesgosDelClima(horas, { temperatura: h.temperature_2m, lluvia: h.precipitation,
                probLluvia: h.precipitation_probability, viento: h.wind_speed_10m }, Date.now());
            const d = datos.daily || {};
            // con past_days=3 los tres primeros dias son los pasados completos
            const n = __modulo("agua").DIAS_VENTANA;
            const suma = lista => (lista || []).slice(0, n).map(Number).reduce((t, v) => (isFinite(v) && isFinite(t) ? t + v : NaN), 0);
            const pasados = { et0: suma(d.et0_fao_evapotranspiration), lluvia: suma(d.precipitation_sum), dias: n };
            const completos = (d.et0_fao_evapotranspiration || []).length >= n;
            $scope.$evalAsync(() => { pronosticoNoche = minima; pronosticoClima = clima; meteoDiario = completos && isFinite(pasados.et0) ? pasados : null; });
        }).catch(error => {
            pronosticoPedido = Date.now() - 2.5 * 3600000;   // reintentar en 30 min
            console.warn("[resumen] sin pronostico:", error);
        });
    };

    // Fecha y hora actuales en la barra del listado ("20/11/2026 13:42"), al minuto.
    const actualizarReloj = () => {
        const d = new Date(), dos = n => String(n).padStart(2, "0");
        $scope.relojDelListado = `${dos(d.getDate())}/${dos(d.getMonth() + 1)}/${d.getFullYear()} ${dos(d.getHours())}:${dos(d.getMinutes())}`;
    };
    actualizarReloj();
    setInterval(() => $scope.$evalAsync(actualizarReloj), 30000);

    // ===================== REQ-101: bandeja de notificaciones =====================
    // Guardada por usuario en este dispositivo (localStorage). Fuentes: alarmas de la app, push con la app abierta
    // (evento "dta-notificacion") y push con la app cerrada (buzon IndexedDB que llena el service worker).
    let bandejaLista = [];
    let bandejaCargada = null;   // correo del usuario cuya bandeja esta cargada
    $scope.bandeja = { sinLeer: [], historial: [] };
    $scope.bandejaVista = { sinLeer: [], historial: [] };
    $scope.tiposDeNotificacion = __modulo("notificaciones").TIPOS;
    $scope.nivelesDeNotificacion = __modulo("notificaciones").NIVELES;
    $scope.fechaDeNotificacion = (ms) => __modulo("notificaciones").fechaLegible(ms);

    const claveDeBandeja = () => "dta-notificaciones:" + (($scope.authUser && $scope.authUser.email) || "sin-sesion");

    const cargarBandeja = () => {
        const correo = ($scope.authUser && $scope.authUser.email) || "sin-sesion";
        if (bandejaCargada === correo) return;
        bandejaCargada = correo;
        try { bandejaLista = JSON.parse(localStorage.getItem(claveDeBandeja()) || "[]") || []; } catch (error) { bandejaLista = []; }
        $scope.bandeja = __modulo("notificaciones").separar(bandejaLista);
    };

    const guardarBandeja = () => {
        try { localStorage.setItem(claveDeBandeja(), JSON.stringify(bandejaLista)); } catch (error) { /* sin espacio: solo en memoria */ }
        $scope.bandeja = __modulo("notificaciones").separar(bandejaLista);
    };

    /** Agrega una entrada a la bandeja. Devuelve true si era nueva. */
    const agregarNotificacion = (entrada) => {
        cargarBandeja();
        const resultado = __modulo("notificaciones").agregar(bandejaLista, entrada);
        if (!resultado.nueva) return false;
        bandejaLista = resultado.lista;
        guardarBandeja();
        return true;
    };

    const recogerNotificacionesPendientes = () => {
        const buzon = window.DTAServicios && window.DTAServicios.buzonNotificaciones;
        if (!buzon || !$scope.authUser) return;
        buzon.tomar().then(entradas => $scope.$evalAsync(() => entradas.forEach(agregarNotificacion)))
            .catch(error => console.warn("[notificaciones] no se pudo leer el buzon:", error));
    };

    window.addEventListener("dta-notificacion", evento => $scope.$evalAsync(() =>
        agregarNotificacion(__modulo("notificaciones").desdePush(evento.detail))));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) recogerNotificacionesPendientes(); });

    /** Abre la ventana: muestra las sin leer de este momento y las pasa al historial (el boton flotante se oculta). */
    // REQ-181: Sin leer e Historial como acordeon; cada vez que se abre la ventana: Sin leer abierto, Historial cerrado
    $scope.seccionesBandeja = { sinLeer: true, historial: false };
    $scope.alternarSeccionBandeja = (seccion) => { $scope.seccionesBandeja[seccion] = !$scope.seccionesBandeja[seccion]; };

    // REQ-181: "Avisos de todos los equipos" (solo administrador y desarrollador; apagado por defecto, en este dispositivo)
    const perfilPropio = () => {
        const correo = $scope.authUser && $scope.authUser.email ? convertDotToDash($scope.authUser.email) : null;
        const u = correo && $scope.userLocations && $scope.userLocations[correo];
        return (u && u.profile) || $scope.userProfile;
    };
    const claveAvisosDeTodos = () => "avisosTodosLosEquipos:" + (($scope.authUser && $scope.authUser.email) || "");
    $scope.accedeATodosLosEquipos = () => __modulo("roles").accedeATodos(perfilPropio());
    $scope.avisosDeTodos = () => {
        try { return localStorage.getItem(claveAvisosDeTodos()) === "true"; } catch (error) { return false; }
    };
    $scope.alternarAvisosDeTodos = () => {
        try { localStorage.setItem(claveAvisosDeTodos(), String(!$scope.avisosDeTodos())); } catch (error) { /* sin localStorage */ }
    };
    // Avisos locales de un equipo: siempre, salvo administrador/desarrollador en equipos a los que no esta vinculado
    // (los ve por su rol) con el interruptor apagado.
    const avisosPermitidos = (clave) => {
        if (!$scope.accedeATodosLosEquipos() || $scope.avisosDeTodos()) return true;
        const correo = $scope.authUser && $scope.authUser.email ? convertDotToDash($scope.authUser.email) : null;
        const u = correo && $scope.userLocations && $scope.userLocations[correo];
        return !!(u && u.systems && u.systems[clave]);
    };

    $scope.abrirNotificaciones = () => {
        $scope.seccionesBandeja = { sinLeer: true, historial: false };
        cargarBandeja();
        $scope.bandejaVista = __modulo("notificaciones").separar(bandejaLista);
        bandejaLista = __modulo("notificaciones").marcarLeidas(bandejaLista);
        guardarBandeja();
        abrirModal("modalNotificaciones");
    };

    $scope.borrarHistorialDeNotificaciones = () => {
        bandejaLista = bandejaLista.filter(e => !e.leida);
        $scope.bandejaVista = Object.assign({}, $scope.bandejaVista, { historial: [] });
        guardarBandeja();
    };

    // REQ-050: Ayuda como modal (componente montado con ng-if, como las fichas). La ruta #!/ayuda
    // (showAyuda) tambien lo abre.
    $scope.ayudaAbierta = false;
    $scope.abrirAyuda = () => { $scope.ayudaAbierta = true; };
    $scope.cerrarAyuda = () => { $scope.ayudaAbierta = false; };

    // REQ-050: "Invitar a alguien": valida en el formulario y solo cierra si todo esta bien.
    $scope.newUserRole = $scope.newUserRole || "trabajador";
    $scope.invitacionError = null;
    $scope.invitarUsuario = () => {
        const correo = String($scope.newUserEmail || "").trim();
        if (!__modulo("login").esCorreoValido(correo)) {
            $scope.invitacionError = "Escribe un correo electrónico válido.";
            return false;
        }
        if (!String($scope.newUserName || "").trim()) {
            $scope.invitacionError = "Escribe el nombre de la persona.";
            return false;
        }
        if (reglasRoles().INVITABLES.indexOf($scope.newUserRole) < 0) {   // REQ-180: administrador/desarrollador no se invitan
            $scope.invitacionError = "Elige un rol.";
            return false;
        }
        $scope.invitacionError = null;
        $scope.newUserEmail = correo;
        $scope.addNewUserToDevice();
        cerrarModal("modalAddUser");
        $scope.newUserEmail = "";
        $scope.newUserName = "";
        $scope.newUserRole = "trabajador";
        return true;
    };

    // REQ-050: "Programa de riego": errores junto a cada campo; no se cierra hasta que esta completo.
    $scope.periodosPrograma = __modulo("riego").PERIODOS;
    $scope.erroresPrograma = {};
    $scope.confirmarBorradoPrograma = false;
    $scope.hayErroresPrograma = () => Object.keys($scope.erroresPrograma || {}).length > 0;
    $scope.minutosProgramaPorCiclo = () => __modulo("riego").minutosPorCiclo($scope.programaEstacionario);
    $scope.iniciarProgramaDesdeFormulario = () => {
        const errores = __modulo("riego").erroresDelPrograma($scope.programaEstacionario, __modulo("fechas"));
        $scope.erroresPrograma = errores;
        if (Object.keys(errores).length) return false;
        cerrarModal("modalStationaryProgram");
        $scope.startStationaryProgram($scope.programaEstacionario);
        return true;
    };

    // REQ-140: guardar el programa sin iniciarlo (no toca las parcelas ni la programacion en curso). Queda en la lista
    // de "Programacion" y se inicia cuando se quiera con su boton.
    $scope.guardarProgramaDesdeFormulario = () => {
        const p = $scope.programaEstacionario;
        const errores = __modulo("riego").erroresDelPrograma(p, __modulo("fechas"));
        $scope.erroresPrograma = errores;
        if (Object.keys(errores).length) return false;
        if (!p.id) p.id = generarIdUnico();
        $scope.saveIrrigationPlan(p);
        cerrarModal("modalStationaryProgram");
        swal("Programa guardado", "No se inició. Puedes iniciarlo cuando quieras con ▶ en la lista de programas.", { icon: "success" });
        return true;
    };

    // REQ-048: fichas tecnicas en un modal (componente montado con ng-if). Funciones y no asignaciones en
    // la plantilla: asi el valor vive en este scope aunque la etiqueta quede en un scope hijo.
    $scope.fichasAbiertas = false;
    $scope.abrirFichas = () => { $scope.fichasAbiertas = true; };
    $scope.cerrarFichas = () => { $scope.fichasAbiertas = false; };

    // REQ-046: chips de "¿Que problema quieres resolver?" (seleccion multiple).
    $scope.alternarProblema = (opcion) => {
        $scope.problemasSeleccionados = $scope.problemasSeleccionados || {};
        $scope.problemasSeleccionados[opcion] = !$scope.problemasSeleccionados[opcion];
    };

    $scope.guardarPerfil = () => {
        const seleccion = Object.keys($scope.problemasSeleccionados)
            .filter(nombre => $scope.problemasSeleccionados[nombre]);
        const perfil = Object.assign({}, $scope.perfil, {
            problemas: reglasPerfil().combinarProblemas(seleccion, $scope.perfil.otrosProblemas)
        });

        // REQ-045: los errores se muestran dentro del perfil, junto a los campos.
        const errores = reglasPerfil().validarPerfil(perfil);
        if (errores.length) {
            $scope.perfilError = errores.join(" ");
            return Promise.resolve(false);
        }
        if ($scope.perfilGuardando) return Promise.resolve(false);

        // REQ-041 P-1/P-2: solo se confirma (y se cambia el estado local) cuando Firebase lo guarda.
        $scope.perfilError = null;
        $scope.perfilGuardando = true;
        return Promise.resolve(updateUserInfo(convertDotToDash($scope.authUser.email), perfil)).then(() => {
            $scope.$evalAsync(() => {
                $scope.userProfile = perfil;
                $scope.perfilGuardando = false;
                cerrarModal("modalMiPerfil");
            });
            if (typeof M !== "undefined" && M.toast) M.toast({ html: "Perfil guardado", classes: "green darken-2 rounded" });
            return true;
        }).catch(error => {
            console.error("[perfil] no se pudo guardar:", error);
            $scope.$evalAsync(() => {
                $scope.perfilGuardando = false;
                $scope.perfilError = "No se pudo guardar tu perfil. Revisa tu conexión e inténtalo de nuevo.";
            });
            return false;
        });
    };

    $scope.abrirPlanes = () => {
        $scope.planActual = $scope.planDelUsuario();
        abrirModal("modalPlanes");
    };

    $scope.elegirPlan = (id) => {
        const plan = reglasPerfil().planPorId(id);
        $scope.planActual = plan;
        $scope.userProfile = Object.assign({}, $scope.userProfile, { plan: plan.id });
        updateUserInfo(convertDotToDash($scope.authUser.email), { plan: plan.id });
        swal({ title: "Plan seleccionado", text: "Ahora estas en el plan " + plan.nombre + ".", icon: "success" });
    };

    // #endregion PERFIL

    // #region SCRIPTS GENERALES

    $scope.strToInt = (data) => {
        return parseInt(data);
    };

    getDateAndTime = () => {
        const fecha = new Date();
        const año = fecha.getFullYear();
        const mes = String(fecha.getMonth() + 1).padStart(2, '0'); // Los meses son 0-11
        const dia = String(fecha.getDate()).padStart(2, '0');
        const horas = String(fecha.getHours()).padStart(2, '0');
        const minutos = String(fecha.getMinutes()).padStart(2, '0');
        const fechaFormateada = `${año}-${mes}-${dia}`;
        const horaFormateada = `${horas}:${minutos}`;
        return {
            date: fechaFormateada,
            time: horaFormateada
        };
    }

    sumTimes = (time1, time2) => {
        const hour1 = parseInt(time1.split(":")[0]);
        const minutes1 = parseInt(time1.split(":")[1]);
        const hour2 = parseInt(time2.split(":")[0]);
        const minutes2 = parseInt(time2.split(":")[1]);
        let totalHours = hour1 + hour2;
        let totalMinutes = minutes1 + minutes2;
        if (totalMinutes >= 60) {
            totalHours += Math.floor(totalMinutes / 60);
            totalMinutes %= 60;
        }     
        return "" + totalHours + ":" + totalMinutes;   
    }

    $scope.getNumber = function (data) {
        return parseInt(data.day);
    };

    $scope.msToTime = (duration) => {
        if (!duration) { return "00:00:00"; };
        return $scope.getDayFromMs(duration) + ":" + $scope.getHourFromMs(duration) + ":" + $scope.getMinutesFromMs(duration);
    }

    $scope.getDayFromMs = (duration) => {
        let days = parseInt(parseInt(duration) / (1000 * 60 * 60 * 24));
        return String(days).padStart(2, '0');
    }

    $scope.getHourFromMs = (duration) => {
        let hours = parseInt((parseInt(duration) % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        return String(hours).padStart(2, '0');
    }

    $scope.getMinutesFromMs = (duration) => {
        let minutes = parseInt((parseInt(duration) % (1000 * 60 * 60)) / (1000 * 60));
        return String(minutes).padStart(2, '0');
    }

    $scope.getMsFromDay = (duration) => {
        duration = duration ? parseInt(duration) : 0;
        return duration * 1000 * 60 * 60 * 24;
    }

    $scope.getMsFromHour = (duration) => {
        duration = duration ? parseInt(duration) : 0;
        return duration * 1000 * 60 * 60;
    }

    $scope.getMsFromMinutes = (duration) => {
        duration = duration ? parseInt(duration) : 0;
        return duration * 1000 * 60;
    }

    parseDate = (dateStr) => {
        const year = parseInt(dateStr.slice(0, 4));  // Asume años YYYYMMDD HHmm
        const month = parseInt(dateStr.slice(4, 6)) - 1;    // Los meses en JS son 0-11
        const day = parseInt(dateStr.slice(6, 8));
        const hours = parseInt(dateStr.slice(9, 11));
        const minutes = dateStr.includes(":") ? parseInt(dateStr.slice(12, 14)) : parseInt(dateStr.slice(11, 13));
        return new Date(year, month, day, hours, minutes);
    }
    
    $scope.calculateDifference = (date1Str, date2Str) => {
        const date1 = parseDate(date1Str);
        const date2 = parseDate(date2Str);
        const diffMs = Math.abs(date2 - date1);
    
        const days = Math.floor(diffMs / (1000 * 60 * 60 * 24));
        const hours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    
        return `${days > 0 ? days + "d:" : ""}${hours > 0 ? hours + "h:" : ""}${minutes}min`;
    }

    $scope.dashToDot = (input) => {
        return convertDashToDot(input);
    }

    $scope.dotToDash = (input) => {
        return convertDotToDash(input);
    }

    $scope.parseJSON = (strArray) => {
        if (strArray)
            return JSON.parse(strArray);
        return {};
    }

    $scope.getstandarizeValue = (value) => {
        if (value && $scope.actualSystem.sensors) {
            std = standarize(value);
            std = std > 100 ? 100 : std < 0 ? 0 : std;
            return 100 - std;
        }
        return 0;
    }

    standarize = (val) => {
        S0 = $scope.actualSystem.sensors.S0;
        return ((val - S0.minValue) / (S0.maxValue - S0.minValue)) * 100;
    }

    /**
     * Reemplaza todas las ocurrencias de un carácter por una secuencia de caracteres en una cadena
     * @param {string} str - Cadena de entrada
     * @param {string} char - Carácter a reemplazar
     * @param {string} replacement - Secuencia de caracteres de reemplazo
     * @returns {string} - Cadena con los caracteres reemplazados
     */
    $scope.replaceChar = (str, char, replacement) => {
        if (typeof str !== 'string') return str;
        return str.split(char).join(replacement);
    }

    
    activarAlarma = () => {
        reproducirSonido('./assets/sounds/alarma-de-evacuacion.mp3');
    }
        
    $scope.getSoundStatus = () => {
        return localStorage.getItem('sonidoHabilitado') === 'true';
    }

    $scope.toggleNotificationSound = () => {
        const enabled = !$scope.getSoundStatus();
        localStorage.setItem('sonidoHabilitado', String(enabled));
        if (enabled) reproducirSonido('./assets/sounds/Elevator_Bell.mp3');
    }

    checkSound = () => {
        const audio = new Audio("./assets/sounds/android-sms.mp3");
        audio.play().then(() => {
            console.log("Sonido habilitado");
        }).catch(err => {
            console.error("Error al reproducir:", err);
            winActivarAlarma();
        });
    }

    function winActivarAlarma() {
        swal({
            title: "Alerta sonora desactivada",
            text: "¿Desea activar las alertas sonoras?",
            icon: "warning",
            buttons: {
                cancel: "Cancelar",
                confirm: {
                text: "Activar",
                value: true,
                visible: true,
                className: "btn-confirmar",
                closeModal: true
                }
            },
        })
        .then((confirm) => {
            if (confirm) {
                localStorage.setItem('sonidoHabilitado', 'true');
                reproducirSonido('./assets/sounds/Elevator_Bell.mp3');
                swal("Alerta sonora activada!", {
                    icon: "success",
                });
            } else {
                localStorage.setItem('sonidoHabilitado', 'false');
                reproducirSonido('./assets/sounds/android-sms.mp3');
            }
        });
    }
    
    function winDesactivarAlarma() {
        swal({
            title: "Alerta sonora activada",
            text: "¿Desea desactivar las alertas sonoras?",
            icon: "warning",
            buttons: {
                cancel: "Cancelar",
                confirm: {
                    text: "Desactivar",
                    value: true,
                    visible: true,
                    className: "btn-confirmar",
                    closeModal: true
                }
            },
            dangerMode: true,
        })
        .then((confirm) => {
            if (confirm) {
                localStorage.setItem('sonidoHabilitado', 'false');
                reproducirSonido('./assets/sounds/android-sms.mp3');
                swal("Alerta sonora desactivada!", {
                    icon: "success",
                });
            } else {
                localStorage.setItem('sonidoHabilitado', 'true');
                reproducirSonido('./assets/sounds/Elevator_Bell.mp3');
            }
        });
    }

    function reproducirSonido(audioPath) {
        if (localStorage.getItem('sonidoHabilitado') === 'true') {
            const audio = new Audio(audioPath);
            audio.play().then(() => {
                console.log("Sonido habilitado");
            }).catch(err => {
                console.error("Error al reproducir:", err);
                winActivarAlarma();
            });
        }
    }

    // Función para alertas
    function reproducirAlerta() {
        if (localStorage.getItem('sonidoHabilitado') === 'true') {
            const audio = new Audio('alarma.mp3');
            audio.play();
        }
    }

    // #endregion SCRIPTS GENERALES
    
    const requestWakeLock = async () => {
        try {
            const wakeLock = await navigator.wakeLock.request('screen');
        } catch (err) {
            // The wake lock request fails - usually system-related, such as low battery.
            console.log(`${err.name}, ${err.message}`);
        }
    }

    $scope.refresh = () => { $scope.$apply(); };

    // REQ-105: avance y retirada de la pantalla de inicio (index.html -> window.dtaSplash).
    const pantallaDeInicio = (metodo, ...argumentos) => {
        if (window.dtaSplash && typeof window.dtaSplash[metodo] === "function") window.dtaSplash[metodo](...argumentos);
    };

    $scope.inicializacion = () => {
        console.log("[app] inicializacion()");
        pantallaDeInicio("avance", 82, "Comprobando tu sesión…");
        console.log(window.navigator.userAgent);
        document.getElementById('contenido').style.display = 'none';
        requestWakeLock();
        // getLocation();
        initializeMap();
        checkSound();
        listenUserStatus();
        if (!$scope.authUser) {
            $scope.showWindow('login');
        }
    }

});

// #endregion Controlador Angular

// #region Materializes

document.addEventListener('DOMContentLoaded', function () {
    // M.Modal.init(document.querySelectorAll('.modal'));
    // M.FloatingActionButton.init(document.querySelectorAll('.fixed-action-btn'));
    // M.FormSelect.init(document.querySelectorAll('.select'));
    // M.Collapsible.init(document.querySelectorAll('.collapsible'));
    // M.Dropdown.init(document.querySelectorAll('.dropdown-trigger'));
    M.AutoInit();
});

// document.addEventListener('click', function () {
//     M.AutoInit();
// });

// #endregion Materializes

// #region SMS

// function sendSMS_jQuery(cell = "+526251523176", cmd = "OFF") {
//     var data = {
//         "messages": [{
//             "source": "mashape",
//             "from": "+525549998455",
//             "body": cmd,
//             "to": cell,
//             "schedule": "1452244637",
//             "custom_string": ""
//         }]
//     };
//     var settings = {
//         "async": true,
//         "crossDomain": true,
//         "url": "https://clicksend.p.rapidapi.com/sms/send",
//         "method": "POST",
//         "headers": {
//             "authorization": "Basic ZHRhLmxhYnMuY29udGFjdEBnbWFpbC5jb206Q2xpY2tTZW5kMSE=",
//             "x-rapidapi-host": "clicksend.p.rapidapi.com",
//             "x-rapidapi-key": "b5b6923ae4msh2a00690679b59b2p197fb2jsn06eb2d5a0c3a",
//             "content-type": "application/json",
//             "accept": "application/json"
//         },
//         "processData": false,
//         "data": data
//     }

//     $.ajax(settings).done(function (response) {
//         console.log(response);
//     });
// }

// function sendSMS_XMLHttp(cell, cmd = "OFF") {
//     if (cell) {
//         var data = JSON.stringify({
//             "messages": [
//                 {
//                     "source": "mashape",
//                     "from": "+525549998455",
//                     "body": cmd,
//                     "to": cell,
//                     "schedule": "1452244637",
//                     "custom_string": ""
//                 }
//             ]
//         });

//         var xhr = new XMLHttpRequest();
//         xhr.withCredentials = true;

//         xhr.addEventListener("readystatechange", function () {
//             if (this.readyState === this.DONE) {
//                 console.log(this.responseText);
//             }
//         });

//         xhr.open("POST", "https://clicksend.p.rapidapi.com/sms/send");
//         xhr.setRequestHeader("authorization", "Basic ZHRhLmxhYnMuY29udGFjdEBnbWFpbC5jb206Q2xpY2tTZW5kMSE=");
//         xhr.setRequestHeader("x-rapidapi-host", "clicksend.p.rapidapi.com");
//         xhr.setRequestHeader("x-rapidapi-key", "b5b6923ae4msh2a00690679b59b2p197fb2jsn06eb2d5a0c3a");
//         xhr.setRequestHeader("content-type", "application/json");
//         xhr.setRequestHeader("accept", "application/json");

//         xhr.send(data);
//     }
// }

// #endregion SMS

// #region Geolocalización

function getLocation() {
    if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(showPosition, error, {
            enableHighAccurace: true,
            maximumAge: 60000,
            timeout: 4000
        });
    } else {
        M.toast({
            html: 'Geolocalización no soportada'
        });
    }
}

function showPosition(position) {
    milatitud = position.coords.latitude;
    milongitud = position.coords.longitude;
    miaccuracy = position.coords.accuracy;
    // M.toast({
    //     html: "Lat: " + milatitud + "° Lng: " + milongitud + "° Err: " + miaccuracy + "m"
    // });
    // let miCoord = [milatitud, milongitud];
    // addMarker(miCoord, 'Posición actual:<br>Lat: ' + milatitud + '°<br>Lng: ' + milongitud + '°<br>Err: ' + miaccuracy + 'm');
}

function error() {
    M.toast({
        html: 'Geolocalización no disponible'
    });
}

function getNewLocation(distancia, angulo, miPosicion) {
    let radio = distancia * 0.00001;
    let anguloRad = angulo * 0.0174533;
    let newLatitude = miPosicion[0] + radio * Math.cos(anguloRad); // X
    let newLongitude = miPosicion[1] + radio * Math.sin(anguloRad); // Y
    return [newLatitude, newLongitude];
}

// #endregion Geolocalización

// #region Progresive Web Application

var beforeInstallPrompt = null;

const installBtn1 = document.querySelector('#installBtn1');
if (installBtn1) installBtn1.style.display = 'none';
const installBtn2 = document.querySelector('#installBtn2');
if (installBtn2) installBtn2.style.display = 'none';

window.addEventListener("beforeinstallprompt", eventHandler, errorHandler);

function eventHandler(event) {
    beforeInstallPrompt = event;
    if (installBtn1) installBtn1.style.display = 'block';
    if (installBtn2) installBtn2.style.display = 'block';
}

function errorHandler(e) {
    console.log('error: ' + e);
}

function instalar() {
    if (beforeInstallPrompt) beforeInstallPrompt.prompt();
}

const APP_UPDATE_CHECK_INTERVAL = 5 * 60 * 1000;
const APP_UPDATE_SIGNATURES_KEY = "dta-app-asset-signatures-v1";
let appUpdatePromptVisible = false;
let appServiceWorkerRegistration = null;
let reloadingForServiceWorkerUpdate = false;

// REQ-153: UNA sola recarga por actualizacion. Antes cada aviso (archivos cambiados, service worker nuevo, cache
// nueva) recargaba por su cuenta: con varias versiones pendientes la app se reiniciaba una y otra vez. La recarga
// pide todo a la red (index.html y archivos con su ?v nuevo), asi que tras ella ya se tiene la ultima version: los
// avisos que lleguen en los RECARGA_UNICA_MS siguientes se ignoran. Al arrancar (pantalla de inicio) se recarga sin
// preguntar; con la app en uso se avisa antes.
const RECARGA_CLAVE = "dta-recarga-actualizacion";
const RECARGA_UNICA_MS = 60 * 1000;
const ARRANQUE_MS = 15 * 1000;
const instanteDeArranque = Date.now();

function recargaRecienteParaActualizar() {
    try {
        const t = Number(sessionStorage.getItem(RECARGA_CLAVE));
        return isFinite(t) && t > 0 && Date.now() - t < RECARGA_UNICA_MS;
    } catch (error) {
        return false;
    }
}

function recargarParaActualizar(motivo, preguntar) {
    if (reloadingForServiceWorkerUpdate) return;
    if (recargaRecienteParaActualizar()) {
        console.log("[actualizacion] ya se recargo hace poco; se omite (" + motivo + ")");
        return;
    }
    const recargar = () => {
        if (reloadingForServiceWorkerUpdate) return;
        reloadingForServiceWorkerUpdate = true;
        try { sessionStorage.setItem(RECARGA_CLAVE, String(Date.now())); } catch (error) { /* sin sessionStorage */ }
        const url = new URL(window.location.href);
        url.searchParams.set('appVersion', String(Date.now()));
        window.location.replace(url.href);
    };
    const arrancando = Date.now() - instanteDeArranque < ARRANQUE_MS;
    if (preguntar && !arrancando) showAppUpdatePopup(motivo, recargar);
    else recargar();
}

serviceWorker();

function serviceWorker() {
    if ('serviceWorker' in navigator) {
        // Limpiar SWs anteriores
        navigator.serviceWorker.getRegistrations().then(registrations => {
            registrations.forEach(registration => {
                const scriptUrl = registration.active ? new URL(registration.active.scriptURL) : null;
                if (registration.active && (
                    scriptUrl.pathname.endsWith('/sw.js')
                )) {
                    registration.unregister();
                    console.log("🗑️ SW anterior (sw.js) eliminado");
                }
            });
        });

        navigator.serviceWorker.register('./firebase-messaging-sw.js', {
            scope: './',
            updateViaCache: 'none'
        })
            .then(reg => {
                appServiceWorkerRegistration = reg;
                console.log("✅ SW registrado:", reg);
                console.log("SW state:", reg.installing ? 'installing' : reg.waiting ? 'waiting' : reg.active ? 'active' : 'unknown');
                if (reg.waiting) reg.waiting.postMessage({ action: 'skipWaiting' });
                reg.addEventListener('updatefound', () => {
                    const newWorker = reg.installing;
                    if (!newWorker) return;
                    newWorker.addEventListener('statechange', () => {
                        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                            newWorker.postMessage({ action: 'skipWaiting' });
                        }
                    });
                });
                reg.update();
                setInterval(() => reg.update(), APP_UPDATE_CHECK_INTERVAL);
            })
            .catch(err => console.log("❌ Error registrando el SW:", err));
    } else {
        console.log("❌ Service Worker no soportado");
    }
}

function getSameOriginAppAssetUrls() {
    const urls = new Set([new URL("./index.html", window.location.href).href]);

    document.querySelectorAll('script[src], link[rel="stylesheet"][href]').forEach(element => {
        const assetUrl = element.src || element.href;
        if (!assetUrl) return;

        const url = new URL(assetUrl, window.location.href);
        if (url.origin === window.location.origin) {
            url.search = "";
            url.hash = "";
            urls.add(url.href);
        }
    });

    return Array.from(urls).sort();
}

function hashText(value) {
    let hash = 0;
    for (let index = 0; index < value.length; index++) {
        hash = ((hash << 5) - hash) + value.charCodeAt(index);
        hash |= 0;
    }
    return String(hash);
}

function readStoredAppSignatures() {
    try {
        return JSON.parse(localStorage.getItem(APP_UPDATE_SIGNATURES_KEY) || "{}");
    } catch (error) {
        return {};
    }
}

function saveAppSignatures(signatures) {
    localStorage.setItem(APP_UPDATE_SIGNATURES_KEY, JSON.stringify(signatures));
}

function fetchAssetSignature(url) {
    return fetch(url, { cache: "no-store" })
        .then(response => {
            if (!response.ok) throw new Error("No se pudo revisar " + url);
            return response.text();
        })
        .then(text => hashText(text));
}

function showAppUpdatePopup(version, recargar) {
    if (appUpdatePromptVisible) return;
    if (!recargar) { recargarParaActualizar(version || "aviso", true); return; }   // REQ-153: todo pasa por el coordinador
    appUpdatePromptVisible = true;

    const reloadApp = recargar;

    if (typeof swal === "function") {
        swal({
            title: "Actualizacion disponible",
            text: "Hay una nueva version de la app. Se recargara para aplicar los cambios.",
            icon: "info",
            buttons: {
                confirm: {
                    text: "Actualizar",
                    value: true,
                    visible: true,
                    closeModal: true
                }
            },
            closeOnClickOutside: false,
            closeOnEsc: false
        }).then(reloadApp);
        return;
    }

    window.alert("Hay una nueva version de la app. Se recargara para aplicar los cambios.");
    reloadApp();
}

function checkForAppUpdates() {
    const assetUrls = getSameOriginAppAssetUrls();
    const storedSignatures = readStoredAppSignatures();
    const currentSignatures = {};

    Promise.all(assetUrls.map(url => (
        fetchAssetSignature(url)
            .then(signature => {
                currentSignatures[url] = signature;
            })
            .catch(error => console.log("No se pudo revisar actualizacion:", error))
    ))).then(() => {
        const hasStoredSignatures = Object.keys(storedSignatures).length > 0;
        const hasChangedAsset = assetUrls.some(url => (
            storedSignatures[url] && currentSignatures[url] && storedSignatures[url] !== currentSignatures[url]
        ));

        if (Object.keys(currentSignatures).length > 0) {
            saveAppSignatures(currentSignatures);
        }

        if (hasStoredSignatures && hasChangedAsset) {
            recargarParaActualizar("archivos", true);   // REQ-153
        }
    });
}

function startAppUpdateChecks() {
    checkForAppUpdates();
    setInterval(checkForAppUpdates, APP_UPDATE_CHECK_INTERVAL);
}

// function serviceWorker() {
//   if ('serviceWorker' in navigator) {
//     navigator.serviceWorker.register('./firebase-messaging-sw.js', { scope: './' })
//       .then(reg => {
//         console.log("✅ SW unificado registrado:", reg);
//         enablePushNotifications(); // aquí ya se engancha el push sobre el SW unificado
//       })
//       .catch(err => console.log("❌ Error registrando SW unificado:", err));
//   }
// }

// function serviceWorker() {
//     if ('serviceWorker' in navigator) {
//         navigator.serviceWorker.register('./sw.js')
//             .then(reg => {
//             console.log("✅ SW de caché registrado:", reg);
//             enablePushNotifications();
//             })
//             .catch(err => console.log("❌ Error registrando SW de caché:", err));

//         navigator.serviceWorker.register('./firebase-messaging-sw.js')
//             .then(reg => console.log("✅ SW de Firebase registrado:", reg))
//             .catch(err => console.log("❌ Error registrando SW de Firebase:", err));
//     }
// }

// enablePushNotifications = () => {
//     Notification.requestPermission().then(permission => {
//         if (permission === 'granted') {
//             navigator.serviceWorker.ready.then(sw => {
//                 sw.pushManager.subscribe({
//                     userVisibleOnly: true,
//                     applicationServerKey: 'BG1caHGzzvPNBWM4NuN5oIpqaRaVFKld8iwNtpx100P3bkMYhEDYfWcCs9sy0Ay3t170750tQlLM8XCzxpysD7o'
//                 }).then(subscription => {
//                     subscriptionJSON = JSON.stringify(subscription);
//                     console.log(subscriptionJSON);
//                 })
//             })
//         }
//     })
// }

// El sonido se maneja directamente desde el Service Worker

handleTokenRefresh = (email) => {
    if (typeof registerFirebaseMessaging === "function") {
        return registerFirebaseMessaging(email).then(token => {
            if (token) {
                console.log("Token FCM activo:", token);
            } else {
                console.error("No se genero ni guardo token FCM durante el registro automatico.");
            }
            return token;
        });
    }

    console.error("Firebase Messaging no esta disponible; no se guardaran tokens legacy.");
    return Promise.resolve(null);
}

send_push = (subscription) => {
    const endpoint = encodeURIComponent(subscription);
    const payload = encodeURIComponent('{"title":"Hola desde PHP", "body":"Mi notificación en PHP", "icon":"icon-192.png", "url":"./?v=0.1"}');

    fetch(`https://dta-agricola.web.app/WS/send_push.php?endpoint='${endpoint}'&payload='${payload}'`, {
        method: 'GET',
        headers: {
            'Content-Type': 'text/plain'
        }
    })
    .then(response => response.text())
    .then(data => console.log(data))
    .catch(error => console.error('Error:', error));
}

window.addEventListener('online', showListado);
window.addEventListener('offline', showOffLine);

function showListado() {
    document.getElementById("spinner").style.display = "none";
    document.getElementById("contenido").style.display = "block";
    document.getElementById("offline").style.display = "none";
    console.log(window.navigator.onLine);
}

function showOffLine() {
    document.getElementById("spinner").style.display = "none";
    document.getElementById("contenido").style.display = "none";
    document.getElementById("offline").style.display = "block";
    console.log(window.navigator.onLine);
}

// #region AVISO DE SALIDA (REQ-025)
// El aviso NO puede romper la navegacion: si el elemento no existe se ignora, y solo se
// interrumpe la salida cuando de verdad hay cambios sin guardar. Un beforeunload que
// siempre interrumpe estorbaba al redirect de Google (el login volvia y no se entraba).
(function instalarAvisoDeSalidaSeguro() {
    const aviso = window.DTALogic && window.DTALogic.aviso;

    if (aviso && typeof aviso.instalarAvisoDeSalida === "function") {
        aviso.instalarAvisoDeSalida(window, document, {
            id: "mensaje",
            hayCambios: function () {
                if (!window.angular || !document.body) return false;

                const alcance = window.angular.element(document.body).scope();
                return !!(alcance && alcance.hayCambiosSinGuardar === true);
            },
        });
        return;
    }

    // Respaldo minimo si el modulo no se cargo: nunca lanza (REQ-025).
    window.addEventListener("beforeunload", function () {
        const mensaje = document.getElementById("mensaje");
        if (mensaje) mensaje.innerHTML = "Si se va no se guardarán los datos";
    });
})();
// #endregion

// Set the badge
const unreadCount = 24;
if ("setAppBadge" in navigator) {
    navigator.setAppBadge(unreadCount).catch((error) => {
        console.log("No se pudo establecer el badge:", error);
    });
}

// Clear the badge
if ("clearAppBadge" in navigator) {
    navigator.clearAppBadge().catch((error) => {
        console.log("No se pudo limpiar el badge:", error);
    });
}

// Escuchar mensajes del SW
if ('serviceWorker' in navigator) {
navigator.serviceWorker.addEventListener('controllerchange', () => {
  recargarParaActualizar("service worker", false);   // REQ-153: una sola recarga
});

navigator.serviceWorker.addEventListener('message', event => {
  if (event.data && event.data.action === 'playSound') {
    if (localStorage.getItem('sonidoHabilitado') !== 'true') return;
    const soundUrl = event.data.file;
    if (!soundUrl || soundUrl === 'default') return;
    console.log('🎵 Reproduciendo sonido en la PWA:', soundUrl);

    try {
      const audio = new Audio(soundUrl);
      audio.volume = 1.0;
      audio.play().catch(err => {
        console.error('❌ Error reproduciendo sonido en la PWA:', err);
      });
    } catch (e) {
      console.error('❌ Error creando audio en la PWA:', e);
    }
  }

  if (event.data && event.data.action === 'appUpdated') {
    recargarParaActualizar(event.data.version, true);   // REQ-153
  }
});

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", startAppUpdateChecks);
} else {
  startAppUpdateChecks();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (appServiceWorkerRegistration) appServiceWorkerRegistration.update();
  checkForAppUpdates();
});

window.addEventListener('online', () => {
  if (appServiceWorkerRegistration) appServiceWorkerRegistration.update();
  checkForAppUpdates();
});
}

// #endregion Progresive Web Application
