// Nodo LoRa DTA v1.1 — Sensor analógico de presión (aire / agua / aceite).
// DTA-PT-01 · Trama: DTA-PT-0x<Id>,d,<TTL>,<psi>,-1,-1,<Vcc>,<CS> · Especificaciones: spec/ · Pruebas: test/

#include <SPI.h>
#include <LowPower.h>

#include "configuracion.h"
#include "miscelaneas.h"
#include "nodoLoRa.h"
#include "identidad.h"
#include "sensorPSI.h"

#pragma region Programa Principal

// Id: en modo de prueba 0x7E572<TEST_NUM> (D-N09); si no, NODE_FIXED_ID si está definido o el guardado en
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
  analogReference(DEFAULT);
  Serial.begin(250000);
  while (!Serial) delay(10);                // Arduino Zero, Leonardo, etc.
  Serial.print(F("\n\nSensor analógico Aire/Agua/Aceite [2da Generación] ")); Serial.println(F(FW_VERSION));
  Serial.println(F("  - Protocolo: DTA-PT-0xId,d,TTL,psi,-1,-1,Vcc,CS"));
  if (testMode) Serial.println(F("  - ⚠ MODO DE PRUEBA: Id de prueba y valores simulados"));
  pinMode(sensorPin, INPUT);
  setupIdentity();
  initLoRa();
  seedRandom();
  Serial.println();
  startupDelay();
}

// "psi,-1,-1,Vcc" (mismo formato que la v1)
void createPayload(char* out, float psi) {
  char p[10], v[8];
  dtostrf(psi, 0, 2, p);
  dtostrf(reportedVcc(), 0, 1, v);
  snprintf_P(out, PAYLOAD_LEN, PSTR("%s,-1,-1,%s"), p, v);
}

void loop() {
  if (nodeHeader[0] != '\0' && initLoRa()) {     // D-N11: el radio se configura de nuevo en cada ciclo
    char payload[PAYLOAD_LEN];
    createPayload(payload, testMode ? mockValue(30, 50) : readPsi());   // Simulado: 30–50 psi
    sendData(payload);
    if (testMode) mockStep++;               // Siguiente valor simulado
  }
  sleepCycle();
}

#pragma endregion Programa Principal
