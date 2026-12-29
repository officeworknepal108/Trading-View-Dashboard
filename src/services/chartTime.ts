import { TickMarkType, type Time } from 'lightweight-charts';

export type ChartTimeZone = 'Asia/Kathmandu' | 'Asia/Kolkata' | 'UTC';

/** Index one immutable candle snapshot for repeated table-age queries. Sorting
 * timestamps preserves counts for unordered feeds, duplicates and market gaps.
 */
export function createCandleTimeCounter(candles: readonly { time: number }[]) {
  const times = candles.map(candle => candle.time).filter(time => !Number.isNaN(time)).sort((a, b) => a - b);
  const upperBound = (time: number) => {
    let low = 0, high = times.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (times[middle] <= time) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  return (after: number, through = Infinity) => Number.isNaN(after) || Number.isNaN(through)
    ? 0 : Math.max(0, upperBound(through) - upperBound(after));
}

// Reuse the ICU formatters while the chart pans and the crosshair moves.
// Cache formatters, not labels: every timestamp still gets formatted normally.
const timeFormatters = new Map<ChartTimeZone, Intl.DateTimeFormat>();
const tickFormatters = new Map<string, Intl.DateTimeFormat>();

function timeToDate(time: Time): Date {
  if (typeof time === 'number') return new Date(time * 1000);
  if (typeof time === 'string') return new Date(`${time}T00:00:00Z`);
  return new Date(Date.UTC(time.year, time.month - 1, time.day));
}

export function formatChartTime(time: Time, timeZone: ChartTimeZone): string {
  let formatter = timeFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    timeFormatters.set(timeZone, formatter);
  }
  const parts = formatter.formatToParts(timeToDate(time));
  const value = (type: Intl.DateTimeFormatPartTypes) => (
    parts.find((part) => part.type === type)?.value ?? ''
  );
  return `${value('weekday')} ${value('day')} ${value('month')} '${value('year')} ${value('hour')}:${value('minute')} ${value('dayPeriod')}`;
}

export function formatChartTick(
  time: Time,
  tickMarkType: TickMarkType,
  timeZone: ChartTimeZone,
): string {
  const key = `${timeZone}:${tickMarkType}`;
  let formatter = tickFormatters.get(key);
  if (!formatter) {
    const options: Intl.DateTimeFormatOptions = tickMarkType === TickMarkType.Year
      ? { year: 'numeric' }
      : tickMarkType === TickMarkType.Month
        ? { month: 'short' }
        : tickMarkType === TickMarkType.DayOfMonth
          ? { day: '2-digit', month: 'short' }
          : {
            hour: '2-digit',
            minute: '2-digit',
            second: tickMarkType === TickMarkType.TimeWithSeconds ? '2-digit' : undefined,
            hourCycle: 'h23',
          };
    formatter = new Intl.DateTimeFormat('en-GB', { timeZone, ...options });
    tickFormatters.set(key, formatter);
  }
  return formatter.format(timeToDate(time));
}
