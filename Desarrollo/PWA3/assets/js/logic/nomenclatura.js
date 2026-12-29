/**
 * REQ-172 - Nomenclatura de sensores (puro: sin DOM ni Firebase).
 *
 * Los sensores nuevos se nombran con su Id (tabla de abajo). El tipo guardado en
 * systems/{id}/settings/sensors/Sn/type puede tener el nombre nuevo o el anterior:
 *   - canonico(tipo): Id nuevo (Psi/PSI -> PT, NPK -> NS, NPKML -> NS5).
 *   - interno(tipo): nombre que usan las plantillas y que se sigue guardando (NS -> NPK, NS5 -> NPKML,
 *     PT -> Psi). Se guarda el nombre anterior mientras los equipos en campo usen el servidor WS/v7,
 *     que solo conoce esos nombres; WS/v8 entiende los dos.
 * Tipos heredados sin Id nuevo (humedad del suelo, %): SHT, SHT4, Ms.
 * REQ-173: el WM3 (3 tensiometros) va en las redes de sensores: Ms1 en dataRaw como cualquier tensiometro;
 * Ms2 y Ms3 en log.dataWM3 = '{"S1": [Ms2, Ms3]}' (lo escribe el servidor WS/v8).
 * UMD (navegador: DTALogic.nomenclatura / Node: module.exports).
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.DTALogic = root.DTALogic || {};
        root.DTALogic.nomenclatura = factory();
    }
}(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    var CATALOGO = Object.freeze({
        WM:  { modelo: "DTA-WM-01", dispositivo: "Tensiómetro sin base", anterior: "WM" },
        WM3: { modelo: "DTA-WM-03", dispositivo: "Tensiómetro 3 mediciones", anterior: null },
        HT:  { modelo: "DTA-HT-01", dispositivo: "Humedad y temperatura: invernaderos y neveras", anterior: null },
        PT:  { modelo: "DTA-PT-01", dispositivo: "Presión de agua", anterior: "Psi" },
        NS:  { modelo: "DTA-NS-01", dispositivo: "Nutrientes del suelo", anterior: "NPK" },
        NS5: { modelo: "DTA-NS-05", dispositivo: "Perfil del suelo", anterior: "NPKML" },
        CP:  { modelo: "DTA-CP-01", dispositivo: "Composta: Ms y t", anterior: null },
        CP2: { modelo: "DTA-CP-02", dispositivo: "Composta: Ms, pH, EC y t, NPK y fertilidad", anterior: null }
    });

    var HEREDADOS = Object.freeze(["SHT", "SHT4", "Ms"]);

    // Nombre anterior -> Id nuevo (el servidor usa "PSI"; PWA3 guarda "Psi")
    var A_NUEVO = Object.freeze({ PSI: "PT", Psi: "PT", NPK: "NS", NPKML: "NS5" });

    function texto(tipo) {
        return tipo === undefined || tipo === null ? "" : String(tipo).trim();
    }

    /** Id nuevo del tipo; los que no tienen equivalencia quedan igual. */
    function canonico(tipo) {
        var t = texto(tipo);
        return Object.prototype.hasOwnProperty.call(A_NUEVO, t) ? A_NUEVO[t] : t;
    }

    /** Nombre que usan las plantillas y que se guarda (el anterior si existe). */
    function interno(tipo) {
        var c = canonico(tipo);
        var fila = CATALOGO[c];
        return fila && fila.anterior ? fila.anterior : texto(tipo);
    }

    /** ¿Mismo tipo con cualquiera de sus nombres? */
    function mismo(a, b) {
        return canonico(a) === canonico(b);
    }

    /** Tensiometros: miden tension en cb (WM, WM3). */
    function esTensiometro(tipo) {
        var c = canonico(tipo);
        return c === "WM" || c === "WM3";
    }

    /** REQ-173: Ms2 y Ms3 del WM3 en la posicion 'indice' del registro, o null si no hay. */
    function lecturasWM3(log, indice) {
        var fuente = log && log.dataWM3;
        var datos = fuente;
        if (typeof fuente === "string") {
            try { datos = JSON.parse(fuente); } catch (e) { return null; }
        }
        var par = datos && datos["S" + indice];
        if (!par || par.length < 2) return null;
        var ms2 = Number(par[0]);
        var ms3 = Number(par[1]);
        return { ms2: isFinite(ms2) ? ms2 : null, ms3: isFinite(ms3) ? ms3 : null };
    }

    /**
     * REQ-175: series de Ms2 y Ms3 (cb) de un WM3 a lo largo de los registros del historial, alineadas con ellos
     * (null donde el registro no tiene dato). Ms1 sale de dataRaw como en cualquier tensiometro.
     */
    function seriesWM3(registros, indice) {
        var ms2 = [];
        var ms3 = [];
        (registros || []).forEach(function (registro) {
            var l = lecturasWM3(registro, indice);
            ms2.push(l ? l.ms2 : null);
            ms3.push(l ? l.ms3 : null);
        });
        return { ms2: ms2, ms3: ms3 };
    }

    /** Etiqueta para la interfaz: "NS · DTA-NS-01" (o el tipo tal cual si no está en la tabla). */
    function etiqueta(tipo) {
        var c = canonico(tipo);
        var fila = CATALOGO[c];
        return fila ? c + " · " + fila.modelo : texto(tipo);
    }

    /**
     * Copia de settings.sensors con cada tipo en su nombre interno (las plantillas comparan con él).
     * No modifica el original. Devuelve el mismo objeto si no hay nada que cambiar.
     */
    function normalizarSensores(sensores) {
        if (!sensores || typeof sensores !== "object") return sensores;
        var cambia = false;
        var copia = {};
        for (var clave in sensores) {
            if (!Object.prototype.hasOwnProperty.call(sensores, clave)) continue;
            var s = sensores[clave];
            if (/^S\d+$/.test(clave) && s && typeof s === "object" && s.type !== undefined && interno(s.type) !== s.type) {
                var otro = {};
                for (var campo in s) {
                    if (Object.prototype.hasOwnProperty.call(s, campo)) otro[campo] = s[campo];
                }
                otro.type = interno(s.type);
                copia[clave] = otro;
                cambia = true;
            } else {
                copia[clave] = s;
            }
        }
        return cambia ? copia : sensores;
    }

    return {
        CATALOGO: CATALOGO,
        HEREDADOS: HEREDADOS,
        canonico: canonico,
        interno: interno,
        mismo: mismo,
        etiqueta: etiqueta,
        esTensiometro: esTensiometro,
        lecturasWM3: lecturasWM3,
        seriesWM3: seriesWM3,
        normalizarSensores: normalizarSensores
    };
}));
