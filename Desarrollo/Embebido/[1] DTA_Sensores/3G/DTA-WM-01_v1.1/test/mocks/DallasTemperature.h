// Simulación de DallasTemperature: un DS18B20 opcional en el índice 0
#pragma once
#include "Arduino.h"
#include "OneWire.h"

typedef uint8_t DeviceAddress[8];

namespace mock {
inline bool dsPresent = false;
inline uint8_t dsAddress[8] = {0x28, 0xFF, 0x4A, 0x1B, 0x2C, 0x3D, 0x0E, 0x5F};
inline std::deque<float> dsTemps;                 // Lecturas por devolver (vacío: -127, sin lectura)
}

class DallasTemperature {
 public:
  explicit DallasTemperature(OneWire*) {}
  void begin() {}
  bool getAddress(uint8_t* a, int) {
    if (!mock::dsPresent) return false;
    std::memcpy(a, mock::dsAddress, 8);
    return true;
  }
  void requestTemperatures() {}
  float getTempCByIndex(int) {
    if (mock::dsTemps.empty()) return -127.0f;
    float t = mock::dsTemps.front();
    if (mock::dsTemps.size() > 1) mock::dsTemps.pop_front();
    return t;
  }
};
