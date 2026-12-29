<?php
declare(strict_types=1);

/**
 * updateSensorDB.php — procesa las lecturas de un sistema "Sensor".
 *
 * data=[...]  → valida, completa faltantes y guarda en dayLogs. REQ-185: con lo=, las posiciones con lo < 1 (lectura
 *               repetida o vieja) cuentan como faltantes; si ninguna es nueva se procesa como data=[]. Las alertas las mandan las Cloud Functions
 *               de Firebase (FCM) al crearse el registro.
 * data=[]     → sin registros en dayLogs: crea uno vacío. Si el último registro es vacío: solo actualiza su
 *               date. Si el último registro tiene valores: no hace nada. (No se rellena nada.)
 * operationMode="0" → modo descubrimiento de sensores.
 *
 * REQ-186: los registros son versión 8 (RecordV8): version, sensorCounter, sensorList y un arreglo por sensor con los
 * campos de su tipo. Internamente se sigue calculando con 8 valores por sensor (relleno, ETc, resumen del día).
 */
class SensorDbUpdater {

    private FirebaseClient $db;
    private WeatherService $weather;
    private Request $req;
    private string $id;
    private object $settings;
    private LocalClock $clock;
    private string $date;
    /** @var array|null  dayLogs leídos una sola vez por petición */
    private $dayLogs = false;
    private ?SensorFallback $fallback = null;

    public function __construct(string $id, Request $req, FirebaseClient $db, WeatherService $weather, ?object $settings = null, ?LocalClock $clock = null) {
        $this->id = $id;
        $this->req = $req;
        $this->db = $db;
        $this->weather = $weather;
        $this->settings = $settings ?? SystemSettings::load($db, $id);
        $this->clock = $clock ?? SystemSettings::clock($this->settings);
        $this->date = $this->clock->logDate();
    }

    public function process(): void {
        if (!$this->req->has('data')) return;
        $raw = $this->req->get('data');

        if (SystemSettings::isDiscoveryMode($this->settings)) {
            $updated = SensorDiscovery::applySensor($this->settings, SensorDiscovery::tokens($raw));
            if ($updated !== null) $this->db->put("systems/{$this->id}/settings", $updated);
            return;
        }

        if ($raw === '[]') {
            $this->processEmptyData();
            return;
        }

        $parser = SensorDataParser::forSensorTypes($this->sensorTypes(), $this->total());   // REQ-173: WM3 con 6 valores
        $data = $parser->parse($raw);
        $lo = $this->req->loValues();                  // REQ-185: solo las lecturas nuevas (lo >= 1)
        if ($lo !== null) {
            if (!SensorDataParser::hasNewData($lo, $this->total())) {
                $this->processEmptyData();             // Ninguna nueva: como data=[] (no se repite la anterior)
                return;
            }
            $data = $parser->withoutStale($data, $lo);
        }
        $errors = $this->sensorErrors($data);         // REQ-186: errores que informó cada sensor (antes de rellenar)
        $data = $this->replaceUnmeasuredHumidity($data);
        $data = $this->fallback()->fill($data);
        $this->saveDayLog($this->buildRecord($data, $parser->extras(), $errors));
    }

    /** @return array<string, object> */
    private function dayLogs(): array {
        if ($this->dayLogs === false) {
            $res = $this->db->get("systems/{$this->id}/dayLogs");
            $this->dayLogs = is_object($res) ? get_object_vars($res) : [];
        }
        return $this->dayLogs;
    }

    private function lastDayLogDate(): ?string {
        $logs = $this->dayLogs();
        if (!$logs) return null;
        $last = end($logs);
        return is_object($last) && isset($last->date) ? (string) $last->date : null;
    }

    /**
     * data=[] (el gateway no tiene lecturas):
     *   - sin registros en dayLogs                   → crea un registro vacío (todo NAN);
     *   - el último registro es de otro día          → cambio de fecha: resumen del día anterior en logs (como
     *                                                  siempre), se vacía dayLogs y se crea el vacío de hoy;
     *   - mismo día y el último registro es vacío    → solo actualiza su date;
     *   - mismo día y el último registro tiene valores → no hace nada.
     */
    private function processEmptyData(): void {
        $empty = $this->record($this->date, RecordV8::emptyData($this->v8Types()));
        $logs = $this->dayLogs();
        if (!$logs) {
            $this->db->post("systems/{$this->id}/dayLogs", $empty);
            return;
        }

        $keys = array_keys($logs);
        $lastKey = (string) end($keys);
        $last = $logs[$lastKey];
        $lastDate = is_object($last) && isset($last->date) ? (string) $last->date : '';

        if (substr($lastDate, 0, 8) !== substr($this->date, 0, 8)) {
            $this->saveDayLog($empty);   // cambio de fecha: resumen + dayLogs nuevo con el registro vacío
            return;
        }
        if (self::isEmptyRecord($last)) {
            $this->db->put("systems/{$this->id}/dayLogs/$lastKey/date", $this->date);
        }
        // REQ-147: el lo del gateway se actualiza siempre en el ultimo registro del dia (aunque no haya lecturas)
        $lo = $this->req->lo();
        if ($lo !== null) $this->db->put("systems/{$this->id}/dayLogs/$lastKey/lo", $lo);
    }

    /** Registro sin ningún valor numérico en dataRaw (todo NAN/NaN/null/vacío; versión 8: arreglos por sensor). */
    public static function isEmptyRecord($log): bool {
        $raw = is_object($log) ? ($log->dataRaw ?? null) : null;
        $values = is_string($raw) ? json_decode($raw, true) : null;
        if (!is_array($values)) return false;
        $empty = true;
        array_walk_recursive($values, function ($v) use (&$empty) { if (is_numeric($v)) $empty = false; });
        return $empty;
    }

    /** REQ-186: tipos de los sensores configurados (sensorList del registro). */
    private function v8Types(): array {
        return SystemSettings::sensorTypes($this->settings);
    }

    /**
     * REQ-186: errores que informó cada sensor en la lectura (4 valores por sensor: Ms, Hr, T, Vcc):
     *   hr: Hr = -1 (sin sensor de humedad o en falla) · t: T = -127 / -999 o fuera de -30 a 85 °C · psi: PT con -1.
     * La lectura con error se rellena para calcular ETc y UF (como antes), pero el registro guarda el código.
     */
    private function sensorErrors(array &$data): array {
        $errors = [];
        foreach ($this->v8Types() as $i => $type) {
            $hr = $data[$i * 4 + 1] ?? NAN;
            $t = $data[$i * 4 + 2] ?? NAN;
            $e = ['hr' => $hr === -1.0, 't' => !is_nan($t) && ($t < RecordV8::T_MIN || $t > RecordV8::T_MAX), 'psi' => false];
            if (RecordV8::kind($type) === 'pt') {
                $e = ['hr' => false, 't' => false, 'psi' => !is_nan($data[$i * 4] ?? NAN) && $data[$i * 4] < 0];
                if ($e['psi']) $data[$i * 4] = NAN;
            }
            if ($e['t']) $data[$i * 4 + 2] = NAN;
            $errors[$i] = $e;
        }
        return $errors;
    }

    /** HR = -1 (el sensor no mide HR) se trata como valor faltante y sigue el respaldo normal. */
    private function replaceUnmeasuredHumidity(array $data): array {
        $count = SystemSettings::sensorCount($this->settings);
        for ($i = 0; $i < $count; $i++) {
            $k = $i * 4 + 1;
            if (isset($data[$k]) && $data[$k] === DTA_HR_NOT_MEASURED) {
                $data[$k] = NAN;   // faltante: promedio del mismo tipo → estación → OpenWeatherMap → Open-Meteo
            }
        }
        return $data;
    }

    /** REQ-169: posiciones del sistema (10 a 20) */
    private function total(): int {
        return SystemSettings::totalSensors($this->settings);
    }

    private function fallback(): SensorFallback {
        return $this->fallback ??= new SensorFallback($this->settings, $this->weather, $this->clock);
    }

    /** REQ-186: registro versión 8. $extras = Ms2/Ms3 de los WM3, $errors = sensorErrors(). */
    public function buildRecord(array $data, array $extras = [], array $errors = []): array {
        $settings = $this->settings;
        $expanded = DayLogAggregator::expand($data, function (int $i, float $t, float $hr) use ($settings): float {
            $sensor = SystemSettings::sensor($settings, $i);
            [$lat, $lon] = $this->fallback()->coordinates($i);   // del sensor o, si no tiene, del sistema
            // REQ-188: "No asociar" = sin datos meteorológicos externos (la ETc usa sus valores por defecto)
            $weather = $sensor && SensorNetwork::weatherSource($settings) !== 'none' ? $this->weather->current($lat, $lon) : null;
            return Agronomy::etc($t, $hr, $weather, $sensor, $settings);
        }, $this->total());
        return $this->record($this->date, RecordV8::fromSensorFlat($expanded, $extras, $this->v8Types(), false, $errors));
    }

    /** $dataRaw: un arreglo por sensor (versión 8). */
    private function record(string $date, array $dataRaw, bool $withLo = true): array {
        $record = [
            'date'      => $date,
            'dataRaw'   => Util::json($dataRaw) ?? '[]',     // REQ-191
        ] + RecordV8::header($this->v8Types()) + [
            'signal'    => $this->req->get('si'),
            'qos'       => $this->req->get('qos'),
            'reception' => $this->req->get('rx'),
        ];
        // REQ-147: lo = ciclos que el gateway lleva sin recibir de cada sensor (negativo = sin datos), como en neveras
        $lo = $this->req->lo();
        if ($withLo && $lo !== null) $record['lo'] = $lo;
        return $record;
    }

    /** REQ-146: tipo de cada sensor (S0..S19) para el resumen del día. */
    private function sensorTypes(): array {
        $types = [];
        for ($i = 0; $i < $this->total(); $i++) {
            $sensor = SystemSettings::sensor($this->settings, $i);
            $types[$i] = $sensor && isset($sensor->type) ? (string) $sensor->type : '';
        }
        return $types;
    }

    /**
     * Mismo día → se agrega a dayLogs.
     * Cambio de día → resumen del día anterior a logs, se vacía dayLogs y se agrega el nuevo.
     */
    private function saveDayLog(array $record): void {
        $path = "systems/{$this->id}/dayLogs";
        $lastDate = $this->lastDayLogDate();
        $logs = $this->dayLogs();

        if (!$logs || ($lastDate !== null && substr($lastDate, 0, 8) === substr($record['date'], 0, 8))) {
            $this->db->post($path, $record);
            return;
        }

        $lastDay = $lastDate !== null ? substr($lastDate, 0, 8) : '';
        // REQ-186: registros del día en el formato interno (los de versión 8 y los anteriores, el día del cambio)
        $flatLogs = array_map([RecordV8::class, 'asFlatLog'], $logs);
        $flat = DayLogAggregator::summarize($flatLogs, $this->sensorTypes(), $this->total());
        $extras = [];
        foreach (DayLogAggregator::summarizeWm3($flatLogs) as $key => $pair) {   // REQ-173: promedio de Ms2 y Ms3
            $extras[(int) substr((string) $key, 1)] = [is_numeric($pair[0]) ? (float) $pair[0] : NAN, is_numeric($pair[1]) ? (float) $pair[1] : NAN];
        }
        $summary = $this->record(($lastDay ?: date('Ymd')) . ' 0000am', RecordV8::fromSensorFlat($flat, $extras, $this->v8Types(), true), false);
        // REQ-186: el resumen tiene los mismos campos que cada envío; signal, qos, reception y lo son los del último
        // registro del día que se cierra (no los del envío que lo cierra, que ya es del día siguiente)
        $last = end($logs);
        $last = is_object($last) ? get_object_vars($last) : (array) $last;
        foreach (['signal', 'qos', 'reception', 'lo'] as $k) {
            if (isset($last[$k]) && is_scalar($last[$k]) && $last[$k] !== '') $summary[$k] = $last[$k];
        }
        $this->db->delete($path);
        $this->db->post("systems/{$this->id}/logs", $summary);
        $this->db->post($path, $record);
    }
}
