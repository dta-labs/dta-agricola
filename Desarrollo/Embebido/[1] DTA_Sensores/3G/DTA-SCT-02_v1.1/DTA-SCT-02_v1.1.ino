// Nodo LoRa DTA — Corriente eficaz en 2 fases (SCT-013).
// Trama: DTA-SCT-0x<Id>,d,<TTL>,<Irms1>,<Irms2>,<Vcc>,<CS> · Especificaciones: spec/ · Pruebas: test/

#include <SPI.h>
#include <LowPower.h>

#include "configuracion.h"
#include "miscelaneas.h"
#include "nodoLoRa.h"
#include "identidad.h"
#include "sensorSCT.h"

#pragma region Programa Principal

// Id: en modo de prueba 0x7E574<TEST_NUM> (D-N09); si no, NODE_FIXED_ID si está definido o el guardado en
// EEPROM (se genera la primera vez)
void setupIdentity() {
  char id[17];
  if (testMode) testId(id, TEST_TYPE_CODE, TEST_NUM);
  else if (strlen(NODE_FIXED_ID) > 0) strcpy(id, NODE_FIXED_ID);
  else persistentId(id);
  if (!setNodeHeader(PSTR(NODE_TYPE), id)) Serial.println(F("  - Id inválido ✘ (revisar NODE_FIXED_ID)"));
  Serial.print(F("  - Id: ")); Serial.println(nodeHeader);
}

void setup() {
  Serial.begin(250000);
  while (!Serial) delay(10);                // Arduino Zero, Leonardo, etc.
  Serial.print(F("\n\nSensor de Irms doble fase [2da Generación] ")); Serial.println(F(FW_VERSION));
  Serial.println(F("  - Protocolo: DTA-SCT-0xId,d,TTL,Irms1,Irms2,Vcc,CS"));
  Serial.print(F("  - Sensores SCT-013: ")); Serial.println(sctChannels);
  if (testMode) Serial.println(F("  - ⚠ MODO DE PRUEBA: Id de prueba y valores simulados"));
  setupSCT();
  setupIdentity();
  initLoRa();
  seedRandom();
  Serial.println();
  startupDelay();
}

// "Irms1,Irms2,Vcc" con 1 decimal (mismo formato que la versión anterior). Con un solo sensor, Irms2 = -1
// (el servidor, WS/v8 REQ-170, lo toma como fase sin sensor)
void createPayload(char* out) {
  char a[10], b[10], v[8];
  dtostrf(i_actual[0], 0, 1, a);
  if (sctChannels < 2) strcpy(b, "-1"); else dtostrf(i_actual[1], 0, 1, b);
  dtostrf(reportedVcc(), 0, 1, v);
  snprintf_P(out, PAYLOAD_LEN, PSTR("%s,%s,%s"), a, b, v);
}

// Transmite en cada ciclo, en el turno que asigna el gateway (Frec)
void loop() {
  if (nodeHeader[0] != '\0' && initLoRa()) {     // D-N11: el radio se configura de nuevo en cada ciclo
    if (testMode) {                         // Simulados (D-N09): fase 1 4–12 A, fase 2 2–8 A
      i_actual[0] = mockValue(4, 12);
      i_actual[1] = sctChannels < 2 ? 0 : mockValue(2, 8);
    } else {
      i_actual[0] = getIrms(0);
      i_actual[1] = sctChannels < 2 ? 0 : getIrms(1);
    }
    char payload[PAYLOAD_LEN];
    createPayload(payload);
    sendData(payload);
    if (testMode) mockStep++;               // Siguiente valor simulado
  }
  sleepCycle();
}

#pragma endregion Programa Principal
