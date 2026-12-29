// Pruebas propias del nodo PSI: Id persistente, lectura de presión y trama psi,-1,-1,Vcc.

inline void resetNodeSensors() {}

TEST_CASE(psi_id_persistente_en_el_encabezado) {
  resetNode();
  setupIdentity();
  CHECK(contains(nodeHeader, "DTA-PT-0x"));
  CHECK_EQ((int) strlen(nodeHeader), 17);                       // "DTA-PT-0x" + 8 dígitos
  std::string first = nodeHeader;
  setupIdentity();                                              // Siguiente arranque: mismo Id
  CHECK_EQ(std::string(nodeHeader), first);
}

TEST_CASE(psi_id_fijo_de_la_v1_es_valido) {                     // NODE_FIXED_ID "0001"
  resetNode();
  CHECK(setNodeHeader(PSTR(NODE_TYPE), "0001"));
  CHECK_EQ(nodeHeader, "DTA-PT-0x0001");
}

TEST_CASE(psi_calibracion_igual_que_la_v1) {
  mock::analog[A1] = 163;
  CHECK_NEAR(readPsi(), 44.0, 0.001);                           // map(163, 157, 170, 40, 50) = 44
  mock::analog[A1] = 170;
  CHECK_NEAR(readPsi(), 50.0, 0.001);
  mock::analog[A1] = 100;
  CHECK_NEAR(readPsi(), 0.0, 0.001);                            // Nunca negativa
  mock::analog[A1] = 1000;
  CHECK_NEAR(readPsi(), 500.0, 0.001);                          // Tope PSI_MAX
}

TEST_CASE(psi_sensor_desconectado_o_en_corto_es_menos_1) {       // D-P03
  mock::analog[A1] = 0;
  CHECK_NEAR(readPsi(), -1.0, 0.001);
  mock::analog[A1] = 1023;
  CHECK_NEAR(readPsi(), -1.0, 0.001);
  char p[PAYLOAD_LEN];
  createPayload(p, -1);
  CHECK(std::string(p).rfind("-1.00,-1,-1,", 0) == 0);
}

TEST_CASE(psi_trama_completa_y_confirmada) {
  resetNode();
  setupIdentity();
  mock::analog[A1] = 163;
  gatewayAnswers(2, 5);
  loop();
  CHECK_EQ((int) LoRa.sent.size(), 1);
  std::string body = std::string(nodeHeader) + ",d,5,44.00,-1,-1,3.3,";
  CHECK_EQ(LoRa.sent[0], body + std::to_string(checksumOf(body)));
  CHECK_EQ((int) nodeTimer, 2);
  CHECK_EQ(mock::powerDown8s, 15);                              // Duerme exactamente 2 min
}

TEST_CASE(psi_sin_confirmacion_ya_no_retransmite_sin_parar) {   // v1: reintentaba en un ciclo sin fin
  resetNode();
  setupIdentity();
  loop();
  CHECK_EQ((int) LoRa.sent.size(), TX_RETRIES);
  CHECK(mock::powerDown8s > 0);                                 // Después duerme el ciclo normal
}

TEST_CASE(psi_trama_mas_larga_cabe) {
  resetNode();
  setNodeHeader(PSTR("PT"), "28FF4A1B2C3D4E5F");
  char f[FRAME_LEN];
  CHECK(buildFrame(f, "500.00,-1,-1,3.3") > 0);
}

TEST_CASE(psi_modo_prueba_id_y_valores_simulados) {               // D-N09
  resetNode();
  testMode = true;
  setupIdentity();
  CHECK_EQ(nodeHeader, "DTA-PT-0x7E572001");
  CHECK_EQ(EEPROM.writes, 0);                                   // No genera ni guarda un Id en EEPROM
  gatewayAnswers(10, 5);
  loop();
  loop();
  std::string a = "DTA-PT-0x7E572001,d,5,30.00,-1,-1,3.8,";
  std::string b = "DTA-PT-0x7E572001,d,5,32.00,-1,-1,3.8,";
  CHECK_EQ(LoRa.sent[0], a + std::to_string(checksumOf(a)));
  CHECK_EQ(LoRa.sent[1], b + std::to_string(checksumOf(b)));
}
