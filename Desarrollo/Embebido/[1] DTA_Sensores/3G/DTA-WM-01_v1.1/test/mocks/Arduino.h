// Simulación mínima del núcleo de Arduino para compilar los sketches DTA en la PC.
#pragma once
#include <cstdint>
#include <cstring>
#include <strings.h>
#include <cstdio>
#include <cstdlib>
#include <cmath>
#include <cctype>
#include <string>
#include <vector>
#include <deque>
#include <functional>

typedef uint8_t byte;

// ---------- Memoria de programa (en la PC es memoria normal) ----------
#define PROGMEM
#define PSTR(s) (s)
typedef const char* PGM_P;
class __FlashStringHelper;
#define F(s) (reinterpret_cast<const __FlashStringHelper*>(s))
#define strcpy_P strcpy
#define strstr_P strstr
#define strncmp_P strncmp
#define strlen_P strlen
#define strcat_P strcat
#define strncat_P strncat
#define snprintf_P snprintf

#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
#define A0 14
#define A1 15
#define A2 16
#define A3 17
#define A6 20
#define A7 21
#define DEFAULT 1
#define DEC 10
#define HEX 16

// ---------- Estado simulado ----------
namespace mock {
inline unsigned long now = 0;                  // millis() simulado: avanza 1 ms en cada lectura
inline int pins[32];
inline int pinModes[32];
inline std::vector<std::string> events;
inline void log(const std::string& e) { events.push_back(e); }
inline int count(const std::string& e) {
  int n = 0;
  for (auto& x : events) if (x == e) n++;
  return n;
}
}  // namespace mock

namespace mock {
inline int analog[32];                          // Valor de analogRead() por pin
inline long randomValue = -1;                   // >= 0: random() devuelve este valor (acotado al rango)
inline unsigned long rng = 12345;
inline float vcc = 3.3f;                        // Tensión que devuelve getVcc() en la PC
inline void resetArduino() {
  now = 0; events.clear(); randomValue = -1; rng = 12345; vcc = 3.3f;
  std::memset(pins, 0, sizeof pins); std::memset(pinModes, 0, sizeof pinModes); std::memset(analog, 0, sizeof analog);
}
}  // namespace mock

inline unsigned long millis() { return mock::now++; }
inline unsigned long micros() { return mock::now * 1000UL; }
inline void delayMicroseconds(unsigned int) {}
inline int analogRead(int pin) { return mock::analog[pin]; }
inline void analogReference(int) {}
inline void randomSeed(unsigned long s) { mock::rng = s ? s : 1; }
inline long random(long lo, long hi) {
  if (hi <= lo) return lo;
  if (mock::randomValue >= 0) { long v = lo + mock::randomValue; return v < hi ? v : hi - 1; }
  mock::rng = mock::rng * 1103515245UL + 12345UL;
  return lo + (long) ((mock::rng >> 8) % (unsigned long) (hi - lo));
}
inline long random(long hi) { return random(0, hi); }
inline long map(long x, long inMin, long inMax, long outMin, long outMax) {
  return (x - inMin) * (outMax - outMin) / (inMax - inMin) + outMin;
}
template <class T, class L, class H> inline T constrain(T x, L lo, H hi) { return x < lo ? lo : (x > hi ? hi : x); }
inline char* dtostrf(double v, signed char width, unsigned char prec, char* out) {
  std::sprintf(out, "%*.*f", width, prec, v);
  return out;
}
inline char* ultoa(unsigned long v, char* out, int base) {
  char tmp[40]; int n = 0;
  do { int d = v % base; tmp[n++] = d < 10 ? '0' + d : 'a' + d - 10; v /= base; } while (v);
  for (int i = 0; i < n; i++) out[i] = tmp[n - 1 - i];
  out[n] = '\0';
  return out;
}
inline void delay(unsigned long ms) { mock::now += ms; }
inline void pinMode(int pin, int mode) { mock::pinModes[pin] = mode; }
inline void digitalWrite(int pin, int v) { mock::pins[pin] = v; }
inline bool isDigit(char c) { return c >= '0' && c <= '9'; }

// freeRam() del sketch
inline int __heap_start;
inline int* __brkval;

// ---------- Puerto serie ----------
class Print {
 public:
  std::string out;
  virtual ~Print() {}
  virtual size_t write(uint8_t c) { out.push_back((char) c); return 1; }
  size_t print(const std::string& s) { for (char c : s) write((uint8_t) c); return s.size(); }
  size_t print(const char* s) { return print(std::string(s)); }
  size_t print(const __FlashStringHelper* s) { return print((const char*) s); }
  size_t print(char c) { return write((uint8_t) c); }
  size_t print(int v) { return print(std::to_string(v)); }
  size_t print(unsigned v) { return print(std::to_string(v)); }
  size_t print(long v) { return print(std::to_string(v)); }
  size_t print(unsigned long v) { return print(std::to_string(v)); }
  size_t print(unsigned char v) { return print(std::to_string((int) v)); }
  template <class T> size_t println(T v) { size_t n = print(v); return n + print("\r\n"); }
  size_t println() { return print("\r\n"); }
};

class HardwareSerial : public Print {
 public:
  void begin(long) {}
  void flush() { mock::log("serial.flush"); }
  explicit operator bool() const { return true; }
};
inline HardwareSerial Serial;
