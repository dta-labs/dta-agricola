<?php
declare(strict_types=1);

/**
 * CONAGUA, Sistema de Información Hidrológica (SIH): estaciones climatológicas convencionales.
 * Datos diarios de toda la historia en basedatos/Climas/{CLAVE}.csv (precipitación, evaporación, temperatura máxima,
 * mínima y ambiente; el orden de las columnas cambia por estación). Se reportan con uno o varios días de atraso.
 * Catálogo: data/sih.json (estaciones con datos en el año; se regenera con tools/sih_catalogo.php).
 */
class FuenteSih implements MeteoFuente {
    private $http, $cache, $archivo;

    public function __construct(MeteoHttp $http, MeteoCache $cache, string $archivo = __DIR__ . '/../data/sih.json') {
        $this->http = $http; $this->cache = $cache; $this->archivo = $archivo;
    }

    public function catalogo(array $bbox): array {
        return MeteoUtil::catalogoArchivo($this->archivo, 'sih', $bbox, function ($e) {
            return MeteoUtil::estacion('sih', $e['id'], $e['name'], (float) $e['latitude'], (float) $e['longitude'],
                ['region' => $e['municipio'] ?? null, 'altitude' => $e['altitude'] ?? null]);
        });
    }

    /** CSV del SIH -> renglones diarios (columnas por nombre). */
    public static function leerCsv(string $csv): array {
        $lineas = preg_split('/\r?\n/', $csv);
        $col = null; $filas = [];
        foreach ($lineas as $l) {
            if ($col === null) {
                if (stripos($l, 'Fecha') !== false && strpos($l, ',') !== false) {
                    $col = [];
                    foreach (str_getcsv($l) as $i => $n) {
                        $n = strtolower(trim($n));
                        if ($n === 'fecha') $col['fecha'] = $i;
                        elseif (strpos($n, 'precipitacion') === 0) $col['pret'] = $i;
                        elseif (strpos($n, 'evaporacion') === 0) $col['evap'] = $i;
                        elseif (strpos($n, 'tempmax') === 0) $col['tmax'] = $i;
                        elseif (strpos($n, 'tempmin') === 0) $col['tmin'] = $i;
                        elseif (strpos($n, 'tempamb') === 0) $col['tprom'] = $i;
                        elseif (strpos($n, 'hum') === 0) $col['hprom'] = $i;
                    }
                    if (!isset($col['fecha'])) $col = null;
                }
                continue;
            }
            $c = str_getcsv($l);
            $fecha = str_replace('/', '-', trim($c[$col['fecha']] ?? ''));
            if (!MeteoUtil::fechaValida($fecha)) continue;
            $v = [];
            foreach (['pret', 'evap', 'tmax', 'tmin', 'tprom', 'hprom'] as $k) {
                if (isset($col[$k])) $v[$k] = MeteoUtil::num($c[$col[$k]] ?? null);
            }
            $filas[] = MeteoUtil::fila($fecha, $v);
        }
        return $filas;
    }

    public function datos(string $id, string $fi, string $ff): array {
        if (!preg_match('/^[A-Z0-9]{3,16}$/', $id)) throw new RuntimeException("estación SIH no válida: $id");
        $csv = $this->cache->recordar("sih|$id", METEO_TTL_DATOS, function () use ($id) {
            $r = $this->http->get(METEO_SIH_URL . "/$id.csv");
            return ($r && $r['codigo'] === 200 && $r['cuerpo'] !== '') ? mb_convert_encoding($r['cuerpo'], 'UTF-8', 'UTF-8, ISO-8859-1') : null;
        });
        if ($csv === null) throw new RuntimeException('CONAGUA SIH no respondió');
        return ['filas' => MeteoUtil::enRango(self::leerCsv($csv), $fi, $ff), 'actual' => null,
            'nota' => 'Estación convencional: datos diarios capturados por CONAGUA, normalmente con uno o más días de atraso.'];
    }
}
