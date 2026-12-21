<?php

namespace App\Support\Payments;

/** A provider refused or could not be reached. The message is safe to show to staff, never contains a secret. */
final class GatewayError extends \RuntimeException
{
}
