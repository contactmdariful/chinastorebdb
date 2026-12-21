<?php

namespace App\Support\Orders;

/** A Postgres RAISE EXCEPTION inside an order function: the message is shown to the customer. */
final class OrderRejected extends \RuntimeException {}
