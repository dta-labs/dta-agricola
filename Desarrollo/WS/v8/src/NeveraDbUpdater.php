<?php
declare(strict_types=1);

/**
 * updateNeveraDB.php — procesa las lecturas de los sistemas "Nevera" e "Invernadero"
 * (3 valores por sensor) y las agrega directamente a logs (no usan dayLogs).
 *
 * data=[...] → registro nuevo en logs (con lo, si llega).
 * data=[]    → si ya hay un registro en logs: se actualiza su date y su lo; si no hay ninguno, se crea uno vacío.
 * lo = ciclos que el gateway lleva sin recibir de cada sensor (negativo = sin datos).
 * REQ-186: registro versión 8 (RecordV8): version, sensorCounter, sensorList y un arreglo por sensor
 * (HT/SHT2: Hr, T, Vcc · PT/Psi: psi, Vcc · Contact: V1, Vcc · SCT/Irms/Fl y otros: V1, V2, Vcc).
 */
class NeveraDbUpdater {
    protected FirebaseClient $db;
    protected Request $req;
    protected string $id;
    protected object $settings;
    protected string $date;

    public function __construct(string $id, Request $req, FirebaseClient $db, ?object $settings = null, ?LocalClock $clock = null) {
        $this->id = $id;
        $this->req = $req;
        $this->db = $db;
        $this->settings = $settings ?? SystemSettings::load($db, $id);
        $this->date = ($clock ?? SystemSettings::clock($this->settings))->logDate();
    }

    public function process(): void {
        if (!$this->req->has('data')) return;
        $raw = $this->req->get('data');

        if (SystemSettings::isDiscoveryMode($this->settings)) {
            if ($raw === '[]') return;
            $this->db->put("systems/{$this->id}/settings", SensorDiscovery::applyNevera($this->settings, SensorDiscovery::tokens($raw)));
            return;
        }

        $path = "systems/{$this->id}/logs";
        if ($raw === '[]') {
            $last = $this->db->getLastEntry($path);
            if ($last === null) {
                $this->db->post($path, $this->recordOf(RecordV8::emptyData(SystemSettings::sensorTypes($this->settings), true)));
                return;
            }
            $changes = ['date' => $this->date];
            $lo = $this->req->lo();
            if ($lo !== null) $changes['lo'] = $lo;
            $this->db->patch("$path/{$last['key']}", $changes);
            return;
        }

        $parser = $this->parser();
        $data = $parser->withoutStale($parser->parse($raw), $this->req->loValues());   // REQ-185: lo < 1 = sin dato nuevo
        $this->db->post($path, $this->buildRecord($data));
    }

    /** Perfil de los valores: 3 por sensor (Hr, T, Vcc), en 10 a 20 posiciones (REQ-169) */
    protected function parser(): SensorDataParser {
        return SensorDataParser::forNevera(SystemSettings::totalSensors($this->settings));
    }

    /** REQ-186: del arreglo plano del parser (3 valores por posición) al registro versión 8. */
    public function buildRecord(array $data): array {
        $types = SystemSettings::sensorTypes($this->settings);
        return $this->recordOf(RecordV8::fromColdRoom($data, $types, $this->parser()->valuesPerSensor()));
    }

    /** @param array $perSensor un arreglo por sensor */
    protected function recordOf(array $perSensor): array {
        $record = [
            'date'      => $this->date,
            'dataRaw'   => Util::json($perSensor) ?? '[]',   // REQ-191
        ] + RecordV8::header(SystemSettings::sensorTypes($this->settings)) + [
            'signal'    => $this->req->get('si'),
            'qos'       => $this->req->get('qos'),
            'reception' => $this->req->get('rx'),
        ];
        $lo = $this->req->lo();
        if ($lo !== null) $record['lo'] = $lo;
        return $record;
    }
}
