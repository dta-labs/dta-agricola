#pragma region Nodo LoRa
// Núcleo común de los nodos DTA v1.1: trama estándar, confirmación, reintentos y bajo consumo.
// ⚠ ARCHIVO IDÉNTICO en todos los nodos (DTA_LoRa_WM_v1.1, DTA_LoRa_PT_v1.1, ...).
//   Si se cambia aquí, copiarlo a los demás nodos (run_tests avisa si las copias difieren).
//
// Trama de datos:  DTA-<TIPO>-0x<Id>,d,<TTL>,<V1>[,<V2>,<V3>,<V4>],<Vcc>,<CS>
// Confirmación:    DTA-<TIPO>-0x<Id>,a,<TTL>,<Frec>,<CS>
// CS = suma ASCII de todo hasta la última coma (incluida). TTL = saltos restantes (5 = directo).

#include <LoRa.h>

#define LORA_FREQUENCY      915E6           // 433E6 o 915E6 (igual que gateway y repetidores)
#define LORA_INIT_RETRIES   5
#define TTL_MAX             5               // Saltos máximos (repetidores) entre nodo y gateway
#define FRAME_LEN           64              // Trama más larga: 63 caracteres (< 400 ms de aire a SF9)
#define HEADER_LEN          32              // "DTA-" + tipo + "-0x" + 16 dígitos + '\0'
#define PAYLOAD_LEN         24              // "V1,...,Vcc" + '\0' (lo mismo que guarda el gateway)
#define TX_RETRIES          3               // Intentos por ciclo
#define ACK_BASE_MS         2000UL          // Espera de la confirmación sin repetidores
#define ACK_PER_HOP_MS      2400UL          // + por cada salto (ida y vuelta por un repetidor; peor caso 4 saltos: 10 s)
#define RETRY_MIN_S         3               // Pausa aleatoria entre intentos (cubre la sesión GSM del gateway)
#define RETRY_MAX_S         8
#define TIMER_MAX           240             // Minutos máximos entre envíos
#define STARTUP_MAX_S       60              // Al arrancar, espera aleatoria 0–60 s (si se encienden todos juntos)
#ifndef DEFAULT_TIMER
#define DEFAULT_TIMER       5               // Minutos entre envíos hasta la primera confirmación
#endif

char nodeHeader[HEADER_LEN] = "";           // "DTA-WM-0x28FF4A1B2C3D4E5F"
uint8_t nodeTimer = DEFAULT_TIMER;          // Minutos entre envíos (lo fija el gateway)
uint8_t knownHops = TTL_MAX;                // Saltos hasta el gateway (de la última confirmación)
bool loraOk = false;

int calculateSum(const char* str, uint8_t len) {
  int sum = 0;
  for (uint8_t i = 0; i < len; i++) sum += str[i];
  return sum;
}

// ---------- Radio ----------

// D-N11: se llama en CADA ciclo, no solo al arrancar. Una caída de tensión breve (el pico de ~120 mA al transmitir
// a 20 dBm, el regulador del Pro Mini, la batería con el panel solar) reinicia el RFM95 sin reiniciar el
// microcontrolador: el radio vuelve a sus valores de fábrica (modo FSK, 434 MHz) y el nodo seguía "transmitiendo"
// sin que nadie lo escuchara, para siempre. Configurarlo de nuevo cuesta ~30 ms por ciclo.
bool initLoRa() {
  for (uint8_t i = 1; i <= LORA_INIT_RETRIES; i++) {
    if (LoRa.begin(LORA_FREQUENCY)) {
      LoRa.setTxPower(20);                  // 20 dBm
      LoRa.setSignalBandwidth(125E3);       // 125 kHz
      LoRa.setSpreadingFactor(9);           // SF9
      LoRa.setCodingRate4(5);               // 4/5
      LoRa.sleep();
      if (!loraOk) Serial.println(F("  - LoRa inicializado correctamente"));   // Solo al cambiar de estado
      loraOk = true;
      return true;
    }
    delay(200);
  }
  loraOk = false;
  Serial.println(F("  - LoRa no inicializado ✘ (se reintenta en el siguiente ciclo)"));
  return false;
}

// Semilla distinta en cada nodo: Id + ruido de una entrada analógica libre
void seedRandom() {
  unsigned long seed = micros();
  for (uint8_t i = 0; nodeHeader[i]; i++) seed = seed * 31 + nodeHeader[i];
  for (uint8_t i = 0; i < 8; i++) seed = (seed << 1) ^ analogRead(A7);
  randomSeed(seed);
}

// ---------- Tramas ----------

// Arma la trama de datos con 'payload' = "V1,...,Vcc". Devuelve su largo (0 si no cabe).
uint8_t buildFrame(char* out, const char* payload) {
  int n = snprintf_P(out, FRAME_LEN, PSTR("%s,d,%d,%s,"), nodeHeader, TTL_MAX, payload);
  if (n <= 0 || n >= FRAME_LEN - 5) { out[0] = '\0'; return 0; }
  n += snprintf_P(out + n, FRAME_LEN - n, PSTR("%d"), calculateSum(out, n));
  return n;
}

// Lee un número sin signo; avanza p. Devuelve la cantidad de dígitos.
uint8_t readUnsigned(const char*& p, long& v, uint8_t maxDigits) {
  uint8_t d = 0;
  v = 0;
  while (isDigit(*p) && d < maxDigits) { v = v * 10 + (*p - '0'); p++; d++; }
  return d;
}

// Confirmación para este nodo: "<encabezado>,a,<TTL>,<Frec>,<CS>". Devuelve la frecuencia
// (minutos) y los saltos que recorrió (TTL_MAX - TTL).
bool parseAck(const char* pkt, uint8_t& frec, uint8_t& hops) {
  uint8_t h = strlen(nodeHeader);
  if (h == 0 || strncmp(pkt, nodeHeader, h) != 0 || strncmp_P(pkt + h, PSTR(",a,"), 3) != 0) return false;
  const char* p = pkt + h + 3;
  long ttl, f, cs;
  if (readUnsigned(p, ttl, 1) != 1 || *p++ != ',' || ttl > TTL_MAX) return false;
  if (readUnsigned(p, f, 4) == 0 || *p != ',') return false;
  uint8_t sumLen = p - pkt + 1;
  p++;
  if (readUnsigned(p, cs, 6) == 0 || *p != '\0') return false;
  if (calculateSum(pkt, sumLen) != cs) return false;
  frec = f < 1 ? 1 : (f > TIMER_MAX ? TIMER_MAX : f);
  hops = TTL_MAX - ttl;
  return true;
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

// ---------- Envío con confirmación ----------

// La espera crece con los saltos que recorrió la última confirmación. Sin confirmación previa
// (o tras un ciclo fallido) se espera lo necesario para 5 saltos. Ida y vuelta por 4 repetidores en el
// peor caso: 4 × (1.2 s espera + 0.33 s aire) + 0.75 s gateway + 4 × (0.35 + 0.25 s) ≈ 9.3 s < 11.6 s.
unsigned long ackTimeout() {
  return ACK_BASE_MS + ACK_PER_HOP_MS * knownHops;
}

// Tiempo en el aire (ms) de 'len' bytes a SF9 / 125 kHz / CR 4/5 (preámbulo de 8, encabezado explícito, con CRC
// por si acaso) + 20 ms de margen. 63 bytes ≈ 410 ms.
unsigned long airtimeMs(uint8_t len) {
  unsigned long sym = 8 + ((8UL * len + 8 + 35) / 36) * 5 + 13;     // Carga + preámbulo (12.25 → 13)
  return (sym * 4096UL + 999) / 1000 + 20;                         // Símbolo de 4.096 ms
}

// D-N11: endPacket() de la librería espera en un ciclo SIN LÍMITE a que el radio avise "transmitido". Si el radio
// se reinicia durante la transmisión (caída de tensión), ese aviso nunca llega y el nodo se quedaba colgado hasta
// desconectarlo. Ahora se transmite sin esperar (endPacket(true)) y se espera el tiempo en el aire calculado; el
// parsePacket() siguiente pasa el radio a recepción aunque siguiera en transmisión.
void txFrame(const char* frame) {
  LoRa.idle();
  Serial.print(F("Tx: ")); Serial.println(frame);
  LoRa.beginPacket();
  LoRa.print(frame);
  LoRa.endPacket(true);                     // Sin bloquear
  delay(airtimeMs(strlen(frame)));          // Fin de la transmisión; luego parsePacket() escucha
}

bool waitAck() {
  char pkt[FRAME_LEN];
  unsigned long timeout = ackTimeout();
  unsigned long t0 = millis();
  while (millis() - t0 < timeout) {
    if (readPacket(pkt)) {
      uint8_t frec, hops;
      if (parseAck(pkt, frec, hops)) {
        nodeTimer = frec;
        knownHops = hops;
        Serial.print(F("    -> Confirmación recibida [")); Serial.print(nodeTimer);
        Serial.print(F(" min, ")); Serial.print(knownHops); Serial.println(F(" salto(s)]"));
        return true;
      }
      Serial.print(F("    -> Mensaje ignorado: ")); Serial.println(pkt);
    }
    LowPower.idle(SLEEP_30MS, ADC_OFF, TIMER2_ON, TIMER1_ON, TIMER0_ON, SPI_ON, USART0_ON, TWI_ON);
  }
  Serial.println(F("    -> Tiempo de espera agotado"));
  return false;
}

void sleepSeconds(uint8_t s) {
  LoRa.sleep();
  Serial.flush();
  for (uint8_t i = 0; i < s; i++) LowPower.powerDown(SLEEP_1S, ADC_OFF, BOD_OFF);
}

// Envía la lectura y espera la confirmación; hasta TX_RETRIES intentos con pausa aleatoria
bool sendData(const char* payload) {
  char frame[FRAME_LEN];
  if (buildFrame(frame, payload) == 0) {
    Serial.println(F("    -> Trama demasiado larga ✘"));
    return false;
  }
  for (uint8_t i = 1; i <= TX_RETRIES; i++) {
    txFrame(frame);
    if (waitAck()) return true;
    if (i < TX_RETRIES) sleepSeconds(random(RETRY_MIN_S, RETRY_MAX_S + 1));
  }
  knownHops = TTL_MAX;                      // Vuelve a esperar lo máximo en el siguiente ciclo
  return false;
}

// ---------- Bajo consumo ----------

// Duerme exactamente nodeTimer minutos (ciclos de 8 s, redondeado). Sin variación aleatoria: el gateway
// asigna un turno a cada nodo en Frec y así ya no coinciden (D-N08). El desvío del reloj lo corrige el gateway.
void sleepCycle() {
  LoRa.sleep();
  Serial.flush();
  int cycles = ((int) nodeTimer * 15 + 1) / 2;
  if (cycles < 1) cycles = 1;
  for (int i = 0; i < cycles; i++) LowPower.powerDown(SLEEP_8S, ADC_OFF, BOD_OFF);
}

// Al encender: espera aleatoria para que los nodos que arrancan juntos (corte de luz) no choquen
void startupDelay() {
  sleepSeconds(random(0, STARTUP_MAX_S + 1));
}

#pragma endregion Nodo LoRa
