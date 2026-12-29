<?php
declare(strict_types=1);
use PHPUnit\Framework\TestCase;

/**
 * REQ-188: fuente meteorológica del sistema (settings.weatherSource = station | openmeteo | none) y estación cercana
 * de cualquier red (settings.station = { fuente, id, region, name, latitude, longitude }).
 */
final class Req188Test extends TestCase {
    private function settings(array $extra = []): object {
        $s = (object) (['key' => '24530080316', 'type' => 'Sensor', 'operationMode' => '10', 'zona' => -6,
            'latitude' => 28.6, 'longitude' => -106.1,
            'sensors' => (object) ['sensorNumber' => 1, 'S0' => (object) ['id' => '0x1A', 'type' => 'WM']]] + $extra);
        return $s;
    }

    public function testWeatherSource(): void {
        $this->assertSame('auto', SensorNetwork::weatherSource($this->settings()));
        foreach (['station', 'openmeteo', 'none'] as $f) {
            $this->assertSame($f, SensorNetwork::weatherSource($this->settings(['weatherSource' => $f])));
        }
        $this->assertSame('auto', SensorNetwork::weatherSource($this->settings(['weatherSource' => 'x'])));
    }

    public function testStationFor(): void {
        // Sin elección (sistemas anteriores): tabla por clave, como siempre
        $this->assertSame('_fac', SensorNetwork::stationFor($this->settings())['id']);
        // Open-Meteo o ninguna: nunca estación, aunque la tabla o settings.station tengan una
        $this->assertNull(SensorNetwork::stationFor($this->settings(['weatherSource' => 'openmeteo'])));
        $this->assertNull(SensorNetwork::stationFor($this->settings(['weatherSource' => 'none', 'station' => (object) ['region' => 'NAMIQUIPA', 'id' => '_osm']])));
        // Estación de otra red
        $jcas = SensorNetwork::stationFor($this->settings(['weatherSource' => 'station', 'station' => (object) ['fuente' => 'jcas', 'id' => '2', 'name' => 'JCAS 2']]));
        $this->assertSame(['fuente' => 'jcas', 'id' => '2', 'region' => ''], $jcas);
        // Estación de UNIFRUT con el formato nuevo
        $u = SensorNetwork::stationFor($this->settings(['weatherSource' => 'station', 'station' => (object) ['fuente' => 'unifrut', 'id' => '_osm', 'region' => 'NAMIQUIPA']]));
        $this->assertSame(['region' => 'NAMIQUIPA', 'id' => '_osm'], $u);
        // "station" elegido pero sin estación: no se usa la tabla anterior
        $this->assertNull(SensorNetwork::stationFor($this->settings(['weatherSource' => 'station'])));
    }

    private function process(object $s, FakeWeather $w): array {
        $fb = new FakeFirebase();
        (new SensorDbUpdater('1', new Request(['id' => '1', 'data' => '[12.50,-1,23.4,3.7]']), $fb, $w, $s, fixedClock('2026-12-21 18:00', -6)))->process();
        return json_decode($fb->writes()[0][2]['dataRaw'], true);
    }

    public function testNoneUsesNoExternalWeather(): void {
        $w = new FakeWeather();
        $w->stations['_fac'] = ['hr' => 40.0, 't' => 20.0, 'fecha' => '2026-12-21'];
        $w->owm = ['hr' => 55.0];
        $d = $this->process($this->settings(['weatherSource' => 'none']), $w);
        $this->assertSame([], $w->stationCalls);
        $this->assertSame([], $w->owmCalls);
        $this->assertEquals(-1, $d[0][1], 'Hr sin rellenar: queda el código del sensor');
    }

    public function testOpenMeteoSkipsStationAndOpenWeatherMap(): void {
        $w = new FakeWeather();
        $w->stations['_fac'] = ['hr' => 40.0, 't' => 20.0, 'fecha' => '2026-12-21'];
        $w->owm = ['hr' => 55.0];
        $this->process($this->settings(['weatherSource' => 'openmeteo']), $w);
        $this->assertSame([], $w->stationCalls);
        $this->assertSame([], $w->owmCalls);
    }

    public function testStationOfAnotherNetworkIsUsed(): void {
        $w = new FakeWeather();
        $w->stations['2'] = ['hr' => 33.0, 't' => 8.0, 'fecha' => '2026-12-21'];
        $d = $this->process($this->settings(['weatherSource' => 'station', 'station' => (object) ['fuente' => 'jcas', 'id' => '2']]), $w);
        $this->assertSame(['/2'], $w->stationCalls);
        $this->assertEqualsWithDelta(33.0, (float) $d[0][1], 2.5);
    }

    public function testMeteoReadingFromWsMeteo(): void {
        $http = new class extends HttpClient {
            public array $urls = [];
            public $answer;
            public function __construct() {}
            public function getJson(string $url, bool $assoc = false) { $this->urls[] = $url; return $this->answer; }
        };
        $ws = new WeatherService($http);
        $now = new DateTime('2026-12-21 12:00');
        $http->answer = ['filas' => [], 'actual' => ['temp' => 6.2, 'hr' => 47]];
        $r = $ws->stationReading(['fuente' => 'jcas', 'id' => '2', 'region' => ''], $now);
        $this->assertSame([47.0, 6.2], [$r['hr'], $r['t']]);
        $this->assertStringContainsString('accion=datos&fuente=jcas&id=2', $http->urls[0]);
        $this->assertStringStartsWith(DTA_METEO_URL, $http->urls[0]);
        // Sin condiciones actuales: el día más reciente (T promedio, HR mínima o promedio)
        $http->answer = ['filas' => [['fecha' => '2026-12-19', 'tprom' => 5, 'hmin' => 30], ['fecha' => '2026-12-20', 'tprom' => 7, 'hprom' => 50]], 'actual' => null];
        $r = $ws->stationReading(['fuente' => 'sih', 'id' => 'AGZCH', 'region' => ''], $now);
        $this->assertSame([50.0, 7.0, '2026-12-20'], [$r['hr'], $r['t'], $r['fecha']]);
    }
}
