<?php
declare(strict_types=1);

/*
 * estaciones.php — datos de las estaciones meteorológicas locales (UNIFRUT REM).
 * Uso: estaciones.php?fi=aaaa-mm-dd&ff=aaaa-mm-dd&tp=Hora&re=<REGION>&es=<id>
 * Responde una lista JSON con un renglón por día:
 *   [{ estacion, fecha, tmax, htmax, tmin, htmin, tprom, hmax, hmin, vprom, vmax, vdir, rad, pret, eto }]
 *   (htmax/htmin = hora de la máxima/mínima; vprom/vmax en km/h; vdir = dirección del viento máximo; rad en kW/m²)
 *
 * Correcciones 2026-11-21:
 *  - Se quitan los renglones de resumen ("Promedio / Totales", "Maximo", "Minimo") siempre. Antes solo si había
 *    más de 3 renglones: sin datos se devolvían esos tres con tprom "0.00", que parecían 0 °C.
 *  - Nombres de estación en UTF-8 (antes "Ã“scar Soto Maynez").
 *  - Parámetros obligatorios y validados (antes, sin parámetros, devolvía un rango fijo de marzo de CUAUHTEMOC).
 *  - Si UNIFRUT no responde: HTTP 502 y [] (antes error fatal al leer una respuesta vacía); tiempos máximos en cURL.
 */

header("Content-Type: application/json; charset=utf-8");

// REQ-182 (PWA3): la app consulta este archivo desde el navegador (estaciones meteorológicas en el mapa). Son datos
// públicos de solo lectura, así que se permite cualquier origen (la app corre en web.app, vistas previas, la red local...).
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, OPTIONS");
if (($_SERVER["REQUEST_METHOD"] ?? "GET") === "OPTIONS") {
    http_response_code(204);
    exit;
}

function responder(int $codigo, $datos): void {
    http_response_code($codigo);
    echo json_encode($datos, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    exit;
}

function fechaValida($v): bool {
    if (!is_string($v) || preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m) !== 1) return false;
    return checkdate((int)$m[2], (int)$m[3], (int)$m[1]);
}

$fi = $_GET["fi"] ?? null;
$ff = $_GET["ff"] ?? null;
$tp = $_GET["tp"] ?? null;
$re = $_GET["re"] ?? null;
$es = $_GET["es"] ?? null;

if (!fechaValida($fi) || !fechaValida($ff) || $fi > $ff) {
    responder(400, ["error" => "fi y ff son obligatorios con formato aaaa-mm-dd (fi <= ff)"]);
}
foreach (["tp" => $tp, "re" => $re, "es" => $es] as $nombre => $valor) {
    if (!is_string($valor) || $valor === "" || preg_match('/[|\r\n]/', $valor)) {
        responder(400, ["error" => "Falta o no es válido el parámetro '$nombre'"]);
    }
}

// Correccion 2026-12-21: getReport.php de UNIFRUT devuelve la tabla vacia si fi y ff son de anios distintos (p. ej.
// 2025-12-31 a 2026-01-01): se pide un tramo por anio y se juntan.
function pedirReporte(string $fi, string $ff, string $re, string $tp, string $es): ?string {
    $ch = curl_init("https://www.unifrut.com.mx/rem/includes/getReport.php");
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_POSTFIELDS     => ["info" => "$fi|$ff|$re|$tp|$es"],
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_TIMEOUT        => 20,
    ]);
    $response = curl_exec($ch);
    $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $error = curl_error($ch);
    curl_close($ch);
    if ($response === false || $response === "" || $httpCode < 200 || $httpCode >= 300) {
        error_log("estaciones.php: UNIFRUT no respondió ($httpCode) $error");
        return null;
    }
    return $response;
}

$resumen = ["promedio / totales", "promedio", "totales", "maximo", "máximo", "minimo", "mínimo"];
$resultados = [];
$respondio = false;
for ($y = (int) substr($fi, 0, 4); $y <= (int) substr($ff, 0, 4); $y++) {
    $response = pedirReporte(max($fi, "$y-01-01"), min($ff, "$y-12-31"), $re, $tp, $es);
    if ($response === null) continue;
    $respondio = true;

    // Parsear HTML como UTF-8
    $dom = new DOMDocument();
    libxml_use_internal_errors(true);
    $dom->loadHTML('<?xml encoding="UTF-8">' . $response);
    libxml_clear_errors();

    $xpath = new DOMXPath($dom);
    $rows = $xpath->query("//table[@id='Datatable']/tbody/tr");

    foreach ($rows as $row) {
        $cells = $row->getElementsByTagName("td");
        if ($cells->length < 16) continue;
        $celda = fn(int $i): string => trim($cells->item($i)->textContent);

        $est = $celda(0);
        if (in_array(mb_strtolower($est, 'UTF-8'), $resumen, true)) continue;   // renglones de resumen

        $resultados[] = [
            "estacion" => $est,
            "fecha"    => $celda(1),
            "tmax"     => $celda(2),
            "htmax"    => $celda(3),
            "tmin"     => $celda(4),
            "htmin"    => $celda(5),
            "tprom"    => $celda(6),
            "hmax"     => $celda(7),
            "hmin"     => $celda(8),
            "vprom"    => $celda(9),
            "vmax"     => $celda(10),
            "vdir"     => $celda(11),
            "rad"      => $celda(13),
            "pret"     => $celda(14),
            "eto"      => $celda(15)
        ];
    }
}
if (!$respondio) responder(502, []);

responder(200, $resultados);
