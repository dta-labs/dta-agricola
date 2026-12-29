<?php
declare(strict_types=1);

/** UNIFRUT REM (29 estaciones, región central de Chihuahua): catálogo local y reporte diario de getReport.php. */
class FuenteUnifrut implements MeteoFuente {
    private $http, $cache, $archivo, $hoy;

    public function __construct(MeteoHttp $http, MeteoCache $cache, string $archivo = __DIR__ . '/../data/unifrut.json', ?string $hoy = null) {
        $this->http = $http; $this->cache = $cache; $this->archivo = $archivo; $this->hoy = $hoy ?? date('Y-m-d');
    }

    public function catalogo(array $bbox): array {
        return MeteoUtil::catalogoArchivo($this->archivo, 'unifrut', $bbox, function ($e) {
            if (!isset($e['id'], $e['latitude'], $e['longitude'])) return null;
            return MeteoUtil::estacion('unifrut', $e['id'], $e['name'], (float) $e['latitude'], (float) $e['longitude'],
                ['region' => $e['region'] ?? null, 'altitude' => $e['altitude'] ?? null]);
        });
    }

    private function estacionDe(string $id): ?array {
        foreach ((array) json_decode((string) @file_get_contents($this->archivo), true) as $e) {
            if (($e['id'] ?? '') === $id) return $e;
        }
        return null;
    }

    /**
     * Reporte diario + condiciones actuales.
     * - getReport.php solo responde si las dos fechas son del mismo año (con un rango que cruza el año devuelve la tabla
     *   vacía): se pide un tramo por año y se juntan.
     * - Muchas estaciones de UNIFRUT dejaron de publicar el reporte diario en 2026 aunque siguen en la página principal:
     *   si el rango llega a hoy, se agregan sus condiciones actuales (getTable.php de su región) cuando traen hora.
     */
    public function datos(string $id, string $fi, string $ff): array {
        $e = $this->estacionDe($id);
        $region = $e['region'] ?? null;
        if ($region === null) throw new RuntimeException("estación UNIFRUT desconocida: $id");
        $filas = [];
        $respondio = false;
        foreach (self::tramosPorAnio($fi, $ff) as [$a, $b]) {
            $html = $this->cache->recordar("unifrut|$id|$a|$b", METEO_TTL_DATOS, function () use ($a, $b, $region, $id) {
                $r = $this->http->post(METEO_UNIFRUT_URL, ['info' => "$a|$b|$region|Hora|$id"]);
                return ($r && $r['codigo'] >= 200 && $r['codigo'] < 300 && $r['cuerpo'] !== '') ? $r['cuerpo'] : null;
            });
            if ($html === null) continue;
            $respondio = true;
            $filas = array_merge($filas, self::leerReporte($html));
        }
        $actual = $ff >= $this->hoy ? $this->actual($region, (string) ($e['name'] ?? '')) : null;
        if (!$respondio && $actual === null) throw new RuntimeException('UNIFRUT no respondió');
        $filas = MeteoUtil::enRango($filas, $fi, $ff);
        $nota = !$filas ? 'UNIFRUT no tiene el reporte diario de esta estación en estas fechas.' : null;
        return ['filas' => $filas, 'actual' => $actual, 'nota' => $nota];
    }

    /** [[fi, ff], ...] un tramo por año calendario. */
    public static function tramosPorAnio(string $fi, string $ff): array {
        $tramos = [];
        for ($y = (int) substr($fi, 0, 4); $y <= (int) substr($ff, 0, 4); $y++) {
            $tramos[] = [max($fi, "$y-01-01"), min($ff, "$y-12-31")];
        }
        return $tramos;
    }

    /** Condiciones actuales de la estación en la tabla de su región; null si no trae hora (lectura sin actualizar). */
    private function actual(string $region, string $nombre): ?array {
        $html = $this->cache->recordar("unifrut-tabla|$region", METEO_TTL_ACTUAL, function () use ($region) {
            $r = $this->http->post(METEO_UNIFRUT_TABLA_URL, ['m_ubic' => $region]);
            return ($r && $r['codigo'] >= 200 && $r['codigo'] < 300 && $r['cuerpo'] !== '') ? $r['cuerpo'] : null;
        });
        return $html === null ? null : self::leerActual($html, $nombre, $this->hoy);
    }

    /** Renglón de la estación en la tabla de condiciones actuales de UNIFRUT. */
    public static function leerActual(string $html, string $nombre, string $hoy): ?array {
        $dom = new DOMDocument();
        libxml_use_internal_errors(true);
        $dom->loadHTML('<?xml encoding="UTF-8">' . $html);
        libxml_clear_errors();
        $clave = self::claveNombre($nombre);
        foreach ($dom->getElementsByTagName('tr') as $tr) {
            $td = $tr->getElementsByTagName('td');
            if ($td->length < 13 || self::claveNombre($td->item(0)->textContent) !== $clave) continue;
            $c = function (int $i) use ($td): string { return trim($td->item($i)->textContent); };
            if (preg_match('/^(\d{1,2}):(\d{2})$/', $c(1), $m) !== 1) return null;   // ":30" o "---": sin actualizar
            $hr = MeteoUtil::num($c(6));
            $pres = MeteoUtil::num($c(11));
            $t = MeteoUtil::num($c(2));
            return [
                'fecha_hora' => sprintf('%sT%02d:%s:00', $hoy, (int) $m[1], $m[2]),
                'temp' => $t !== null && $t >= -50 && $t <= 60 ? $t : null,
                'hr' => $hr !== null && $hr >= 0 && $hr <= 100 ? $hr : null,
                'viento' => MeteoUtil::num($c(4)),
                'presion' => $pres !== null && $pres > 50 ? round($pres * 10, 1) : null,   // kPa → hPa
                'rocio' => MeteoUtil::num($c(10)),
            ];
        }
        return null;
    }

    private static function claveNombre(string $n): string {
        $n = mb_strtolower(trim($n), 'UTF-8');
        $n = strtr($n, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u', 'ñ' => 'n', '"' => '', '“' => '', '”' => '']);
        return preg_replace('/\s+/', ' ', $n);
    }

    /** Tabla #Datatable de UNIFRUT -> renglones diarios (sin "Promedio / Totales", "Maximo", "Minimo"). */
    public static function leerReporte(string $html): array {
        $dom = new DOMDocument();
        libxml_use_internal_errors(true);
        $dom->loadHTML('<?xml encoding="UTF-8">' . $html);
        libxml_clear_errors();
        $filas = [];
        foreach ((new DOMXPath($dom))->query("//table[@id='Datatable']/tbody/tr") as $tr) {
            $td = $tr->getElementsByTagName('td');
            if ($td->length < 16) continue;
            $c = function (int $i) use ($td): string { return trim($td->item($i)->textContent); };
            if (!MeteoUtil::fechaValida($c(1))) continue;    // renglones de resumen
            $filas[] = MeteoUtil::fila($c(1), [
                'tmax' => MeteoUtil::num($c(2)), 'htmax' => $c(3) ?: null, 'tmin' => MeteoUtil::num($c(4)), 'htmin' => $c(5) ?: null,
                'tprom' => MeteoUtil::num($c(6)), 'hmax' => MeteoUtil::num($c(7)), 'hmin' => MeteoUtil::num($c(8)),
                'vprom' => MeteoUtil::num($c(9)), 'vmax' => MeteoUtil::num($c(10)), 'vdir' => $c(11) ?: null,
                'rad' => MeteoUtil::num($c(13)), 'pret' => MeteoUtil::num($c(14)), 'eto' => MeteoUtil::num($c(15)),
            ]);
        }
        return $filas;
    }
}
