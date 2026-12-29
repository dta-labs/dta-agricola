<?php
declare(strict_types=1);
require_once __DIR__ . '/lib/bootstrap.php';

// REQ-170: sistemas de tipo "SCT" (corriente de 2 fases)
try {
    $req = new Request();
    $id = $req->requireSystemId();
    (new SctDbUpdater($id, $req, new FirebaseClient()))->process();
} catch (Throwable $e) {
    error_log('updateSctDB.php: ' . $e->getMessage());
    http_response_code(500);
    echo 'Error: ' . $e->getMessage();
}
