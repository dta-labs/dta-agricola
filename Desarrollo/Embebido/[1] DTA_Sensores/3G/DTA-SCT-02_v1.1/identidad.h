#pragma region Identidad
// Encabezado e Id del nodo, común a todos los nodos DTA v1.1.
// ⚠ ARCHIVO IDÉNTICO en todos los nodos (DTA_LoRa_WM_v1.1, DTA_LoRa_PT_v1.1, ...).
//
// El Id es hexadecimal (1 a 16 dígitos, distinto de 0). Según el nodo sale del sensor instalado
// (DS18B20: dirección de 16 dígitos; SHT4x: número de serie) o, si el nodo no tiene un sensor con
// número de serie (p. ej. PT), de un número aleatorio que se genera una sola vez y se guarda en EEPROM.
// En modo de prueba (TEST, D-N09) el Id es 7E57 ("TEST") + código de tipo + número de 3 dígitos
// (p. ej. 0x7E571001): hexadecimal como cualquier otro, y ningún Id aleatorio empieza con 7E57.

#include <EEPROM.h>

#define ID_EE_ADDR   0                      // [0] marca | [1..4] Id | [5] CRC
#define ID_EE_MAGIC  0xD5

char hexDigit(uint8_t v) { return v < 10 ? '0' + v : 'A' + v - 10; }

// 1 a 16 dígitos hexadecimales y distinto de 0
bool validHexId(const char* id) {
  uint8_t n = 0;
  bool nonZero = false;
  for (; id[n]; n++) {
    if (!isxdigit(id[n])) return false;
    if (id[n] != '0') nonZero = true;
  }
  return n >= 1 && n <= 16 && nonZero;
}

#define TEST_ID_PREFIX 0x7E57U              // "TEST": primeros 4 dígitos de los Id de prueba (D-N09)

// Los Id que empiezan con 7E57 quedan reservados para el modo de prueba
bool reservedTestId(uint32_t v) { return (v >> 16) == TEST_ID_PREFIX; }

// Id de prueba "7E57" + código de tipo (1 dígito hex: 1 WM, 2 PT, 3 HT, 4 SCT, 5 WM3, 6 NS, 7 NS5, 8 CP, 9 CP2; D-N10) + número 001–999
// (p. ej. "7E571001"). out: al menos 9 bytes.
void testId(char* out, uint8_t typeCode, uint16_t num) {
  snprintf_P(out, 9, PSTR("%04X%X%03u"), TEST_ID_PREFIX, (unsigned) (typeCode & 0xF), (unsigned) (num % 1000));
}

// nodeHeader = "DTA-<tipo>-0x<ID>" (Id en mayúsculas). type está en flash: PSTR("WM").
bool setNodeHeader(PGM_P type, const char* id) {
  nodeHeader[0] = '\0';
  if (!validHexId(id)) return false;
  strcpy_P(nodeHeader, PSTR("DTA-"));
  strncat_P(nodeHeader, type, 8);
  strcat_P(nodeHeader, PSTR("-0x"));
  uint8_t n = strlen(nodeHeader);
  for (uint8_t i = 0; id[i] && n < HEADER_LEN - 1; i++) nodeHeader[n++] = toupper(id[i]);
  nodeHeader[n] = '\0';
  return true;
}

uint8_t idCrc(const uint8_t* p, uint8_t n) {
  uint8_t crc = 0;
  for (uint8_t i = 0; i < n; i++) {
    crc ^= p[i];
    for (uint8_t b = 0; b < 8; b++) crc = (crc & 0x80) ? (crc << 1) ^ 0x07 : crc << 1;
  }
  return crc;
}

// Ruido de una entrada analógica libre + reloj: solo para generar el Id la primera vez
uint32_t entropy32() {
  uint32_t v = micros();
  for (uint8_t i = 0; i < 64; i++) {
    v = (v << 1) | (v >> 31);
    v ^= analogRead(A7) ^ ((uint32_t) micros() << 7);
    delayMicroseconds(97);
  }
  return v;
}

// Id de 8 dígitos guardado en EEPROM; se genera la primera vez (no cambia al volver a cargar el sketch)
void persistentId(char* out) {
  uint8_t b[4];
  bool ok = EEPROM.read(ID_EE_ADDR) == ID_EE_MAGIC;
  for (uint8_t i = 0; i < 4; i++) b[i] = EEPROM.read(ID_EE_ADDR + 1 + i);
  if (!ok || EEPROM.read(ID_EE_ADDR + 5) != idCrc(b, 4)) {
    randomSeed(entropy32());
    uint32_t v;
    do {
      v = ((uint32_t) random(0x10000) << 16) | (uint32_t) random(0x10000);
      v |= 0x10000000UL;                     // Siempre 8 dígitos (sin ceros a la izquierda)
    } while (reservedTestId(v));             // Reservado para los Id de prueba (D-N09)
    for (uint8_t i = 0; i < 4; i++) b[i] = v >> (24 - 8 * i);
    for (uint8_t i = 0; i < 4; i++) EEPROM.update(ID_EE_ADDR + 1 + i, b[i]);
    EEPROM.update(ID_EE_ADDR + 5, idCrc(b, 4));
    EEPROM.update(ID_EE_ADDR, ID_EE_MAGIC);
    Serial.println(F("  - Id nuevo generado y guardado en EEPROM"));
  }
  for (uint8_t i = 0; i < 4; i++) { out[2 * i] = hexDigit(b[i] >> 4); out[2 * i + 1] = hexDigit(b[i] & 0xF); }
  out[8] = '\0';
}

#pragma endregion Identidad
