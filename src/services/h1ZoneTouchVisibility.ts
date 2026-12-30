import type { StructureCandle, StructureZone } from './marketStructure';

/** Drawing expiry only: a filled entry delegates visibility to the existing trade rules. */
export function h1ZoneNoEntryExpired(
  zone: StructureZone, candles: readonly StructureCandle[], barSeconds: number,
  asOf: number, hasEntry = false,
): boolean {
  if (hasEntry || !Number.isFinite(asOf) || !(barSeconds > 0)) return false;
  const knownAt = Math.max(zone.startTime, zone.activeFromTime ?? zone.startTime, zone.confirmationTime ?? 0);
  const visible = candles.filter(candle => candle.time <= asOf
    && (candle.complete === false || candle.time + barSeconds <= asOf));
  const recordedTouch = zone.tapTime !== undefined && Number.isFinite(zone.tapTime)
    && zone.tapTime >= knownAt && zone.tapTime <= asOf ? zone.tapTime : undefined;
  // Refine the H1 touch to its actual chart candle when lower-timeframe evidence is loaded.
  const touch = recordedTouch !== undefined && visible[0] && recordedTouch < visible[0].time
    ? recordedTouch
    : visible.find(candle => candle.time > zone.startTime && candle.time >= knownAt
      && (zone.invalidatedAt === undefined || candle.time < zone.invalidatedAt)
      && candle.high >= zone.bottom && candle.low <= zone.top)?.time;
  if (touch === undefined) return false;
  const closedAfterTouch = new Set(visible.filter(candle => candle.time > touch
    && candle.complete !== false && candle.time + barSeconds <= asOf).map(candle => candle.time));
  return closedAfterTouch.size >= 5;
}
