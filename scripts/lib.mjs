// Ortak yardimcilar: stellar CLI'yi cagirir. Gizli anahtar okumaz, yazdirmaz.
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const NETWORK = 'testnet';
export const NATIVE_SAC = 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC';

export function stellar(args, { quiet = false } = {}) {
  try {
    return execFileSync('stellar', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', quiet ? 'ignore' : 'pipe'], shell: process.platform === 'win32' }).trim();
  } catch (e) {
    const msg = String(e.stderr || e.message).split('\n').filter(Boolean).slice(-3).join(' | ');
    throw new Error('stellar ' + args.slice(0, 4).join(' ') + ' ... basarisiz: ' + msg);
  }
}

export const address = (identity) => stellar(['keys', 'address', identity]);

/** Kimlik yoksa uretir ve Friendbot ile (ucretsiz) fonlar. */
export function ensureIdentity(name) {
  try { return address(name); } catch {
    stellar(['keys', 'generate', name, '--network', NETWORK, '--fund']);
    return address(name);
  }
}

export function invoke(contractId, source, fn, params = {}, { send = true } = {}) {
  const args = ['contract', 'invoke', '--id', contractId, '--source', source, '--network', NETWORK];
  if (!send) args.push('--send', 'no');
  args.push('--', fn);
  for (const [k, v] of Object.entries(params)) args.push('--' + k, String(v));
  const out = stellar(args);
  try { return JSON.parse(out); } catch { return out; }
}

export function configuredContract() {
  const p = join(ROOT, 'web', 'config.json');
  if (!existsSync(p)) throw new Error('web/config.json yok; once seed.mjs --apply calistir.');
  return JSON.parse(readFileSync(p, 'utf8'));
}
