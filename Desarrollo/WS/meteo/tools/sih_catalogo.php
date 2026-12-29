<?php
declare(strict_types=1);

/*
 * Regenera data/sih.json: estaciones climatológicas del SIH (CONAGUA) de un estado con datos recientes.
 * Uso (consola o cron de cPanel, NO por web):  php tools/sih_catalogo.php [Estado] [días]
 *   php tools/sih_catalogo.php Chihuahua 365
 * Fuentes: basedatos/Climas/0_Catalogo_de_estaciones_climatologicas.csv (clave, nombre, coordenadas) y el CSV de cada
 * estación (encabezado "Estado:" y última fecha con datos).
 */
if (PHP_SAPI !== 'cli') { http_response_code(403); exit; }
require_once __DIR__ . '/../lib/bootstrap.php';

$estado = $argv[1] ?? 'Chihuahua';
$dias = (int) ($argv[2] ?? 365);
$limite = date('Y-m-d', strtotime("-$dias days"));
$http = new MeteoHttp();

$cat = $http->get(METEO_SIH_URL . '/0_Catalogo_de_estaciones_climatologicas.csv');
if (!$cat || $cat['codigo'] !== 200) { fwrite(STDERR, "sin catálogo\n"); exit(1); }
$csv = mb_convert_encoding($cat['cuerpo'], 'UTF-8', 'UTF-8, ISO-8859-1');
$porClave = [];
foreach (preg_split('/\r?\n/', $csv) as $l) {
    $c = str_getcsv($l);
    if (count($c) < 8 || !is_numeric($c[3] ?? '') || !is_numeric($c[4] ?? '')) continue;
    if (stripos($c[6], $estado) === false) continue;
    $porClave[trim($c[1])] = ['name' => preg_replace('/,\s*[A-Za-z]{2,5}\.?$/u', '', trim($c[2])), 'municipio' => trim($c[7]),
        'latitude' => (float) $c[3], 'longitude' => (float) $c[4], 'altitude' => (float) $c[5] ?: null];
}
$salida = [];
foreach ($porClave as $clave => $e) {
    if (preg_match('/^C\d{5}$/', $clave)) continue;      // claves CLICOM: sin archivo de datos en el SIH
    $r = $http->get(METEO_SIH_URL . "/$clave.csv");
    if (!$r || $r['codigo'] !== 200) continue;
    $filas = FuenteSih::leerCsv(mb_convert_encoding($r['cuerpo'], 'UTF-8', 'UTF-8, ISO-8859-1'));
    $ultima = $filas ? end($filas)['fecha'] : null;
    if (!$ultima || $ultima < $limite) continue;
    $salida[] = ['id' => $clave] + array_filter($e, function ($v) { return $v !== null; }) + ['ultima' => $ultima];
    fwrite(STDOUT, "$clave $ultima {$e['name']}\n");
}
file_put_contents(__DIR__ . '/../data/sih.json', json_encode($salida, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
fwrite(STDOUT, count($salida) . " estaciones\n");
