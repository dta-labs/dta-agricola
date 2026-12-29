<?php
declare(strict_types=1);
use PHPUnit\Framework\TestCase;

/** REQ-173 WM3 (3 tensiómetros) mezclado en una red de sensores: Ms1,Ms2,Ms3,Hr,T,Vcc. */
final class Wm3Test extends TestCase {
    private function system(array $types): object {
        $s = (object) ['key' => '1', 'type' => 'Sensor', 'operationMode' => '30', 'zona' => -6,
                       'sensors' => (object) ['sensorNumber' => count($types)]];
        foreach ($types as $i => $t) $s->sensors->{"S$i"} = (object) ['id' => sprintf('0x%X', $i + 1), 'type' => $t];
        return $s;
    }

    private function process(object $settings, string $data, array $db = []): FakeFirebase {
        $fb = new FakeFirebase($db);
        (new SensorDbUpdater('1', new Request(['id' => '1', 'data' => $data]), $fb, new FakeWeather(), $settings,
            fixedClock('2026-12-20 20:00', -6)))->process();
        return $fb;
    }

    public function testParserReadsMixedSensors(): void {
        $p = SensorDataParser::forSensorTypes(['WM', 'WM3', 'SHT4'], 3);
        $r = $p->parse('[120.00,55,18.5,3.7,35,40,50,60,19.0,3.8,30.00,-1,20.0,3.6]');
        $this->assertSame([120.0, 55.0, 18.5, 3.7], array_slice($r, 0, 4));
        $this->assertSame([35.0, 60.0, 19.0, 3.8], array_slice($r, 4, 4));      // WM3: Ms1, Hr, T, Vcc
        $this->assertSame([30.0, -1.0, 20.0, 3.6], array_slice($r, 8, 4));
        $this->assertSame([1 => [40.0, 50.0]], $p->extras());
    }

    public function testEmptyAndInvalidWm3KeepTheOthersAligned(): void {
        $p = SensorDataParser::forSensorTypes(['WM3', 'WM3', 'WM'], 3);
        $r = $p->parse('[,241,40,50,60,19.0,3.8,120.00,55,18.5,3.7]');         // S0 vacío, S1 Ms1 fuera de rango
        $this->assertNan($r[0]);
        $this->assertNan($r[4]);
        $this->assertSame([120.0, 55.0, 18.5, 3.7], array_slice($r, 8, 4));
        $this->assertSame([], $p->extras());
    }

    public function testWm3AcceptsMsWithTwoDecimalsToo(): void {                // REQ-174
        $p = SensorDataParser::forSensorTypes(['WM3'], 1);
        $r = $p->parse('[35.00,40.50,50,60,19.0,3.8]');
        $this->assertSame([35.0, 60.0, 19.0, 3.8], array_slice($r, 0, 4));
        $this->assertSame([0 => [40.5, 50.0]], $p->extras());
        $this->assertNan(SensorDataParser::forSensorTypes(['WM3'], 1)->parse('[35.5,40,50,60,19.0,3.8]')[0]);   // 1 decimal: no
    }

    public function testSystemsWithoutWm3AreUnchanged(): void {
        $raw = '[120.00,55,18.5,3.7,30.00,-1,20.0,3.6]';
        $this->assertSame(SensorDataParser::forSensor(2)->parse($raw), SensorDataParser::forSensorTypes(['WM', 'SHT4'], 2)->parse($raw));
    }

    public function testRecordKeepsMs1InDataRawAndMs2Ms3Apart(): void {
        $fb = $this->process($this->system(['WM', 'WM3']), '[120.00,55,18.5,3.7,35,40,50,60,19.0,3.8]');
        $rec = $fb->writes()[0][2];
        $data = json_decode($rec['dataRaw'], true);                            // REQ-186: un arreglo por sensor
        $this->assertSame(['WM', 'WM3'], $rec['sensorList']);
        $this->assertEquals([35, 40, 50, 60], array_slice($data[1], 0, 4));     // Ms1, Ms2, Ms3, Hr
        $this->assertCount(8, $data[1]);                                       // Ms1, Ms2, Ms3, Hr, T, ETc, UF, Vcc
        $this->assertArrayNotHasKey('dataWM3', $rec);
        $this->assertEquals(35, legacyRaw($rec)[8]);                           // en el formato anterior, Ms1 en Ms
    }

    public function testRecordWithoutWm3HasNoExtraField(): void {
        $fb = $this->process($this->system(['WM']), '[120.00,55,18.5,3.7]');
        $this->assertArrayNotHasKey('dataWM3', $fb->writes()[0][2]);
    }

    public function testDailySummaryOfMs2Ms3IgnoresInvalidTension(): void {
        $logs = [
            'a' => (object) ['dataWM3' => json_encode(['S1' => [40, 0]])],
            'b' => (object) ['dataWM3' => json_encode(['S1' => [60, 240]])],
            'c' => (object) ['dataRaw' => '[]'],
        ];
        $this->assertSame(['S1' => [50.0, 'NaN']], DayLogAggregator::summarizeWm3($logs));
        $this->assertSame([], DayLogAggregator::summarizeWm3(['c' => (object) ['dataRaw' => '[]']]));
    }
}
