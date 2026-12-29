<?php
declare(strict_types=1);

/*
 * REQ-184 - Estaciones meteorológicas de varias redes para la app (PWA3).
 *   estaciones.php?accion=catalogo&bbox=S,W,N,E[&fuentes=jcas,sih]
 *     -> { estaciones: [{ fuente, id, name, latitude, longitude, region?, altitude?, actualizada? }], fuentes: {...} }
 *   estaciones.php?accion=datos&fuente=jcas&id=2&fi=aaaa-mm-dd&ff=aaaa-mm-dd
 *     -> { fuente, nombreFuente, id, filas: [{ fecha, tmax, htmax, tmin, htmin, tprom, hmax, hmin, hprom, vprom, vmax,
 *          vdir, rad, pret, eto, evap, pres, modelo? }], actual: { fecha_hora, temp, hr, viento, presion }|null, nota }
 * Fuentes: unifrut, jcas, sih, noaa, meteostat, synoptic (esta con token).
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');            // datos públicos de solo lectura
header('Access-Control-Allow-Methods: GET, OPTIONS');
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') { http_response_code(204); exit; }

require_once __DIR__ . '/lib/bootstrap.php';

function responder(int $codigo, array $datos): void {
    http_response_code($codigo);
    echo json_encode($datos, JSON_UNESCAPED_UNICODE);
    exit;
}

try {
    $meteo = Meteo::crear();
    $accion = $_GET['accion'] ?? '';
    if ($accion === 'catalogo') {
        $bbox = MeteoUtil::bbox($_GET['bbox'] ?? null);
        if (!$bbox) responder(400, ['error' => "bbox obligatorio: S,W,N,E"]);
        $solo = isset($_GET['fuentes']) && $_GET['fuentes'] !== '' ? explode(',', (string) $_GET['fuentes']) : null;
        header('Cache-Control: public, max-age=3600');
        responder(200, $meteo->catalogo($bbox, $solo));
    }
    if ($accion === 'datos') {
        $id = (string) ($_GET['id'] ?? '');
        if ($id === '' || strlen($id) > 40) responder(400, ['error' => 'id obligatorio']);
        header('Cache-Control: public, max-age=600');
        responder(200, $meteo->datos((string) ($_GET['fuente'] ?? ''), $id, (string) ($_GET['fi'] ?? ''), (string) ($_GET['ff'] ?? '')));
    }
    responder(400, ['error' => 'accion: catalogo o datos', 'version' => METEO_VERSION]);
} catch (InvalidArgumentException $e) {
    responder(400, ['error' => $e->getMessage()]);
} catch (Throwable $e) {
    error_log('meteo: ' . $e->getMessage());
    responder(502, ['error' => $e->getMessage()]);
}
