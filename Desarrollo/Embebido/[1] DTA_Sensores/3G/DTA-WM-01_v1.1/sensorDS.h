#pragma region DallasSensor

#include <OneWire.h>
#include <DallasTemperature.h>

#define pinDS 3                             // Pin del sensor de temperatura
OneWire owObject(pinDS);
DallasTemperature sensorDS(&owObject);

// Busca el DS18B20 y escribe su dirección (16 dígitos hex en mayúsculas) en id (≥ 17 bytes)
bool setupDS(char* id) {
  DeviceAddress a;
  for (uint8_t iter = 0; iter < 10; iter++) {
    sensorDS.begin();
    if (sensorDS.getAddress(a, 0)) {
      for (uint8_t b = 0; b < 8; b++) {
        id[2 * b] = hexDigit(a[b] >> 4);
        id[2 * b + 1] = hexDigit(a[b] & 0xF);
      }
      id[16] = '\0';
      Serial.print(F("  - Sensor DS: ")); Serial.println(id);
      return true;
    }
    delay(200);
  }
  return false;
}

// D-W06: -30 a 85 °C. 85.0 exacto es el valor de encendido del DS18B20 (no es una lectura) y -127 su falla.
bool validDsTemperature(float t) {
  return t != -127.0 && t != 85.0 && t >= -30.0 && t < 85.0;
}

// Temperatura del DS18B20; si no hay lectura válida en 3 intentos: -999 (se envía como -127 = error)
float getTemperature(float t_act) {
  (void) t_act;
  for (uint8_t iter = 0; iter < 3; iter++) {
    sensorDS.requestTemperatures();
    float t = sensorDS.getTempCByIndex(0);
    if (validDsTemperature(t)) return t;
  }
  return -999;
}

#pragma endregion DallasSensor
