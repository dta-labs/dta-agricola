// Batería de pruebas del repetidor DTA_LoRa_Repetidor v1.1
// El sketch se compila completo en la PC con las simulaciones de la carpeta mocks/.
#include "framework/minitest.h"

// Ruta del sketch: actualizar si se renombra la carpeta o el .ino
#include "../DTA_LoRa_Repetidor_v1.1.ino"

#include "helpers.h"
#include "test_repetidor.cpp"

int main(int argc, char** argv) {
  return minitest::runAll(argc > 1 ? argv[1] : nullptr);   // Argumento opcional: filtrar por nombre
}
