<?php
declare(strict_types=1);

/**
 * Settings de un sistema (systems/{id}/settings) con los valores por
 * defecto que usaba v6 cuando Firebase no responde.
 */
class SystemSettings {
    public static function load(FirebaseClient $db, string $id, bool $withDefaults = true): ?object {
        $settings = $db->get("systems/$id/settings");
        if (!is_object($settings)) {
            return $withDefaults ? self::defaults() : null;
        }
        return $settings;
    }

    public static function defaults(): object {
        $sensors = (object) ['sensorNumber' => 10];
        for ($i = 0; $i < 10; $i++) {
            $sensors->{"S$i"} = (object) ['id' => sprintf('0x%02d', $i + 1)];
        }
        return (object) [
            'zona'          => 0,
            'summerHour'    => 0,
            'operationMode' => 1,
            'sensors'       => $sensors,
        ];
    }

    public static function localZone(?object $settings): int {
        return intval($settings->zona ?? 0) + intval($settings->summerHour ?? 0);
    }

    public static function clock(?object $settings): LocalClock {
        return new LocalClock(self::localZone($settings));
    }

    public static function sensorCount(?object $settings): int {
        return (int) ($settings->sensors->sensorNumber ?? 0);
    }

    /**
     * REQ-169: posiciones que se procesan y se guardan en dataRaw: sensorNumber, entre DTA_TOTAL_SENSORS (10, lo de
     * siempre) y DTA_MAX_SENSORS (20). Un sistema de hasta 10 sensores guarda exactamente lo mismo que antes.
     */
    public static function totalSensors(?object $settings): int {
        return max(DTA_TOTAL_SENSORS, min(DTA_MAX_SENSORS, self::sensorCount($settings)));
    }

    public static function sensor(?object $settings, int $i): ?object {
        $s = $settings->sensors->{"S$i"} ?? null;
        return is_object($s) ? $s : null;
    }

    /**
     * REQ-186: tipo de cada sensor configurado (S0..S{n-1}), n = sensorNumber; si falta, los S<i> que haya.
     * Es lo que va en sensorList / sensorCounter del registro versión 8.
     */
    public static function sensorTypes(?object $settings): array {
        $n = self::sensorCount($settings);
        if ($n <= 0 && isset($settings->sensors) && is_object($settings->sensors)) {
            while (self::sensor($settings, $n) !== null) $n++;
        }
        $n = min($n, DTA_MAX_SENSORS);
        $types = [];
        for ($i = 0; $i < $n; $i++) $types[] = (string) (self::sensor($settings, $i)->type ?? '');
        return $types;
    }

    public static function isDiscoveryMode(?object $settings): bool {
        return isset($settings->operationMode) && (string) $settings->operationMode === '0';
    }
}
