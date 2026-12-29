/**
 * REQ-040 - Reglas de las fichas tecnicas de cultivos (puras: sin DOM ni Firebase).
 *
 * Un cultivo en /cultivos tiene la forma:
 *   { culture, detail, price: "0.00", type?, plan: [ { day: "10~15", action, detail, type } ] }
 * `day` puede venir como "10~15" (margen de aplicacion), como numero o vacio.
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.DTALogic = root.DTALogic || {};
        root.DTALogic.cultivos = factory();
    }
}(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    // Fuera de este rango el dia no se muestra (mismo criterio que la vista anterior).
    var DIA_MINIMO = -360;
    var DIA_MAXIMO = 36000;

    /** Precio 0 (como texto "0.00", "0" o numero). Sin precio = de pago, como antes. */
    function esGratuito(cultivo) {
        if (!cultivo || cultivo.price === undefined || cultivo.price === null || cultivo.price === "") return false;
        var precio = Number(String(cultivo.price).replace(",", "."));
        return isFinite(precio) && precio === 0;
    }

    /** Lista de cultivos para mostrar: acepta objeto o arreglo; sin nulos ni tipo "n". */
    function cultivosVisibles(lista) {
        if (!lista || typeof lista !== "object") return [];
        var valores = Array.isArray(lista) ? lista : Object.keys(lista).map(function (clave) { return lista[clave]; });
        return valores.filter(function (cultivo) {
            return cultivo && typeof cultivo === "object" && cultivo.culture && cultivo.type !== "n";
        });
    }

    /** "10~15" -> 10; 7 -> 7; "" / null / "abc" -> null */
    function diaDeInicio(valor) {
        if (typeof valor === "number") return isFinite(valor) ? valor : null;
        if (typeof valor !== "string" || !valor.trim()) return null;
        var numero = parseInt(valor.split("~")[0], 10);
        return isFinite(numero) ? numero : null;
    }

    function diaVisible(dia) {
        return dia !== null && dia >= DIA_MINIMO && dia <= DIA_MAXIMO;
    }

    /**
     * Ficha lista para mostrar. Devuelve una COPIA: no modifica el cultivo recibido.
     * Antes la vista convertia `day` sobre el objeto compartido y, al abrir la ficha por segunda
     * vez, todas las etapas quedaban en el dia 0 (REQ-040 F-1).
     */
    function prepararFicha(cultivo) {
        var origen = cultivo || {};
        var etapas = (Array.isArray(origen.plan) ? origen.plan : [])
            .filter(function (etapa) { return etapa && etapa.type !== "n"; })
            .map(function (etapa) {
                var dia = diaDeInicio(etapa.day);
                var rango = (etapa.day === undefined || etapa.day === null || etapa.day === "") ? null : String(etapa.day);
                return {
                    dia: dia,
                    mostrarDia: diaVisible(dia),
                    rango: rango,
                    accion: etapa.action || "",
                    detalle: etapa.detail || ""
                };
            });
        etapas.sort(function (a, b) {
            if (a.dia === null && b.dia === null) return 0;
            if (a.dia === null) return 1;
            if (b.dia === null) return -1;
            return a.dia - b.dia;
        });
        return { cultivo: origen.culture || "", detalle: origen.detail || "", etapas: etapas };
    }

    /**
     * REQ-052 - Fases fenologicas para el selector del sensor (comunes a la mayoria de cultivos).
     * El valor guardado sigue siendo texto (`phenologicalStage`), como cuando era un campo libre.
     */
    var FASES_FENOLOGICAS = [
        "Germinación / emergencia",
        "Desarrollo vegetativo",
        "Inicio de floración",
        "Floración",
        "Cuajado de fruto",
        "Desarrollo / llenado de fruto",
        "Maduración",
        "Cosecha",
        "Postcosecha / reposo"
    ];

    /** Lista para el selector; si lo guardado no esta en la lista (antes era texto libre), se conserva. */
    function fasesConActual(actual) {
        var lista = FASES_FENOLOGICAS.slice();
        var texto = typeof actual === "string" ? actual.trim() : "";
        if (texto && lista.indexOf(texto) < 0) lista.push(texto);
        return lista;
    }

    // ---------- REQ-144: varios cultivos por sensor (invernaderos) ----------

    function textoDe(v) { return typeof v === "string" ? v.trim() : ""; }

    /**
     * Cultivos de un sensor: [{ culture, phenologicalStage }]. Lee `sensor.cultures` (arreglo, u objeto como lo
     * devuelve Firebase) y, si no hay, el cultivo unico de siempre (`culture` / `phenologicalStage`).
     */
    function cultivosDeSensor(sensor) {
        var s = sensor || {};
        var lista = Array.isArray(s.cultures) ? s.cultures
            : (s.cultures && typeof s.cultures === "object" ? Object.keys(s.cultures).sort().map(function (k) { return s.cultures[k]; }) : null);
        if (!lista) return textoDe(s.culture) ? [{ culture: textoDe(s.culture), phenologicalStage: textoDe(s.phenologicalStage) }] : [];
        return lista.filter(function (c) { return c && typeof c === "object"; })
            .map(function (c) { return { culture: textoDe(c.culture), phenologicalStage: textoDe(c.phenologicalStage) }; });
    }

    /**
     * Deja el sensor listo para guardar: `cultures` sin vacios ni repetidos (por nombre) y, para lo que espera un
     * solo cultivo (fase, alertas de plagas, resumen), `culture` / `phenologicalStage` = el primero.
     */
    function normalizarCultivosDeSensor(sensor) {
        if (!sensor || typeof sensor !== "object") return sensor;
        var vistos = {};
        var lista = cultivosDeSensor(sensor).filter(function (c) {
            var clave = c.culture.toLowerCase();
            if (!c.culture || vistos[clave]) return false;
            vistos[clave] = true;
            return true;
        });
        sensor.cultures = lista;
        sensor.culture = lista.length ? lista[0].culture : "";
        sensor.phenologicalStage = lista.length ? lista[0].phenologicalStage : "";
        return sensor;
    }

    // REQ-151: nombres de cultivo mal escritos en la base (catalogo /cultivos y cultivos de los equipos).
    // "Jalape\uFFFD\uFFFDo": la "ñ" se guardo con otra codificacion (quedan caracteres de reemplazo).
    var CORRECCIONES = [
        { patron: /jalape(\uFFFD+|\u00C3\u00B1|\u00C3\u2018|\?+)o/gi, texto: "Jalapeño" },
        { patron: /\bmanazana(s?)\b/gi, texto: "Manzana$1" },
        { patron: /\bNu\u00e9z\b/g, texto: "Nuez" }                    // REQ-207: catalogo anterior
    ];

    /** Nombre corregido (o el mismo si no hay nada que corregir). */
    function corregirNombre(texto) {
        if (typeof texto !== "string") return texto;
        return CORRECCIONES.reduce(function (t, c) { return t.replace(c.patron, c.texto); }, texto);
    }

    /**
     * Cambios para corregir los nombres en un objeto de la base: { "ruta/relativa/culture": "Manzana", ... }
     * (solo los campos `campos`, por defecto culture y detail; hasta 6 niveles). Objeto vacio si no hay nada.
     */
    function correccionesDeNombres(objeto, campos) {
        var nombres = campos || ["culture", "detail"];
        var cambios = {};
        (function recorrer(nodo, ruta, nivel) {
            if (!nodo || typeof nodo !== "object" || nivel > 6) return;
            Object.keys(nodo).forEach(function (clave) {
                var valor = nodo[clave];
                var aqui = ruta ? ruta + "/" + clave : clave;
                if (typeof valor === "string") {
                    if (nombres.indexOf(clave) >= 0 && corregirNombre(valor) !== valor) cambios[aqui] = corregirNombre(valor);
                } else {
                    recorrer(valor, aqui, nivel + 1);
                }
            });
        })(objeto, "", 0);
        return cambios;
    }

    /** Aplica los cambios ({ "a/b/c": v }) al objeto en memoria (lo que se escribio en la base). */
    function aplicarCorrecciones(objeto, cambios) {
        Object.keys(cambios || {}).forEach(function (ruta) {
            var partes = ruta.split("/");
            var nodo = objeto;
            for (var i = 0; i < partes.length - 1 && nodo; i++) nodo = nodo[partes[i]];
            if (nodo && typeof nodo === "object") nodo[partes[partes.length - 1]] = cambios[ruta];
        });
        return objeto;
    }


    // ---------- REQ-207: BD de cultivos v3 (variantes, plagas con sintomas, datos tecnicos) ----------

    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    var TIPOS_ETAPA = { p: "Labor", s: "Siembra", r: "Riego", f: "Fertilización", m: "Malezas", c: "Cosecha" };
    // Orden de preferencia de la variante que representa al cultivo en los selectores (su plan se usa para programar
    // el riego por dias desde la siembra): la de produccion tiene meses, no dias, asi que va al final.
    var PREFERENCIA_VARIANTE = ["", "trasplante", "siembra directa", "primavera-verano", "ciclo medio", "plantilla", "establecimiento"];

    var NOMBRE_KC = { EMERGENCIA: "Emergencia", VEGETATIVO: "Vegetativo", PRODUCCION: "Producción", MADUREZ: "Madurez" };
    /** "produccion" -> "Producción"; "ciclo corto" -> "Ciclo corto". */
    function nombreVariante(v) {
        var t = textoDe(v);
        if (!t) return "";
        if (t.toLowerCase() === "produccion") return "Producción";
        return t.charAt(0).toUpperCase() + t.slice(1);
    }

    function esCultivo(c) { return !!(c && typeof c === "object" && c.culture); }

    function prioridad(c) {
        var v = textoDe(c.variante).toLowerCase();
        if (v === "produccion") return 99;
        var i = PREFERENCIA_VARIANTE.indexOf(v);
        return i < 0 ? 50 : i;
    }

    /**
     * Catalogo para los selectores: un cultivo por nombre (las variantes comparten `culture`). La entrada elegida es
     * una copia de la variante preferida con las plagas de TODAS sus variantes (sin repetir) y `variantes` (claves).
     * Las claves que no son cultivos (`metadata`) se omiten. Devuelve un objeto { clave: cultivo } como antes.
     */
    function catalogoUnico(lista) {
        if (!lista || typeof lista !== "object") return {};
        var claves = Array.isArray(lista) ? lista.map(function (_, i) { return String(i); }) : Object.keys(lista);
        var grupos = {};
        claves.forEach(function (k) {
            var c = lista[k];
            if (!esCultivo(c) || c.type === "n") return;
            var nombre = corregirNombre(textoDe(c.culture));
            (grupos[nombre] = grupos[nombre] || []).push({ clave: k, c: c });
        });
        var out = {};
        Object.keys(grupos).sort(function (a, b) { return a.localeCompare(b, "es"); }).forEach(function (nombre) {
            var g = grupos[nombre].slice().sort(function (a, b) { return prioridad(a.c) - prioridad(b.c) || a.clave.localeCompare(b.clave); });
            var base = g[0];
            var copia = {};
            Object.keys(base.c).forEach(function (k) { copia[k] = base.c[k]; });
            var vistas = {}, plagas = [];
            g.forEach(function (x) {
                (Array.isArray(x.c.diseases) ? x.c.diseases : Object.keys(x.c.diseases || {}).map(function (k) { return x.c.diseases[k]; }))
                    .forEach(function (d) { if (d && d.name && !vistas[d.name]) { vistas[d.name] = true; plagas.push(d); } });
            });
            copia.culture = nombre;
            copia.diseases = plagas;
            var variantes = [];
            g.forEach(function (x) {   // idempotente: sobre un catalogo ya unificado conserva sus variantes
                (Array.isArray(x.c.variantes) ? x.c.variantes : [x.clave]).forEach(function (v) { if (variantes.indexOf(v) < 0) variantes.push(v); });
            });
            copia.variantes = variantes;
            out[base.clave] = copia;
        });
        return out;
    }

    /** Cultivo del catalogo (crudo o unico) por nombre, sin acentos ni mayusculas. null si no esta. */
    function cultivoPorNombre(catalogo, nombre) {
        var buscado = sinAcentos(corregirNombre(textoDe(nombre)));
        if (!buscado || !catalogo) return null;
        var unico = catalogoUnico(catalogo);
        var k = Object.keys(unico).filter(function (c) { return sinAcentos(unico[c].culture) === buscado; })[0];
        return k ? unico[k] : null;
    }

    function sinAcentos(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase(); }

    /**
     * Alertas de un sensor con los nombres actuales: si una alerta activa usa un nombre anterior de la plaga (aliases),
     * pasa al nombre nuevo. Devuelve { alertas, cambios } sin modificar la entrada.
     */
    function alertasConNombresActuales(alertas, cultivo) {
        var salida = {}, cambios = 0;
        var actual = {};
        ((cultivo && cultivo.diseases) || []).forEach(function (d) {
            if (!d || !d.name) return;
            (d.aliases || []).forEach(function (a) { actual[a] = d.name; });
        });
        Object.keys(alertas || {}).forEach(function (k) {
            var nuevo = actual[k];
            if (nuevo && nuevo !== k) {
                salida[nuevo] = salida[nuevo] === true || alertas[k] === true;
                cambios++;
            } else if (!(k in salida)) {
                salida[k] = alertas[k];
            } else {
                salida[k] = salida[k] === true || alertas[k] === true;
            }
        });
        return { alertas: salida, cambios: cambios };
    }

    /** "10~15" -> "10 a 15 días"; "Marzo~Abril" -> "Marzo a Abril"; "0" -> "Día 0"; "" -> "" */
    function rangoTexto(valor) {
        var t = valor === undefined || valor === null ? "" : String(valor).trim();
        if (!t) return "";
        var partes = t.split("~").map(function (x) { return x.trim(); });
        var numerico = partes.every(function (x) { return /^-?\d+$/.test(x); });
        if (numerico) {
            if (partes.length === 1 || partes[0] === partes[1]) return "Día " + partes[0];
            return partes[0] + " a " + partes[1] + " días";
        }
        if (partes.length === 2 && partes[0] === partes[1]) return partes[0];
        return partes.join(" a ");
    }

    function mesDe(valor) {
        var i = MESES.indexOf(String(valor || "").split("~")[0].trim().toLowerCase());
        return i < 0 ? null : i;
    }

    function rangoDeCondicion(min, max, unidad) {
        var a = numeroDe(min), b = numeroDe(max);
        if (a === null && b === null) return "";
        if (a === null) return "hasta " + b + unidad;
        if (b === null) return "desde " + a + unidad;
        return a + "–" + b + unidad;
    }
    function numeroDe(v) {
        if (v === undefined || v === null || v === "") return null;
        var n = Number(String(v).replace(",", "."));
        return isFinite(n) ? n : null;
    }

    /** Plagas de un cultivo listas para mostrar: nombre, cientifico, tipo, fase, sintomas, manejo y condiciones. */
    function plagasDeCultivo(cultivo) {
        var lista = cultivo && cultivo.diseases;
        var arr = Array.isArray(lista) ? lista : Object.keys(lista || {}).map(function (k) { return lista[k]; });
        return arr.filter(function (d) { return d && d.name; }).map(function (d) {
            var cond = [rangoDeCondicion(d.Tmin, d.Tmax, " °C"), rangoDeCondicion(d.Rhmin, d.Rhmax, " % HR"),
                        rangoDeCondicion(d.Msmin, d.Msmax, " % humedad del suelo")].filter(Boolean);
            return {
                nombre: d.name, cientifico: textoDe(d.cientifico), tipo: textoDe(d.tipo) || "plaga", organo: textoDe(d.organo),
                fase: textoDe(d.phase), sintomas: textoDe(d.sintomas), manejo: textoDe(d.manejo), condiciones: cond.join(" · "),
                foto: textoDe(d.photo)
            };
        });
    }

    /** Datos tecnicos para la ficha (solo los que existan). */
    function datosTecnicos(cultivo) {
        var c = cultivo || {};
        var filas = [];
        function fila(etiqueta, valor) { if (valor !== undefined && valor !== null && valor !== "") filas.push({ etiqueta: etiqueta, valor: String(valor) }); }
        fila("Nombre científico", c.cientifico);
        fila("Familia", c.familia);
        fila("Variante", nombreVariante(c.variante));
        if (c.calendar) {
            fila("Siembra o plantación (hemisferio norte)", c.calendar.north_hemisphere);
            fila("Siembra o plantación (hemisferio sur)", c.calendar.south_hemisphere);
        }
        fila("Densidad", c.densidad);
        if (c.etapas && c.etapas.total) fila("Etapas (días)", "Inicial " + c.etapas.inicial + " · desarrollo " + c.etapas.desarrollo + " · media " + c.etapas.media + " · final " + c.etapas.final + " (total " + c.etapas.total + ")");
        if (c.Kc) fila("Coeficiente de cultivo (Kc)", ["EMERGENCIA", "VEGETATIVO", "PRODUCCION", "MADUREZ"].filter(function (k) { return c.Kc[k] !== undefined; })
            .map(function (k) { return NOMBRE_KC[k] + " " + c.Kc[k]; }).join(" · "));
        if (c.rootDepth) fila("Profundidad de raíz", c.rootDepth + " m");
        if (c.p) fila("Agotamiento permisible (p)", Math.round(c.p * 100) + " % del agua aprovechable");
        if (c.temperaturas) fila("Temperaturas", "Base " + c.temperaturas.base + " °C · óptima " + (c.temperaturas.optima || []).join("–") + " °C · máxima " + c.temperaturas.maxima + " °C");
        fila("Horas frío", c.horasFrio);
        if (c.nutricion) fila("Nutrición de referencia", "N " + c.nutricion.N + " · P₂O₅ " + c.nutricion.P2O5 + " · K₂O " + c.nutricion.K2O + " kg/ha" + (c.nutricion.rendimiento ? " (" + c.nutricion.rendimiento + ")" : ""));
        if (c.indices && c.indices.NDVI) fila("NDVI esperado", c.indices.NDVI.join(" – ") + (c.satelite && c.satelite.diasAlPico ? " (pico a los ~" + c.satelite.diasAlPico + " días)" : ""));
        if (c.satelite) fila("Lectura satelital", c.satelite.nota);
        return filas;
    }

    /**
     * Ficha completa (REQ-207): la de prepararFicha, con tipo, dosis y margen en texto en cada etapa (los perennes en
     * produccion usan meses), mas las plagas y los datos tecnicos. No modifica el cultivo.
     */
    function prepararFichaCompleta(cultivo) {
        var base = prepararFicha(cultivo);
        var origen = cultivo || {};
        var plan = (Array.isArray(origen.plan) ? origen.plan : []).filter(function (e) { return e && e.type !== "n"; });
        var porAccion = plan.map(function (e) { return e; });
        var usadas = [];
        base.etapas = base.etapas.map(function (et) {
            var i = -1;
            for (var j = 0; j < porAccion.length; j++) {
                if (usadas.indexOf(j) < 0 && (porAccion[j].action || "") === et.accion && String(porAccion[j].day === undefined || porAccion[j].day === null ? "" : porAccion[j].day) === (et.rango || "")) { i = j; break; }
            }
            if (i >= 0) usadas.push(i);
            var e = i >= 0 ? porAccion[i] : {};
            return {
                dia: et.dia, mostrarDia: et.mostrarDia, rango: et.rango, accion: et.accion, detalle: et.detalle,
                tipo: e.type || "", tipoTexto: (e.type === "p" && /^(monitoreo|manejo integrado)/i.test(et.accion)) ? "Sanidad" : (TIPOS_ETAPA[e.type] || ""), dosis: textoDe(e.dose) + (e.type === "r" && /^\d/.test(textoDe(e.dose)) ? " mm" : ""),
                margen: rangoTexto(et.rango), mes: mesDe(et.rango),
                mesCorto: mesDe(et.rango) === null ? "" : MESES[mesDe(et.rango)].charAt(0).toUpperCase() + MESES[mesDe(et.rango)].slice(1, 3)
            };
        });
        // perennes en produccion: por mes (las etapas sin dia quedaron al final en el orden del plan)
        base.etapas.sort(function (a, b) {
            if (a.dia !== null || b.dia !== null) return 0;
            if (a.mes === null && b.mes === null) return 0;
            if (a.mes === null) return 1;
            if (b.mes === null) return -1;
            return a.mes - b.mes;
        });
        base.plagas = plagasDeCultivo(origen);
        base.datos = datosTecnicos(origen);
        base.grupo = textoDe(origen.grupo);
        return base;
    }

    return {
        corregirNombre: corregirNombre,
        correccionesDeNombres: correccionesDeNombres,
        aplicarCorrecciones: aplicarCorrecciones,
        cultivosDeSensor: cultivosDeSensor,
        normalizarCultivosDeSensor: normalizarCultivosDeSensor,
        FASES_FENOLOGICAS: FASES_FENOLOGICAS,
        fasesConActual: fasesConActual,
        esGratuito: esGratuito,
        cultivosVisibles: cultivosVisibles,
        diaDeInicio: diaDeInicio,
        prepararFicha: prepararFicha,
        catalogoUnico: catalogoUnico,
        cultivoPorNombre: cultivoPorNombre,
        alertasConNombresActuales: alertasConNombresActuales,
        rangoTexto: rangoTexto,
        plagasDeCultivo: plagasDeCultivo,
        datosTecnicos: datosTecnicos,
        prepararFichaCompleta: prepararFichaCompleta,
        nombreVariante: nombreVariante
    };
}));
