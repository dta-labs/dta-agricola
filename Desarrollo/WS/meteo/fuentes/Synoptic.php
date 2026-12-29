<?php
declare(strict_types=1);

/**
 * Synoptic Data (Weather API v2). Requiere token: meteo_claves.json { "synoptic_token": "..." } fuera de public_html.
 *  - catálogo: /stations/metadata?bbox=W,S,E,N&status=active
 *  - datos: /stations/timeseries (hasta 31 días), agregados por día en la hora local de la estación.
 */
class FuenteSynoptic implements MeteoFuente {
    private $http, $cache, $token;

    public function __construct(MeteoHttp $http, MeteoCache $cache, ?string $token) {
        $this->http = $http; $this->cache = $cache; $this->token = $token ?: null;
    }

    public function disponible(): bool { return $this->token !== null; }

    private function json(string $ruta, array $q, int $ttl): array {
        if (!$this->token) throw new RuntimeException('Synoptic: falta el token (meteo_claves.json)');
        $url = METEO_SYNOPTIC_URL . $ruta . '?' . http_build_query($q + ['token' => $this->token]);
        $t = $this->cache->recordar('synoptic|' . $ruta . '|' . http_build_query($q), $ttl, function () use ($url) {
            $x = $this->http->get($url);
            return ($x && $x['codigo'] === 200) ? $x['cuerpo'] : null;
        });
        $d = $t ? json_decode($t, true) : null;
        if (!is_array($d) || (int) ($d['SUMMARY']['RESPONSE_CODE'] ?? 0) !== 1) {
            throw new RuntimeException('Synoptic: ' . ($d['SUMMARY']['RESPONSE_MESSAGE'] ?? 'sin respuesta'));
        }
        return $d;
    }

    public function catalogo(array $bbox): array {
        if (!$this->token) return [];
        $r = [floor($bbox[1]), floor($bbox[0]), ceil($bbox[3]), ceil($bbox[2])];
        $d = $this->json('/stations/metadata', ['bbox' => implode(',', $r), 'status' => 'active', 'complete' => '0'], METEO_TTL_CATALOGO);
        $lista = [];
        foreach ($d['STATION'] ?? [] as $s) {
            $lat = MeteoUtil::num($s['LATITUDE'] ?? null); $lng = MeteoUtil::num($s['LONGITUDE'] ?? null);
            if ($lat === null || $lng === null || !MeteoUtil::dentro($bbox, $lat, $lng)) continue;
            $elev = MeteoUtil::num($s['ELEVATION'] ?? null);
            $lista[] = MeteoUtil::estacion('synoptic', (string) $s['STID'], (string) ($s['NAME'] ?? $s['STID']), $lat, $lng, [
                'region' => $s['STATE'] ?? null, 'altitude' => $elev === null ? null : round($elev * 0.3048),
                'actualizada' => substr((string) ($s['PERIOD_OF_RECORD']['end'] ?? ''), 0, 10) ?: null,
            ]);
        }
        return $lista;
    }

    /** Observaciones -> un renglón por día local. */
    public static function agregar(array $obs): array {
        $fechas = $obs['date_time'] ?? [];
        $serie = function (string $prefijo) use ($obs) {
            foreach ($obs as $k => $v) if (strpos($k, $prefijo . '_set_') === 0 && is_array($v)) return $v;
            return [];
        };
        $t = $serie('air_temp'); $h = $serie('relative_humidity'); $w = $serie('wind_speed'); $g = $serie('wind_gust');
        $r = $serie('solar_radiation'); $p = $serie('precip_accum_one_hour');
        $dias = [];
        foreach ($fechas as $i => $ts) {
            $dia = substr((string) $ts, 0, 10);
            if (!MeteoUtil::fechaValida($dia)) continue;
            $d = &$dias[$dia];
            foreach (['t' => $t, 'h' => $h, 'w' => $w, 'g' => $g, 'r' => $r, 'p' => $p] as $k => $s) {
                $v = MeteoUtil::num($s[$i] ?? null);
                if ($v !== null) $d[$k][] = ['v' => $v, 'hora' => substr((string) $ts, 11, 5)];
            }
            unset($d);
        }
        $filas = [];
        foreach ($dias as $dia => $d) {
            $vals = function ($k) use ($d) { return array_column($d[$k] ?? [], 'v'); };
            $ext = function ($k, $max) use ($d) {
                if (empty($d[$k])) return [null, null];
                $mejor = $d[$k][0];
                foreach ($d[$k] as $x) if ($max ? $x['v'] > $mejor['v'] : $x['v'] < $mejor['v']) $mejor = $x;
                return [$mejor['v'], $mejor['hora']];
            };
            [$tmax, $htmax] = $ext('t', true); [$tmin, $htmin] = $ext('t', false);
            $ms = function ($v) { return $v === null ? null : round($v * 3.6, 1); };
            $filas[] = MeteoUtil::fila($dia, [
                'tmax' => $tmax, 'htmax' => $htmax, 'tmin' => $tmin, 'htmin' => $htmin, 'tprom' => MeteoUtil::promedio($vals('t')),
                'hmax' => $vals('h') ? max($vals('h')) : null, 'hmin' => $vals('h') ? min($vals('h')) : null,
                'hprom' => MeteoUtil::promedio($vals('h')), 'vprom' => $ms(MeteoUtil::promedio($vals('w'))),
                'vmax' => $ms($vals('g') ? max($vals('g')) : ($vals('w') ? max($vals('w')) : null)),
                'rad' => $vals('r') ? round(MeteoUtil::promedio($vals('r')) / 1000, 3) : null,   // W/m² -> kW/m²
                'pret' => $vals('p') ? round(array_sum($vals('p')), 1) : null,
            ]);
        }
        return $filas;
    }

    public function datos(string $id, string $fi, string $ff): array {
        if (!preg_match('/^[A-Za-z0-9_]{2,20}$/', $id)) throw new RuntimeException("estación Synoptic no válida: $id");
        $desde = max($fi, date('Y-m-d', strtotime($ff . ' -30 days')));
        $d = $this->json('/stations/timeseries', [
            'stid' => $id, 'start' => str_replace('-', '', $desde) . '0000', 'end' => str_replace('-', '', $ff) . '2359',
            'vars' => 'air_temp,relative_humidity,wind_speed,wind_gust,solar_radiation,precip_accum_one_hour',
            'units' => 'metric', 'obtimezone' => 'local',
        ], METEO_TTL_ACTUAL);
        $obs = $d['STATION'][0]['OBSERVATIONS'] ?? [];
        return ['filas' => MeteoUtil::enRango(self::agregar($obs), $fi, $ff), 'actual' => null,
            'nota' => $desde > $fi ? 'Synoptic: se muestran como máximo los últimos 31 días del rango.' : null];
    }
}
