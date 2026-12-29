// Simulación de Adafruit_SHT4x
#pragma once
#include "Arduino.h"

#define SHT4X_MED_PRECISION 1
#define SHT4X_HIGH_PRECISION 2
#define SHT4X_NO_HEATER 0

namespace mock {
inline bool shtPresent = false;
inline uint32_t shtSerial = 0x0F46A367;
inline float shtT = 21.5f, shtH = 63.4f;
}

struct sensors_event_t { float temperature; float relative_humidity; };

class Adafruit_SHT4x {
 public:
  bool begin() { return mock::shtPresent; }
  void setPrecision(int) {}
  void setHeater(int) {}
  uint32_t readSerial() { return mock::shtSerial; }
  bool getEvent(sensors_event_t* h, sensors_event_t* t) {
    h->relative_humidity = mock::shtH;
    t->temperature = mock::shtT;
    return true;
  }
};
