<?php
declare(strict_types=1);

/** Une las redes de estaciones: catálogo por zona del mapa y datos diarios con un mismo formato. */
class Meteo {
    const NOMBRES = ['unifrut' => 'UNIFRUT REM', 'jcas' => 'JCAS / UACJ', 'sih' => 'CONAGUA SIH', 'noaa' => 'NOAA NCEI',
        'meteostat' => 'Meteostat', 'synoptic' => 'Synoptic Data'];

    /** @var MeteoFuente[] */
    private $fuentes;

    public function __construct(array $fuentes) { $this->fuentes = $fuentes; }

    public static function crear(): self {
        $http = new MeteoHttp();
        $cache = new MeteoCache(METEO_CACHE_DIR);
        $claves = is_file(METEO_CLAVES_FILE) ? (array) json_decode((string) @file_get_contents(METEO_CLAVES_FILE), true) : [];
        $todas = [
            'unifrut' => new FuenteUnifrut($http, $cache),
            'jcas' => new FuenteJcas($http, $cache),
            'sih' => new FuenteSih($http, $cache),
            'noaa' => new FuenteNoaa($http, $cache),
            'meteostat' => new FuenteMeteostat($http, $cache),
            'synoptic' => new FuenteSynoptic($http, $cache, $claves['synoptic_token'] ?? null),
        ];
        return new self(array_intersect_key($todas, array_flip(METEO_FUENTES)));
    }

    /** {estaciones: [...], fuentes: {fuente: {nombre, n, error?, desactivada?}}} */
    public function catalogo(array $bbox, ?array $soloFuentes = null): array {
        if (($bbox[2] - $bbox[0]) > METEO_BBOX_MAX_GRADOS || ($bbox[3] - $bbox[1]) > METEO_BBOX_MAX_GRADOS) {
            throw new InvalidArgumentException('La zona es demasiado grande: acerca el mapa.');
        }
        $estaciones = []; $estado = [];
        foreach ($this->fuentes as $clave => $f) {
            if ($soloFuentes !== null && !in_array($clave, $soloFuentes, true)) continue;
            $estado[$clave] = ['nombre' => self::NOMBRES[$clave] ?? $clave, 'n' => 0];
            if ($f instanceof FuenteSynoptic && !$f->disponible()) { $estado[$clave]['desactivada'] = 'sin token'; continue; }
            try {
                $lista = $f->catalogo($bbox);
                $estado[$clave]['n'] = count($lista);
                foreach ($lista as $e) $estaciones[] = $e;
            } catch (Throwable $e) {
                $estado[$clave]['error'] = $e->getMessage();
                error_log("meteo catalogo $clave: " . $e->getMessage());
            }
        }
        return ['estaciones' => $estaciones, 'fuentes' => $estado];
    }

    public function datos(string $fuente, string $id, string $fi, string $ff): array {
        if (!isset($this->fuentes[$fuente])) throw new InvalidArgumentException("Fuente desconocida: $fuente");
        if (!MeteoUtil::fechaValida($fi) || !MeteoUtil::fechaValida($ff) || $fi > $ff) {
            throw new InvalidArgumentException('fi y ff son obligatorios con formato aaaa-mm-dd (fi <= ff)');
        }
        if ((strtotime($ff) - strtotime($fi)) / 86400 > METEO_RANGO_MAX_DIAS) {
            throw new InvalidArgumentException('El rango máximo es de un año.');
        }
        $r = $this->fuentes[$fuente]->datos($id, $fi, $ff);
        return ['fuente' => $fuente, 'nombreFuente' => self::NOMBRES[$fuente] ?? $fuente, 'id' => $id,
            'filas' => $r['filas'], 'actual' => $r['actual'] ?? null, 'nota' => $r['nota'] ?? null];
    }
}
