<?php
declare(strict_types=1);

/**
 * updateSctDB.php — REQ-170: procesa las lecturas de los sistemas "SCT" (corriente eficaz de 2 fases por sensor).
 * Igual que la nevera (registro directo en logs, lo, modo descubrimiento), con el perfil de valores SCT:
 * Irms1, Irms2 (A, 1 decimal; "-1" = fase sin sensor) y Vcc, en 10 a 20 posiciones.
 */
class SctDbUpdater extends NeveraDbUpdater {
    protected function parser(): SensorDataParser {
        return SensorDataParser::forSct(SystemSettings::totalSensors($this->settings));
    }
}
