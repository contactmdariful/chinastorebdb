<?php

namespace App\Functions;

use App\Support\Seo\Redirects;
use Illuminate\Http\Request;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\Response;

/** Redirect manager (/functions/v1/redirects): list, save and delete. Admin, Super Admin and Manager only. */
final class RedirectsAdmin extends EdgeFunction
{
    public function handle(Request $request, string $subpath): Response
    {
        $user = $request->user();
        $acc = $user?->access();
        if (! $acc || ! $acc->hasRole('super_admin', 'admin', 'manager')) {
            return $this->json(['error' => 'Not allowed'], $user ? 403 : 401);
        }
        if (! $request->isMethod('POST')) {
            return $this->json(['error' => 'Method not allowed'], 405);
        }
        $b = json_decode($request->getContent() ?: '{}', true);
        $b = is_array($b) ? $b : [];
        try {
            return match ((string) ($b['action'] ?? '')) {
                'list' => $this->json(['redirects' => Redirects::all()]),
                'save' => $this->json(Redirects::save((string) ($b['from'] ?? ''), (string) ($b['to'] ?? ''), 'manual', $user->id)),
                'delete' => $this->delete((string) ($b['id'] ?? '')),
                default => $this->json(['error' => 'Invalid action'], 400),
            };
        } catch (InvalidArgumentException $e) {
            return $this->json(['error' => $e->getMessage()], 422);
        }
    }

    private function delete(string $id): Response
    {
        Redirects::delete($id);

        return $this->json(['ok' => true]);
    }
}
