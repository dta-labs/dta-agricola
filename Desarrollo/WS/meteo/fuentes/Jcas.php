<?php
declare(strict_types=1);

/**
 * Red Climatológica del Estado de Chihuahua (JCAS / UACJ), proyectojcas.uacj.mx:
 *  - catálogo: /maps/get/estaciones (JSON con id, nombre, latitud, longitud...)
 *  - condiciones actuales: /estacion/last/{id} (HTML)
 *  - últimas 24 h por hora y promedios diarios de la última semana/mes: /estacion/view/{id}?mode=day|week|month
 *    (arreglos graph_label, temp_value, hum_value, rain_value, wind_value, bar_value en el HTML).
 * Solo publica promedios diarios del último mes; no hay máximas ni mínimas diarias.
 */
class FuenteJcas implements MeteoFuente {
    private $http, $cache, $hoy;

    public function __construct(MeteoHttp $http, MeteoCache $cache, ?string $hoy = null) {
        $this->http = $http; $this->cache = $cache; $this->hoy = $hoy ?? date('Y-m-d');
    }

    private function texto(string $url, int $ttl): ?string {
        return $this->cache->recordar("jcas|$url", $ttl, function () use ($url) {
            $r = $this->http->get($url);
            return ($r && $r['codigo'] === 200 && $r['cuerpo'] !== '') ? $r['cuerpo'] : null;
        });
    }

    public function catalogo(array $bbox): array {
        $json = $this->texto(METEO_JCAS_URL . '/maps/get/estaciones', METEO_TTL_CATALOGO);
        $lista = $json ? json_decode($json, true) : null;
        if (!is_array($lista)) throw new RuntimeException('JCAS: catálogo no disponible');
        $r = [];
        foreach ($lista as $e) {
            if (!empty($e['deshabilitar']) || !empty($e['ignorar']) || (isset($e['active']) && $e['active'] === false)) continue;
            $lat = MeteoUtil::num($e['latitud'] ?? null); $lng = MeteoUtil::num($e['longitud'] ?? null);
            if ($lat === null || $lng === null || !MeteoUtil::dentro($bbox, $lat, $lng)) continue;
            $nombre = trim((string) ($e['descripcion'] ?? '')) !== '' && preg_match('/^[A-Z0-9_ ]+$/', (string) $e['nombre'])
                ? $e['nombre'] . ' · ' . $e['descripcion'] : (string) $e['nombre'];
            $r[] = MeteoUtil::estacion('jcas', (string) $e['id'], $nombre, $lat, $lng, [
                'region' => $e['municipio'] ?? null, 'altitude' => MeteoUtil::num($e['altitud'] ?? null),
                'actualizada' => $e['actualizada'] ?? null,
            ]);
        }
        return $r;
    }

    /** Arreglos "var x = [...]" del HTML de la estación. */
    public static function arreglos(string $html): array {
        $r = [];
        if (preg_match_all('/var\s+([a-z_]+)\s*=\s*(\[[^\]]*\])\s*;/', $html, $m, PREG_SET_ORDER)) {
            foreach ($m as $x) {
                $v = json_decode($x[2], true);
                if (is_array($v)) $r[$x[1]] = $v;
            }
        }
        return $r;
    }

    /** Promedios diarios ("dd/mm") -> renglones con el año que corresponde (el mes posterior a hoy es del año anterior). */
    public static function filasDiarias(array $a, string $hoy): array {
        $etiquetas = $a['graph_label'] ?? [];
        [$anio, $mesHoy] = [(int) substr($hoy, 0, 4), (int) substr($hoy, 5, 2)];
        $filas = [];
        foreach ($etiquetas as $i => $et) {
            if (!preg_match('#^(\d{2})/(\d{2})$#', (string) $et, $m)) continue;
            $mes = (int) $m[2];
            $y = $mes > $mesHoy ? $anio - 1 : $anio;
            $fecha = sprintf('%04d-%02d-%02d', $y, $mes, (int) $m[1]);
            if (!MeteoUtil::fechaValida($fecha)) continue;
            $filas[] = MeteoUtil::fila($fecha, [
                'tprom' => MeteoUtil::num($a['temp_value'][$i] ?? null), 'hprom' => MeteoUtil::num($a['hum_value'][$i] ?? null),
                'pret' => MeteoUtil::num($a['rain_value'][$i] ?? null), 'vprom' => MeteoUtil::num($a['wind_value'][$i] ?? null),
                'pres' => MeteoUtil::num($a['bar_value'][$i] ?? null),
            ]);
        }
        return $filas;
    }

    /** Resumen de las últimas 24 h por hora: máx/mín de temperatura y humedad (con su hora), lluvia y viento. */
    public static function resumen24h(array $a): ?array {
        $t = array_map([MeteoUtil::class, 'num'], $a['temp_value'] ?? []);
        if (!array_filter($t, function ($x) { return $x !== null; })) return null;
        $h = array_map([MeteoUtil::class, 'num'], $a['hum_value'] ?? []);
        $hora = $a['graph_label'] ?? [];
        $iMax = $iMin = null;
        foreach ($t as $i => $v) {
            if ($v === null) continue;
            if ($iMax === null || $v > $t[$iMax]) $iMax = $i;
            if ($iMin === null || $v < $t[$iMin]) $iMin = $i;
        }
        $hv = array_values(array_filter($h, function ($x) { return $x !== null; }));
        $lluvia = array_sum(array_filter(array_map([MeteoUtil::class, 'num'], $a['rain_value'] ?? [])));
        $viento = array_values(array_filter(array_map([MeteoUtil::class, 'num'], $a['wind_value'] ?? []), function ($x) { return $x !== null; }));
        return [
            'tmax' => $t[$iMax], 'htmax' => $hora[$iMax] ?? null, 'tmin' => $t[$iMin], 'htmin' => $hora[$iMin] ?? null,
            'tprom' => MeteoUtil::promedio($t), 'hmax' => $hv ? max($hv) : null, 'hmin' => $hv ? min($hv) : null,
            'hprom' => MeteoUtil::promedio($h), 'pret' => round($lluvia, 2), 'vprom' => MeteoUtil::promedio($viento),
            'vmax' => $viento ? max($viento) : null,
        ];
    }

    /** Tarjetas de /estacion/last/{id}. */
    public static function actual(string $html): ?array {
        $limpio = preg_replace('/\s+/', ' ', strip_tags(str_replace('<br>', ' ', $html)));
        $n = function (string $patron) use ($limpio) { return preg_match($patron, $limpio, $m) ? MeteoUtil::num($m[1]) : null; };
        $a = [
            'temp' => $n('/Temperatura exterior\s*(-?[\d.]+)/u'), 'hr' => $n('/Humedad exterior\s*([\d.]+)/u'),
            'viento' => $n('/Velocidad del viento\s*[^\d-]*([\d.]+)\s*km/u'), 'presion' => $n('/Presi[oó]n barom[eé]trica\s*([\d.]+)/u'),
            'fecha_hora' => preg_match('#actualizaci[oó]n:\s*(\d{2})/(\d{2})/(\d{4}) (\d{2}:\d{2})(?::\d{2})?\s*UTC#u', $limpio, $m)
                ? "$m[3]-$m[2]-$m[1]T$m[4]:00Z" : null,
        ];
        return $a['temp'] === null && $a['hr'] === null ? null : $a;
    }

    public function datos(string $id, string $fi, string $ff): array {
        if (!preg_match('/^\d+$/', $id)) throw new RuntimeException("estación JCAS no válida: $id");
        $dias = (strtotime($this->hoy) - strtotime($fi)) / 86400;
        $modo = $dias <= 7 ? 'week' : 'month';
        $nota = $dias > 31 ? 'La red JCAS solo publica los promedios diarios de los últimos 30 días.' : null;
        $html = $this->texto(METEO_JCAS_URL . "/estacion/view/$id?mode=$modo", METEO_TTL_DATOS);
        if ($html === null) throw new RuntimeException('JCAS no respondió');
        $filas = MeteoUtil::enRango(self::filasDiarias(self::arreglos($html), $this->hoy), $fi, $ff);
        // hoy: máximas y mínimas de las últimas 24 h (por hora)
        $actual = null;
        if ($ff >= $this->hoy) {
            $h24 = $this->texto(METEO_JCAS_URL . "/estacion/view/$id?mode=day", METEO_TTL_ACTUAL);
            $res = $h24 ? self::resumen24h(self::arreglos($h24)) : null;
            if ($res) {
                $hoy = MeteoUtil::fila($this->hoy, $res);
                $hoy['periodo'] = 'últimas 24 h';
                $filas = array_values(array_filter($filas, function ($f) { return $f['fecha'] !== $this->hoy; }));
                $filas[] = $hoy;
            }
            $ultimo = $this->texto(METEO_JCAS_URL . "/estacion/last/$id", METEO_TTL_ACTUAL);
            $actual = $ultimo ? self::actual($ultimo) : null;
        }
        return ['filas' => $filas, 'actual' => $actual,
            'nota' => $nota ?? 'Días anteriores: promedios diarios (JCAS no publica máximas ni mínimas diarias).'];
    }
}
