<?php

namespace App\Console\Commands;

use App\Support\Backup\Backup;
use Illuminate\Console\Command;

class RestoreBackupCommand extends Command
{
    protected $signature = 'zabely:restore-backup {file : name of a file in storage/app/backups} {--force : really replace the data}';

    protected $description = 'Restore a database backup (drops and recreates every table in the file). Use only when data is lost.';

    public function handle(): int
    {
        $path = Backup::path((string) $this->argument('file'));
        if (! $path || ! str_starts_with((string) $this->argument('file'), 'db-')) {
            $this->error('No such database backup in storage/app/backups');

            return self::FAILURE;
        }
        $check = Backup::verify($path);
        $this->line('Check: '.json_encode($check));
        if (! $check['ok']) {
            return self::FAILURE;
        }
        if (! $this->option('force')) {
            $this->warn('Dry run only. Add --force to replace the current data with this backup.');

            return self::SUCCESS;
        }
        $this->line(json_encode(Backup::restore($path)));

        return self::SUCCESS;
    }
}
