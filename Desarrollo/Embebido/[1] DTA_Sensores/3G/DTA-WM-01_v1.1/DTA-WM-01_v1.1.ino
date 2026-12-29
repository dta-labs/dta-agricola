// DTA-WM-01 · Nodo LoRa DTA v1.1 — Tensiómetro sin base, Irrómetro Watermark (Ms) + humedad y temperatura ambiente (SHT4x o DS18B20).
// Trama: DTA-WM-0x<Id>,d,<TTL>,<Ms>,<Hr>,<T>,<Vcc>,<CS> · Especificaciones: spec/ · Pruebas: test/

#include <SPI.h>
#include <LowPower.h>

#include "configuracion.h"
#include "miscelaneas.h"
#include "nodoLoRa.h"
#include "identidad.h"
#include "sensorWM.h"
#include "sensorDS.h"
#include "sensorSHT4.h"

#pragma region Programa Principal

// Id del nodo = sensor de ambiente instalado (DS18B20 o, si no hay, SHT4x). Sin sensor no hay Id
// y el nodo no transmite; se vuelve a buscar en cada ciclo. En modo de prueba: 0x7E571<TEST_NUM> (D-N09).
bool setupIdentity() {
  char id[17];
  if (testMode) {
    testId(id, TEST_TYPE_CODE, TEST_NUM);
    ambientSensor = AMB_NONE;
  } else if (setupDS(id)) {
    ambientSensor = AMB_DS;
  } else if (setupSHT(id)) {
    ambientSensor = AMB_SHT;
  } else {
    ambientSensor = AMB_NONE;
    nodeHeader[0] = '\0';
    Serial.println(F("  - Sin sensor de ambiente (DS o SHT): sin Id, no se transmite"));
    return false;
  }
  setNodeHeader(PSTR(NODE_TYPE), id);
  Serial.print(F("  - Id: ")); Serial.println(nodeHeader);
  return true;
}

void setup() {
  analogReference(DEFAULT);
  Serial.begin(250000);
  while (!Serial) delay(10);                // Arduino Zero, Leonardo, etc.
  Serial.print(F("\n\nSonda Ms, Hr y Temp [2da Generación] ")); Serial.println(F(FW_VERSION));
  Serial.println(F("  - Protocolo: DTA-WM-0xId,d,TTL,Ms,Hr,T,Vcc,CS"));
  if (testMode) Serial.println(F("  - ⚠ MODO DE PRUEBA: Id de prueba y valores simulados"));
  setupWM();
  setupIdentity();
  initLoRa();
  seedRandom();
  Serial.println();
  startupDelay();
}

void readSensorsValues() {
  if (testMode) {                           // Simulados (D-N09): Ms 10–50 cb, Hr 40–60 %, T 10–20 °C
    moisture = mockValue(10, 50);
    h_actual = mockValue(40, 60);
    t_actual = mockValue(10, 20);
    return;
  }
  if (ambientSensor == AMB_SHT) {
    readSHT(t_actual, h_actual);
  } else {
    t_actual = getTemperature(t_actual);
  }
  moisture = getMoisture();
}

// "Ms,Hr,T,Vcc" con el formato que exige el servidor (perfil "Sensor" de WS/v8): Ms con 2 decimales,
// Hr entero, T con 1 decimal o "-127" si nunca se leyó, Vcc con 1 decimal.
// D-W05: antes la T nunca leída se enviaba como "-1", que es también una temperatura real (y frecuente en
// invierno): el servidor no podía distinguirlas. -127 es la marca de "sin lectura" del DS18B20, fuera de rango.
// Rangos de la trama WM (D-W04): Ms 0–240 cb, Hr 0–100 % (-1 = sin sensor de humedad), T -25–85 °C.
// Fuera de rango se limita al extremo: el gateway descarta la trama completa si un valor se sale.
float clampf(float v, float lo, float hi) { return v < lo ? lo : (v > hi ? hi : v); }

void createPayload(char* out) {
  char m[10], h[8], t[10], v[8];
  dtostrf(clampf(moisture, 0, 240), 0, 2, m);
  if (h_actual < 0) strcpy(h, "-1"); else dtostrf(clampf(h_actual, 0, 100), 0, 0, h);
  // D-W06: fuera de -30 a 85 °C la lectura no es confiable: -127 (error), no se recorta al extremo
  if (t_actual == -999 || t_actual < -30 || t_actual > 85) strcpy_P(t, PSTR("-127")); else dtostrf(t_actual, 0, 1, t);
  dtostrf(reportedVcc(), 0, 1, v);
  snprintf_P(out, PAYLOAD_LEN, PSTR("%s,%s,%s,%s"), m, h, t, v);
}

void loop() {
  if (nodeHeader[0] == '\0') setupIdentity();
  if (nodeHeader[0] != '\0' && initLoRa()) {     // D-N11: el radio se configura de nuevo en cada ciclo
    readSensorsValues();
    char payload[PAYLOAD_LEN];
    createPayload(payload);
    sendData(payload);
    if (testMode) mockStep++;               // Siguiente valor simulado
  }
  sleepCycle();
}

#pragma endregion Programa Principal
