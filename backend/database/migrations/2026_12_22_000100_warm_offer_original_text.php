<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Pages made from the "Warm Offer" template got reworded copy; the owner wants the text of his own design.
 * Only a text that still equals the template's old wording is replaced, so anything edited in the admin,
 * and every photo and video, stays as it is. The earlier version remains in the page's History.
 */
return new class extends Migration
{
    private const TEXT = [
        'কেন নিবেন এই বেল্ট সিস্টেম প্রিমিয়াম?' => 'কেন নিবেন এই বেল্ট সিস্টেম প্রিমিয়াম কন*ডম?',
        'বেল্ট সিস্টেম প্রিমিয়াম' => 'বেল্ট সিস্টেম প্রিমিয়াম কন*ডম',
        'জাদুর মতো কাজ করে! এখনই ট্রাই করুন — বেল্ট সিস্টেম প্রিমিয়াম' => 'জাদুর মতো কাজ করে! এখনই ট্রাই করুন — বেল্ট সিস্টেম প্রিমিয়াম কন*ডম',
        'সহবাস চলবে একটানা ৩০ থেকে ৪০ মিনিট!' => 'সহ*বাস চলবে একটানা ৩০ থেকে ৪০ মিনিট!',
        'এটি পরলে দৈর্ঘ্যে ৫ থেকে ৭ ইঞ্চি এবং মোটা পাবেন। এটা আপনার মিলনের সময় ৩০–৪০ মিনিট পর্যন্ত বাড়িয়ে দিতে পারে।' => 'এই কন*ডমটি ব্যবহার করলে আপনার ছোট পুরু*ষা*ঙ্গ লম্বা হবে ৫ থেকে ৭ ইঞ্চি এবং মোটা হবে। এটা আপনার মি*ল*নের সময় ৩০-৪০ মিনিট পর্যন্ত বাড়িয়ে দিতে পারে।',
        'এটি কনডম নয়: গর্ভধারণ বা যৌনরোগ থেকে সুরক্ষা দেয় না। স্থায়ীভাবে আকার বাড়ায় না।' => 'এটি গর্ভনিরোধ বা যৌনরোগ থেকে সুরক্ষা দেয় না।',
        'যাদের গোপনাঙ্গ ছোট ও চিকন, ইনস্ট্যান্ট মোটা ও লম্বা করতে চান, বাজারে অনেক মেডিসিন সেবন করে কোনো ফলাফল পাচ্ছেন না — তাদের জন্য ভালো কার্যকরী তাৎক্ষণিক সমাধান আমাদের এই বেল্ট সিস্টেম প্রিমিয়াম।' => 'যাদের গোপ*নাঙ্গ ছোট ও চিকন। ইনস্ট্যান্ট মোটা ও লম্বা করতে চান, বাজারে অনেক মেডি*সিন সেবন করে কোন ফলাফল পাচ্ছেন না — তাদের জন্য ভালো কার্যকরী তাৎক্ষণিক সমাধান আমাদের এই বেল্ট সিস্টেম প্রিমিয়াম কন*ডম।',
        '৫, ৬ ও ৭ ইঞ্চি সাইজে পাওয়া যায়, পুরুত্ব ৬ মিলিমিটার।' => 'এটির পু*রত্ব মোটা ৬ মিলিমিটার এবং ৭ ইঞ্চি লম্বা।',
        'এটি ৭০০–৮০০ বার বা ৩–৪ বছর ব্যবহার করা যায়।' => 'এই ক*ন*ড*ম টি ৭০০-৮০০ বার বা ৩-৪ বছর ব্যবহার করা যায়।',
        'এটি ব্যবহার করলে আপনার মিলনের স্থায়িত্ব ৩০–৪০ মিনিট পর্যন্ত বাড়িয়ে দিতে পারে।' => 'এই ক*ন*ড*ম টি ব্যবহার করলে আপনার মিলনের স্থায়িত্ব ৩০-৪০ মিনিট পর্যন্ত বাড়িয়ে দিতে পারে।',
        'এর সামনের দিকে ১ ইঞ্চি ভরাট করা আছে, যা পরলে দেখতে বড় লাগে।' => 'এই ক*ন*ড*মটির সামনের দিকে ১ ইঞ্চি ভরাট করা আছে। যেটা আপনার পুরু*ষাঙ্গ কে বড় দেখাতে সাহায্য করবে।',
        'সব সাইজের পুরুষাঙ্গে ব্যবহার করা যাবে। এটি সিলিকন রাবারের তৈরি — যত টানবেন তত লম্বা হবে।' => 'এই ক*ন*ড*মটি সব সাইজের পুরুযাঙ্গে ব্যবহার করা যাবে। এটি সিলিকন রাবারের তৈরি — যত টানবেন তত লম্বা হবে।',
        'আপনার পুরুষাঙ্গ ছোট হলেও ব্যবহার করতে পারবেন, কারণ এটি চেপে ধরে থাকবে।' => 'আপনার পুরু*ষাঙ্গ ছোট হলেও এটি ব্যবহার করতে পারবেন, কারণ এটি আপনার পুরু*ষা*ঙ্গের সঙ্গে চেপে ধরে থাকবে।',
        'অরিজিনাল থাইল্যান্ডের TPE সিলিকনের তৈরি পণ্য।' => 'ওরিজিনাল থাইল্যান্ডের TPE সিলিকনের তৈরি পণ্য এটি।',
    ];

    private const OLD_FOOTER = '© চায়না স্টোর বিডি · সর্বস্বত্ব সংরক্ষিত';

    public function up(): void
    {
        foreach (DB::table('landing_pages')->where('template_key', 'warm-offer')->get(['id', 'content']) as $page) {
            $content = json_decode((string) $page->content);
            if (! is_object($content)) {
                continue;
            }
            $new = json_encode($this->walk($content), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
            DB::table('landing_pages')->where('id', $page->id)->update(['content' => $new]);
        }
    }

    public function down(): void {}

    private function walk(mixed $v): mixed
    {
        if (is_string($v)) {
            return self::TEXT[$v] ?? $v;
        }
        if (is_array($v)) {
            return array_map(fn ($x) => $this->walk($x), $v);
        }
        if (is_object($v)) {
            // The copyright line was not in the design.
            if (($v->type ?? null) === 'text' && ($v->props->text ?? null) === self::OLD_FOOTER) {
                $v->type = 'spacer';
                $v->props = (object) ['h' => 40];

                return $v;
            }
            foreach (get_object_vars($v) as $k => $x) {
                // Section names (editor labels) are not page text.
                if ($k !== 'name') {
                    $v->{$k} = $this->walk($x);
                }
            }
        }

        return $v;
    }
};
