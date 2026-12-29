#pragma region LoRa

#include <SPI.h>
#include <LoRa.h>

// Cola de paquetes recibidos: se llena en loraPoll() (fuera de la sesión GSM; durante
// la sesión el radio duerme) y se procesa en serviceLoRa().
char rxQueue[RXQ_SIZE][PKT_LEN];
uint8_t rxTail = 0;
uint8_t rxCount = 0;
uint16_t rxDropped = 0;

// D-053: además de al arrancar, se llama después de CADA envío al servidor. Los picos de corriente del GSM (hasta 2 A)
// y del ESP8266 pueden reiniciar el RFM95 sin reiniciar el Arduino: el radio vuelve a modo FSK / 434 MHz, el gateway
// deja de oír a todos los sensores y seguía informando lr=1. Configurarlo de nuevo cuesta ~30 ms por envío.
bool initLoRa() {
  for (uint8_t i = 1; i <= LORA_INIT_RETRIES; i++) {
    if (LoRa.begin(FREQUENCY)) {
      LoRa.setTxPower(20);                            // Potencia de transmisión 20 dBm
      LoRa.setSignalBandwidth(125E3);                 // Ancho de banda 125 kHz
      LoRa.setSpreadingFactor(9);                     // Factor de propagación 9
      LoRa.setCodingRate4(5);                         // Tasa de codificación 4/5
      if (!loraOk) DBG_PRINTLN(F("-> LoRa inicializado correctamente"));   // Solo al cambiar de estado
      loraOk = true;
      return true;
    }
    DBG_PRINT(F("-> LoRa: intento ")); DBG_PRINT(i); DBG_PRINTLN(F(" fallido"));
    waitMs(500);
  }
  loraOk = false;
  DBG_PRINTLN(F("-> LoRa no inicializado ✘"));
  return false;
}

// Debe llamarse con frecuencia: parsePacket() vuelve a armar la recepción del radio
void loraPoll() {
  if (!loraOk) return;
  if (LoRa.parsePacket() <= 0) return;
  if (rxCount >= RXQ_SIZE) { rxDropped++; return; }
  char* pkt = rxQueue[(rxTail + rxCount) % RXQ_SIZE];
  uint8_t n = 0;
  bool tooLong = false;
  while (LoRa.available()) {
    char c = (char) LoRa.read();
    if (n < PKT_LEN - 1) pkt[n++] = c; else tooLong = true;
  }
  pkt[n] = '\0';
  if (!tooLong && n > 0 && strlen(pkt) == n) rxCount++;
}

// ---------- Lista de sensores ----------

int getPossition(uint64_t id) {
  uint32_t k = idKey(id);
  for (uint8_t i = 0; i < cfg.count; i++) if (cfg.ids[i] == k) return i;
  return -1;
}

int getPossition(const char* id) {                   // Id completo, sin importar mayúsculas
  uint64_t v;
  return parseId(id, strlen(id), v) ? getPossition(v) : -1;
}

int setPossition(uint64_t id) {                      // Máximo MAX_SENSORS elementos
  if (getPossition(id) != -1 || cfg.count >= MAX_SENSORS) return -1;
  cfg.ids[cfg.count] = idKey(id);
  return cfg.count++;
}

// Separadores de la lista: coma, espacio o comillas (el servidor responde "5"0xA"0xB")
bool isListSeparator(char c) {
  return c == ',' || c == ' ' || c == '"';
}

// Siguiente Id válido de la lista [p, end); los inválidos se omiten. Devuelve false al terminar.
bool nextListId(const char*& p, const char* end, uint64_t& id) {
  while (p < end) {
    while (p < end && isListSeparator(*p)) p++;
    const char* start = p;
    while (p < end && !isListSeparator(*p)) p++;
    if (p > start && parseId(start, p - start, id)) return true;
  }
  return false;
}

// Carga una lista de Ids delimitada por [p, end)
void setSensorList(const char* p, const char* end) {
  memset(cfg.ids, 0, sizeof(cfg.ids));
  cfg.count = 0;
  uint64_t id;
  while (cfg.count < MAX_SENSORS && nextListId(p, end, id)) cfg.ids[cfg.count++] = idKey(id);
}

// Posición sin datos: sin lectura, antigüedad inicial y sin sincronización de turno
void clearSlot(uint8_t i) {
  memset(dataPacked[i], 0xFF, DATA_PACKED);
  dataAge[i] = 1;                                     // Sin datos todavía
  syncFrec[i] = 0;
  syncDev[i] = 0;
  for (uint8_t k = 0; k < DUP_SIZE; k++) if (dupCache[k].slot == i) dupCache[k].slot = 0xFF;
}

// Antes de cargar una lista nueva [p, end): borra las lecturas de las posiciones cuyo Id cambia,
// para que una lectura pendiente no se atribuya al sensor que ahora ocupa esa posición
void clearChangedSlots(const char* p, const char* end) {
  for (uint8_t i = 0; i < MAX_SENSORS; i++) {
    uint64_t id;
    bool same = nextListId(p, end, id) && i < cfg.count && cfg.ids[i] == idKey(id);
    if (!same) clearSlot(i);                          // Sensor distinto: se borra su histórico
  }
}

void clearAllData() {
  for (uint8_t i = 0; i < MAX_SENSORS; i++) clearSlot(i);
  memset(dupCache, 0xFF, sizeof(dupCache));
}

// ---------- Tramas estándar: DTA-<TIPO>-0xId,<d|a>,TTL,V1[,V2,V3,V4],Vcc,CS (D-041) ----------

// Lee el Id ("0x...") del encabezado de la trama
bool extractId(const char* t, uint8_t headerLen, uint64_t& id) {
  for (uint8_t i = 0; i + 1 < headerLen; i++) {
    if (t[i] == '0' && (t[i + 1] == 'x' || t[i + 1] == 'X')) return parseId(t + i, headerLen - i, id);
  }
  return false;
}

// Campo numérico: [-]dígitos[.dígitos]
bool isNumberField(const char* s, uint8_t len) {
  uint8_t i = 0, digits = 0;
  if (i < len && s[i] == '-') i++;
  while (i < len && isDigit(s[i])) { i++; digits++; }
  if (i < len && s[i] == '.') {
    i++;
    while (i < len && isDigit(s[i])) { i++; digits++; }
  }
  return digits > 0 && i == len;
}

// Tipo de sensor (texto entre "DTA-" y "-0x") igual a 'tag'. Completo, no solo el inicio: WM3 no es WM,
// NS5 no es NS, CP2 no es CP (nomenclatura D-051)
bool frameTypeIs(const char* t, const Frame& f, PGM_P tag) {
  uint8_t n = strlen_P(tag);
  return f.headerLen > 4 + n && strncmp_P(t + 4, tag, n) == 0 && t[4 + n] == '-';
}

// D-054: temperatura de todos los sensores: -30 a 85 °C, o -127 = sensor no presente / en falla. El SHT4x mide de
// -40 a 125 °C y el DS18B20 de -55 a 125 °C: la ventana es la del uso agrícola, no la del sensor.
bool tempInRange(float v) {
  return v == -127 || (v >= -30.0 && v <= 85.0);
}

// Rango de un valor según el tipo de sensor. idx: 0 = primer valor. Los tipos sin regla propia (NS, NS5,
// CP, CP2 hasta definir su hardware, y cualquier otro) solo se validan como números en [VAL_MIN, VAL_MAX].
// Nomenclatura (D-051): HT = antes SHT, PT = antes PSI; se aceptan los dos nombres.
bool valueInRange(const char* t, const Frame& f, uint8_t idx, float v) {
  if (frameTypeIs(t, f, PSTR("HT")) || frameTypeIs(t, f, PSTR("SHT"))) {   // Hr, T
    if (f.nValues != 2) return false;
    return idx == 0 ? (v == -1 || (v >= 0 && v <= 100)) : tempInRange(v);
  }
  if (frameTypeIs(t, f, PSTR("SCT"))) {                       // Irms1, Irms2
    if (f.nValues != 2) return false;
    return v >= -1 && v <= 100;
  }
  if (frameTypeIs(t, f, PSTR("WM"))) {                        // Ms 0–240 cb, Hr 0–100 % (-1 = sin sensor), T -25–85 °C (D-052)
    if (f.nValues != 3) return false;
    if (idx == 0) return v >= 0 && v <= 240;
    if (idx == 1) return v == -1 || (v >= 0 && v <= 100);
    return tempInRange(v);
  }
  if (frameTypeIs(t, f, PSTR("WM3"))) {                       // Ms1, Ms2, Ms3 0–240 cb (enteros), Hr 0–100 % (-1 = sin sensor), T -25–85 °C (D-052)
    if (f.nValues != 5) return false;
    if (idx < 3) return v >= 0 && v <= 240;
    if (idx == 3) return v == -1 || (v >= 0 && v <= 100);
    return tempInRange(v);
  }
  if (frameTypeIs(t, f, PSTR("PT")) || frameTypeIs(t, f, PSTR("PSI"))) {   // psi, -1, -1
    if (f.nValues != 3) return false;
    return idx == 0 ? (v >= -1 && v <= PSI_MAX) : true;
  }
  return v >= VAL_MIN && v <= VAL_MAX;
}

// Valida la trama completa y devuelve sus partes. Acepta 1 a MAX_VALUES valores + Vcc (D-041).
bool loraCheckData(const char* t, Frame& f) {
  if (strncmp_P(t, PSTR("DTA-"), 4) != 0) return false;
  uint8_t comma[MAX_VALUES + 5];
  uint8_t n = 0, len = 0;
  for (; t[len]; len++) {
    if (t[len] < ' ' || t[len] > '~') return false;                            // Solo texto imprimible
    if (t[len] == ',') { if (n >= sizeof(comma)) return false; comma[n++] = len; }
  }
  // Encabezado, tipo, TTL, al menos 1 valor + Vcc, CS → mínimo 5 comas
  if (n < 5) return false;
  f.headerLen = comma[0];
  if (!extractId(t, f.headerLen, f.id)) return false;                          // Id hexadecimal distinto de 0
  f.type = t[comma[0] + 1];
  if (!((f.type == 'a' || f.type == 'd') && comma[1] == comma[0] + 2)) return false;   // Validar DataType
  if (comma[2] != comma[1] + 2 || !isDigit(t[comma[1] + 1])) return false;
  f.ttl = t[comma[1] + 1] - '0';
  if (f.ttl > TTL) return false;                                                // Validar TTL (0–5)
  f.dataStart = comma[2] + 1;
  f.dataEnd = comma[n - 1];                                                     // Última coma (antes del CS)
  f.nValues = n - 4;                                                            // Campos entre TTL y CS, sin Vcc
  if (f.nValues < 1 || f.nValues > MAX_VALUES) return false;
  if (f.dataEnd - f.dataStart >= DATA_LEN) return false;                        // Cabe en dataToSend
  for (uint8_t k = 2; k < n - 1; k++) {                                         // Valores y Vcc
    uint8_t a = comma[k] + 1;
    uint8_t flen = comma[k + 1] - a;
    if (!isNumberField(t + a, flen)) return false;
    float v = atof(t + a);
    if (k == n - 2) {
      if (v < 2.0 || v > 6.0) return false;                                     // Validar Vcc
    } else if (!valueInRange(t, f, k - 2, v)) return false;
  }
  if (!isNumberField(t + f.dataEnd + 1, len - f.dataEnd - 1)) return false;
  if (calculateSum(t, f.dataEnd + 1) != atoi(t + f.dataEnd + 1)) return false;  // Validar checksum
  return true;
}

// Tiempo en el aire (ms) de 'len' bytes a SF9 / 125 kHz / CR 4/5 + 20 ms de margen (63 bytes ≈ 410 ms)
unsigned long airtimeMs(uint8_t len) {
  unsigned long sym = 8 + ((8UL * len + 8 + 35) / 36) * 5 + 13;
  return (sym * 4096UL + 999) / 1000 + 20;
}

// D-053: endPacket() de la librería espera sin límite el aviso de "transmitido"; si el radio se reinicia durante la
// transmisión, el gateway quedaba colgado. Se transmite sin bloquear y se espera el tiempo en el aire con delay()
// (no waitMs(): su loraPoll() pasaría el radio a recepción a media transmisión).
void loraTxData(const char* dataStr) {
  LoRa.idle();
  Serial.print(F("\n        ~ Confirmación: ")); Serial.print(dataStr);
  LoRa.beginPacket();
  LoRa.print(dataStr);
  LoRa.endPacket(true);                               // Sin bloquear
  delay(airtimeMs(strlen(dataStr)));
  DBG_PRINT(F(" [Ok]"));
}

// ---------- Turnos (D-045) ----------
// Cada sensor tiene un turno según su posición: los turnos se reparten en la mitad del periodo anterior a cada
// envío al servidor y terminan SLOT_GUARD_S antes. La confirmación lleva en Frec los minutos que debe dormir
// el nodo para transmitir en su turno, corregidos por el desvío de su reloj. En régimen Frec ≈ periodo.
// Los nodos que ya están en campo usan Frec como antes (minutos hasta la siguiente lectura): son compatibles.

uint16_t nowSec() { return (uint16_t) (millis() / 1000UL); }

unsigned long secondsToNextUpload() {
  unsigned long p = txPeriod(), e = millis() - commTimer;
  return e >= p ? 0 : (p - e) / 1000UL;
}

// Segundos antes del envío al servidor en que transmite la posición 'index'
long slotBefore(uint8_t index) {
  long half = (long) (txPeriod() / 1000UL) / 2;
  long guard = SLOT_GUARD_S;
  if (half - guard < SLOT_MIN_SPAN_S) guard = half > SLOT_MIN_SPAN_S ? half - SLOT_MIN_SPAN_S : 0;
  long span = half - guard;
  uint8_t n = cfg.count > 0 ? cfg.count : 1;
  if (index >= n) index = n - 1;
  return guard + span * (2L * (n - 1 - index) + 1) / (2L * n);
}

// Minutos que debe dormir el sensor 'index' para llegar a su turno
uint8_t slotFrec(uint8_t index) {
  long period = (long) (txPeriod() / 1000UL);
  long toUpload = (long) secondsToNextUpload();
  long wait = toUpload - slotBefore(index);
  // Si el nodo ya transmitió en la ventana de este envío (o poco antes, por el desvío de su reloj), su siguiente
  // turno es el del envío siguiente: no se le pide una segunda lectura para el mismo envío
  bool served = toUpload <= period / 2 + period / 8;
  if (served || wait < SLOT_MIN_WAIT_S) wait += period;
  while (wait < SLOT_MIN_WAIT_S) wait += period;
  long denom = 60L * (256 + syncDev[index]);          // Reloj del nodo más lento (dev > 0) → menos minutos
  long f = (wait * 256 + denom / 2) / denom;
  if (f < 1) f = 1;
  if (f > FREC_MAX) f = FREC_MAX;
  return f;
}

// Estima el desvío del reloj del nodo: tiempo real entre dos transmisiones / Frec pedida
void updateClockDeviation(uint8_t index) {
  if (syncFrec[index] == 0) return;
  long nominal = 60L * syncFrec[index];
  long elapsed = (uint16_t) (nowSec() - syncAt[index]);
  if (elapsed * 4 < nominal * 3 || elapsed * 4 > nominal * 5) return;    // Fuera de ±25 %: ciclo perdido o retraso
  long meas = elapsed * 256 / nominal - 256;
  int dev = syncDev[index] + (meas - syncDev[index]) / 4;
  if (dev > DEV_MAX) dev = DEV_MAX;
  if (dev < -DEV_MAX) dev = -DEV_MAX;
  syncDev[index] = dev;
}

void sendConfirmation(const char* header, uint8_t headerLen, uint8_t index) {
  char ack[PKT_LEN];
  int frec = slotFrec(index);
  syncFrec[index] = frec;
  syncAt[index] = nowSec();
  memcpy(ack, header, headerLen);
  uint8_t n = headerLen;
  n += snprintf_P(ack + n, sizeof(ack) - n, PSTR(",a,%d,%d,"), TTL, frec);
  snprintf_P(ack + n, sizeof(ack) - n, PSTR("%d"), calculateSum(ack, n));
  waitMs(ACK_DELAY_MS);                               // Da tiempo al sensor de pasar a recepción
  loraTxData(ack);
}

void discoverNewSensor(uint64_t id) {
  int index = setPossition(id);
  if (index != -1) {
    char txt[ID_LEN];
    formatId(id, txt);                                // Id completo (la lista guarda solo su clave)
    Serial.print(F("\n     [")); Serial.print(index); Serial.print(F("] <- ")); Serial.print(txt);
  }
}

// Firma del dato (valores + Vcc, sin TTL ni CS): identifica las copias de una misma transmisión
uint16_t payloadSignature(const char* p, uint8_t len) {
  uint16_t crc = 0xFFFF;
  for (uint8_t i = 0; i < len; i++) {
    crc ^= (uint8_t) p[i] << 8;
    for (uint8_t b = 0; b < 8; b++) crc = (crc & 0x8000) ? (crc << 1) ^ 0x1021 : crc << 1;
  }
  return crc;
}

uint8_t nowTicks() { return (uint8_t) (millis() >> 8); }   // ~0.256 s, para ventanas cortas (D-042)

// Copia reciente de este dato (misma posición y firma) en el filtro común, o NULL
DupEntry* findDup(uint8_t index, uint16_t sig) {
  uint8_t now = nowTicks();
  for (uint8_t k = 0; k < DUP_SIZE; k++) {
    DupEntry& d = dupCache[k];
    if (d.slot == index && d.sig == sig && (uint8_t) (now - d.rxAt) < DUP_WINDOW_TICKS) return &d;
  }
  return NULL;
}

DupEntry* rememberDup(uint8_t index, uint16_t sig) {
  for (uint8_t k = 0; k < DUP_SIZE; k++) if (dupCache[k].slot == index) dupCache[k].slot = 0xFF;   // Uno por sensor
  DupEntry& d = dupCache[dupNext];
  dupNext = (dupNext + 1) % DUP_SIZE;
  d.slot = index;
  d.sig = sig;
  d.rxAt = d.ackAt = nowTicks();
  return &d;
}

void processData(const char* t, const Frame& f, uint64_t id) {
  int index = getPossition(id);
  if (index == -1) { DBG_PRINT(F(" (sensor no registrado)")); return; }
  uint8_t len = f.dataEnd - f.dataStart;              // Valores y Vcc (sin TTL ni checksum)
  uint16_t sig = payloadSignature(t + f.dataStart, len);
  // Copia del mismo dato (otro repetidor o retransmisión del nodo) dentro de la ventana (D-042)
  DupEntry* d = findDup(index, sig);
  if (d) {
    if ((uint8_t) (nowTicks() - d->ackAt) < REACK_TICKS) { DBG_PRINT(F(" [duplicado]")); return; }
    DBG_PRINT(F(" [duplicado: se confirma de nuevo]"));
  } else {
    packData(dataPacked[index], t + f.dataStart, len);
    dataAge[index] = 0;                               // Lectura nueva: &lo = 1 hasta que el servidor la confirme
    updateClockDeviation(index);
    d = rememberDup(index, sig);
  }
  sendConfirmation(t, f.headerLen, index);
  d->ackAt = nowTicks();
}

// Confirmación (de este u otro gateway, o retransmitida por un repetidor): se ignora sin mensaje
bool isAckFrame(const char* t) {
  const char* c = strchr(t, ',');
  return strncmp_P(t, PSTR("DTA-"), 4) == 0 && c && c[1] == 'a' && c[2] == ',';
}

void handlePacket(const char* t) {
  if (isAckFrame(t)) return;
  Frame f;
  if (!loraCheckData(t, f)) {
    DBG_PRINT(F("\n     -> ")); DBG_PRINT(t);
    DBG_PRINT(F(" Error de lectura / Dispositivo no reconocido"));
    return;
  }
  if (f.type != 'd') return;                          // Confirmaciones (de este u otro gateway, o repetidas)
  uint64_t id = f.id;
  DBG_PRINT(F("\n     -> ")); DBG_PRINT(t);
  if (f.ttl < TTL) { DBG_PRINT(F(" [")); DBG_PRINT(TTL - f.ttl); DBG_PRINT(F(" salto(s)]")); }
  if (cfg.mode == 0) {
    DBG_PRINT(F(" [descubrimiento: sin confirmacion]"));
    discoverNewSensor(id);
  } else {
    processData(t, f, id);
  }
}

// Procesa los paquetes en cola (no reentrante)
void serviceLoRa() {
  static bool busy = false;
  if (busy) return;
  busy = true;
  while (rxCount > 0) {
    handlePacket(rxQueue[rxTail]);
    rxTail = (rxTail + 1) % RXQ_SIZE;
    rxCount--;
  }
  busy = false;
}

#pragma endregion LoRa
