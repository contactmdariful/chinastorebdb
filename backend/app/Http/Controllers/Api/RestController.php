<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\Rest\Policy;
use App\Support\Rest\QueryRunner;
use App\Support\Rest\RestError;
use App\Support\Rest\RestRequest;
use App\Support\Rest\Writer;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

/**
 * /rest/v1/{table} — PostgREST-compatible data API for supabase-js (see docs/SUPABASE-COMPAT-API.md).
 */
class RestController extends Controller
{
    public function handle(Request $request, string $table): Response
    {
        try {
            return $this->dispatch($request, $table);
        } catch (RestError $e) {
            return response()->json($e->body(), $e->status);
        } catch (\Illuminate\Database\QueryException $e) {
            return $this->dbError($e);
        }
    }

    private function dispatch(Request $request, string $table): Response
    {
        $policy = new Policy($request->user()?->access());
        Policy::rules()[$table] ?? throw new RestError(404, '42P01', "relation \"public.$table\" does not exist");
        $req = RestRequest::fromQueryString((string) $request->server('QUERY_STRING', ''));
        $prefer = $this->prefer($request);
        $single = str_contains((string) $request->header('Accept'), 'application/vnd.pgrst.object+json');
        $select = RestRequest::parseSelect($req->select);
        $runner = new QueryRunner($policy, $req);
        $withCount = ($prefer['count'] ?? null) !== null;

        if (in_array($request->method(), ['GET', 'HEAD'], true)) {
            $result = $runner->read($table, $select, $withCount);

            return $this->rows($request, $result['rows'], $result['total'], $single, 200, $req);
        }

        $writer = new Writer($policy, $req, $runner);
        $representation = ($prefer['return'] ?? 'minimal') === 'representation';

        return DB::transaction(function () use ($request, $table, $writer, $runner, $select, $representation, $single, $prefer, $req, $withCount, $policy) {
            switch ($request->method()) {
                case 'POST':
                    $body = $request->json()->all();
                    $rows = array_is_list($body) ? $body : [$body];
                    $ids = $writer->insert($table, $rows, $prefer['resolution'] ?? null);
                    $status = 201;
                    break;
                case 'PATCH':
                    $ids = $writer->update($table, $request->json()->all());
                    $status = 200;
                    break;
                case 'DELETE':
                    $deleted = $writer->delete($table);
                    if (! $representation) {
                        return response()->noContent();
                    }
                    $out = $this->projectDeleted($table, $deleted, $select, $policy);

                    return $this->rows($request, $out, $withCount ? count($out) : null, $single, 200, $req);
                default:
                    throw new RestError(405, 'PGRST117', 'Unsupported HTTP method');
            }
            if (! $representation) {
                return $request->method() === 'POST' ? response('', 201) : response()->noContent();
            }
            $result = $runner->read($table, $select, false, $ids);

            return $this->rows($request, $result['rows'], $withCount ? count($ids) : null, $single, $status, $req);
        });
    }

    /** Deleted rows can no longer be re-read: project the selected columns, never hidden or generated ones. */
    private function projectDeleted(string $table, array $rows, array $select, Policy $policy): array
    {
        $hidden = $policy->hidden($table);
        $cols = [];
        if ($select['star']) {
            foreach (\App\Support\Rest\TableMeta::columns($table) as $c => $m) {
                if (! $m['generated'] && ! in_array($c, $hidden, true)) {
                    $cols[$c] = $c;
                }
            }
        }
        foreach ($select['columns'] as [$out, $col]) {
            if (in_array($col, $hidden, true) || ! \App\Support\Rest\TableMeta::has($table, $col)) {
                throw RestError::permission($table, $policy->signedIn());
            }
            $cols[$out] = $col;
        }

        return array_map(function ($r) use ($table, $cols) {
            $o = [];
            foreach ($cols as $out => $col) {
                $o[$out] = \App\Support\Rest\Values::out($table, $col, $r[$col] ?? null);
            }

            return $o;
        }, $rows);
    }

    private function rows(Request $request, array $rows, ?int $total, bool $single, int $status, RestRequest $req): Response
    {
        if ($single) {
            if (count($rows) !== 1) {
                throw new RestError(406, 'PGRST116', 'JSON object requested, multiple (or no) rows returned',
                    'The result contains '.count($rows).' rows');
            }
            $body = $rows[0];
        } else {
            $body = $rows;
        }
        $offset = $req->offset[''] ?? 0;
        $n = count($rows);
        $range = ($n === 0 ? '*' : $offset.'-'.($offset + $n - 1)).'/'.($total ?? '*');
        $headers = ['Content-Range' => $range];
        if ($request->isMethod('HEAD')) {
            return response('', $status, $headers + ['Content-Type' => 'application/json']);
        }

        return response()->json($body, $status, $headers, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
    }

    /** Prefer: return=representation, count=exact, resolution=merge-duplicates, missing=default */
    private function prefer(Request $request): array
    {
        $out = [];
        foreach ($request->headers->all('prefer') as $line) {
            foreach (explode(',', $line) as $part) {
                [$k, $v] = array_pad(explode('=', trim($part), 2), 2, null);
                if ($k === 'resolution') {
                    $v = str_starts_with((string) $v, 'ignore') ? 'ignore' : 'merge';
                }
                if ($k !== '') {
                    $out[$k] = $v;
                }
            }
        }

        return $out;
    }

    private function dbError(\Illuminate\Database\QueryException $e): Response
    {
        $mysql = (int) ($e->errorInfo[1] ?? 0);
        [$status, $code, $msg] = match ($mysql) {
            1062 => [409, '23505', 'duplicate key value violates unique constraint'],
            1451 => [409, '23503', 'update or delete on table violates foreign key constraint'],
            1452 => [409, '23503', 'insert or update on table violates foreign key constraint'],
            1048, 1364 => [400, '23502', 'null value in column violates not-null constraint'],
            1406 => [400, '22001', 'value too long for type character varying'],
            1366, 1292, 1265 => [400, '22P02', 'invalid input syntax'],
            default => [500, 'XX000', 'database error'],
        };
        report($e);

        return response()->json(['code' => $code, 'details' => null, 'hint' => null, 'message' => $msg], $status);
    }
}
