import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, FolderOpen } from "lucide-react";
import { api } from "../lib/api";
import { TaskQuickAdd } from "./TaskQuickAdd";
import type { UserTask } from "../lib/types";
import { USER_TASK_STATUS_CONFIG, TASK_PRIORITY_CONFIG } from "../lib/types";
import { timeAgo } from "../lib/format";

interface TaskDashboardWidgetProps {
  onReload?: () => void;
}

export function TaskDashboardWidget({ onReload }: TaskDashboardWidgetProps) {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<UserTask[]>([]);

  const load = useCallback(async () => {
    try {
      const { tasks: loaded } = await api.tasks.list({ limit: 5 });
      setTasks(loaded.filter((t) => t.status !== "archived").slice(0, 5));
    } catch {
      // silent fail for widget
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-gray-100">My Tasks</h3>
        <button
          onClick={() => navigate("/tasks")}
          className="flex items-center gap-1 text-xs text-accent hover:text-accent-hover transition-colors"
        >
          View all <ArrowRight className="w-3 h-3" />
        </button>
      </div>

      {tasks.length > 0 ? (
        <div className="space-y-2 mb-3">
          {tasks.map((task) => {
            const statusCfg = USER_TASK_STATUS_CONFIG[task.status];
            return (
              <div
                key={task.id}
                onClick={() => navigate("/tasks")}
                className="bg-surface-1 border border-border rounded-lg px-3 py-2.5 cursor-pointer hover:border-gray-600 transition-colors"
              >
                <div className="flex items-center justify-between mb-0.5">
                  <span className="text-sm text-gray-200 truncate">
                    {task.title}
                  </span>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-full ${statusCfg.color} ${statusCfg.bg} flex-shrink-0 ml-2`}
                  >
                    {statusCfg.label}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-gray-600">
                  {task.file_paths.length > 0 && (
                    <span className="flex items-center gap-1">
                      <FolderOpen className="w-3 h-3" />
                      {task.file_paths.length} file{task.file_paths.length !== 1 ? "s" : ""}
                    </span>
                  )}
                  <span>{TASK_PRIORITY_CONFIG[task.priority].label} priority</span>
                  {task.status === "dispatched" && (
                    <span>dispatched {timeAgo(task.updated_at)}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-gray-500 mb-3">No tasks yet. Capture your first one below.</p>
      )}

      <TaskQuickAdd
        onCreated={(task) => {
          setTasks((prev) => [task, ...prev.slice(0, 4)]);
          onReload?.();
        }}
      />
    </div>
  );
}
