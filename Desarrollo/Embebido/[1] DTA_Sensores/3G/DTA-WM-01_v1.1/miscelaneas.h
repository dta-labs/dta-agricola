#pragma region Miscelaneas
// ⚠ ARCHIVO IDÉNTICO en todos los nodos (DTA_LoRa_WM_v1.1, DTA_LoRa_PT_v1.1, ...).

// Tensión de alimentación (V) medida con la referencia interna de 1.1 V
float getVcc() {
#if defined(__AVR__)
  ADMUX = _BV(REFS0) | _BV(MUX3) | _BV(MUX2) | _BV(MUX1);
  delay(2);
  ADCSRA |= _BV(ADSC);
  while (bit_is_set(ADCSRA, ADSC));
  long result = ADCL;
  result |= ADCH << 8;
  result = 1126400L / result;               // AVcc en mV
  return result / 1000.0;
#else
  return mock::vcc;                         // Pruebas en la PC
#endif
}

// ---------- Modo de prueba (TEST, D-N09) ----------
// Valores simulados que cambian en cada transmisión: onda triangular de 20 pasos entre lo y hi,
// para ver en el servidor que llegan datos nuevos sin tener los sensores conectados.
uint8_t mockStep = 0;

float mockValue(float lo, float hi) {
  uint8_t k = mockStep % 20;
  uint8_t x = k <= 10 ? k : 20 - k;
  return lo + (hi - lo) * x / 10;
}

// Vcc que se informa: la medida o, en modo de prueba, una simulada (3.8–4.2 V)
float reportedVcc() {
  return testMode ? mockValue(3.8, 4.2) : getVcc();
}

#pragma endregion Miscelaneas
