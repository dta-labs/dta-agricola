#pragma region Sensor SHT4x

#include <Adafruit_SHT4x.h>

Adafruit_SHT4x sht4 = Adafruit_SHT4x();

// D-N12: la librería Wire del AVR espera SIN LÍMITE si el bus I2C se traba (un pico de ruido, el sensor reiniciándose
// por una caída de tensión): el nodo quedaba colgado. Con tiempo límite (25 ms) la lectura falla y el bus se reinicia.
void wireTimeout() {
#if defined(WIRE_HAS_TIMEOUT)
  Wire.setWireTimeout(25000, true);
#endif
}

bool setupSHT() {
  wireTimeout();
  for (uint8_t i = 0; i < 10; i++) {
    if (sht4.begin()) {
      wireTimeout();                            // begin() vuelve a iniciar el bus
      sht4.setPrecision(SHT4X_MED_PRECISION);
      sht4.setHeater(SHT4X_NO_HEATER);
      return true;
    }
    delay(200);
  }
  return false;
}

// Devuelve false si la lectura falla o está fuera del rango del sensor
bool readSHT(float &t, float &h) {
  sensors_event_t humidity, temp;
  if (!sht4.getEvent(&humidity, &temp)) return false;
  t = temp.temperature;
  h = humidity.relative_humidity;
  return !isnan(t) && !isnan(h) && t >= -30.0 && t <= 85.0 && h >= 0.0 && h <= 100.0;   // D-027: -30 a 85 °C
}

#pragma endregion Sensor SHT4x
