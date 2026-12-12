// Token Due-Diligence Agent — entry point (Node 22+, no dependencies).
// Usage: node main.ts <solana-address-or-ticker> [--out DIR]
// Env: COINGECKO_API_KEY (Analyst Pro key) — optional; without it the agent uses
// the CoinGecko public API + GeckoTerminal and says so in the memo.
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CoinGeckoClient } from './lib/coingecko.ts';
import { diligence, memoMarkdown } from './lib/agent.ts';

const input = process.argv[2];
if (!input) { console.error('usage: node main.ts <solana-address-or-ticker> [--out DIR]'); process.exit(2); }
const outIdx = process.argv.indexOf('--out');
const outDir = outIdx >= 0 ? process.argv[outIdx + 1]! : 'out';
let key: string | null = process.env.COINGECKO_API_KEY ?? null;
if (!key && existsSync('.coingecko_api_key')) key = readFileSync('.coingecko_api_key', 'utf8').trim() || null;

const cg = new CoinGeckoClient(key);
const memo = await diligence(input, cg);
mkdirSync(outDir, { recursive: true });
mkdirSync('evidence', { recursive: true });
writeFileSync(join(outDir, 'memo.json'), JSON.stringify(memo, null, 2) + '\n');
writeFileSync(join(outDir, 'memo.md'), memoMarkdown(memo));
writeFileSync('evidence/api-calls.json', JSON.stringify(cg.calls, null, 2) + '\n');
console.log(memoMarkdown(memo));
console.log(`wrote ${join(outDir, 'memo.md')} and memo.json (${cg.calls.length} CoinGecko calls, mode=${memo.mode})`);
