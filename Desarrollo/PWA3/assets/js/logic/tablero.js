/**
 * REQ-114 - Tablero de resumen (pagina de entrada): indicadores, "Atiende primero", "Mis cultivos" y "Hoy".
 * REQ-155 - Rediseño por enfoques (roles): alertas separadas en Críticas / Por revisar (solo lo crítico va en rojo),
 *   4 indicadores (riego y equipos, suelo ponderado por temporada, pendientes, mínima de la noche), "Qué atender
 *   primero" por impacto con las confirmaciones agrupadas, "Lo que toca hoy" (lista de acciones), sugerencias solo
 *   ligadas a datos (maximo 3) y cultivos por prioridad y superficie (en reposo, el suelo seco no es urgente).
 * Puro: recibe los sistemas y las reglas (logic/), sin DOM ni Firebase. UMD (DTALogic.tablero / Node).
 *
 * deps: { resumen, panel, humedad, medidor, geo }
 * opciones: { resumenDe(sistema) (cache de core), pronostico: { min (°C), instante (ms) }, umbralHelada (°C),
 *             sinEquipos (el usuario no tiene equipos registrados), instalada (la app ya esta instalada), ahora (ms) }
 */
(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
    } else {
        root.DTALogic = root.DTALogic || {};
        root.DTALogic.tablero = factory();
    }
}(typeof self !== "undefined" ? self : this, function () {
    "use strict";

    var NOMBRES = { PC: "Pivote central", PL: "Pivote lineal", Estacionario: "Riego sectorial", Pozo: "Bombeo", Pump: "Bombeo", Sensor: "Red de sensores", Nevera: "Nevera", Invernadero: "Invernadero" };
    var ADECUADA = { "Humedad adecuada": true, "Muy húmedo": true };
    var SECA = { "Suelo seco": true, "Suelo muy seco": true, "Estrés moderado": true };
    // REQ-192: suelo saturado (tensiometro <= 10 cb o por encima del maximo del sensor): exceso de agua, no "adecuado".
    // "Muy húmedo" (10-30 cb) es cerca de capacidad de campo y sigue contando como bien.
    var EXCESO = { "Suelo saturado": true };
    // REQ-192: un equipo sin reportar en 7 dias o mas es "inactivo": sale de "Qué atender primero" y del banner (ruido
    // diario que hace ignorar la lista) y se ve en Campo (ir a revisarlo) y en Administración (darlo de baja).
    var DIAS_INACTIVO = 7;

    function normalizarNombre(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase(); }   // REQ-207

    function dos(n) { return String(n).padStart(2, "0"); }
    function horaDe(ms) { var d = new Date(ms); return dos(d.getHours()) + ":" + dos(d.getMinutes()); }
    function plural(n, uno, varios) { return n + " " + (n === 1 ? uno : varios); }

    function lista(sistemas) {
        return Object.keys(sistemas || {}).map(function (k) { return sistemas[k]; })
            .filter(function (s) { return s && typeof s === "object" && s.name; });
    }

    function sensoresDe(s) {
        return Object.keys(s.sensors || {}).filter(function (k) { return /^S\d+$/.test(k) && s.sensors[k] && s.sensors[k].id; })
            .map(function (k) { return { clave: k, indice: parseInt(k.slice(1), 10), sensor: s.sensors[k] }; });
    }

    function regando(s, r) {
        if (s.type === "PC" || s.type === "PL") return r.estado === "ok" && /^Operando/.test(r.linea || "");
        if (s.type === "Estacionario") return (r.valvulas || []).some(function (v) { return !v.motor && v.estado === "encendido"; });
        if (s.type === "Pozo" || s.type === "Pump") return r.estado === "ok" && s.status !== "OFF";
        return false;
    }

    /**
     * Lecturas de humedad y temperatura de todos los sensores de las redes: [{ red, sensor, zona, helada, hectareas,
     * reposo }]. REQ-155: `reposo` = el cultivo del sensor esta en su reposo invernal (su suelo seco o su helada no
     * son urgentes); `hectareas` = superficie de su parcela (pondera el indicador de suelo).
     */
    function lecturas(sistemas, deps, ahora) {
        var salida = [];
        sistemas.filter(function (s) { return s.type === "Sensor"; }).forEach(function (red) {
            var datos = deps.humedad.datosCrudos(red);
            sensoresDe(red).forEach(function (x) {
                var v = deps.humedad.valoresDeSensor(red, x.indice, datos);
                var poligono = x.sensor.poligon;
                var ha = deps.geo && poligono && deps.geo.esPoligonoValido(poligono) ? deps.geo.areaHectareas(deps.geo.normalizarPoligono(poligono)) : 0;
                salida.push({
                    red: red, sensor: x.sensor,
                    zona: v.ms === null ? null : deps.medidor.escalaHumedadSuelo(x.sensor, v.ms).etiqueta,
                    valorTexto: v.ms === null ? null : deps.medidor.escalaHumedadSuelo(x.sensor, v.ms).valorTexto,   // REQ-194
                    helada: v.t !== null && deps.medidor.escalaTemperatura(v.t, x.sensor, "C").nivel === "frio",
                    hectareas: ha,
                    reposo: !!(x.sensor.culture && enReposo(x.sensor.culture, red.latitude, ahora || Date.now(), deps.frio))
                });
            });
        });
        return salida;
    }

    function nombreDeCultivo(texto) {
        // REQ-151: mientras la base tenga nombres mal escritos, el resumen los muestra corregidos
        var t = String(texto || "").trim()
            .replace(/jalape(\uFFFD+|\u00C3\u00B1|\?+)o/gi, "Jalapeño").replace(/\bmanazana(s?)\b/gi, "Manzana$1");
        return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
    }

    /** Clave para agrupar cultivos: sin mayusculas ni acentos ("Maiz" y "Maíz" son el mismo). */
    function claveDeCultivo(texto) {
        return String(texto || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }

    function diaDe(ms) {
        var d = new Date(ms);
        return d.getFullYear() + dos(d.getMonth() + 1) + dos(d.getDate());
    }

    /**
     * REQ-138: el cultivo esta en su reposo invernal (temporada de frio, logic/frio.js)? En reposo la helada no es un
     * riesgo para el cultivo (el frio es lo que necesita): no se avisa.
     */
    function enReposo(cultivo, latitud, ahora, frio) {
        if (!frio) return false;
        var temporada = frio.temporadaDeCultivo(cultivo, latitud);
        return !!(temporada && frio.rangoDeTemporada(diaDe(ahora), temporada));
    }

    var GRAVEDAD = { helada: 3, seco: 2, exceso: 1.8, reposo: 1.5, adecuado: 1, "sin-dato": 0 };
    var TEXTOS_CULTIVO = { helada: "Riesgo de helada", seco: "Algo seco", exceso: "Exceso de agua", reposo: "En reposo", adecuado: "Adecuado", "sin-dato": "Sin sensor" };
    // REQ-155: orden de "Mis cultivos" (lo que pide accion arriba; en reposo, al final)
    var PRIORIDAD_CULTIVO = { helada: 4, seco: 3, exceso: 2.5, adecuado: 2, "sin-dato": 1, reposo: 0 };

    /** "Operando (237°) · Velocidad 45 %" -> "Operando"; "5 sensores · 54 °F" -> "5 sensores". */
    function lineaCorta(linea) {
        return String(linea || "").split(" · ")[0].replace(/\s*\(.*\)\s*$/, "").trim();
    }

    function cultivos(sistemas, deps, medidas, resumenDe, ahora) {
        var grupos = {};
        function agregar(nombre, hectareas, fase, estado, sistema) {
            var n = nombreDeCultivo(nombre);
            if (!n) return;
            var clave = claveDeCultivo(n);
            var g = grupos[clave] = grupos[clave] || { nombre: n, hectareas: 0, fases: {}, estado: "sin-dato", equipos: [], reposo: false };
            if (/[^\x00-\x7f]/.test(n) && !/[^\x00-\x7f]/.test(g.nombre)) g.nombre = n;   // preferir la forma con acentos
            g.hectareas += hectareas || 0;
            if (fase) g.fases[fase] = (g.fases[fase] || 0) + 1;
            // REQ-138: en reposo invernal la helada no es un riesgo
            var reposo = enReposo(n, sistema && sistema.latitude, ahora, deps.frio);
            if (reposo) g.reposo = true;
            // REQ-155: en reposo ni la helada ni el suelo algo seco son urgentes (se anota, sin alarma)
            if (estado === "seco" && reposo) g.secoEnReposo = true;
            if ((estado === "helada" || estado === "seco" || estado === "exceso") && reposo) estado = "reposo";
            if (GRAVEDAD[estado] > GRAVEDAD[g.estado]) g.estado = estado;
            // REQ-138: equipos donde esta el cultivo (para los que no tienen sensor)
            if (sistema && sistema.key && !g.equipos.some(function (e) { return e.clave === sistema.key; })) {
                var r = resumenDe(sistema) || {};
                g.equipos.push({ clave: sistema.key, nombre: sistema.name, linea: lineaCorta(r.linea), nivel: r.estado || "inactivo", mensaje: r.mensaje || "" });
            }
        }
        function area(poligono) {
            return deps.geo.esPoligonoValido(poligono) ? deps.geo.areaHectareas(deps.geo.normalizarPoligono(poligono)) : 0;
        }
        medidas.forEach(function (m) {
            if (!m.sensor.culture) return;
            agregar(m.sensor.culture, area(m.sensor.poligon), (m.sensor.phenologicalStage || "").trim(),
                m.helada ? "helada" : m.zona === null ? "sin-dato" : SECA[m.zona] ? "seco" : EXCESO[m.zona] ? "exceso" : "adecuado", m.red);
        });
        sistemas.forEach(function (s) {
            if (s.type === "Estacionario") {
                Object.keys(s.plots || {}).filter(function (k) { return /^p[0-6]$/.test(k); }).forEach(function (k) {
                    var p = s.plots[k];
                    if (!p || !p.culture) return;
                    var e = deps.humedad.estadoDeParcela(p, null).estado;
                    agregar(p.culture, area(p.poligon), "", e === "seco" ? "seco" : e === "sin-dato" ? "sin-dato" : "adecuado", s);
                });
            }
            // REQ-144: invernadero: los cultivos de cada sensor (varios por sensor)
            if (s.type === "Invernadero") {
                cultivosDeInvernadero(s).forEach(function (c) { agregar(c.culture, 0, c.phenologicalStage, "sin-dato", s); });
            }
            if (s.type === "PC" && s.plans) {
                var radio = Number(s.length) || 0;
                Object.keys(s.plans).forEach(function (k) {
                    var plan = s.plans[k];
                    if (!plan || !plan.culture) return;
                    var arco = ((Number(plan.endAngle) - Number(plan.starAngle)) % 360 + 360) % 360 || 360;
                    agregar(plan.culture, Math.PI * radio * radio * arco / 360 / 10000, "", "sin-dato", s);
                });
            }
        });
        return Object.keys(grupos).map(function (k) {
            var g = grupos[k];
            var fases = Object.keys(g.fases).sort(function (a, b) { return g.fases[b] - g.fases[a]; });
            return {
                clave: k,
                nombre: g.nombre,
                // REQ-155: superficies pequeñas con 2 decimales (antes 0.04 ha se veia como "0 ha")
                hectareas: g.hectareas ? (g.hectareas < 1 ? Math.max(0.01, Math.round(g.hectareas * 100) / 100) : Math.round(g.hectareas * 10) / 10) : null,
                fase: fases[0] || (g.reposo ? "En reposo invernal" : ""),
                estado: g.estado,
                atencion: g.estado === "helada" || g.estado === "seco" || g.estado === "exceso",   // REQ-193
                texto: g.estado === "reposo" && g.secoEnReposo ? "En reposo · suelo algo seco, sin urgencia" : TEXTOS_CULTIVO[g.estado],
                reposo: g.reposo,
                equipo: g.equipos[0] || null,             // REQ-138: equipo donde esta (el primero)
                equipos: g.equipos,                       // REQ-203: todos (para sus incidencias)
                otrosEquipos: Math.max(0, g.equipos.length - 1)
            };
        })
        // REQ-155: por prioridad operativa (helada, seco, sin dato...) y luego por superficie (mayor primero)
        .sort(function (a, b) {
            return PRIORIDAD_CULTIVO[b.estado] - PRIORIDAD_CULTIVO[a.estado] || (b.hectareas || 0) - (a.hectareas || 0) || a.nombre.localeCompare(b.nombre);
        });
    }

    /** REQ-138: claves de los equipos cuyos cultivos (sensores, parcelas o plan) estan todos en reposo invernal. */
    /** REQ-144: cultivos de los sensores de un invernadero ([{ culture, phenologicalStage }]; `cultures` o `culture`). */
    function cultivosDeInvernadero(s) {
        var salida = [];
        Object.keys(s.sensors || {}).filter(function (k) { return /^S\d+$/.test(k) && s.sensors[k] && s.sensors[k].id; }).forEach(function (k) {
            var sensor = s.sensors[k];
            var lista = Array.isArray(sensor.cultures) ? sensor.cultures
                : sensor.cultures && typeof sensor.cultures === "object" ? Object.keys(sensor.cultures).map(function (i) { return sensor.cultures[i]; })
                : [{ culture: sensor.culture, phenologicalStage: sensor.phenologicalStage }];
            lista.forEach(function (c) {
                var nombre = c && String(c.culture || "").trim();
                if (nombre) salida.push({ culture: nombre, phenologicalStage: String(c.phenologicalStage || "").trim() });
            });
        });
        return salida;
    }

    function sistemasConTodoEnReposo(sistemas, medidas, deps, ahora) {
        var claves = [];
        sistemas.forEach(function (s) {
            var nombres = [];
            if (s.type === "Sensor") medidas.filter(function (m) { return m.red === s; }).forEach(function (m) { if (m.sensor.culture) nombres.push(m.sensor.culture); });
            if (s.type === "Estacionario") Object.keys(s.plots || {}).forEach(function (k) { if (/^p[0-6]$/.test(k) && s.plots[k] && s.plots[k].culture) nombres.push(s.plots[k].culture); });
            if (s.type === "PC" && s.plans) Object.keys(s.plans).forEach(function (k) { if (s.plans[k] && s.plans[k].culture) nombres.push(s.plans[k].culture); });
            if (s.type === "Invernadero") cultivosDeInvernadero(s).forEach(function (c) { nombres.push(c.culture); });
            if (nombres.length && nombres.every(function (n) { return enReposo(n, s.latitude, ahora, deps.frio); })) claves.push(s.key);
        });
        return claves;
    }

    // ---------- REQ-115: sugerencias del dia ----------

    /** Consejos generales: uno por dia (rota con el dia del año). */
    var CONSEJOS = [
        { icono: "schedule", titulo: "Riega temprano", detalle: "Entre las 5 y las 9 h se pierde menos agua por evaporación y viento." },
        { icono: "build", titulo: "Revisa filtros y boquillas", detalle: "Una revisión semanal evita tapones y riegos disparejos." },
        { icono: "compare_arrows", titulo: "Compara antes y después", detalle: "Mira la humedad antes y 24 h después del riego para ajustar el tiempo." },
        { icono: "eco", titulo: "Actualiza la etapa del cultivo", detalle: "Las alertas de humedad y temperatura se ajustan mejor con la etapa al día." },
        { icono: "notifications_active", titulo: "Activa las notificaciones", detalle: "Te enteras al momento de fallas, heladas y suelo seco." },
        { icono: "speed", titulo: "Ajusta la velocidad del pivote", detalle: "Menor velocidad, más lámina de riego: ajústala a la humedad del suelo." },
        { icono: "invert_colors", titulo: "Riega por zonas", detalle: "Usa la humedad de cada sensor para regar solo donde hace falta." }
    ];

    function diaDelAnio(ms) {
        var d = new Date(ms), inicio = new Date(d.getFullYear(), 0, 0);
        return Math.floor((d - inicio) / 86400000);
    }

    /** Sugerencias sin equipos: protagonistas, para empezar. */
    function sugerenciasDeInicio(instalada) {
        var lista = [
            { icono: "add_circle", titulo: "Agrega tu primer equipo", detalle: "Registra tu pivote, bomba, riego sectorial o red de sensores con su número de serie.", accion: { tipo: "agregar" }, boton: "Agregar equipo" },
            { icono: "shopping_cart", titulo: "¿Aún no tienes un equipo DTA?", detalle: "Conoce los controladores de riego y las redes de sensores de humedad.", accion: { tipo: "url", url: "https://dtaamerica.com/dta-agricola" }, boton: "Ver equipos" }
        ];
        if (!instalada) lista.push({ icono: "get_app", titulo: "Instala la app en tu teléfono", detalle: "En el menú del navegador elige \"Agregar a pantalla de inicio\" para abrirla como una app." });
        return lista;
    }

    /** Sugerencias del dia a partir de los datos (maximo 3): lo accionable primero, luego un consejo del dia. */
    function sugerenciasDelDia(sistemas, medidas, resumenDe, noche, umbral, ahora) {
        var lista = [];
        var heladas = noche && noche.min <= umbral;
        if (heladas) lista.push({ icono: "ac_unit", titulo: "Prepárate para la helada",
            detalle: "Mínima de " + Math.round(noche.min) + " °C hacia las " + horaDe(noche.instante) + ": un riego ligero por la tarde ayuda a que el suelo guarde calor; evita regar de madrugada." });
        var secos = medidas.filter(function (m) { return SECA[m.zona] && !m.reposo; });   // REQ-155: en reposo no es urgente
        if (secos.length && !heladas) {
            lista.push({ icono: "opacity", titulo: "Programa el riego temprano",
                detalle: plural(secos.length, "sensor marca", "sensores marcan") + " suelo seco: regar temprano aprovecha mejor el agua.",
                accion: { tipo: "equipo", clave: secos[0].red.key }, boton: "Ver " + secos[0].red.name });
        }
        // REQ-193: la falta de comunicacion ya esta en "Requiere tu atención" con su accion: no se repite aqui
        // REQ-160: asignar cultivos y dibujar parcelas son tareas de configuracion (configuracionPendiente), no del dia
        // REQ-155: maximo 3 y ligadas a datos; el consejo general solo si no hay ninguna
        lista = lista.slice(0, 3);
        if (!lista.length) lista.push(CONSEJOS[diaDelAnio(ahora) % CONSEJOS.length]);
        return lista;
    }

    /**
     * REQ-160: configuracion pendiente (datos que faltan para que los indicadores sean certeros). Va aparte del "rescate
     * de hoy": en el enfoque Administracion y plegada al final en Todo.
     */
    function configuracionPendiente(sistemas, medidas, agua, plagas) {
        var lista = [];
        var sinCultivo = medidas.filter(function (m) { return !String(m.sensor.culture || "").trim(); });
        if (sinCultivo.length) {
            lista.push({ icono: "local_florist", titulo: "Asigna el cultivo a tus sensores",
                detalle: plural(sinCultivo.length, "sensor no tiene", "sensores no tienen") + " cultivo: sin él no hay temporada, reposo ni humedad de referencia.",
                accion: { tipo: "equipo", clave: sinCultivo[0].red.key }, boton: "Ver " + sinCultivo[0].red.name });
        }
        var sinParcela = medidas.filter(function (m) { return String(m.sensor.culture || "").trim() && !(m.sensor.poligon && String(m.sensor.poligon).trim()); });
        if (sinParcela.length) {
            lista.push({ icono: "crop_free", titulo: "Dibuja tus parcelas",
                detalle: plural(sinParcela.length, "sensor no tiene", "sensores no tienen") + " parcela dibujada: así calculamos las hectáreas.",
                accion: { tipo: "equipo", clave: sinParcela[0].red.key }, boton: "Ver " + sinParcela[0].red.name });
        }
        if (agua && agua.sinCaudal) {
            lista.push({ icono: "waves", titulo: "Configura el caudal de tus equipos",
                detalle: plural(agua.sinCaudal, "equipo riega", "equipos riegan") + " sin caudal configurado: el consumo de agua queda incompleto.",
                accion: { tipo: "equipos" }, boton: "Ver equipos" });
        }
        if (plagas && plagas.nivel === "sin-vigilancia" && medidas.length) {
            lista.push({ icono: "bug_report", titulo: "Activa las alertas de plagas",
                detalle: "Ningún sensor vigila enfermedades: actívalas en la configuración de cada sensor.",
                accion: { tipo: "equipo", clave: medidas[0].red.key }, boton: "Ver " + medidas[0].red.name });
        }
        return lista;
    }

    // ---------- REQ-160: helada medida en los sensores, agrupada ----------

    /** Sensores bajo el minimo en el mensaje del resumen ("Helada en Sensor 1" = 1, "Helada en 3 sensores" = 3). */
    function sensoresEnHelada(mensaje) {
        var m = /^Helada en (\d+) sensores/.exec(mensaje || "");
        return m ? parseInt(m[1], 10) : 1;
    }

    // ---------- REQ-155: clasificacion de los avisos por impacto ----------
    // categoria: "critico" (falla real o riesgo inmediato: rojo), "agronomia" (suelo seco de un cultivo activo),
    // "comunicacion" (sin reportar) y "confirmacion" (esperando confirmacion). Solo "critico" grita en rojo.
    var CATEGORIAS = {
        critico: { orden: 0, nivel: "emergencia" },
        agronomia: { orden: 1, nivel: "atencion" },
        comunicacion: { orden: 2, nivel: "revision" },
        confirmacion: { orden: 3, nivel: "revision" },
        inactivo: { orden: 4, nivel: "inactivo" }          // REQ-192
    };

    /** REQ-192: dias desde el ultimo reporte del equipo (null si no se sabe). */
    function diasSinReportar(s, deps, ahora) {
        if (!s || !s.log) return null;
        var lecturas = s.type === "Sensor" || s.type === "Nevera" || s.type === "Invernadero";
        var fecha = lecturas ? s.log.date : (s.log.update || s.log.date);
        // "AAAAMMDD hhmmam" (equipo) o "AAAAMMDD HH:MM" (24 h)
        var m = /^(\d{4})(\d{2})(\d{2})\s*(\d{1,2}):?(\d{2})\s*(am|pm)?/i.exec(String(fecha || ""));
        if (!m) return null;
        var h = parseInt(m[4], 10);
        if (m[6]) h = (h % 12) + (m[6].toLowerCase() === "pm" ? 12 : 0);
        var t = new Date(+m[1], +m[2] - 1, +m[3], h, +m[5], 0, 0).getTime();
        return isFinite(t) ? (ahora - t) / 86400000 : null;
    }

    function categoriaDe(r, s, enReposoTodo) {
        var m = String(r.mensaje || "");
        if (r.estado === "emergencia") {
            // helada de sensores cuyos cultivos estan todos en reposo: no es urgente
            if (s.type === "Sensor" && /^Helada/.test(m) && enReposoTodo) return null;
            return "critico";
        }
        if (r.estado !== "atencion") return null;
        if (/confirmaci/i.test(m)) return "confirmacion";
        if (/comunicaci|Sin reportar/i.test(m)) return "comunicacion";
        if (s.type === "Sensor" && enReposoTodo) return null;          // suelo seco en reposo: sin urgencia
        return "agronomia";
    }

    /** Acción concreta para "Lo que toca hoy" a partir de un aviso. */
    function accionDe(a) {
        if (a.tipo === "helada-medida") return "Activar la protección contra helada en " + a.nombres.length + " equipos (" + plural(a.sensores, "sensor", "sensores") + " bajo el mínimo)";
        if (a.grupo) {
            var nombres = a.nombres.length === 1 ? a.nombres[0] : a.nombres.length + " equipos";
            return a.categoria === "confirmacion" ? "Confirmar el riego en " + nombres : "Revisar la conexión de " + nombres;
        }
        if (a.tipo === "helada") return "Verificar la mínima nocturna (" + a.minimo + " °C hacia las " + a.hora + ")";
        if (/^Helada en /.test(a.mensaje || "")) return "Activar la protección contra helada en " + a.nombre;
        if (a.categoria === "agronomia") return "Programar riego en " + a.nombre;
        if (/^(Acción inmediata|Requiere atención)/.test(a.mensaje || "")) return "Atender " + a.nombre;
        return "Revisar " + a.mensaje.charAt(0).toLowerCase() + a.mensaje.slice(1) + " en " + a.nombre;
    }

    // ---------- REQ-156: consumo de agua y riesgo de plagas ----------

    /** REQ-192: unidades del caudal configurado (settings.caudalUnidad) y su factor a m³/h. */
    var UNIDADES_CAUDAL = { "L/s": 3.6, "m³/h": 1, "m³/s": 3600 };

    /**
     * Caudal configurado de un equipo (settings.caudal) en m³/h, o null. REQ-192: con `unidad` (L/s, m³/h, m³/s) la
     * conversion es exacta. Sin unidad (equipos guardados antes) se mantiene la regla anterior: la ventana decia "m³/s"
     * pero la dosis lo usa como L/s, asi que valores menores que 1 se toman como m³/s y el resto como L/s.
     */
    function caudalM3h(valor, unidad) {
        var n = Number(String(valor === undefined || valor === null ? "" : valor).replace(",", "."));
        if (!isFinite(n) || n <= 0) return null;
        if (UNIDADES_CAUDAL[unidad]) return n * UNIDADES_CAUDAL[unidad];
        return n < 1 ? n * 3600 : n * 3.6;
    }

    /** REQ-192: el mismo caudal en L/s (lo que usa la dosis), o null. */
    function caudalLps(valor, unidad) {
        var q = caudalM3h(valor, unidad);
        return q === null ? null : q / 3.6;
    }

    /** Agua en curso: { m3h (estimado + medido), activos, sinCaudal, medidos } (null m3h si no hay como saberlo). */
    function aguaEnCurso(sistemas, resumenDe, deps) {
        var total = 0, conDato = 0, activos = 0, sinCaudal = 0, medidos = 0;
        sistemas.forEach(function (s) {
            var r = resumenDe(s) || {};
            if (regando(s, r)) {
                activos += 1;
                var q = caudalM3h(s.caudal, s.caudalUnidad);
                if (q === null && s.type === "Estacionario") {
                    // sin caudal del equipo: el de las valvulas abiertas
                    (r.valvulas || []).filter(function (v) { return !v.motor && v.estado === "encendido"; }).forEach(function (v) {
                        var qv = caudalM3h(s.plots && s.plots[v.clave] && s.plots[v.clave].caudal, s.caudalUnidad);
                        if (qv !== null) q = (q || 0) + qv;
                    });
                }
                if (q === null) sinCaudal += 1; else { total += q; conDato += 1; }
            }
            // caudalimetros (sensores Fl de neveras e invernaderos, L/min): medido
            if ((s.type === "Nevera" || s.type === "Invernadero") && deps.humedad) {
                var datos = deps.humedad.datosCrudos(s);
                sensoresDe(s).forEach(function (x) {
                    if (x.sensor.type !== "Fl") return;
                    var lmin = Number(datos[x.indice * 3]);
                    if (isFinite(lmin) && lmin > 0) { total += lmin * 0.06; medidos += 1; }
                });
            }
        });
        return { m3h: conDato || medidos ? Math.round(total) : (activos ? null : 0), activos: activos, sinCaudal: sinCaudal, medidos: medidos };
    }

    var NIVEL_PLAGA = { alta: 3, media: 2, baja: 1 };
    var TEXTO_PLAGA = { 3: "Alto", 2: "Medio", 1: "Bajo" };

    /**
     * Riesgo de plagas: avisos "Plagas" (disease-risk, Cloud Functions) de las ultimas 48 h y sensores que las
     * vigilan (sensor.alerts con alguna enfermedad activada).
     */
    function riesgoDePlagas(sistemas, notificaciones, ahora) {
        var vigilados = 0;
        sistemas.filter(function (s) { return s.type === "Sensor"; }).forEach(function (s) {
            sensoresDe(s).forEach(function (x) {
                var a = x.sensor.alerts;
                if (a && typeof a === "object" && Object.keys(a).some(function (k) { return a[k] === true; })) vigilados += 1;
            });
        });
        var recientes = (notificaciones || []).filter(function (n) {
            return n && n.tipo === "plagas" && isFinite(n.fecha) && ahora - n.fecha <= 48 * 3600000 && ahora - n.fecha >= -3600000;
        });
        var nivel = recientes.reduce(function (m, n) { return Math.max(m, NIVEL_PLAGA[n.nivel] || 1); }, 0);
        var peor = recientes.filter(function (n) { return (NIVEL_PLAGA[n.nivel] || 1) === nivel; })
            .sort(function (a, b) { return b.fecha - a.fecha; })[0];
        if (nivel) {
            return { nivel: nivel === 3 ? "alto" : nivel === 2 ? "medio" : "bajo", texto: TEXTO_PLAGA[nivel], avisos: recientes.length,
                lista: recientes.slice().sort(function (a, b) { return (NIVEL_PLAGA[b.nivel] || 1) - (NIVEL_PLAGA[a.nivel] || 1) || b.fecha - a.fecha; }),   // REQ-198
                nota: (peor.enfermedad ? peor.enfermedad + (peor.probabilidad ? " · " + peor.probabilidad + " %" : "") : plural(recientes.length, "aviso", "avisos") + " en 48 h"),
                vigilados: vigilados };
        }
        // REQ-192: sin avisos no es "sin riesgo" (el modelo no garantiza ausencia), es riesgo bajo
        if (vigilados) return { nivel: "sin-riesgo", texto: "Riesgo bajo", avisos: 0, nota: "Sin avisos en 48 h · " + plural(vigilados, "sensor vigila", "sensores vigilan"), vigilados: vigilados };
        return { nivel: "sin-vigilancia", texto: "—", avisos: 0, nota: "Activa las alertas de plagas en tus sensores", vigilados: 0 };
    }

    /** Tablero completo. */
    // ---------- REQ-193: clima con riesgos (no solo la minima) ----------

    var RIEGO = { PC: true, PL: true, Estacionario: true, Pozo: true, Pump: true };
    var UMBRALES_CLIMA = { calor: 38, lluviaMm: 10, lluviaProb: 70, viento: 25 };

    /**
     * Riesgos de las proximas 24 h desde el pronostico horario de Open-Meteo: { max, lluviaMm, probLluvia, viento,
     * riesgos: [{ tipo, texto, nivel }] } o null. Calor >= 38 °C, lluvia >= 10 mm o probabilidad >= 70 %, viento >= 25
     * km/h (no aplicar agroquimicos). La helada se evalua aparte (minimaDeLaNoche y el umbral de los sensores).
     */
    function riesgosDelClima(horas, series, ahora) {
        var ya = ahora || Date.now(), fin = ya + 24 * 3600000;
        var d = series || {};
        var max = null, lluvia = 0, prob = null, viento = null, hay = false;
        (horas || []).forEach(function (h, i) {
            var ms = typeof h === "number" ? h : Date.parse(h);
            if (!isFinite(ms) || ms < ya - 3600000 || ms > fin) return;
            var t = Number((d.temperatura || [])[i]), p = Number((d.lluvia || [])[i]), pp = Number((d.probLluvia || [])[i]), v = Number((d.viento || [])[i]);
            if (isFinite(t)) { hay = true; max = max === null ? t : Math.max(max, t); }
            if (isFinite(p)) lluvia += p;
            if (isFinite(pp)) prob = prob === null ? pp : Math.max(prob, pp);
            if (isFinite(v)) viento = viento === null ? v : Math.max(viento, v);
        });
        if (!hay) return null;
        var riesgos = [];
        if (max >= UMBRALES_CLIMA.calor) riesgos.push({ tipo: "calor", nivel: "atencion", texto: "Calor extremo: " + Math.round(max) + " °C" });
        if (lluvia >= UMBRALES_CLIMA.lluviaMm || (prob !== null && prob >= UMBRALES_CLIMA.lluviaProb))
            riesgos.push({ tipo: "lluvia", nivel: "atencion", texto: lluvia >= 1 ? "Lluvia: " + Math.round(lluvia) + " mm" : "Lluvia probable (" + Math.round(prob) + " %)" });
        if (viento !== null && viento >= UMBRALES_CLIMA.viento) riesgos.push({ tipo: "viento", nivel: "atencion", texto: "Viento de " + Math.round(viento) + " km/h: no aplicar agroquímicos" });
        return { max: Math.round(max), lluviaMm: Math.round(lluvia * 10) / 10, probLluvia: prob === null ? null : Math.round(prob), viento: viento === null ? null : Math.round(viento), riesgos: riesgos };
    }

    /** Indicador de clima: el riesgo mas importante (helada primero) y las temperaturas como contexto. */
    function climaDelResumen(clima, noche, riesgoHelada, heladaEnReposo) {
        var c = clima || null;
        var temps = [noche ? "Mínima " + Math.round(noche.min) + " °C" : "", c && c.max !== null ? "Máxima " + c.max + " °C" : ""].filter(Boolean).join(" · ");
        if (!noche && !c) return { nivel: "sin-dato", titulo: "Sin pronóstico", nota: "", icono: "cloud_off" };
        if (riesgoHelada) return { nivel: "emergencia", titulo: "Riesgo de helada", nota: temps, icono: "ac_unit" };
        var r = c && c.riesgos && c.riesgos[0];
        if (r) return { nivel: "atencion", titulo: r.texto, nota: [c.riesgos.length > 1 ? "+" + (c.riesgos.length - 1) + " riesgo" : "", temps].filter(Boolean).join(" · "), icono: r.tipo === "calor" ? "thermostat" : r.tipo === "lluvia" ? "umbrella" : "air" };
        return { nivel: "ok", titulo: "Sin riesgos próximos", nota: [heladaEnReposo ? "Helada, cultivos en reposo" : "", temps].filter(Boolean).join(" · "), icono: "wb_sunny" };
    }

    // ---------- REQ-198: cada indicador con su estado en palabras y el detalle que lo respalda ----------

    var MOTIVOS_AGUA = {
        "sin caudal": "Sin caudal configurado: no se puede calcular el volumen", "sin radio": "Sin radio del pivote: no se conoce la superficie",
        "registros incompletos": "Sin registros de los últimos 3 días para comparar", "sin ET0": "Sin datos de clima para la demanda",
        "sin cultivo": "Cultivo sin coeficiente (Kc) en la tabla", "en reposo": "Cultivo en reposo: no se compara", "lluvia suficiente": "La lluvia cubrió la demanda"
    };
    var NIVEL_SUELO = { "Suelo muy seco": "critico", "Suelo seco": "atencion", "Estrés moderado": "atencion", "Suelo saturado": "atencion", "Muy húmedo": "ok", "Humedad adecuada": "ok" };
    var ORDEN_SUELO = { "Suelo muy seco": 0, "Suelo seco": 1, "Estrés moderado": 2, "Suelo saturado": 3, "Muy húmedo": 4, "Humedad adecuada": 5 };
    var NIVEL_RESUMEN = { emergencia: "critico", atencion: "atencion", ok: "ok", inactivo: "neutro" };

    // REQ-200: cada detalle agrupado segun lo que responde su indicador (antes todos eran la misma lista)
    function grupo(titulo, texto, nivel, items, extra) {
        return Object.assign({ titulo: titulo, texto: texto || "", nivel: nivel || "neutro", items: items }, extra || {});
    }
    function conItems(grupos) { return grupos.filter(function (g) { return g.items.length; }); }
    function listaDeFuentes(f) {
        var l = ["sensor", "satélite", "cultivo", "clima", "riego aplicado"].filter(function (x) { return f[x]; });
        return l.length > 1 ? l.slice(0, -1).join(", ") + " y " + l[l.length - 1] : l.join("");
    }
    var FUENTE_MIN = { Sensor: "sensor", "Satélite": "satélite", Cultivo: "cultivo", Clima: "clima", Riego: "riego aplicado" };
    var BASE_CONFIANZA = {
        alta: "Con la medición directa del sensor de suelo",
        media: "Sin sensor: modelo del consumo del cultivo",
        baja: "Modelo con pocos datos (falta la fase del cultivo o la imagen satelital)"
    };

    function agruparDetalles(d, decisiones) {
        var g = {};
        // Recomendaciones: por confianza, con las fuentes que de verdad respaldan cada grupo
        g.inteligencia = conItems(["alta", "media", "baja"].map(function (nivel) {
            var del = decisiones.filter(function (dd) { return dd.confianza === nivel; });
            var fuentes = {};
            del.forEach(function (dd) { dd.evidencias.forEach(function (ev) { if (FUENTE_MIN[ev.fuente] && !/^Sin lectura/.test(ev.texto)) fuentes[FUENTE_MIN[ev.fuente]] = true; }); });
            var items = d.inteligencia.filter(function (it, i) { return decisiones[i] && decisiones[i].confianza === nivel; });
            return grupo(plural(del.length, "recomendación", "recomendaciones") + " de confianza " + nivel,
                BASE_CONFIANZA[nivel] + (listaDeFuentes(fuentes) ? ". Basada en: " + listaDeFuentes(fuentes) + "." : "."),
                nivel === "alta" ? "ok" : nivel === "media" ? "atencion" : "critico", items, { confianza: nivel });
        }));
        // Riego: por estado del equipo
        g.riego = conItems([
            grupo("Con falla", "Requieren reparación antes de regar", "critico", d.riego.filter(function (it) { return it.nivel === "critico"; })),
            grupo("Regando ahora", "", "ok", d.riego.filter(function (it) { return it.nivel === "ok" && /Operando|Regando|Bombeando/.test(it.texto); })),
            grupo("Por revisar", "Sin comunicación o esperando confirmación", "atencion", d.riego.filter(function (it) { return it.nivel === "atencion"; })),
            grupo("Detenidos", "", "neutro", d.riego.filter(function (it) { return (it.nivel === "ok" && !/Operando|Regando|Bombeando/.test(it.texto)) || it.nivel === "neutro"; }))
        ]);
        // Suelo: por zona de humedad
        g.suelo = conItems([
            grupo("Necesitan agua", "Suelo seco o en estrés: el cultivo empieza a sufrir", "atencion", d.suelo.filter(function (it) { return /seco|Estrés/.test(it.texto) && it.nivel !== "neutro"; })),
            grupo("Con exceso de agua", "Suelo saturado: no regar hasta que drene", "atencion", d.suelo.filter(function (it) { return /saturado/.test(it.texto) && it.nivel !== "neutro"; })),
            grupo("Con humedad adecuada", "", "ok", d.suelo.filter(function (it) { return /adecuada|Muy húmedo/.test(it.texto) && it.nivel !== "neutro"; })),
            grupo("En reposo invernal", "No cuentan como urgentes", "neutro", d.suelo.filter(function (it) { return it.nivel === "neutro"; }))
        ]);
        // Agua: comparados (con barra frente a la demanda) y sin comparar (con el motivo)
        g.agua = conItems([
            grupo("Comparados con lo que pidió el cultivo", "Barra: agua aplicada en 3 días frente a la demanda (la marca es el 100 %)", "ok",
                d.agua.filter(function (it) { return it.porcentaje !== undefined; }), { barras: true }),
            grupo("Sin comparar", "Falta un dato para calcularlo", "neutro", d.agua.filter(function (it) { return it.porcentaje === undefined; }))
        ]);
        // Clima: mosaico de valores
        g.clima = d.clima.length ? [grupo("Próximas 24 h", "", "ok", d.clima, { mosaico: true })] : [];
        // Sanidad
        g.sanidad = d.sanidad.length ? [grupo("Avisos de las últimas 48 h", "Modelo por cultivo y clima", "atencion", d.sanidad)] : [];
        return g;
    }

    function explicarKpis(x) {
        var k = x.kpis, e = {}, d = {};
        // Riego
        var deRiego = x.sistemas.filter(function (s) { return RIEGO[s.type]; });
        e.riego = k.fallasRiego ? { nivel: "critico", texto: plural(k.fallasRiego, "equipo detenido por falla", "equipos detenidos por falla") }
            : k.regando ? { nivel: "ok", texto: plural(k.regando, "equipo regando", "equipos regando") + " sin fallas" }
                : deRiego.length ? { nivel: "ok", texto: "Ningún equipo está regando ahora" } : { nivel: "sin-dato", texto: "No tienes equipos de riego registrados" };
        d.riego = deRiego.map(function (s) {
            var r = x.resumenDe(s) || {};
            return { titulo: s.name, texto: (NOMBRES[s.type] || "Equipo") + " · " + (r.estado === "emergencia" || r.estado === "atencion" ? r.mensaje : (r.linea || r.mensaje || "")),
                nivel: NIVEL_RESUMEN[r.estado] || "neutro", clave: s.key, orden: r.estado === "emergencia" ? 0 : regando(s, r) ? 1 : r.estado === "atencion" ? 2 : 3 };
        }).sort(function (a, b) { return a.orden - b.orden || a.titulo.localeCompare(b.titulo); });
        // Suelo
        e.suelo = k.sectoresSecos ? { nivel: "atencion", texto: plural(k.sectoresSecos, "sector necesita agua", "sectores necesitan agua") + (k.sectoresExceso ? " · " + k.sectoresExceso + " con exceso" : "") }
            : k.sectoresExceso ? { nivel: "atencion", texto: plural(k.sectoresExceso, "sector con exceso de agua", "sectores con exceso de agua") }
                : k.sectoresActivos ? { nivel: "ok", texto: "Sectores activos con humedad adecuada" + (k.sectoresEnReposo ? " · " + k.sectoresEnReposo + " en reposo" : "") }
                    : k.sectoresEnReposo ? { nivel: "ok", texto: "Cultivos en reposo invernal" } : { nivel: "sin-dato", texto: "Sin sensores de suelo con lectura" };
        d.suelo = x.medidas.filter(function (m) { return m.zona; }).map(function (m) {
            return { titulo: (m.sensor.alias || m.sensor.id) + " · " + m.red.name, texto: (m.valorTexto || "") + " · " + m.zona + (m.sensor.culture ? " · " + m.sensor.culture : "") + (m.reposo ? " (en reposo)" : ""),
                nivel: m.reposo ? "neutro" : NIVEL_SUELO[m.zona] || "neutro", clave: m.red.key, orden: m.reposo ? 9 : ORDEN_SUELO[m.zona] };
        }).sort(function (a, b) { return a.orden - b.orden; });
        // Agua
        var dia = k.aguaDia, a = k.agua;
        if (dia && dia.porcentaje !== null) {
            e.agua = dia.porcentaje < 60 ? { nivel: "atencion", texto: "Faltó agua: se aplicó " + dia.porcentaje + " % de lo que pidió el cultivo en " + dia.dias + " días" }
                : dia.porcentaje > 150 ? { nivel: "atencion", texto: "Exceso: se aplicó " + dia.porcentaje + " % de lo que pidió el cultivo en " + dia.dias + " días" }
                    : { nivel: "ok", texto: "El riego cubre lo que pidió el cultivo (" + dia.porcentaje + " % en " + dia.dias + " días)" };
        } else if (a && a.m3h) {
            e.agua = { nivel: "info", texto: "Regando ahora a " + a.m3h + " m³/h" + (dia ? "; aún no hay registros suficientes para el volumen" : "") };
        } else if (dia && dia.hoyM3) {
            e.agua = { nivel: "info", texto: "Sin riego ahora; sin registros suficientes para compararlo con la demanda" };
        } else if (a && a.activos && a.m3h === null) {
            e.agua = { nivel: "sin-dato", texto: "Hay equipos regando sin caudal configurado" };
        } else e.agua = { nivel: "ok", texto: "Ningún equipo está regando ahora" };
        d.agua = x.balances.map(function (b) {
            var partes = [];
            if (b.m3 && b.m3.hoy !== null) partes.push("hoy " + b.m3.hoy + " m³");
            if (b.porcentaje !== null) partes.push(b.dias + " días: " + b.aplicadoMm + " de " + b.demandaMm + " mm (" + b.porcentaje + " %)");
            else partes.push(MOTIVOS_AGUA[b.motivo] || b.motivo || "");
            var it = { titulo: b.nombre + (b.cultivo ? " · " + b.cultivo : ""), texto: partes.join(" · "), clave: b.clave,
                nivel: b.porcentaje === null ? "neutro" : b.porcentaje < 60 || b.porcentaje > 150 ? "atencion" : "ok" };
            if (b.porcentaje !== null) { it.porcentaje = b.porcentaje; it.barra = Math.min(100, Math.round(b.porcentaje / 2)); }   // escala 0-200 %
            return it;
        });
        // Clima
        var c = k.clima;
        // el valor ya dice el riesgo: el estado da las temperaturas (o el riesgo si no hay mas)
        e.clima = { nivel: c.nivel === "emergencia" ? "critico" : c.nivel === "atencion" ? "atencion" : c.nivel === "ok" ? "ok" : "sin-dato", texto: c.nota || c.titulo };
        d.clima = [];
        if (x.noche) d.clima.push({ titulo: "Mínima esta noche", valor: Math.round(x.noche.min) + " °C", texto: "hacia las " + horaDe(x.noche.instante) + (k.riesgoHelada ? " · riesgo de helada" : ""), nivel: k.riesgoHelada ? "critico" : "ok", icono: "ac_unit" });
        if (x.clima && x.clima.max !== null && x.clima.max !== undefined) d.clima.push({ titulo: "Máxima", valor: x.clima.max + " °C", texto: x.clima.max >= UMBRALES_CLIMA.calor ? "calor extremo" : "próximas 24 h", nivel: x.clima.max >= UMBRALES_CLIMA.calor ? "atencion" : "ok", icono: "thermostat" });
        if (x.clima && x.clima.lluviaMm !== undefined) d.clima.push({ titulo: "Lluvia", valor: x.clima.lluviaMm + " mm", texto: x.clima.probLluvia !== null && x.clima.probLluvia !== undefined ? "probabilidad " + x.clima.probLluvia + " %" : "próximas 24 h", nivel: x.clima.lluviaMm >= UMBRALES_CLIMA.lluviaMm ? "atencion" : "ok", icono: "umbrella" });
        if (x.clima && x.clima.viento !== null && x.clima.viento !== undefined) d.clima.push({ titulo: "Viento", valor: x.clima.viento + " km/h", texto: x.clima.viento >= UMBRALES_CLIMA.viento ? "no aplicar agroquímicos" : "máximo en 24 h", nivel: x.clima.viento >= UMBRALES_CLIMA.viento ? "atencion" : "ok", icono: "air" });
        // Sanidad
        var p = k.plagas;
        e.sanidad = p.nivel === "alto" ? { nivel: "critico", texto: "Riesgo alto: " + p.nota } : p.nivel === "medio" ? { nivel: "atencion", texto: "Riesgo medio: " + p.nota }
            : p.nivel === "bajo" ? { nivel: "ok", texto: "Riesgo bajo: " + p.nota } : p.nivel === "sin-riesgo" ? { nivel: "ok", texto: "Sin avisos de plagas en 48 h" }
                : { nivel: "sin-dato", texto: "Ningún sensor vigila plagas: actívalas en sus alertas" };
        d.sanidad = (p.lista || []).map(function (n) {
            return { titulo: n.enfermedad || n.titulo || "Aviso de plagas", texto: [n.probabilidad ? n.probabilidad + " %" : "", n.nombreSistema || n.sistemaNombre || "", horaDe(n.fecha)].filter(Boolean).join(" · "),
                nivel: n.nivel === "alta" ? "critico" : n.nivel === "media" ? "atencion" : "ok" };
        });
        // Inteligencia agronomica: las decisiones del motor (REQ-195)
        var decs = x.decisiones, urgentes = decs.filter(function (dd) { return dd.urgencia >= 2; });
        var conSensor = decs.filter(function (dd) { return dd.conSensor; }).length;
        e.inteligencia = !decs.length ? { nivel: "sin-dato", texto: "Registra el cultivo de tus parcelas para recibir decisiones" }
            : urgentes.length ? { nivel: urgentes.some(function (dd) { return dd.urgencia >= 4; }) ? "critico" : "atencion", texto: plural(urgentes.length, "parcela necesita una decisión hoy", "parcelas necesitan una decisión hoy") }
                : { nivel: "ok", texto: "Ninguna parcela necesita riego hoy" };
        e.inteligencia.analizadas = decs.length;
        e.inteligencia.conSensor = conSensor;
        d.inteligencia = decs.map(function (dd) {
            return { titulo: dd.cultivo + " · " + (dd.tipo === "sensor" ? dd.equipo.nombre : dd.nombre), texto: dd.accion + (dd.lamina ? " · ~" + dd.lamina + " mm" : "") + (dd.cuando ? " · " + dd.cuando : ""),
                nivel: dd.urgencia >= 4 ? "critico" : dd.urgencia >= 2 ? "atencion" : dd.urgencia === 1 ? "ok" : "neutro", clave: dd.equipo && dd.equipo.clave };
        });
        Object.keys(d).forEach(function (c2) { d[c2].forEach(function (it) { delete it.orden; }); });
        return { estados: e, detalles: agruparDetalles(d, x.decisiones) };
    }

    // ---------- REQ-203: el estado de cada cultivo junta todo lo que se sabe de el ----------
    // Antes "Mis cultivos" solo miraba el sensor de suelo: decia "sin problemas" mientras habia recomendaciones de riego,
    // vigor bajo o equipos con falla para ese mismo cultivo, y la franja (cultivo) y el punto (equipo) no coincidian.
    var GRAVEDAD_NIVEL = { critico: 3, atencion: 2, ok: 1, neutro: 0 };
    function nivelDeEstado(estado) {
        return estado === "helada" ? "critico" : estado === "seco" || estado === "exceso" ? "atencion" : estado === "adecuado" ? "ok" : "neutro";
    }
    function revisarCultivos(lista, decisiones, avisos) {
        var avisoDe = {};
        avisos.forEach(function (a) { if (a.clave && a.categoria !== "inactivo") avisoDe[a.clave] = a; });
        lista.forEach(function (c) {
            var nivel = nivelDeEstado(c.estado), motivos = [];
            var propias = decisiones.filter(function (d) { return claveDeCultivo(nombreDeCultivo(d.cultivo)) === c.clave; });
            var urgente = propias.filter(function (d) { return d.urgencia >= 2; })[0];
            if (urgente) {
                motivos.push({ icono: "tips_and_updates", texto: urgente.accion + (urgente.lamina ? " · ~" + urgente.lamina + " mm" : "") + " (" + (urgente.tipo === "sensor" ? urgente.equipo.nombre : urgente.nombre) + ")" });
                var n = urgente.urgencia >= 4 ? "critico" : "atencion";
                if (GRAVEDAD_NIVEL[n] > GRAVEDAD_NIVEL[nivel]) nivel = n;
            }
            if (propias.some(function (d) { return d.notas.some(function (x) { return /^Vigor bajo/.test(x); }); })) {
                motivos.push({ icono: "satellite_alt", texto: "Vigor bajo para la fase (satélite)" });
                if (GRAVEDAD_NIVEL.atencion > GRAVEDAD_NIVEL[nivel]) nivel = "atencion";
            }
            (c.equipos || []).forEach(function (e) {
                var a = avisoDe[e.clave];
                if (!a || a.categoria === "agronomia") return;   // el aviso de suelo ya esta en la recomendacion
                motivos.push({ icono: a.categoria === "critico" ? "error" : "wifi_off", texto: e.nombre + ": " + a.mensaje });
                var n2 = a.categoria === "critico" ? "critico" : "atencion";
                if (GRAVEDAD_NIVEL[n2] > GRAVEDAD_NIVEL[nivel]) nivel = n2;
            });
            c.nivel = nivel;
            c.motivos = motivos;
            c.atencion = nivel === "critico" || nivel === "atencion";
            // franja: el peor estado; el color propio del exceso (azul) o del reposo (indigo) si no hay nada peor
            c.franja = nivel === "critico" ? "critico" : nivel === "atencion" ? (c.estado === "exceso" && motivos.length === 0 ? "exceso" : "atencion")
                : c.estado === "reposo" ? "reposo" : nivel === "ok" ? "ok" : "sin-dato";
        });
        return lista.sort(function (a, b) {
            return GRAVEDAD_NIVEL[b.nivel] - GRAVEDAD_NIVEL[a.nivel] || PRIORIDAD_CULTIVO[b.estado] - PRIORIDAD_CULTIVO[a.estado] || (b.hectareas || 0) - (a.hectareas || 0) || a.nombre.localeCompare(b.nombre);
        });
    }

    function tablero(sistemasObj, deps, opciones) {
        var o = opciones || {};
        var sistemas = lista(sistemasObj);
        var resumenDe = o.resumenDe || function (s) { return deps.resumen.resumenDeEquipo(s, deps, {}); };
        var ahora = o.ahora || Date.now();
        var medidas = lecturas(sistemas, deps, ahora);
        var listaCultivos = cultivos(sistemas, deps, medidas, resumenDe, ahora);
        var sistemasEnReposo = sistemasConTodoEnReposo(sistemas, medidas, deps, ahora);

        var bien = 0, enRiego = 0, avisos = [];
        sistemas.forEach(function (s) {
            var r = resumenDe(s) || {};
            if (r.estado === "ok") bien += 1;
            if (regando(s, r)) enRiego += 1;
            var categoria = categoriaDe(r, s, sistemasEnReposo.indexOf(s.key) >= 0);
            if (!categoria) return;
            if (categoria === "comunicacion") {
                var dias = diasSinReportar(s, deps, ahora);
                if (dias !== null && dias >= DIAS_INACTIVO) categoria = "inactivo";
            }
            avisos.push({
                clave: s.key, categoria: categoria, nivel: CATEGORIAS[categoria].nivel, nombre: s.name, mensaje: r.mensaje,
                titulo: s.name + " · " + r.mensaje,
                detalle: (NOMBRES[s.type] || "Equipo") + (r.linea ? " · " + r.linea : "")
            });
        });

        var conHumedad = medidas.filter(function (m) { return m.zona !== null; });
        var adecuadas = conHumedad.filter(function (m) { return ADECUADA[m.zona]; }).length;
        // REQ-155: humedad optima ponderada: solo sectores activos (fuera del reposo) y por superficie (1 si no hay parcela)
        var activos = conHumedad.filter(function (m) { return !m.reposo; });
        var peso = function (m) { return m.hectareas > 0 ? m.hectareas : 1; };
        var pesoTotal = activos.reduce(function (t, m) { return t + peso(m); }, 0);
        var pesoOptimo = activos.filter(function (m) { return ADECUADA[m.zona]; }).reduce(function (t, m) { return t + peso(m); }, 0);

        var noche = o.pronostico && isFinite(o.pronostico.min) ? o.pronostico : null;
        var umbral = isFinite(o.umbralHelada) ? o.umbralHelada : 2;
        // REQ-138: la helada importa si hay algun cultivo fuera de su reposo invernal (o no hay cultivos registrados).
        var heladaRelevante = !listaCultivos.length || listaCultivos.some(function (c) { return !c.reposo; });
        var riesgoHelada = !!(noche && noche.min <= umbral && heladaRelevante);
        if (riesgoHelada) {
            avisos.push({
                clave: null, categoria: "critico", nivel: "emergencia", tipo: "helada",
                minimo: Math.round(noche.min), hora: horaDe(noche.instante),
                titulo: "Helada esta noche · " + Math.round(noche.min) + " °C",
                detalle: "Mínima hacia las " + horaDe(noche.instante) + " · Protege tus cultivos"
            });
        }

        // REQ-160: la helada medida en varios equipos es UN aviso por impacto (equipos, sensores y hectareas bajo el
        // minimo), no una linea por sensor
        var heladas = avisos.filter(function (a) { return a.categoria === "critico" && /^Helada en /.test(a.mensaje || ""); });
        if (heladas.length > 1) {
            var claves = heladas.map(function (a) { return a.clave; });
            var sensores = heladas.reduce(function (t, a) { return t + sensoresEnHelada(a.mensaje); }, 0);
            var ha = medidas.filter(function (m) { return m.helada && !m.reposo && claves.indexOf(m.red.key) >= 0; })
                .reduce(function (t, m) { return t + (m.hectareas || 0); }, 0);
            var nombresHelada = heladas.map(function (a) { return a.nombre; });
            avisos = avisos.filter(function (a) { return heladas.indexOf(a) < 0; });
            avisos.push({
                clave: null, categoria: "critico", nivel: "emergencia", tipo: "helada-medida", grupo: true,
                nombres: nombresHelada, claves: claves, sensores: sensores,
                hectareas: ha ? Math.round(ha * 10) / 10 : null,
                titulo: "Helada en " + heladas.length + " equipos · " + plural(sensores, "sensor", "sensores") + " bajo el mínimo",
                detalle: (ha ? (Math.round(ha * 10) / 10) + " ha bajo el umbral · " : "") + nombresHelada.slice(0, 3).join(", ") +
                    (nombresHelada.length > 3 ? " y " + (nombresHelada.length - 3) + " más" : "")
            });
        }

        // Agrupar confirmaciones y faltas de comunicacion: un aviso por tipo ("3 equipos esperando confirmacion")
        var atiende = [];
        var grupos = {};
        avisos.forEach(function (a) {
            if (a.categoria !== "confirmacion" && a.categoria !== "comunicacion" && a.categoria !== "inactivo") { atiende.push(a); return; }
            (grupos[a.categoria] = grupos[a.categoria] || []).push(a);
        });
        Object.keys(grupos).forEach(function (cat) {
            var g = grupos[cat];
            if (g.length === 1) { atiende.push(g[0]); return; }
            var texto = cat === "confirmacion" ? "esperando confirmación" : cat === "inactivo" ? "inactivos · " + DIAS_INACTIVO + " días o más sin reportar" : "sin comunicación";
            atiende.push({
                clave: null, categoria: cat, nivel: "revision", grupo: true,
                nombres: g.map(function (a) { return a.nombre; }), claves: g.map(function (a) { return a.clave; }),
                titulo: g.length + " equipos " + texto,
                detalle: g.map(function (a) { return a.nombre; }).slice(0, 3).join(", ") + (g.length > 3 ? " y " + (g.length - 3) + " más" : "")
            });
        });
        atiende.sort(function (a, b) {
            // dentro de lo critico: fallas de equipo, helada medida y luego la pronosticada
            var peso = function (x) { return x.tipo === "helada" ? 2 : x.tipo === "helada-medida" ? 1 : 0; };
            return CATEGORIAS[a.categoria].orden - CATEGORIAS[b.categoria].orden || peso(a) - peso(b);
        });

        atiende.forEach(function (a) {
            if (a.categoria === "inactivo" && !a.grupo) a.titulo = a.nombre + " · Inactivo (" + DIAS_INACTIVO + " días o más sin reportar)";
            // REQ-193: una sola lista "Requiere tu atención": cada aviso lleva su accion (antes en "Lo que toca hoy")
            if (a.categoria !== "inactivo") {
                var unico = (a.categoria === "confirmacion" || a.categoria === "comunicacion") && !a.grupo;
                a.accion = accionDe(unico ? { grupo: true, categoria: a.categoria, nombres: [a.nombre] } : a);
                a.id = (a.clave || a.tipo || a.categoria) + "|" + a.accion;
            }
        });
        var inactivos = avisos.filter(function (a) { return a.categoria === "inactivo"; });
        var criticas = avisos.filter(function (a) { return a.categoria === "critico"; });
        var agronomia = avisos.filter(function (a) { return a.categoria === "agronomia"; });
        var revision = avisos.filter(function (a) { return a.categoria === "confirmacion" || a.categoria === "comunicacion"; });

        // "Lo que toca hoy": una accion por aviso (agrupados), maximo 6
        var tocaHoy = atiende.filter(function (a) { return a.categoria !== "inactivo"; }).slice(0, 6).map(function (a) {
            var grupoUnico = a.categoria === "confirmacion" || a.categoria === "comunicacion";
            var texto = accionDe(grupoUnico && !a.grupo ? { grupo: true, categoria: a.categoria, nombres: [a.nombre] } : a);
            return { id: (a.clave || a.tipo || a.categoria) + "|" + texto, texto: texto, clave: a.clave, nivel: a.nivel,
                icono: a.tipo === "helada" || a.tipo === "helada-medida" || /^Helada en /.test(a.mensaje || "") ? "ac_unit" : a.categoria === "critico" ? "build" : a.categoria === "agronomia" ? "opacity" : a.categoria === "confirmacion" ? "task_alt" : "wifi_off" };
        });

        var vacio = !!o.sinEquipos && !sistemas.length;
        var agua = aguaEnCurso(sistemas, resumenDe, deps);
        // REQ-194: agua aplicada (registros de los pivotes) frente a la demanda del cultivo, y recomendaciones
        var balances = [], aguaDia = null, recomendaciones = [];
        if (deps.agua) {
            var reposoDe = function (s) { return function (c) { return enReposo(c, s.latitude, ahora, deps.frio); }; };
            // REQ-198: sin los equipos inactivos (7 dias o mas sin reportar)
            var inactivosAgua = avisos.filter(function (a) { return a.categoria === "inactivo"; }).map(function (a) { return a.clave; });
            balances = sistemas.filter(function (s) { return (s.type === "PC" || s.type === "PL") && o.registrosDeRiego && o.registrosDeRiego[s.key] && inactivosAgua.indexOf(s.key) < 0; })
                .map(function (s) { return deps.agua.balanceDeEquipo(s, o.registrosDeRiego[s.key], ahora, { caudalM3h: caudalM3h, meteo: o.meteoDiario, enReposo: reposoDe(s) }); });
            aguaDia = balances.length ? deps.agua.totales(balances) : null;
            var gravedadSeca = { "Suelo muy seco": 3, "Suelo seco": 2, "Estrés moderado": 1 };
            recomendaciones = deps.agua.recomendaciones({
                balances: balances,
                excluir: avisos.filter(function (a) { return a.categoria !== "agronomia"; }).map(function (a) { return a.clave; }),
                secos: medidas.filter(function (m) { return SECA[m.zona] && !m.reposo; }).map(function (m) {
                    return { nombre: m.sensor.alias || m.sensor.id, red: m.red.name, cultivo: m.sensor.culture || "", valorTexto: m.valorTexto, gravedad: gravedadSeca[m.zona] || 0, clave: m.red.key };
                }),
                clima: o.clima || {},
                regando: sistemas.filter(function (s) { return regando(s, resumenDe(s) || {}); }).map(function (s) { return { clave: s.key, nombre: s.name }; })
            });
        }
        var plagas = riesgoDePlagas(sistemas, o.notificaciones, ahora);
        // REQ-195: una decision por parcela (sensor primero; sin sensor, modelo con satelite, fase, epoca y clima)
        var decisiones = [], parcelasGeo = [];
        if (deps.decision && !vacio) {
            var viejas = {};
            sistemas.forEach(function (s) { if (s.type === "Sensor" && /Sin reportar/i.test((resumenDe(s) || {}).mensaje || "")) viejas[s.key] = true; });
            var conVieja = medidas.map(function (m) { return Object.assign({}, m, { vieja: !!viejas[m.red.key] }); });
            // REQ-195: los equipos inactivos no dan parcela; los que tienen falla, sin comunicacion o por confirmar avisan
            var inactivosClaves = avisos.filter(function (a) { return a.categoria === "inactivo"; }).map(function (a) { return a.clave; });
            var bloqueoDe = {};
            avisos.forEach(function (a) { if (a.clave && (a.categoria === "critico" || a.categoria === "comunicacion" || a.categoria === "confirmacion")) bloqueoDe[a.clave] = a.mensaje; });
            // REQ-207: ficha de cada cultivo (Kc por etapa y NDVI esperado) desde la BD de cultivos, si ya se leyo
            var fichas = {};
            if (deps.cultivos && o.catalogoCultivos) {
                var unico = deps.cultivos.catalogoUnico(o.catalogoCultivos);
                Object.keys(unico).forEach(function (k) { fichas[normalizarNombre(unico[k].culture)] = unico[k]; });
            }
            var listaParcelas = deps.decision.parcelas(sistemas.filter(function (s) { return inactivosClaves.indexOf(s.key) < 0; }), conVieja, deps);
            parcelasGeo = listaParcelas.map(function (p) { return { id: p.id, lat: p.lat, lng: p.lng, poligono: p.poligono, radio: p.radio, equipo: p.equipo.clave }; });
            decisiones = deps.decision.ordenar(deps.decision.agrupar(listaParcelas.map(function (p) {
                var s = p.sistema;
                var celdaP = deps.decision.celda(p.lat, p.lng);
                return deps.decision.decidir(p, {
                    clima: deps.decision.climaDeParcela(o.climaPorCelda && o.climaPorCelda[celdaP], o.climaPorEstacion && o.climaPorEstacion[p.equipo.clave]),
                    ndvi: o.ndviPorParcela && o.ndviPorParcela[p.id],
                    balance: balances.filter(function (b) { return b.clave === p.equipo.clave; })[0] || null,
                    ficha: fichas[normalizarNombre(p.cultivo)] || null,
                    reposo: enReposo(p.cultivo, p.lat, ahora, deps.frio),
                    regandoAhora: regando(s, resumenDe(s) || {}),
                    caudalM3h: caudalM3h(s.caudal, s.caudalUnidad),
                    bloqueo: p.tipo === "riego" ? bloqueoDe[p.equipo.clave] : null,
                    ahora: ahora
                });
            })));
        }
        revisarCultivos(listaCultivos, decisiones, avisos);   // REQ-203
        // REQ-195: el aviso de suelo de una red lleva la accion de su decision (la parcela mas urgente de esa red)
        atiende.forEach(function (a) {
            if (a.categoria !== "agronomia" || !a.clave) return;
            var d = decisiones.filter(function (x) { return x.equipo && x.equipo.clave === a.clave && x.urgencia >= 2; })[0];
            if (d) { a.accion = d.accion + " · " + d.cultivo + (d.lamina ? " · ~" + d.lamina + " mm" : ""); a.id = a.clave + "|" + a.accion; }
        });
        var sugerencias = vacio ? sugerenciasDeInicio(!!o.instalada) : sugerenciasDelDia(sistemas, medidas, resumenDe, heladaRelevante ? noche : null, umbral, ahora);
        // REQ-194: las recomendaciones (con su dato) van primero; las sugerencias completan hasta 3 sin repetirlas
        var decisionesUrgentes = decisiones.filter(function (d) { return d.urgencia >= 2; }).length;   // REQ-195
        if (!vacio && (recomendaciones.length || decisionesUrgentes)) {
            var recSeco = recomendaciones.some(function (r) { return r.tipo === "seco"; }) || decisiones.some(function (d) { return d.conSensor && d.urgencia >= 3; });
            sugerencias = sugerencias.filter(function (x) { return CONSEJOS.indexOf(x) < 0 && !(recSeco && x.titulo === "Programa el riego temprano"); })
                .slice(0, Math.max(0, 3 - Math.max(recomendaciones.length, Math.min(3, decisionesUrgentes))));
        }

        // Banner de alertas: rojo solo con criticas; ambar con avisos agronomicos; neutro si solo hay pendientes
        var plural2 = function (n, uno, varios) { return n ? plural(n, uno, varios) : ""; };
        // REQ-193: el banner es el estado general del campo (cuantos, no cuales: el detalle esta en "Requiere tu atención")
        var gruposCriticos = atiende.filter(function (a) { return a.categoria === "critico"; }).length;
        var semaforo = criticas.length
            ? { nivel: "emergencia", titulo: "Atención necesaria",
                detalle: [plural(gruposCriticos, "problema crítico", "problemas críticos"), plural2(agronomia.length, "aviso de suelo", "avisos de suelo"), plural2(revision.length, "por revisar", "por revisar")].filter(Boolean).join(" · ") }
            : agronomia.length
                ? { nivel: "atencion", titulo: "Sin fallas críticas", detalle: [plural(agronomia.length, "aviso de suelo", "avisos de suelo"), plural2(revision.length, "pendiente de revisión", "pendientes de revisión")].filter(Boolean).join(" · ") }
                : revision.length
                    ? { nivel: "revision", titulo: "Sin fallas críticas", detalle: plural(revision.length, "equipo pendiente de revisión", "equipos pendientes de revisión") }
                    : { nivel: "ok", titulo: "Todo en orden", detalle: plural(sistemas.length - inactivos.length, "equipo sin alertas", "equipos sin alertas") };

        var salida = {
            semaforo: semaforo,
            alertas: { criticas: criticas.length, agronomia: agronomia.length, revision: revision.length, inactivos: inactivos.length },
            kpis: {
                equiposBien: bien, total: sistemas.length, regando: enRiego,
                fallasCriticas: criticas.filter(function (a) { return a.clave; }).length,
                // REQ-193: fallas de los equipos de riego (no la helada de una red de sensores)
                fallasRiego: criticas.filter(function (a) { var s = a.clave && sistemas.filter(function (x) { return x.key === a.clave; })[0]; return s && RIEGO[s.type]; }).length,
                clima: climaDelResumen(o.clima, noche, riesgoHelada, !!(noche && noche.min <= umbral && !heladaRelevante)),   // REQ-193
                sueloAdecuado: conHumedad.length ? Math.round(adecuadas * 100 / conHumedad.length) : null,
                humedadOptima: pesoTotal ? Math.round(pesoOptimo * 100 / pesoTotal) : null,
                sectoresActivos: activos.length,
                sectoresOptimos: activos.filter(function (m) { return ADECUADA[m.zona]; }).length,
                sectoresSecos: activos.filter(function (m) { return SECA[m.zona]; }).length,       // REQ-192
                sectoresExceso: activos.filter(function (m) { return EXCESO[m.zona]; }).length,    // REQ-192
                sectoresEnReposo: conHumedad.length - activos.length,
                pendientes: tocaHoy.length,
                nocheMin: noche ? Math.round(noche.min) : null,
                riesgoHelada: riesgoHelada,
                agua: agua,                                                                      // REQ-156
                aguaDia: aguaDia,                                                                // REQ-194
                plagas: plagas,                                                                  // REQ-156
                heladaSinRiesgo: !!(noche && noche.min <= umbral && !heladaRelevante)   // helada, pero todo en reposo
            },
            atiende: atiende,
            tocaHoy: tocaHoy,
            cultivos: listaCultivos,
            reposo: { heladaRelevante: heladaRelevante, sistemas: sistemasEnReposo },   // REQ-138 (para "Hoy")
            vacio: vacio,
            // REQ-168: aun no llegan sus equipos: ni bienvenida ni resumen en cero
            cargando: !vacio && !sistemas.length,
            sugerencias: sugerencias,
            recomendaciones: recomendaciones,   // REQ-194
            decisiones: decisiones,             // REQ-195
            parcelasGeo: parcelasGeo,           // REQ-195: para pedir el NDVI y el clima de cada parcela
            balances: balances,
            configuracion: vacio ? [] : configuracionPendiente(sistemas, medidas, agua, plagas)   // REQ-160
        };
        // REQ-198: estado en palabras y detalle de cada indicador
        var explicado = explicarKpis({ kpis: salida.kpis, sistemas: sistemas, resumenDe: resumenDe, medidas: medidas, balances: balances,
            decisiones: decisiones, noche: noche, clima: o.clima });
        salida.kpis.estados = explicado.estados;
        salida.kpis.detalles = explicado.detalles;
        return salida;
    }

    // ---------- "Hoy": eventos del dia ----------

    /**
     * Evento al cambiar el resumen de un equipo (null si no hay cambio que contar). `antes` null = primera vez
     * (no es un evento: es el estado al abrir la app).
     */
    function eventoDeCambio(sistema, antes, ahora, instante) {
        if (!antes || !ahora) return null;
        if (antes.estado === ahora.estado && antes.linea === ahora.linea) return null;
        var nombre = sistema.name || "Equipo";
        var texto, nivel = ahora.estado;
        if (ahora.estado === "emergencia" || ahora.estado === "atencion") texto = nombre + ": " + ahora.mensaje;
        else if (antes.estado === "emergencia" || antes.estado === "atencion") { texto = nombre + ": se normalizó"; nivel = "ok"; }
        else if (/^Operando|^Regando|^Bombeando/.test(ahora.linea || "") && !/^Operando|^Regando|^Bombeando/.test(antes.linea || "")) texto = nombre + ": inició el riego";
        else if (/^Operando|^Regando|^Bombeando/.test(antes.linea || "") && !/^Operando|^Regando|^Bombeando/.test(ahora.linea || "")) texto = nombre + ": terminó el riego";
        else if (/^Regando/.test(ahora.linea || "")) texto = nombre + ": " + ahora.linea.charAt(0).toLowerCase() + ahora.linea.slice(1);
        else return null;
        return { id: (sistema.key || nombre) + "|" + instante, sistema: sistema.key || "", instante: instante, hora: horaDe(instante), texto: texto, nivel: nivel };
    }

    function mismoDia(a, b) {
        var x = new Date(a), y = new Date(b);
        return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
    }

    /** Linea del dia: eventos y notificaciones de hoy (mas reciente arriba) y lo que viene (helada). */
    function lineaDeHoy(eventos, notificaciones, pronostico, ahora, umbralHelada, reposo) {
        var ya = ahora || Date.now();
        // REQ-138: sin avisos de helada para equipos con todos sus cultivos en reposo (ni el "Proximo" si ningun cultivo
        // la sufre)
        var rp = reposo || { heladaRelevante: true, sistemas: [] };
        var esHelada = function (n) { return n.tipo === "helada" || n.tipo === "temperatura"; };
        var sistemaDeEvento = function (e) { return e.sistema || String(e.id || "").split("|")[0]; };
        // REQ-160: la helada (eventos "X: Helada en ..." y avisos de helada) se agrupa en UNA linea: cuantos equipos y
        // sensores, y entre que horas. La de equipos en reposo se omite (no es riesgo para el cultivo).
        var helada = { equipos: {}, sensores: 0, desde: null, hasta: null };
        var anotarHelada = function (sistema, instante, sensores) {
            if (rp.sistemas.indexOf(sistema) >= 0) return;
            helada.equipos[sistema || "?"] = true;
            helada.sensores += sensores;
            helada.desde = helada.desde === null ? instante : Math.min(helada.desde, instante);
            helada.hasta = helada.hasta === null ? instante : Math.max(helada.hasta, instante);
        };
        var items = [];
        (eventos || []).filter(function (e) { return mismoDia(e.instante, ya); }).forEach(function (e) {
            var m = /: (Helada en .*)$/.exec(e.texto || "");
            if (m) { anotarHelada(sistemaDeEvento(e), e.instante, sensoresEnHelada(m[1])); return; }
            items.push({ instante: e.instante, hora: horaDe(e.instante), texto: e.texto, nivel: e.nivel });
        });
        (notificaciones || []).filter(function (n) { return mismoDia(n.fecha, ya); }).forEach(function (n) {
            if (esHelada(n)) { anotarHelada(n.sistema, n.fecha, 1); return; }
            items.push({ instante: n.fecha, hora: horaDe(n.fecha), texto: n.titulo + (n.mensaje ? " · " + n.mensaje : ""),
                nivel: n.nivel === "critica" ? "emergencia" : (n.nivel === "alta" || n.nivel === "media") ? "atencion" : "ok" });
        });
        var equiposHelada = Object.keys(helada.equipos).length;
        if (equiposHelada) {
            var rango = helada.desde === helada.hasta ? "" : " · " + horaDe(helada.desde) + "–" + horaDe(helada.hasta);
            items.push({ instante: helada.hasta, hora: horaDe(helada.hasta), nivel: "emergencia",
                texto: "Helada en " + plural(equiposHelada, "equipo", "equipos") + " (" + plural(helada.sensores, "aviso", "avisos") + ")" + rango });
        }
        items.sort(function (a, b) { return b.instante - a.instante; });
        var umbral = isFinite(umbralHelada) ? umbralHelada : 2;
        if (rp.heladaRelevante && pronostico && isFinite(pronostico.min) && pronostico.min <= umbral && pronostico.instante > ya) {
            items.unshift({ instante: pronostico.instante, hora: horaDe(pronostico.instante), texto: "Próximo: riesgo de helada (" + Math.round(pronostico.min) + " °C)", nivel: "proximo" });
        }
        return items.slice(0, 12);
    }

    /** Minima de la noche desde el pronostico horario de Open-Meteo: de ahora a las 9 h del dia siguiente. */
    function minimaDeLaNoche(horas, temperaturas, ahora) {
        var ya = ahora || Date.now();
        var fin = new Date(ya); fin.setDate(fin.getDate() + (fin.getHours() >= 9 ? 1 : 0)); fin.setHours(9, 0, 0, 0);
        var mejor = null;
        (horas || []).forEach(function (h, i) {
            var t = Number(temperaturas[i]), ms = typeof h === "number" ? h : Date.parse(h);
            if (!isFinite(t) || !isFinite(ms) || ms < ya - 3600000 || ms > fin.getTime()) return;
            if (!mejor || t < mejor.min) mejor = { min: t, instante: ms };
        });
        return mejor;
    }

    return { riesgosDelClima: riesgosDelClima, UMBRALES_CLIMA: UMBRALES_CLIMA, caudalM3h: caudalM3h, caudalLps: caudalLps, UNIDADES_CAUDAL: UNIDADES_CAUDAL, DIAS_INACTIVO: DIAS_INACTIVO, tablero: tablero, eventoDeCambio: eventoDeCambio, lineaDeHoy: lineaDeHoy, minimaDeLaNoche: minimaDeLaNoche, nombreDeCultivo: nombreDeCultivo, CONSEJOS: CONSEJOS };
}));
