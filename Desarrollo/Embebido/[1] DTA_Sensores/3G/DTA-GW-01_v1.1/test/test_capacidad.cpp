// Especificación: spec/capacidad.md (D-044 20 sensores, D-045 turnos)

static void twentySensors(int n = 20) {
  readyGateway();
  std::string l;
  for (int i = 0; i < n; i++) l += "0x" + std::to_string(1000 + i) + ",";
  setSensorList(l.c_str(), l.c_str() + l.size());
}

static std::string hdr(int i) { return "DTA-SHT-0x" + std::to_string(1000 + i); }

// ---------- Lecturas empaquetadas ----------

TEST_CASE(lectura_empaquetada_conserva_el_texto_exacto) {
  const char* samples[] = {"55,23.4,3.3", "120.00,55,-12.5,3.3", "255,100,-999.0,3.3", "45.00,-1,-1,4.2",
                           "-1,0.0,2.9", "12,3.4,-5,6,3.3", "1234567890,-.,123456789"};
  for (const char* s : samples) {
    uint8_t p[DATA_PACKED];
    packData(p, s, strlen(s));
    Print out;
    printPacked(out, p);
    CHECK_EQ(out.out, std::string(s));
  }
}

TEST_CASE(lectura_vacia_no_se_imprime) {
  uint8_t p[DATA_PACKED];
  packData(p, "", 0);
  CHECK(packedEmpty(p));
}

// ---------- 20 sensores ----------

TEST_CASE(gateway_acepta_20_sensores) {
  twentySensors();
  for (int i = 0; i < 20; i++) receive(nodeFrame(hdr(i), std::to_string(40 + i), "4.0"));
  CHECK_EQ((int) LoRa.sent.size(), 20);
  CHECK_EQ(dataText(19), "59,4.0,3.30");
  Print q;
  printQuery(q, 'g');
  CHECK(contains(q.out, "59,4.0,3.30]"));
  CHECK(contains(q.out, "&lo=[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]"));
}

TEST_CASE(siempre_se_envian_20_posiciones) {                     // WS/v7 REQ-169: ignora las que sobran
  readyGateway();                                               // 3 sensores
  receive(nodeFrame("DTA-SHT-0xA1"));
  Print q;
  printQuery(q, 'g');
  CHECK(contains(q.out, "&data=[60,4.0,3.30" + std::string(19, ',') + "]"));
  std::string lo = "&lo=[1";
  for (int i = 1; i < 20; i++) lo += ",0";
  CHECK(contains(q.out, lo + "]"));
}

TEST_CASE(url_con_lo_largo_limita_lo_a_menos_9) {
  twentySensors();
  for (int i = 0; i < 20; i++) { setData(i, "120.00,63,8.4,3.3"); dataAge[i] = MAX_DATA_AGE; }
  std::strcpy(gatewayId, "861234567890123");
  fitUrl();
  CHECK_EQ((int) loFloor, LO_FLOOR_SHORT);
  CHECK(sendLo);
  CHECK(urlLength() <= URL_MAX);
}

TEST_CASE(url_peor_caso_20_wm_va_sin_lo) {                        // 20 × "239.00,100,-12.5,3.3"
  twentySensors();
  for (int i = 0; i < 20; i++) { setData(i, "239.00,100,-12.5,3.3"); dataAge[i] = MAX_DATA_AGE; }
  std::strcpy(gatewayId, "861234567890123");
  fitUrl();
  CHECK(!sendLo);
  CHECK(urlLength() <= URL_MAX);
  Print q;
  printQuery(q, 'g');
  CHECK(!contains(q.out, "&lo="));
  CHECK(contains(q.out, "239.00,100,-12.5,3.3]"));                // Los datos van completos
}

TEST_CASE(url_normal_no_limita_lo) {
  twentySensors();
  for (int i = 0; i < 20; i++) { setData(i, "55,23.4,3.3"); dataAge[i] = 30; }
  std::strcpy(gatewayId, "861234567890123");
  fitUrl();
  CHECK_EQ((int) loFloor, -99);
}

// ---------- Turnos (D-045) ----------

TEST_CASE(turnos_repartidos_antes_del_envio) {
  twentySensors();
  cfg.mode = 10;
  long prev = 1000000;
  for (int i = 0; i < 20; i++) {
    long b = slotBefore(i);
    CHECK(b >= SLOT_GUARD_S && b <= 300);                       // Entre 5 min y 2 min antes del envío
    CHECK(b < prev);                                            // Cada posición en un turno distinto
    prev = b;
  }
}

// Lleva el reloj simulado a 'ms' haciendo los envíos al servidor que tocan (como loop())
static void advanceTo(unsigned long ms) {
  mock::now = ms;
  while (millis() - commTimer >= txPeriod()) commTimer += txPeriod();
}

static int lastFrec() {
  const std::string& a = LoRa.sent.back();
  size_t p = a.find(",a,") + 5;
  return std::stoi(a.substr(p));
}

// Simula un nodo durante 'cycles' ciclos: duerme Frec × 60 s × (1 + drift) + overhead y transmite.
// Devuelve cuántas fallas hubo después de sincronizarse: un envío al servidor sin lectura nueva de este nodo
// (periodo saltado) o una lectura a menos de 60 s del envío (sin tiempo para reintentos).
static int simulateNode(int index, double drift, unsigned long overheadMs, unsigned long startMs, int cycles) {
  unsigned long t = mock::now + startMs;                        // Desde el instante actual (el reloj no retrocede)
  unsigned long prevPeriod = 0;
  int fails = 0;
  for (int c = 0; c < cycles; c++) {
    advanceTo(t);
    unsigned long toUpload = txPeriod() - (millis() - commTimer);
    if (c >= 3) {                                               // Ya sincronizado
      if (toUpload < 60000UL) fails++;
      if (commTimer - prevPeriod != txPeriod()) fails++;        // Saltó un periodo o cayó dos veces en el mismo
    }
    prevPeriod = commTimer;
    receive(nodeFrame(hdr(index), std::to_string(10 + c % 50), "4.0"));
    unsigned long sleepMs = (unsigned long) (lastFrec() * 60000.0 * (1.0 + drift));
    t = millis() + sleepMs + overheadMs;
  }
  return fails;
}

TEST_CASE(nodos_sincronizados_transmiten_antes_de_cada_envio) {
  twentySensors();
  cfg.mode = 10;
  int outside = 0;
  for (int i = 0; i < 20; i++) outside += simulateNode(i, 0.0, 3000, 17000UL * i, 12);
  CHECK_EQ(outside, 0);
}

TEST_CASE(reloj_del_nodo_10_por_ciento_lento_o_rapido_se_compensa) {   // Watchdog del Pro Mini: ±10 %
  twentySensors();
  cfg.mode = 10;
  int outside = 0;
  for (int i = 0; i < 20; i++) outside += simulateNode(i, (i % 2 ? 0.10 : -0.10), 3000, 23000UL * i, 15);
  CHECK_EQ(outside, 0);
  CHECK(syncDev[1] > 10);                                       // Estimó el reloj lento (≈ +26/256)
  CHECK(syncDev[0] < -10);
}

TEST_CASE(cuatro_repetidores_ida_y_vuelta_siguen_en_su_turno) {     // ~12 s de retraso por ciclo
  twentySensors();
  cfg.mode = 10;
  int outside = 0;
  for (int i = 0; i < 20; i++) outside += simulateNode(i, 0.05, 12000, 31000UL * i, 12);
  CHECK_EQ(outside, 0);
}

TEST_CASE(periodo_de_60_min_tambien_sincroniza) {
  twentySensors();
  cfg.mode = 60;
  int outside = 0;
  for (int i = 0; i < 20; i++) outside += simulateNode(i, (i % 3 - 1) * 0.08, 5000, 61000UL * i, 8);
  CHECK_EQ(outside, 0);
}

TEST_CASE(en_regimen_frec_es_el_periodo) {
  twentySensors();
  cfg.mode = 10;
  simulateNode(5, 0.0, 3000, 1000, 6);
  CHECK(lastFrec() >= 9 && lastFrec() <= 10);
}

TEST_CASE(nodo_de_campo_con_variacion_aleatoria_sigue_recibiendo_frec_valida) {   // SHT v1.1 anterior: ±20 %
  twentySensors();
  cfg.mode = 10;
  unsigned long t = 5000;
  for (int c = 0; c < 10; c++) {
    advanceTo(t);
    receive(nodeFrame(hdr(3), std::to_string(20 + c), "4.0"));
    int f = lastFrec();
    CHECK(f >= 1 && f <= 20);
    double jitter = 1.0 + ((c * 37) % 41 - 20) / 100.0;
    t = millis() + (unsigned long) (f * 60000.0 * jitter);
  }
  CHECK(syncDev[3] >= -DEV_MAX && syncDev[3] <= DEV_MAX);
}
