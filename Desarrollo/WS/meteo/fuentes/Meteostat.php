<?php
declare(strict_types=1);

/**
 * Meteostat (datos abiertos, sin clave): https://data.meteostat.net/daily/{año}/{estación}.csv.gz
 * Columnas por nombre: temp, tmin, tmax, rhum, prcp, wspd, pres y su *_source. Cuando falta la observación, Meteostat
 * la rellena con un modelo (fuente "*mosmix*" o "model"): esos días se marcan como estimados.
 * Catálogo: data/meteostat.json (estaciones de México del directorio abierto de Meteostat).
 */
class FuenteMeteostat implements MeteoFuente {
    private $http, $cache, $archivo;

    public function __construct(MeteoHttp $http, MeteoCache $cache, string $archivo = __DIR__ . '/../data/meteostat.json') {
        $this->http = $http; $this->cache = $cache; $this->archivo = $archivo;
    }

    public function catalogo(array $bbox): array {
        return MeteoUtil::catalogoArchivo($this->archivo, 'meteostat', $bbox, function ($e) {
            return MeteoUtil::estacion('meteostat', (string) $e['id'], $e['name'], (float) $e['latitude'], (float) $e['longitude'],
                ['region' => $e['region'] ?? null, 'altitude' => $e['altitude'] ?? null]);
        });
    }

    public static function esModelo(?string $fuente): bool {
        return $fuente !== null && $fuente !== '' && preg_match('/mosmix|model|era5|gfs|icon/i', $fuente) === 1;
    }

    public static function leerCsv(string $csv): array {
        $lineas = array_values(array_filter(preg_split('/\r?\n/', $csv), 'strlen'));
        if (!$lineas) return [];
        $cab = array_flip(str_getcsv(array_shift($lineas)));
        $v = function (array $c, string $k) use ($cab) { return isset($cab[$k]) ? ($c[$cab[$k]] ?? null) : null; };
        $filas = [];
        foreach ($lineas as $l) {
            $c = str_getcsv($l);
            $fecha = sprintf('%04d-%02d-%02d', (int) $v($c, 'year'), (int) $v($c, 'month'), (int) $v($c, 'day'));
            if (!MeteoUtil::fechaValida($fecha)) continue;
            $modelo = false;
            foreach (['temp', 'tmin', 'tmax', 'prcp'] as $k) {
                if (self::esModelo($v($c, $k . '_source'))) { $modelo = true; break; }
            }
            $filas[] = MeteoUtil::fila($fecha, [
                'tprom' => MeteoUtil::num($v($c, 'temp')), 'tmin' => MeteoUtil::num($v($c, 'tmin')), 'tmax' => MeteoUtil::num($v($c, 'tmax')),
                'hprom' => MeteoUtil::num($v($c, 'rhum')), 'pret' => MeteoUtil::num($v($c, 'prcp')),
                'vprom' => MeteoUtil::num($v($c, 'wspd')), 'pres' => MeteoUtil::num($v($c, 'pres')), 'modelo' => $modelo,
            ]);
        }
        return $filas;
    }

    public function datos(string $id, string $fi, string $ff): array {
        if (!preg_match('/^[A-Z0-9]{4,8}$/', $id)) throw new RuntimeException("estación Meteostat no válida: $id");
        $filas = [];
        for ($y = (int) substr($fi, 0, 4); $y <= (int) substr($ff, 0, 4); $y++) {
            $csv = $this->cache->recordar("meteostat|$id|$y", METEO_TTL_DATOS, function () use ($id, $y) {
                $r = $this->http->get(METEO_METEOSTAT_URL . "/$y/$id.csv.gz");
                if (!$r || $r['codigo'] === 404) return '';          // año sin datos
                if ($r['codigo'] !== 200) return null;
                $t = @gzdecode($r['cuerpo']);
                return $t === false ? $r['cuerpo'] : $t;             // por si ya llegó descomprimido
            });
            if ($csv === null) throw new RuntimeException('Meteostat no respondió');
            $filas = array_merge($filas, self::leerCsv($csv));
        }
        $filas = MeteoUtil::enRango($filas, $fi, $ff);
        $estimados = count(array_filter($filas, function ($f) { return !empty($f['modelo']); }));
        return ['filas' => $filas, 'actual' => null,
            'nota' => $estimados ? "Meteostat: $estimados día(s) estimados con un modelo meteorológico (sin observación)." : null];
    }
}
