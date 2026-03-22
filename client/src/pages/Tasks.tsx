import { useEffect, useState, useCallback } from "react";
import { RefreshCw, ListTodo } from "lucide-react";
import { api } from "../lib/api";
import { eventBus } from "../lib/eventBus";
import { TaskCard } from "../components/TaskCard";
import { TaskQuickAdd } from "../components/TaskQuickAdd";
import { DispatchModal } from "../components/DispatchModal";
import { EmptyState } from "../components/EmptyState";
import type { UserTask, TaskStatus, WSMessage } from "../lib/types";

const TABS: { label: string; status: TaskStatus | null }[] = [
  { label: "All", status: null },
  { label: "Draft", status: "draft" },
  { label: "Ready", status: "ready" },
  { label: "Dispatched", status: "dispatched" },
  { label: "Completed", status: "completed" },
];

export function Tasks() {
  const [tasks, setTasks] = useState<UserTask[]>([]);
  const [activeTab, setActiveTab] = useState<TaskStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dispatchTarget, setDispatchTarget] = useState<UserTask | null>(null);

  const load = useCallback(async () => {
    try {
      const params: { status?: string } = {};
      if (activeTab) params.status = activeTab;
      const { tasks: loaded } = await api.tasks.list(params);
      setTasks(loaded);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tasks");
    }
  }, [activeTab]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    return eventBus.subscribe((msg: WSMessage) => {
      if (
        msg.type === "task:created" ||
        msg.type === "task:updated" ||
        msg.type === "task:deleted" ||
        msg.type === "task:dispatched"
      ) {
        load();
      }
    });
  }, [load]);

  const handleTaskUpdated = (updated: UserTask) => {
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const handleDelete = async (id: string) => {
    try {
      await api.tasks.delete(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      console.error("Failed to delete:", err);
    }
  };

  const handleDispatched = (updated: UserTask) => {
    setDispatchTarget(null);
    setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
        <div>
          <h2 className="text-xl font-semibold text-gray-100 mb-1">Tasks</h2>
          <p className="text-sm text-gray-500">
            Capture, refine, and dispatch tasks to agents
          </p>
        </div>
        <button onClick={load} className="btn-ghost flex items-center gap-2 text-sm">
          <RefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      <div className="mb-6">
        <TaskQuickAdd onCreated={(task) => setTasks((prev) => [task, ...prev])} />
      </div>

      <div className="flex gap-2 mb-6">
        {TABS.map(({ label, status }) => (
          <button
            key={label}
            onClick={() => setActiveTab(status)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
              activeTab === status
                ? "border-accent/30 bg-accent/10 text-accent"
                : "border-border bg-surface-2 text-gray-400 hover:text-gray-200"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="text-sm text-red-400 mb-4">{error}</p>}

      {tasks.length === 0 ? (
        <EmptyState
          icon={ListTodo}
          title="No tasks yet"
          description="Use the quick add bar above to capture your first task"
        />
      ) : (
        <div className="space-y-3">
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              onUpdated={handleTaskUpdated}
              onDelete={handleDelete}
              onDispatch={setDispatchTarget}
            />
          ))}
        </div>
      )}

      {dispatchTarget && (
        <DispatchModal
          task={dispatchTarget}
          onClose={() => setDispatchTarget(null)}
          onDispatched={handleDispatched}
        />
      )}
    </div>
  );
}
