<?php
declare(strict_types=1);

/** Caché en archivos: valor serializado en JSON con su hora de guardado. */
class MeteoCache {
    private $dir;

    public function __construct(string $dir) {
        $this->dir = $dir;
        if (!is_dir($dir)) @mkdir($dir, 0775, true);
    }

    private function ruta(string $clave): string {
        return $this->dir . '/' . sha1($clave) . '.json';
    }

    /** Valor guardado si tiene menos de $ttl segundos; si no, null. */
    public function leer(string $clave, int $ttl) {
        $ruta = $this->ruta($clave);
        if (!is_file($ruta) || (time() - (int) @filemtime($ruta)) > $ttl) return null;
        $v = json_decode((string) @file_get_contents($ruta), true);
        return is_array($v) && array_key_exists('v', $v) ? $v['v'] : null;
    }

    public function guardar(string $clave, $valor): void {
        @file_put_contents($this->ruta($clave), json_encode(['v' => $valor], JSON_UNESCAPED_UNICODE), LOCK_EX);
    }

    /** Lee de la caché o calcula y guarda. Un resultado null no se guarda. */
    public function recordar(string $clave, int $ttl, callable $calcular) {
        $v = $this->leer($clave, $ttl);
        if ($v !== null) return $v;
        $v = $calcular();
        if ($v !== null) $this->guardar($clave, $v);
        return $v;
    }
}

/** Caché que no guarda nada (pruebas). */
class MeteoSinCache extends MeteoCache {
    public function __construct() {}
    public function leer(string $clave, int $ttl) { return null; }
    public function guardar(string $clave, $valor): void {}
}
