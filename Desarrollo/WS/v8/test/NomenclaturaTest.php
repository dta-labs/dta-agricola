<?php
declare(strict_types=1);
use PHPUnit\Framework\TestCase;

/** REQ-172 Nomenclatura de sensores: Id nuevos y equivalencia con los nombres anteriores. */
final class NomenclaturaTest extends TestCase {
    private function system(array $types): object {
        $s = (object) ['key' => '1', 'type' => 'Sensor', 'operationMode' => '30', 'zona' => -6,
                       'sensors' => (object) ['sensorNumber' => count($types)]];
        foreach ($types as $i => $t) $s->sensors->{"S$i"} = (object) ['id' => sprintf('0x%X', $i + 1), 'type' => $t];
        return $s;
    }

    private function raw(object $settings, string $data): array {
        $fb = new FakeFirebase();
        (new SensorDbUpdater('1', new Request(['id' => '1', 'data' => $data]), $fb, new FakeWeather(), $settings,
            fixedClock('2026-12-20 20:00', -6)))->process();
        return legacyRaw($fb->writes()[0][2]);
    }

    private function log(array $sensor0): object {
        $vals = array_fill(0, 80, 'NAN');
        foreach ($sensor0 as $i => $v) $vals[$i] = (string) $v;
        return (object) ['dataRaw' => json_encode($vals)];
    }

    public function testPreviousNamesMapToNewIds(): void {
        $this->assertSame('PT', SensorType::canonical('PSI'));
        $this->assertSame('PT', SensorType::canonical('Psi'));         // Así lo guarda PWA3
        $this->assertSame('NS', SensorType::canonical('NPK'));
        $this->assertSame('NS5', SensorType::canonical('NPKML'));
        $this->assertSame('WM', SensorType::canonical('WM'));
        $this->assertSame('SHT4', SensorType::canonical('SHT4'));      // Heredado: sin Id nuevo
        $this->assertSame('', SensorType::canonical(null));
        $this->assertTrue(SensorType::same('NPK', 'NS'));
        $this->assertTrue(SensorType::same('PT', 'PSI'));
        $this->assertFalse(SensorType::same('NS', 'NS5'));
        $this->assertFalse(SensorType::same('WM', 'WM3'));
    }

    public function testCatalogHasTheNewSensors(): void {
        foreach (['WM', 'WM3', 'HT', 'PT', 'NS', 'NS5', 'CP', 'CP2', 'SCT', 'SHT', 'SHT4', 'Ms', 'PSI', 'NPK', 'NPKML'] as $t) {
            $this->assertTrue(SensorType::known($t), $t);
        }
        $this->assertFalse(SensorType::known('XYZ'));
        $this->assertSame('DTA-NS-05', SensorType::CATALOG['NS5'][0]);
        $this->assertTrue(SensorType::isTensiometer('WM3'));
        $this->assertFalse(SensorType::isTensiometer('SHT4'));
    }

    public function testNewAndPreviousNamesAreAveragedTogether(): void {
        // S0 NPK con 40; S1 NS sin dato: se rellena con el NPK (mismo tipo)
        $raw = $this->raw($this->system(['NPK', 'NS']), '[40.00,50,20.0,3.7,,]');
        $this->assertEqualsWithDelta(40.0, (float) $raw[8], 3.0);
    }

    public function testPressureIsNeverFilledWithEitherName(): void {
        $raw = $this->raw($this->system(['PT', 'Psi']), '[45.00,-1,-1,3.7,,]');
        $this->assertSame('NAN', $raw[8]);
    }

    public function testNewTypesWithoutDefinedValuesAreNotFilled(): void {
        $raw = $this->raw($this->system(['SHT4', 'WM3', 'CP']), '[30.00,50,20.0,3.7,,,]');
        $this->assertSame('NAN', $raw[8]);                           // WM3: ni de un SHT4 ni de Open-Meteo
        $this->assertSame('NAN', $raw[16]);                          // CP
    }

    public function testWm3DailySummaryIgnoresInvalidTension(): void {
        $logs = ['a' => $this->log([0, 40, 3, 3, 3, 0, 0, 3.6]), 'b' => $this->log([30, 40, 3, 3, 3, 0, 0, 3.6])];
        $this->assertSame(30.0, DayLogAggregator::summarize($logs, ['WM3'])[0]);
    }
}
