#pragma region Configuracion

#define FW_VERSION "v1.261221002"             // v1.aammdd + consecutivo del día; cambiar en cada modificación

#include <SoftwareSerial.h>

// ---------- Pines ----------
// A0/A1: módulo WiFi ESP8266 (D-036). Ya no hay LED de estado ni watchdog externo.
SoftwareSerial gprs(4, 3);                    // Módem GSM (Rx: D4, Tx: D3)
SoftwareSerial espSerial(A0, A1);             // ESP8266 (Rx: A0 ← Tx del ESP · Tx: A1 → divisor 1k/2k → Rx del ESP)

// ---------- LoRa ----------
#define FREQUENCY         915E6               // 433E6 o 915E6, frecuencia del módulo
#define TTL               5                   // Saltos máximos (repetidores) y TTL de la confirmación
#define ACK_DELAY_MS      500                 // Espera antes de confirmar (el nodo pasa a recepción)
#define LORA_INIT_RETRIES 5                   // Intentos para inicializar el radio LoRa

// ---------- Servidor ----------
#define DOMAIN_NAME "dtaamerica.com"
#define DOMAIN_IP   "172.102.246.22"
#define SERVER_PATH "/ws/v8/sensor.php?id="     // v1.261220006: WS/v8 (20 sensores, SCT). Campo sigue en sensor_v6.php → v7 (D-049)

// ---------- Modo de prueba (D-050): un byte, un bit por prueba ----------
//   0x00 producción: WiFi y GSM de respaldo, sin traza
//   0x01 comunicaciones por WiFi: solo WiFi (sin respaldo GSM) y traza de cada línea con el ESP8266
//   0x02 comunicaciones por GSM: solo GSM y traza de cada comando AT (→) y su respuesta (← [ms])
//   0x04 sistema: servidor simulado; no envía nada, muestra la URL y aplica la respuesta que se escriba en el
//        monitor serie (TEST_RESPONSE_WAIT_S) o TEST_SERVER_RESPONSE
//   0x05 sistema + WiFi, 0x06 sistema + GSM: envía de verdad con traza, muestra la respuesta del servidor y
//        aplica la escrita o TEST_SERVER_RESPONSE
//   (0x03: traza con WiFi y GSM de respaldo)
// Monitor serie: 250000 baudios, fin de línea "Nueva línea". La URL completa se imprime siempre (DEBUG).
#define TEST_MODE 0x00
#define TEST_COMM_WIFI 0x01
#define TEST_COMM_GSM  0x02
#define TEST_SYSTEM    0x04
#define TEST_SERVER_RESPONSE "\"5\"0x7E571001\"0x7E572001\"0x7E573001\"0x7E574001\""   // Formato: "<modo>"<Id1>"<Id2>"..."
#define TEST_RESPONSE_WAIT_S 10
#define TEST_GATEWAY_ID "000000000000000"     // IMEI de la URL con el servidor simulado (0x04, sin módem)

// ---------- Tamaños (memoria estática, sin String) ----------
// Ajustados al máximo real (D-025)
#define MAX_SENSORS  20                       // Sensores por gateway (D-044, spec/capacidad.md)
#define DATA_POSITIONS 20                     // Posiciones en data= y lo=: siempre 20 (WS/v8 REQ-169 ignora las que sobran)
#define ID_LEN       19                       // Id como texto: "0x" + 16 dígitos hex + '\0' (solo buffers locales)
#define DATA_LEN     26                       // Valores + Vcc (texto): hasta 25 caracteres + '\0'; WM3: 240,240,240,100,-25.0,4.2 (D-052)
#define DATA_PACKED  13                       // La lectura se guarda a 4 bits por carácter: 26 nibbles (D-044; +20 B por WM3)
#define PKT_LEN      64                       // Trama más larga: 63 caracteres + '\0' (< 400 ms de aire a SF9, D-041)
#define MAX_VALUES   5                        // Valores por trama además de Vcc (HT/SCT: 2, WM/PT: 3, WM3: 5)
#define VAL_MIN      -999                     // Rango de un valor de un tipo de sensor sin regla propia
#define VAL_MAX      9999
#define PSI_MAX      1000                     // Presión máxima aceptada (psi)
#define RXQ_SIZE     2                        // Paquetes LoRa en espera (solo fuera de la sesión GSM)
// Respuesta del servidor más larga: modo de 3 dígitos + 10 Ids de 16 dígitos = 195 B.
// Se reservan 300 B: eco (20) + encabezado +HTTPREAD (18) + lectura (250) + OK (6) + fin de texto.
// Respuesta del servidor más larga con 20 sensores: modo + 20 Ids de 16 dígitos ≈ 385 B (D-044).
// Se reservan 460 B: eco (20) + encabezado +HTTPREAD (18) + lectura (420) + fin de texto.
#define RESP_SIZE    460                      // Respuesta del módem (buffer local de comunicaciones(), no global)
#define HTTPREAD_LEN 420
#define HTTPREAD_CMD "AT+HTTPREAD=0,420"
// La respuesta del servidor ("<modo>" + un Id de hasta 18 caracteres por sensor) debe caber en HTTPREAD
static_assert(5 + MAX_SENSORS * 19 <= HTTPREAD_LEN, "MAX_SENSORS no cabe en la respuesta del servidor (ver spec/capacidad.md)");
static_assert(HTTPREAD_LEN + 40 <= RESP_SIZE, "RESP_SIZE no alcanza para HTTPREAD");
#define URL_MAX      530                      // SIM800: 556 caracteres por comando - AT+HTTPPARA="URL","" (D-044)
#define RAM_WARNING  150                      // Aviso si la memoria mínima libre baja de este valor
#define RETRY_AFTER_FAIL 60000UL               // Reintento 1 min después de un envío fallido (D-034)
#define GSM_FULL_SETUP_AFTER 2                // Fallas seguidas antes de reconfigurar el GSM completo
#define DEFAULT_MODE 5                        // Minutos entre envíos si no hay configuración guardada

// ---------- WiFi: ESP8266 con firmware DTA_Gateway_WiFi_ESP8266 (D-037) ----------
#define ESP_BAUD        9600
#define ESP_STATUS_MS   1000UL                // Tiempo límite de #ST
#define ESP_HTTP_MS     15000UL               // Tiempo límite de #GET (el ESP corta a los 10 s)
#define ESP_CONN_FAILED -1                    // #R,-1: falla de conexión o DNS → se repite con la IP
#define ESP_NO_RESULT   -30                   // No llegó #R en el tiempo límite

// ---------- Configuración persistente (EEPROM) ----------
struct Config {
  int16_t mode;                               // 0: descubrimiento, >0: minutos entre envíos
  uint8_t count;                              // Número de sensores registrados
  uint32_t ids[MAX_SENSORS];                  // Clave de cada Id (idKey): el mismo número si cabe en 32 bits (D-044)
};
Config cfg;

// ---------- Estado ----------
uint8_t dataPacked[MAX_SENSORS][DATA_PACKED]; // Última lectura conocida de cada sensor (histórico), empaquetada (D-044)
// Transmisiones confirmadas desde el último dato nuevo de cada posición (0 = dato nuevo).
// Se informa como &lo=[1 - edad]: 1 nuevo, 0 mismo dato que la vez anterior, -1, -2... ciclos sin datos.
#define MAX_DATA_AGE 100                      // Límite: lo = -99
#define LO_FLOOR_SHORT -9                     // Si la URL no cabe en URL_MAX, lo se limita a -9 en esa petición
uint8_t dataAge[MAX_SENSORS];
int8_t loFloor = -99;
bool sendLo = true;                           // Si aun así no cabe, esa petición va sin lo= (el servidor lo acepta)

// Filtro de copias (D-042, común para todos los sensores desde D-044): con repetidores el mismo dato llega
// varias veces en pocos segundos (directo y por cada salto).
#define DUP_SIZE         4
#define DUP_WINDOW_TICKS 78                   // ~20 s (tick = 256 ms): copias del mismo dato dentro de esta ventana
#define REACK_TICKS      12                   // ~3 s: una copia posterior es una retransmisión del nodo → se confirma de nuevo
struct DupEntry { uint8_t slot; uint8_t rxAt; uint8_t ackAt; uint16_t sig; };
DupEntry dupCache[DUP_SIZE];
uint8_t dupNext = 0;

// Turnos (D-045): Frec = minutos hasta el turno del nodo antes del siguiente envío al servidor
#define SLOT_GUARD_S     120                  // El último turno termina 2 min antes del envío (reintentos con 4 repetidores)
#define SLOT_MIN_SPAN_S  30
#define SLOT_MIN_WAIT_S  60                   // Espera mínima que se le pide a un nodo
#define FREC_MAX         240
#define DEV_MAX          64                   // Desvío máximo del reloj del nodo: ±25 % (unidades de 1/256)
uint16_t syncAt[MAX_SENSORS];                 // Segundo (16 bits) de la última confirmación enviada
uint8_t syncFrec[MAX_SENSORS];                // Frec enviada en esa confirmación (0 = ninguna)
int8_t syncDev[MAX_SENSORS];                  // Desvío estimado del reloj del nodo (1/256)

// Partes de una trama válida (loraCheckData)
struct Frame {
  uint8_t headerLen;                          // Largo del encabezado "DTA-XXX-0xId"
  char type;                                  // 'd' dato, 'a' confirmación
  uint8_t ttl;                                // Saltos restantes (5 = directo del nodo)
  uint8_t dataStart;                          // Inicio de los valores
  uint8_t dataEnd;                            // Última coma (antes del CS)
  uint8_t nValues;                            // Valores sin contar Vcc
  uint64_t id;                                // Id del sensor (distinto de 0)
};
char gatewayId[16] = "";                      // IMEI del módem (15 dígitos)
char* resp = NULL;                            // Apunta al buffer local de comunicaciones()
uint16_t respLen = 0;

bool loraOk = false;                          // Radio LoRa inicializado (se informa al servidor en &lr=)
bool netRegistered = false;                   // Registrado en la red celular
bool serverOk = false;                        // Último envío al servidor exitoso
bool restartGSM = true;                       // Configuración completa del GSM (al arrancar o tras fallas seguidas)
bool gsmSession = false;                      // Durante la sesión GSM el radio LoRa duerme
bool systemStart = true;
uint8_t signalVar = 0;
uint8_t QoS = 99;
uint8_t commError = 0;
unsigned long commTimer = 0;

// Estado de la WiFi según el ESP8266 (#ST)
enum WifiState : int8_t { ESP_NO_REPLY = -1, WIFI_NOT_SET = 0, WIFI_DISCONNECTED = 1, WIFI_CONNECTED = 2 };
int8_t wifiState = ESP_NO_REPLY;
int8_t wifiRssi = 0;                          // dBm
char lastChannel = '-';                       // Canal del último envío: 'w' WiFi, 'g' GSM, 't' servidor simulado
uint8_t testMode = TEST_MODE;                // Modo de prueba (bits TEST_*, D-050)
// uint8_t testMode = TEST_SYSTEM;                // Modo de prueba (bits TEST_*, D-050)

void loraPoll();                              // Definida en loraComm.h
unsigned long txPeriod();                     // Definida en el .ino
bool wifiRequest();                           // Definida en wifi.h

#pragma endregion Configuracion
