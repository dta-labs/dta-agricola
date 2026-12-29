#pragma region Sensor PSI

// Mediana de PSI_SAMPLES lecturas del ADC (filtra picos)
uint16_t readAdcMedian() {
  uint16_t v[PSI_SAMPLES];
  for (uint8_t i = 0; i < PSI_SAMPLES; i++) {
    v[i] = analogRead(sensorPin);
    delayMicroseconds(30);
  }
  for (uint8_t i = 1; i < PSI_SAMPLES; i++) {           // Ordenar (inserción)
    uint16_t x = v[i];
    int8_t j = i - 1;
    while (j >= 0 && v[j] > x) { v[j + 1] = v[j]; j--; }
    v[j + 1] = x;
  }
  return v[PSI_SAMPLES / 2];
}

// Presión en psi: interpolación lineal con los dos puntos de calibración, entre 0 y PSI_MAX.
// D-P03: sensor desconectado o en corto → -1 (error)
float readPsi() {
  uint16_t adc = readAdcMedian();
  if (adc < PSI_ADC_ERR_LO || adc > PSI_ADC_ERR_HI) {
    Serial.print(F("A1: ")); Serial.print(adc); Serial.println(F(" -> psi: -1 (sensor desconectado o en corto)"));
    return -1;
  }
  long psi = constrain(map(adc, PSI_ADC_LO, PSI_ADC_HI, PSI_VAL_LO, PSI_VAL_HI), 0, PSI_MAX);
  Serial.print(F("A1: ")); Serial.print(adc); Serial.print(F(" -> psi: ")); Serial.println(psi);
  return psi;
}

#pragma endregion Sensor PSI
