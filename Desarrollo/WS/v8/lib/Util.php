<?php
declare(strict_types=1);

final class Util {
    /**
     * Busca $field en $source; si no está, desciende por el primer elemento
     * (mismo comportamiento que getFieldValue() de v6).
     */
    public static function fieldValue($source, string $field) {
        if (is_array($source)) {
            if (array_key_exists($field, $source)) return $source[$field];
            $first = reset($source);
            return $first !== false ? self::fieldValue($first, $field) : null;
        }
        if (is_object($source)) {
            if (isset($source->{$field})) return $source->{$field};
            $vars = get_object_vars($source);
            $first = reset($vars);
            return $first !== false ? self::fieldValue($first, $field) : null;
        }
        return null;
    }

    /** NaN, -127 (lectura fallida del sensor) y -999 (nunca leída, REQ-185) ⇒ NaN; el resto se redondea a 1 decimal. */
    public static function cleanReading(float $v): float {
        if (is_nan($v) || $v === -127.0 || $v === -999.0) return NAN;
        return round($v, 1);
    }

    /** REQ-191: JSON con el mínimo de cifras, sin importar serialize_precision del servidor; null si no se puede. */
    public static function json($value): ?string {
        $antes = ini_get('serialize_precision');
        ini_set('serialize_precision', '-1');
        $json = json_encode($value);
        ini_set('serialize_precision', (string) $antes);
        return $json === false ? null : $json;
    }

    public static function cleanReadings(array $data): array {
        return array_map([self::class, 'cleanReading'], $data);
    }
}
