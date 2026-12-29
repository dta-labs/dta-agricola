#pragma region Miscelaneas

int calculateSum(const char* str, uint8_t len) {
  int sum = 0;
  for (uint8_t i = 0; i < len; i++) sum += str[i];
  return sum;
}

float getVcc() {
  ADMUX = _BV(REFS0) | _BV(MUX3) | _BV(MUX2) | _BV(MUX1);   // Referencia AVcc, mide la interna de 1.1 V
  delay(2);
  long result = 0;
  for (uint8_t i = 0; i < 2; i++) {                         // La primera conversión se descarta
    ADCSRA |= _BV(ADSC);
    while (bit_is_set(ADCSRA, ADSC));
    result = ADCL;
    result |= ADCH << 8;
  }
  if (result == 0) return 0;
  return (1126400L / result) / 1000.0;                      // AVcc en V
}

// ---------- Modo de prueba (D-024) ----------
// Valores simulados que cambian en cada transmisión: onda triangular de 20 pasos entre lo y hi
// (misma función que el núcleo común de los demás nodos, D-N09)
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
