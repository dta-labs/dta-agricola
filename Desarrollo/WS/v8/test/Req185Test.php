<?php
declare(strict_types=1);
use PHPUnit\Framework\TestCase;

/**
 * REQ-185: frecuencia mínima de 10 min en redes de sensores, lecturas viejas del gateway (lo < 1), temperatura
 * "no medida" por tipo de sensor (PT, HT en falla, -127/-999) y valores por tipo (PT y HT en una red de sensores).
 */
final class Req185Test extends TestCase {
    private function sensorSettings(array $types, string $mode = '10'): object {
        $s = (object) ['key' => '1', 'type' => 'Sensor', 'operationMode' => $mode, 'zona' => -6,
            'sensors' => (object) ['sensorNumber' => count($types)]];
        foreach (array_values($types) as $i => $t) $s->sensors->{"S$i"} = (object) ['id' => sprintf('0x%X', 0x10 + $i), 'type' => $t];
        return $s;
    }

    private function run_(array $get, array $types, array $db = []): FakeFirebase {
        $fb = new FakeFirebase($db);
        $u = new SensorDbUpdater('1', new Request($get + ['id' => '1']), $fb, new FakeWeather(),
            $this->sensorSettings($types), fixedClock('2026-12-21 15:00', -6));
        $u->process();
        return $fb;
    }

    private function raw(FakeFirebase $fb): array {
        return legacyRaw($fb->writes()[0][2]);
    }

    // ---------- Frecuencia ----------

    public function testSensorNetworkNeverBelow10Minutes(): void {
        foreach (['1', '2', '3', '9', 2] as $mode) {
            $s = $this->sensorSettings(['WM'], (string) $mode);
            $this->assertSame(10, SensorEndpoint::frequency($s, fixedClock('2026-12-21 12:00', -6)), "modo $mode, 06:00 local");
            $this->assertSame(30, SensorEndpoint::frequency($s, fixedClock('2026-12-21 15:00', -6)), "modo $mode, 09:00 local");
        }
        $this->assertSame(0, SensorEndpoint::frequency($this->sensorSettings(['WM'], '0'), fixedClock('2026-12-21 15:00', -6)));
    }

    public function testColdRoomsKeepTheirFrequency(): void {
        foreach (['Nevera', 'Invernadero', 'SCT'] as $type) {
            $s = (object) ['type' => $type, 'operationMode' => '5', 'sensors' => (object) ['sensorNumber' => 1]];
            $this->assertSame(5, SensorEndpoint::frequency($s, fixedClock('2026-12-21 15:00', -6)), $type);
        }
    }

    // ---------- lo: lecturas viejas ----------

    public function testStaleReadingsAreNotSavedAsNew(): void {
        // El caso del log: S2 y S3 traen la última lectura conocida, pero lo = -99 (hace horas que no llega nada)
        $fb = $this->run_(['data' => '[,,30.00,-1,-1,3.8,30.00,50,15.0,4.0,,,,,,]', 'lo' => '[-99,-99,-99,-99]'],
            ['WM', 'WM', 'PT', 'WM']);
        $w = $fb->writes();
        $this->assertCount(1, $w);
        $raw = $this->raw($fb);
        $this->assertSame(['NAN', 'NAN', 'NAN'], [$raw[16], $raw[24], $raw[28]], 'registro vacío, no la lectura vieja');
    }

    public function testOnlyNewPositionsAreKept(): void {
        $fb = $this->run_(['data' => '[20.00,40,12.5,3.9,30.00,50,15.0,4.0]', 'lo' => '[1,0]'], ['WM', 'SHT4']);
        $raw = $this->raw($fb);
        $this->assertSame(['20', '40', '12.5'], array_slice($raw, 0, 3));
        $this->assertNotSame('30', $raw[8], 'S1 repetida (lo = 0): sin dato, se rellena como un sensor que no respondió');
        $this->assertSame('[1,0]', $fb->writes()[0][2]['lo']);
    }

    public function testNoNewReadingIsLikeEmptyData(): void {
        $lleno = ['date' => '20261221 0850am', 'dataRaw' => json_encode(array_fill(0, 80, '1'))];
        $fb = $this->run_(['data' => '[20.00,40,12.5,3.9,30.00,50,15.0,4.0]', 'lo' => '[0,-5]'], ['WM', 'SHT4'],
            ['systems/1/dayLogs' => ['k1' => $lleno]]);
        $this->assertSame([['PUT', 'systems/1/dayLogs/k1/lo', '[0,-5]']], $fb->writes());
    }

    public function testWithoutLoNothingChanges(): void {
        $fb = $this->run_(['data' => '[20.00,40,12.5,3.9,30.00,50,15.0,4.0]'], ['WM', 'SHT4']);
        $this->assertSame('30', $this->raw($fb)[8]);
    }

    public function testStaleWm3LosesItsExtras(): void {
        $fb = $this->run_(['data' => '[20.00,40,12.5,3.9,10,20,30,50,15.0,4.0]', 'lo' => '[1,0]'], ['WM', 'WM3']);
        $this->assertArrayNotHasKey('dataWM3', $fb->writes()[0][2]);
    }

    public function testColdRoomStalePositionsAreNull(): void {
        $fb = new FakeFirebase([]);
        $s = (object) ['type' => 'Nevera', 'operationMode' => '5', 'zona' => -6, 'sensors' => (object) ['sensorNumber' => 2]];
        (new NeveraDbUpdater('1', new Request(['id' => '1', 'data' => '[45,3.5,3.9,50,4.0,4.0]', 'lo' => '[1,-3]']), $fb, $s,
            fixedClock('2026-12-21 15:00', -6)))->process();
        $raw = json_decode($fb->writes()[0][2]['dataRaw'], true);
        $this->assertEquals([[45, 3.5, 3.9], [null, null, null]], $raw);
    }

    // ---------- Temperatura no medida, por tipo ----------

    public function testMinusOneDegreeIsARealTemperature(): void {
        $fb = $this->run_(['data' => '[20.00,40,-1,3.9,20.00,40,-1.0,3.9]'], ['WM', 'WM']);
        $raw = $this->raw($fb);
        $this->assertSame(['-1', '-1', '-1'], array_slice($raw, 2, 3), '-1 °C es una helada, no "no medido"');
        $this->assertSame(['-1', '-1', '-1'], array_slice($raw, 10, 3));
    }

    public function testPressureSensorHasNoTemperature(): void {
        // PT: "psi,-1,-1,Vcc"; los -1 solo rellenan la trama
        $fb = $this->run_(['data' => '[20.00,40,8.5,3.9,30.00,-1,-1,3.8]'], ['WM', 'PT']);
        $raw = $this->raw($fb);
        $this->assertSame('30', $raw[8]);
        $this->assertSame(['NAN', 'NAN', 'NAN', 'NAN', 'NAN', 'NAN'], array_slice($raw, 9, 6), 'sin Hr, T, ETc ni horas frío');
        $this->assertSame('3.8', $raw[15]);
    }

    public function testPressureAbove240AndPsiNames(): void {
        foreach (['PT', 'Psi', 'PSI'] as $type) {
            $fb = $this->run_(['data' => '[350.00,-1,-1,3.8]'], [$type]);
            $this->assertSame('350', $this->raw($fb)[0], $type);
        }
        $fb = $this->run_(['data' => '[-1.00,-1,-1,3.8]'], ['PT']);
        $this->assertSame('NAN', $this->raw($fb)[0], 'psi -1 = falla');
    }

    public function testNotReadMarksAreAcceptedAndLeftEmpty(): void {
        $fb = $this->run_(['data' => '[20.00,-1,-127,3.9,21.00,40,-999,3.9]'], ['WM', 'WM']);
        $raw = $this->raw($fb);
        $this->assertSame('20', $raw[0], 'el Ms sigue llegando aunque la T no se haya leído');
        $this->assertSame('21', $raw[8]);
        $this->assertNotSame('-127', $raw[4]);
        $this->assertNotSame('-999', $raw[12]);
    }

    public function testHtInASensorNetworkUsesThreeValuesAndKeepsTheOthersAligned(): void {
        $fb = $this->run_(['data' => '[55,4.5,3.9,20.00,40,8.5,3.9]'], ['HT', 'WM']);
        $raw = $this->raw($fb);
        $this->assertSame(['55', '4.5'], [$raw[1], $raw[4]]);
        $this->assertSame(['20', '40', '8.5'], [$raw[8], $raw[9], $raw[12]]);
    }

    public function testHtFailureTemperatureIsNotAReading(): void {
        $fb = $this->run_(['data' => '[-1,0.0,3.9,20.00,40,8.5,3.9]'], ['HT', 'WM']);
        $raw = $this->raw($fb);
        $this->assertNotSame('0', $raw[4], 'T 0.0 del HT en falla no es 0 °C');

        $fb = new FakeFirebase([]);
        $s = (object) ['type' => 'Nevera', 'operationMode' => '5', 'zona' => -6, 'sensors' => (object) ['sensorNumber' => 2]];
        (new NeveraDbUpdater('1', new Request(['id' => '1', 'data' => '[-1,0.0,3.9,50,-1.0,4.0]']), $fb, $s,
            fixedClock('2026-12-21 15:00', -6)))->process();
        $raw = json_decode($fb->writes()[0][2]['dataRaw'], true);
        $this->assertEquals([[-1, -127, 3.9], [50, -1, 4]], $raw, 'nevera: HT en falla = T -127; -1.0 °C con Hr real sí es lectura');
    }
}
