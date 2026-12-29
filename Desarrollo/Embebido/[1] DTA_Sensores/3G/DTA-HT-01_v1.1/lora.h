#pragma region LoRa

#include <LoRa.h>

#define FREQUENCY 915E6                         // 433E6 o 915E6, frecuencia del módulo
#define LORA_INIT_RETRIES 5

// D-026: se llama en CADA ciclo. Una caída de tensión breve (pico de ~120 mA al transmitir a 20 dBm) reinicia el
// RFM95 sin reiniciar el microcontrolador: el radio vuelve a modo FSK / 434 MHz y el nodo transmitía sin que nadie
// lo escuchara. Configurarlo de nuevo cuesta ~30 ms por ciclo.
bool initLoRa() {
  for (uint8_t i = 0; i < LORA_INIT_RETRIES; i++) {
    if (LoRa.begin(FREQUENCY)) {
      LoRa.setTxPower(20);                      // Potencia de transmisión 20 dBm
      LoRa.setSignalBandwidth(125E3);           // Ancho de banda 125 kHz
      LoRa.setSpreadingFactor(9);               // Factor de propagación 9
      LoRa.setCodingRate4(5);                   // Tasa de codificación 4/5
      LoRa.sleep();
      if (!loraOk) Serial.println(F("  - LoRa inicializado correctamente"));   // Solo al cambiar de estado
      return true;
    }
    delay(200);
  }
  Serial.println(F("  - LoRa no inicializado ✘"));
  return false;
}

// Tiempo en el aire (ms) de 'len' bytes a SF9 / 125 kHz / CR 4/5 + 20 ms de margen (63 bytes ≈ 410 ms)
unsigned long airtimeMs(uint8_t len) {
  unsigned long sym = 8 + ((8UL * len + 8 + 35) / 36) * 5 + 13;
  return (sym * 4096UL + 999) / 1000 + 20;
}

// D-026: endPacket() de la librería espera sin límite el aviso de "transmitido"; si el radio se reinicia durante la
// transmisión el nodo quedaba colgado. Se transmite sin bloquear y se espera el tiempo en el aire calculado.
void txData(const char* dataStr) {
  Serial.print(F(">> ")); Serial.println(dataStr);
  LoRa.beginPacket();
  LoRa.print(dataStr);
  LoRa.endPacket(true);                         // Sin bloquear
  delay(airtimeMs(strlen(dataStr)));            // Luego se escucha con parsePacket()
}

bool checkDataIntegrity(const char* data) {
  const char* last = strrchr(data, ',');
  if (!last) return false;
  uint8_t len = last - data + 1;
  return calculateSum(data, len) == atoi(last + 1);
}

// Confirmación: DTA-HT-0xId,a,TTL,Frec,CS
int getTxFrequency(const char* data) {
  const char* p = strstr_P(data, PSTR(",a,"));
  if (!p) return -1;
  p = strchr(p + 3, ',');                       // Saltar TTL
  return p ? atoi(p + 1) : -1;
}

// TTL de la confirmación: saltos que recorrió = TTL_MAX - TTL
int getAckTtl(const char* data) {
  const char* p = strstr_P(data, PSTR(",a,"));
  return p ? atoi(p + 3) : -1;
}

// Frec = minutos hasta el turno del nodo (D-021). Se aplica siempre; en EEPROM solo se guarda si cambia más
// de TIMER_SAVE_DELTA (cambio de periodo del servidor), no por las correcciones de ±1 min de cada ciclo (D-023)
void applyTxFrequency(const char* data) {
  if (!USE_GATEWAY_TIMER) return;
  int frec = getTxFrequency(data);
  if (frec < MIN_TIMER || frec > MAX_TIMER) return;
  if (frec != TIMER) { Serial.print(F("   :: Frecuencia: ")); Serial.print(frec); Serial.println(F(" min")); }
  TIMER = frec;
  int diff = (int) frec - (int) nodeCfg.timer;
  if (diff > TIMER_SAVE_DELTA || diff < -TIMER_SAVE_DELTA) {
    nodeCfg.timer = frec;
    saveNodeConfig();
  }
}

bool receivedConfirmation(unsigned long timeout) {
  char header[32];
  snprintf_P(header, sizeof(header), PSTR("%s,a,"), NODE_ID);
  uint8_t headerLen = strlen(header);
  char data[PKT_LEN];
  unsigned long t0 = millis();
  while (millis() - t0 < timeout) {
    if (LoRa.parsePacket() > 0) {
      uint8_t n = 0;
      while (LoRa.available()) {
        char c = (char) LoRa.read();
        if (n < PKT_LEN - 1) data[n++] = c;
      }
      data[n] = '\0';
      if (strncmp(data, header, headerLen) == 0 && checkDataIntegrity(data)) {
        int ttl = getAckTtl(data);
        if (ttl >= 0 && ttl <= TTL_MAX) knownHops = TTL_MAX - ttl;
        Serial.print(F("   :: Confirmación recibida (")); Serial.print(knownHops); Serial.println(F(" salto(s))"));
        applyTxFrequency(data);
        return true;
      }
      Serial.print(F("   :: Mensaje ignorado: ")); Serial.println(data);
    }
    LowPower.idle(SLEEP_30MS, ADC_OFF, TIMER2_ON, TIMER1_ON, TIMER0_ON, SPI_ON, USART0_ON, TWI_ON);
  }
  Serial.println(F("   :: Tiempo de espera agotado"));
  return false;
}

#pragma endregion LoRa
