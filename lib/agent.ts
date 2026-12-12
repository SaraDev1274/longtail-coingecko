// Token Due-Diligence Agent (NEW for Long Tail, built from 2026-12-09).
// Input: a Solana token address (base58, 32-44 chars) or a ticker/name resolved via CoinGecko /search
// to its Solana address. Output: a short evidence-linked memo (Markdown + JSON).
// Every number in the memo comes from a CoinGecko API call recorded in `sources`.
// Scores/labels computed here are the agent's own, not CoinGecko fields.
import { CoinGeckoClient, type Source } from './coingecko.ts';

const SOL_ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
export interface Memo {
  token: { name: string; symbol: string; address: string | null; coingecko_id: string | null };
  verdict: 'WATCH' | 'CAUTION' | 'AVOID' | 'INSUFFICIENT DATA';
  risk_flags: string[];
  positives: string[];
  metrics: Record<string, unknown>;
  sources: Source[];
  generated_at: string;
  mode: string;
}

const n = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number(v));
const pct = (a: number, b: number) => (b > 0 ? (a / b) * 100 : null);

export async function diligence(input: string, cg: CoinGeckoClient): Promise<Memo> {
  const sources: Source[] = [];
  const src = (label: string, url: string) => sources.push({ label, url });
  let address: string | null = SOL_ADDR.test(input.trim()) ? input.trim() : null;
  let coinId: string | null = null;

  if (!address) {
    const s = await cg.search(input);
    src('CoinGecko /search', `https://www.coingecko.com/en/search?query=${encodeURIComponent(input)}`);
    const coin = (s.coins ?? [])[0];
    if (!coin) return emptyMemo(input, cg, sources, 'No CoinGecko match for the query.');
    coinId = coin.id;
    const c = await cg.coin(coinId);
    address = c.platforms?.solana || null;
    if (!address) return emptyMemo(input, cg, sources, 'Matched coin has no Solana address on CoinGecko.');
  }

  const info = await cg.tokenInfo(address!);
  src('Onchain token info (Solana)', `https://www.geckoterminal.com/solana/tokens/${address}`);
  const ia = info?.data?.attributes ?? {};
  const market = await cg.tokenMarket(address!);
  const ma = market?.data?.attributes ?? {};
  coinId = coinId ?? ia.coingecko_coin_id ?? ma.coingecko_coin_id ?? null;

  const holders = await cg.topHolders(address!);
  // GeckoTerminal info carries holder distribution directly; Pro top_holders is the Analyst path.
  let top10Pct: number | null = n(ia.holders?.distribution_percentage?.top_10);
  const holderList = holders?.data ?? holders?.attributes?.holders ?? null;
  if (Array.isArray(holderList) && holderList.length) {
    const total = holderList.reduce((a: number, h: any) => a + (n(h.attributes?.amount ?? h.amount) ?? 0), 0);
    const top10 = holderList.slice(0, 10).reduce((a: number, h: any) => a + (n(h.attributes?.amount ?? h.amount) ?? 0), 0);
    // top_holders amounts are absolute; normalise against total supply when available.
    const supply = n(ma.normalized_total_supply);
    top10Pct = supply ? pct(top10, supply) : (total ? pct(top10, total) : null);
    src('Top holders (Analyst)', `https://docs.coingecko.com/reference/token-top-holders`);
  }

  // Price history from the top Solana pool's daily OHLCV.
  let change30d: number | null = null; let poolAddr: string | null = null;
  const pools = market?.included ?? [];
  const topPool = pools.find((p: any) => p.type === 'pool');
  if (topPool?.attributes?.address) {
    poolAddr = topPool.attributes.address;
    try {
      const o = await cg.poolOhlcv(poolAddr, 30);
      const list = o?.data?.attributes?.ohlcv_list ?? [];
      if (list.length > 1) change30d = pct(list[0][4] - list[list.length - 1][4], list[list.length - 1][4]);
      src('Pool OHLCV 30d (Solana)', `https://www.geckoterminal.com/solana/pools/${poolAddr}`);
    } catch { /* history is best-effort; absence is reported, not invented */ }
  }

  // Same-category comparison (first CoinGecko category of the coin).
  let peers: { id: string; symbol: string; market_cap: number | null; change_7d: number | null }[] = [];
  let category: string | null = null;
  if (coinId) {
    try {
      const c = await cg.coin(coinId);
      category = c.categories?.find((x: string) => x) ?? null;
      src('CoinGecko coin page', `https://www.coingecko.com/en/coins/${coinId}`);
      if (category) {
        const slug = category.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        try {
          const mk = await cg.categoryMarkets(slug);
          peers = (mk ?? []).map((m: any) => ({ id: m.id, symbol: m.symbol?.toUpperCase(), market_cap: n(m.market_cap), change_7d: n(m.price_change_percentage_7d_in_currency) }));
          if (peers.length) src('Category peers /coins/markets', `https://www.coingecko.com/en/categories/${slug}`);
        } catch { peers = []; }
      }
    } catch { /* coin page optional when onchain data exists */ }
  }

  const price = n(ma.price_usd); const fdv = n(ma.fdv_usd); const mcap = n(ma.market_cap_usd);
  const vol24 = n(ma.volume_usd?.h24); const liquidity = n(ma.total_reserve_in_usd);
  const gtScore = n(ia.gt_score);
  const flags: string[] = []; const positives: string[] = [];
  // Pro returns an address or null; GeckoTerminal returns "yes"/"no". Normalise both.
  const authOn = (v: unknown) => !(v === null || v === undefined || v === '' || v === false || v === 'no' || v === 'No');
  if (authOn(ia.mint_authority)) flags.push(`Mint authority is still set (${ia.mint_authority}) — supply can be increased.`);
  else if (ia.mint_authority !== undefined) positives.push('Mint authority is off/null on CoinGecko token info.');
  if (authOn(ia.freeze_authority)) flags.push(`Freeze authority is set (${ia.freeze_authority}) — transfers can be frozen.`);
  else if (ia.freeze_authority !== undefined) positives.push('Freeze authority is off/null on CoinGecko token info.');
  if (top10Pct !== null && top10Pct > 50) flags.push(`Holder concentration: top 10 hold ${top10Pct.toFixed(1)}% of supply.`);
  if (top10Pct !== null && top10Pct <= 25) positives.push(`Holder distribution: top 10 hold only ${top10Pct.toFixed(1)}% of supply.`);
  if (liquidity !== null && liquidity < 50_000) flags.push(`Thin onchain liquidity: $${Math.round(liquidity).toLocaleString()} total reserve across tracked pools.`);
  if (liquidity !== null && liquidity >= 1_000_000) positives.push(`Deep onchain liquidity: $${Math.round(liquidity).toLocaleString()} total reserve.`);
  if (gtScore !== null && gtScore < 40) flags.push(`Low GT Score: ${gtScore}/100.`);
  if (gtScore !== null && gtScore >= 70) positives.push(`Strong GT Score: ${gtScore}/100.`);
  if (change30d !== null && change30d < -50) flags.push(`Price down ${Math.abs(change30d).toFixed(1)}% over the top pool's last 30 daily candles.`);

  const verdict: Memo['verdict'] = !price && !fdv ? 'INSUFFICIENT DATA' : flags.some(f => f.includes('Mint authority') || f.includes('Freeze authority')) || (top10Pct ?? 0) > 60 ? 'AVOID' : flags.length >= 2 ? 'CAUTION' : 'WATCH';
  return {
    token: { name: ia.name ?? ma.name ?? input, symbol: (ia.symbol ?? ma.symbol ?? '').toUpperCase(), address, coingecko_id: coinId },
    verdict, risk_flags: flags, positives,
    metrics: { price_usd: price, market_cap_usd: mcap, fdv_usd: fdv, volume_24h_usd: vol24, total_reserve_in_usd: liquidity, liquidity_to_fdv_pct: fdv && liquidity ? pct(liquidity, fdv) : null, top10_holder_pct: top10Pct, gt_score: gtScore, pool_30d_change_pct: change30d, top_pool: poolAddr, category, peers },
    sources, generated_at: new Date().toISOString(), mode: cg.pro ? 'pro (Analyst)' : 'public (CoinGecko + GeckoTerminal)',
  };
}
function emptyMemo(input: string, cg: CoinGeckoClient, sources: Source[], why: string): Memo {
  return { token: { name: input, symbol: '', address: null, coingecko_id: null }, verdict: 'INSUFFICIENT DATA', risk_flags: [why], positives: [], metrics: {}, sources, generated_at: new Date().toISOString(), mode: cg.pro ? 'pro (Analyst)' : 'public' };
}
export function memoMarkdown(m: Memo): string {
  const f = (v: unknown) => (v === null || v === undefined ? 'n/a' : typeof v === 'number' ? (Math.abs(v) < 0.01 && v !== 0 ? v.toExponential(2) : v.toLocaleString('en-US', { maximumFractionDigits: 4 })) : String(v));
  const lines = [
    `# Due-diligence memo: ${m.token.name} (${m.token.symbol})`, '',
    `Verdict (agent's own label, not a CoinGecko field): **${m.verdict}**`, '',
    `Solana address: \`${m.token.address ?? 'n/a'}\` · CoinGecko ID: ${m.token.coingecko_id ?? 'n/a'} · Mode: ${m.mode} · ${m.generated_at}`, '',
    '## Metrics (CoinGecko API)', '',
    `- Price: $${f(m.metrics.price_usd)} · Market cap: $${f(m.metrics.market_cap_usd)} · FDV: $${f(m.metrics.fdv_usd)}`,
    `- 24h volume: $${f(m.metrics.volume_24h_usd)} · Onchain reserve (liquidity): $${f(m.metrics.total_reserve_in_usd)} (${f(m.metrics.liquidity_to_fdv_pct)}% of FDV)`,
    `- Top-10 holder share: ${f(m.metrics.top10_holder_pct)}% · GT Score: ${f(m.metrics.gt_score)}/100 · Top-pool 30d change: ${f(m.metrics.pool_30d_change_pct)}%`,
    `- Category: ${m.metrics.category ?? 'n/a'}`, '',
    '## Risk flags', ...(m.risk_flags.length ? m.risk_flags.map(x => `- ⚠️ ${x}`) : ['- None triggered by the checked rules.']), '',
    '## Positives', ...(m.positives.length ? m.positives.map(x => `- ✅ ${x}`) : ['- None recorded.']), '',
    '## Category peers', ...(((m.metrics.peers as any[]) ?? []).map(p => `- ${p.symbol} — mcap $${f(p.market_cap)}, 7d ${f(p.change_7d)}%`)), '',
    '## Evidence', ...m.sources.map(s => `- [${s.label}](${s.url})`), '',
    'Data: CoinGecko API. This memo is research assistance, not financial advice.',
  ];
  return lines.join('\n') + '\n';
}
