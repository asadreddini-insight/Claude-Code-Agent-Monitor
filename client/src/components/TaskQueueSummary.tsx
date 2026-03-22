import type { OrchestrationStats } from "../lib/types";
import { TASK_STATUS_CONFIG } from "../lib/types";

interface TaskQueueSummaryProps {
  stats: OrchestrationStats;
}

const STATUS_ORDER = ["pending", "claimed", "running", "completed", "failed"] as const;

export function TaskQueueSummary({ stats }: TaskQueueSummaryProps) {
  return (
    <div className="card p-5">
      <h3 className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">
        Task Queue
      </h3>
      <div className="space-y-2">
        {STATUS_ORDER.map((key) => {
          const config = TASK_STATUS_CONFIG[key] ?? { label: key, color: "text-gray-400", icon: "?" };
          const count = stats[key];
          return (
            <div key={key} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={`text-sm ${config.color}`}>{config.icon}</span>
                <span className="text-sm text-gray-400">{config.label}</span>
              </div>
              <span className={`text-sm font-medium ${config.color}`}>{count}</span>
            </div>
          );
        })}
        <div className="border-t border-white/5 pt-2 mt-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm text-blue-400">⚙</span>
            <span className="text-sm text-gray-400">Active Workers</span>
          </div>
          <span className="text-sm font-medium text-blue-400">{stats.active_workers}</span>
        </div>
      </div>
    </div>
  );
}
