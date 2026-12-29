<?php
declare(strict_types=1);
use PHPUnit\Framework\TestCase;

final class FuentesTest extends TestCase {
    private $chih = [25.5, -109.0, 31.9, -103.0];

    public function testUtilBboxYNumeros(): void {
        $this->assertSame([28.0, -108.0, 29.0, -106.0], MeteoUtil::bbox('28,-108,29,-106'));
        $this->assertNull(MeteoUtil::bbox('29,-108,28,-106'));
        $this->assertNull(MeteoUtil::bbox('a,b,c,d'));
        $this->assertSame(0.18, MeteoUtil::num('.18'));
        $this->assertNull(MeteoUtil::num('---'));
        $this->assertNull(MeteoUtil::num(''));
    }

    public function testUnifrut(): void {
        $http = new HttpFalso(['getReport.php' => 'unifrut.html']);
        $f = new FuenteUnifrut($http, new MeteoSinCache(), __DIR__ . '/../data/unifrut.json');
        $cat = $f->catalogo([28.3, -107.1, 28.5, -106.7]);
        $ids = array_column($cat, 'id');
        $this->assertTrue(in_array('_qtl', $ids, true));
        $d = $f->datos('_qtl', '2026-12-19', '2026-12-20');
        $this->assertCount(2, $d['filas']);
        $this->assertSame(19.71, $d['filas'][1]['tmax']);
        $this->assertSame('16:07', $d['filas'][1]['htmax']);
        $this->assertSame('Noroeste', $d['filas'][1]['vdir']);
        $this->assertSame(0.178, $d['filas'][1]['rad']);
        $this->assertSame('2026-12-19|2026-12-20|CUAUHTEMOC|Hora|_qtl', $http->campos['info']);
    }

    public function testUnifrutRangoQueCruzaElAnio(): void {
        // getReport.php devuelve la tabla vacía si las fechas son de años distintos: un tramo por año
        $this->assertSame([['2025-12-20', '2025-12-31'], ['2026-01-01', '2026-01-10']], FuenteUnifrut::tramosPorAnio('2025-12-20', '2026-01-10'));
        $this->assertSame([['2026-12-14', '2026-12-21']], FuenteUnifrut::tramosPorAnio('2026-12-14', '2026-12-21'));
        $http = new HttpFalso(['getReport.php' => 'unifrut.html', 'getTable.php' => 'unifrut_tabla.html']);
        $f = new FuenteUnifrut($http, new MeteoSinCache(), __DIR__ . '/../data/unifrut.json', '2026-12-21');
        $f->datos('_qtl', '2025-12-20', '2026-01-10');
        $this->assertSame(['2025-12-20|2025-12-31|CUAUHTEMOC|Hora|_qtl', '2026-01-01|2026-01-10|CUAUHTEMOC|Hora|_qtl'], array_column($http->posts, 'info'));
    }

    public function testUnifrutCondicionesActuales(): void {
        $http = new HttpFalso(['getReport.php' => 'unifrut.html', 'getTable.php' => 'unifrut_tabla.html']);
        $f = new FuenteUnifrut($http, new MeteoSinCache(), __DIR__ . '/../data/unifrut.json', '2026-12-21');
        $d = $f->datos('_lal', '2026-12-14', '2026-12-21');            // Namiquipa Bajo "El Molino": con hora
        $this->assertSame('2026-12-21T13:45:00', $d['actual']['fecha_hora']);
        $this->assertSame([16.63, 22.09, 29.88, 1008.0], [$d['actual']['temp'], $d['actual']['hr'], $d['actual']['viento'], $d['actual']['presion']]);
        $this->assertSame(['m_ubic' => 'NAMIQUIPA'], end($http->posts));
        $this->assertNull($f->datos('_osm', '2026-12-14', '2026-12-21')['actual'], 'hora ":30": lectura sin actualizar');
        $this->assertNull($f->datos('_nal', '2026-12-14', '2026-12-21')['actual'], '"---": sin datos');
        $this->assertNull($f->datos('_lal', '2026-12-01', '2026-12-10')['actual'], 'rango que no llega a hoy');
    }

    public function testHumedadYTemperaturaImposiblesQuedanSinDato(): void {
        $f = MeteoUtil::fila('2026-12-15', ['tmax' => 14.21, 'tmin' => -5.995, 'hmax' => -43.19, 'hmin' => -58.84, 'hprom' => 120, 'tprom' => 99]);
        $this->assertSame([14.21, -5.995, null, null, null, null], [$f['tmax'], $f['tmin'], $f['hmax'], $f['hmin'], $f['hprom'], $f['tprom']]);
    }

    public function testJsonConElMinimoDeCifras(): void {               // REQ-191
        $this->assertStringContainsString("ini_set('serialize_precision', '-1');", file_get_contents(__DIR__ . '/../lib/bootstrap.php'));
        $this->assertSame('{"t":12.4}', json_encode(['t' => 12.4]));
    }

    public function testJcas(): void {
        $http = new HttpFalso(['maps/get/estaciones' => 'jcas_estaciones.json', 'mode=week' => 'jcas_week.html',
            'mode=day' => 'jcas_day.html', 'estacion/last/' => 'jcas_last.html']);
        $f = new FuenteJcas($http, new MeteoSinCache(), '2026-12-21');
        $cat = $f->catalogo([25.5, -109.0, 31.5, -103.0]);
        $this->assertCount(1, $cat);                                  // IIT (Juárez) fuera de la zona; Satevó deshabilitada
        $this->assertSame('CHIH_JCAS · Est. JCAS Chihuahua 1', $cat[0]['name']);
        $d = $f->datos('2', '2026-12-15', '2026-12-21');
        $fechas = array_column($d['filas'], 'fecha');
        $this->assertSame('2026-12-15', $fechas[0]);
        $this->assertSame('2026-12-21', end($fechas));
        $hoy = end($d['filas']);
        $this->assertSame(21.117, $hoy['tmax']);                     // máxima de las últimas 24 h
        $this->assertSame('15:00', $hoy['htmax']);
        $this->assertSame(2.933, $hoy['tmin']);
        $this->assertSame('últimas 24 h', $hoy['periodo']);
        $this->assertSame(1.2, $d['filas'][2]['pret']);               // 17/12
        $this->assertSame(6.2, $d['actual']['temp']);
        $this->assertSame(47.0, $d['actual']['hr']);
        $this->assertSame(1016.2, $d['actual']['presion']);
        $this->assertSame('2026-12-21T07:55:00Z', $d['actual']['fecha_hora']);
        // cambio de año: "28/12" visto en enero es del año anterior
        $f2 = FuenteJcas::filasDiarias(['graph_label' => ['28/12', '02/01'], 'temp_value' => [1, 2]], '2027-01-02');
        $this->assertSame(['2026-12-28', '2027-01-02'], array_column($f2, 'fecha'));
    }

    public function testSih(): void {
        $f = new FuenteSih(new HttpFalso(['AGZCH.csv' => 'sih_agzch.csv']), new MeteoSinCache(), __DIR__ . '/../data/sih.json');
        $this->assertTrue(count($f->catalogo($this->chih)) > 20);
        $d = $f->datos('AGZCH', '2026-12-19', '2026-12-21');
        $this->assertCount(2, $d['filas']);
        $this->assertSame(17.0, $d['filas'][0]['tmax']);
        $this->assertSame(-5.0, $d['filas'][0]['tmin']);
        $this->assertSame(2.0, $d['filas'][0]['evap']);
        // otro orden de columnas
        $x = FuenteSih::leerCsv("Estacion,Fecha,TempMax(°C),TempMin(°C),Precipitacion(mm)\nX,2026-01-02,20,1,3.5\n");
        $this->assertSame(3.5, $x[0]['pret']);
        $this->assertSame(20.0, $x[0]['tmax']);
    }

    public function testNoaa(): void {
        $http = new HttpFalso(['search/v1/data' => 'noaa_search.json', 'services/data/v1' => 'noaa_data.json']);
        $f = new FuenteNoaa($http, new MeteoSinCache(), '2026-12-21');
        $cat = $f->catalogo($this->chih);
        $this->assertCount(1, $cat);
        $this->assertSame('Temosachi Obs', $cat[0]['name']);
        $this->assertSame('2026-12-09', $cat[0]['actualizada']);
        $this->assertStringContainsString('bbox=32%2C-109%2C25%2C-103', $http->pedidas[0]);
        $d = $f->datos('MXM00076840', '2026-11-25', '2026-11-30');
        $this->assertSame(23.5, $d['filas'][1]['tmax']);
        $this->assertSame(9.0, $d['filas'][1]['vprom']);               // 2.5 m/s
    }

    public function testMeteostat(): void {
        $http = new HttpFalso(['/2026/76225.csv.gz' => 'meteostat_76225_2026.csv.gz', '/2025/' => 404]);
        $f = new FuenteMeteostat($http, new MeteoSinCache(), __DIR__ . '/../data/meteostat.json');
        $ids = array_column($f->catalogo($this->chih), 'id');
        $this->assertTrue(in_array('76225', $ids, true));
        $d = $f->datos('76225', '2025-12-30', '2026-12-21');
        $this->assertCount(2, $d['filas']);
        $this->assertSame(15.1, $d['filas'][0]['tmax']);
        $this->assertArrayNotHasKey('modelo', $d['filas'][0]);
        $this->assertTrue($d['filas'][1]['modelo']);
        $this->assertStringContainsString('1 día(s) estimados', $d['nota']);
    }

    public function testSynoptic(): void {
        $sin = new FuenteSynoptic(new HttpFalso([]), new MeteoSinCache(), null);
        $this->assertFalse($sin->disponible());
        $this->assertSame([], $sin->catalogo($this->chih));
        $f = new FuenteSynoptic(new HttpFalso(['timeseries' => 'synoptic_ts.json']), new MeteoSinCache(), 'tok');
        $d = $f->datos('MMCU', '2026-12-20', '2026-12-21');
        $this->assertCount(2, $d['filas']);
        $this->assertSame(18.5, $d['filas'][0]['tmax']);
        $this->assertSame('15:00', $d['filas'][0]['htmax']);
        $this->assertSame(-2.0, $d['filas'][0]['tmin']);
        $this->assertSame(0.4, $d['filas'][0]['pret']);
        $this->assertSame(18.0, $d['filas'][0]['vmax']);              // 5 m/s
    }

    public function testMeteoUneFuentesYAislaErrores(): void {
        $http = new HttpFalso(['maps/get/estaciones' => null, 'search/v1/data' => 'noaa_search.json']);
        $c = new MeteoSinCache();
        $m = new Meteo(['unifrut' => new FuenteUnifrut($http, $c, __DIR__ . '/../data/unifrut.json'), 'jcas' => new FuenteJcas($http, $c),
            'noaa' => new FuenteNoaa($http, $c, '2026-12-21'), 'synoptic' => new FuenteSynoptic($http, $c, null)]);
        $r = $m->catalogo($this->chih);
        $this->assertSame(29, $r['fuentes']['unifrut']['n']);
        $this->assertArrayHasKey('error', $r['fuentes']['jcas']);          // una red caída no tumba las demás
        $this->assertSame(1, $r['fuentes']['noaa']['n']);
        $this->assertSame('sin token', $r['fuentes']['synoptic']['desactivada']);
        $this->assertCount(30, $r['estaciones']);
        try { $m->catalogo([0.0, -120.0, 20.0, -100.0]); $this->fail('bbox enorme'); } catch (InvalidArgumentException $e) { $this->assertTrue(true); }
        try { $m->datos('unifrut', '_qtl', '2025-01-01', '2026-12-21'); $this->fail('rango'); } catch (InvalidArgumentException $e) { $this->assertTrue(true); }
        try { $m->datos('otra', 'x', '2026-12-01', '2026-12-02'); $this->fail('fuente'); } catch (InvalidArgumentException $e) { $this->assertTrue(true); }
    }
}
