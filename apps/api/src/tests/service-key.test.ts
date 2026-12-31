import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

// Keep both dotenv search paths away from the developer's local credentials.
const root = mkdtempSync(join(tmpdir(), 'fleetops-config-'));
const cwd = join(root, 'apps', 'api');
mkdirSync(cwd, { recursive: true });
afterAll(() => rmSync(root, { recursive: true, force: true }));

function loadConfig(key?: string) {
  const env = { ...process.env };
  if (key === undefined) delete env.AI_INTERNAL_SERVICE_KEY;
  else env.AI_INTERNAL_SERVICE_KEY = key;
  const loader = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;
  const config = fileURLToPath(new URL('../config/env.ts', import.meta.url));
  return spawnSync(process.execPath, ['--import', loader, config], {
    cwd, env, encoding: 'utf8', timeout: 5000,
  });
}

describe('API service key at startup', () => {
  it.each([undefined, '', ' \t '])('rejects a missing or blank key (%j)', (key) => {
    const result = loadConfig(key);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('Set AI_INTERNAL_SERVICE_KEY to a non-empty value');
  });

  it('accepts a generated key without logging it', () => {
    const key = randomBytes(32).toString('hex');
    const result = loadConfig(key);
    expect(result.status).toBe(0);
    expect((result.stdout + result.stderr).includes(key)).toBe(false);
  });
});
