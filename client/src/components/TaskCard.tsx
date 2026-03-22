import { useState } from "react";
import { ChevronDown, ChevronRight, Trash2, Send, FolderOpen } from "lucide-react";
import { TaskDetailPanel } from "./TaskDetailPanel";
import type { UserTask } from "../lib/types";
import { TASK_PRIORITY_CONFIG, USER_TASK_STATUS_CONFIG } from "../lib/types";
import { timeAgo } from "../lib/format";

interface TaskCardProps {
  task: UserTask;
  onUpdated: (task: UserTask) => void;
  onDelete: (id: string) => void;
  onDispatch: (task: UserTask) => void;
}

export function TaskCard({ task, onUpdated, onDelete, onDispatch }: TaskCardProps) {
  const [expanded, setExpanded] = useState(false);
  const statusCfg = USER_TASK_STATUS_CONFIG[task.status];
  const priorityCfg = TASK_PRIORITY_CONFIG[task.priority];

  return (
    <div className="card p-4">
      {/* Header */}
      <div
        className="flex items-start gap-3 cursor-pointer"
        onClick={() => setExpanded(!expanded)}
      >
        <button className="mt-0.5 text-gray-500">
          {expanded ? (
            <ChevronDown className="w-4 h-4" />
          ) : (
            <ChevronRight className="w-4 h-4" />
          )}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-1">
            <h3 className="text-sm font-medium text-gray-100 truncate">
              {task.title}
            </h3>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full border border-current/20 ${priorityCfg.color} ${priorityCfg.bg}`}
              >
                {priorityCfg.label}
              </span>
              <span
                className={`text-[11px] px-2 py-0.5 rounded-full border border-current/20 ${statusCfg.color} ${statusCfg.bg}`}
              >
                {statusCfg.label}
              </span>
            </div>
          </div>

          {task.description && (
            <p className="text-xs text-gray-500 truncate">{task.description}</p>
          )}

          <div className="flex items-center gap-3 mt-1.5 text-xs text-gray-600">
            {task.file_paths.length > 0 && (
              <span className="flex items-center gap-1">
                <FolderOpen className="w-3 h-3" />
                {task.file_paths.length} file{task.file_paths.length !== 1 ? "s" : ""}
              </span>
            )}
            <span>{timeAgo(task.updated_at)}</span>
          </div>
        </div>
      </div>

      {/* Expanded detail panel */}
      {expanded && (
        <div className="ml-7 mt-3">
          <TaskDetailPanel task={task} onUpdated={onUpdated} />

          {/* Actions */}
          <div className="flex items-center gap-3 mt-4 pt-3 border-t border-border">
            {task.status !== "dispatched" && task.status !== "completed" && (
              <button
                onClick={() => onDispatch(task)}
                className="flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                Dispatch
              </button>
            )}
            <button
              onClick={() => onDelete(task.id)}
              className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-red-400 transition-colors ml-auto"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
