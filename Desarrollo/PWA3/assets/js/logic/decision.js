/**
 * REQ-195 - Motor de decision de riego por parcela (puro, UMD: DTALogic.decision / Node).
 *
 * Cada parcela recibe una decision con lo que tenga:
 *   - Con sensor de suelo (redes de sensores, o un sensor dentro del circulo del pivote / la parcela del estacionario):
 *     la MEDICION DIRECTA manda (regar ya, regar hoy, no regar, detener). Satelite, fase, epoca y clima dicen cuanto y
 *     cuando (y si conviene esperar la lluvia).
 *   - Sin sensor (riego automatizado): balance del modelo. Consumo = ET0 x Kc; Kc segun la fase fenologica (FAO-56) y
 *     el NDVI del satelite; menos la lluvia efectiva y el agua aplicada por el equipo (REQ-194).
 *   - Clima: la estacion asociada si la hay; si no, Open-Meteo en la ubicacion de la parcela.
 * Cada decision: { accion, urgencia, lamina, cuando, evidencias [{ fuente, texto }], confianza, notas }.
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.DTALogic = root.DTALogic || {};
        root.DTALogic.decision = factory();
    }
}(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    // Kc FAO-56 (tabla 12): [inicial, mediados, final]. Clave: nombre sin acentos en minusculas.
    var KC = {
        "alfalfa": [0.4, 0.95, 0.9], "maiz": [0.3, 1.2, 0.6], "maiz forrajero": [0.3, 1.15, 1.05], "sorgo": [0.3, 1.0, 0.55],
        "trigo": [0.3, 1.15, 0.4], "avena": [0.3, 1.15, 0.25], "cebada": [0.3, 1.15, 0.25], "frijol": [0.4, 1.15, 0.35],
        "papa": [0.5, 1.15, 0.75], "cebolla": [0.7, 1.05, 0.75], "chile": [0.6, 1.05, 0.9], "jalapeno": [0.6, 1.05, 0.9],
        "tomate": [0.6, 1.15, 0.8], "jitomate": [0.6, 1.15, 0.8], "algodon": [0.35, 1.2, 0.6], "cacahuate": [0.4, 1.15, 0.6],
        "calabaza": [0.5, 1.0, 0.8], "melon": [0.5, 1.05, 0.75], "sandia": [0.4, 1.0, 0.75], "lechuga": [0.7, 1.0, 0.95],
        "zanahoria": [0.7, 1.05, 0.95], "nogal": [0.5, 1.1, 0.65], "nuez": [0.5, 1.1, 0.65], "manzana": [0.6, 0.95, 0.75],
        "manzano": [0.6, 0.95, 0.75], "durazno": [0.55, 0.9, 0.65], "vid": [0.3, 0.7, 0.45], "uva": [0.3, 0.7, 0.45],
        "citricos": [0.7, 0.65, 0.7], "naranja": [0.7, 0.65, 0.7], "limon": [0.7, 0.65, 0.7], "aguacate": [0.6, 0.85, 0.75],
        "agave": [0.35, 0.4, 0.4], "pasto": [0.9, 0.95, 0.95], "pradera": [0.9, 0.95, 0.95]
    };
    var KC_REPOSO = 0.2;
    // Sensores que no miden el suelo: no dan parcela
    var NO_SUELO = { PT: 1, Psi: 1, PSI: 1, HT: 1, SHT2: 1, Irms: 1, SCT: 1, Fl: 1, Contact: 1, CP: 1, CP2: 1 };
    var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
    var DIAS_REPOSICION = 3;      // la lamina sugerida repone ~3 dias de consumo
    var FASES_CRITICAS = /flor|cuaj|llenado/i;

    function esNum(v) { return typeof v === "number" && isFinite(v); }
    function clave(t) { return String(t || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
    function r1(n) { return Math.round(n * 10) / 10; }
    function r2(n) { return Math.round(n * 100) / 100; }
    function acotar(v, a, b) { return Math.max(a, Math.min(b, v)); }

    function kcTabla(cultivo) {
        var k = clave(cultivo);
        if (!k) return null;
        return KC[k] || KC[k.split(/\s+/)[0]] || null;
    }

    /** Fase fenologica (texto del selector, REQ-052) -> etapa FAO: ini, des, mid, fin, reposo o null. */
    function etapaDeFase(fase) {
        var f = clave(fase);
        if (!f) return null;
        if (/reposo|postcosecha|latencia|dormancia/.test(f)) return "reposo";
        if (/germin|emergen|siembra|trasplante|brotacion/.test(f)) return "ini";
        if (/vegetativ|desarrollo vegetativo|crecimiento/.test(f)) return "des";
        if (/madur|cosecha|senesc/.test(f)) return "fin";
        if (/flor|cuaj|fruto|llenado|espiga|grano/.test(f)) return "mid";
        return null;
    }

    /** Kc del cultivo segun su fase: { kc, etapa, conFase } o null si el cultivo no esta en la tabla. */
    // REQ-207: Kc por etapa de la ficha del cultivo (BD de cultivos v3): EMERGENCIA, VEGETATIVO, PRODUCCION, MADUREZ.
    var KC_FICHA = { ini: "EMERGENCIA", des: "VEGETATIVO", mid: "PRODUCCION", fin: "MADUREZ" };
    function kcDeFicha(ficha, etapa) {
        var k = ficha && ficha.Kc;
        if (!k || typeof k !== "object") return null;
        var v = Number(k[KC_FICHA[etapa || "mid"]]);
        return esNum(v) && v > 0 ? v : null;
    }

    function kcDeCultivo(cultivo, fase, reposo, ficha) {
        var etapaF = reposo ? "reposo" : etapaDeFase(fase);
        if (etapaF !== "reposo") {
            var kf = kcDeFicha(ficha, etapaF);
            if (kf !== null) return { kc: r2(kf), etapa: etapaF || "mid", conFase: !!etapaF, fuente: "ficha" };
        } else if (kcDeFicha(ficha, "mid") !== null) {
            return { kc: KC_REPOSO, etapa: "reposo", conFase: true, fuente: "ficha" };
        }
        var t = kcTabla(cultivo);
        if (!t) return null;
        var etapa = reposo ? "reposo" : etapaDeFase(fase);
        var kc = etapa === "reposo" ? KC_REPOSO : etapa === "ini" ? t[0] : etapa === "des" ? (t[0] + t[1]) / 2 : etapa === "fin" ? t[2] : t[1];
        return { kc: r2(kc), etapa: etapa || "mid", conFase: !!etapa };
    }

    /** Kc a partir del NDVI (Kcb ~ 1.46 NDVI - 0.17, Hunsaker et al.; + 0.05 de evaporacion), acotado 0.15-1.25. */
    function kcDeNdvi(ndvi) {
        if (!esNum(ndvi)) return null;
        return r2(acotar(1.46 * ndvi - 0.12, 0.15, 1.25));
    }

    /** Vigor del cultivo por NDVI (Sentinel-2). */
    function vigor(ndvi) {
        if (!esNum(ndvi)) return null;
        return ndvi < 0.2 ? "suelo descubierto o sin vigor" : ndvi < 0.4 ? "vigor bajo" : ndvi < 0.6 ? "vigor medio" : "vigor alto";
    }

    /**
     * Kc combinado: la fase (tabla FAO) y el satelite (cobertura real) se promedian; si solo hay uno, ese. En reposo
     * manda el reposo. { kc, fuente: "fase" | "satélite" | "fase y satélite" } o null.
     */
    function kcCombinado(kcFase, ndvi) {
        var sat = kcDeNdvi(ndvi);
        if (kcFase && kcFase.etapa === "reposo") return { kc: kcFase.kc, fuente: "fase" };
        if (kcFase && sat !== null) return { kc: r2((kcFase.kc + sat) / 2), fuente: "fase y satélite" };
        if (kcFase) return { kc: kcFase.kc, fuente: "fase" };
        if (sat !== null) return { kc: sat, fuente: "satélite" };
        return null;
    }

    // ---------- parcelas ----------

    function numero(v) { if (v === undefined || v === null || v === "") return null; var n = Number(String(v).replace(",", ".")); return esNum(n) ? n : null; }
    function distanciaM(a, b) {
        var R = 6371000, rad = Math.PI / 180;
        var dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
        var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return 2 * R * Math.asin(Math.sqrt(h));
    }

    /**
     * Parcelas a decidir: [{ id, tipo: "sensor" | "riego", nombre, equipo { clave, nombre, tipo }, cultivo, fase, lat, lng,
     * poligono ([[lat,lng]...] o null), radio (m, pivote), sensores [lectura] }]. `medidas`: lecturas del tablero
     * ({ red, sensor, zona, valorTexto, reposo }). `deps.geo` para poligonos.
     */
    function parcelas(sistemas, medidas, deps) {
        var geo = deps && deps.geo;
        var lista = [];
        var lecturas = (medidas || []).filter(function (m) { return !NO_SUELO[m.sensor.type]; }).map(function (m) {
            var lat = numero(m.sensor.latitude), lng = numero(m.sensor.longitude);
            return { m: m, punto: lat !== null && lng !== null ? { lat: lat, lng: lng } : null };
        });
        var usadas = {};
        (sistemas || []).forEach(function (s) {
            if (s.type === "PC" || s.type === "PL") {
                var lat = numero(s.latitude), lng = numero(s.longitude), radio = numero(s.length);
                var cultivos = Object.keys(s.plans || {}).map(function (k) { return s.plans[k]; }).filter(function (p) { return p && p.culture; });
                if (!cultivos.length) return;
                var dentro = lecturas.filter(function (x) { return x.punto && lat !== null && radio && distanciaM({ lat: lat, lng: lng }, x.punto) <= radio; });
                dentro.forEach(function (x) { usadas[x.m.red.key + "|" + x.m.sensor.id] = true; });
                lista.push({ id: s.key, tipo: "riego", nombre: s.name || "Pivote", equipo: { clave: s.key, nombre: s.name, tipo: s.type },
                    cultivo: cultivos[0].culture, fase: cultivos[0].phenologicalStage || "", lat: lat, lng: lng, poligono: null, radio: radio,
                    sensores: dentro.map(function (x) { return x.m; }), sistema: s });
            }
            if (s.type === "Estacionario") {
                Object.keys(s.plots || {}).filter(function (k) { return /^p[0-6]$/.test(k); }).forEach(function (k) {
                    var p = s.plots[k];
                    if (!p || !p.culture) return;
                    var pol = geo && p.poligon && geo.esPoligonoValido(p.poligon) ? geo.normalizarPoligono(p.poligon) : null;
                    var c = pol && geo.centro(pol);
                    var dentro = pol ? lecturas.filter(function (x) { return x.punto && geo.puntoEnPoligono([x.punto.lat, x.punto.lng], pol); }) : [];
                    dentro.forEach(function (x) { usadas[x.m.red.key + "|" + x.m.sensor.id] = true; });
                    lista.push({ id: s.key + "|" + k, tipo: "riego", nombre: (p.name || p.alias || "Válvula " + (parseInt(k.slice(1), 10) + 1)) + " · " + (s.name || ""),
                        equipo: { clave: s.key, nombre: s.name, tipo: s.type }, cultivo: p.culture, fase: p.phenologicalStage || "",
                        lat: c ? c.lat : numero(s.latitude), lng: c ? c.lng : numero(s.longitude), poligono: pol, radio: null,
                        sensores: dentro.map(function (x) { return x.m; }), sistema: s });
                });
            }
        });
        // sensores con cultivo que no estan dentro de un equipo de riego: su propia parcela de monitoreo
        lecturas.forEach(function (x) {
            var m = x.m;
            if (usadas[m.red.key + "|" + m.sensor.id] || !String(m.sensor.culture || "").trim()) return;
            var pol = geo && m.sensor.poligon && geo.esPoligonoValido(m.sensor.poligon) ? geo.normalizarPoligono(m.sensor.poligon) : null;
            lista.push({ id: m.red.key + "|" + m.sensor.id, tipo: "sensor", nombre: m.sensor.alias || m.sensor.id, equipo: { clave: m.red.key, nombre: m.red.name, tipo: m.red.type },
                cultivo: m.sensor.culture, fase: m.sensor.phenologicalStage || "", lat: x.punto ? x.punto.lat : numero(m.red.latitude),
                lng: x.punto ? x.punto.lng : numero(m.red.longitude), poligono: pol, radio: null, sensores: [m], sistema: m.red });
        });
        return lista;
    }

    // ---------- decision ----------

    var URGENCIA = { "Regar ya": 5, "Detener el riego": 4, "Regar hoy": 4, "Regar en 24 h": 3, "Aumentar el riego": 3, "Reducir el riego": 2,
        "Esperar la lluvia": 2, "Riego de mantenimiento": 2, "Programar el riego": 1, "No regar hoy": 1, "No regar": 1, "Sin riego": 0, "Sin datos para decidir": 0 };
    var GRAVEDAD_SUELO = { "Suelo muy seco": 5, "Suelo seco": 4, "Estrés moderado": 3, "Humedad adecuada": 1, "Muy húmedo": 0, "Suelo saturado": -1 };

    function textoClima(c) {
        var partes = [];
        if (esNum(c.et0Hoy)) partes.push("ET0 " + r1(c.et0Hoy) + " mm/día");
        if (esNum(c.lluviaProx)) partes.push("lluvia " + r1(c.lluviaProx) + " mm en 3 días");
        return partes.join(" · ") + (c.fuente ? " (" + c.fuente + ")" : "");
    }

    /**
     * Decision de una parcela. `ctx`: { clima { et0Hoy, lluviaProx (3 dias), lluvia24, fuente }, ndvi { valor, fecha },
     * balance (REQ-194, solo pivotes), reposo, regandoAhora, ahora }.
     */
    function decidir(p, ctx) {
        var c = ctx || {};
        var clima = c.clima || {};
        var ndvi = c.ndvi && esNum(c.ndvi.valor) ? c.ndvi : null;
        var kcF = kcDeCultivo(p.cultivo, p.fase, c.reposo, c.ficha);
        var kc = kcCombinado(kcF, ndvi && ndvi.valor);
        var etc = kc && esNum(clima.et0Hoy) ? r1(clima.et0Hoy * kc.kc) : null;
        var ev = [];
        // 1. sensor: la medicion directa (el mas seco si hay varios)
        var lecturas = (p.sensores || []).filter(function (m) { return m.zona && !m.vieja; })
            .sort(function (a, b) { return (GRAVEDAD_SUELO[b.zona] || 0) - (GRAVEDAD_SUELO[a.zona] || 0); });
        var sensor = lecturas[0] || null;
        if (sensor) ev.push({ fuente: "Sensor", texto: (sensor.sensor.alias || sensor.sensor.id) + ": " + (sensor.valorTexto || "") + " · " + sensor.zona + (lecturas.length > 1 ? " (el más seco de " + lecturas.length + ")" : "") });
        else if ((p.sensores || []).length) ev.push({ fuente: "Sensor", texto: "Sin lectura reciente: se decide con el modelo" });
        // 2. satelite
        if (ndvi) ev.push({ fuente: "Satélite", texto: "NDVI " + r2(ndvi.valor) + " · " + vigor(ndvi.valor) + (ndvi.fecha ? " (" + ndvi.fecha + ")" : "") });
        // 3. cultivo, fase y epoca
        var mes = MESES[new Date(c.ahora || Date.now()).getMonth()];
        if (kcF || kc) ev.push({ fuente: "Cultivo", texto: p.cultivo + " · " + (c.reposo ? "en reposo (" + mes + ")" : p.fase ? p.fase : "sin fase registrada") +
            (kc ? " · Kc " + kc.kc + (kc.fuente !== "fase" ? " (" + kc.fuente + ")" : "") : "") });
        else ev.push({ fuente: "Cultivo", texto: (p.cultivo || "Sin cultivo") + (p.cultivo ? " · sin coeficiente en la tabla" : "") });
        // 4. clima
        if (esNum(clima.et0Hoy) || esNum(clima.lluviaProx)) ev.push({ fuente: "Clima", texto: textoClima(clima) + (etc !== null ? " → consumo " + etc + " mm/día" : "") });
        // 5. riego aplicado (REQ-194)
        var b = c.balance;
        if (b && b.porcentaje !== null && b.porcentaje !== undefined) ev.push({ fuente: "Riego", texto: "Últimos " + b.dias + " días: " + b.aplicadoMm + " mm aplicados de " + b.demandaMm + " mm (" + b.porcentaje + " %)" });

        var lluviaUtil = esNum(clima.lluviaProx) && etc !== null && clima.lluviaProx >= Math.max(5, etc * 2);
        var lamina = etc !== null ? Math.round(acotar(etc * DIAS_REPOSICION, 5, 50)) : null;
        var accion, cuando = "", notas = [];

        if (c.reposo && sensor && GRAVEDAD_SUELO[sensor.zona] >= 4) {
            // en reposo el cultivo casi no consume, pero un suelo muy seco daña la raiz (y el frio la reseca mas)
            accion = lluviaUtil ? "Esperar la lluvia" : "Riego de mantenimiento";
            cuando = lluviaUtil ? "Se esperan " + r1(clima.lluviaProx) + " mm" : "En reposo, pero el suelo está seco: un riego ligero protege la raíz";
            if (!lluviaUtil) { lamina = 10; notas.push("En las horas templadas del día"); }
        } else if (c.reposo) {
            accion = "Sin riego"; cuando = "Cultivo en reposo invernal";
        } else if (sensor) {
            var g = GRAVEDAD_SUELO[sensor.zona];
            if (g === 5) { accion = "Regar ya"; cuando = "Hoy, lo antes posible"; }
            else if (g === 4) { accion = lluviaUtil ? "Esperar la lluvia" : "Regar hoy"; cuando = lluviaUtil ? "Se esperan " + r1(clima.lluviaProx) + " mm; revisar el sensor después" : "Hoy, de preferencia temprano"; }
            else if (g === 3) { accion = lluviaUtil ? "Esperar la lluvia" : "Regar en 24 h"; cuando = lluviaUtil ? "Se esperan " + r1(clima.lluviaProx) + " mm" : "Mañana temprano"; }
            else if (g === -1) { accion = c.regandoAhora ? "Detener el riego" : "No regar"; cuando = "Suelo saturado: esperar a que drene"; }
            else { var dias = etc === null ? 1 : etc >= 6 ? 1 : etc >= 4 ? 2 : 3; accion = g === 0 ? "No regar" : "No regar hoy"; cuando = dias === 1 ? "Revisar el sensor mañana" : "Revisar en " + dias + " días"; }
            if (accion.indexOf("Regar") === 0) {
                if (lamina !== null) notas.push("La lámina repone ~" + DIAS_REPOSICION + " días de consumo");
            }
            if (g === 1 && p.fase && FASES_CRITICAS.test(p.fase)) notas.push("Fase sensible al estrés: no dejar secar el suelo");
        } else if (kc && etc !== null) {
            // sin sensor: balance del modelo
            if (b && b.porcentaje !== null && b.porcentaje !== undefined) {
                var falta = r1(Math.max(0, b.demandaMm - b.aplicadoMm));
                if (lluviaUtil) { accion = "Esperar la lluvia"; cuando = "Se esperan " + r1(clima.lluviaProx) + " mm"; }
                else if (b.porcentaje < 60) { accion = "Aumentar el riego"; cuando = "Faltan " + falta + " mm de los últimos " + b.dias + " días"; lamina = Math.round(acotar(falta, 5, 50)); }
                else if (b.porcentaje > 150) { accion = "Reducir el riego"; cuando = "Se aplicó " + b.porcentaje + " % de lo que pidió el cultivo"; notas.push("El exceso se pierde por debajo de la raíz"); }
                else { accion = "No regar hoy"; cuando = "El programa cubre la demanda (" + b.porcentaje + " %)"; }
            } else if (lluviaUtil) { accion = "Esperar la lluvia"; cuando = "Se esperan " + r1(clima.lluviaProx) + " mm"; }
            else { accion = "Programar el riego"; cuando = "~" + lamina + " mm cada " + DIAS_REPOSICION + " días (consumo de " + etc + " mm/día)"; }
        } else {
            accion = "Sin datos para decidir";
            cuando = !kcF && !ndvi ? "Registra el cultivo (o espera la imagen satelital)" : "Sin datos de clima";
        }
        // horas con el caudal del equipo (pivote)
        if (lamina !== null && /^Regar|^Aumentar/.test(accion) && p.tipo === "riego" && c.caudalM3h && p.radio) {
            var ha = Math.PI * p.radio * p.radio / 10000;
            var horas = lamina * ha * 10 / c.caudalM3h;
            if (esNum(horas) && horas > 0) notas.push("≈ " + r1(horas) + " h con el caudal configurado (" + Math.round(c.caudalM3h) + " m³/h)");
        }
        // REQ-207: el umbral de vigor bajo sale del NDVI esperado del cultivo (ficha) si lo hay
        var ndviMin = c.ficha && c.ficha.indices && Array.isArray(c.ficha.indices.NDVI) && esNum(Number(c.ficha.indices.NDVI[0])) ? Number(c.ficha.indices.NDVI[0]) : 0.4;
        if (ndvi && kcF && kcF.etapa === "mid" && ndvi.valor < ndviMin && !c.reposo) notas.push(ndviMin === 0.4 && !(c.ficha && c.ficha.indices) ? "Vigor bajo para la fase: revisar el cultivo en campo" : "Vigor bajo para la fase (se esperaba NDVI ≥ " + ndviMin + "): revisar el cultivo en campo");
        // el equipo de riego tiene un problema (ya esta en "Requiere tu atención"): primero resolverlo
        var urgencia = URGENCIA[accion] || 0;
        if (c.bloqueo && p.tipo === "riego") {
            if (sensor && urgencia >= 3) notas.unshift("El equipo reporta «" + c.bloqueo + "»: repararlo o regar por otro medio");
            else { notas.unshift("Antes: resolver «" + c.bloqueo + "» del equipo"); urgencia = Math.min(urgencia, 1); }
        }
        var confianza = sensor ? "alta" : kc && etc !== null && (kcF && kcF.conFase || ndvi) ? "media" : "baja";
        return {
            id: p.id, tipo: p.tipo, nombre: p.nombre, equipo: p.equipo, cultivo: p.cultivo, fase: p.fase,
            accion: accion, urgencia: urgencia, cuando: cuando, lamina: /^Regar|^Aumentar|^Riego de mant/.test(accion) ? lamina : null,
            etc: etc, kc: kc ? kc.kc : null, confianza: confianza, evidencias: ev, notas: notas, conSensor: !!sensor
        };
    }

    /**
     * REQ-196: una tarjeta por red, cultivo y decision. Los sensores de una red con el mismo cultivo y la misma decision
     * se juntan (antes una tarjeta por sensor, titulada con su alias: "Oso", "Pantera"...). La evidencia del sensor
     * lista cada lectura; la lamina, la mayor; la urgencia y la confianza, las mayores.
     */
    function agrupar(decisiones) {
        var grupos = {}, orden = [];
        (decisiones || []).forEach(function (d) {
            if (d.tipo !== "sensor") { orden.push(d); return; }
            var k = (d.equipo && d.equipo.clave) + "|" + clave(d.cultivo) + "|" + d.accion;
            if (!grupos[k]) { grupos[k] = Object.assign({}, d, { sensores: 1, evidencias: d.evidencias.slice(), notas: d.notas.slice() }); orden.push(grupos[k]); return; }
            var g = grupos[k];
            g.sensores += 1;
            g.id += "+" + d.id;
            g.lamina = d.lamina !== null && (g.lamina === null || d.lamina > g.lamina) ? d.lamina : g.lamina;
            g.urgencia = Math.max(g.urgencia, d.urgencia);
            var lectura = d.evidencias.filter(function (e) { return e.fuente === "Sensor"; })[0];
            if (lectura) {
                var ultimo = -1;
                g.evidencias.forEach(function (e, i) { if (e.fuente === "Sensor") ultimo = i; });
                g.evidencias.splice(ultimo + 1, 0, lectura);
            }
            d.notas.forEach(function (n) { if (g.notas.indexOf(n) < 0) g.notas.push(n); });
        });
        return orden;
    }

    /** Decisiones ordenadas por urgencia (y con sensor primero a igual urgencia). */
    function ordenar(decisiones) {
        return decisiones.slice().sort(function (a, b) { return b.urgencia - a.urgencia || (b.conSensor ? 1 : 0) - (a.conSensor ? 1 : 0) || a.nombre.localeCompare(b.nombre); });
    }

    /** Celda de 0.1° (unos 10 km) para pedir el clima una vez por zona. */
    function celda(lat, lng) {
        if (!esNum(lat) || !esNum(lng)) return null;
        return (Math.round(lat * 10) / 10).toFixed(1) + "," + (Math.round(lng * 10) / 10).toFixed(1);
    }

    /**
     * Clima de la parcela: el de su estacion (ET0 medida) completado con el pronostico de Open-Meteo de su celda, o solo
     * Open-Meteo. `estacion` { et0, lluvia, nombre } (ultimos dias), `meteo` { et0Hoy, lluviaProx, lluvia24 }.
     */
    function climaDeParcela(meteo, estacion) {
        var m = meteo || {}, e = estacion || null;
        if (e && esNum(e.et0)) return { et0Hoy: e.et0, lluviaProx: m.lluviaProx, lluvia24: m.lluvia24, fuente: "estación " + (e.nombre || "") + (esNum(m.lluviaProx) ? " y pronóstico Open-Meteo" : "") };
        if (!esNum(m.et0Hoy) && !esNum(m.lluviaProx)) return {};
        return { et0Hoy: m.et0Hoy, lluviaProx: m.lluviaProx, lluvia24: m.lluvia24, fuente: "Open-Meteo" };
    }

    return { celda: celda, climaDeParcela: climaDeParcela, KC: KC, NO_SUELO: NO_SUELO, etapaDeFase: etapaDeFase, kcDeCultivo: kcDeCultivo, kcDeFicha: kcDeFicha, kcDeNdvi: kcDeNdvi, vigor: vigor,
        kcCombinado: kcCombinado, agrupar: agrupar, parcelas: parcelas, decidir: decidir, ordenar: ordenar, distanciaM: distanciaM };
}));
