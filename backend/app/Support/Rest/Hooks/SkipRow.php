<?php

namespace App\Support\Rest\Hooks;

/** Thrown by a beforeInsert hook to drop the row, like a Postgres BEFORE trigger returning NULL. */
class SkipRow extends \RuntimeException {}
