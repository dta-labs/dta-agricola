<?php
declare(strict_types=1);

/** Utilidades comunes de las fuentes. */
final class MeteoUtil {
    /** Campos de un renglón diario (todas las fuentes devuelven los mismos; null = sin dato). */
    const CAMPOS = ['tmax', 'htmax', 'tmin', 'htmin', 'tprom', 'hmax', 'hmin', 'hprom', 'vprom', 'vmax', 'vdir',
        'rad', 'pret', 'eto', 'evap', 'pres'];

    public static function fila(string $fecha, array $valores = []): array {
        $f = ['fecha' => $fecha];
        foreach (self::CAMPOS as $c) $f[$c] = $valores[$c] ?? null;
        // Valores imposibles (sensor descompuesto en la red, p. ej. HR -43 % en UNIFRUT): sin dato
        foreach (['hmax', 'hmin', 'hprom'] as $c) if ($f[$c] !== null && ($f[$c] < 0 || $f[$c] > 100)) $f[$c] = null;
        foreach (['tmax', 'tmin', 'tprom'] as $c) if ($f[$c] !== null && ($f[$c] < -50 || $f[$c] > 60)) $f[$c] = null;
        if (!empty($valores['modelo'])) $f['modelo'] = true;
        return $f;
    }

    /** Número o null ("", "-", "NaN", texto). Acepta ".18" y coma decimal. */
    public static function num($v): ?float {
        if ($v === null) return null;
        if (is_int($v) || is_float($v)) return is_finite((float) $v) ? (float) $v : null;
        $t = str_replace(',', '.', trim((string) $v));
        if ($t === '' || $t === '-' || $t === '---' || !is_numeric($t)) return null;
        return (float) $t;
    }

    public static function fechaValida($v): bool {
        if (!is_string($v) || preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $v, $m) !== 1) return false;
        return checkdate((int) $m[2], (int) $m[3], (int) $m[1]);
    }

    /** bbox "S,W,N,E" -> [s, w, n, e] o null. */
    public static function bbox($texto): ?array {
        if (!is_string($texto)) return null;
        $p = array_map('trim', explode(',', $texto));
        if (count($p) !== 4) return null;
        foreach ($p as $x) if (!is_numeric($x)) return null;
        [$s, $w, $n, $e] = array_map('floatval', $p);
        if ($s >= $n || $w >= $e || $s < -90 || $n > 90 || $w < -180 || $e > 180) return null;
        return [$s, $w, $n, $e];
    }

    public static function dentro(array $bbox, float $lat, float $lng): bool {
        return $lat >= $bbox[0] && $lat <= $bbox[2] && $lng >= $bbox[1] && $lng <= $bbox[3];
    }

    /** Estación del catálogo con la forma común. */
    public static function estacion(string $fuente, string $id, string $nombre, float $lat, float $lng, array $extra = []): array {
        return array_merge([
            'fuente' => $fuente, 'id' => $id, 'name' => $nombre, 'latitude' => round($lat, 6), 'longitude' => round($lng, 6),
        ], array_filter($extra, function ($v) { return $v !== null && $v !== ''; }));
    }

    /** Filas dentro del rango, ordenadas por fecha. */
    public static function enRango(array $filas, string $fi, string $ff): array {
        $r = array_values(array_filter($filas, function ($f) use ($fi, $ff) { return $f['fecha'] >= $fi && $f['fecha'] <= $ff; }));
        usort($r, function ($a, $b) { return strcmp($a['fecha'], $b['fecha']); });
        return $r;
    }

    public static function promedio(array $v): ?float {
        $v = array_values(array_filter($v, function ($x) { return $x !== null; }));
        return $v ? round(array_sum($v) / count($v), 2) : null;
    }

    /** Catálogo estático (data/*.json) filtrado por bbox. */
    public static function catalogoArchivo(string $archivo, string $fuente, array $bbox, callable $mapear): array {
        $lista = json_decode((string) @file_get_contents($archivo), true);
        if (!is_array($lista)) return [];
        $r = [];
        foreach ($lista as $e) {
            $est = $mapear($e);
            if ($est && self::dentro($bbox, $est['latitude'], $est['longitude'])) $r[] = $est;
        }
        return $r;
    }
}

/** Contrato de una red de estaciones. */
interface MeteoFuente {
    /** Estaciones dentro de bbox [s, w, n, e]. */
    public function catalogo(array $bbox): array;
    /** ['filas' => [...], 'actual' => ?array, 'nota' => ?string] de fi a ff (aaaa-mm-dd). */
    public function datos(string $id, string $fi, string $ff): array;
}
