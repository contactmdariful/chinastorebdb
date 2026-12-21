import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const stage = path.join(process.cwd(), '.lovable/staging/logging-only');
const manifest: Array<{ file: string; removed: number; errors: Array<{ code: string; line: number }> }> = JSON.parse(fs.readFileSync(path.join(stage, 'manifest.json'), 'utf8'));
const parse = (source: string) => ts.createSourceFile('index.ts', source, ts.ScriptTarget.Latest, true);
const consoleCall = (node: ts.Node): node is ts.CallExpression => ts.isCallExpression(node)
  && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText() === 'console';
function eraseLogging(source: string) {
  const tree = parse(source);
  const edits: Array<{ start: number; end: number }> = [];
  function visit(node: ts.Node) {
    if (consoleCall(node)) { edits.push({ start: node.getStart(tree), end: node.end }); return; }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  let result = source;
  for (const edit of edits.sort((a, b) => b.start - a.start)) result = result.slice(0, edit.start) + 'void 0' + result.slice(edit.end);
  return result;
}

describe('logging-only staged edge candidates', () => {
  for (const row of manifest) {
    it(`${row.file} preserves every non-logging source byte and emits only fixed error codes`, () => {
      const original = fs.readFileSync(path.join(stage, 'repository-baselines', row.file), 'utf8');
      const candidate = fs.readFileSync(path.join(stage, 'candidates', row.file), 'utf8');
      expect(eraseLogging(candidate)).toBe(eraseLogging(original));
      const tree = parse(candidate);
      expect((tree as ts.SourceFile & { parseDiagnostics: unknown[] }).parseDiagnostics).toHaveLength(0);
      const seen: string[] = [];
      function visit(node: ts.Node) {
        if (consoleCall(node)) {
          expect(node.expression.getText()).toBe('console.error');
          expect(node.arguments).toHaveLength(1);
          const argument = node.arguments[0];
          if (!argument || !ts.isStringLiteral(argument)) throw new Error('Error diagnostic must be a fixed string');
          expect(argument.text).toMatch(/^[A-Z_]+_E\d{2}$/);
          seen.push(argument.text);
        }
        ts.forEachChild(node, visit);
      }
      visit(tree);
      expect(seen).toEqual(row.errors.map(error => error.code));
    });
  }
  it('deploys exactly the reviewed logging-only candidates', () => {
    // These entrypoints now have separately tested, approved functional releases
    // (sync-courier-status: src/test/courierPollLoopGuard.test.ts; track-order: src/test/trackOrderPrivacy.test.ts;
    // courier-webhook return signals + auth hints: src/test/courierReturnSignal.test.ts, src/test/courierWebhookReturn.test.ts).
    for (const row of manifest.filter(r => !['place-order/index.ts', 'abandoned-checkout/index.ts', 'sync-courier-status/index.ts', 'track-order/index.ts', 'courier-webhook/index.ts'].includes(r.file))) {
      expect(fs.readFileSync(path.join(process.cwd(), 'supabase/functions', row.file), 'utf8'))
        .toBe(fs.readFileSync(path.join(stage, 'candidates', row.file), 'utf8'));
    }
  });
  it('retains all legacy abandoned save, staff cleanup and expiry behavior after adding session capture', () => {
    const current = fs.readFileSync(path.join(process.cwd(), 'supabase/functions/abandoned-checkout/index.ts'), 'utf8');
    const baseline = fs.readFileSync(path.join(stage, 'candidates/abandoned-checkout/index.ts'), 'utf8');
    const marker = '// === ACTION: save ===';
    expect(current.includes(marker)).toBe(true);
    expect(current.slice(current.indexOf(marker))).toBe(baseline.slice(baseline.indexOf(marker)));
  });
  it('does not invent logging changes for the already-silent Meta handlers', () => {
    for (const name of ['meta-capi', 'fb-purchase-event']) {
      expect(manifest.some(row => row.file === `${name}/index.ts`)).toBe(false);
    }
  });
});