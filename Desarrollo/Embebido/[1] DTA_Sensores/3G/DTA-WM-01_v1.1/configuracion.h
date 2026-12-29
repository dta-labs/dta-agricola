#pragma region Configuracion

#define FW_VERSION "v1.261221002"           // v1.aammdd + consecutivo del día; cambiar en cada modificación
#define NODE_TYPE  "WM"                     // Tipo en la trama: DTA-WM-0x<Id>
#define DEFAULT_TIMER 5                     // Minutos entre envíos hasta la primera confirmación del gateway

// ---------- Modo de prueba (D-N09) ----------
// true: Id de prueba 0x7E571<NNN> (DTA-WM-0x7E571001) y valores simulados que cambian en cada envío; no usa los sensores.
// Para probar el gateway, los repetidores y el servidor en banco: dar de alta 0x7E571001 en el sistema.
#define TEST false
#define TEST_NUM 1                          // Número del Id de prueba (1–999): 1 = 0x7E571001, 2 = 0x7E571002...
#define TEST_TYPE_CODE 1                    // Código de tipo del Id de prueba: 1 WM, 2 PT, 3 HT, 4 SCT (D-N10)
bool testMode = TEST;

enum AmbientSensor : uint8_t { AMB_NONE, AMB_DS, AMB_SHT };
uint8_t ambientSensor = AMB_NONE;           // Sensor de ambiente que da el Id del nodo
float t_actual = -999;                      // -999: nunca se leyó
float h_actual = -1;                        // -1: sin sensor de humedad (DS) o en falla
float moisture = 0;                         // Tensión de humedad del suelo (cb); se envía con 2 decimales

#pragma endregion Configuracion
