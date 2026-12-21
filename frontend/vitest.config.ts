import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // These read the source text of Supabase Edge Functions / SQL migrations, which do not exist
    // in the self-hosted build (the functions are rewritten in Laravel — see docs/TODO.md, phase 4,
    // where each one is re-checked as a PHP test).
    exclude: [
      "**/node_modules/**",
      "src/lib/metaCompatiblePatch.test.ts",
      "src/test/courierPhase3B.test.ts",
      "src/test/courierPollLoopGuard.test.ts",
      "src/test/courierWebhookPhase3A.test.ts",
      "src/test/courierWebhookReturn.test.ts",
      "src/test/edgeLoggingOnly.test.ts",
      "src/test/lifecycle3c.test.ts",
      "src/test/steadfastWebhookToken.test.ts",
      "src/test/storefrontBoot.test.ts",
      "src/test/trackOrderPrivacy.test.ts",
    ],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
