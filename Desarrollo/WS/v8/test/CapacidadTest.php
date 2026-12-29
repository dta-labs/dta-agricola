<?php
declare(strict_types=1);
use PHPUnit\Framework\TestCase;

/** REQ-169 (hasta 20 sensores), REQ-170 (sistemas SCT), REQ-171 (operationMode), Ids de prueba. */
final class CapacidadTest extends TestCase {
    private function sensors(int $n): object {
        $s = (object) ['sensorNumber' => $n];
        for ($i = 0; $i < $n; $i++) $s->{"S$i"} = (object) ['id' => sprintf('0x%X', 0x1000 + $i), 'type' => 'SHT4'];
        return $s;
    }

    private function settings(int $n, string $type = 'Sensor', string $mode = '5'): object {
        return (object) ['key' => '1', 'type' => $type, 'operationMode' => $mode, 'zona' => -6, 'sensors' => $this->sensors($n)];
    }

    // ---------- REQ-169: posiciones ----------

    public function testTotalSensorsBetween10And20(): void {
        $this->assertSame(10, SystemSettings::totalSensors($this->settings(3)));
        $this->assertSame(10, SystemSettings::totalSensors($this->settings(10)));
        $this->assertSame(15, SystemSettings::totalSensors($this->settings(15)));
        $this->assertSame(20, SystemSettings::totalSensors($this->settings(20)));
        $this->assertSame(20, SystemSettings::totalSensors($this->settings(25)));
        $this->assertSame(10, SystemSettings::totalSensors((object) []));
    }

    public function testSensorParserReads20Sensors(): void {
        $raw = '[' . implode(',', array_fill(0, 20, '45.00,63,8.4,3.3')) . ']';
        $r = SensorDataParser::forSensor(20)->parse($raw);
        $this->assertCount(80, $r);
        $this->assertSame([45.0, 63.0, 8.4, 3.3], array_slice($r, 76, 4));
    }

    public function testGatewaySending20PositionsToA10SensorSystemKeeps10(): void {   // Compatibilidad
        $raw = '[60,4.5,3.6' . str_repeat(',', 19) . ']';                                  // 1 dato + 19 posiciones vacías
        $r = SensorDataParser::forNevera(SystemSettings::totalSensors($this->settings(3, 'Nevera')))->parse($raw);
        $this->assertCount(30, $r);
        $this->assertSame([60.0, 4.5, 3.6], array_slice($r, 0, 3));
    }

    public function testNeveraWith20SensorsStores60Values(): void {
        $fb = new FakeFirebase();
        $raw = '[' . implode(',', array_fill(0, 20, '60,4.5,3.6')) . ']';
        (new NeveraDbUpdater('9', new Request(['id' => '9', 'data' => $raw]), $fb, $this->settings(20, 'Nevera', '10'), fixedClock('2026-12-20 20:00', -6)))->process();
        $vals = json_decode($fb->writes()[0][2]['dataRaw'], true);           // REQ-186: un arreglo por sensor
        $this->assertCount(20, $vals);
        $this->assertSame([60, 4.5, 3.6], $vals[19]);
        $this->assertSame(20, $fb->writes()[0][2]['sensorCounter']);
    }

    public function testNeveraWith3SensorsStores3Sensors(): void {                // REQ-186: tamaño variable
        $fb = new FakeFirebase();
        (new NeveraDbUpdater('9', new Request(['id' => '9', 'data' => '[60,4.5,3.6]']), $fb, $this->settings(3, 'Nevera', '10'), fixedClock('2026-12-20 20:00', -6)))->process();
        $this->assertCount(3, json_decode($fb->writes()[0][2]['dataRaw'], true));
    }

    public function testSensorSystemWith20SensorsStores160Values(): void {
        $fb = new FakeFirebase();
        $raw = '[' . implode(',', array_fill(0, 20, '45.00,63,8.4,3.3')) . ']';
        (new SensorDbUpdater('1', new Request(['id' => '1', 'data' => $raw]), $fb, new FakeWeather(), $this->settings(20), fixedClock('2026-12-20 20:00', -6)))->process();
        $post = array_values(array_filter($fb->writes(), fn($w) => $w[0] === 'POST'))[0];
        $vals = json_decode($post[2]['dataRaw'], true);
        $this->assertCount(20, $vals);
        $this->assertEquals(45, $vals[19][0]);
        $this->assertSame('45', legacyRaw($post[2], 20)[152]);
    }

    public function testEmptyRecordHasTheSystemPositions(): void {
        $fb = new FakeFirebase();
        (new SensorDbUpdater('1', new Request(['id' => '1', 'data' => '[]']), $fb, new FakeWeather(), $this->settings(15), fixedClock('2026-12-20 20:00', -6)))->process();
        $this->assertCount(15, json_decode($fb->writes()[0][2]['dataRaw'], true));   // REQ-186: un arreglo por sensor
    }

    public function testSummaryWith20Sensors(): void {
        $vals = array_fill(0, 160, 'NAN');
        [$vals[152], $vals[153], $vals[156], $vals[159]] = ['50', '60', '7.5', '3.4'];
        $r = DayLogAggregator::summarize(['a' => (object) ['dataRaw' => json_encode($vals)]], [], 20);
        $this->assertCount(160, $r);
        $this->assertSame(50.0, $r[152]);
        $this->assertSame(3.4, $r[159]);
    }

    public function testSummaryAcceptsOldRecordsOf10SensorsWhenTheSystemGrew(): void {
        $old = array_fill(0, 80, 'NAN');
        [$old[0], $old[4], $old[7]] = ['20', '5', '3.6'];
        $new = array_fill(0, 120, 'NAN');
        [$new[0], $new[4], $new[7], $new[112]] = ['40', '7', '3.7', '33'];
        $r = DayLogAggregator::summarize(['a' => (object) ['dataRaw' => json_encode($old)], 'b' => (object) ['dataRaw' => json_encode($new)]], [], 15);
        $this->assertCount(120, $r);
        $this->assertSame(30.0, $r[0]);                                             // Promedio de los dos registros
        $this->assertSame(33.0, $r[112]);
    }

    // ---------- REQ-170: SCT ----------

    public function testSctProcessor(): void {
        $this->assertSame(DTA_WS_V8_URL . '/updateSctDB.php', SensorEndpoint::processorUrl($this->settings(2, 'SCT')));
    }

    public function testSctParserTwoPhases(): void {
        $r = SensorDataParser::forSct()->parse('[12.3,0.0,3.3,5.5,-1,3.4]');
        $this->assertSame([12.3, 0.0, 3.3, 5.5, -1.0, 3.4], array_slice($r, 0, 6));
        $this->assertCount(30, $r);
    }

    public function testSctParserRejectsInvalidBlock(): void {
        $r = SensorDataParser::forSct()->parse('[12,0.0,3.3,1.0,2.0,3.40]');                  // Sin decimal / Vcc con 2
        foreach (array_slice($r, 0, 6) as $v) $this->assertTrue(is_nan($v));
    }

    public function testSctRecordInLogs(): void {
        $fb = new FakeFirebase();
        (new SctDbUpdater('7', new Request(['id' => '7', 'data' => '[12.3,-1,3.3]', 'lo' => '[1,0]', 'si' => '20']), $fb, $this->settings(1, 'SCT'), fixedClock('2026-12-20 20:00', -6)))->process();
        $w = $fb->writes()[0];
        $this->assertSame(['POST', 'systems/7/logs'], [$w[0], $w[1]]);
        $vals = json_decode($w[2]['dataRaw'], true);
        $this->assertEquals([12.3, -1, 3.3], $vals[0]);
        $this->assertSame('[1,0]', $w[2]['lo']);
    }

    public function testSctDiscovery(): void {
        $fb = new FakeFirebase();
        (new SctDbUpdater('7', new Request(['id' => '7', 'data' => '[0x42000001,0x1A2B3C4D]']), $fb, $this->settings(0, 'SCT', '0'), fixedClock('2026-12-20 20:00', -6)))->process();
        $this->assertSame(2, $fb->writes()[0][2]->sensors->sensorNumber);
    }

    // ---------- Ids de prueba de los nodos (0x7E57 + tipo + número, hexadecimales) ----------

    public function testTestIdsAreSentToTheGatewayAsIs(): void {
        $s = $this->settings(2, 'Sensor', '30');
        $s->sensors->S0->id = '0x7E571001';
        $s->sensors->S1->id = '0x7E573001';
        $this->assertSame('"30"0x7E571001"0x7E573001"', SensorEndpoint::deviceResponse($s, fixedClock('2026-12-20 20:00', -6)));
    }

    public function testTestIdsAreAcceptedInDiscovery(): void {
        $s = SensorDiscovery::applySensor($this->settings(0), ['0x7E571001', '0x7E572001']);
        $this->assertSame('0x7E571001', $s->sensors->S0->id);
        $this->assertSame(2, $s->sensors->sensorNumber);
        $fb = new FakeFirebase();
        (new SctDbUpdater('7', new Request(['id' => '7', 'data' => '[0x7E574001,0x7E574002]']), $fb, $this->settings(0, 'SCT', '0'), fixedClock('2026-12-20 20:00', -6)))->process();
        $this->assertSame('0x7E574002', $fb->writes()[0][2]->sensors->S1->id);
    }

    // ---------- v8: separada de v7 ----------

    public function testV8CallsItsOwnProcessors(): void {         // No debe lanzar los procesadores de v7 (10 sensores)
        $this->assertSame('https://dtaamerica.com/ws/v8', DTA_WS_V8_URL);
        $this->assertStringStartsWith('https://dtaamerica.com/ws/v8/', SensorEndpoint::processorUrl($this->settings(2, 'Sensor')));
        $this->assertFalse(defined('DTA_WS_V7_URL'));
    }

    // ---------- REQ-171: operationMode ----------

    private function freq(string $mode, string $utc): int {
        return SensorEndpoint::frequency($this->settings(2, 'Sensor', $mode), fixedClock($utc, -6));
    }

    public function testMode10DependsOnTheHour(): void {
        $this->assertSame(10, $this->freq('10', '2026-12-20 12:00'));             // 06:00 local
        $this->assertSame(30, $this->freq('10', '2026-12-20 13:00'));             // 07:00 local
    }

    public function testModeAbove30IsUsedAsIs(): void {
        $this->assertSame(31, $this->freq('31', '2026-12-20 12:00'));
        $this->assertSame(45, $this->freq('45', '2026-12-20 12:00'));
        $this->assertSame(60, $this->freq('60', '2026-12-20 20:00'));
        $this->assertSame(120, $this->freq('120', '2026-12-20 20:00'));
        $this->assertSame('"60"0x1000"0x1001"', SensorEndpoint::deviceResponse($this->settings(2, 'Sensor', '60'), fixedClock('2026-12-20 20:00', -6)));
    }

    public function testOtherModesUnchanged(): void {
        $this->assertSame(0, $this->freq('0', '2026-12-20 12:00'));
        $this->assertSame(30, $this->freq('30', '2026-12-20 12:00'));
        $this->assertSame(15, $this->freq('15', '2026-12-20 12:00'));
    }

    public function testResponseWith20SensorsFitsTheGateway(): void {
        $s = $this->settings(20, 'Sensor', '144');
        for ($i = 0; $i < 20; $i++) $s->sensors->{"S$i"}->id = sprintf('0x28F1D1930000%04X', 0xA1 + $i);
        $this->assertTrue(strlen(SensorEndpoint::deviceResponse($s, fixedClock('2026-12-20 12:00'))) <= 420);   // HTTPREAD del gateway
    }
}
