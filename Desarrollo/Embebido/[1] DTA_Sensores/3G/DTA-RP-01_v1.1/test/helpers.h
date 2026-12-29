// Utilidades comunes de las pruebas del repetidor.
// IMPORTANTE: si se agrega una variable global al sketch, agregarla también en resetRepeater().
#pragma once

inline void resetRepeater() {
  mock::resetArduino();
  Serial.out.clear();
  LoRa.reset();
  std::memset(seen, 0, sizeof seen);
  seenNext = 0;
  std::memset(pending, 0, sizeof pending);
  std::memset(&stats, 0, sizeof stats);
  loraOk = true;
  loraRetryAt = 0;
  statsAt = 0;
  radioAt = 0;
}

inline int checksumOf(const std::string& s) {
  int sum = 0;
  for (char c : s) sum += c;
  return sum;
}

// Trama: <encabezado>,<tipo>,<ttl>,<campo1>,...,<campoN>,<CS>
inline std::string frame(const std::string& header, const std::vector<std::string>& fields,
                         const std::string& type = "d", int ttl = 5) {
  std::string s = header + "," + type + "," + std::to_string(ttl) + ",";
  for (auto& f : fields) s += f + ",";
  return s + std::to_string(checksumOf(s));
}

inline std::string ack(const std::string& header, int frec = 2, int ttl = 5) {
  return frame(header, {std::to_string(frec)}, "a", ttl);
}

// Recibe un paquete y atiende el repetidor durante 'ms' milisegundos simulados
inline void receive(const std::string& f) {
  LoRa.rx.push_back(f);
  serviceRepeater();
}

inline void runFor(unsigned long ms) {
  unsigned long t0 = mock::now;
  while (mock::now - t0 < ms) { serviceRepeater(); mock::now += 9; }
}

inline bool contains(const std::string& s, const std::string& part) { return s.find(part) != std::string::npos; }
