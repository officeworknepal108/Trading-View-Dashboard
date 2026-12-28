/** Isolated server-test feed. No network requests or broker accounts are used. */
export function countertrendFeedPreload(direction: 'bullish' | 'bearish' = 'bullish'): string {
  const provider = `
    export async function fetchTradingViewCandles(options = {}) {
      const seconds = {M1:60,M5:300,M15:900,M30:1800,H1:3600,H4:14400,D:86400}[options.granularity] || 900;
      const prices = [100,102,104,103,102,105,107,106,105,108,110,109,108,111,113,112,111,114
        ${direction === 'bearish' ? ',113,112,109,107,110,108,105,103,106,104,101' : ''}];
      const end = Math.floor(Date.now()/1000/seconds)*seconds;
      return prices.map((close,i) => {
        const open = prices[Math.max(0,i-1)];
        return {time:end-(prices.length-i)*seconds,open,close,high:Math.max(open,close)+.2,
          low:Math.min(open,close)-.2,volume:1000,complete:true};
      });
    }
  `;
  const moduleUrl = `data:text/javascript,${encodeURIComponent(provider)}`;
  return `data:text/javascript,${encodeURIComponent(`
    import {registerHooks} from 'node:module';
    registerHooks({resolve(specifier,context,next) {
      return specifier.includes('tradingViewDatafeed')
        ? {url:${JSON.stringify(moduleUrl)},shortCircuit:true} : next(specifier,context);
    }});
    const originalFetch=globalThis.fetch;
    globalThis.fetch=(input,init)=> {
      const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;
      return url==='https://nfs.faireconomy.media/ff_calendar_thisweek.json'
        ? Promise.resolve(new Response(JSON.stringify([{country:'USD',impact:'Low',date:'2026-01-01T00:00:00Z'}]),
          {status:200,headers:{'Content-Type':'application/json'}}))
        : originalFetch(input,init);
    };
  `)}`;
}
