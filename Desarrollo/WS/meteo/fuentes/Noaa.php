<?php
declare(strict_types=1);

/**
 * NOAA NCEI, GHCN-Daily (daily-summaries). Sin clave.
 *  - catálogo: Access Search Service con bbox (estaciones con datos en los últimos 2 años)
 *  - datos: Access Data Service (JSON, unidades métricas): TMAX, TMIN, TAVG, PRCP, AWND, WSF2, WDF2.
 * Las estaciones de México suelen llegar con semanas de atraso.
 */
class FuenteNoaa implements MeteoFuente {
    private $http, $cache, $hoy;

    public function __construct(MeteoHttp $http, MeteoCache $cache, ?string $hoy = null) {
        $this->http = $http; $this->cache = $cache; $this->hoy = $hoy ?? date('Y-m-d');
    }

    public function catalogo(array $bbox): array {
        // bbox redondeado a 1° para aprovechar la caché entre vistas parecidas
        $r = [floor($bbox[0]), floor($bbox[1]), ceil($bbox[2]), ceil($bbox[3])];
        $desde = date('Y-m-d', strtotime($this->hoy . ' -2 years'));
        $url = METEO_NOAA_SEARCH_URL . '?' . http_build_query([
            'dataset' => 'daily-summaries', 'bbox' => "$r[2],$r[1],$r[0],$r[3]",
            'startDate' => $desde . 'T00:00:00', 'endDate' => $this->hoy . 'T23:59:59', 'limit' => 500,
        ]);
        $json = $this->cache->recordar("noaa|$url", METEO_TTL_CATALOGO, function () use ($url) {
            $x = $this->http->get($url);
            return ($x && $x['codigo'] === 200) ? $x['cuerpo'] : null;
        });
        $d = $json ? json_decode($json, true) : null;
        if (!is_array($d)) throw new RuntimeException('NOAA: catálogo no disponible');
        $lista = [];
        foreach ($d['results'] ?? [] as $res) {
            $c = $res['location']['coordinates'] ?? ($res['centroid'] ?? null);
            foreach ($res['stations'] ?? [] as $st) {
                if (!$c || !isset($st['id'])) continue;
                [$lng, $lat] = [(float) $c[0], (float) $c[1]];
                if (!MeteoUtil::dentro($bbox, $lat, $lng)) continue;
                $fin = null;
                foreach ($st['dataTypes'] ?? [] as $dt) if (in_array($dt['id'] ?? '', ['TMAX', 'TMIN', 'PRCP'], true)) $fin = max($fin ?? '', substr((string) ($dt['endDate'] ?? ''), 0, 10));
                $lista[$st['id']] = MeteoUtil::estacion('noaa', $st['id'], self::nombre((string) ($st['name'] ?? $st['id'])), $lat, $lng,
                    ['actualizada' => $fin]);
            }
        }
        return array_values($lista);
    }

    /** "TEMOSACHI OBS, MX" -> "Temosachi Obs". */
    public static function nombre(string $n): string {
        $n = preg_replace('/,\s*[A-Z]{2}$/', '', trim($n));
        return mb_convert_case(mb_strtolower($n, 'UTF-8'), MB_CASE_TITLE, 'UTF-8');
    }

    public static function leer(array $datos): array {
        $filas = [];
        foreach ($datos as $d) {
            if (!MeteoUtil::fechaValida($d['DATE'] ?? null)) continue;
            $kmh = function ($ms) { $v = MeteoUtil::num($ms); return $v === null ? null : round($v * 3.6, 1); };
            $filas[] = MeteoUtil::fila($d['DATE'], [
                'tmax' => MeteoUtil::num($d['TMAX'] ?? null), 'tmin' => MeteoUtil::num($d['TMIN'] ?? null),
                'tprom' => MeteoUtil::num($d['TAVG'] ?? null), 'pret' => MeteoUtil::num($d['PRCP'] ?? null),
                'vprom' => $kmh($d['AWND'] ?? null), 'vmax' => $kmh($d['WSF2'] ?? ($d['WSF5'] ?? null)),
                'evap' => MeteoUtil::num($d['EVAP'] ?? null),
            ]);
        }
        return $filas;
    }

    public function datos(string $id, string $fi, string $ff): array {
        if (!preg_match('/^[A-Z0-9]{11}$/', $id)) throw new RuntimeException("estación NOAA no válida: $id");
        $url = METEO_NOAA_DATA_URL . '?' . http_build_query([
            'dataset' => 'daily-summaries', 'stations' => $id, 'startDate' => $fi, 'endDate' => $ff,
            'format' => 'json', 'units' => 'metric',
            'dataTypes' => 'TMAX,TMIN,TAVG,PRCP,AWND,WSF2,WSF5,EVAP',
        ]);
        $json = $this->cache->recordar("noaa|$url", METEO_TTL_DATOS, function () use ($url) {
            $x = $this->http->get($url);
            return ($x && $x['codigo'] === 200) ? $x['cuerpo'] : null;
        });
        $d = $json !== null ? json_decode($json, true) : null;
        if (!is_array($d)) throw new RuntimeException('NOAA no respondió');
        return ['filas' => MeteoUtil::enRango(self::leer($d), $fi, $ff), 'actual' => null,
            'nota' => 'GHCN-Daily (NOAA): las estaciones de México suelen publicarse con semanas de atraso.'];
    }
}
