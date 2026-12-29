<?php
declare(strict_types=1);
require_once __DIR__ . '/../lib/bootstrap.php';

/** HTTP falso: responde por fragmento de URL con un archivo de fixtures/ y registra las peticiones. */
class HttpFalso extends MeteoHttp {
    public $rutas = []; public $pedidas = [];
    public function __construct(array $rutas) { $this->rutas = $rutas; }
    private function responder(string $url): ?array {
        $this->pedidas[] = $url;
        foreach ($this->rutas as $fragmento => $r) {
            if (strpos($url, $fragmento) !== false) {
                if ($r === null) return null;
                if (is_int($r)) return ['codigo' => $r, 'cuerpo' => ''];
                return ['codigo' => 200, 'cuerpo' => file_get_contents(__DIR__ . '/fixtures/' . $r)];
            }
        }
        return ['codigo' => 404, 'cuerpo' => ''];
    }
    public function get(string $url, array $cabeceras = []): ?array { return $this->responder($url); }
    public $posts = [];
    public function post(string $url, array $campos, array $cabeceras = []): ?array { $this->campos = $campos; $this->posts[] = $campos; return $this->responder($url); }
}
