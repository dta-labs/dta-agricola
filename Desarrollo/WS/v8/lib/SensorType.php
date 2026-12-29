<?php
declare(strict_types=1);

/**
 * REQ-172 Nomenclatura de sensores. El tipo de cada sensor (settings.sensors.Sn.type) puede venir con el nombre
 * nuevo o con el anterior: aquí se hace la equivalencia. No se reescribe nada en Firebase.
 *
 *   Id    Sensor     Dispositivo                                   Antes
 *   WM    DTA-WM-01  Tensiómetro sin base                          WM
 *   WM3   DTA-WM-03  Tensiómetro 3 mediciones                      —
 *   HT    DTA-HT-01  Humedad y temperatura: invernaderos y neveras (nodo SHT, trama DTA-SHT)
 *   PT    DTA-PT-01  Presión de agua                               PSI / Psi
 *   NS    DTA-NS-01  Nutrientes del suelo                          NPK
 *   NS5   DTA-NS-05  Perfil del suelo                              NPKML
 *   CP    DTA-CP-01  Composta: Ms y t                              —
 *   CP2   DTA-CP-02  Composta: Ms, pH, EC y t, NPK y fertilidad    —
 *   SCT   —          Corriente (SCT-013)                           SCT
 * Tipos heredados sin Id nuevo (humedad del suelo, %): SHT, SHT4, Ms.
 */
final class SensorType {
    /** Nombre anterior => Id nuevo (PWA3 guarda la presión como "Psi") */
    public const PREVIOUS = ['PSI' => 'PT', 'Psi' => 'PT', 'NPK' => 'NS', 'NPKML' => 'NS5'];

    /** Id nuevo => [modelo, dispositivo] */
    public const CATALOG = [
        'WM'  => ['DTA-WM-01', 'Tensiómetro sin base'],
        'WM3' => ['DTA-WM-03', 'Tensiómetro 3 mediciones'],
        'HT'  => ['DTA-HT-01', 'Humedad y temperatura: invernaderos y neveras'],
        'PT'  => ['DTA-PT-01', 'Presión de agua'],
        'NS'  => ['DTA-NS-01', 'Nutrientes del suelo'],
        'NS5' => ['DTA-NS-05', 'Perfil del suelo'],
        'CP'  => ['DTA-CP-01', 'Composta: Ms y t'],
        'CP2' => ['DTA-CP-02', 'Composta: Ms, pH, EC y t, NPK y fertilidad'],
        'SCT' => ['', 'Corriente (SCT-013)'],
    ];

    /** Tipos heredados de humedad del suelo (%), sin Id nuevo */
    public const LEGACY = ['SHT', 'SHT4', 'Ms'];

    /** Id nuevo del tipo: PSI → PT, NPK → NS, NPKML → NS5; los demás quedan igual. */
    public static function canonical(?string $type): string {
        $t = trim((string) $type);
        return self::PREVIOUS[$t] ?? $t;
    }

    /** Mismo tipo con cualquiera de sus nombres (NPK y NS, PSI y PT...). */
    public static function same(?string $a, ?string $b): bool {
        return self::canonical($a) === self::canonical($b);
    }

    /** ¿Lo conoce la nomenclatura (nuevo o heredado)? */
    public static function known(?string $type): bool {
        $c = self::canonical($type);
        return isset(self::CATALOG[$c]) || in_array($c, self::LEGACY, true);
    }

    /** Tensiómetros: miden tensión en cb (0 = "no listo", 240 o más = error) */
    public static function isTensiometer(?string $type): bool {
        return in_array(self::canonical($type), ['WM', 'WM3'], true);
    }
}
