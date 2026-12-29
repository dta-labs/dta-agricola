#pragma region Variables

#define FW_VERSION "v1.261221002"               // v1.aammdd + consecutivo del día; cambiar en cada modificación

// Modo de prueba (D-024): Id DTA-HT-0x7E573<NNN> (7E57 = "TEST", 3 = HT; igual que los demás nodos) y lecturas simuladas que cambian en cada envío (Hr 40–80 %,
// T -2–6 °C para probar las alertas de helada). No usa el sensor ni el Id guardado. Dar de alta 0x7E573001.
#define TEST false
#define TEST_NUM 1                              // Número del Id de prueba (1–999): 1 = 0x7E573001, 2 = 0x7E573002...
bool testMode = TEST;
#define NODE_PREFIX "DTA-HT-0x"                 // Identificador del nodo: DTA-HT-0x<serie del SHT4x> (antes DTA-SHT; D-025)
#define TTL 5

// ---------- Tiempos ----------
#define DEFAULT_TIMER 5                         // Minutos entre lecturas si no hay otro valor guardado
#define MIN_TIMER 1
#define MAX_TIMER 240                           // v1.261220001: el gateway puede pedir más de 60 (turnos con modo 60)
#define USE_GATEWAY_TIMER true                  // Aplicar la frecuencia que envía el gateway en la confirmación
#define HEARTBEAT 1                             // Horas máximas sin transmitir (señal de vida)
#define HEARTBEAT_CYCLES (HEARTBEAT * 3600UL / 8)   // En ciclos de sueño de 8 s

// ---------- Criterios de transmisión ----------
// v1.261220001: transmite en cada ciclo, en el turno que asigna el gateway, para que haya una lectura antes de
// cada envío al servidor (D-021). Con false vuelve a transmitir solo por cambio (criterios de abajo).
#define TX_EVERY_CYCLE true
// Se compara contra el último dato confirmado por el gateway: los cambios graduales se acumulan
#define DELTA_T 0.5                             // Cambio de temperatura que se transmite (°C)
#define DELTA_HR 0.5                            // Cambio de humedad que se transmite (%)

// ---------- Confirmación ----------
#define MAX_TX_ATTEMPTS 3                       // Intentos por transmisión (D-022)
#define ACK_TIMEOUT 8000UL                      // Espera fija de la v1.1 anterior (solo referencia de pruebas)
#define TTL_MAX 5
#define ACK_BASE_MS 2000UL                      // Espera de la confirmación sin repetidores (D-022)
#define ACK_PER_HOP_MS 2400UL                   // + por cada repetidor (ida y vuelta): 4 saltos = 11.6 s, 5 = 14 s
#define RETRY_MIN_S 3                           // Pausa aleatoria entre intentos: cubre la sesión GSM del gateway
#define RETRY_MAX_S 8
#define STARTUP_MAX_S 60                        // Espera aleatoria al encender (nodos que arrancan juntos)
#define TIMER_SAVE_DELTA 2                      // Frec se guarda en EEPROM solo si cambia más de 2 min (D-023)

// ---------- Falla del sensor ----------
#define ERROR_HR "-1"                           // Hr = -1: sensor en falla
#define ERROR_T "-127"                          // D-027: T = -127 (antes 0.0, que es una temperatura real)

#define PKT_LEN 64

char NODE_ID[24] = "";
uint8_t TIMER = DEFAULT_TIMER;                  // Minutos entre lecturas
float t_actual = 0;
float h_actual = 0;
bool sensorOk = false;
bool loraOk = false;

// Último dato confirmado por el gateway
bool hasSent = false;
float t_sent = 0;
float h_sent = 0;
bool errorSent = false;
uint16_t cyclesSinceTx = 0;                     // Ciclos de 8 s desde la última transmisión confirmada
bool lastTxFailed = false;
bool txEveryCycle = TX_EVERY_CYCLE;
uint8_t knownHops = TTL_MAX;                    // Saltos hasta el gateway según la última confirmación (5 - TTL)

#pragma endregion Variables
