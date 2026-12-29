// Pruebas del núcleo común de los nodos (nodoLoRa.h, identidad.h).
// ⚠ ARCHIVO IDÉNTICO en todos los nodos, igual que nodoLoRa.h e identidad.h.
// Especificación: spec/protocolo.md

static const char* HDR = "DTA-XX-0xA1B2";

static void coreHeader() {                            // Encabezado de prueba para el núcleo
  setNodeHeader(PSTR("XX"), "a1b2");
}

// ---------- Encabezado e Id ----------

TEST_CASE(nucleo_encabezado_en_mayusculas) {
  resetNode();
  CHECK(setNodeHeader(PSTR("WM"), "28ff4a1b2c3d4e5f"));
  CHECK_EQ(nodeHeader, "DTA-WM-0x28FF4A1B2C3D4E5F");
}

TEST_CASE(nucleo_id_invalido_no_arma_encabezado) {
  resetNode();
  CHECK(!setNodeHeader(PSTR("WM"), "0"));                       // Id 0
  CHECK(!setNodeHeader(PSTR("WM"), "0000"));
  CHECK(!setNodeHeader(PSTR("WM"), "NODOTEST"));                // No hexadecimal (era el Id de prueba de la v1)
  CHECK(!setNodeHeader(PSTR("WM"), "123456789ABCDEF01"));       // 17 dígitos
  CHECK(!setNodeHeader(PSTR("WM"), ""));
  CHECK_EQ(nodeHeader, "");
  CHECK(setNodeHeader(PSTR("PT"), "0001"));                     // Ceros a la izquierda: válido
}

TEST_CASE(nucleo_id_persistente_se_genera_una_vez) {
  resetNode();
  char a[17], b[17];
  persistentId(a);
  CHECK_EQ((int) strlen(a), 8);
  CHECK(a[0] != '0');
  CHECK(validHexId(a));
  int writes = EEPROM.writes;
  persistentId(b);                                              // Siguiente arranque
  CHECK_EQ(std::string(a), std::string(b));
  CHECK_EQ(EEPROM.writes, writes);                              // No vuelve a escribir
}

TEST_CASE(nucleo_id_persistente_corrupto_se_regenera) {
  resetNode();
  char a[17];
  persistentId(a);
  EEPROM.mem[ID_EE_ADDR + 2] ^= 0xFF;                           // Falla el CRC
  char b[17];
  persistentId(b);
  CHECK(validHexId(b));
  CHECK_EQ(EEPROM.read(ID_EE_ADDR + 5), idCrc(EEPROM.mem + ID_EE_ADDR + 1, 4));
}

// ---------- Modo de prueba (D-N09) ----------

TEST_CASE(nucleo_id_de_prueba_hexadecimal) {                     // 7E57 + código de tipo + número
  char id[9];
  testId(id, 1, 1);
  CHECK_EQ(std::string(id), "7E571001");
  testId(id, 4, 42);
  CHECK_EQ(std::string(id), "7E574042");
  testId(id, 3, 999);
  CHECK_EQ(std::string(id), "7E573999");
  CHECK(validHexId(id));
  resetNode();
  CHECK(setNodeHeader(PSTR("HT"), id));
  CHECK_EQ(nodeHeader, "DTA-HT-0x7E573999");
}

TEST_CASE(nucleo_id_no_hexadecimal_sigue_rechazado) {
  resetNode();
  CHECK(!setNodeHeader(PSTR("WM"), "WM001"));
  CHECK_EQ(nodeHeader, "");
}

TEST_CASE(nucleo_id_aleatorio_nunca_empieza_con_7e57) {          // Reservado para los Id de prueba
  CHECK(reservedTestId(0x7E571001UL));
  CHECK(reservedTestId(0x7E57FFFFUL));
  CHECK(!reservedTestId(0x7E561001UL));
  CHECK(!reservedTestId(0x17E57001UL));
  for (int k = 0; k < 50; k++) {
    resetNode();
    mock::now = k * 997;                                        // Otra semilla (entropía del reloj)
    char a[17];
    persistentId(a);
    CHECK(validHexId(a) && strncmp(a, "7E57", 4) != 0);
  }
}

TEST_CASE(nucleo_valores_simulados_cambian_y_quedan_en_rango) {
  resetNode();
  testMode = true;
  float prev = -1;
  int changes = 0;
  for (int i = 0; i < 40; i++, mockStep++) {
    float v = mockValue(10, 50);
    CHECK(v >= 10 && v <= 50);
    if (v != prev) changes++;
    prev = v;
    float vcc = reportedVcc();
    CHECK(vcc > 3.79 && vcc < 4.21);
  }
  CHECK(changes >= 38);                                         // Cambia en casi cada paso (solo repite en los extremos)
  mockStep = 0;
  CHECK_NEAR(mockValue(10, 50), 10, 0.001);
  mockStep = 10;
  CHECK_NEAR(mockValue(10, 50), 50, 0.001);
}

TEST_CASE(nucleo_vcc_real_fuera_del_modo_de_prueba) {
  resetNode();
  CHECK_NEAR(reportedVcc(), getVcc(), 0.001);
}

// ---------- Trama ----------

TEST_CASE(nucleo_trama_de_datos_estandar) {
  resetNode();
  coreHeader();
  char f[FRAME_LEN];
  CHECK(buildFrame(f, "120,55,23.4,3.3") > 0);
  std::string body = std::string(HDR) + ",d,5,120,55,23.4,3.3,";
  CHECK_EQ(f, body + std::to_string(checksumOf(body)));
}

TEST_CASE(nucleo_trama_demasiado_larga_no_se_arma) {
  resetNode();
  setNodeHeader(PSTR("WM"), "28FF4A1B2C3D4E5F");
  char f[FRAME_LEN];
  CHECK_EQ((int) buildFrame(f, "123456789,123456789,123456789,3.3"), 0);
}

// ---------- Confirmación ----------

TEST_CASE(nucleo_confirmacion_directa_y_por_repetidores) {
  resetNode();
  coreHeader();
  uint8_t frec, hops;
  CHECK(parseAck(ackFor(HDR, 2, 5).c_str(), frec, hops));
  CHECK_EQ((int) frec, 2);
  CHECK_EQ((int) hops, 0);
  CHECK(parseAck(ackFor(HDR, 7, 2).c_str(), frec, hops));       // 3 repetidores
  CHECK_EQ((int) frec, 7);
  CHECK_EQ((int) hops, 3);
  CHECK(parseAck(ackFor(HDR, 1, 0).c_str(), frec, hops));       // 5 repetidores
  CHECK_EQ((int) hops, 5);
}

TEST_CASE(nucleo_confirmacion_invalida_se_ignora) {
  resetNode();
  coreHeader();
  uint8_t frec, hops;
  std::string a = ackFor(HDR, 2, 5);
  std::string bad = a; bad.back() = bad.back() == '9' ? '0' : bad.back() + 1;
  CHECK(!parseAck(bad.c_str(), frec, hops));                    // Checksum
  CHECK(!parseAck(ackFor("DTA-XX-0xA1B23", 2, 5).c_str(), frec, hops));   // Otro nodo (Id más largo)
  CHECK(!parseAck(ackFor("DTA-XX-0xA1B", 2, 5).c_str(), frec, hops));
  CHECK(!parseAck(ackFor(HDR, 2, 6).c_str(), frec, hops));      // TTL > 5
  CHECK(!parseAck((a + "x").c_str(), frec, hops));
  std::string data = std::string(HDR) + ",d,4,1,2,3.3,";
  data += std::to_string(checksumOf(data));
  CHECK(!parseAck(data.c_str(), frec, hops));                   // Su propio dato reenviado por un repetidor
}

TEST_CASE(nucleo_frecuencia_se_limita_entre_1_y_240) {
  resetNode();
  coreHeader();
  uint8_t frec, hops;
  CHECK(parseAck(ackFor(HDR, 0, 5).c_str(), frec, hops));
  CHECK_EQ((int) frec, 1);
  CHECK(parseAck(ackFor(HDR, 999, 5).c_str(), frec, hops));
  CHECK_EQ((int) frec, TIMER_MAX);
}

TEST_CASE(nucleo_espera_de_confirmacion_segun_saltos) {
  resetNode();
  knownHops = TTL_MAX;
  CHECK_EQ(ackTimeout(), 14000UL);                              // Sin datos previos: 5 saltos
  knownHops = 0;
  CHECK_EQ(ackTimeout(), 2000UL);
}

// ---------- Envío ----------

TEST_CASE(nucleo_envio_confirmado_al_primer_intento) {
  resetNode();
  coreHeader();
  gatewayAnswers(3, 5);
  CHECK(sendData("1,2,3.3"));
  CHECK_EQ((int) LoRa.sent.size(), 1);
  CHECK_EQ((int) nodeTimer, 3);
  CHECK_EQ((int) knownHops, 0);
}

TEST_CASE(nucleo_aprende_los_saltos_de_la_confirmacion) {
  resetNode();
  coreHeader();
  gatewayAnswers(2, 3);                                         // Llega por 2 repetidores
  CHECK(sendData("1,2,3.3"));
  CHECK_EQ((int) knownHops, 2);
  CHECK_EQ(ackTimeout(), ACK_BASE_MS + 2 * ACK_PER_HOP_MS);
}

TEST_CASE(nucleo_ignora_su_dato_reenviado_y_acepta_la_confirmacion) {
  resetNode();
  coreHeader();
  LoRa.onTx = [](const std::string& f) {
    std::string copy = f;                                        // Un repetidor reenvía el dato (TTL 4)
    copy.replace(copy.find(",d,5,"), 5, ",d,4,");
    copy = copy.substr(0, copy.rfind(',') + 1);
    copy += std::to_string(checksumOf(copy));
    LoRa.rx.push_back(copy);
    LoRa.rx.push_back(ackFor(nodeHeader, 2, 4));
  };
  CHECK(sendData("1,2,3.3"));
  CHECK(contains(Serial.out, "Mensaje ignorado"));
  CHECK_EQ((int) knownHops, 1);
}

TEST_CASE(nucleo_sin_confirmacion_3_intentos_con_pausa_aleatoria) {
  resetNode();
  coreHeader();
  knownHops = 0;
  unsigned long t0 = mock::now;
  CHECK(!sendData("1,2,3.3"));
  CHECK_EQ((int) LoRa.sent.size(), TX_RETRIES);
  CHECK(mock::powerDown1s >= 2 * RETRY_MIN_S && mock::powerDown1s <= 2 * RETRY_MAX_S);
  CHECK(mock::now - t0 >= 3 * ACK_BASE_MS);
  CHECK_EQ((int) knownHops, TTL_MAX);                           // El siguiente ciclo espera lo máximo
}

TEST_CASE(nucleo_reintentos_cubren_la_sesion_gsm_del_gateway) {   // El gateway no escucha ~10 s al enviar
  resetNode();
  coreHeader();
  knownHops = 0;
  static unsigned long busyUntil;
  busyUntil = mock::now + 10000;
  LoRa.onTx = [](const std::string&) { if (mock::now > busyUntil) LoRa.rx.push_back(ackFor(nodeHeader, 2, 5)); };
  mock::randomValue = 1000;                                     // Pausas al máximo (8 s)
  CHECK(sendData("1,2,3.3"));
  CHECK(LoRa.sent.size() > 1);
}

TEST_CASE(nucleo_confirmacion_en_el_segundo_intento) {
  resetNode();
  coreHeader();
  static int tx;
  tx = 0;
  LoRa.onTx = [](const std::string&) { if (++tx == 2) LoRa.rx.push_back(ackFor(nodeHeader, 4, 5)); };
  CHECK(sendData("1,2,3.3"));
  CHECK_EQ((int) LoRa.sent.size(), 2);
  CHECK_EQ((int) nodeTimer, 4);
}

// ---------- Bajo consumo y radio ----------

TEST_CASE(nucleo_duerme_exactamente_los_minutos_del_gateway) {    // D-N08: sin variación aleatoria
  resetNode();
  nodeTimer = 10;
  sleepCycle();
  CHECK_EQ(mock::powerDown8s, 75);                              // 10 min = 75 × 8 s
  CHECK(LoRa.sleeping);
  mock::powerDown8s = 0;
  nodeTimer = 5;
  sleepCycle();
  CHECK_EQ(mock::powerDown8s, 38);                              // 37.5 redondeado
}

TEST_CASE(nucleo_espera_aleatoria_al_arrancar) {
  resetNode();
  mock::randomValue = 1000;
  startupDelay();
  CHECK_EQ(mock::powerDown1s, STARTUP_MAX_S);
}

TEST_CASE(nucleo_espera_alcanza_para_4_repetidores_ida_y_vuelta) {
  resetNode();
  knownHops = 4;
  // Peor caso con el repetidor v1.1: 4 × (800 + 400 + 330) + 500 + 250 + 4 × (350 + 250) ms
  CHECK(ackTimeout() > 4UL * (800 + 400 + 330) + 500 + 250 + 4UL * (350 + 250));
}

TEST_CASE(nucleo_lora_que_no_arranca_no_cuelga) {
  resetNode();
  LoRa.beginOk = false;
  CHECK(!initLoRa());
  CHECK(!loraOk);
  CHECK_EQ(mock::count("lora.begin"), LORA_INIT_RETRIES);
}

// ---------- Robustez del radio (D-N11) ----------

TEST_CASE(nucleo_tiempo_en_el_aire_de_la_trama_mas_larga) {      // SF9 / 125 kHz: 63 bytes ≈ 0.37 s + margen
  CHECK(airtimeMs(63) >= 380 && airtimeMs(63) <= 450);
  CHECK(airtimeMs(20) < airtimeMs(63));
}

TEST_CASE(nucleo_transmite_sin_bloquear_y_espera_el_tiempo_en_el_aire) {   // endPacket() sin límite podía colgar el nodo
  resetNode();
  coreHeader();
  const char* f = "DTA-WM-0x1A2B,d,5,10.00,40,12.5,3.3,1234";
  unsigned long t0 = millis();
  txFrame(f);
  CHECK(millis() - t0 >= airtimeMs(strlen(f)));
  CHECK_EQ((int) LoRa.sent.size(), 1);
}

TEST_CASE(nucleo_initLoRa_repetido_no_llena_el_monitor) {         // Se llama en cada ciclo
  resetNode();
  CHECK(initLoRa());
  Serial.out.clear();
  CHECK(initLoRa());
  CHECK(!contains(Serial.out, "inicializado"));
}
