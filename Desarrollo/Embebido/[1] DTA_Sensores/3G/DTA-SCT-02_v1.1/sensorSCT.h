#pragma region Sensor SCT013

#include <EmonLib.h>

EnergyMonitor emon[2];

void setupSCT() {
  emon[0].current(SCT_PIN_1, SCT_CAL);
  emon[1].current(SCT_PIN_2, SCT_CAL);
  Serial.println(F("  - Sensores SCT-013 en A0 y A1"));
}

// Corriente eficaz de la fase 0 o 1 (A); 0 si está por debajo de SCT_MIN_A
float getIrms(uint8_t sensorIndex) {
  if (sensorIndex > 1) return 0;
  float val = emon[sensorIndex].calcIrms(SCT_SAMPLES);
  return val > SCT_MIN_A ? val : 0;
}

#pragma endregion Sensor SCT013
