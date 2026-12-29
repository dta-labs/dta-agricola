// Especificación: spec/funcionamiento.md y spec/protocolo.md

static const std::string WM  = "DTA-WM-0x28FF4A1B2C3D4E5F";
static const std::string PSI = "DTA-PSI-0x1A2B3C4D";
static const std::string SHT = "DTA-SHT-0xF46A367";

// ---------- Radio ----------

TEST_CASE(initLoRa_falla_sin_colgarse_y_reintenta) {
  resetRepeater();
  LoRa.beginOk = false;
  CHECK(!initLoRa());
  CHECK_EQ(mock::count("lora.begin"), LORA_INIT_RETRIES);
  LoRa.beginOk = true;
  runFor(LORA_RETRY_MS + 100);
  CHECK(loraOk);
}

// ---------- Validación ----------

static bool valid(const std::string& f) { RFrame r; return parseFrame(f.c_str(), r); }

TEST_CASE(acepta_tramas_de_cualquier_tipo_de_sensor) {
  CHECK(valid(frame(WM, {"120", "55", "23.4", "3.3"})));
  CHECK(valid(frame(PSI, {"45.00", "-1", "-1", "4.2"})));
  CHECK(valid(frame(SHT, {"60", "4.0", "3.30"})));
  CHECK(valid(frame("DTA-NPK-0xA1", {"1", "2", "3", "4", "3.3"})));
  CHECK(valid(ack(SHT)));
}

TEST_CASE(acepta_ids_de_prueba_de_los_nodos) {                   // 0x7E57 + tipo + número (D-N09 de los nodos)
  CHECK(valid(frame("DTA-WM-0x7E571001", {"10.00", "40", "10.0", "3.8"})));
  CHECK(valid(frame("DTA-SHT-0x7E573001", {"40", "-2.0", "3.8"})));
  CHECK(valid(ack("DTA-SCT-0x7E574001")));
}

TEST_CASE(rechaza_tramas_invalidas) {
  std::string f = frame(SHT, {"60", "4.0", "3.30"});
  std::string bad = f; bad.back() = bad.back() == '9' ? '0' : bad.back() + 1;
  CHECK(!valid(bad));                                                     // Checksum
  CHECK(!valid(frame("XYZ-SHT-0xA1", {"60", "4.0", "3.30"})));          // Encabezado
  CHECK(!valid(frame(SHT, {"60", "4.0", "3.30"}, "x")));                 // Tipo
  CHECK(!valid(frame(SHT, {"60", "4.0", "3.30"}, "d", 6)));              // TTL > 5
  CHECK(!valid(std::string(FRAME_LEN + 5, 'A')));
  std::string np = f; np[5] = '\x02';
  CHECK(!valid(np));
}

// ---------- Reenvío ----------

TEST_CASE(dato_se_reenvia_con_ttl_menos_1_y_checksum_nuevo) {
  resetRepeater();
  receive(frame(WM, {"120", "55", "23.4", "3.3"}));
  runFor(DATA_HOLD_MS + DATA_JITTER_MS + 50);
  CHECK_EQ((int) LoRa.sent.size(), 1);
  CHECK_EQ(LoRa.sent[0], frame(WM, {"120", "55", "23.4", "3.3"}, "d", 4));
}

TEST_CASE(dato_espera_la_confirmacion_del_gateway_antes_de_reenviar) {
  resetRepeater();
  receive(frame(PSI, {"45.00", "-1", "-1", "4.2"}));
  runFor(DATA_HOLD_MS - 50);
  CHECK(LoRa.sent.empty());
}

TEST_CASE(confirmacion_del_gateway_cancela_el_dato_pendiente_y_se_reenvia) {
  resetRepeater();
  receive(frame(PSI, {"45.00", "-1", "-1", "4.2"}));
  runFor(500);
  receive(ack(PSI, 2, 5));                                                // El gateway ya lo recibió directo
  runFor(DATA_HOLD_MS + DATA_JITTER_MS + 100);
  CHECK_EQ((int) LoRa.sent.size(), 1);
  CHECK_EQ(LoRa.sent[0], ack(PSI, 2, 4));                                 // Solo se reenvía la confirmación
  CHECK_EQ((int) stats.cancelled, 1);
}

TEST_CASE(confirmacion_de_otro_nodo_no_cancela) {
  resetRepeater();
  receive(frame("DTA-SHT-0xA1", {"60", "4.0", "3.30"}));
  receive(ack("DTA-SHT-0xA12", 2, 5));                                    // Id que empieza igual, otro nodo
  runFor(DATA_HOLD_MS + DATA_JITTER_MS + 400);
  CHECK_EQ((int) LoRa.sent.size(), 2);
  CHECK_EQ((int) stats.cancelled, 0);
}

TEST_CASE(confirmacion_se_reenvia_rapido) {
  resetRepeater();
  receive(ack(SHT, 2, 5));
  runFor(ACK_JITTER_MAX_MS + 20);
  CHECK_EQ((int) LoRa.sent.size(), 1);
  CHECK_EQ(LoRa.sent[0], ack(SHT, 2, 4));
}

TEST_CASE(ttl_0_no_se_reenvia) {
  resetRepeater();
  receive(frame(SHT, {"60", "4.0", "3.30"}, "d", 0));
  receive(ack(SHT, 2, 0));
  runFor(2000);
  CHECK(LoRa.sent.empty());
  CHECK_EQ((int) stats.ttlExpired, 2);
}

// ---------- Anti-duplicados (D-R01, D-R02) ----------

TEST_CASE(copia_de_otro_repetidor_no_se_reenvia) {
  resetRepeater();
  std::string f = frame(WM, {"120", "55", "23.4", "3.3"});
  receive(f);
  runFor(1500);                                                           // Reenviada con TTL 4
  receive(frame(WM, {"120", "55", "23.4", "3.3"}, "d", 3));             // El siguiente repetidor la reenvía (TTL 3)
  receive(frame(WM, {"120", "55", "23.4", "3.3"}, "d", 4));             // Otro repetidor vecino (TTL 4)
  runFor(3000);
  CHECK_EQ((int) LoRa.sent.size(), 1);
  CHECK_EQ((int) stats.duplicates, 2);
}

TEST_CASE(retransmision_del_nodo_si_se_reenvia) {                         // El dato o la confirmación se perdió
  resetRepeater();
  std::string f = frame(WM, {"120", "55", "23.4", "3.3"});
  receive(f);
  runFor(1500);
  runFor(REFWD_MS + 3000);                                                // El nodo espera y reintenta
  receive(f);
  runFor(1500);
  CHECK_EQ((int) LoRa.sent.size(), 2);
}

TEST_CASE(retransmision_de_la_confirmacion_si_se_reenvia) {
  resetRepeater();
  receive(ack(SHT, 2, 5));
  runFor(REFWD_MS + 500);
  receive(ack(SHT, 2, 5));                                                // El gateway confirma de nuevo
  runFor(500);
  CHECK_EQ((int) LoRa.sent.size(), 2);
}

TEST_CASE(misma_trama_inmediata_por_dos_caminos_se_reenvia_una_vez) {
  resetRepeater();
  std::string f = frame(SHT, {"60", "4.0", "3.30"}, "d", 4);
  receive(f);
  receive(f);                                                             // Dos repetidores con el mismo TTL
  runFor(2000);
  CHECK_EQ((int) LoRa.sent.size(), 1);
}

TEST_CASE(lecturas_nuevas_del_mismo_nodo_se_reenvian) {
  resetRepeater();
  receive(frame(SHT, {"60", "4.0", "3.30"}));
  runFor(1500);
  receive(frame(SHT, {"61", "4.1", "3.30"}));
  runFor(1500);
  CHECK_EQ((int) LoRa.sent.size(), 2);
}

TEST_CASE(cola_llena_descarta_y_cuenta) {
  resetRepeater();
  for (int i = 0; i < PENDING_SIZE + 2; i++) receive(frame("DTA-SHT-0xA" + std::to_string(i + 1), {"60", "4.0", "3.30"}));
  CHECK_EQ((int) stats.dropped, 2);
  runFor(3000);
  CHECK_EQ((int) LoRa.sent.size(), PENDING_SIZE);
}

// ---------- Cadena de 5 repetidores (D-R03) ----------

TEST_CASE(cadena_de_5_repetidores_llega_al_gateway_con_ttl_0) {
  std::string f = frame(WM, {"120", "55", "23.4", "3.3"});
  for (int hop = 1; hop <= 5; hop++) {
    resetRepeater();                                                      // Cada salto es otro repetidor
    receive(f);
    runFor(DATA_HOLD_MS + DATA_JITTER_MS + 50);
    CHECK_EQ((int) LoRa.sent.size(), 1);
    f = LoRa.sent[0];
  }
  CHECK_EQ(f, frame(WM, {"120", "55", "23.4", "3.3"}, "d", 0));
  resetRepeater();                                                        // Un 6° repetidor ya no la reenvía
  receive(f);
  runFor(2000);
  CHECK(LoRa.sent.empty());
}

TEST_CASE(trama_wm_mas_larga_se_reenvia_completa) {
  resetRepeater();
  std::string f = frame(WM, {"255", "100", "-999.0", "3.3"});
  CHECK((int) f.size() < FRAME_LEN);
  receive(f);
  runFor(1500);
  CHECK_EQ(LoRa.sent[0], frame(WM, {"255", "100", "-999.0", "3.3"}, "d", 4));
}

TEST_CASE(resumen_de_contadores_cada_10_min) {
  resetRepeater();
  Serial.out.clear();
  mock::now = STATS_PERIOD_MS + 1;
  serviceRepeater();
  CHECK(contains(Serial.out, "[Repetidor] rx"));
}

TEST_CASE(espera_aleatoria_distinta_entre_repetidores) {                  // Dos repetidores no transmiten a la vez
  resetRepeater();
  randomSeed(1);
  schedule("DTA-SHT-0xA1,d,4,60,4.0,3.30,0", 'd');
  unsigned long w1 = pending[0].wait;
  resetRepeater();
  randomSeed(987654);
  schedule("DTA-SHT-0xA1,d,4,60,4.0,3.30,0", 'd');
  CHECK(pending[0].wait >= DATA_HOLD_MS && pending[0].wait <= DATA_HOLD_MS + DATA_JITTER_MS);
  CHECK(w1 != pending[0].wait);
}

// ---------- D-R06 ----------

TEST_CASE(radio_se_reconfigura_cada_10_minutos) {                 // Una caída de tensión pudo dejarlo en FSK / 434 MHz
  resetRepeater();
  int before = mock::count("lora.begin");
  runFor(RADIO_REFRESH_MS - 1000);
  CHECK_EQ(mock::count("lora.begin"), before);
  runFor(2000);
  CHECK_EQ(mock::count("lora.begin") - before, 1);
}

TEST_CASE(reenvio_sin_bloquear_espera_el_tiempo_en_el_aire) {
  resetRepeater();
  CHECK(airtimeMs(63) >= 380 && airtimeMs(63) <= 450);
  unsigned long t0 = millis();
  transmit("DTA-WM-0x1,d,4,1,2,3,3.3,999");
  CHECK(millis() - t0 >= airtimeMs(28));
}
