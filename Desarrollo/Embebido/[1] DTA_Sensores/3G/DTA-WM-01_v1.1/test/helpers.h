// Utilidades comunes de las pruebas del nodo.
// IMPORTANTE: si se agrega una variable global al sketch, agregarla también en resetNode().
#pragma once

inline int checksumOf(const std::string& s) {
  int sum = 0;
  for (char c : s) sum += c;
  return sum;
}

inline bool contains(const std::string& s, const std::string& part) { return s.find(part) != std::string::npos; }

// Confirmación del gateway: <encabezado>,a,<TTL>,<frec>,<CS>
inline std::string ackFor(const std::string& header, int frec, int ttl) {
  std::string s = header + ",a," + std::to_string(ttl) + "," + std::to_string(frec) + ",";
  return s + std::to_string(checksumOf(s));
}

// El gateway responde cada trama transmitida con una confirmación (ttl 5 = directo)
inline void gatewayAnswers(int frec, int ttl) {
  static int f, t;
  f = frec; t = ttl;
  LoRa.onTx = [](const std::string&) { LoRa.rx.push_back(ackFor(nodeHeader, f, t)); };
}

inline void resetNodeSensors();                      // Definida en las pruebas propias del nodo

inline void resetNode() {
  mock::resetArduino();
  mock::powerDown8s = 0;
  mock::powerDown1s = 0;
  Serial.out.clear();
  LoRa.reset();
  EEPROM.erase();
  nodeHeader[0] = '\0';
  nodeTimer = DEFAULT_TIMER;
  knownHops = TTL_MAX;
  loraOk = true;
  testMode = false;
  mockStep = 0;
  resetNodeSensors();
}
