#pragma region Repetidor

#include <SPI.h>
#include <LoRa.h>

// Repetidor LoRa por inundación controlada (spec/funcionamiento.md):
//  - Reenvía datos (d) y confirmaciones (a) de cualquier tipo de sensor, con TTL - 1 y checksum nuevo.
//  - Cada trama se reenvía una sola vez (firma sin TTL ni CS): dos repetidores no se rebotan la misma trama.
//    Una retransmisión del nodo o del gateway (mismo TTL, 2 s o más después) sí se reenvía.
//  - Un dato espera DATA_HOLD_MS + aleatorio; si en ese lapso se oye la confirmación del gateway
//    para ese nodo, ya no se reenvía (el gateway lo recibió).
//  - TTL 0: llegó al máximo de saltos, no se reenvía.

struct RFrame {                               // Partes de una trama válida
  uint8_t len;
  uint8_t headerLen;                          // "DTA-XXX-0xId"
  char type;                                  // 'd' dato, 'a' confirmación
  uint8_t ttl;
  uint8_t ttlPos;                             // Posición del dígito del TTL
  uint8_t lastComma;                          // Coma antes del CS
};

struct Seen { uint16_t sig; uint8_t ttl; bool used; unsigned long at; };
struct Pending { bool used; char type; unsigned long start; unsigned long wait; char frame[FRAME_LEN]; };

Seen seen[SEEN_SIZE];
uint8_t seenNext = 0;
Pending pending[PENDING_SIZE];

struct Stats {
  uint16_t received, forwarded, duplicates, ttlExpired, invalid, cancelled, dropped;
};
Stats stats;

bool loraOk = false;
unsigned long loraRetryAt = 0;
unsigned long radioAt = 0;                            // Última configuración del radio (D-R06)
unsigned long statsAt = 0;

// ---------- Utilidades ----------

int calculateSum(const char* str, uint8_t len) {
  int sum = 0;
  for (uint8_t i = 0; i < len; i++) sum += str[i];
  return sum;
}

uint16_t crc16(uint16_t crc, const char* p, uint8_t n) {
  for (uint8_t i = 0; i < n; i++) {
    crc ^= (uint8_t) p[i] << 8;
    for (uint8_t b = 0; b < 8; b++) crc = (crc & 0x8000) ? (crc << 1) ^ 0x1021 : crc << 1;
  }
  return crc;
}

// ---------- Radio ----------

bool initLoRa() {
  for (uint8_t i = 1; i <= LORA_INIT_RETRIES; i++) {
    if (LoRa.begin(FREQUENCY)) {
      LoRa.setTxPower(20);                            // Potencia de transmisión 20 dBm
      LoRa.setSignalBandwidth(125E3);                 // Ancho de banda 125 kHz
      LoRa.setSpreadingFactor(9);                     // Factor de propagación 9
      LoRa.setCodingRate4(5);                         // Tasa de codificación 4/5
      if (!loraOk) DBG_PRINTLN(F("-> LoRa inicializado correctamente"));   // Solo al cambiar de estado
      loraOk = true;
      radioAt = millis();
      return true;
    }
    DBG_PRINT(F("-> LoRa: intento ")); DBG_PRINT(i); DBG_PRINTLN(F(" fallido"));
    delay(200);
  }
  loraOk = false;
  loraRetryAt = millis();
  DBG_PRINTLN(F("-> LoRa no inicializado ✘ (se reintenta en 10 s)"));
  return false;
}

// Lee un paquete del radio (false si no hay o no cabe)
bool readPacket(char* buf) {
  if (LoRa.parsePacket() <= 0) return false;
  uint8_t n = 0;
  bool bad = false;
  while (LoRa.available()) {
    char c = (char) LoRa.read();
    if (n < FRAME_LEN - 1 && c != '\0') buf[n++] = c; else bad = true;
  }
  buf[n] = '\0';
  return !bad && n > 0;
}

// ---------- Tramas ----------

// Cualquier trama DTA: <encabezado>,<d|a>,<TTL>,<campos...>,<CS>. No interpreta los valores:
// el repetidor no depende del tipo de sensor.
bool parseFrame(const char* t, RFrame& f) {
  if (strncmp_P(t, PSTR("DTA-"), 4) != 0) return false;
  uint8_t len = 0, commas = 0;
  f.headerLen = 0;
  f.lastComma = 0;
  for (; t[len]; len++) {
    if (t[len] < ' ' || t[len] > '~') return false;
    if (t[len] == ',') {
      if (commas++ == 0) f.headerLen = len;
      f.lastComma = len;
    }
  }
  if (len >= FRAME_LEN || commas < 4 || f.headerLen < 5) return false;
  f.len = len;
  f.type = t[f.headerLen + 1];
  if ((f.type != 'd' && f.type != 'a') || t[f.headerLen + 2] != ',') return false;
  f.ttlPos = f.headerLen + 3;
  if (!isDigit(t[f.ttlPos]) || t[f.ttlPos + 1] != ',') return false;
  f.ttl = t[f.ttlPos] - '0';
  if (f.ttl > TTL_MAX) return false;
  if (f.lastComma <= f.ttlPos + 1) return false;                       // Al menos un campo después del TTL
  uint8_t csLen = len - f.lastComma - 1;
  if (csLen == 0 || csLen > 5) return false;
  for (uint8_t i = f.lastComma + 1; i < len; i++) if (!isDigit(t[i])) return false;
  return calculateSum(t, f.lastComma + 1) == atoi(t + f.lastComma + 1);
}

// Firma de la trama sin TTL ni CS: las copias de una misma transmisión tienen la misma firma
uint16_t frameSignature(const char* t, const RFrame& f) {
  uint16_t crc = crc16(0xFFFF, t, f.ttlPos);                          // Encabezado + tipo
  return crc16(crc, t + f.ttlPos + 1, f.lastComma - f.ttlPos);        // Campos (sin el TTL)
}

// Trama a reenviar: mismo contenido con TTL - 1 y checksum nuevo
bool buildForward(const char* t, const RFrame& f, char* out) {
  memcpy(out, t, f.ttlPos);
  uint8_t n = f.ttlPos;
  out[n++] = '0' + f.ttl - 1;
  uint8_t restLen = f.lastComma - f.ttlPos;                            // ",campos...," (incluye la última coma)
  memcpy(out + n, t + f.ttlPos + 1, restLen);
  n += restLen;
  int w = snprintf_P(out + n, FRAME_LEN - n, PSTR("%d"), calculateSum(out, n));
  return w > 0 && n + w < FRAME_LEN;
}

// ---------- Anti-duplicados ----------

// Busca la firma entre las tramas vistas en los últimos SEEN_MS
Seen* findSeen(uint16_t sig) {
  for (uint8_t i = 0; i < SEEN_SIZE; i++) {
    if (seen[i].used && seen[i].sig == sig && millis() - seen[i].at < SEEN_MS) return &seen[i];
  }
  return NULL;
}

// ¿Es copia de una trama ya reenviada? Una copia con TTL menor viene de otro repetidor (rebote);
// una con el mismo TTL o mayor, después de REFWD_MS, es una retransmisión del nodo o del gateway
// (no llegó la confirmación) y se reenvía otra vez (D-R02).
bool isDuplicate(uint16_t sig, uint8_t ttl) {
  Seen* s = findSeen(sig);
  if (s == NULL) return false;
  if (ttl >= s->ttl && millis() - s->at >= REFWD_MS) {
    s->at = millis();
    s->ttl = ttl;
    return false;
  }
  return true;
}

void rememberSignature(uint16_t sig, uint8_t ttl) {
  if (findSeen(sig)) return;                         // Retransmisión: ya actualizada en isDuplicate()
  seen[seenNext].sig = sig;
  seen[seenNext].ttl = ttl;
  seen[seenNext].at = millis();
  seen[seenNext].used = true;
  seenNext = (seenNext + 1) % SEEN_SIZE;
}

// ---------- Cola de reenvío ----------

// Confirmación oída para el nodo 'header': ya no hace falta reenviar sus datos pendientes
void cancelPendingData(const char* header, uint8_t headerLen) {
  for (uint8_t i = 0; i < PENDING_SIZE; i++) {
    Pending& p = pending[i];
    if (p.used && p.type == 'd' && strncmp(p.frame, header, headerLen) == 0 && p.frame[headerLen] == ',') {
      p.used = false;
      stats.cancelled++;
      DBG_PRINT(F("   x Cancelado (confirmado por el gateway): ")); DBG_PRINTLN(p.frame);
    }
  }
}

bool schedule(const char* frame, char type) {
  for (uint8_t i = 0; i < PENDING_SIZE; i++) {
    Pending& p = pending[i];
    if (p.used) continue;
    strcpy(p.frame, frame);
    p.type = type;
    p.start = millis();
    p.wait = type == 'd' ? DATA_HOLD_MS + random(0, DATA_JITTER_MS + 1)
                         : (unsigned long) random(ACK_JITTER_MIN_MS, ACK_JITTER_MAX_MS + 1);
    p.used = true;
    return true;
  }
  stats.dropped++;
  DBG_PRINTLN(F("   ! Cola de reenvío llena: trama descartada"));
  return false;
}

// Tiempo en el aire (ms) de 'len' bytes a SF9 / 125 kHz / CR 4/5 + 20 ms de margen (63 bytes ≈ 410 ms)
unsigned long airtimeMs(uint8_t len) {
  unsigned long sym = 8 + ((8UL * len + 8 + 35) / 36) * 5 + 13;
  return (sym * 4096UL + 999) / 1000 + 20;
}

// D-R06: endPacket() de la librería espera sin límite el aviso de "transmitido"; si el radio se reinicia durante la
// transmisión (caída de tensión), el repetidor quedaba colgado. Se transmite sin bloquear y se espera el tiempo en el aire.
void transmit(const char* frame) {
  LoRa.beginPacket();
  LoRa.print(frame);
  LoRa.endPacket(true);                               // Sin bloquear
  delay(airtimeMs(strlen(frame)));                    // ~0.2–0.4 s; luego parsePacket() vuelve a escuchar
  stats.forwarded++;
  DBG_PRINT(F("   -> Tx ")); DBG_PRINTLN(frame);
}

bool queueBusy() {
  for (uint8_t i = 0; i < PENDING_SIZE; i++) if (pending[i].used) return true;
  return false;
}

// Transmite la primera trama cuyo tiempo de espera ya pasó (una por llamada)
void serviceQueue() {
  for (uint8_t i = 0; i < PENDING_SIZE; i++) {
    Pending& p = pending[i];
    if (p.used && millis() - p.start >= p.wait) {
      p.used = false;
      transmit(p.frame);
      return;
    }
  }
}

// ---------- Recepción ----------

void handleFrame(const char* t) {
  RFrame f;
  stats.received++;
  if (!parseFrame(t, f)) {
    stats.invalid++;
    DBG_PRINT(F("Rx ✘ ")); DBG_PRINTLN(t);
    return;
  }
  if (f.type == 'a') cancelPendingData(t, f.headerLen);     // También con copias repetidas de la confirmación
  uint16_t sig = frameSignature(t, f);
  if (isDuplicate(sig, f.ttl)) { stats.duplicates++; return; }
  rememberSignature(sig, f.ttl);
  DBG_PRINT(F("Rx <- ")); DBG_PRINT(t);
  if (f.ttl == 0) {
    stats.ttlExpired++;
    DBG_PRINTLN(F("  [TTL 0: no se reenvía]"));
    return;
  }
  DBG_PRINTLN();
  char out[FRAME_LEN];
  if (buildForward(t, f, out)) schedule(out, f.type);
}

void serviceRadio() {
  char buf[FRAME_LEN];
  if (readPacket(buf)) handleFrame(buf);
}

void printStats() {
  DBG_PRINT(F("\n[Repetidor] rx ")); DBG_PRINT(stats.received);
  DBG_PRINT(F(" · reenviadas ")); DBG_PRINT(stats.forwarded);
  DBG_PRINT(F(" · duplicadas ")); DBG_PRINT(stats.duplicates);
  DBG_PRINT(F(" · TTL 0 ")); DBG_PRINT(stats.ttlExpired);
  DBG_PRINT(F(" · inválidas ")); DBG_PRINT(stats.invalid);
  DBG_PRINT(F(" · canceladas ")); DBG_PRINT(stats.cancelled);
  DBG_PRINT(F(" · descartadas ")); DBG_PRINTLN(stats.dropped);
}

// Llamar en cada vuelta de loop()
void serviceRepeater() {
  if (!loraOk) {
    if (millis() - loraRetryAt >= LORA_RETRY_MS) initLoRa();
    return;
  }
  // D-R06: el radio se configura de nuevo cada RADIO_REFRESH_MS (sin cola pendiente): una caída de tensión breve lo
  // deja en modo FSK / 434 MHz y el repetidor dejaba de oír sin saberlo
  if (millis() - radioAt >= RADIO_REFRESH_MS && !queueBusy()) initLoRa();
  serviceRadio();
  serviceQueue();
  if (millis() - statsAt >= STATS_PERIOD_MS) {
    statsAt = millis();
    printStats();
  }
}

#pragma endregion Repetidor
