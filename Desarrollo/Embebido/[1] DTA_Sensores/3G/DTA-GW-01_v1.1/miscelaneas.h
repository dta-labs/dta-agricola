#pragma region Common

void (*resetSoftware)(void) = 0;

int freeRam() {
  extern int __heap_start, *__brkval;
  int v;
  return (int) &v - (__brkval == 0 ? (int) &__heap_start : (int) __brkval);
}

// Memoria mínima libre desde el arranque (solo en la placa): al iniciar se marca la RAM libre
// y luego se cuenta cuánta nunca llegó a usar la pila. Es la medida real del margen de memoria.
#if defined(__AVR__)
#define RAM_PAINT 0xC5
extern uint8_t _end;

void paintFreeRam() {                                 // Llamar al inicio de setup()
  uint8_t* p = &_end;
  uint8_t* top = (uint8_t*) SP - 32;
  while (p < top) *p++ = RAM_PAINT;
}

uint16_t minFreeRam() {
  const uint8_t* p = &_end;
  uint16_t n = 0;
  while (*p == RAM_PAINT) { p++; n++; }
  return n;
}
#endif

int calculateSum(const char* str, uint8_t len) {
  int sum = 0;
  for (uint8_t i = 0; i < len; i++) sum += str[i];
  return sum;
}

// ---------- Ids de sensores: texto "0x1A2B" <-> número de 64 bits ----------

// "0x" + 1..16 dígitos hex (mayúsculas o minúsculas). El Id 0 no es válido.
bool parseId(const char* s, uint8_t len, uint64_t& id) {
  if (len < 3 || len > ID_LEN - 1 || s[0] != '0' || toupper(s[1]) != 'X') return false;
  id = 0;
  for (uint8_t i = 2; i < len; i++) {
    char c = toupper(s[i]);
    uint8_t v;
    if (c >= '0' && c <= '9') v = c - '0';
    else if (c >= 'A' && c <= 'F') v = c - 'A' + 10;
    else return false;
    id = (id << 4) | v;
  }
  return id != 0;
}

// Escribe el Id como texto "0x" + hex en mayúsculas sin ceros a la izquierda (out: al menos ID_LEN bytes)
void formatId(uint64_t id, char* out) {
  uint8_t n = 1;                                      // Cantidad de dígitos hex
  for (uint64_t v = id >> 4; v; v >>= 4) n++;
  out[0] = '0';
  out[1] = 'x';
  out[2 + n] = '\0';
  for (uint8_t i = 0; i < n; i++, id >>= 4) {         // Del último dígito al primero
    uint8_t v = id & 0xF;
    out[1 + n - i] = v < 10 ? '0' + v : 'A' + v - 10;
  }
}

// Clave de 32 bits del Id (D-044): el mismo número si cabe en 32 bits (SHT, SCT, PSI); los Ids de 64 bits
// (DS18B20) se mezclan en 32 bits. Con 20 sensores la probabilidad de que dos Ids distintos coincidan es ~1e-8.
uint32_t idKey(uint64_t id) {
  if ((id >> 32) == 0) return (uint32_t) id;
  uint32_t k = (uint32_t) id ^ ((uint32_t) (id >> 32) * 0x9E3779B1UL);
  return k ? k : 1;
}

// ---------- Lecturas empaquetadas a 4 bits por carácter (D-044) ----------
// Alfabeto de los valores: 0-9 → 0-9, '-' → 10, '.' → 11, ',' → 12; 15 = fin. Se reconstruye el texto exacto.

uint8_t packNibble(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c == '-') return 10;
  if (c == '.') return 11;
  if (c == ',') return 12;
  return 15;
}

char unpackNibble(uint8_t v) {
  if (v <= 9) return '0' + v;
  if (v == 10) return '-';
  if (v == 11) return '.';
  if (v == 12) return ',';
  return '\0';
}

// Guarda 'len' caracteres (hasta 2 × DATA_PACKED - 1); el resto queda en 15 (fin)
void packData(uint8_t* out, const char* s, uint8_t len) {
  memset(out, 0xFF, DATA_PACKED);
  for (uint8_t i = 0; i < len && i < 2 * DATA_PACKED - 1; i++) {
    uint8_t v = packNibble(s[i]);
    if (i & 1) out[i / 2] = (out[i / 2] & 0xF0) | v;
    else out[i / 2] = (out[i / 2] & 0x0F) | (v << 4);
  }
}

uint8_t packedNibble(const uint8_t* in, uint8_t i) {
  return (i & 1) ? in[i / 2] & 0x0F : in[i / 2] >> 4;
}

bool packedEmpty(const uint8_t* in) {
  return packedNibble(in, 0) == 15;
}

void printPacked(Print& out, const uint8_t* in) {
  for (uint8_t i = 0; i < 2 * DATA_PACKED; i++) {
    char c = unpackNibble(packedNibble(in, i));
    if (!c) return;
    out.print(c);
  }
}

// Cuenta los caracteres que se imprimirían (para medir la URL sin armarla)
class CountPrint : public Print {
 public:
  uint16_t n = 0;
  size_t write(uint8_t) { n++; return 1; }
};

bool isHexadecimal(const char* id) {
  uint64_t v;
  return parseId(id, strlen(id), v);
}

// ---------- Modo de prueba (D-050) ----------

bool traceComm() { return testMode & (TEST_COMM_WIFI | TEST_COMM_GSM); }   // Traza → / ← de la comunicación

// Canal de envío: 'w' solo WiFi (0x01), 'g' solo GSM (0x02), 'a' WiFi y GSM de respaldo (producción o 0x03)
char commChannel() {
  uint8_t c = testMode & (TEST_COMM_WIFI | TEST_COMM_GSM);
  return c == TEST_COMM_WIFI ? 'w' : c == TEST_COMM_GSM ? 'g' : 'a';
}

// Servidor simulado sin enviar nada (solo el bit de sistema)
bool simulatedServer() { return (testMode & TEST_SYSTEM) && !(testMode & (TEST_COMM_WIFI | TEST_COMM_GSM)); }

// ---------- Esperas que no pierden paquetes LoRa ----------

void idleTasks() {
  if (!gsmSession) loraPoll();                        // Durante la sesión de envío el radio duerme
}

void waitMs(unsigned long ms) {
  unsigned long t0 = millis();
  while (millis() - t0 < ms) idleTasks();
}

#pragma endregion Common
