/**
 * REQ-121/122 - Estaciones meteorologicas locales: catalogo (Firebase /stations, respaldo
 * assets/data/estaciones.json) y settings.station.
 * UMD, sin dependencias.
 *
 * settings.station = { region: "NAMIQUIPA", id: "_osm" }
 * El servidor (WS v7) consulta estaciones.php?...&re=<region>&es=<id> para completar HR y temperatura.
 * REQ-182: cada estacion puede traer latitude/longitude (y altitude) para verla en el mapa; si /stations no las trae,
 * se completan con las del respaldo (tomadas de UNIFRUT REM). Agrupacion por celdas de pantalla (zona visible) y
 * lectura de estaciones.php (dia e historial).
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.DTALogic = root.DTALogic || {};
        root.DTALogic.estaciones = factory();
    }
}(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    function lista(catalogo) {
        return Array.isArray(catalogo) ? catalogo.filter(function (e) {
            return e && typeof e.id === "string" && typeof e.region === "string";
        }) : [];
    }

    /** Regiones en el orden del catalogo, sin repetir. */
    function regiones(catalogo) {
        var vistas = [];
        lista(catalogo).forEach(function (e) {
            if (vistas.indexOf(e.region) < 0) vistas.push(e.region);
        });
        return vistas;
    }

    /** Estaciones de una region, en el orden del catalogo. */
    function deRegion(catalogo, region) {
        return lista(catalogo).filter(function (e) { return e.region === region; });
    }

    function buscar(catalogo, id) {
        var encontrada = null;
        lista(catalogo).some(function (e) {
            if (e.id === id) { encontrada = e; return true; }
            return false;
        });
        return encontrada;
    }

    /**
     * Valor de settings.station listo para los selectores: siempre { region, id }.
     * Acepta el objeto nuevo y el texto de REQ-120 ("_fac"), cuya region se toma del catalogo.
     */
    function normalizar(valor, catalogo) {
        if (typeof valor === "string") {
            var id = valor.trim();
            var e = buscar(catalogo, id);
            return { region: e ? e.region : "", id: id };
        }
        // REQ-188: estacion de otra red ({ fuente, id, name... }): se conserva tal cual
        if (valor && typeof valor === "object" && valor.fuente && valor.fuente !== "unifrut") {
            var copia = {};
            Object.keys(valor).forEach(function (k) { copia[k] = valor[k]; });
            copia.region = typeof valor.region === "string" ? valor.region : "";
            copia.id = typeof valor.id === "string" ? valor.id.trim() : String(valor.id == null ? "" : valor.id);
            return copia;
        }
        if (valor && typeof valor === "object") {
            var idObj = typeof valor.id === "string" ? valor.id.trim() : "";
            var region = typeof valor.region === "string" ? valor.region.trim() : "";
            if (!region && idObj) {
                var porId = buscar(catalogo, idObj);
                if (porId) region = porId.region;
            }
            return { region: region, id: idObj };
        }
        return { region: "", id: "" };
    }

    /**
     * Lo que se guarda en Firebase: { region, id } si la estacion existe en esa region del catalogo;
     * null (sin estacion: Firebase elimina la clave) en otro caso.
     */
    function paraGuardar(valor, catalogo) {
        var v = normalizar(valor, catalogo);
        var e = buscar(catalogo, v.id);
        if (!e || e.region !== v.region) return null;
        return { region: e.region, id: e.id };
    }

    /** "FACIATEC (NAMIQUIPA)" o "" */
    function etiqueta(valor, catalogo) {
        var e = buscar(catalogo, normalizar(valor, catalogo).id);
        return e ? e.name + " (" + e.region + ")" : "";
    }

    function texto(v) {
        return typeof v === "string" ? v.trim() : (typeof v === "number" ? String(v) : "");
    }

    function nombreDe(o) {
        return texto(o.name) || texto(o.estacion) || texto(o.nombre);
    }

    function esObjeto(v) {
        return v !== null && typeof v === "object";
    }

    /**
     * REQ-122: convierte el nodo /stations de Firebase en [{ id, name, region }]. Acepta:
     *   - lista u objeto de estaciones: [{ id, name, region }] o { "_osm": { name, region } }
     *     (tambien "estacion"/"nombre" en lugar de "name")
     *   - agrupado por region: { "NAMIQUIPA": { "_osm": "Óscar Soto Maynez" } },
     *     { "NAMIQUIPA": { "_osm": { name } } } o { "NAMIQUIPA": [{ id, name }] }
     * En el agrupado, la region no empieza con "_" y el id de estacion si (como "_osm"), salvo que traiga "id".
     * Descarta entradas sin id o sin region y los id repetidos (gana el primero).
     */
    function desdeFirebase(valor) {
        var salida = [];
        var vistos = {};
        function agregar(id, name, region, origen) {
            id = texto(id); region = texto(region);
            if (!id || !region || vistos[id]) return;
            vistos[id] = true;
            var e = { id: id, name: texto(name) || id, region: region };
            var c = coordenadasDe(origen);                          // REQ-182
            if (c) { e.latitude = c.latitude; e.longitude = c.longitude; }
            salida.push(e);
        }
        if (!esObjeto(valor)) return salida;
        Object.keys(valor).forEach(function (clave) {
            var v = valor[clave];
            if (!esObjeto(v)) return;
            if (texto(v.region) || texto(v.re)) {                    // estacion suelta
                agregar(texto(v.id) || clave, nombreDe(v), texto(v.region) || texto(v.re), v);
                return;
            }
            if (clave.charAt(0) === "_") return;                   // un id de estacion no es una region
            Object.keys(v).forEach(function (sub) {                  // agrupado por region
                var e = v[sub];
                var esId = sub.charAt(0) === "_";
                if (typeof e === "string") { if (esId) agregar(sub, e, clave); }
                else if (esObjeto(e) && (texto(e.id) || esId)) agregar(texto(e.id) || sub, nombreDe(e), clave, e);
            });
        });
        return salida;
    }

    // ===================== REQ-182: estaciones en el mapa =====================

    /** { latitude, longitude } validos de un objeto (latitude/longitude o lat/lng), o null. */
    function coordenadasDe(o) {
        if (!esObjeto(o)) return null;
        var lat = Number(o.latitude !== undefined ? o.latitude : o.lat);
        var lng = Number(o.longitude !== undefined ? o.longitude : (o.lng !== undefined ? o.lng : o.lon));
        if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
        if (o.latitude === "" || o.longitude === "" || o.latitude === null || o.longitude === null) return null;
        return { latitude: lat, longitude: lng };
    }

    /** Copia del catalogo con las coordenadas (y altitud) del respaldo para las estaciones que no las traen. */
    function completarCoordenadas(catalogo, respaldo) {
        var porId = {};
        lista(respaldo).forEach(function (e) { porId[e.id] = e; });
        return lista(catalogo).map(function (e) {
            var copia = {};
            Object.keys(e).forEach(function (k) { copia[k] = e[k]; });
            var r = porId[e.id];
            if (!coordenadasDe(copia) && r && coordenadasDe(r)) {
                copia.latitude = Number(r.latitude);
                copia.longitude = Number(r.longitude);
            }
            if (copia.altitude === undefined && r && r.altitude !== undefined) copia.altitude = r.altitude;
            return copia;
        });
    }

    /** Estaciones del catalogo que se pueden poner en el mapa. */
    function conUbicacion(catalogo) {
        return lista(catalogo).filter(function (e) { return !!coordenadasDe(e); });
    }

    /**
     * Agrupa puntos de pantalla { x, y, estacion } en celdas de `celda` px: un grupo por celda con su centro (promedio).
     * Solo se pasan los puntos de la zona visible del mapa; con zoom de cerca cada estacion queda sola.
     */
    function agrupar(puntos, celda) {
        var tam = celda > 0 ? celda : 60;
        var grupos = {}, orden = [];
        (puntos || []).forEach(function (p) {
            if (!p || !isFinite(p.x) || !isFinite(p.y)) return;
            var clave = Math.floor(p.x / tam) + ":" + Math.floor(p.y / tam);
            if (!grupos[clave]) { grupos[clave] = { estaciones: [], x: 0, y: 0 }; orden.push(clave); }
            grupos[clave].estaciones.push(p.estacion);
            grupos[clave].x += p.x;
            grupos[clave].y += p.y;
        });
        return orden.map(function (clave) {
            var g = grupos[clave], n = g.estaciones.length;
            return { estaciones: g.estaciones, x: g.x / n, y: g.y / n };
        });
    }

    function dosDigitos(n) { return (n < 10 ? "0" : "") + n; }
    /** aaaa-mm-dd local de una fecha (o de hoy). */
    function fechaIso(fecha) {
        var d = fecha instanceof Date ? fecha : new Date();
        return d.getFullYear() + "-" + dosDigitos(d.getMonth() + 1) + "-" + dosDigitos(d.getDate());
    }
    /** aaaa-mm-dd de `dias` dias antes de `fecha` (local). */
    function diasAntes(fecha, dias) {
        var d = fecha instanceof Date ? new Date(fecha.getTime()) : new Date();
        d.setDate(d.getDate() - dias);
        return fechaIso(d);
    }

    // ===================== REQ-184: varias redes (WS/meteo/estaciones.php) =====================
    var FUENTES = {
        unifrut: { nombre: "UNIFRUT REM", color: "#1565c0" },
        jcas: { nombre: "JCAS / UACJ", color: "#6a1b9a" },
        sih: { nombre: "CONAGUA SIH", color: "#2e7d32" },
        noaa: { nombre: "NOAA NCEI", color: "#00838f" },
        meteostat: { nombre: "Meteostat", color: "#ef6c00" },
        synoptic: { nombre: "Synoptic Data", color: "#c62828" }
    };
    function fuenteDe(e) { return (e && FUENTES[e.fuente]) ? e.fuente : "unifrut"; }
    /** Clave unica de una estacion entre todas las redes ("jcas:2"). */
    function claveDe(e) { return fuenteDe(e) + ":" + (e && e.id); }

    /** Estaciones del catalogo del servidor (descarta las que no traen fuente, id o coordenadas). */
    function desdeServidor(respuesta) {
        var lista = respuesta && Array.isArray(respuesta.estaciones) ? respuesta.estaciones : [];
        return lista.filter(function (e) {
            return e && FUENTES[e.fuente] && texto(e.id) && coordenadasDe(e);
        }).map(function (e) {
            var c = coordenadasDe(e);
            var copia = { fuente: e.fuente, id: texto(e.id), name: texto(e.name) || texto(e.id), region: texto(e.region),
                latitude: c.latitude, longitude: c.longitude };
            if (e.altitude !== undefined && e.altitude !== null) copia.altitude = e.altitude;
            if (e.actualizada) copia.actualizada = texto(e.actualizada);
            return copia;
        });
    }

    /** Celdas de `paso` grados que cubren una zona {s, w, n, e} (para pedir el catalogo por partes y no repetir). */
    function celdas(zona, paso) {
        var p = paso > 0 ? paso : 2, r = [];
        for (var s = Math.floor(zona.s / p) * p; s < zona.n; s += p) {
            for (var w = Math.floor(zona.w / p) * p; w < zona.e; w += p) r.push({ s: s, w: w, n: s + p, e: w + p, clave: s + "," + w });
        }
        return r;
    }
    function urlDeCatalogo(base, celda) {
        return base + "?accion=catalogo&bbox=" + [celda.s, celda.w, celda.n, celda.e].join(",");
    }
    function urlDeDatos(base, estacion, desde, hasta) {
        return base + "?accion=datos&fuente=" + encodeURIComponent(fuenteDe(estacion)) + "&id=" + encodeURIComponent(estacion.id) +
            "&fi=" + encodeURIComponent(desde) + "&ff=" + encodeURIComponent(hasta);
    }

    /** URL de estaciones.php para una estacion y un rango (aaaa-mm-dd). */
    function urlDeConsulta(base, estacion, desde, hasta) {
        return base + "?fi=" + encodeURIComponent(desde) + "&ff=" + encodeURIComponent(hasta) + "&tp=Hora" +
            "&re=" + encodeURIComponent(estacion.region) + "&es=" + encodeURIComponent(estacion.id);
    }

    function numero(v) {
        if (v === null || v === undefined) return null;
        var t = String(v).trim().replace(",", ".");
        if (t === "" || t === "-" || /^n\/?a$/i.test(t)) return null;
        var n = Number(t);
        return isFinite(n) ? n : null;
    }

    var CAMPOS = ["tmax", "tmin", "tprom", "hmax", "hmin", "hprom", "vprom", "vmax", "rad", "pret", "eto", "evap", "pres"];
    var CAMPOS_BASICOS = ["tmax", "tmin", "tprom", "hmax", "hmin", "hprom", "rad", "eto", "evap"];   // sin ellos el dia esta vacio
    /** Renglones diarios de estaciones.php, ordenados por fecha y con numeros (null = sin dato). */
    function filasDeRespuesta(respuesta) {
        if (!Array.isArray(respuesta)) return [];
        return respuesta.filter(function (f) {
            return f && /^\d{4}-\d{2}-\d{2}$/.test(String(f.fecha || "").trim());
        }).map(function (f) {
            var fila = { fecha: String(f.fecha).trim() };
            CAMPOS.forEach(function (c) { fila[c] = numero(f[c]); });
            ["htmax", "htmin", "vdir", "periodo"].forEach(function (c) { fila[c] = texto(f[c]) || null; });   // horas y direccion
            if (f.modelo) fila.modelo = true;                    // REQ-184: Meteostat, dia estimado con un modelo
            fila.vacia = CAMPOS_BASICOS.every(function (c) { return fila[c] === null || fila[c] === 0; });
            return fila;
        }).sort(function (a, b) { return a.fecha < b.fecha ? -1 : (a.fecha > b.fecha ? 1 : 0); });
    }

    /** El renglon mas reciente con datos (el de hoy si ya hay; si no, el anterior), o null. */
    function ultimoDia(filas) {
        for (var i = filas.length - 1; i >= 0; i--) if (!filas[i].vacia) return filas[i];
        return null;
    }

    /** Parametros del dia para mostrar: [{ clave, etiqueta, valor, unidad }]. */
    // REQ-188: icono (Material Icons) y tono de cada variable
    var PARAMETROS = [
        { clave: "tmax", etiqueta: "Temperatura máxima", unidad: "°C", hora: "htmax", icono: "thermostat", tono: "calor" },
        { clave: "tmin", etiqueta: "Temperatura mínima", unidad: "°C", hora: "htmin", icono: "ac_unit", tono: "frio" },
        { clave: "tprom", etiqueta: "Temperatura promedio", unidad: "°C", icono: "device_thermostat", tono: "templado" },
        { clave: "hmax", etiqueta: "Humedad relativa máxima", unidad: "%", icono: "water_drop", tono: "agua" },
        { clave: "hmin", etiqueta: "Humedad relativa mínima", unidad: "%", icono: "opacity", tono: "agua" },
        { clave: "hprom", etiqueta: "Humedad relativa promedio", unidad: "%", icono: "water_drop", tono: "agua" },
        { clave: "vprom", etiqueta: "Viento promedio", unidad: "km/h", icono: "air", tono: "viento" },
        { clave: "vmax", etiqueta: "Viento máximo", unidad: "km/h", texto: "vdir", icono: "storm", tono: "viento" },
        { clave: "rad", etiqueta: "Radiación solar", unidad: "kW/m²", icono: "wb_sunny", tono: "sol" },
        { clave: "pret", etiqueta: "Precipitación", unidad: "mm", icono: "umbrella", tono: "agua" },
        { clave: "eto", etiqueta: "Evapotranspiración (ETo)", unidad: "mm", icono: "grass", tono: "planta" },
        { clave: "evap", etiqueta: "Evaporación", unidad: "mm", icono: "waves", tono: "agua" },
        { clave: "pres", etiqueta: "Presión atmosférica", unidad: "hPa", icono: "speed", tono: "neutro" }
    ];
    /** REQ-188: iconos de las condiciones actuales (temp, hr, viento, presion) */
    var ICONOS_ACTUAL = {
        temp: { icono: "device_thermostat", tono: "templado" }, hr: { icono: "water_drop", tono: "agua" },
        viento: { icono: "air", tono: "viento" }, presion: { icono: "speed", tono: "neutro" }
    };
    function parametros(fila) {
        return PARAMETROS.map(function (p) {
            var extra = fila ? (p.hora && fila[p.hora] ? "a las " + fila[p.hora] : (p.texto && fila[p.texto] ? fila[p.texto] : "")) : "";
            return { clave: p.clave, etiqueta: p.etiqueta, unidad: p.unidad, valor: fila ? fila[p.clave] : null, detalle: extra, icono: p.icono, tono: p.tono };
        }).filter(function (p) {
            // REQ-184: cada red mide cosas distintas: solo lo que la estacion reporta
            return p.valor !== null;
        });
    }

    // ---------- REQ-188: fuente meteorologica del sistema ----------

    /**
     * settings.weatherSource: "station" (estacion cercana, settings.station), "openmeteo" (modelo Open-Meteo) o "none".
     * Sin el campo (sistemas anteriores): "station" si tiene estacion, si no "openmeteo" (lo que ya hacia el servidor).
     */
    var FUENTES_METEO = ["station", "openmeteo", "none"];
    function fuenteMeteo(settings) {
        var f = settings && settings.weatherSource;
        if (FUENTES_METEO.indexOf(f) >= 0) return f;
        var st = settings && settings.station;
        var id = typeof st === "string" ? st.trim() : (esObjeto(st) && typeof st.id === "string" ? st.id.trim() : "");
        return id ? "station" : "openmeteo";
    }

    /** Clave ("fuente:id") de la estacion guardada en settings.station; "" si no hay. Las de antes son de UNIFRUT. */
    function claveGuardada(station) {
        if (typeof station === "string") return station.trim() ? "unifrut:" + station.trim() : "";
        if (!esObjeto(station) || !texto(station.id)) return "";
        return claveDe({ fuente: station.fuente, id: texto(station.id) });
    }

    /** Distancia en km entre dos puntos { latitude, longitude } (haversine). */
    function distanciaKm(a, b) {
        var ca = coordenadasDe(a), cb = coordenadasDe(b);
        if (!ca || !cb) return null;
        var r = Math.PI / 180, dLat = (cb.latitude - ca.latitude) * r, dLng = (cb.longitude - ca.longitude) * r;
        var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(ca.latitude * r) * Math.cos(cb.latitude * r) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
    }

    /**
     * Estaciones mas cercanas a un punto (todas las redes): [{ clave, estacion, km, texto }], de la mas cercana a la
     * mas lejana, hasta `maximo` (12) y a lo mas `radioKm` (150). texto = "Nombre · Red · 12.3 km".
     */
    function cercanas(estaciones, punto, maximo, radioKm) {
        var max = maximo || 12, radio = radioKm || 150;
        if (!coordenadasDe(punto)) return [];
        return (Array.isArray(estaciones) ? estaciones : []).map(function (e) {
            return { clave: claveDe(e), estacion: e, km: distanciaKm(punto, e) };
        }).filter(function (x) { return x.km !== null && x.km <= radio; }).sort(function (a, b) { return a.km - b.km; })
            .slice(0, max).map(function (x) {
                var fuente = FUENTES[fuenteDe(x.estacion)];
                x.texto = [x.estacion.name, fuente ? fuente.nombre : "", (Math.round(x.km * 10) / 10) + " km"].filter(Boolean).join(" · ");
                return x;
            });
    }

    /** settings.station para guardar: { fuente, id, region, name, latitude, longitude } (sin campos vacios) o null. */
    function estacionParaGuardar(e) {
        if (!esObjeto(e) || !texto(e.id)) return null;
        var c = coordenadasDe(e), out = { fuente: fuenteDe(e), id: texto(e.id) };
        if (texto(e.region)) out.region = texto(e.region);
        if (texto(e.name)) out.name = texto(e.name);
        if (c) { out.latitude = Math.round(c.latitude * 1e6) / 1e6; out.longitude = Math.round(c.longitude * 1e6) / 1e6; }
        return out;
    }

    /** Google Maps: como llegar a la estacion. */
    function urlComoLlegar(estacion) {
        var c = coordenadasDe(estacion);
        return c ? "https://www.google.com/maps/dir/?api=1&destination=" + c.latitude.toFixed(6) + "," + c.longitude.toFixed(6) + "&travelmode=driving" : "";
    }

    return {
        coordenadasDe: coordenadasDe,
        completarCoordenadas: completarCoordenadas,
        conUbicacion: conUbicacion,
        agrupar: agrupar,
        fechaIso: fechaIso,
        diasAntes: diasAntes,
        urlDeConsulta: urlDeConsulta,
        FUENTES: FUENTES,
        fuenteDe: fuenteDe,
        claveDe: claveDe,
        desdeServidor: desdeServidor,
        celdas: celdas,
        urlDeCatalogo: urlDeCatalogo,
        urlDeDatos: urlDeDatos,
        filasDeRespuesta: filasDeRespuesta,
        ultimoDia: ultimoDia,
        PARAMETROS: PARAMETROS,
        ICONOS_ACTUAL: ICONOS_ACTUAL,
        FUENTES_METEO: FUENTES_METEO,
        fuenteMeteo: fuenteMeteo,
        claveGuardada: claveGuardada,
        distanciaKm: distanciaKm,
        cercanas: cercanas,
        estacionParaGuardar: estacionParaGuardar,
        parametros: parametros,
        urlComoLlegar: urlComoLlegar,
        desdeFirebase: desdeFirebase,
        regiones: regiones,
        deRegion: deRegion,
        buscar: buscar,
        normalizar: normalizar,
        paraGuardar: paraGuardar,
        etiqueta: etiqueta
    };
}));
