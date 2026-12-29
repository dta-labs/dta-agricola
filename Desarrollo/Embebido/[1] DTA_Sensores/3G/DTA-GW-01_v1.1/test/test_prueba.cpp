// Ids de prueba de los nodos (D-N09 de los nodos, D-048): 0x7E57 ("TEST") + código de tipo + número,
// p. ej. DTA-WM-0x7E571001 o DTA-SHT-0x7E573001. Son hexadecimales: el gateway los trata como cualquier Id.

TEST_CASE(prueba_id_de_prueba_es_hexadecimal_y_se_escribe_igual) {
  uint64_t id;
  CHECK(parseId("0x7E571001", 10, id));
  CHECK(id == 0x7E571001ULL);
  CHECK(idKey(id) == 0x7E571001UL);                             // Cabe en 32 bits: la clave es el mismo Id
  char b[ID_LEN];
  formatId(id, b);
  CHECK_EQ(std::string(b), "0x7E571001");
}

TEST_CASE(prueba_id_no_hexadecimal_se_rechaza) {                 // v1.261220004 los aceptaba (D-047, revertida)
  const char* bad[] = {"0xWM001", "0xSHT001", "0xNODOTEST"};
  for (const char* s : bad) {
    uint64_t id;
    CHECK(!parseId(s, strlen(s), id));
  }
  readyGateway();
  receive(nodeFrameV("DTA-WM-0xWM001", {"10.00", "40", "10.0", "3.8"}));
  CHECK(LoRa.sent.empty());
}

TEST_CASE(prueba_nodos_de_prueba_en_la_lista_reciben_su_turno) {
  readyGateway();
  const char* l = "0xA1,0x7E571001,0x7E573001,0x7E572001,0x7E574001";
  setSensorList(l, l + strlen(l));
  CHECK_EQ(cfg.count, 5);
  CHECK_EQ(idOf(1), "0x7E571001");                              // Se ve completo en el monitor serie
  receive(nodeFrameV("DTA-WM-0x7E571001", {"10.00", "40", "10.0", "3.8"}));
  receive(nodeFrameV("DTA-SHT-0x7E573001", {"40", "-2.0", "3.8"}));
  receive(nodeFrameV("DTA-PSI-0x7E572001", {"30.00", "-1", "-1", "3.8"}));
  receive(nodeFrameV("DTA-SCT-0x7E574001", {"4.0", "2.0", "3.8"}));
  CHECK_EQ(dataText(1), "10.00,40,10.0,3.8");
  CHECK_EQ(dataText(2), "40,-2.0,3.8");
  CHECK_EQ(dataText(3), "30.00,-1,-1,3.8");
  CHECK_EQ(dataText(4), "4.0,2.0,3.8");
  CHECK_EQ((int) LoRa.sent.size(), 4);
  CHECK_EQ(LoRa.sent[0], ackFor("DTA-WM-0x7E571001"));
  CHECK_EQ(LoRa.sent[1], ackFor("DTA-SHT-0x7E573001"));
}

TEST_CASE(prueba_nodo_de_prueba_a_traves_de_4_repetidores) {
  readyGateway();
  const char* l = "0x7E573001";
  setSensorList(l, l + strlen(l));
  receive(repeated(nodeFrameV("DTA-SHT-0x7E573001", {"44", "-1.2", "3.8"}), 4));
  CHECK_EQ(dataText(0), "44,-1.2,3.8");
  CHECK_EQ(LoRa.sent.size(), 1u);
}

TEST_CASE(prueba_descubrimiento_muestra_el_id_de_prueba) {
  readyGateway();
  cfg.mode = 0;
  cfg.count = 0;
  receive(nodeFrameV("DTA-SCT-0x7E574001", {"4.0", "2.0", "3.8"}));
  CHECK_EQ(cfg.count, 1);
  CHECK(contains(Serial.out, "<- 0x7E574001"));
}
