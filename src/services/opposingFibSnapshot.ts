import { analyzeMarketStructure, DISABLED_HIGHER_TIMEFRAME_CONFIRMATION, type StructureCandle } from './marketStructure';
import { buildAlternatingSwingFibs, buildOneHourSwingFibs } from './swingFib';
import { applySwingFibConfluence, applyPostChochH1SwingFibConfluence } from './swingFibConfluence';
import { buildDayFibs, selectDayFibForTime } from './dayFib';
import { applyDayFibConfluence } from './dayFibConfluence';
import { GoldOpposingConfirmationCache, opposingFibProfitZones, type OpposingFibProfitZone } from './mt5Automation';
import { StructureAnalysisCache, structureSnapshotsMatch } from './structureAnalysis';
import type { TradeTimeframe } from './tradeLevels';

export const fibSnapshotSeconds: Record<TradeTimeframe, number> = {
  M1: 60, M5: 300, M15: 900, M30: 1800, H1: 3600, H4: 14400, D: 86400,
};
const frames = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D'] as const;
const confirmations = { M1: 300, M5: DISABLED_HIGHER_TIMEFRAME_CONFIRMATION,
  M15: 3600, M30: 3600, H1: 14400, H4: 86400, D: 604800 };
const support: Partial<Record<TradeTimeframe, TradeTimeframe[]>> = {
  M1: ['M5', 'M15'], M5: ['H1'], M15: ['H1', 'H4'], M30: ['H1', 'H4'], H1: ['H4', 'D'],
};
type Histories = Partial<Record<TradeTimeframe, StructureCandle[]>>;

/** The live exit qualifications, evaluated from closed candles at the requested instant. */
export function opposingFibSnapshot(histories: Histories, asOf: number, requireLtfFib = false,
  analysisCache = new StructureAnalysisCache(32), confirmationCache = new GoldOpposingConfirmationCache()): OpposingFibProfitZone[] {
  const available = frames.filter(tf => histories[tf]?.length);
  const closed: Histories = {};
  const raw: Partial<Record<TradeTimeframe, ReturnType<typeof analyzeMarketStructure>>> = {};
  for (const tf of available) {
    closed[tf] = histories[tf]!.filter(c => c.complete !== false && c.time + fibSnapshotSeconds[tf] <= asOf);
    raw[tf] = analysisCache.analyze(`raw:${tf}:${closed[tf]!.length}`, closed[tf]!, { allowSupplyDemand: ['H1', 'H4', 'D'].includes(tf),
      sourceBarSeconds: fibSnapshotSeconds[tf], confirmationBarSeconds: confirmations[tf], zoneVisualBars: 30 });
  }
  const seed = raw.H4?.lines.filter(l => l.type === 'swing' && l.fromTime !== l.toTime && l.fromPrice !== l.toPrice)
    .sort((a, b) => a.toTime - b.toTime)[0];
  const swing = seed ? buildAlternatingSwingFibs(closed.H4!, { sourceTime: seed.fromTime,
    sourcePrice: seed.fromPrice, zeroTime: seed.toTime, zeroPrice: seed.toPrice }) : [];
  const h1Swing = raw.H1 ? buildOneHourSwingFibs(closed.H1!, raw.H1.markers) : [];
  return available.flatMap(tf => {
    const source = closed[tf]!;
    const structure = !support[tf]?.length ? raw[tf]! : analysisCache.analyze(`supported:${tf}:${source.length}`, source, { allowSupplyDemand: ['H1', 'H4', 'D'].includes(tf),
      sourceBarSeconds: fibSnapshotSeconds[tf], confirmationBarSeconds: confirmations[tf], zoneVisualBars: 30,
      vipSupport: (support[tf] ?? []).flatMap(timeframe => raw[timeframe] ? [{ timeframe, zones: raw[timeframe]!.zones }] : []) });
    let zones = applySwingFibConfluence(source, structure.zones, tf === 'M1' || tf === 'M5' ? undefined : swing).zones;
    if (tf === 'M15' || tf === 'M30') zones = applyDayFibConfluence(source, zones,
      selectDayFibForTime(buildDayFibs(source), asOf), 10, asOf).zones;
    if (tf === 'M15') zones = applyPostChochH1SwingFibConfluence(source, zones, raw.M15!.lines, h1Swing);
    return opposingFibProfitZones(zones, tf, asOf, closed, { m15Structure: raw.M15, requireLtfFib, confirmationCache });
  });
}

/** A worker batch shares snapshots across both legs and every historical setup. */
export function createOpposingFibSnapshot(histories: Histories, requireLtfFib = false) {
  const cache = new OpposingFibSnapshotCache();
  cache.update(histories, requireLtfFib);
  return (asOf: number) => cache.at(asOf);
}

/** Reuse completed prefixes across Replay steps; any correction or rewind clears them. */
export class OpposingFibSnapshotCache {
  private histories: Histories = {};
  private requireLtfFib = false;
  private zones = new Map<number, OpposingFibProfitZone[]>();
  private analysis = new StructureAnalysisCache(32);
  private confirmations = new GoldOpposingConfirmationCache();
  revision = 0;

  update(histories: Histories, requireLtfFib = false) {
    const completed: Histories = Object.fromEntries(frames.map(tf => [tf,
      (histories[tf] ?? []).filter(c => c.complete !== false)]));
    const latestSnapshotAt = this.zones.size ? Math.max(...this.zones.keys()) : -Infinity;
    const compatible = requireLtfFib === this.requireLtfFib && frames.every(tf => {
      const before = this.histories[tf] ?? [], after = completed[tf]!;
      return after.length >= before.length && structureSnapshotsMatch(before, after.slice(0, before.length))
        && !after.slice(before.length).some(c => c.time + fibSnapshotSeconds[tf] <= latestSnapshotAt);
    });
    if (!compatible) {
      this.zones.clear(); this.analysis = new StructureAnalysisCache(32);
      this.confirmations = new GoldOpposingConfirmationCache(); this.revision++;
    }
    this.histories = Object.fromEntries(frames.map(tf => [tf, completed[tf]!.map(c => ({ ...c }))]));
    this.requireLtfFib = requireLtfFib;
    return compatible;
  }

  at(asOf: number) {
    let zones = this.zones.get(asOf);
    if (!zones) {
      zones = opposingFibSnapshot(this.histories, asOf, this.requireLtfFib, this.analysis, this.confirmations);
      this.zones.set(asOf, zones);
      if (this.zones.size > 512) this.zones.delete(this.zones.keys().next().value!);
    }
    return zones;
  }
}
