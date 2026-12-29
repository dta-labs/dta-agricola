#pragma region Configuracion

#define FW_VERSION "v1.261221001"             // v1.aammdd + consecutivo del día; cambiar en cada modificación

// ---------- LoRa (debe coincidir con nodos y gateway) ----------
#define FREQUENCY         915E6               // 433E6 o 915E6, frecuencia del módulo
#define LORA_INIT_RETRIES 5                   // Intentos para inicializar el radio
#define LORA_RETRY_MS     10000UL             // Si el radio no arrancó, se reintenta cada 10 s (sin colgarse)
#define TTL_MAX           5                   // Saltos máximos: el nodo envía TTL 5 y cada repetidor resta 1

// ---------- Tramas ----------
#define FRAME_LEN         64                  // Trama más larga: 63 caracteres + '\0' (igual que el gateway)

// ---------- Inundación controlada (D-R01 … D-R04) ----------
#define SEEN_SIZE         20                  // Firmas de tramas recientes (anti-duplicados)
#define SEEN_MS           30000UL             // Memoria de una trama ya vista: 30 s
#define REFWD_MS          2000UL              // Misma trama con el mismo TTL 2 s después = retransmisión (se reenvía)
#define PENDING_SIZE      3                   // Tramas en espera de reenvío
#define DATA_HOLD_MS      800UL               // Dato: espera la confirmación del gateway antes de reenviar
#define DATA_JITTER_MS    400                 // + espera aleatoria 0–400 ms (evita que dos repetidores choquen)
#define ACK_JITTER_MIN_MS 50                  // Confirmación: se reenvía tras 50–350 ms aleatorios
#define ACK_JITTER_MAX_MS 350

// ---------- Diagnóstico ----------
#define STATS_PERIOD_MS   600000UL            // Resumen de contadores en el monitor cada 10 min
#define RADIO_REFRESH_MS  600000UL            // D-R06: el radio se vuelve a configurar cada 10 min

#pragma endregion Configuracion
