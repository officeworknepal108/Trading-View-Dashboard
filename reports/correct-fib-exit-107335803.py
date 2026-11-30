"""Verified, targeted local data repair. Never submits or changes broker orders.

Default: verify the closed MT5 deal and write a reviewable plan.
--apply: apply that plan to the exact saved records, with backups; no MT5 calls.
"""
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLAN = ROOT / 'reports' / 'fib-exit-107335803-correction-plan.json'
BACKUP = ROOT / 'backups' / 'fib-exit-107335803-2026-11-30'
TICKET = 107335803
SIGNALS = ROOT / 'data' / 'mt5-signals.json'
JOURNAL = ROOT / 'data' / 'trade-journal.json'
FIELDS = ('exitReason', 'exitOutcome', 'brokerExitReason', 'exitComment', 'exitAveragePrice',
          'realizedReturnR', 'closePrice', 'realizedProfit', 'exitZone')


def read(file):
    return json.loads(file.read_text(encoding='utf-8'))


def select_signal(data):
    matches = [row for row in data['signals'] if int(row.get('brokerPosition') or row.get('brokerTicket') or 0) == TICKET]
    assert len(matches) == 1, 'Expected exactly one matching signal'
    return matches[0]


def select_journal(data):
    matches = [row for row in data['trades'] if row.get('mt5SignalId') == signal['id']
               or int(row.get('brokerTicket') or 0) == TICKET]
    assert len(matches) == 1, 'Expected exactly one matching journal record'
    return matches[0]


signals = read(SIGNALS)
signal = select_signal(signals)
journal = read(JOURNAL)
trade = select_journal(journal)

if '--apply' not in sys.argv:
    sys.path.insert(0, str(ROOT))
    import mt5_bridge as bridge
    assert bridge.mt5.initialize(), 'Cannot attach to the local MT5 terminal'
    account = bridge.mt5.account_info()
    assert account and str(account.login) == str(signal['account']) and account.server == signal['server'], \
        'Local terminal does not match the saved account; no repair was applied'
    deals = bridge.mt5.history_deals_get(position=TICKET)
    assert deals, 'No broker deal history available'
    entries = [d for d in deals if d.entry == bridge.mt5.DEAL_ENTRY_IN]
    exits = [d for d in deals if d.entry == bridge.mt5.DEAL_ENTRY_OUT]
    assert entries and exits
    assert exits[-1].reason == bridge.mt5.DEAL_REASON_EXPERT
    assert exits[-1].comment == 'KB Fib80 profit'
    offset = min(d.time for d in entries) - signal['openedAt']
    assert abs(offset) <= 86400 and offset % 900 == 0
    assert max(d.time for d in exits) - signal['closedAt'] == offset, 'Entry/exit broker clock offsets disagree'
    bridge.BROKER_TIME_OFFSET = offset
    details = bridge.closed_trade_details(signal, False)
    assert details['status'] == 'CLOSED' and details['exitReason'] == 'FIB_TOUCH'
    assert details['exitOutcome'] == 'breakeven' and details['realizedProfit'] == 0
    assert details['closePrice'] == trade['entry'] == trade['closePrice'] == 3664.94
    assert details['openedAt'] == signal['openedAt'] and details['closedAt'] == signal['closedAt']
    assert signal['stopLoss'] == trade['stopLoss'] == 3680.81
    metadata = {key: details[key] for key in FIELDS if key in details}
    assert metadata['exitZone']['id'] == 'TJL1-1795757400-3666.68'
    # Older exit logs did not store Fib sources. Do not invent historical levels.
    plan = {'verifiedUTC': datetime.now(timezone.utc).isoformat(), 'ticket': TICKET,
            'signalId': signal['id'], 'journalId': trade['id'], 'metadata': metadata,
            'originalSignalStatus': signal['status'], 'originalJournalResult': trade['result'],
            'openedAt': signal['openedAt'], 'closedAt': signal['closedAt'],
            'dealEvidence': [{'ticket': d.ticket, 'entry': d.entry, 'reason': d.reason,
                'price': d.price, 'profit': d.profit, 'volume': d.volume, 'time': d.time,
                'comment': d.comment} for d in deals]}
    PLAN.write_text(json.dumps(plan, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'plan': str(PLAN.relative_to(ROOT)), 'ticket': TICKET,
        'oldStatus': signal['status'], 'newStatus': 'CLOSED', 'newLabel': 'FIB EXIT · BREAKEVEN',
        'exitPrice': metadata['closePrice'], 'realizedProfit': metadata['realizedProfit'],
        'zone': metadata['exitZone'], 'dataFilesChanged': False}))
else:
    plan = read(PLAN)
    assert plan['ticket'] == TICKET and plan['signalId'] == signal['id'] and plan['journalId'] == trade['id']
    assert signal['openedAt'] == plan['openedAt'] and signal['closedAt'] == plan['closedAt']
    assert signal['status'] in (plan['originalSignalStatus'], 'CLOSED')
    assert trade['result'] in (plan['originalJournalResult'], 'closed')
    assert trade['entry'] == trade['closePrice'] == plan['metadata']['closePrice'] == 3664.94
    assert signal['realizedProfit'] == trade['realizedProfit'] == plan['metadata']['realizedProfit'] == 0
    BACKUP.mkdir(parents=True, exist_ok=True)
    before = {SIGNALS: SIGNALS.read_bytes(), JOURNAL: JOURNAL.read_bytes()}
    for file, content in before.items():
        backup = BACKUP / (file.name + '.before.json')
        if not backup.exists():
            backup.write_bytes(content)
    metadata = plan['metadata']
    signal.update(status='CLOSED', **metadata)
    trade.update(result='closed', lifecycleStatus='closed', **metadata)
    if isinstance(trade.get('lifecycleEvents'), list):
        trade['lifecycleEvents'].append({'status': 'CLOSED', 'at': plan['closedAt'],
            'correction': 'Verified MT5 Fib exit; previous SL classification corrected', **metadata})
    for file, data in ((SIGNALS, signals), (JOURNAL, journal)):
        temporary = file.with_name(file.name + '.fib-correction.tmp')
        temporary.write_text(json.dumps(data, indent=2) + '\n', encoding='utf-8')
        temporary.replace(file)
    saved = select_signal(read(SIGNALS))
    saved_trade = select_journal(read(JOURNAL))
    assert saved['status'] == 'CLOSED' and saved_trade['result'] == 'closed'
    assert saved_trade['realizedProfit'] == 0 and saved_trade['realizedReturnR'] == 0
    # Every unrelated trade and signal must remain byte-for-byte equivalent as JSON.
    for file, key, identifier in ((SIGNALS, 'signals', signal['id']), (JOURNAL, 'trades', trade['id'])):
        original = json.loads(before[file])[key]
        current = read(file)[key]
        assert [v for v in original if v['id'] != identifier] == [v for v in current if v['id'] != identifier]
    print(json.dumps({'applied': True, 'ticket': TICKET, 'status': saved['status'],
        'label': 'FIB EXIT · BREAKEVEN', 'realizedProfit': saved_trade['realizedProfit'],
        'backup': str(BACKUP.relative_to(ROOT)), 'unrelatedRecordsUnchanged': True}))
