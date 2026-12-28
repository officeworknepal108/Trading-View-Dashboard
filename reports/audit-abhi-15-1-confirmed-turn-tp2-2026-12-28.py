"""Independent target selection and R-normalized execution audit; offline only."""
import bisect
import hashlib
import json
from datetime import datetime
from pathlib import Path

root = Path(__file__).resolve().parent.parent
stem = root / 'reports/abhi-15-1-confirmed-turn-tp2-2026-12-28'
report = json.loads(stem.with_suffix('.json').read_text(encoding='utf-8'))
method = report['method']
source = root / method['source']
assert hashlib.sha256(source.read_bytes()).hexdigest() == method['sourceSHA256']
for filename, digest in method['sourceFiles'].items():
    assert hashlib.sha256((root / filename).read_bytes()).hexdigest() == digest, filename
archive = json.loads(source.read_text(encoding='utf-8'))
until = int(datetime.fromisoformat(method['untilExclusiveUTC'].replace('Z', '+00:00')).timestamp())
start = int(datetime.fromisoformat(method['fromUTC'].replace('Z', '+00:00')).timestamp())


def known_bars(tf, seconds):
    return sorted({b['time']: b for b in archive['candles'][tf]
                   if b.get('complete') is not False and b['time'] + seconds <= until}.values(), key=lambda b: b['time'])


bars = known_bars('M1', 60)
times = [b['time'] for b in bars]
m15 = known_bars('M15', 900)
m15_times = [b['time'] for b in m15]


def near(a, b):
    assert abs(a - b) <= 1e-6, (a, b)


def session(t):
    minute = ((int(t) + 20700) // 60) % 1440
    return any(lo <= minute <= hi for lo, hi in [(345, 495), (705, 885), (1065, 1245)])


def target_candidates(r, mode):
    output = []
    for z in r['opposingEvidence']:
        if not (z.get('active') and z.get('status') == 'valid'
                and max(z['startTime'], z.get('activeFromTime', 0), z.get('confirmationTime', 0)) <= r['plannedAt']):
            continue
        edge = z['bottom'] if r['sign'] == 1 else z['top']
        if mode == 'OLD_ZONE_ONLY':
            if not (z['top'] >= r['entry'] if r['sign'] == 1 else z['bottom'] <= r['entry']):
                continue
            edge = max(r['entry'], edge) if r['sign'] == 1 else min(r['entry'], edge)
        elif r['sign'] * (edge - r['entry']) - 3 * r['risk'] <= 1e-8:
            continue
        output.append((abs(edge - r['entry']), 0, 0, z['id'], edge, 'zone', None))
    if mode == 'NEW_LEVEL_OR_ZONE':
        end = bisect.bisect_right(m15_times, r['plannedAt'] - 900)
        window = m15[max(0, end - 5000):end]
        assert r['m15TargetWindow'] == {'first': window[0]['time'], 'last': window[-1]['time'], 'count': len(window)}
        low = high = None
        leg = None
        for b in window:
            if low is None or b['low'] <= low['low']:
                low = b
            if high is None or b['high'] >= high['high']:
                high = b
            turn = None
            if leg != 'up' and b['time'] > low['time'] and b['close'] > low['high']:
                turn = ('price-low', low)
                leg, high = 'up', b
            elif leg != 'down' and b['time'] > high['time'] and b['close'] < high['low']:
                turn = ('price-high', high)
                leg, low = 'down', b
            if turn is None or turn[0] != ('price-high' if r['sign'] == 1 else 'price-low'):
                continue
            kind, extreme = turn
            value = extreme['high'] if r['sign'] == 1 else extreme['low']
            if r['sign'] * (value - r['entry']) - 3 * r['risk'] <= 1e-8:
                continue
            output.append((abs(value - r['entry']), 1, -extreme['time'], '', value, kind, extreme, b))
        if not output:
            return target_candidates(r, 'OLD_ZONE_ONLY')
    return sorted(output)


old_candidates = report['candidates']['OLD_ZONE_ONLY']
new_candidates = report['candidates']['NEW_LEVEL_OR_ZONE']
assert [r['id'] for r in old_candidates] == [r['id'] for r in new_candidates]
for old, new in zip(old_candidates, new_candidates):
    for key in ['entry', 'stop', 'risk', 'cashRisk', 'plannedAt', 'orderType']:
        assert old[key] == new[key], (key, old['id'])
    original = target_candidates(new, 'OLD_ZONE_ONLY')[0]
    assert new['sign'] * (original[4] - new['entry']) + 1e-8 >= 3 * new['risk']

candidate_count = 0
for mode, candidates in report['candidates'].items():
    assert [r['plannedAt'] for r in candidates] == sorted(r['plannedAt'] for r in candidates)
    for r in candidates:
        candidate_count += 1
        assert start <= r['plannedAt'] < until and session(r['plannedAt'])
        assert r['signalAt'] + 60 == r['plannedAt']
        assert r['direction'] == ('BUY' if r['sign'] == 1 else 'SELL')
        near(r['risk'], r['sign'] * (r['entry'] - r['stop']))
        assert 0 < r['risk'] <= 5 + 1e-8
        near(r['cashRisk'], method['fullRiskUSD'] * r['multiplier'])
        near(r['lots'] * 100 * r['risk'], r['cashRisk'])
        near(r['targetR'], r['sign'] * (r['target'] - r['entry']) / r['risk'])
        wick = r['setupWick']
        lo, hi = bisect.bisect_left(times, wick['rangeStartTime']), bisect.bisect_right(times, wick['rangeEndTime'])
        selected = bars[lo:hi]
        assert selected[0]['time'] == wick['rangeStartTime'] and selected[-1]['time'] == r['signalAt']
        assert len(selected) == wick['candleCount'] and all(b['time'] == selected[0]['time'] + i * 60 for i, b in enumerate(selected))
        extreme = min(b['low'] for b in selected) if r['sign'] == 1 else max(b['high'] for b in selected)
        near(wick['price'], extreme)
        near(r['stop'], extreme - r['sign'] * .5)
        expected = target_candidates(r, mode)[0]
        near(r['target'], expected[4])
        target = r['zoneTarget']
        assert target['knownAt'] == r['plannedAt'] and target['timeframe'] == 'M15'
        if mode == 'NEW_LEVEL_OR_ZONE':
            assert target.get('kind', 'zone') == expected[5] and r['targetR'] >= 3 - 1e-8
            if expected[5] != 'zone':
                evidence = target['candle']
                assert evidence['complete'] is True and evidence['time'] + 900 <= r['plannedAt']
                for key in ['time', 'open', 'high', 'low', 'close']:
                    near(evidence[key], expected[6][key])
                confirmation = target['confirmationCandle']
                assert confirmation['complete'] is True and confirmation['time'] + 900 <= r['plannedAt']
                assert confirmation['time'] > evidence['time']
                for key in ['time', 'open', 'high', 'low', 'close']:
                    near(confirmation[key], expected[7][key])


def execute(r, path, policy):
    filled = r['orderType'] == 'MARKET'
    fill_time = r['plannedAt'] if filled else None
    one_r = three_r = done = False
    remaining, earned = 1.0, 0.0
    status, end, gaps = 'OPEN_AT_END', until, 0

    def handle(value, t, opening=False):
        nonlocal filled, fill_time, one_r, three_r, done, remaining, earned, status, end
        if not filled:
            if t >= r['expiresAt'] or not session(t):
                status, end, done = 'CANCELLED_SESSION', min(t, r['expiresAt']), True
                return
            if value >= r['targetR'] - 1e-9:
                status, end, done = 'CANCELLED_TARGET', t + 60, True
                return
            if value > 1e-9:
                return
            filled, fill_time = True, t
        stop = 0.0 if one_r else -1.0
        if value <= stop + 1e-9:
            earned += remaining * (value if opening else stop)
            remaining = 0.0
            status = ('THREE_R_THEN_BE' if three_r else 'ONE_R_THEN_BE') if one_r else 'SL'
            end, done = t + 60, True
            return
        if not one_r and value >= 1 - 1e-9:
            earned += .5
            remaining -= .5
            one_r = True
        if not three_r and value >= 3 - 1e-9:
            earned += .9
            remaining -= .3
            three_r = True
        if value >= r['targetR'] - 1e-9:
            earned += remaining * r['targetR']
            remaining, status, end, done = 0.0, 'TP2', t + 60, True

    index = bisect.bisect_left(times, r['plannedAt'])
    assert times[index] == r['plannedAt']
    for i in range(index, len(bars)):
        b = bars[i]
        if i > index and times[i] != times[i - 1] + 60:
            gaps += 1
            if policy == 'STRICT_GAP_STOP':
                status = 'HISTORY_GAP'
                break
        order = ['open', 'high', 'low', 'close'] if path == 'HL' else ['open', 'low', 'high', 'close']
        values = [r['sign'] * (b[key] - r['entry']) / r['risk'] for key in order]
        handle(values[0], b['time'], True)
        for a, z in zip(values, values[1:]):
            if done:
                break
            checkpoints = sorted([v for v in [-1., 0., 1., 3., r['targetR']] if min(a, z) <= v <= max(a, z)], reverse=z < a)
            for v in checkpoints + [z]:
                handle(v, b['time'])
                if done:
                    break
        if done:
            break
    return dict(filled=filled, filledAt=fill_time, oneRHit=one_r, threeRHit=three_r, status=status,
                endTime=end, remaining=remaining, netR=earned, gapCrossings=gaps)


replayed = 0
for policy, paths in report['runs'].items():
    for path, modes in paths.items():
        for mode, run in modes.items():
            expected_rows = []
            used, busy = set(), float('-inf')
            for candidate in report['candidates'][mode]:
                if candidate['plannedAt'] < busy or candidate['zoneKey'] in used:
                    continue
                outcome = execute(candidate, path, policy)
                expected_rows.append((candidate, outcome))
                busy = outcome['endTime']
                used.add(candidate['zoneKey'])
            assert [c['id'] for c, _ in expected_rows] == [r['id'] for r in run['rows']]
            gross, cost020, cost050 = 0., 0., 0.
            for (candidate, result), row in zip(expected_rows, run['rows']):
                replayed += 1
                for key in ['filled', 'filledAt', 'oneRHit', 'threeRHit', 'status', 'endTime', 'gapCrossings']:
                    assert row.get(key) == result[key], (row['id'], policy, path, key, row.get(key), result[key])
                near(row['netR'], result['netR'])
                near(row['remaining'], result['remaining'])
                if result['filled'] and result['remaining'] < 1e-8:
                    cash = result['netR'] * candidate['cashRisk']
                    near(cash, row['grossUSD'])
                    gross += cash
                    cost020 += cash - .2 / candidate['risk'] * candidate['cashRisk']
                    cost050 += cash - .5 / candidate['risk'] * candidate['cashRisk']
                else:
                    assert row.get('grossUSD') is None
            near(gross, run['summary']['grossUSD'])
            near(cost020, run['summary']['cost020USD'])
            near(cost050, run['summary']['cost050USD'])
        old_by_id = {r['id']: r for r in modes['OLD_ZONE_ONLY']['rows']}
        new_candidates = {r['id']: r for r in report['candidates']['NEW_LEVEL_OR_ZONE']}
        for pair in report['paired'][policy][path]['rows']:
            new = execute(new_candidates[pair['id']], path, policy)
            old = old_by_id[pair['id']]
            assert pair['oldStatus'] == old['status'] and pair['newStatus'] == new['status']
            if pair.get('deltaUSD') is not None:
                near(pair['deltaUSD'], new['netR'] * old['cashRisk'] - old['grossUSD'])

result = {**report['audit'], 'independentAuditPassed': True, 'checkedCandidates': candidate_count,
          'independentlyReplayedPortfolioRows': replayed,
          'auditorSHA256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}
stem.with_name(stem.name + '-audit.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
print(json.dumps(result))
