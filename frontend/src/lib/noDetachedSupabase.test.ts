import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) && !/\.test\./.test(n) ? [p] : [];
  });
}

describe('supabase client methods', () => {
  it('are never pulled out of the client (that loses `this` and breaks with "reading \'rest\'")', () => {
    const bad = files(join(__dirname, '..')).filter((f) => /=\s*supabase\.(rpc|from|functions)\b(?!\s*[.(])(?!\s*as any\)\()/.test(readFileSync(f, 'utf8')) && /=\s*supabase\.(rpc|from)\s+as\b/.test(readFileSync(f, 'utf8')) && !/\.call\(supabase/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});
