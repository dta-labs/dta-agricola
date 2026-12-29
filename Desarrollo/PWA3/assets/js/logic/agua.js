/**
 * REQ-194 - Agua aplicada frente a la demanda del cultivo y recomendaciones del Resumen (puro, UMD: DTALogic.agua / Node).
 *
 *   Volumen: tiempo regando en los registros del equipo (/logs del dia) x su caudal configurado. Un intervalo entre dos
 *     registros cuenta como maximo 30 min (si el equipo deja de reportar no se inventa riego). Solo pivotes (PC, PL).
 *   Demanda: ETc = ET0 (Open-Meteo, FAO-56) x Kc del cultivo (FAO-56, mediados de ciclo), menos la lluvia efectiva
 *     (80 %). Cultivo en reposo invernal: sin demanda que comparar.
 *   Ventana: los ultimos 3 dias completos (un pivote riega cada 2-4 dias: un solo dia daria 0 % o 300 %). Solo se compara
 *     si hay registros en cada dia de la ventana (un equipo que no reporta no "dejo de regar").
 *   Lamina aplicada (mm) = volumen (m3) / (superficie (ha) x 10).
 *   Recomendaciones: maximo 3, cada una con donde, que ocurre, que hacer y el dato que la respalda.
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.DTALogic = root.DTALogic || {};
        root.DTALogic.agua = factory();
    }
}(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    var MAX_INTERVALO_MS = 30 * 60000;
    var LLUVIA_EFECTIVA = 0.8;
    var UMBRAL = { falta: 60, exceso: 150, lluviaPosponer: 10 };
    var DIAS_VENTANA = 3;

    // Kc de mediados de ciclo (FAO-56, tabla 12), redondeado. Clave: nombre sin acentos en minusculas.
    var KC = {
        "alfalfa": 0.95, "maiz": 1.2, "maiz forrajero": 1.15, "sorgo": 1.0, "trigo": 1.15, "avena": 1.15, "cebada": 1.15,
        "frijol": 1.15, "papa": 1.15, "cebolla": 1.05, "chile": 1.05, "jalapeno": 1.05, "tomate": 1.15, "jitomate": 1.15,
        "algodon": 1.2, "cacahuate": 1.15, "calabaza": 1.0, "melon": 1.05, "sandia": 1.0, "lechuga": 1.0, "zanahoria": 1.05,
        "nogal": 1.1, "nuez": 1.1, "nogal pecanero": 1.1, "manzana": 0.95, "manzano": 0.95, "durazno": 0.9, "vid": 0.7,
        "uva": 0.7, "citricos": 0.7, "naranja": 0.7, "limon": 0.7, "aguacate": 0.85, "agave": 0.4, "pasto": 0.95, "pradera": 0.95
    };

    function numero(v) {
        if (v === null || v === undefined || v === "" || v === "NaN") return null;
        var n = Number(String(v).replace(",", "."));
        return isFinite(n) ? n : null;
    }

    function clave(texto) {
        return String(texto || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }

    /** Kc del cultivo o null si no esta en la tabla (no se inventa). */
    function kcDe(cultivo) {
        var k = clave(cultivo);
        if (!k) return null;
        if (KC[k] !== undefined) return KC[k];
        var primera = k.split(/\s+/)[0];
        return KC[primera] !== undefined ? KC[primera] : null;
    }

    /** "AAAAMMDD hhmmam" o "AAAAMMDD HH:MM" -> ms (hora local) o null. */
    function instante(fecha) {
        var m = /^(\d{4})(\d{2})(\d{2})\s*(\d{1,2}):?(\d{2})\s*(am|pm)?/i.exec(String(fecha || ""));
        if (!m) return null;
        var h = parseInt(m[4], 10);
        if (m[6]) h = (h % 12) + (m[6].toLowerCase() === "pm" ? 12 : 0);
        var t = new Date(+m[1], +m[2] - 1, +m[3], h, +m[5], 0, 0).getTime();
        return isFinite(t) ? t : null;
    }

    function falso(v) { return v === false || String(v).toLowerCase() === "false"; }

    /** El registro del pivote dice que esta regando: encendido, con energia y sin falla de seguridad. */
    function regandoEnRegistro(r) {
        if (!r || typeof r !== "object") return false;
        var estado = r.status === undefined || r.status === null ? "ON" : String(r.status).toUpperCase();
        return estado === "ON" && !falso(r.voltage) && !falso(r.safety);
    }

    function inicioDelDia(ms) { var d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }

    /**
     * Horas regando hoy y en los `dias` completos anteriores (ventana), a partir de los registros (objeto de RTDB o
     * arreglo); `diasConRegistros` = dias de la ventana con al menos un registro.
     */
    function horasDeRiego(registros, ahora, dias) {
        var n = dias || DIAS_VENTANA;
        var lista = (Array.isArray(registros) ? registros : Object.keys(registros || {}).map(function (k) { return registros[k]; }))
            .map(function (r) { return { t: instante(r && r.date), r: r }; })
            .filter(function (x) { return x.t !== null && x.t <= ahora; })
            .sort(function (a, b) { return a.t - b.t; });
        var hoy = inicioDelDia(ahora), desde = hoy - n * 86400000;
        var horas = { hoy: 0, ventana: 0, dias: n, diasConRegistros: 0, registros: lista.length };
        var conRegistro = {};
        lista.forEach(function (x, i) {
            if (x.t >= desde && x.t < hoy) conRegistro[inicioDelDia(x.t)] = true;
            if (!regandoEnRegistro(x.r)) return;
            var fin = i + 1 < lista.length ? lista[i + 1].t : ahora;
            var dt = Math.min(fin - x.t, MAX_INTERVALO_MS);
            if (dt <= 0) return;
            if (x.t >= hoy) horas.hoy += dt / 3600000;
            else if (x.t >= desde) horas.ventana += dt / 3600000;
        });
        horas.diasConRegistros = Object.keys(conRegistro).length;
        horas.hoy = Math.round(horas.hoy * 100) / 100;
        horas.ventana = Math.round(horas.ventana * 100) / 100;
        return horas;
    }

    /** Superficie (ha) y Kc ponderado de un pivote segun sus sectores (plans); sin sectores, el circulo completo. */
    function superficieYKc(s) {
        var radio = numero(s && s.length) || 0;
        if (!radio) return { ha: null, kc: null, cultivos: [] };
        var arcos = [];
        Object.keys((s && s.plans) || {}).forEach(function (k) {
            var p = s.plans[k];
            if (!p) return;
            var arco = ((Number(p.endAngle) - Number(p.starAngle)) % 360 + 360) % 360 || 360;
            arcos.push({ arco: arco, cultivo: p.culture || "", kc: kcDe(p.culture) });
        });
        var total = arcos.reduce(function (t, a) { return t + a.arco; }, 0) || 360;
        total = Math.min(total, 360);
        var conKc = arcos.filter(function (a) { return a.kc !== null; });
        var pesoKc = conKc.reduce(function (t, a) { return t + a.arco; }, 0);
        var kc = pesoKc ? conKc.reduce(function (t, a) { return t + a.kc * a.arco; }, 0) / pesoKc : null;
        var cultivos = arcos.map(function (a) { return a.cultivo; }).filter(function (c, i, l) { return c && l.indexOf(c) === i; });
        return { ha: Math.PI * radio * radio * total / 360 / 10000, kc: kc === null ? null : Math.round(kc * 100) / 100, cultivos: cultivos };
    }

    /**
     * Balance de un pivote: { clave, nombre, cultivo, ha, caudal (m3/h), kc, horas, m3 {hoy, ventana}, aplicadoMm,
     * etcMm, lluviaMm, demandaMm, porcentaje (de la ventana), reposo, motivo } (motivo explica por que no hay porcentaje).
     * `opciones`: { caudalM3h(valor, unidad), meteo { et0, lluvia, dias } (sumas de la ventana), enReposo(cultivo) }.
     */
    function balanceDeEquipo(s, registros, ahora, opciones) {
        var o = opciones || {};
        var m = o.meteo || {};
        var caudal = o.caudalM3h ? o.caudalM3h(s.caudal, s.caudalUnidad) : null;
        var sup = superficieYKc(s);
        var horas = horasDeRiego(registros, ahora, m.dias || DIAS_VENTANA);
        var b = {
            clave: s.key, nombre: s.name || "Equipo", cultivo: sup.cultivos.join(", "), ha: sup.ha === null ? null : Math.round(sup.ha * 10) / 10,
            caudal: caudal, horas: horas, kc: sup.kc, dias: horas.dias,
            m3: { hoy: caudal === null ? null : Math.round(caudal * horas.hoy), ventana: caudal === null ? null : Math.round(caudal * horas.ventana) },
            aplicadoMm: null, demandaMm: null, porcentaje: null, reposo: false, motivo: ""
        };
        if (caudal === null) { b.motivo = "sin caudal"; return b; }
        if (!sup.ha) { b.motivo = "sin radio"; return b; }
        b.aplicadoMm = Math.round(b.m3.ventana / (sup.ha * 10) * 10) / 10;
        if (horas.diasConRegistros < horas.dias) { b.motivo = "registros incompletos"; return b; }
        if (!isFinite(m.et0)) { b.motivo = "sin ET0"; return b; }
        if (sup.kc === null) { b.motivo = "sin cultivo"; return b; }
        if (o.enReposo && sup.cultivos.length && sup.cultivos.every(function (c) { return o.enReposo(c); })) { b.reposo = true; b.motivo = "en reposo"; return b; }
        var etc = m.et0 * sup.kc;
        var lluvia = isFinite(m.lluvia) ? m.lluvia * LLUVIA_EFECTIVA : 0;
        b.etcMm = Math.round(etc * 10) / 10;
        b.lluviaMm = Math.round(lluvia * 10) / 10;
        b.demandaMm = Math.round(Math.max(0, etc - lluvia) * 10) / 10;
        b.porcentaje = b.demandaMm > 1 ? Math.round(b.aplicadoMm * 100 / b.demandaMm) : null;
        if (b.porcentaje === null) b.motivo = "lluvia suficiente";
        return b;
    }

    /** Totales para el indicador: m3 de hoy (estimado) y el porcentaje de la ventana ponderado por la demanda. */
    function totales(balances) {
        var conCaudal = balances.filter(function (b) { return b.caudal !== null; });
        var comparables = balances.filter(function (b) { return b.porcentaje !== null; });
        var demanda = comparables.reduce(function (t, b) { return t + b.demandaMm * b.ha * 10; }, 0);
        var aplicado = comparables.reduce(function (t, b) { return t + b.m3.ventana; }, 0);
        return {
            hoyM3: conCaudal.length ? conCaudal.reduce(function (t, b) { return t + b.m3.hoy; }, 0) : null,
            ventanaM3: conCaudal.length ? conCaudal.reduce(function (t, b) { return t + b.m3.ventana; }, 0) : null,
            porcentaje: demanda > 0 ? Math.round(aplicado * 100 / demanda) : null,
            dias: balances.length ? balances[0].dias : DIAS_VENTANA,
            equipos: conCaudal.length, comparables: comparables.length
        };
    }

    function f1(n) { return String(Math.round(n * 10) / 10); }

    /**
     * Recomendaciones (maximo 3, por impacto): { tipo, nivel, donde, que, accion, porque, clave }.
     * `datos`: { balances, excluir [claves con falla o sin comunicacion: ya estan en "Requiere tu atención"], secos [{ nombre, red, cultivo, valorTexto, gravedad, clave }], clima { max, lluviaMm, probLluvia }, regando
     * [claves] }.
     */
    function recomendaciones(datos) {
        var d = datos || {};
        var lista = [];
        var clima = d.clima || {};
        var lluviaFuerte = clima.lluviaMm >= UMBRAL.lluviaPosponer;
        var excluir = d.excluir || [];
        (d.balances || []).forEach(function (b) {
            if (b.porcentaje === null || excluir.indexOf(b.clave) >= 0) return;
            var porque = "Últimos " + b.dias + " días: " + f1(b.aplicadoMm) + " mm aplicados de " + f1(b.demandaMm) + " mm que pidió el cultivo (ET0 × Kc " + b.kc +
                (b.lluviaMm ? ", menos " + f1(b.lluviaMm) + " mm de lluvia" : "") + ")";
            if (b.porcentaje < UMBRAL.falta && !lluviaFuerte) lista.push({ tipo: "falta", nivel: "atencion", impacto: UMBRAL.falta - b.porcentaje,
                donde: b.nombre + (b.cultivo ? " · " + b.cultivo : ""), que: "Recibió " + b.porcentaje + " % del agua que necesitó en " + b.dias + " días",
                accion: "Aumentar la lámina: más horas o menor velocidad", porque: porque, clave: b.clave });
            if (b.porcentaje > UMBRAL.exceso) lista.push({ tipo: "exceso", nivel: "atencion", impacto: (b.porcentaje - UMBRAL.exceso) / 2,
                donde: b.nombre + (b.cultivo ? " · " + b.cultivo : ""), que: "Recibió " + b.porcentaje + " % del agua que necesitó en " + b.dias + " días",
                accion: "Reducir el riego: el exceso se pierde por debajo de la raíz", porque: porque, clave: b.clave });
        });
        if (lluviaFuerte && (d.regando || []).length) lista.push({ tipo: "lluvia", nivel: "atencion", impacto: 40,
            donde: (d.regando.length === 1 ? d.regando[0].nombre : d.regando.length + " equipos regando"),
            que: "Se esperan " + Math.round(clima.lluviaMm) + " mm de lluvia en 24 h", accion: "Considerar posponer el riego",
            porque: "Pronóstico de Open-Meteo para la zona", clave: d.regando.length === 1 ? d.regando[0].clave : null });
        var secos = d.secos || [];
        if (secos.length && !lluviaFuerte) {
            var peor = secos.slice().sort(function (a, b) { return b.gravedad - a.gravedad; })[0];
            var calor = clima.max !== undefined && clima.max !== null && clima.max >= 32;
            lista.push({ tipo: "seco", nivel: "atencion", impacto: 30 + secos.length,
                donde: peor.nombre + (peor.cultivo ? " · " + peor.cultivo : "") + (secos.length > 1 ? " (y " + (secos.length - 1) + " más)" : ""),
                que: "El suelo está seco: " + peor.valorTexto,
                accion: calor ? "Regar temprano: hoy llega a " + clima.max + " °C" : "Programar el próximo riego",
                porque: "Lectura del sensor de suelo" + (peor.red ? " en " + peor.red : ""), clave: peor.clave || null });
        }
        return lista.sort(function (a, b) { return b.impacto - a.impacto; }).slice(0, 3).map(function (r) { delete r.impacto; return r; });
    }

    return { KC: KC, UMBRAL: UMBRAL, DIAS_VENTANA: DIAS_VENTANA, kcDe: kcDe, instante: instante, regandoEnRegistro: regandoEnRegistro, horasDeRiego: horasDeRiego,
        superficieYKc: superficieYKc, balanceDeEquipo: balanceDeEquipo, totales: totales, recomendaciones: recomendaciones };
}));
