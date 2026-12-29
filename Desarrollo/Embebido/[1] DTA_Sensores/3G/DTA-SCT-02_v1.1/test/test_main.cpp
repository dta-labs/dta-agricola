// Batería de pruebas del nodo DTA_LoRa_SCT v1.1
// El sketch se compila completo en la PC con las simulaciones de la carpeta mocks/.
#include "framework/minitest.h"

// Ruta del sketch: actualizar si se renombra la carpeta o el .ino
#include "../DTA_LoRa_SCT_v1.1.ino"

#include "helpers.h"
#include "test_nucleo.cpp"
#include "test_sct.cpp"

int main(int argc, char** argv) {
  return minitest::runAll(argc > 1 ? argv[1] : nullptr);   // Argumento opcional: filtrar por nombre
}
