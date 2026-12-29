// Simulación de la librería LowPower (rocketscream): avanza el reloj simulado y cuenta los periodos.
#pragma once
#include "Arduino.h"

enum period_t { SLEEP_15MS, SLEEP_30MS, SLEEP_60MS, SLEEP_120MS, SLEEP_250MS, SLEEP_500MS,
                SLEEP_1S, SLEEP_2S, SLEEP_4S, SLEEP_8S, SLEEP_FOREVER };
enum adc_t { ADC_OFF, ADC_ON };
enum bod_t { BOD_OFF, BOD_ON };
enum timer2_t { TIMER2_OFF, TIMER2_ON };
enum timer1_t { TIMER1_OFF, TIMER1_ON };
enum timer0_t { TIMER0_OFF, TIMER0_ON };
enum spi_t { SPI_OFF, SPI_ON };
enum usart0_t { USART0_OFF, USART0_ON };
enum twi_t { TWI_OFF, TWI_ON };

namespace mock {
inline unsigned long periodMs(period_t p) {
  static const unsigned long ms[] = {15, 30, 60, 120, 250, 500, 1000, 2000, 4000, 8000, 0};
  return ms[p];
}
inline int powerDown8s = 0;                      // Ciclos de 8 s en powerDown (sueño entre ciclos)
inline int powerDown1s = 0;                      // Segundos en powerDown (espera entre reintentos)
}  // namespace mock

class LowPowerClass {
 public:
  void powerDown(period_t p, adc_t, bod_t) {
    if (p == SLEEP_8S) mock::powerDown8s++;
    if (p == SLEEP_1S) mock::powerDown1s++;
    mock::now += mock::periodMs(p);
  }
  void idle(period_t p, adc_t, timer2_t, timer1_t, timer0_t, spi_t, usart0_t, twi_t) { mock::now += mock::periodMs(p); }
};
inline LowPowerClass LowPower;
