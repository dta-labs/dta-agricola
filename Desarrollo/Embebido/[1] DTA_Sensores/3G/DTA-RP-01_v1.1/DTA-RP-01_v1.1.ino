// Repetidor LoRa DTA v1.1 — extiende la red de sensores hasta 5 saltos, sin importar el tipo de sensor.
// Especificaciones: spec/ · Pruebas: test/

#define DEBUG

#if defined DEBUG
  #define DBG_PRINT(x) Serial.print(x)
  #define DBG_PRINTLN(x) Serial.println(x)
#else
  #define DBG_PRINT(x)
  #define DBG_PRINTLN(x)
#endif

#include "configuracion.h"
#include "repetidor.h"

// Semilla aleatoria distinta en cada repetidor: ruido de las entradas analógicas libres
void seedRandom() {
  unsigned long seed = micros();
  for (uint8_t i = 0; i < 16; i++) seed = (seed << 2) ^ (seed >> 30) ^ analogRead(A0 + (i % 4));
  randomSeed(seed);
}

void setup() {
  Serial.begin(250000);
  while (!Serial) delay(10);                                 // Arduino Zero, Leonardo, etc.
  DBG_PRINT(F("\n\nRepetidor LoRa DTA 2da Generación ")); DBG_PRINTLN(F(FW_VERSION));
  DBG_PRINTLN(F("  - Reenvía datos y confirmaciones de cualquier sensor DTA (hasta 5 saltos)"));
  seedRandom();
  initLoRa();
  statsAt = millis();
}

void loop() {
  serviceRepeater();
}
