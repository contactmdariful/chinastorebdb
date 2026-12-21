<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\Rest\RestError;
use App\Support\Rpc\Functions;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** POST /rest/v1/rpc/{fn} — supabase.rpc(fn, args). Same JSON results and error shapes as PostgREST. */
class RpcController extends Controller
{
    public function handle(Request $request, string $fn): Response
    {
        if (! in_array($fn, Functions::NAMES, true)) {
            return response()->json(['code' => 'PGRST202', 'details' => null, 'hint' => null,
                'message' => "Could not find the function public.$fn in the schema cache"], 404);
        }
        $args = $request->isMethod('GET') ? $request->query() : $request->json()->all();
        try {
            $result = (new Functions($request->user()))->{$fn}(is_array($args) ? $args : []);
        } catch (RestError $e) {
            return response()->json($e->body(), $e->status);
        }
        if (str_contains((string) $request->header('Accept'), 'application/vnd.pgrst.object+json') && is_array($result) && array_is_list($result)) {
            if (count($result) !== 1) {
                return response()->json(['code' => 'PGRST116', 'details' => 'The result contains '.count($result).' rows', 'hint' => null,
                    'message' => 'JSON object requested, multiple (or no) rows returned'], 406);
            }
            $result = $result[0];
        }

        // response()->json(null) would send "{}"; PostgREST sends the literal JSON null.
        return response(json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION), 200,
            ['Content-Type' => 'application/json; charset=utf-8']);
    }
}
