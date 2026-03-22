import { useEffect, useState, useCallback } from "react";
import { RefreshCw, GitBranch } from "lucide-react";
import { eventBus } from "../lib/eventBus";
import { AgentTree } from "../components/AgentTree";
import { TaskQueueSummary } from "../components/TaskQueueSummary";
import { PhaseProgress } from "../components/PhaseProgress";
import type { TaskQueueItem, OrchestrationStats, WSMessage } from "../lib/types";

const DEFAULT_STATS: OrchestrationStats = {
  pending: 0,
  claimed: 0,
  running: 0,
  completed: 0,
  failed: 0,
  active_workers: 0,
};

const RELOAD_EVENTS = new Set([
  "orchestration_updated",
  "task_queue_updated",
  "checkpoint_updated",
  "agent_created",
  "agent_updated",
]);

export function Orchestration() {
  const [tasks, setTasks] = useState<TaskQueueItem[]>([]);
  const [stats, setStats] = useState<OrchestrationStats>(DEFAULT_STATS);
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [treeRes, statsRes] = await Promise.all([
        fetch("/api/orchestration/tree"),
        fetch("/api/orchestration/stats"),
      ]);

      if (!treeRes.ok || !statsRes.ok) {
        throw new Error(`API error: ${treeRes.status} / ${statsRes.status}`);
      }

      const [treeData, statsData] = await Promise.all([treeRes.json(), statsRes.json()]);

      setTasks(treeData.tasks ?? []);
      setStats(statsData);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load orchestration data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    return eventBus.subscribe((msg: WSMessage) => {
      if (RELOAD_EVENTS.has(msg.type)) {
        load();
      }
    });
  }, [load]);

  const handleSelectTask = useCallback(
    (taskId: string) => {
      const findCheckpoint = (items: TaskQueueItem[]): string | null => {
        for (const t of items) {
          if (t.id === taskId) return t.checkpoint;
          const found = findCheckpoint(t.subtasks);
          if (found !== undefined) return found;
        }
        return null;
      };
      setSelectedCheckpoint(findCheckpoint(tasks));
    },
    [tasks]
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <RefreshCw className="w-5 h-5 text-gray-500 animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-20">
        <p className="text-red-400 mb-2">Failed to load orchestration data</p>
        <p className="text-sm text-gray-500 mb-4">{error}</p>
        <button onClick={load} className="btn-primary">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 h-full animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-gray-100 mb-1 flex items-center gap-2">
            <GitBranch className="w-5 h-5 text-violet-400" />
            Orchestration
          </h2>
          <p className="text-sm text-gray-500">Live view of task queue, agent tree, and phase progress</p>
        </div>
        <button onClick={load} className="btn-ghost flex-shrink-0">
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {/* Three-panel layout */}
      <div className="flex gap-4 flex-1 min-h-0">
        {/* Left: Task Queue Summary */}
        <div className="w-56 flex-shrink-0">
          <TaskQueueSummary stats={stats} />
        </div>

        {/* Main: Agent Tree */}
        <div className="flex-1 card p-4 overflow-y-auto min-h-0">
          <h3 className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">
            Agent Tree
          </h3>
          <AgentTree tasks={tasks} onSelectTask={handleSelectTask} />
        </div>
      </div>

      {/* Bottom: Phase Progress */}
      <div>
        <PhaseProgress checkpoint={selectedCheckpoint} />
      </div>
    </div>
  );
}
