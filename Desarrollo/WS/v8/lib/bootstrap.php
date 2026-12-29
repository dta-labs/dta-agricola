<?php
declare(strict_types=1);

// REQ-191: números en JSON con el mínimo de cifras (12.4, no 12.4000000000000003552713678800500929355621337890625).
// En el servidor serialize_precision alto (todas las cifras del binario) multiplicaba por 4 el tamaño de dataRaw en Firebase.
ini_set('serialize_precision', '-1');
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/Util.php';
require_once __DIR__ . '/HttpClient.php';
require_once __DIR__ . '/FirebaseClient.php';
require_once __DIR__ . '/Request.php';
require_once __DIR__ . '/LocalClock.php';
require_once __DIR__ . '/SystemSettings.php';
require_once __DIR__ . '/FileLogger.php';
require_once __DIR__ . '/AsyncCaller.php';
require_once __DIR__ . '/SensorDataParser.php';
require_once __DIR__ . '/Agronomy.php';
require_once __DIR__ . '/WeatherService.php';
require_once __DIR__ . '/StationCatalog.php';
require_once __DIR__ . '/SensorNetwork.php';
require_once __DIR__ . '/SensorFallback.php';
require_once __DIR__ . '/DayLogAggregator.php';
require_once __DIR__ . '/SensorType.php';
require_once __DIR__ . '/SensorDiscovery.php';
require_once __DIR__ . '/RecordV8.php';
require_once __DIR__ . '/../src/SensorEndpoint.php';
require_once __DIR__ . '/../src/SensorDbUpdater.php';
require_once __DIR__ . '/../src/NeveraDbUpdater.php';
require_once __DIR__ . '/../src/SctDbUpdater.php';
