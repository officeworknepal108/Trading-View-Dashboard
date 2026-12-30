import type { StructureCandle, StructureZone } from './marketStructure';

/** Five completed M15 candles fully beyond the zone after its latest touch.
 * A retouch restores visibility; filled entries retain their trade lifecycle.
 */
export function h1ZoneNoEntryExpired(
  zone: StructureZone, candles: readonly StructureCandle[],
  asOf: number, hasEntry = false,
): boolean {
  const barSeconds = 15 * 60;
  if (hasEntry || !Number.isFinite(asOf)) return false;
  const knownAt = Math.max(zone.startTime, zone.activeFromTime ?? zone.startTime, zone.confirmationTime ?? 0);
  const visible = candles.filter(candle => candle.time <= asOf
    && (candle.complete === false || candle.time + barSeconds <= asOf))
    .sort((a, b) => a.time - b.time);
  const recordedTouches = [zone.tapTime, zone.lastTapTime].filter((time): time is number =>
    time !== undefined && Number.isFinite(time) && time > zone.startTime
    && time >= knownAt && time <= asOf
    && (zone.invalidatedAt === undefined || time < zone.invalidatedAt));
  const recordedTouch = recordedTouches.length ? Math.max(...recordedTouches) : undefined;
  // H1 timestamps are only a fallback before loaded M15 coverage. Within that
  // coverage use actual wick overlaps, including the currently forming candle.
  let touch = recordedTouch !== undefined && visible[0] && recordedTouch < visible[0].time
    ? recordedTouch : undefined;
  for (const candle of visible) {
    if (candle.time > zone.startTime && candle.time >= knownAt
      && (zone.invalidatedAt === undefined || candle.time < zone.invalidatedAt)
      && candle.high >= zone.bottom && candle.low <= zone.top) touch = candle.time;
  }
  if (touch === undefined) return false;
  const closedAfterTouch = new Set(visible.filter(candle => candle.time > touch
    && candle.complete !== false && candle.time + barSeconds <= asOf
    && (zone.isBuy ? candle.low > zone.top : candle.high < zone.bottom)).map(candle => candle.time));
  return closedAfterTouch.size >= 5;
}
