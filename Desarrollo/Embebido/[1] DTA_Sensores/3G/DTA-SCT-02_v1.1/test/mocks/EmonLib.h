// Simulación de EmonLib: corriente eficaz fija por canal
#pragma once
#include "Arduino.h"
namespace mock { inline double irms[2] = {0, 0}; }
class EnergyMonitor {
 public:
  int ch = 0;
  void current(int pin, double) { ch = pin == A1 ? 1 : 0; }
  double calcIrms(unsigned int) { return mock::irms[ch]; }
};
