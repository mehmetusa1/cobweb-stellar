// Son seed.mjs calismasinin kontratini canli arayuze baglar (web/config.json).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib.mjs';
const out = JSON.parse(readFileSync(join(ROOT, 'scripts', 'out', 'contract.json'), 'utf8'));
writeFileSync(join(ROOT, 'web', 'config.json'), JSON.stringify(out, null, 2) + '\n');
writeFileSync(join(ROOT, 'contract-id.testnet.txt'), out.contractId + '\n');
console.log('web/config.json ->', out.contractId);
