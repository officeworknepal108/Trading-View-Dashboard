import { tradeHistoryStrategy, type TradeHistoryIdentity } from './tradeHistoryStrategy';
import { goldZoneStageFromVolumes } from './goldZoneTradeDisplay';
import type { TradeExitMetadata } from './tradeLevels';

export interface Abhi15OneHistoryResult extends TradeHistoryIdentity, TradeExitMetadata {
  result?: string;
  zoneExitMode?: string;
  initialVolume?: number; volume?: number; partialClosedVolume?: number;
}

/** Checkpoints come from saved stages or confirmed volumes, never a guessed return. */
export function abhi15OneHistoryOutcome(record: Abhi15OneHistoryResult) {
  if (tradeHistoryStrategy(record) !== 'ABHI_15_1' || record.zoneExitMode !== 'STAGED_1R_3R_ZONE') return;
  const stage = record.zoneExitStage ?? goldZoneStageFromVolumes(record);
  const tp2 = record.result === 'tp';
  const tp1 = tp2 || stage === 'TP1';
  const oneRBe = record.result === 'rf' && stage === 'RF';
  const tp1Be = record.result === 'rf' && stage === 'TP1';
  const label = tp2 ? 'TP2' : record.result === 'sl' ? 'SL'
    : tp1Be ? 'TP1 → BE' : oneRBe ? '1R → BE' : record.result === 'rf' ? 'BE'
    : record.result === 'closed' ? undefined : tp1 ? 'TP1 ACTIVE' : stage === 'RF' ? '1R ACTIVE' : 'ACTIVE';
  return { label, tp1, tp2, oneRBe, tp1Be };
}
