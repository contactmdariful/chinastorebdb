<?php

namespace App\Console\Commands;

use App\Support\Backup\Backup;
use Illuminate\Console\Command;

class BackupCommand extends Command
{
    protected $signature = 'zabely:backup {--uploads : also zip the uploads}';

    protected $description = 'Back up the database (and optionally the uploads) into storage/app/backups';

    public function handle(): int
    {
        $r = Backup::run('manual', (bool) $this->option('uploads'));
        $this->line(json_encode($r));

        return ($r['ok'] ?? false) ? self::SUCCESS : self::FAILURE;
    }
}
