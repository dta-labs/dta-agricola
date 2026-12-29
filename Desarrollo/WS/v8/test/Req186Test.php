<?php
declare(strict_types=1);
use PHPUnit\Framework\TestCase;

/**
 * REQ-186: registro versión 8 de tamaño variable (version, sensorCounter, sensorList, un arreglo por sensor con
 * los campos de su tipo) y códigos de error (T -127, Hr -1, psi -1; WM 0–240).
 */
final class Req186Test extends TestCase {
    private function settings(array $types, string $type = 'Sensor'): object {
        $s = (object) ['key' => '1', 'type' => $type, 'operationMode' => '10', 'zona' => -6, 'sensors' => (object) ['sensorNumber' => count($types)]];
        foreach (array_values($types) as $i => $t) $s->sensors->{"S$i"} = (object) ['id' => sprintf('0x%X', 0x20 + $i), 'type' => $t];
        return $s;
    }

    private function sensor(array $get, array $types, array $db = []): FakeFirebase {
        $fb = new FakeFirebase($db);
        (new SensorDbUpdater('1', new Request($get + ['id' => '1']), $fb, new FakeWeather(), $this->settings($types),
            fixedClock('2026-12-21 18:00', -6)))->process();
        return $fb;
    }

    private static function data(array $record): array {
        return json_decode($record['dataRaw'], true);
    }

    public function testHeaderAndOneArrayPerSensor(): void {
        $fb = $this->sensor(['data' => '[30.00,50,15.0,4.0,350.00,-1,-1,3.8,55,4.5,3.9]'], ['WM', 'Psi', 'HT']);
        $r = $fb->writes()[0][2];
        $this->assertSame(8, $r['version']);
        $this->assertSame(3, $r['sensorCounter']);
        $this->assertSame(['WM', 'PT', 'HT'], $r['sensorList']);   // Id de la nomenclatura: Psi → PT
        $d = self::data($r);
        $this->assertCount(3, $d);
        $this->assertCount(6, $d[0]);                              // WM: Ms, Hr, T, ETc, UF, Vcc
        $this->assertSame([30, 50, 15], array_map('intval', array_slice($d[0], 0, 3)));
        $this->assertSame(4.0, (float) $d[0][5]);
        $this->assertSame([350.0, 3.8], array_map('floatval', $d[1]));   // PT: psi, Vcc
        $this->assertSame([55.0, 4.5, 3.9], array_map('floatval', $d[2]));   // HT: Hr, T, Vcc
    }

    public function testRecordKeepsLoQosReceptionAndSignal(): void {
        $get = ['data' => '[30.00,50,15.0,4.0]', 'lo' => '[1,0]', 'si' => '31', 'qos' => '99', 'rx' => 'Ok'];
        $r = $this->sensor($get, ['WM'])->writes()[0][2];
        $this->assertSame(['[1,0]', '99', 'Ok', '31'], [$r['lo'], $r['qos'], $r['reception'], $r['signal']]);
        $vacio = $this->sensor(['data' => '[]'] + array_slice($get, 1, null, true), ['WM'])->writes()[0][2];
        $this->assertSame(['[1,0]', '99', 'Ok', '31'], [$vacio['lo'], $vacio['qos'], $vacio['reception'], $vacio['signal']]);
        $fb = new FakeFirebase([]);
        (new NeveraDbUpdater('9', new Request(['id' => '9', 'data' => '[60,4.5,3.6]'] + array_slice($get, 1, null, true)), $fb,
            $this->settings(['SHT2'], 'Nevera'), fixedClock('2026-12-21 18:00', -6)))->process();
        $n = $fb->writes()[0][2];
        $this->assertSame(['[1,0]', '99', 'Ok', '31'], [$n['lo'], $n['qos'], $n['reception'], $n['signal']]);
    }

    public function testOnlyTheConfiguredSensorsAreStored(): void {
        $fb = $this->sensor(['data' => '[30.00,50,15.0,4.0,,,,,,,,,,,,,,,,]'], ['WM']);
        $this->assertCount(1, self::data($fb->writes()[0][2]));    // antes: 10 posiciones (80 valores) siempre
    }

    public function testTemperatureOutsideMinus30To85IsAnError(): void {
        $fb = $this->sensor(['data' => '[55,90.0,3.9,56,-31.0,3.9,57,-30.0,3.9,58,85.0,3.9]'], ['HT', 'HT', 'HT', 'HT']);
        $d = self::data($fb->writes()[0][2]);
        $this->assertSame([-127.0, -127.0, -30.0, 85.0], array_map(fn($a) => (float) $a[1], $d));
    }

    public function testMinusOneDegreeStaysARealTemperature(): void {
        $fb = $this->sensor(['data' => '[55,-1.0,3.9,56,-1,3.9]'], ['HT', 'HT']);
        $d = self::data($fb->writes()[0][2]);
        $this->assertSame([-1.0, -1.0], [(float) $d[0][1], (float) $d[1][1]]);
    }

    public function testHtFailureAndPressureFailureUseTheirCodes(): void {
        $fb = $this->sensor(['data' => '[-1,0.0,3.9,-1.00,-1,-1,3.8]'], ['HT', 'PT']);
        $d = self::data($fb->writes()[0][2]);
        $this->assertSame([-1.0, -127.0, 3.9], array_map('floatval', $d[0]));   // HT en falla: Hr -1, T -127
        $this->assertSame([-1.0, 3.8], array_map('floatval', $d[1]));           // psi -1 = falla
    }

    public function testMissingSensorIsNullNotAnErrorCode(): void {
        $fb = $this->sensor(['data' => '[55,4.5,3.9,,]'], ['HT', 'PT']);
        $d = self::data($fb->writes()[0][2]);
        $this->assertSame([null, null], $d[1]);
    }

    public function testEmptyRecordHasTheFieldsOfEachType(): void {
        $fb = $this->sensor(['data' => '[]'], ['WM', 'WM3', 'PT', 'HT']);
        $r = $fb->writes()[0][2];
        $this->assertSame([array_fill(0, 6, null), array_fill(0, 8, null), [null, null], [null, null, null]], self::data($r));
        $this->assertSame(4, $r['sensorCounter']);
    }

    public function testEmptyDataUpdatesTheDateOfAnEmptyV8Record(): void {
        $vacio = ['date' => '20261221 1100am', 'version' => 8, 'sensorList' => ['HT'], 'dataRaw' => '[[null,null,null]]'];
        $fb = $this->sensor(['data' => '[]'], ['HT'], ['systems/1/dayLogs' => ['k1' => $vacio]]);
        $this->assertSame([['PUT', 'systems/1/dayLogs/k1/date', '20261221 1200pm']], $fb->writes());
    }

    public function testEmptyDataDoesNotTouchAV8RecordWithValues(): void {
        $lleno = ['date' => '20261221 1100am', 'version' => 8, 'sensorList' => ['HT'], 'dataRaw' => '[[55,4.5,3.9]]'];
        $fb = $this->sensor(['data' => '[]'], ['HT'], ['systems/1/dayLogs' => ['k1' => $lleno]]);
        $this->assertSame([], $fb->writes());
    }

    public function testDailySummaryPerTypeFromV8Records(): void {
        $logs = [
            '-a' => ['date' => '20261220 0600am', 'version' => 8, 'sensorList' => ['HT', 'PT', 'WM3'],
                     'dataRaw' => json_encode([[60, -2.0, 3.9], [40, 3.8], [30, 40, 50, -1, -2.0, 0.01, 1, 3.7]])],
            '-b' => ['date' => '20261220 0300pm', 'version' => 8, 'sensorList' => ['HT', 'PT', 'WM3'],
                     'dataRaw' => json_encode([[40, 12.0, 3.8], [-1, 3.8], [50, 60, 70, -1, 12.0, 0.03, 0, 3.6]])],
        ];
        $fb = $this->sensor(['data' => '[55,4.5,3.9,30.00,-1,-1,3.8,10,20,30,-1,4.5,3.7]'], ['HT', 'PT', 'WM3'], ['systems/1/dayLogs' => $logs]);
        $w = $fb->writes();
        $this->assertSame(['DELETE', 'POST', 'POST'], array_column($w, 0));
        $sum = $w[1][2];
        $this->assertSame('systems/1/logs', $w[1][1]);
        $this->assertSame(8, $sum['version']);
        $d = self::data($sum);
        $this->assertSame([50.0, -2.0, 12.0, 5.0, 3.8], array_map('floatval', $d[0]));    // HT: Hr, Tmin, Tmax, Tprom, Vcc
        $this->assertSame([40.0, 3.8], array_map('floatval', $d[1]));                     // PT: psi promedio (sin la falla)
        $this->assertCount(10, $d[2]);                                                   // WM3: Ms1, Ms2, Ms3, Hr, Tmin, Tmax, Tprom, ETc, UF, Vcc
        $this->assertSame([40.0, 50.0, 60.0], array_map('floatval', array_slice($d[2], 0, 3)));
        $this->assertSame([-2.0, 12.0, 5.0], array_map('floatval', array_slice($d[2], 4, 3)));
    }

    public function testDailySummaryHasTheSameFieldsAndVersion(): void {
        $logs = [
            '-a' => ['date' => '20261220 0600am', 'version' => 8, 'sensorCounter' => 1, 'sensorList' => ['WM'], 'dataRaw' => '[[30,50,10.0,0.01,1,3.9]]',
                     'signal' => '20', 'qos' => '99', 'reception' => 'Ok', 'lo' => '[1]'],
            '-b' => ['date' => '20261220 1150pm', 'version' => 8, 'sensorCounter' => 1, 'sensorList' => ['WM'], 'dataRaw' => '[[40,60,2.0,0.01,1,3.8]]',
                     'signal' => '25', 'qos' => '99', 'reception' => 'Ok', 'lo' => '[0]'],
        ];
        $fb = $this->sensor(['data' => '[30.00,50,15.0,4.0]', 'si' => '31', 'qos' => '0', 'rx' => 'Ok', 'lo' => '[1]'], ['WM'], ['systems/1/dayLogs' => $logs]);
        $sum = $fb->writes()[1][2];
        $this->assertSame('systems/1/logs', $fb->writes()[1][1]);
        foreach (['date', 'dataRaw', 'version', 'sensorCounter', 'sensorList', 'signal', 'qos', 'reception', 'lo'] as $k) $this->assertArrayHasKey($k, $sum, $k);
        $this->assertSame([8, 1, ['WM']], [$sum['version'], $sum['sensorCounter'], $sum['sensorList']]);
        $this->assertSame(['25', '99', 'Ok', '[0]'], [$sum['signal'], $sum['qos'], $sum['reception'], $sum['lo']]);   // los del último registro del día
        $this->assertSame('20261220 0000am', $sum['date']);
        $this->assertCount(8, self::data($sum)[0]);                                // Ms, Hr, Tmin, Tmax, Tprom, ETc, UF, Vcc
    }

    public function testDailySummaryWithOldAndV8RecordsOnTheDayOfTheChange(): void {
        $old = array_fill(0, 80, 'NAN');
        array_splice($old, 0, 8, ['20', '50', '10', '10', '10', '0.01', '1', '3.9']);   // WM con el formato anterior
        $logs = [
            '-a' => ['date' => '20261220 0600am', 'dataRaw' => json_encode($old)],
            '-b' => ['date' => '20261220 0300pm', 'version' => 8, 'sensorList' => ['WM'], 'dataRaw' => json_encode([[40, 70, 20.0, 0.03, 0, 3.8]])],
        ];
        $fb = $this->sensor(['data' => '[30.00,50,15.0,4.0]'], ['WM'], ['systems/1/dayLogs' => $logs]);
        $d = self::data($fb->writes()[1][2]);
        $this->assertSame([30.0, 60.0, 10.0, 20.0, 15.0], array_map('floatval', array_slice($d[0], 0, 5)));
    }

    public function testColdRoomRecordPerType(): void {
        $fb = new FakeFirebase([]);
        (new NeveraDbUpdater('9', new Request(['id' => '9', 'data' => '[60,4.5,3.6,25.0,,3.7,1,,3.5,3.2,3.1,3.4]']), $fb,
            $this->settings(['SHT2', 'Psi', 'Contact', 'Irms'], 'Nevera'), fixedClock('2026-12-21 18:00', -6)))->process();
        $r = $fb->writes()[0][2];
        $this->assertSame(['SHT2', 'PT', 'Contact', 'Irms'], $r['sensorList']);
        $this->assertSame(4, $r['sensorCounter']);
        $this->assertSame(8, $r['version']);
    }

    public function testSensorTypesWithoutSensorNumber(): void {
        $s = (object) ['sensors' => (object) ['S0' => (object) ['type' => 'WM'], 'S1' => (object) ['type' => 'PT']]];
        $this->assertSame(['WM', 'PT'], SystemSettings::sensorTypes($s));
        $this->assertSame([], SystemSettings::sensorTypes((object) []));
    }

    public function testConvertersRoundTrip(): void {
        $types = ['WM', 'WM3', 'PT', 'HT'];
        $v8 = [[30, 50, -1.0, 0.02, 1, 3.9], [10, 20, 30, 60, 5.0, 0.01, 1, 3.7], [45.5, 3.8], [70, -127, 3.6]];
        [$flat, $extras] = RecordV8::toSensorFlat($v8, $types);
        $this->assertCount(32, $flat);
        $this->assertSame(-1.0, $flat[4]);                          // -1 °C es lectura
        $this->assertTrue(is_nan($flat[24 + 4]));                   // -127 → sin dato para los cálculos
        $this->assertSame([20.0, 30.0], $extras[1]);
        $back = RecordV8::fromSensorFlat($flat, $extras, $types, false);
        $this->assertSame([30.0, 50.0, -1.0, 0.02, 1.0, 3.9], $back[0]);
        $this->assertSame([10.0, 20.0, 30.0, 60.0, 5.0, 0.01, 1.0, 3.7], $back[1]);
        $this->assertSame([45.5, 3.8], $back[2]);
    }
}
