#pragma region Configuracion

#define FW_VERSION "v1.261221001"           // v1.aammdd + consecutivo del día; cambiar en cada modificación
#define NODE_TYPE  "SCT"                    // Tipo en la trama: DTA-SCT-0x<Id>
#define DEFAULT_TIMER 5                     // Minutos entre envíos hasta la primera confirmación del gateway

// Id del nodo. Vacío: se genera uno al azar la primera vez y se guarda en EEPROM (8 dígitos hex).
// Para conservar el Id del equipo ya instalado, escribir aquí "42000001" (era fijo en todos los SCT).
#define NODE_FIXED_ID ""

// ---------- Modo de prueba (D-N09) ----------
// true: Id de prueba 0x7E574<NNN> (DTA-SCT-0x7E574001) y valores simulados que cambian en cada envío; no usa los sensores
// ni el Id de la EEPROM. Para probar el gateway, los repetidores y el servidor en banco: dar de alta 0x7E574001.
#define TEST false
#define TEST_NUM 1                          // Número del Id de prueba (1–999): 1 = 0x7E574001, 2 = 0x7E574002...
#define TEST_TYPE_CODE 4                    // Código de tipo del Id de prueba: 1 WM, 2 PT, 3 HT, 4 SCT (D-N10)
bool testMode = TEST;

// ---------- Sensores de corriente SCT-013 (EmonLib) ----------
#define SCT_PIN_1      A0
#define SCT_PIN_2      A1
#define SCT_CAL        50.0                 // Calibración de EmonLib (igual que la v1.1 anterior)
#define SCT_SAMPLES    1480                 // Muestras por medición
#define SCT_MIN_A      1.0                  // Por debajo se informa 0 (ruido sin carga)
#define SCT_CHANNELS   2                    // Sensores instalados: 1 (solo A0; la fase 2 se envía como -1) o 2

uint8_t sctChannels = SCT_CHANNELS;

float i_actual[2] = {0, 0};                 // Irms de cada fase (A). La versión anterior declaraba i_actual[0]

#pragma endregion Configuracion
