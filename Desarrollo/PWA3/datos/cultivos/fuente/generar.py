# -*- coding: utf-8 -*-
"""
Genera la BD de cultivos v3 (Firebase /cultivos) a partir de plagas.py y cultivos.py, y la valida.

  python3 generar.py <agrosat_v2.3.json> <pwa_export.json> <salida.json>

- Conserva de AgroSat v2.3 los Kc, la profundidad de raíz, p, los índices satelitales y sus bases (FAO-56).
- Regenera planes, enfermedades y metadatos. Las claves y los campos que ya leen la PWA, AgroSat y las
  Cloud Functions no cambian (culture, detail, diseases[Tmin..Msmax,name,photo], plan[action,day,detail,dose,type],
  price, owner, calendar, Kc, indices...). Todo lo nuevo son campos adicionales.
"""
import json, re, sys, unicodedata
from plagas import PLAGAS
from cultivos import CULTIVOS

VERSION = "3.0"
FECHA = "2026-12-22"
TAW = 140.0  # mm de agua aprovechable por metro de suelo (franco); el sensor ajusta la realidad de cada parcela
MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"]

PERFILES = {
    "cereal":          dict(NDVI=[0.45, 0.9], EVI=[0.3, 0.8], NDRE=[0.25, 0.6], CHL_RED_EDGE=[1, 4], MOISTURE_INDEX=[0.2, 0.6], cobertura="continua"),
    "hortaliza_hoja":  dict(NDVI=[0.4, 0.85], EVI=[0.25, 0.7], NDRE=[0.2, 0.55], CHL_RED_EDGE=[0.8, 3.5], MOISTURE_INDEX=[0.2, 0.6], cobertura="camas o surcos"),
    "hortaliza_fruto": dict(NDVI=[0.35, 0.8], EVI=[0.2, 0.65], NDRE=[0.18, 0.5], CHL_RED_EDGE=[0.7, 3], MOISTURE_INDEX=[0.2, 0.6], cobertura="surcos o camas con acolchado"),
    "frutal":          dict(NDVI=[0.3, 0.8], EVI=[0.2, 0.65], NDRE=[0.15, 0.5], CHL_RED_EDGE=[0.6, 3], MOISTURE_INDEX=[0.2, 0.6], cobertura="árboles en hilera con suelo entre copas"),
    "suculenta":       dict(NDVI=[0.15, 0.55], EVI=[0.1, 0.4], NDRE=[0.08, 0.3], CHL_RED_EDGE=[0.3, 2], MOISTURE_INDEX=[0.0, 0.4], cobertura="plantas aisladas"),
    "tropical":        dict(NDVI=[0.5, 0.92], EVI=[0.3, 0.8], NDRE=[0.25, 0.6], CHL_RED_EDGE=[1, 4], MOISTURE_INDEX=[0.3, 0.7], cobertura="dosel cerrado"),
    "pastizal":        dict(NDVI=[0.2, 0.8], EVI=[0.12, 0.6], NDRE=[0.1, 0.45], CHL_RED_EDGE=[0.5, 3], MOISTURE_INDEX=[0.05, 0.5], cobertura="continua, variable con la lluvia"),
    "forestal":        dict(NDVI=[0.35, 0.85], EVI=[0.2, 0.6], NDRE=[0.15, 0.45], CHL_RED_EDGE=[0.6, 3], MOISTURE_INDEX=[0.1, 0.5], cobertura="dosel perennifolio"),
    "matorral":        dict(NDVI=[0.15, 0.6], EVI=[0.1, 0.4], NDRE=[0.08, 0.3], CHL_RED_EDGE=[0.3, 2], MOISTURE_INDEX=[0.0, 0.4], cobertura="árboles dispersos, caducifolio en invierno"),
}
NOTA_PERFIL = {
    "frutal": "En huertas el píxel mezcla copa y suelo: el NDVI de la parcela es menor que el de la copa. Comparar contra la misma huerta en años previos.",
    "suculenta": "Planta CAM de bajo NDVI aun sana; las caídas bruscas importan más que el valor absoluto.",
    "matorral": "Pierde hojas en invierno: un NDVI bajo de diciembre a marzo es normal.",
    "pastizal": "El NDVI sigue a la lluvia y al pastoreo; usar la tendencia de 2–3 imágenes.",
    "hortaliza_fruto": "Con acolchado plástico el NDVI de las primeras semanas es bajo aunque el cultivo esté sano.",
}
FAO_KC = {"vid": [0.3, 0.85, 0.45]}
TIPOS_PLAN = {"n": "Encabezado de sección", "p": "Labor de cultivo, preparación o sanidad", "s": "Siembra o plantación", "r": "Riego (dosis = lámina por riego, mm)",
              "f": "Fertilización", "m": "Control de malezas", "c": "Cosecha"}

def norm(t):
    t = unicodedata.normalize("NFD", str(t or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", t).strip()

def r5(x):
    return int(5 * round(x / 5.0))

def rango(v, a=0.9, b=1.1, paso=5):
    lo, hi = v * a, v * b
    if v < 20:
        x, y = max(1, round(lo)), round(hi)
    else:
        x, y = r5(lo), r5(hi)
    return "%d~%d" % (x, y if y > x else x + (1 if v < 20 else 5))

def kc4(t):
    ini, mid, fin = t
    return {"EMERGENCIA": round(ini, 2), "VEGETATIVO": round((ini + mid) / 2, 2), "PRODUCCION": round(mid, 2), "MADUREZ": round(fin, 2)}

def lamina(raiz, p, f=1.0, lo=10, hi=110):
    raw = TAW * raiz * p * f
    v = max(lo, min(hi, raw))
    a, b = max(5, r5(v * 0.8)), max(10, r5(v))
    return "%d~%d" % (a, b if b > a else a + 5)

def P(tipo, dia, accion, detalle="", dosis=""):
    return {"action": accion, "day": dia, "detail": detalle, "dose": dosis, "type": tipo}

def N(titulo, detalle=""):
    return P("n", "", titulo, detalle)

def dosis_npk(n, p, k):
    partes = []
    if n: partes.append(rango(n) + " kg N/ha")
    if p: partes.append(rango(p) + " kg P2O5/ha")
    if k: partes.append(rango(k) + " kg K2O/ha")
    return ", ".join(partes)

# ------------------------------------------------------------------------------------------------ fases
def ventanas_anual(et):
    ini, des, mid, fin = et
    tot = ini + des + mid + fin
    a, b, c = ini, ini + des, ini + des + mid
    return {"emer": (0, a), "veg": (a, b), "flor": (max(0, b - 7), b + max(7, round(mid * 0.4))), "fruto": (b, c), "madur": (c, tot), "todo": (0, tot)}

CLAVES_FASE = [("emer", r"emergen|establec|plantul|germin"), ("veg", r"vegetativ|brotac|macoll"), ("flor", r"flor"),
               ("fruto", r"fructif|llenado|formaci|cuaj"), ("madur", r"madur|cosecha|postcos"), ("todo", r"todo|cualquier")]

def fases_de(texto):
    t = norm(texto)
    return [k for k, rx in CLAVES_FASE if re.search(rx, t)] or ["todo"]

def ventana_dias(texto, et):
    v = ventanas_anual(et)
    fs = fases_de(texto)
    lo = min(v[f][0] for f in fs); hi = max(v[f][1] for f in fs)
    return "%d~%d" % (lo, hi)

def ventana_meses(texto, meses):
    fs = fases_de(texto)
    mapa = {"emer": "brotacion", "veg": "brotacion", "flor": "floracion", "fruto": "fructificacion", "madur": "cosecha"}
    if "todo" in fs: return "Enero~Diciembre"
    rs = [meses[mapa[f]] for f in fs]
    return rs[0].split("~")[0] + "~" + rs[-1].split("~")[1]

# ------------------------------------------------------------------------------------------------ enfermedades
ALIAS = {  # nombres anteriores (PWA y AgroSat v2.3) -> clave de la biblioteca
    "picudo del agave": ["picudo_agave"], "gusano barrenador": ["gusano_barrenador_agave"], "pudricion del cogollo (fusarium spp.)": ["fusarium_agave"],
    "trips": ["trips", "trips_cebolla"], "trips (frankliniella occidentalis)": ["trips"], "trips (frankliniella spp.)": ["trips"],
    "barrenador del hueso": ["barrenador_hueso"], "mosca de la fruta": ["mosca_fruta", "drosophila_suzukii", "mosca_manzana"],
    "mosca de la fruta (rhagoletis pomonella)": ["mosca_manzana"], "pudricion de raiz (phytophthora cinnamomi)": ["phytophthora_raiz"],
    "antracnosis (colletotrichum gloeosporioides)": ["antracnosis"], "gusano rosado": ["gusano_rosado"], "mosca blanca": ["mosca_blanca"],
    "mosca de la cebblanca": ["mosca_blanca"], "picudo del algodonero": ["picudo_algodonero"], "marchitez por fusarium": ["fusarium_marchitez"],
    "pulgon verde": ["pulgon_verde", "pulgon"], "pulgon verde (myzus persicae)": ["pulgon"], "pulgon": ["pulgon", "pulgon_verde"],
    "gusano trozador": ["gusano_trozador"], "roya de la avena (puccinia coronata)": ["roya"], "roya": ["roya_cafe", "roya", "roya_lineal"],
    "gusano medidor": ["gusano_medidor"], "mosca minadora": ["mosca_minadora"], "broca del cafe": ["broca_cafe"],
    "minador de hoja": ["minador_cafe", "minador_citricos"], "diatraea spp.": ["barrenador_cana"], "mosca pinta": ["mosca_pinta"], "termitas": ["termitas"],
    "mosca de la cebolla": ["mosca_cebolla"], "acaro rojo": ["acaro_tostador", "acaro_fresa", "arana_roja"], "acaro": ["acaro_fresa"],
    "polilla oriental (grapholita molesta)": ["polilla_oriental"], "carpocapsa (grapholita molesta)": ["polilla_oriental", "polilla_manzana"],
    "arana roja (tetranychus urticae)": ["arana_roja"], "mosca del frijol": ["mosca_semilla"], "gusano cogollero": ["gusano_cogollero"],
    "mancha de fuego (erwinia amylovora)": ["tizon_fuego"], "polilla de la manzana (cydia pomonella)": ["polilla_manzana"],
    "acaro rojo europeo (panonychus ulmi)": ["acaro_rojo_europeo"], "pulgon lanigero (eriosoma lanigerum)": ["pulgon_lanigero"],
    "gorgojo de la nuez": ["gorgojo_nuez"], "escarabajo de la papa": ["escarabajo_papa"], "picudo negro": ["picudo_negro"],
    "nematodo del nudo": ["nematodo_nudo", "nematodo_banano"], "tuta absoluta": ["tuta_absoluta"], "barrenador del tallo": ["barrenador_tallo"],
}
# Se retiran (no son plagas de campo del cultivo o estaban mal asignadas): "Gorgojo", "Gorgojo del grano" (plagas de almacén),
# "Barrenador del tronco" en papa y nogal.

def nombres_viejos(clave, viejos):
    """Nombres anteriores de las plagas de un cultivo (en la PWA y en AgroSat), por clave de biblioteca."""
    base = clave.replace("_est", "").replace("_prod", "")
    out = {}
    for fuente in viejos:
        for k, v in fuente.items():
            if k == "metadata" or not isinstance(v, dict): continue
            kb = k.replace("_est", "").replace("_prod", "")
            if kb != base: continue
            for d in v.get("diseases") or []:
                for lk in ALIAS.get(norm(d.get("name")), []):
                    out.setdefault(lk, set()).add(d["name"])
    return out

def enfermedad(clave_lib, fase, viejos_por_clave):
    e = PLAGAS[clave_lib]
    d = {"id": clave_lib, "name": e["name"], "cientifico": e["cientifico"], "tipo": e["tipo"], "organo": e["organo"], "phase": fase}
    for campo, par in (("T", ("Tmin", "Tmax")), ("Rh", ("Rhmin", "Rhmax")), ("Ms", ("Msmin", "Msmax"))):
        if e[campo] is not None:
            d[par[0]], d[par[1]] = e[campo]
    d["sintomas"] = e["sintomas"]; d["manejo"] = e["manejo"]
    if e["photo"]: d["photo"] = e["photo"]
    alias = sorted(n for n in viejos_por_clave.get(clave_lib, set()) if n != e["name"])
    if alias: d["aliases"] = alias
    return d

# ------------------------------------------------------------------------------------------------ planes
def ordenar_dias(lineas):
    def k(l):
        m = re.match(r"^(-?\d+)", str(l["day"]))
        if m: return (0, int(m.group(1)))
        mes = str(l["day"]).split("~")[0]
        if mes in MESES: return (0, MESES.index(mes))
        return (1, 0)
    return sorted(lineas, key=k)

def armar(secciones):
    plan = []
    for titulo, lineas in secciones:
        if lineas:
            plan.append(N(titulo)); plan.extend(ordenar_dias(lineas))
    return plan

def extras(c, campo="extra"):
    out = {k: [] for k in "prfmcs"}
    for e in c.get(campo, []):
        t, dia, acc, det = e[0], e[1], e[2], e[3]
        dos = e[4] if len(e) > 4 else ""
        out[t].append(P(t, dia, acc, det, dos))
    return out

def sanidad(c, ventana):
    ls = [P("p", ventana(f), "Monitoreo: " + PLAGAS[k]["name"], "Órgano a revisar: " + PLAGAS[k]["organo"].lower() + ". Síntomas y umbral en la ficha de plagas") for k, f in c["plagas"]]
    ls.append(P("p", "", "Manejo integrado", "Aplicar solo productos registrados para el cultivo, rotar modos de acción, respetar intervalos de seguridad y registrar cada aplicación"))
    return ls

def plan_anual(c):
    et = c["etapas"]; ini, des, mid, fin = et; tot = sum(et)
    a, b, cc = ini, ini + des, ini + des + mid
    raiz, p = c["raiz"], c["p"]
    r_ini = min(raiz, 0.25)
    umbral = "Regar al agotarse ~%d %% del agua aprovechable (umbral del sensor de humedad)" % round(p * 100)
    trasp = c["siembra"] in ("trasplante", "plantacion")
    x = extras(c)

    prep = [P("p", "-60~-45", "Análisis de suelo y agua", "pH, salinidad, materia orgánica y nutrientes: base para ajustar la fertilización"),
            P("p", "-45~-30", "Barbecho o subsoleo", "Romper la capa compactada a 30–40 cm e incorporar residuos"),
            P("p", "-30~-15", "Rastreo y nivelación", "Dos pases cruzados; nivelar para que el riego sea uniforme"),
            P("p", "-15~-5", "Surcado o formación de camas", c.get("densidad", ""))]
    if c["siembra"] == "trasplante":
        prep.append(P("p", "-45~-35", "Siembra del almácigo", "En charola o semillero protegido con malla antiinsectos; la plántula está lista en 30–45 días"))
        prep.append(P("p", "-7~-1", "Endurecimiento de la plántula", "Reducir riego y sombra la semana previa al trasplante"))

    siembra = [P("s", "0", {"trasplante": "Trasplante", "plantacion": "Plantación"}.get(c["siembra"], "Siembra"), c.get("densidad", ""))]

    if c.get("riego_txt"):
        riegos = [P("r", "-3~0", "Riego de preparación (fangueo)", c["riego_txt"], "80~100"),
                  P("r", "1~%d" % a, "Riegos de establecimiento", "Láminas ligeras hasta el macollamiento", "20~30"),
                  P("r", "%d~%d" % (a, cc), "Lámina de inundación", c["riego_txt"], "50~80"),
                  P("r", "%d~%d" % (cc, tot - 15), "Drenaje previo a la cosecha", "Retirar el agua 15 días antes de cosechar", "0~0")]
    else:
        riegos = []
        if trasp:
            riegos.append(P("r", "0~0", "Riego de trasplante" if c["siembra"] == "trasplante" else "Riego de plantación", "Riego de asiento inmediato", lamina(r_ini, 1.0, 1.0, 15, 40)))
        else:
            riegos.append(P("r", "-5~-1", "Riego de presiembra", "Humedecer el perfil de raíz antes de sembrar", lamina(raiz, 0.5, 1.0, 30, 120)))
        riegos += [P("r", "1~%d" % a, "Riegos de establecimiento", "Ligeros y frecuentes: mantener húmedos los primeros 20 cm. " + umbral, lamina(r_ini, p, 1.0, 10, 40)),
                   P("r", "%d~%d" % (a, b), "Riegos de desarrollo vegetativo", "La raíz crece: espaciar riegos y aumentar la lámina. " + umbral, lamina((r_ini + raiz) / 2, p)),
                   P("r", "%d~%d" % (b, cc), "Riegos en etapa crítica", "Floración y formación de cosecha: máximo consumo (Kc máximo); no dejar bajar del umbral. " + umbral, lamina(raiz, p)),
                   P("r", "%d~%d" % (cc, max(cc, tot - 10)), "Riegos de maduración", "Reducir la lámina y suspender ~10 días antes de cosechar", lamina(raiz, p, 0.6))]
    riegos += x["r"]

    fert = []
    n, p2, k2 = c["npk"]
    if (n or p2 or k2) and c.get("npk_generico", True):
        splits = c.get("npk_splits") or [(0, 0.3, 1.0, 0.6), ("des", 0.4, 0, 0), ("pre", 0.3, 0, 0.4)]
        nombres = {0: ("-3~0", "Fertilización de fondo", "Incorporar en banda junto a la semilla o en la cama"),
                   "des": ("%d~%d" % (a, a + 10), "Primera fertilización de cobertera", "Al inicio del desarrollo vegetativo, en banda y con riego"),
                   "pre": ("%d~%d" % (max(a, b - 10), b), "Segunda fertilización de cobertera", "Antes de la floración; en fertirriego se reparte semanalmente")}
        for w, fn, fp, fk in splits:
            if w in nombres: dia, acc, det = nombres[w]
            else: dia, acc, det = "%s~%d" % (w, int(w) + 5), "Fertilización", ""
            d = dosis_npk(n * fn, p2 * fp, k2 * fk)
            if d: fert.append(P("f", dia, acc, det, d))
    fert += x["f"]

    mal = []
    if trasp:
        mal.append(P("m", "-10~-5", "Control de malezas antes de " + ("trasplantar" if c["siembra"] == "trasplante" else "plantar"), "Falsa siembra: regar, dejar nacer la maleza y eliminarla"))
    else:
        mal.append(P("m", "0~3", "Herbicida preemergente", "Producto registrado para el cultivo, con el suelo húmedo"))
    mal += [P("m", "%d~%d" % (a, a + des // 2), "Escarda o cultivo mecánico", "Eliminar malezas en la hilera mientras son pequeñas"),
            P("m", "%d~%d" % (a + des // 2, b), "Segunda escarda", "Antes de que el cultivo cierre el surco")]
    mal += x["m"]

    cosecha = [P("c", "%d~%d" % (tot - 10, tot + 5), "Cosecha", c.get("cosecha_txt", "Cuando el cultivo alcance la madurez comercial"))] + x["c"]

    return armar([("Preparación del Suelo", prep), ("Siembra", siembra), ("Riegos", riegos), ("Fertilización", fert),
                  ("Tratamiento de Malezas", mal), ("Labores de Cultivo", x["p"]),
                  ("Tratamiento de Plagas", sanidad(c, lambda f: ventana_dias(f, et))), ("Cosecha", cosecha)])

def plan_frutal_est(c):
    anios = c["anios_prod"]; fin = anios * 365
    raiz = max(0.4, round(c["raiz"] * 0.6, 1)); p = c["p"]
    n, p2, k2 = c["npk"]
    prep = [P("p", "-90~-60", "Análisis de suelo y agua", "pH, salinidad, caliza activa y nutrientes; elegir portainjerto según el resultado"),
            P("p", "-60~-45", "Subsoleo cruzado", "A 60–80 cm para que la raíz explore el perfil"),
            P("p", "-30~-15", "Trazo y apertura de cepas", c.get("densidad", "")),
            P("p", "-15~-5", "Enmiendas en la cepa", "Materia orgánica bien descompuesta y yeso o azufre según el análisis")]
    prep += [P(*v) for v in c.get("vivero", [])]
    det = c.get("densidad", "")
    if c.get("horas_frio"): det += ". Elegir variedades adaptadas a la zona (" + c["horas_frio"] + ")"
    siembra = [P("s", "0", "Plantación", det)]
    riegos = [P("r", "0~0", "Riego de plantación", "Riego pesado de asiento para eliminar bolsas de aire", lamina(0.4, 1.0, 1.0, 20, 60)),
              P("r", "1~365", "Riegos del primer año", "Frecuentes y ligeros en el cajete; regar al agotarse ~%d %% del agua aprovechable (sensor de humedad)" % round(p * 100), lamina(0.3, p, 1.0, 10, 40)),
              P("r", "365~730", "Riegos del segundo año", "Ampliar el área de mojado al crecer la copa", lamina(raiz * 0.8, p, 1.0, 15, 60))]
    if anios > 2:
        riegos.append(P("r", "730~%d" % fin, "Riegos hasta la primera cosecha", "Programar con el sensor y la ETc", lamina(raiz, p, 1.0, 20, 80)))
    fert = [P("f", "30~60", "Primera fertilización", "Fraccionada en 3–4 aplicaciones en el cajete, sin tocar el tronco", dosis_npk(n * 0.2, p2 * 0.3, k2 * 0.2)),
            P("f", "365~425", "Fertilización del segundo año", "En la zona de goteo de la copa", dosis_npk(n * 0.4, p2 * 0.5, k2 * 0.4))]
    if anios > 2:
        fert.append(P("f", "730~790", "Fertilización del tercer año", "Ajustar con análisis foliar", dosis_npk(n * 0.6, p2 * 0.6, k2 * 0.6)))
    mal = [P("m", "30~%d" % fin, "Control de malezas en el cajete", "Mantener limpio 1 m alrededor del árbol; acolchado o cubierta vegetal entre hileras")]
    lab = [P("p", "0~30", "Tutoreo y protección de la planta", "Tutor, protección del tronco contra quemadura de sol (pintura blanca en clima seco) y contra roedores"),
           P("p", "180~270", "Poda de formación (año 1)", "En el primer reposo: definir la estructura: eje central o vaso según el sistema"),
           P("p", "545~635", "Poda de formación (año 2)", "Completar la estructura y eliminar chupones")]
    x = extras(c)
    lab += x["p"]
    def ventana(f):
        fs = fases_de(f)
        if set(fs) & {"flor", "fruto", "madur"}: return "%d~%d" % ((anios - 1) * 365, fin)
        return "0~%d" % fin
    cosecha = [P("c", "%d~%d" % ((anios - 1) * 365 + 180, fin + 90), "Primera cosecha", "A partir del año %d; en adelante usar la ficha de producción" % anios)]
    return armar([("Preparación del Suelo", prep), ("Plantación", siembra), ("Riegos", riegos), ("Fertilización", fert),
                  ("Tratamiento de Malezas", mal), ("Labores de Cultivo", lab), ("Tratamiento de Plagas", sanidad(c, ventana)), ("Cosecha", cosecha)])

def plan_frutal_prod(c):
    m = c["meses"]; raiz, p = c["raiz"], c["p"]; n, p2, k2 = c["npk"]
    um = "Regar al agotarse ~%d %% del agua aprovechable (sensor de humedad)" % round(p * 100)
    lab = [P("p", m["reposo"], "Reposo", ("Acumulación de " + c["horas_frio"] + "; " if c.get("horas_frio") else "") + "revisar la estructura y la sanidad de la madera"),
           P("p", m["poda"], "Poda de fructificación y sanitaria", "Eliminar madera seca, enferma y chupones; desinfectar herramientas")]
    riegos = [P("r", m["brotacion"], "Riegos de brotación", "Despertar el árbol con el perfil húmedo. " + um, lamina(raiz, p, 0.8, 30, 120)),
              P("r", m["floracion"], "Riegos de floración y cuajado", "Etapa crítica: el estrés provoca caída de flor y fruto. " + um, lamina(raiz, p, 1.0, 30, 120)),
              P("r", m["fructificacion"], "Riegos de crecimiento del fruto", "Máximo consumo (Kc máximo). " + um, lamina(raiz, p, 1.0, 30, 120)),
              P("r", m["cosecha"], "Riegos de maduración y cosecha", "Moderar para mejorar calidad; no suspender del todo", lamina(raiz, p, 0.7, 25, 100)),
              P("r", m["postcosecha"], "Riego de postcosecha", "Recupera reservas para la próxima temporada", lamina(raiz, p, 0.8, 25, 100)),
              P("r", m["reposo"], "Riego de auxilio en reposo", "Uno o dos riegos para que la raíz no se deshidrate (y antes de heladas fuertes)", lamina(raiz, p, 0.5, 20, 80))]
    fert = [P("f", m["brotacion"], "Fertilización de brotación", "En la zona de goteo o por fertirriego", dosis_npk(n * 0.4, p2 * 0.5, k2 * 0.2)),
            P("f", m["floracion"], "Fertilización de floración y cuajado", "Incluir boro y calcio foliar según análisis", dosis_npk(n * 0.3, 0, k2 * 0.3)),
            P("f", m["fructificacion"], "Fertilización de crecimiento del fruto", "Predominio de potasio", dosis_npk(n * 0.15, 0, k2 * 0.5)),
            P("f", m["postcosecha"], "Fertilización de postcosecha", "Reservas para la siguiente floración", dosis_npk(n * 0.15, p2 * 0.5, 0))]
    mal = [P("m", m["brotacion"].split("~")[0] + "~" + m["fructificacion"].split("~")[1], "Control de malezas en la hilera", "Chapeo o herbicida dirigido; cubierta vegetal segada entre hileras")]
    x = extras(c, "extra_prod")
    lab += x["p"]
    cosecha = [P("c", m["cosecha"], "Cosecha", "Por madurez comercial; registrar el rendimiento por lote")] + x["c"]
    return armar([("Manejo Anual", lab), ("Riegos", riegos + x["r"]), ("Fertilización", fert + x["f"]), ("Tratamiento de Malezas", mal + x["m"]),
                  ("Tratamiento de Plagas", sanidad(c, lambda f: ventana_meses(f, m))), ("Cosecha", cosecha)])

def plan_alfalfa(c):
    raiz, p = c["raiz"], c["p"]
    prep = [P("p", "-60~-45", "Análisis de suelo y agua", "pH ideal 6.5–7.5; la alfalfa no tolera acidez ni encharcamiento"),
            P("p", "-45~-30", "Barbecho o subsoleo", ""), P("p", "-30~-15", "Rastreo y nivelación láser", "Indispensable para riego por gravedad uniforme"),
            P("p", "-10~-5", "Cama de siembra firme y mullida", "")]
    siembra = [P("s", "0", "Siembra", c["densidad"])]
    riegos = [P("r", "1~30", "Riegos de establecimiento", "Ligeros y frecuentes hasta que la planta tenga 3–4 hojas trifoliadas", "20~30"),
              P("r", "30~60", "Riegos antes del primer corte", "", lamina(0.6, p)),
              P("r", "60~330", "Riegos entre cortes", "Un riego 3–5 días después de cada corte y otro a mitad del rebrote; no regar 5–7 días antes de cortar", lamina(raiz, p, 1.0, 40, 120)),
              P("r", "330~365", "Riego de auxilio invernal", "Durante el reposo, solo si el suelo se seca", lamina(raiz, p, 0.5))]
    fert = [P("f", "-5~0", "Fertilización de fondo", "Fósforo y potasio según análisis; nitrógeno solo de arranque. Semilla inoculada con Rhizobium", dosis_npk(*c["npk"])),
            P("f", "365~395", "Fertilización de mantenimiento (cada año)", "Fósforo y potasio en el reposo o tras el primer corte", dosis_npk(0, 80, 80))]
    mal = [P("m", "20~45", "Control de malezas en establecimiento", "Herbicida posemergente registrado o corte de limpieza")]
    cortes = [P("c", "60~75", "Primer corte", "Con 10 % de floración o rebrote basal de 3–5 cm")] + \
             [P("c", "%d~%d" % (60 + 30 * i, 75 + 30 * i), "Corte %d" % (i + 1), "Cada 28–35 días en verano; 40–45 en primavera y otoño") for i in range(1, 8)]
    lab = [P("p", "", "Reposo invernal", "En diciembre-febrero no se corta: la planta guarda reservas en la raíz"),
           P("p", "", "Vida útil", "Renovar la pradera a los 3–4 años o cuando haya menos de 30 plantas/m²")]
    return armar([("Preparación del Suelo", prep), ("Siembra", siembra), ("Riegos", riegos), ("Fertilización", fert), ("Tratamiento de Malezas", mal),
                  ("Labores de Cultivo", lab), ("Tratamiento de Plagas", sanidad(c, lambda f: ventana_dias(f, c["etapas"]))), ("Cosecha", cortes)])

def plan_pradera(c):
    prep = [P("p", "-60~-30", "Preparación del terreno", "Barbecho y rastreo; en agostadero, rodillo aereador o surcado en contorno para captar lluvia"),
            P("p", "-15~-5", "Cama de siembra", "Fina y firme: la semilla es muy pequeña")]
    siembra = [P("s", "0", "Siembra", c["densidad"] + ". Sembrar al inicio de las lluvias o con riego, a 0.5–1 cm de profundidad")]
    riegos = [P("r", "1~30", "Riegos de establecimiento", "Ligeros y frecuentes hasta el amacollamiento", "15~25"),
              P("r", "30~120", "Riegos de desarrollo", "", lamina(0.6, c["p"])),
              P("r", "120~365", "Riegos de producción", "Después de cada pastoreo o corte", lamina(c["raiz"], c["p"], 1.0, 30, 100))]
    fert = [P("f", "30~40", "Fertilización de establecimiento", "", dosis_npk(40, 40, 0)),
            P("f", "120~365", "Fertilización después de cada corte o pastoreo", "Nitrógeno en 2–3 partes durante la temporada de crecimiento", dosis_npk(60, 0, 0))]
    mal = [P("m", "30~60", "Control de malezas de hoja ancha", "Herbicida selectivo para gramíneas o chapeo")]
    lab = [P("p", "90~120", "Primer pastoreo ligero", "Cuando el zacate tenga 25–30 cm y esté bien enraizado"),
           P("p", "120~365", "Pastoreo rotacional", "Dejar 10–15 cm de altura residual y 25–35 días de descanso entre pastoreos"),
           P("p", "", "Carga animal ajustada", "Ajustar la carga a la producción de forraje del año (seguir el NDVI de la pradera)")]
    cosecha = [P("c", "120~365", "Corte para heno o ensilado", "Al inicio de la floración, cada 30–45 días en temporada de crecimiento")]
    return armar([("Preparación del Suelo", prep), ("Siembra", siembra), ("Riegos", riegos), ("Fertilización", fert), ("Tratamiento de Malezas", mal),
                  ("Labores de Cultivo", lab), ("Tratamiento de Plagas", sanidad(c, lambda f: ventana_dias(f, c["etapas"]))), ("Cosecha", cosecha)])

def plan_agave(c):
    prep = [P("p", "-90~-60", "Análisis de suelo", ""), P("p", "-60~-30", "Barbecho y rastreo", "En laderas, curvas de nivel para evitar erosión"),
            P("p", "-30~-15", "Trazo y surcado", c["densidad"]),
            P("p", "-15~-1", "Selección y desinfección de hijuelos", "Hijuelos sanos de 1–3 kg; curar las heridas al sol 1–2 semanas")]
    siembra = [P("s", "0", "Plantación", "Al inicio de las lluvias")]
    riegos = [P("r", "0~60", "Riegos de auxilio del establecimiento", "Solo si no llueve tras la plantación", "15~25"),
              P("r", "60~730", "Riegos de auxilio (años 1 y 2)", "En sequía prolongada; el agave tolera bien la falta de agua pero crece menos", "20~30")]
    n, p2, k2 = c["npk"]
    fert = [P("f", "%d~%d" % (365 * i + 60, 365 * i + 90), "Fertilización del año %d" % (i + 1), "En banda a 20 cm de la planta, con humedad", dosis_npk(n, p2, k2)) for i in range(4)]
    mal = [P("m", "60~2190", "Chaponeo o control de malezas", "2–3 por año durante las lluvias")]
    lab = [P("p", "1095~2190", "Barbeo de escobeta", "Cortar la punta de las pencas para estimular la piña"),
           P("p", "1825~2555", "Desquiote", "Cortar el quiote (escapo floral) en cuanto aparece para concentrar azúcares en la piña")]
    cosecha = [P("c", "2190~2920", "Jima", "Entre los 6 y 8 años, con la piña madura (azúcares altos)")]
    return armar([("Preparación del Suelo", prep), ("Plantación", siembra), ("Riegos", riegos), ("Fertilización", fert), ("Tratamiento de Malezas", mal),
                  ("Labores de Cultivo", lab), ("Tratamiento de Plagas", sanidad(c, lambda f: "0~2920")), ("Cosecha", cosecha)])

def plan_forestal(c):
    k = c["clave"]
    prep = [P("p", "-90~-60", "Diagnóstico del sitio", "Suelo, pendiente, exposición y especie adecuada a la zona"),
            P("p", "-60~-15", "Preparación del sitio", "Cepas de 40x40 cm o zanja-bordo en curvas de nivel para captar agua de lluvia")]
    siembra = [P("s", "0", "Plantación", c["densidad"] + ". Al inicio de las lluvias; cuello de la raíz a ras de suelo")]
    riegos = [P("r", "0~0", "Riego de plantación", "Unos 15–20 L por planta en el cajete", "10~15"),
              P("r", "1~365", "Riegos de auxilio del primer año", "Solo si no llueve 15–20 días seguidos", "10~15"),
              P("r", "365~730", "Riegos de auxilio del segundo año", "En sequía", "10~20")]
    mal = [P("m", "30~1095", "Limpieza de cajetes", "Quitar la competencia en 1 m alrededor de la planta 2 veces al año")]
    lab = [P("p", "", "Protección contra ganado e incendios", "Cercado y brechas cortafuego antes de la temporada seca"),
           P("p", "365~395", "Reposición de planta muerta", "Replantar las fallas en las siguientes lluvias")]
    if k == "pino":
        lab += [P("p", "1825~3650", "Poda de levante", "Retirar ramas bajas hasta 1/3 de la altura"), P("p", "3650~5475", "Primer aclareo", "Dejar los mejores árboles (40–50 %)")]
        cosecha = [P("c", "9125~12775", "Aprovechamiento", "Turno de 25–35 años, con programa de manejo autorizado")]
    elif k == "roble":
        lab += [P("p", "1825~3650", "Poda de formación", ""), P("p", "5475~7300", "Aclareo", "")]
        cosecha = [P("c", "10950~18250", "Aprovechamiento", "Leña, carbón o madera con programa de manejo autorizado; bellota para fauna y ganado")]
    else:
        lab += [P("p", "730~1825", "Poda de formación", "Un fuste principal para leña y sombra")]
        cosecha = [P("c", "1460~1825", "Primera cosecha de vaina", "Junio a agosto; la vaina madura es forraje y harina. Después, cada año")]
    return armar([("Preparación del Suelo", prep), ("Plantación", siembra), ("Riegos", riegos), ("Tratamiento de Malezas", mal),
                  ("Labores de Cultivo", lab), ("Tratamiento de Plagas", sanidad(c, lambda f: "0~3650")), ("Cosecha", cosecha)])

ESPECIALES = {"alfalfa": plan_alfalfa, "pradera": plan_pradera, "agave": plan_agave, "forestal": plan_forestal}

# ------------------------------------------------------------------------------------------------ ensamblado
def ficha(c, clave, variante, plan, agro, viejos, kc_base, raiz, cal, detail, etapas=None):
    a = agro.get(clave) or {}
    perfil = PERFILES[c["perfil"]]
    vpc = nombres_viejos(clave, viejos)
    if a.get("Kc"): kc = a["Kc"]; kc_basis = a.get("KcBasis")
    else:
        kc = kc4(kc_base); kc_basis = "FAO-56, tabla 12" + (" (" + c.get("kc_nota") + ")" if c.get("kc_nota") else "") + ". Emergencia = Kc inicial; vegetativo = promedio de inicial y medio; producción = Kc medio; madurez = Kc final."
    out = {"culture": c["culture"], "detail": detail}
    if variante: out["variante"] = variante
    out.update({"grupo": c["grupo"]})
    if c.get("subgrupo"): out["subgrupo"] = c["subgrupo"]
    out.update({"cientifico": c["cientifico"], "familia": c["familia"], "ciclo": c.get("ciclo", PER_DEF(c)), "siembra": c.get("siembra", "plantacion"),
                "owner": "DTA-Agrícola", "price": "0.00",
                "calendar": {"north_hemisphere": cal[0], "south_hemisphere": cal[1]}})
    if etapas:
        out["etapas"] = {"inicial": etapas[0], "desarrollo": etapas[1], "media": etapas[2], "final": etapas[3], "total": sum(etapas)}
    out.update({"Kc": kc, "KcBasis": kc_basis,
                "rootDepth": a.get("rootDepth", raiz), "p": a.get("p", c["p"]),
                "waterBasis": a.get("waterBasis") or "FAO-56, tabla 22 (profundidad de raíz y fracción p). Con sensor, el umbral de riego lo marca la medición directa.",
                "indices": a.get("indices") or {k: perfil[k] for k in ("NDVI", "EVI", "NDRE", "CHL_RED_EDGE", "MOISTURE_INDEX")},
                "biomass": c.get("biomass") or a.get("biomass", "media"),
                "indicesBasis": a.get("indicesBasis") or "Rangos del perfil satelital del grupo (Sentinel-2); validar con la historia de la parcela."})
    sat = {"perfil": c["perfil"], "cobertura": perfil["cobertura"], "ndviPico": out["indices"]["NDVI"]}
    if etapas: sat["diasAlPico"] = etapas[0] + etapas[1]
    if NOTA_PERFIL.get(c["perfil"]): sat["nota"] = NOTA_PERFIL[c["perfil"]]
    out["satelite"] = sat
    t = c["temp"]
    out["temperaturas"] = {"base": t[0], "optima": [t[1], t[2]], "maxima": t[3]}
    if c.get("horas_frio"): out["horasFrio"] = c["horas_frio"]
    out["nutricion"] = {"N": c["npk"][0], "P2O5": c["npk"][1], "K2O": c["npk"][2], "rendimiento": c.get("rend", ""),
                        "nota": "kg/ha " + ("por año" if variante == "produccion" else "por ciclo") + " para el rendimiento de referencia; ajustar con análisis de suelo y foliar."}
    if c.get("densidad"): out["densidad"] = c["densidad"]
    out["diseases"] = [enfermedad(k, f, vpc) for k, f in c["plagas"]]
    out["plan"] = plan
    out["revision"] = {"version": VERSION, "fecha": FECHA, "fuentes": "FAO-56 (Kc, etapas, raíz, p); guías técnicas INIFAP y SENASICA; fichas DTA (carpeta Drive de cultivos)"}
    return out

def PER_DEF(c):
    return "perenne"

def generar(agro, viejos):
    bd = {}
    for c in CULTIVOS:
        if c.get("meses"):  # frutal con variantes
            ke = c.get("clave_est", c["clave"] + "_est"); kp = c.get("clave_prod", c["clave"] + "_prod")
            kcb = c.get("kc") or FAO_KC.get(c["clave"])
            kce = [round(v * 0.7, 2) for v in kcb] if kcb else None
            if kce is None and not (agro.get(ke) or {}).get("Kc"): raise SystemExit("sin Kc: " + ke)
            if kcb is None and not (agro.get(kp) or {}).get("Kc"): raise SystemExit("sin Kc: " + kp)
            base = dict(c, ciclo="perenne", siembra="plantacion")
            bd[ke] = ficha(base, ke, "establecimiento", plan_frutal_est(base), agro, viejos, kce, max(0.4, round(c["raiz"] * 0.6, 1)), c["cal"],
                           "Establecimiento" + (" · " + c["detalle_txt"] if c.get("detalle_txt") else ""))
            bd[kp] = ficha(base, kp, "produccion", plan_frutal_prod(base), agro, viejos, kcb, c["raiz"], c.get("cal_prod", c["cal"]),
                           "Producción (perenne)" + (" · " + c["detalle_txt"] if c.get("detalle_txt") else ""))
        else:
            k = c["clave"]
            kc = c.get("kc") or FAO_KC.get(k)
            if not kc and not (agro.get(k) or {}).get("Kc"): raise SystemExit("sin Kc: " + k)
            plan = ESPECIALES[c["plan_especial"]](c) if c.get("plan_especial") else plan_anual(c)
            bd[k] = ficha(c, k, c.get("variante"), plan, agro, viejos, kc, c["raiz"], c["cal"], c.get("detail", ""), c.get("etapas"))
    return bd

def metadata(bd):
    grupos = {}
    for k, v in bd.items(): grupos.setdefault(v["grupo"], []).append(k)
    return {
        "version": VERSION, "schemaVersion": 3, "last_updated": FECHA,
        "author": "DTA-Agrícola - Equipo de Especialistas Agrónomos",
        "description": "BD unificada de cultivos (PWA DTA-Agrícola + AgroSat): fichas técnicas, plagas y enfermedades con síntomas y manejo, coeficientes de cultivo e índices satelitales.",
        "notes": [
            "Compatible con v2.3: se conservan las claves y los campos anteriores (culture, detail, diseases, plan, price, owner, calendar, Kc, indices, rootDepth, p).",
            "Las variantes de un mismo cultivo comparten 'culture' y se distinguen por 'variante' ('establecimiento', 'produccion', 'trasplante'...). Sufijo _est = establecimiento; _prod = perenne en producción.",
            "T = temperatura del aire (°C), Rh = humedad relativa (%), Ms = humedad del suelo (%). Son las condiciones FAVORABLES a la plaga. Si una variable no condiciona el riesgo se omite (la alerta no la exige).",
            "El nombre de una plaga no lleva . # $ / [ ] porque es la clave de la alerta en el sensor (Firebase). El nombre científico va en 'cientifico'.",
            "'aliases' guarda los nombres anteriores de una plaga para que las alertas ya activadas sigan funcionando.",
            "Plan: 'day' = días desde la siembra o plantación ('a~b' = margen de aplicación) o meses ('Marzo~Abril') en perennes en producción; 'dose' de un riego = lámina por riego en mm.",
            "'etapas' = duración (días) de las etapas FAO-56: inicial, desarrollo, media y final.",
            "'satelite' = perfil para interpretar Sentinel-2 (NDVI pico esperado, días al pico, tipo de cobertura).",
            "'temperaturas.base' sirve para grados-día; 'nutricion' son kg/ha de referencia; ajustar con análisis.",
            "Fuente editable: datos/cultivos/fuente (plagas.py, cultivos.py). No editar este JSON a mano: regenerar con generar.py.",
        ],
        "tiposPlan": TIPOS_PLAN,
        "grupos": {g: sorted(v) for g, v in sorted(grupos.items())},
    }

# ------------------------------------------------------------------------------------------------ validación
PROHIBIDOS = re.compile(r"[.#$/\[\]]")
DIA = re.compile(r"^(-?\d+)(~(-?\d+))?$")

def validar(bd):
    err = []
    nombres = {}
    for k, v in bd.items():
        if k == "metadata": continue
        e = lambda m: err.append("%s: %s" % (k, m))
        if not re.match(r"^[a-z0-9_]+$", k): e("clave inválida")
        if not v.get("culture"): e("sin culture")
        nombres.setdefault(v["culture"], []).append(k)
        for kk in ("EMERGENCIA", "VEGETATIVO", "PRODUCCION", "MADUREZ"):
            x = v["Kc"].get(kk)
            if not isinstance(x, (int, float)) or not 0.1 <= x <= 1.4: e("Kc %s fuera de rango: %s" % (kk, x))
        if not 0.1 <= v["rootDepth"] <= 4: e("rootDepth")
        if not 0.1 <= v["p"] <= 0.9: e("p")
        for ik, (lo, hi) in v["indices"].items():
            if lo >= hi: e("índice %s" % ik)
        vistos = set()
        if not v["diseases"]: e("sin plagas")
        for d in v["diseases"]:
            if PROHIBIDOS.search(d["name"]): e("nombre de plaga con carácter prohibido: " + d["name"])
            if d["name"] in vistos: e("plaga repetida: " + d["name"])
            vistos.add(d["name"])
            if not d.get("sintomas"): e("plaga sin síntomas: " + d["name"])
            for a, b, lo, hi in (("Tmin", "Tmax", -15, 50), ("Rhmin", "Rhmax", 0, 100), ("Msmin", "Msmax", 0, 100)):
                if (a in d) != (b in d): e("%s sin %s" % (a, b))
                if a in d and not (lo <= d[a] < d[b] <= hi): e("%s/%s inválidos en %s: %s~%s" % (a, b, d["name"], d[a], d[b]))
            if not any(x in d for x in ("Tmin", "Rhmin", "Msmin")): pass  # alerta solo informativa (virus, Pierce...)
        tipos = [p["type"] for p in v["plan"]]
        for p in v["plan"]:
            if p["type"] not in TIPOS_PLAN: e("tipo de plan: %s" % p["type"])
            dia = str(p["day"])
            if p["type"] == "n" or dia == "": continue
            m = DIA.match(dia)
            if m:
                if m.group(3) is not None and int(m.group(1)) > int(m.group(3)): e("rango de días invertido: %s (%s)" % (dia, p["action"]))
            else:
                ms = dia.split("~")
                if not all(x in MESES for x in ms): e("día no reconocido: %s (%s)" % (dia, p["action"]))
            if p["type"] == "r" and not re.match(r"^\d+(~\d+)?$", p["dose"]): e("dosis de riego no numérica: %s" % p["dose"])
        if v.get("variante") != "produccion" and v["ciclo"] == "anual":
            if "s" not in tipos or "c" not in tipos: e("plan anual sin siembra o cosecha")
    for nom, ks in nombres.items():
        if len(ks) > 1:
            vs = [bd[k].get("variante") for k in ks]
            if None in vs or len(set(vs)) != len(vs): err.append("cultivo %s repetido sin variantes distintas: %s" % (nom, ks))
    return err

if __name__ == "__main__":
    agro = json.load(open(sys.argv[1], encoding="utf-8"))
    pwa = json.load(open(sys.argv[2], encoding="utf-8"))
    bd = generar(agro, [pwa, agro])
    errores = validar(bd)
    if errores:
        print("\n".join(errores)); sys.exit(1)
    salida = {"metadata": metadata(bd)}
    salida.update(dict(sorted(bd.items())))
    json.dump(salida, open(sys.argv[3], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("OK", len(bd), "cultivos ->", sys.argv[3])
