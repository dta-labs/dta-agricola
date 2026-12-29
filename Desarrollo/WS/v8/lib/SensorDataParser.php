<?php
declare(strict_types=1);

/**
 * Convierte el parámetro "data" del gateway ("[v,v,v,v,,v,...]") en un
 * arreglo de floats de longitud fija (sensores × valores por sensor).
 *
 * - Un campo vacío = sensor que no respondió ⇒ bloque de NaN.
 * - Un bloque incompleto o con valores fuera de formato/rango ⇒ bloque de NaN.
 *
 * Es el algoritmo de fillEmptyData() de updateSensorDB/updateNeveraDB v6,
 * unificado y con el perfil de validación como parámetro.
 */
class SensorDataParser {
    private int $totalSensors;
    private int $valuesPerSensor;
    /** @var array<int, callable(string):bool> */
    private array $validators;
    /**
     * REQ-173/185: sensores con otro perfil (índice => ['validators' => [...], 'place' => fn(array $block): array]).
     * 'place' devuelve [valores en las posiciones de siempre, extras o null]: WM3 (6 valores), PT (psi, -1, -1),
     * HT (Hr, T: 3 valores en una red de sensores).
     */
    private array $sensorProfiles = [];
    /** REQ-185/186: [índice de Hr, índice de T] cuando Hr = -1 anula la T (sensor HT/SHT en falla: envía T 0.0) → T = -127 */
    private ?array $hrFailureVoidsT = null;
    /** REQ-173: valores adicionales leídos (índice del sensor => [Ms2, Ms3] del WM3) */
    private array $extras = [];

    /** Perfil "Sensor": humedad de suelo, HR, temperatura, Vcc */
    public static function forSensor(int $totalSensors = DTA_TOTAL_SENSORS): self {
        return new self($totalSensors, [
            fn(string $v): bool => self::isMs($v),
            fn(string $v): bool => self::isIntegerInRange($v, -1, 100),
            fn(string $v): bool => self::isTemperature($v),
            fn(string $v): bool => self::isDecimalInRange($v, 1, 2.0, 6.0),
        ]);
    }

    /**
     * REQ-185 Temperatura: con 1 decimal (-50.0 a 125.0), "-1" (así la envían algunos nodos; es -1 °C, un valor
     * real) o las marcas de "no leída" -127 / -999, que se aceptan para no perder el resto del bloque y luego
     * quedan como NaN (Util::cleanReading).
     */
    public static function isTemperature(string $v): bool {
        return $v === '-1' || self::isDecimalInRange($v, 1, -50.0, 125.0) || self::isNotRead($v);
    }

    /** REQ-185: -127 (DS18B20 / nodos v1.1) o -999: el sensor no dio lectura */
    public static function isNotRead(string $v): bool {
        return preg_match('/^-(127|999)(\.0+)?$/D', $v) === 1;
    }

    /**
     * REQ-173 Red de sensores con tipos mezclados: cada sensor con el perfil de su tipo. El WM3 envía
     * Ms1,Ms2,Ms3,Hr,T,Vcc (Ms 0–240 cb, enteros o con 2 decimales, REQ-174): en el resultado ocupa las 4 posiciones de siempre
     * (Ms1, Hr, T, Vcc) y Ms2, Ms3 quedan en extras().
     * @param array<int, string> $types tipo de cada sensor (S0, S1...)
     */
    public static function forSensorTypes(array $types, int $totalSensors = DTA_TOTAL_SENSORS): self {
        $p = self::forSensor($totalSensors);
        foreach ($types as $i => $type) {
            $profile = self::profileFor(SensorType::canonical($type));
            if ($profile !== null) $p->sensorProfiles[(int) $i] = $profile;
        }
        return $p;
    }

    /**
     * REQ-185: perfil por tipo en una red de sensores. Cada sensor ocupa siempre 4 posiciones (Ms, Hr, T, Vcc);
     * lo que cambia es cuántos valores manda y a cuál corresponde cada uno.
     *   WM3: Ms1,Ms2,Ms3,Hr,T,Vcc → Ms1,Hr,T,Vcc (+ Ms2, Ms3 aparte)
     *   PT:  psi,-1,-1,Vcc        → psi,NaN,NaN,Vcc (los -1 no son Hr ni T: solo rellenan la trama)
     *   HT:  Hr,T,Vcc             → NaN,Hr,T,Vcc (Hr = -1: sensor en falla, la T que manda no es lectura)
     * Los demás tipos (WM, SHT4, Ms...): 4 valores tal cual.
     */
    private static function profileFor(string $type): ?array {
        $vcc = fn(string $v): bool => self::isDecimalInRange($v, 1, 2.0, 6.0);
        $hr = fn(string $v): bool => self::isIntegerInRange($v, -1, 100);
        $num = fn(string $v): bool => preg_match('/^-?\d+(\.\d+)?$/D', $v) === 1;
        switch ($type) {
            case 'WM3':
                return ['validators' => self::wm3Validators(), 'place' => fn(array $b): array =>
                    [[(float) $b[0], (float) $b[3], (float) $b[4], (float) $b[5]], [(float) $b[1], (float) $b[2]]]];
            case 'PT':
                return ['validators' => [fn(string $v): bool => self::isPsi($v), $num, $num, $vcc], 'place' => fn(array $b): array =>
                    [[(float) $b[0], NAN, NAN, (float) $b[3]], null]];   // psi -1 = falla: lo marca el registro (REQ-186)
            case 'HT':
                return ['validators' => [$hr, fn(string $v): bool => self::isTemperature($v), $vcc], 'place' => fn(array $b): array =>
                    [[NAN, (float) $b[0], $b[0] === '-1' ? -127.0 : (float) $b[1], (float) $b[2]], null]];   // -127 = error (REQ-186)
        }
        return null;
    }

    /** REQ-185 Presión (psi) del PT: -1 (falla) a 1000, entera o con 1 o 2 decimales */
    public static function isPsi(string $v): bool {
        if (preg_match('/^-?\d+(\.\d{1,2})?$/D', $v) !== 1) return false;
        $n = (float) $v;
        return $n >= -1.0 && $n <= 1000.0;
    }

    /** Perfil del WM3: Ms1, Ms2, Ms3 (0–240 cb, enteros o con 2 decimales), HR, temperatura, Vcc */
    private static function wm3Validators(): array {
        $ms = fn(string $v): bool => self::isMs($v);
        return [
            $ms, $ms, $ms,
            fn(string $v): bool => self::isIntegerInRange($v, -1, 100),
            fn(string $v): bool => self::isTemperature($v),
            fn(string $v): bool => self::isDecimalInRange($v, 1, 2.0, 6.0),
        ];
    }

    /** REQ-173: [índice del sensor => [Ms2, Ms3]] de los WM3 con lectura válida en el último parse() */
    public function extras(): array {
        return $this->extras;
    }

    /** Perfil "Nevera": HR, temperatura, Vcc */
    public static function forNevera(int $totalSensors = DTA_TOTAL_SENSORS): self {
        $p = new self($totalSensors, [
            fn(string $v): bool => self::isIntegerInRange($v, -1, 100),
            fn(string $v): bool => self::isDecimalInRange($v, 1, -50.0, 125.0) || self::isNotRead($v),
            fn(string $v): bool => self::isDecimalInRange($v, 1, 2.0, 6.0),
        ]);
        $p->hrFailureVoidsT = [0, 1];   // REQ-185: el HT en falla manda Hr = -1 y T = 0.0; esa T no es lectura
        return $p;
    }

    /** REQ-170 Perfil "SCT": corriente eficaz de 2 fases y Vcc. "-1" = fase sin sensor (nodos con un solo SCT-013) */
    public static function forSct(int $totalSensors = DTA_TOTAL_SENSORS): self {
        $irms = fn(string $v): bool => $v === '-1' || self::isDecimalInRange($v, 1, 0.0, 100.0);   // Mismo rango que valida el Gateway Universal
        return new self($totalSensors, [
            $irms,
            $irms,
            fn(string $v): bool => self::isDecimalInRange($v, 1, 2.0, 6.0),
        ]);
    }

    public function __construct(int $totalSensors, array $validators) {
        $this->totalSensors = $totalSensors;
        $this->validators = array_values($validators);
        $this->valuesPerSensor = count($this->validators);
    }

    public function valuesPerSensor(): int {
        return $this->valuesPerSensor;
    }

    public function totalValues(): int {
        return $this->totalSensors * $this->valuesPerSensor;
    }

    public function parse(string $rawData): array {
        $total = $this->totalValues();
        $vps = $this->valuesPerSensor;
        $this->extras = [];
        $rawData = trim(trim($rawData), '[]');

        if ($rawData === '') {
            return array_fill(0, $total, NAN);
        }

        $tokens = array_map('trim', explode(',', $rawData));
        $count = count($tokens);
        $result = [];
        $cursor = 0;

        while ($cursor < $count && count($result) < $total) {
            if ($tokens[$cursor] === '') {
                $this->appendEmpty($result);
                $cursor++;
                continue;
            }

            $sensor = intdiv(count($result), $vps);
            $profile = $this->sensorProfiles[$sensor] ?? null;
            $validators = $profile['validators'] ?? $this->validators;
            $len = count($validators);                         // Valores que envía este sensor (REQ-173/185)
            $block = array_slice($tokens, $cursor, $len);
            if (count($block) === $len && $this->isValidBlock($block, $validators)) {
                if ($profile !== null) {                       // WM3, PT, HT: cada valor a su posición
                    [$values, $extra] = ($profile['place'])($block);
                    foreach ($values as $v) $result[] = $v;
                    if ($extra !== null) $this->extras[$sensor] = $extra;
                } else {
                    foreach ($block as $v) $result[] = (float) $v;
                }
                $cursor += $len;
                continue;
            }

            // Bloque incompleto o inválido: se consume hasta el primer hueco.
            $this->appendEmpty($result);
            $consumed = 0;
            while ($consumed < $len && ($cursor + $consumed) < $count && $tokens[$cursor + $consumed] !== '') {
                $consumed++;
            }
            $cursor += max(1, $consumed);
        }

        if (count($result) < $total) {
            $result = array_pad($result, $total, NAN);
        }
        $result = array_slice($result, 0, $total);
        if ($this->hrFailureVoidsT !== null) {
            [$h, $t] = $this->hrFailureVoidsT;
            for ($i = 0; $i < $this->totalSensors; $i++) {
                if (($result[$i * $vps + $h] ?? NAN) === -1.0) $result[$i * $vps + $t] = -127.0;
            }
        }
        return $result;
    }

    /**
     * REQ-185: el gateway manda en data= la ÚLTIMA lectura conocida de cada posición, aunque sea de hace horas;
     * lo= dice si es nueva: 1 nueva, 0 la misma de la vez anterior, negativo = envíos sin datos. Las posiciones
     * con lo < 1 quedan sin dato (NaN), igual que un sensor que no respondió. Una posición que no viene en lo
     * cuenta como sin dato nuevo. Sin lo (gateways anteriores) no cambia nada.
     * @param int[]|null $lo
     */
    public function withoutStale(array $data, ?array $lo): array {
        if ($lo === null) return $data;
        $vps = $this->valuesPerSensor;
        for ($i = 0; $i < $this->totalSensors; $i++) {
            if (($lo[$i] ?? 0) >= 1) continue;
            for ($j = 0; $j < $vps; $j++) $data[$i * $vps + $j] = NAN;
            unset($this->extras[$i]);
        }
        return $data;
    }

    /** REQ-185: ¿alguna de las primeras $positions posiciones trae dato nuevo (lo >= 1)? */
    public static function hasNewData(array $lo, int $positions): bool {
        foreach (array_slice($lo, 0, $positions) as $v) {
            if ($v >= 1) return true;
        }
        return false;
    }

    private function appendEmpty(array &$result): void {
        for ($i = 0; $i < $this->valuesPerSensor; $i++) {
            $result[] = NAN;
        }
    }

    private function isValidBlock(array $block, ?array $validators = null): bool {
        foreach ($validators ?? $this->validators as $i => $validate) {
            if (!$validate($block[$i])) return false;
        }
        return true;
    }

    /**
     * REQ-174 Humedad de suelo / tensión (Ms) de 0 a 240: con 2 decimales (WM y sensores que ya están en campo,
     * "120.00") o entera (sensores nuevos que la envían como byte, "120"; p. ej. el WM3). Otro número de
     * decimales ("12.5") no se acepta, como antes.
     */
    public static function isMs(string $value): bool {
        return self::isDecimalInRange($value, 2, 0.0, 240.0) || self::isIntegerInRange($value, 0, 240);
    }

    public static function isDecimalInRange(string $value, int $decimals, float $min, float $max): bool {
        if (preg_match('/^-?\d+\.\d{' . $decimals . '}$/D', $value) !== 1) return false;
        $n = (float) $value;
        return is_finite($n) && $n >= $min && $n <= $max;
    }

    public static function isIntegerInRange(string $value, int $min, int $max): bool {
        if (preg_match('/^-?\d+$/D', $value) !== 1) return false;
        $n = filter_var($value, FILTER_VALIDATE_INT);
        return $n !== false && $n >= $min && $n <= $max;
    }
}
