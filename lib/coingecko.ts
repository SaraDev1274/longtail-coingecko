// CoinGecko API client for the Token Due-Diligence Agent.
// Two modes, same evidence model:
//  - Pro mode (COINGECKO_API_KEY set): https://pro-api.coingecko.com/api/v3, header x-cg-pro-api-key.
//    This is the Analyst-plan key issued for the Long Tail hackathon (500k calls / 500 RPM until 2026-12-31).
//  - Public mode (no key): CoinGecko public API + GeckoTerminal v2 (CoinGecko's onchain API),
//    so judges can run the agent before/without a key. Onchain calls are normalised to the
//    same shapes the Pro onchain endpoints return.
export type Source = { label: string; url: string };

const PRO = 'https://pro-api.coingecko.com/api/v3';
const PUB = 'https://api.coingecko.com/api/v3';
const GT = 'https://api.geckoterminal.com/api/v2';

export class CoinGeckoClient {
  key: string | null;
  calls: { url: string; status: number; at: string }[] = [];
  constructor(key: string | null) { this.key = key; }
  get pro() { return this.key !== null; }
  async get(base: string, path: string, headers: Record<string, string> = {}): Promise<any> {
    const url = base + path;
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, { headers: { accept: 'application/json', ...headers } });
        this.calls.push({ url, status: res.status, at: new Date().toISOString() });
        if (!res.ok) throw new Error(`CoinGecko ${res.status} for ${path}: ${(await res.text()).slice(0, 200)}`);
        return await res.json();
      } catch (e) { lastErr = e; await new Promise(r => setTimeout(r, 800 * (attempt + 1))); }
    }
    throw lastErr;
  }
  proGet(path: string) { return this.get(PRO, path, { 'x-cg-pro-api-key': this.key! }); }
  pubGet(path: string) { return this.get(PUB, path); }
  gtGet(path: string) { return this.get(GT, path); }

  // --- Solana onchain (network id: solana) ---
  async tokenInfo(address: string) {
    if (this.pro) return this.proGet(`/onchain/networks/solana/tokens/${address}/info`);
    return this.gtGet(`/networks/solana/tokens/${address}/info`);
  }
  async tokenMarket(address: string) {
    if (this.pro) return this.proGet(`/onchain/networks/solana/tokens/${address}?include=top_pools`);
    return this.gtGet(`/networks/solana/tokens/${address}?include=top_pools`);
  }
  async topHolders(address: string) {
    if (this.pro) { try { return await this.proGet(`/onchain/networks/solana/tokens/${address}/top_holders`); } catch { return null; } }
    return null; // Analyst+ endpoint; public mode reports holder concentration as unavailable, never fabricated.
  }
  async poolOhlcv(pool: string, days = 30) {
    if (this.pro) return this.proGet(`/onchain/networks/solana/pools/${pool}/ohlcv/day?aggregate=1&before_timestamp=${Math.floor(Date.now() / 1000)}&limit=${days}`);
    return this.gtGet(`/networks/solana/pools/${pool}/ohlcv/day?aggregate=1&limit=${days}`);
  }
  // --- Coin (aggregated) data ---
  async search(query: string) { return this.pro ? this.proGet(`/search?query=${encodeURIComponent(query)}`) : this.pubGet(`/search?query=${encodeURIComponent(query)}`); }
  async coin(id: string) {
    const p = `/coins/${id}?localization=false&tickers=false&community_data=false&developer_data=false`;
    return this.pro ? this.proGet(p) : this.pubGet(p);
  }
  async marketChart(id: string, days = 30) {
    const p = `/coins/${id}/market_chart?vs_currency=usd&days=${days}`;
    return this.pro ? this.proGet(p) : this.pubGet(p);
  }
  async categoryMarkets(category: string) {
    const p = `/coins/markets?vs_currency=usd&category=${encodeURIComponent(category)}&order=market_cap_desc&per_page=5&page=1&price_change_percentage=24h,7d`;
    return this.pro ? this.proGet(p) : this.pubGet(p);
  }
}
