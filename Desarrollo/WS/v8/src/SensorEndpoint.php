<?php
declare(strict_types=1);

/**
 * sensor.php — punto de entrada del gateway.
 * 1. Responde de inmediato la configuración: "frecuencia"id0"id1"..."
 * 2. Lanza en segundo plano updateSensorDB / updateNeveraDB con los mismos parámetros.
 */
class SensorEndpoint {
    private const PROCESSORS = [
        'Sensor' => '/updateSensorDB.php',
        'Nevera' => '/updateNeveraDB.php',
        'Invernadero' => '/updateNeveraDB.php',   // mismo formato que la nevera (3 valores por sensor)
        'SCT' => '/updateSctDB.php',              // REQ-170: corriente de 2 fases (3 valores por sensor)
    ];

    /**
     * Minutos entre envíos que se le indican al gateway (REQ-171):
     *   0          → modo descubrimiento;
     *   1 a 9      → REQ-185, solo redes de sensores (type "Sensor"): menos de 10 min no se permite (almacenamiento);
     *                se toma como 10 (automático). Neveras, invernaderos y SCT conservan su valor (la app las crea con 5);
     *   10         → automático según la hora local: 10 min antes de las 7 h y 30 min después;
     *   mayor a 30 → ese número de minutos, tal cual;
     *   otro valor → ese número de minutos (como siempre).
     */
    public static function frequency(object $settings, LocalClock $clock): int {
        $mode = (int) ($settings->operationMode ?? 0);
        if (($settings->type ?? '') === 'Sensor' && $mode > 0 && $mode < DTA_MIN_FREQUENCY) $mode = 10;   // REQ-185
        if ($mode === 10) {
            return ((int) $clock->now()->format('H')) < 7 ? 10 : 30;
        }
        return max(0, $mode);
    }

    public static function deviceResponse(object $settings, LocalClock $clock): string {
        $frequency = self::frequency($settings, $clock);
        $out = "\"$frequency";
        $count = SystemSettings::sensorCount($settings);
        for ($i = 0; $i < $count; $i++) {
            $out .= '"' . (SystemSettings::sensor($settings, $i)->id ?? '');
        }
        return $out . '"';
    }

    public static function processorUrl(?object $settings): ?string {
        $path = self::PROCESSORS[$settings->type ?? ''] ?? null;
        return $path === null ? null : DTA_WS_V8_URL . $path;
    }

    public static function run(Request $req, FirebaseClient $db, AsyncCaller $async): void {
        $id = $req->requireSystemId();
        $settings = SystemSettings::load($db, $id, false);
        if ($settings === null) {
            // v6 respondía "0" (= modo descubrimiento) cuando Firebase fallaba.
            http_response_code(503);
            echo 'Error: No se pudo leer la configuración del sistema';
            return;
        }

        $clock = SystemSettings::clock($settings);
        (new FileLogger($clock))->write(urldecode(http_build_query($req->all())));

        echo self::deviceResponse($settings, $clock);
        self::finishResponse();

        $url = self::processorUrl($settings);
        if ($url !== null) {
            $async->call($url, $req->all());
        }
    }

    /** Entrega la respuesta al equipo antes de seguir trabajando. */
    private static function finishResponse(): void {
        if (function_exists('fastcgi_finish_request')) {
            fastcgi_finish_request();
        } else {
            @ob_flush();
            flush();
        }
    }
}
