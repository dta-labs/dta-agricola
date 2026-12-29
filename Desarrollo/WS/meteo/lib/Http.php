<?php
declare(strict_types=1);

/** GET/POST con cURL. Devuelve ['codigo' => int, 'cuerpo' => string] o null si no hubo respuesta. */
class MeteoHttp {
    public function get(string $url, array $cabeceras = []): ?array {
        return $this->pedir($url, null, $cabeceras);
    }

    public function post(string $url, array $campos, array $cabeceras = []): ?array {
        return $this->pedir($url, $campos, $cabeceras);
    }

    private function pedir(string $url, ?array $campos, array $cabeceras): ?array {
        $ch = curl_init($url);
        $op = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS      => 3,
            CURLOPT_CONNECTTIMEOUT => METEO_HTTP_CONNECT_TIMEOUT,
            CURLOPT_TIMEOUT        => METEO_HTTP_TIMEOUT,
            CURLOPT_USERAGENT      => 'DTA-Agricola/1.0 (+https://dtaamerica.com)',
            CURLOPT_HTTPHEADER     => $cabeceras,
            CURLOPT_ENCODING       => '',
        ];
        if ($campos !== null) {
            $op[CURLOPT_POST] = true;
            $op[CURLOPT_POSTFIELDS] = $campos;
        }
        curl_setopt_array($ch, $op);
        $cuerpo = curl_exec($ch);
        $codigo = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $error = curl_error($ch);
        curl_close($ch);
        if ($cuerpo === false) {
            error_log("meteo: sin respuesta de $url: $error");
            return null;
        }
        return ['codigo' => $codigo, 'cuerpo' => (string) $cuerpo];
    }
}
