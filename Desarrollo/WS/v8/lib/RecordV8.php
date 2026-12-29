<?php
declare(strict_types=1);

/**
 * REQ-186 Registro versión 8: tamaño variable, un arreglo por sensor con los campos de su tipo.
 *
 *   "version": 8, "sensorCounter": 3, "sensorList": ["WM", "PT", "HT"],
 *   "dataRaw": "[[30,50,15,0.07,1,4.0],[350,3.8],[55,4.5,3.9]]"
 *
 * Campos por tipo (registro de cada envío / resumen del día):
 *   Suelo (WM, SHT, SHT4, Ms, NS, NS5, CP, CP2 y cualquier otro de 4 valores):
 *        [Ms, Hr, T, ETc, UF, Vcc]                    / [Ms, Hr, Tmin, Tmax, Tprom, ETc, UF, Vcc]
 *   WM3: [Ms1, Ms2, Ms3, Hr, T, ETc, UF, Vcc]         / [Ms1, Ms2, Ms3, Hr, Tmin, Tmax, Tprom, ETc, UF, Vcc]
 *   PT (PT, Psi, PSI):   [psi, Vcc]                   / igual (promedio)
 *   HT (HT, SHT2):       [Hr, T, Vcc]                 / [Hr, Tmin, Tmax, Tprom, Vcc]
 *   SCT, Irms, Fl:       [V1, V2, Vcc]                (neveras, invernaderos y SCT)
 *   Contact:             [V1, Vcc]
 * El registro de cada envío y el resumen se distinguen por la cantidad de campos.
 *
 * Valores: null = sin dato (el sensor no respondió o su lectura es vieja). Códigos de error del sensor:
 *   T = -127 (no presente, falla o fuera de -30 a 85 °C) · Hr = -1 (falla o fuera de 0 a 100 %) · psi = -1 (falla).
 *   La humedad de suelo del WM va de 0 a 240 cb; otro valor no es lectura (null).
 *
 * Para reutilizar los cálculos probados (relleno, ETc, resumen del día) el WS trabaja internamente con el
 * formato anterior de 8 valores por sensor (Ms, Hr, Tmin, Tmax, Tprom, ETc, UF, Vcc) y lo convierte aquí.
 */
final class RecordV8 {
    public const VERSION = 8;
    public const T_ERROR = -127.0;
    public const HR_ERROR = -1.0;
    public const PSI_ERROR = -1.0;
    public const T_MIN = -30.0;
    public const T_MAX = 85.0;

    private const KINDS = [
        'WM3' => 'wm3', 'PT' => 'pt', 'HT' => 'ht', 'SHT2' => 'ht',
        'SCT' => 'two', 'Irms' => 'two', 'Fl' => 'two', 'Contact' => 'one',
    ];

    /** Clase de campos del tipo (con cualquiera de sus nombres). */
    public static function kind(?string $type): string {
        return self::KINDS[SensorType::canonical($type)] ?? 'soil';
    }

    /** sensorList: tipo de cada sensor con el Id de la nomenclatura (Psi → PT, NPK → NS...). */
    public static function sensorList(array $types): array {
        return array_values(array_map(fn($t) => SensorType::canonical((string) $t), $types));
    }

    /** Campos version, sensorCounter y sensorList del registro. */
    public static function header(array $types): array {
        $list = self::sensorList($types);
        return ['version' => self::VERSION, 'sensorCounter' => count($list), 'sensorList' => $list];
    }

    /** ¿Es un registro versión 8? */
    public static function isV8($log): bool {
        $v = is_object($log) ? ($log->version ?? null) : (is_array($log) ? ($log['version'] ?? null) : null);
        return (int) $v === self::VERSION;
    }

    /** Registro vacío (data=[] sin registros): cada sensor con los campos de su tipo en null. */
    public static function emptyData(array $types, bool $coldRoom = false): array {
        $out = [];
        foreach (array_values($types) as $t) {
            $k = self::kind($t);
            $n = ['soil' => 6, 'wm3' => 8, 'pt' => 2, 'ht' => 3, 'two' => 3, 'one' => 2][$k];
            if ($coldRoom && $k === 'soil') $n = 3;   // Nevera con un tipo de suelo: [V1, V2, Vcc]
            $out[] = array_fill(0, $n, null);
        }
        return $out;
    }

    // ---------- Red de sensores ----------

    /**
     * Del formato interno (8 valores por sensor, NAN = sin dato) a un arreglo por sensor.
     * @param array $flat      Ms, Hr, Tmin, Tmax, Tprom, ETc, UF, Vcc por sensor (float, string o 'NaN')
     * @param array $extras    WM3: [índice => [Ms2, Ms3]]
     * @param array $types     tipo de cada sensor (S0..)
     * @param array $errors    [índice => ['hr' => bool, 't' => bool, 'psi' => bool]] errores que informó el sensor
     */
    public static function fromSensorFlat(array $flat, array $extras, array $types, bool $summary, array $errors = []): array {
        $out = [];
        foreach (array_values($types) as $i => $type) {
            $v = [];
            for ($j = 0; $j < 8; $j++) $v[$j] = self::num($flat[$i * 8 + $j] ?? null, $j === 5 ? 2 : 1);
            [$ms, $hr, $tmin, $tmax, $tprom, $etc, $uf, $vcc] = $v;
            // Códigos de error solo donde no quedó valor: el relleno (mismo tipo → estación → meteorología) se conserva
            $e = $errors[$i] ?? [];
            if ($hr === null && !empty($e['hr'])) $hr = self::HR_ERROR;
            elseif ($hr !== null && $hr !== self::HR_ERROR && ($hr < 0 || $hr > 100)) $hr = self::HR_ERROR;
            if ($tprom === null && !empty($e['t'])) $tmin = $tmax = $tprom = self::T_ERROR;
            [$tmin, $tmax, $tprom] = array_map([self::class, 'temperature'], [$tmin, $tmax, $tprom]);
            $t = $tprom;
            $k = self::kind($type);
            if ($k === 'wm3' || SensorType::isTensiometer($type)) {
                $ms = self::tension($ms);
            } elseif (in_array(SensorType::canonical($type), SensorType::LEGACY, true) && $ms !== null && ($ms < 0 || $ms > 100)) {
                $ms = self::HR_ERROR;    // Humedad de suelo en %: 0 a 100, -1 = error
            }
            switch ($k) {
                case 'wm3':
                    $pair = $extras[$i] ?? [null, null];
                    $m2 = self::tension(self::num($pair[0] ?? null));
                    $m3 = self::tension(self::num($pair[1] ?? null));
                    $out[] = $summary ? [$ms, $m2, $m3, $hr, $tmin, $tmax, $tprom, $etc, $uf, $vcc] : [$ms, $m2, $m3, $hr, $t, $etc, $uf, $vcc];
                    break;
                case 'pt':
                    $psi = !empty($e['psi']) || ($ms !== null && $ms < 0) ? self::PSI_ERROR : $ms;
                    $out[] = [$psi, $vcc];
                    break;
                case 'ht':
                    $out[] = $summary ? [$hr, $tmin, $tmax, $tprom, $vcc] : [$hr, $t, $vcc];
                    break;
                case 'two':
                    $out[] = [$ms, $hr, $vcc];
                    break;
                case 'one':
                    $out[] = [$ms, $vcc];
                    break;
                default:
                    $out[] = $summary ? [$ms, $hr, $tmin, $tmax, $tprom, $etc, $uf, $vcc] : [$ms, $hr, $t, $etc, $uf, $vcc];
            }
        }
        return $out;
    }

    /**
     * De un arreglo por sensor al formato interno de 8 valores (NAN = sin dato; T -127 y psi -1 → NAN;
     * Hr -1 se conserva: "no mide / falla", el resumen del día ya lo trata). Devuelve [flat, extras WM3].
     */
    public static function toSensorFlat(array $perSensor, array $types): array {
        $flat = [];
        $extras = [];
        foreach (array_values($types) as $i => $type) {
            $a = array_values(is_array($perSensor[$i] ?? null) ? $perSensor[$i] : []);
            $n = count($a);
            $f = fn(int $k) => self::toFloat($a[$k] ?? null);
            $ms = $hr = $tmin = $tmax = $tprom = $etc = $uf = $vcc = NAN;
            switch (self::kind($type)) {
                case 'wm3':
                    $sum = $n >= 10;
                    $ms = $f(0); $hr = $f(3);
                    $extras[$i] = [$f(1), $f(2)];
                    if ($sum) { $tmin = $f(4); $tmax = $f(5); $tprom = $f(6); $etc = $f(7); $uf = $f(8); $vcc = $f(9); }
                    else { $tmin = $tmax = $tprom = $f(4); $etc = $f(5); $uf = $f(6); $vcc = $f(7); }
                    break;
                case 'pt':
                    $ms = $f(0); $vcc = $f(1);
                    if ($ms < 0) $ms = NAN;
                    break;
                case 'ht':
                    if ($n >= 5) { $hr = $f(0); $tmin = $f(1); $tmax = $f(2); $tprom = $f(3); $vcc = $f(4); }
                    else { $hr = $f(0); $tmin = $tmax = $tprom = $f(1); $vcc = $f(2); }
                    break;
                case 'two':
                    $ms = $f(0); $hr = $f(1); $vcc = $f(2);
                    break;
                case 'one':
                    $ms = $f(0); $vcc = $f(1);
                    break;
                default:
                    if ($n >= 8) { $ms = $f(0); $hr = $f(1); $tmin = $f(2); $tmax = $f(3); $tprom = $f(4); $etc = $f(5); $uf = $f(6); $vcc = $f(7); }
                    else { $ms = $f(0); $hr = $f(1); $tmin = $tmax = $tprom = $f(2); $etc = $f(3); $uf = $f(4); $vcc = $f(5); }
            }
            foreach ([&$tmin, &$tmax, &$tprom] as &$t) if ($t === self::T_ERROR) $t = NAN;
            unset($t);
            array_push($flat, $ms, $hr, $tmin, $tmax, $tprom, $etc, $uf, $vcc);
        }
        return [$flat, $extras];
    }

    /**
     * Cualquier registro de dayLogs (versión 8 o anterior) como registro anterior: dataRaw de 8 valores por
     * sensor y dataWM3. Así el resumen del día funciona también el día en que se cambia de formato.
     */
    public static function asFlatLog($log): array {
        $arr = is_object($log) ? get_object_vars($log) : (array) $log;
        if (!self::isV8($arr)) return $arr;
        $types = $arr['sensorList'] ?? [];
        if (is_object($types)) $types = array_values(get_object_vars($types));
        $data = is_string($arr['dataRaw'] ?? null) ? json_decode($arr['dataRaw'], true) : null;
        [$flat, $extras] = self::toSensorFlat(is_array($data) ? $data : [], (array) $types);
        $arr['dataRaw'] = Util::json(array_map(fn($v) => is_nan($v) ? 'NaN' : $v, $flat)) ?? '[]';
        if ($extras) {
            $arr['dataWM3'] = json_encode(DayLogAggregator::wm3Field(array_filter($extras, fn($p) => !is_nan($p[0]) || !is_nan($p[1]))));
        }
        return $arr;
    }

    // ---------- Neveras, invernaderos y SCT ----------

    /**
     * Del arreglo plano del parser (valores por sensor, NAN = sin dato) a un arreglo por sensor.
     * @param int $vps valores por sensor en la trama (3: V1, V2, Vcc)
     */
    public static function fromColdRoom(array $flat, array $types, int $vps = 3): array {
        $out = [];
        foreach (array_values($types) as $i => $type) {
            $v1 = self::num($flat[$i * $vps] ?? null);
            $v2 = self::num($flat[$i * $vps + 1] ?? null, 1, true);
            $vcc = self::num($flat[$i * $vps + $vps - 1] ?? null);
            switch (self::kind($type)) {
                case 'ht':
                    $hr = $v1;
                    if ($hr !== null && ($hr < 0 || $hr > 100)) $hr = self::HR_ERROR;
                    $t = self::temperature($v2);
                    if ($hr === self::HR_ERROR && $t !== null) $t = self::T_ERROR;   // HT en falla: Hr -1 y T 0.0
                    $out[] = [$hr, $t, $vcc];
                    break;
                case 'pt':
                    $out[] = [$v1 !== null && $v1 < 0 ? self::PSI_ERROR : $v1, $vcc];
                    break;
                case 'one':
                    $out[] = [$v1, $vcc];
                    break;
                default:                                       // SCT, Irms, Fl y cualquier otro: V1, V2, Vcc
                    $out[] = [$v1, $v2, $vcc];
            }
        }
        return $out;
    }

    // ---------- Utilidades ----------

    /** Temperatura: -30 a 85 °C; -127, -999 o fuera de rango = -127 (error); null = sin dato. */
    public static function temperature(?float $t): ?float {
        if ($t === null) return null;
        if ($t < self::T_MIN || $t > self::T_MAX) return self::T_ERROR;
        return $t;
    }

    /** Tensión del WM: 0 a 240 cb; otro valor no es lectura. */
    private static function tension(?float $cb): ?float {
        return $cb !== null && $cb >= 0 && $cb <= 240 ? $cb : null;
    }

    /** Número redondeado, o null si es NAN / 'NaN' / vacío. $keepNotRead: conserva -127 / -999 como -127. */
    private static function num($v, int $decimals = 1, bool $keepNotRead = true): ?float {
        if ($v === null || $v === '' || $v === 'NaN' || $v === 'NAN' || !is_numeric($v)) return null;
        $f = (float) $v;
        if (is_nan($f) || is_infinite($f)) return null;
        if ($f === -999.0) return $keepNotRead ? self::T_ERROR : null;
        return round($f, $decimals);
    }

    private static function toFloat($v): float {
        return is_numeric($v) ? (float) $v : NAN;
    }
}
