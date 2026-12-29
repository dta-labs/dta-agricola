<?php
declare(strict_types=1);
use PHPUnit\Framework\TestCase;

/** REQ-191: dataRaw con el mínimo de cifras aunque el servidor tenga serialize_precision alto (100). */
final class Req191Test extends TestCase {
    private $antes;
    protected function setUp(): void { $this->antes = ini_get('serialize_precision'); ini_set('serialize_precision', '100'); }
    protected function tearDown(): void { ini_set('serialize_precision', (string) $this->antes); }

    public function testDataRawWithMinimalDigits(): void {
        $this->assertNotSame('[12.4]', json_encode([12.4]), 'así escribía el servidor');
        $s = (object) ['key' => '1', 'type' => 'Sensor', 'operationMode' => '10', 'zona' => -6,
            'sensors' => (object) ['sensorNumber' => 2, 'S0' => (object) ['id' => '0x1', 'type' => 'HT'], 'S1' => (object) ['id' => '0x2', 'type' => 'PT']]];
        $fb = new FakeFirebase();
        (new SensorDbUpdater('1', new Request(['id' => '1', 'data' => '[17,12.4,3.9,41.25,-1,-1,3.8]']), $fb, new FakeWeather(), $s,
            fixedClock('2026-12-21 18:00', -6)))->process();
        $this->assertSame('[[17,12.4,3.9],[41.3,3.8]]', $fb->writes()[0][2]['dataRaw']);
        $this->assertSame('[0.1,null]', Util::json([0.1, null]));
        $this->assertSame('100', ini_get('serialize_precision'), 'no cambia la configuración del servidor');
        $this->assertNull(Util::json([NAN]));
    }

    public function testBootstrapSetsMinimalPrecision(): void {
        $this->assertStringContainsString("ini_set('serialize_precision', '-1');", file_get_contents(__DIR__ . '/../lib/bootstrap.php'));
    }
}
