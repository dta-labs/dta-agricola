/**
 * REQ-186 - Registro versión 8 de WS/v8 (puro, UMD: DTALogic.registro / Node).
 *
 * ⚠ ARCHIVO IDÉNTICO en functions/registro.js (las Cloud Functions lo usan igual); la prueba avisa si difieren.
 *
 * Registro versión 8:
 *   { version: 8, sensorCounter: 3, sensorList: ["WM", "PT", "HT"], dataRaw: "[[30,50,15,0.07,1,4.0],[350,3.8],[55,4.5,3.9]]" }
 * Un arreglo por sensor con los campos de su tipo (registro de cada envío / resumen del día; se distinguen por largo):
 *   Suelo (WM, SHT, SHT4, Ms, NS, NS5, CP...): [Ms, Hr, T, ETc, UF, Vcc] / [Ms, Hr, Tmin, Tmax, Tprom, ETc, UF, Vcc]
 *   WM3:  [Ms1, Ms2, Ms3, Hr, T, ETc, UF, Vcc] / [Ms1, Ms2, Ms3, Hr, Tmin, Tmax, Tprom, ETc, UF, Vcc]
 *   PT:   [psi, Vcc] · HT / SHT2: [Hr, T, Vcc] / [Hr, Tmin, Tmax, Tprom, Vcc] · SCT, Irms, Fl: [V1, V2, Vcc] · Contact: [V1, Vcc]
 * null = sin dato. Códigos de error: T -127, Hr -1, psi -1.
 *
 * La app y las alertas se escribieron para el formato anterior (sin "version"): red de sensores con 8 valores por
 * sensor como texto (["30", "50", ..., "NaN"], igual que escribía WS/v7) y Ms2/Ms3 del WM3 en dataWM3; neveras,
 * invernaderos y SCT con 3 valores por sensor (null = sin dato). aFormatoAnterior() convierte el registro versión 8 a
 * ese formato al leerlo; los registros anteriores pasan sin cambios.
 *
 * Los códigos de error no pasan al formato anterior (las gráficas y las alertas los tomarían como lecturas): quedan
 * sin dato y se informan aparte en `fallas` = { "<índice del sensor>": ["T", "Hr", "psi"] } para que la tarjeta
 * muestre "Falla del sensor" en lugar de "Sin lectura".
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.DTALogic = root.DTALogic || {};
        root.DTALogic.registro = factory();
    }
}(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    var VERSION = 8;
    var T_ERROR = -127;
    var POSICIONES_MINIMAS = 10;     // El formato anterior tenía al menos 10 posiciones
    var CLASES = {
        WM3: "wm3", PT: "pt", Psi: "pt", PSI: "pt", HT: "ht", SHT2: "ht",
        SCT: "dos", Irms: "dos", Fl: "dos", Contact: "uno"
    };
    var TIPOS_NEVERA = { Nevera: true, Invernadero: true, SCT: true };

    function clase(tipo) {
        return CLASES[String(tipo == null ? "" : tipo).trim()] || "suelo";
    }

    function esV8(registro) {
        return !!registro && Number(registro.version) === VERSION;
    }

    function numero(v) {
        if (v === null || v === undefined || v === "" || v === "NaN" || v === "NAN") return null;
        var n = Number(v);
        return isFinite(n) ? n : null;
    }

    function lista(valor) {
        if (Array.isArray(valor)) return valor;
        if (valor && typeof valor === "object") return Object.keys(valor).sort(function (a, b) { return a - b; }).map(function (k) { return valor[k]; });
        return [];
    }

    function datos(registro) {
        var d = registro.dataRaw;
        if (typeof d === "string") {
            try { d = JSON.parse(d); } catch (e) { return []; }
        }
        return lista(d).map(lista);
    }

    /** Campos del sensor en el formato anterior de la red de sensores: [Ms, Hr, Tmin, Tmax, Tprom, ETc, UF, Vcc] + [Ms2, Ms3] */
    function aOcho(tipo, a) {
        var v = a.map(numero), n = a.length;
        var r = [null, null, null, null, null, null, null, null], extra = null;
        switch (clase(tipo)) {
            case "wm3":
                extra = [v[1], v[2]];
                if (n >= 10) r = [v[0], v[3], v[4], v[5], v[6], v[7], v[8], v[9]];
                else r = [v[0], v[3], v[4], v[4], v[4], v[5], v[6], v[7]];
                break;
            case "pt":
                r[0] = v[0] !== null && v[0] < 0 ? null : v[0]; r[7] = v[1];
                break;
            case "ht":
                if (n >= 5) r = [null, v[0], v[1], v[2], v[3], null, null, v[4]];
                else r = [null, v[0], v[1], v[1], v[1], null, null, v[2]];
                break;
            case "dos":
                r[0] = v[0]; r[1] = v[1]; r[7] = v[2];
                break;
            case "uno":
                r[0] = v[0]; r[7] = v[1];
                break;
            default:
                if (n >= 8) r = v.slice(0, 8);
                else r = [v[0], v[1], v[2], v[2], v[2], v[3], v[4], v[5]];
        }
        for (var k = 2; k <= 4; k++) if (r[k] === T_ERROR) r[k] = null;
        return { valores: r, extra: extra };
    }

    /** Campos del sensor en el formato anterior de neveras / invernaderos / SCT: [V0, V1, Vcc] */
    function aTres(tipo, a) {
        var v = a.map(numero);
        switch (clase(tipo)) {
            case "ht": return [v[0] === -1 ? null : v[0], v[1] === T_ERROR ? null : v[1], v[2]];
            case "pt": return [v[0] !== null && v[0] < 0 ? null : v[0], null, v[1]];
            case "uno": return [v[0], null, v[1]];
            default: return [v[0], v[1], v[a.length - 1]];
        }
    }

    /** Códigos de error que informó el sensor: ["Hr", "T", "psi"] (vacío si ninguno). */
    function fallasDe(tipo, a) {
        var v = a.map(numero), f = [];
        switch (clase(tipo)) {
            case "ht":
                if (v[0] === -1) f.push("Hr");
                if (v.slice(1, a.length - 1).indexOf(T_ERROR) >= 0) f.push("T");
                break;
            case "pt":
                if (v[0] !== null && v[0] < 0) f.push("psi");
                break;
            case "wm3":
                if (v[3] === -1) f.push("Hr");
                if (v.slice(4, a.length >= 10 ? 7 : 5).indexOf(T_ERROR) >= 0) f.push("T");
                break;
            case "suelo":
                if (v[1] === -1) f.push("Hr");
                if (v.slice(2, a.length >= 8 ? 5 : 3).indexOf(T_ERROR) >= 0) f.push("T");
                break;
        }
        return f;
    }

    /**
     * Registro versión 8 → formato anterior (copia). Los registros sin "version" se devuelven tal cual.
     * @param tipoSistema settings.type del equipo ("Sensor", "Nevera", "Invernadero", "SCT")
     */
    function aFormatoAnterior(registro, tipoSistema) {
        if (!esV8(registro)) return registro;
        var tipos = lista(registro.sensorList);
        var porSensor = datos(registro);
        var copia = {};
        Object.keys(registro).forEach(function (k) { copia[k] = registro[k]; });
        var plano = [], i, fallas = {}, hayFallas = false;
        for (i = 0; i < tipos.length; i++) {
            var f = fallasDe(tipos[i], porSensor[i] || []);
            if (f.length) { fallas[String(i)] = f; hayFallas = true; }
        }
        if (hayFallas) copia.fallas = fallas;
        if (TIPOS_NEVERA[tipoSistema]) {
            for (i = 0; i < Math.max(POSICIONES_MINIMAS, tipos.length); i++) {
                plano = plano.concat(i < tipos.length ? aTres(tipos[i], porSensor[i] || []) : [null, null, null]);
            }
            copia.dataRaw = JSON.stringify(plano);
            return copia;
        }
        var wm3 = {}, hayWm3 = false;
        for (i = 0; i < Math.max(POSICIONES_MINIMAS, tipos.length); i++) {
            if (i >= tipos.length) { plano = plano.concat(["NaN", "NaN", "NaN", "NaN", "NaN", "NaN", "NaN", "NaN"]); continue; }
            var s = aOcho(tipos[i], porSensor[i] || []);
            plano = plano.concat(s.valores.map(texto));
            if (s.extra) { wm3["S" + i] = s.extra.map(function (x) { return x === null ? "NaN" : x; }); hayWm3 = true; }
        }
        copia.dataRaw = JSON.stringify(plano);
        if (hayWm3) copia.dataWM3 = JSON.stringify(wm3);
        return copia;
    }

    /** Valor de la red de sensores como lo escribía WS/v7: texto, "NaN" = sin dato (varias vistas lo esperan así). */
    function texto(x) {
        return x === null ? "NaN" : String(x);
    }

    /** Objeto de registros ({clave: registro}) con los de versión 8 convertidos. */
    function normalizarLogs(logs, tipoSistema) {
        if (!logs || typeof logs !== "object") return logs;
        var out = {};
        Object.keys(logs).forEach(function (k) { out[k] = aFormatoAnterior(logs[k], tipoSistema); });
        return out;
    }

    /** Envuelve el resultado de Firebase (snapshot con val()) para que val() devuelva los registros convertidos. */
    function envolverSnapshot(snapshot, tipoSistema) {
        if (!snapshot || typeof snapshot.val !== "function") return snapshot;
        var valor = normalizarLogs(snapshot.val(), tipoSistema);
        return {
            key: snapshot.key,
            val: function () { return valor; },
            exists: function () { return valor !== null && valor !== undefined; }
        };
    }

    return {
        VERSION: VERSION,
        clase: clase,
        esV8: esV8,
        aFormatoAnterior: aFormatoAnterior,
        fallasDe: fallasDe,
        normalizarLogs: normalizarLogs,
        envolverSnapshot: envolverSnapshot
    };
}));
