import { prepareStructureAnalysis, StructureAnalysisCache, type PreparedStructureAnalysis, type StructureAnalysisTask } from './structureAnalysis';
import { prepareAutoTrendlines, type AutoTrendlineTask, type PreparedAutoTrendlines } from './autoTrendlines';

const cache = new Map<string, PreparedStructureAnalysis>();
const history = new StructureAnalysisCache(64);
const trendlines = new Map<string, PreparedAutoTrendlines>();
self.onmessage = (event: MessageEvent<{ id: number; tasks: StructureAnalysisTask[]; trendlineTasks?: AutoTrendlineTask[] }>) => {
  try {
    self.postMessage({ id: event.data.id, updates: prepareStructureAnalysis(event.data.tasks, cache, history),
      trendlines: prepareAutoTrendlines(event.data.trendlineTasks ?? [], trendlines) });
  } catch (error) {
    self.postMessage({ id: event.data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
