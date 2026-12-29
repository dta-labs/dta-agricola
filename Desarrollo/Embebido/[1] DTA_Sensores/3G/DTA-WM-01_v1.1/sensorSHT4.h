#pragma region Sensor SHT4x

#include <Adafruit_SHT4x.h>

Adafruit_SHT4x sht4 = Adafruit_SHT4x();     // SHT4x
sensors_event_t humidity, temp;

// D-N12: la librería Wire del AVR espera SIN LÍMITE si el bus I2C se traba (un pico de ruido, el sensor reiniciándose
// por una caída de tensión): el nodo quedaba colgado. Con tiempo límite (25 ms) la lectura falla y el bus se reinicia.
void wireTimeout() {
#if defined(WIRE_HAS_TIMEOUT)
  Wire.setWireTimeout(25000, true);
#endif
}

// Busca el SHT4x y escribe su número de serie (hex en mayúsculas) en id (≥ 17 bytes)
bool setupSHT(char* id) {
  uint8_t iter = 10;
  wireTimeout();
  while (!sht4.begin()) {
    if (--iter == 0) return false;
    delay(200);
  }
  wireTimeout();                            // begin() vuelve a iniciar el bus
  sht4.setPrecision(SHT4X_MED_PRECISION);
  sht4.setHeater(SHT4X_NO_HEATER);
  ultoa(sht4.readSerial(), id, 16);
  for (uint8_t i = 0; id[i]; i++) id[i] = toupper(id[i]);
  Serial.print(F("  - Sensor SHT4: ")); Serial.println(id);
  return true;
}

// D-N12 / D-W06: si la lectura falla (bus trabado, sensor desconectado) se informa el error: T -127, Hr -1
void readSHT(float &t, float &h) {
  if (!sht4.getEvent(&humidity, &temp) || isnan(temp.temperature) || isnan(humidity.relative_humidity)) {
    t = -999;                               // Se envía como -127
    h = -1;
    return;
  }
  t = temp.temperature;
  h = humidity.relative_humidity;
}

#pragma endregion Sensor SHT4x
