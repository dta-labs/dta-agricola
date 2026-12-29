<?php
declare(strict_types=1);
// REQ-191: números en JSON con el mínimo de cifras (12.4, no 12.4000000000000003552713678800500929355621337890625).
// En el servidor serialize_precision alto (todas las cifras del binario) multiplicaba por 4 el tamaño de dataRaw en Firebase.
ini_set('serialize_precision', '-1');
require_once __DIR__ . '/../config.php';
require_once __DIR__ . '/Http.php';
require_once __DIR__ . '/Cache.php';
require_once __DIR__ . '/Util.php';
foreach (['Unifrut', 'Jcas', 'Sih', 'Noaa', 'Meteostat', 'Synoptic'] as $f) require_once __DIR__ . "/../fuentes/$f.php";
require_once __DIR__ . '/Meteo.php';
