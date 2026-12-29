#pragma region Configuracion

#define FW_VERSION "v1.261221002"           // v1.aammdd + consecutivo del día; cambiar en cada modificación
#define NODE_TYPE  "PT"                     // Tipo en la trama: DTA-PT-0x<Id> (antes PSI; nomenclatura D-N10)
#define DEFAULT_TIMER 5                     // Minutos entre envíos hasta la primera confirmación del gateway

// Id del nodo. Vacío: se genera uno al azar la primera vez y se guarda en EEPROM (8 dígitos hex).
// Para conservar el Id de un equipo ya dado de alta, escribirlo aquí (p. ej. "0001").
#define NODE_FIXED_ID ""

// ---------- Modo de prueba (D-N09) ----------
// true: Id de prueba 0x7E572<NNN> (DTA-PT-0x7E572001) y valores simulados que cambian en cada envío; no usa los sensores
// ni el Id de la EEPROM. Para probar el gateway, los repetidores y el servidor en banco: dar de alta 0x7E572001.
#define TEST false
#define TEST_NUM 1                          // Número del Id de prueba (1–999): 1 = 0x7E572001, 2 = 0x7E572002...
#define TEST_TYPE_CODE 2                    // Código de tipo del Id de prueba: 1 WM, 2 PT, 3 HT, 4 SCT (D-N10)
bool testMode = TEST;

// ---------- Sensor de presión (entrada analógica) ----------
#define sensorPin     A1
#define PSI_SAMPLES   30                    // Muestras por lectura (se toma la mediana)
// Calibración lineal: lectura ADC → psi (dos puntos). Igual que la v1 (equipo 0x0001).
#define PSI_ADC_LO    157
#define PSI_ADC_HI    170
#define PSI_VAL_LO    40
#define PSI_VAL_HI    50
#define PSI_MAX       500                   // Tope de la lectura (psi)
#define PSI_ADC_ERR_LO 20                   // D-P03: ADC por debajo (≈ 0.1 V) = sensor desconectado → psi -1
#define PSI_ADC_ERR_HI 1020                 // ADC en el tope = señal en corto con Vcc → psi -1

#pragma endregion Configuracion
