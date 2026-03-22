import { useEffect, useState, useCallback } from "react";
import { RefreshCw, GitBranch, ShieldAlert } from "lucide-react";
import { eventBus } from "../lib/eventBus";
import { AgentTree } from "../components/AgentTree";
import { TaskQueueSummary } from "../components/TaskQueueSummary";
import { PhaseProgress } from "../components/PhaseProgress";
import type { TaskQueueItem, OrchestrationStats, WSMessage, SecurityAlert } from "../lib/types";
import { ALERT_SEVERITY_CONFIG } from "../lib/types";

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
  const [alerts, setAlerts] = useState<SecurityAlert[]>([]);
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAlerts = useCallback(async () => {
    try {
      const res = await fetch("/api/orchestration/alerts");
      if (res.ok) {
        const data = await res.json();
        setAlerts(data.alerts ?? []);
      }
    } catch {
      // Alerts are non-critical; silently ignore
    }
  }, []);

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
    loadAlerts();
  }, [loadAlerts]);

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

      {/* Security Alerts */}
      <div className="card p-4">
        <h3 className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
          <ShieldAlert className="w-3.5 h-3.5" />
          Security Alerts
        </h3>
        {alerts.length === 0 ? (
          <p className="text-sm text-gray-500 py-2">No security alerts</p>
        ) : (
          <div className="space-y-1 max-h-[320px] overflow-y-auto">
            {alerts.slice(0, 20).map((alert, idx) => (
              <div
                key={`${alert.session_id}-${idx}`}
                className="flex items-center gap-3 text-xs py-1.5 px-2 rounded bg-[#1A1520]/50"
              >
                <span className="text-gray-500 font-mono w-[140px] flex-shrink-0 truncate">
                  {new Date(alert.timestamp).toLocaleString()}
                </span>
                <span className="text-gray-400 font-mono w-[80px] flex-shrink-0 truncate">
                  {alert.worker_id}
                </span>
                <div className="flex flex-wrap gap-1 flex-1">
                  {alert.alerts.map((a, ai) => {
                    const severity = ALERT_SEVERITY_CONFIG[a] ?? {
                      color: "text-gray-400",
                      bg: "bg-gray-500/10",
                    };
                    return (
                      <span
                        key={ai}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${severity.color} ${severity.bg}`}
                      >
                        {a}
                      </span>
                    );
                  })}
                </div>
                {alert.tool_context && (
                  <span className="text-gray-500 text-[10px] truncate max-w-[150px]">
                    {alert.tool_context}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
