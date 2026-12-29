/**
 * REQ-013 - Reglas puras del dominio de equipos.
 *
 * Extraidas de core.js: decisiones que estaban embebidas entre asignaciones a $scope.
 * No conoce Angular, ni Firebase, ni el DOM.
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory(require("./estado"), require("./nomenclatura"));
    } else {
        root.DTALogic = root.DTALogic || {};
        root.DTALogic.equipos = factory(root.DTALogic.estado, root.DTALogic.nomenclatura);
    }
}(typeof self !== "undefined" ? self : this, function (estado, nomenclatura) {
    "use strict";

    var UMBRAL_MINUTOS = 10;   // por debajo no se considera retraso relevante

    /** Los equipos tipo Sensor guardan sus lecturas en dayLogs; el resto en logs. */
    function carpetaDeLogs(tipo) {
        return tipo === "Sensor" ? "dayLogs" : "logs";
    }

    /**
     * Carpeta para el HISTORICO: depende de la opcion temporal, no solo del tipo.
     * Las neveras guardan sus lecturas intradia en logs; dayLogs es el detalle diario de sensores.
     */
    function carpetaDeHistorico(tipo, opcion) {
        if (opcion !== "DIA" || (tipo === "Nevera" || tipo === "Invernadero")) return "logs";
        return "dayLogs";
    }

    /** Cuantas lecturas se piden al abrir el equipo, segun su tipo. */
    function registrosIniciales(tipo, limite) {
        if (tipo === "Sensor") return 7;
        if ((tipo === "Nevera" || tipo === "Invernadero")) return 300;
        return limite;
    }

    /**
     * Anade la clave al documento del equipo. Devuelve null si no hay settings.
     * REQ-172: los tipos de sensor con el nombre nuevo (NS, NS5, PT) se leen con el nombre interno (NPK, NPKML, Psi).
     */
    function normalizarSistema(settings, clave) {
        if (!settings) return null;
        var copia = {};
        for (var campo in settings) {
            if (Object.prototype.hasOwnProperty.call(settings, campo)) copia[campo] = settings[campo];
        }
        if (copia.sensors && nomenclatura) copia.sensors = nomenclatura.normalizarSensores(copia.sensors);
        copia.key = clave;
        return copia;
    }

    /** REQ-176: latitud y longitud numericas validas (no vacias, no NaN, no 0,0 del modo descubrimiento). */
    function tieneUbicacion(o) {
        if (!o) return false;
        var lat = o.latitude, lng = o.longitude;
        if (lat === "" || lng === "" || lat === null || lng === null || lat === undefined || lng === undefined) return false;
        lat = Number(lat);
        lng = Number(lng);
        return isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
    }

    /**
     * REQ-179/183: equipo eliminado (oculto): settings.deleted = true. Sus datos siguen en la base.
     * Antes se usaba settings.active = false, pero "active" ya existia en los equipos (muchos con false desde hace
     * tiempo) y los ocultaba sin que nadie los hubiera eliminado. Solo cuenta active = false si ademas tiene
     * deletedAt (lo que dejo la eliminacion de REQ-179 mientras se probo).
     */
    function estaOculto(sistema) {
        if (!sistema) return false;
        if (sistema.deleted === true || sistema.deleted === "true") return true;
        return (sistema.active === false || sistema.active === "false") && !!sistema.deletedAt;
    }

    /** REQ-179: campos que se editan en "Ajustes del sistema" (Instalacion e Id del equipo no). */
    var CAMPOS_DE_AJUSTES = ["name", "latitude", "longitude", "length", "caudal", "caudalUnidad", "sensorPresion", "maxVelocity",
        "tempUnit", "sleepingTime", "zona", "summerHour", "station"];
    function copiaDeAjustes(sistema) {
        var copia = {};
        CAMPOS_DE_AJUSTES.forEach(function (c) {
            copia[c] = sistema && sistema[c] !== undefined ? JSON.parse(JSON.stringify(sistema[c])) : undefined;
        });
        return copia;
    }
    function restaurarAjustes(sistema, copia) {
        if (!sistema || !copia) return sistema;
        CAMPOS_DE_AJUSTES.forEach(function (c) {
            if (copia[c] === undefined) delete sistema[c];
            else sistema[c] = JSON.parse(JSON.stringify(copia[c]));
        });
        return sistema;
    }

    /**
     * REQ-177: una red de sensores, nevera o invernadero sin sensores pide el primero ("Agregar sensor" se abre solo),
     * para quien puede agregarlos (propietario, administrador, desarrollador; o sin rol cargado aun, recien creado).
     */
    var TIPOS_CON_SENSORES = { Sensor: true, Nevera: true, Invernadero: true };
    // REQ-180: quien puede operar el equipo (propietario, administrador, trabajador, desarrollador)
    var ROLES_QUE_AGREGAN = { "": true, propietario: true, administrador: true, desarrollador: true, trabajador: true };
    function necesitaPrimerSensor(sistema, rol) {
        if (!sistema || !TIPOS_CON_SENSORES[sistema.type]) return false;
        if (!ROLES_QUE_AGREGAN[rol || ""]) return false;
        var total = sistema.sensors ? parseInt(sistema.sensors.sensorNumber, 10) : 0;
        return !(total > 0);
    }

    /**
     * REQ-176: campos por defecto de un equipo nuevo de sensores sin "Agregar sensor" todavia (nevera e invernadero):
     * sin sensores, unidad de temperatura y periodo de envio. No pisa lo que ya tenga.
     */
    function completarPorDefecto(equipo) {
        if (!equipo) return equipo;
        if (!equipo.sensors) equipo.sensors = { sensorNumber: 0 };
        if (!equipo.tempUnit) equipo.tempUnit = "C";
        if (equipo.operationMode === undefined || equipo.operationMode === null || equipo.operationMode === "") equipo.operationMode = 5;
        return equipo;
    }

    /**
     * Etiqueta de retraso de comunicacion: "+Nd", "+Nh", "Nm" o "-1" si no aplica.
     * Solo cuenta si el equipo reporta seguridad y voltaje correctos (regla del original).
     */
    function etiquetaDeRetraso(log, ahora) {
        if (!log || !log.update) return "-1";
        if (log.safety !== "true" || log.voltage !== "true") return "-1";
        var dif = estado.getTimeDiference(log.update, null, ahora);
        if (!dif) return "-1";
        if (dif.day >= 1) return "+" + dif.day + "d";
        if (dif.hour >= 1) return "+" + dif.hour + "h";
        if (dif.min >= UMBRAL_MINUTOS) return dif.min + "m";
        return "-1";
    }

    /**
     * Sensores en alarma termica: temperatura por debajo del minimo configurado.
     * Devuelve [{ sensor, alias, tempC, tempF }].
     */
    function alarmasDeSensores(sistema, datos) {
        var alarmas = [];
        if (!sistema || sistema.type !== "Sensor") return alarmas;
        if (!sistema.sensors || !Array.isArray(datos)) return alarmas;

        var total = Number(sistema.sensors.sensorNumber) || 0;
        for (var i = 0; i < total; i += 1) {
            var sensor = "S" + i;
            var config = sistema.sensors[sensor];
            if (!config || !config.t || !config.t.notify) continue;
            var tempC = Number(datos[i * 8 + 2]);
            if (Number.isNaN(tempC)) continue;                       // medida invalida
            if (tempC > Number(config.t.minValue)) continue;          // no baja del minimo
            alarmas.push({
                sensor: sensor,
                alias: config.alias != null ? config.alias : config.id,
                tempC: tempC,
                tempF: tempC * 9 / 5 + 32
            });
        }
        return alarmas;
    }

    /** Texto de la alerta, con el formato que ya usaba la aplicacion. */
    function mensajeDeAlarma(alarma, nombreSistema) {
        return "Alerta " + alarma.tempC + "\u00b0C/" + alarma.tempF.toFixed(1) + "\u00b0F en "
            + nombreSistema + " - " + alarma.alias + " ";
    }

    return {
        UMBRAL_MINUTOS: UMBRAL_MINUTOS,
        carpetaDeLogs: carpetaDeLogs,
        carpetaDeHistorico: carpetaDeHistorico,
        registrosIniciales: registrosIniciales,
        normalizarSistema: normalizarSistema,
        tieneUbicacion: tieneUbicacion,
        completarPorDefecto: completarPorDefecto,
        necesitaPrimerSensor: necesitaPrimerSensor,
        estaOculto: estaOculto,
        CAMPOS_DE_AJUSTES: CAMPOS_DE_AJUSTES,
        copiaDeAjustes: copiaDeAjustes,
        restaurarAjustes: restaurarAjustes,
        etiquetaDeRetraso: etiquetaDeRetraso,
        alarmasDeSensores: alarmasDeSensores,
        mensajeDeAlarma: mensajeDeAlarma
    };
}));
