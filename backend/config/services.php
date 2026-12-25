<?php

return [

    // Signing secret for login tokens (JWT HS256). Defaults to a value derived from APP_KEY.
    'gotrue' => [
        'jwt_secret' => env('JWT_SECRET'),
    ],

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Resend, Postmark, AWS, and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    // Behind Cloudflare: take the visitor IP from CF-Connecting-IP (order IP blocking, fraud checks).
    'trust_cloudflare' => (bool) env('TRUST_CLOUDFLARE', false),
    'meta_capi_queue' => (bool) env('META_CAPI_QUEUE', false),
    'supabase_url' => env('SUPABASE_URL'),
    // UTC time of the final copy at switch-over: orders the old site takes after it are copied here (3 days)
    'catchup_since' => env('CATCHUP_SINCE'),

    // WhatsApp connector: private data folder (session + token) and an optional Node.js binary path
    'whatsapp' => ['dir' => env('WHATSAPP_DIR'), 'node' => env('WHATSAPP_NODE')],

];
