import { Server, Bot, Cpu, GitBranch } from "lucide-react";
import { AgentStatusBadge } from "./StatusBadge";
import { STATUS_CONFIG, TASK_STATUS_CONFIG } from "../lib/types";
import type { TaskQueueItem, OrchestrationSession, AgentTreeNode } from "../lib/types";

interface AgentTreeProps {
  tasks: TaskQueueItem[];
  onSelectTask?: (taskId: string) => void;
}

/* ── Shared card wrapper ─────────────────────────────────────── */

function OrgChartNode({
  icon,
  label,
  sublabel,
  tool,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  sublabel?: React.ReactNode;
  tool?: string | null;
  onClick?: () => void;
}) {
  return (
    <div
      className={`relative bg-[#251D2A] border border-white/5 rounded-lg px-3 py-2 min-w-[140px] max-w-[200px] cursor-pointer
        hover:border-white/15 transition-colors ${onClick ? "" : ""}`}
      onClick={onClick}
    >
      <div className="flex items-center gap-2">
        {icon}
        <span className="text-xs text-gray-200 truncate font-medium flex-1">{label}</span>
      </div>
      {sublabel && <div className="mt-1 flex items-center gap-1.5">{sublabel}</div>}
      {tool && (
        <div className="mt-1 text-[10px] font-mono text-gray-500 truncate">{tool}</div>
      )}
    </div>
  );
}

/* ── Connecting-lines container for children ─────────────────── */

function OrgChartChildren({ children }: { children: React.ReactNode[] | React.ReactNode }) {
  const items = Array.isArray(children) ? children : [children];
  const filtered = items.filter(Boolean);
  if (filtered.length === 0) return null;

  return (
    <div className="flex flex-col items-center">
      {/* Vertical line down from parent */}
      <div className="w-px h-5 bg-white/10" />
      {/* Horizontal connector + children */}
      <div className="relative flex items-start">
        {filtered.length > 1 && (
          <div
            className="absolute top-0 border-t border-white/10"
            style={{
              left: `calc(${(100 / filtered.length / 2)}%)`,
              right: `calc(${(100 / filtered.length / 2)}%)`,
            }}
          />
        )}
        {filtered.map((child, i) => (
          <div key={i} className="flex flex-col items-center px-2">
            {/* Vertical stub up to the horizontal connector */}
            {filtered.length > 1 && <div className="w-px h-3 bg-white/10" />}
            {filtered.length === 1 && <div className="w-px h-0" />}
            {child}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── Agent node (leaf or recursive for subagents) ──────────── */

function AgentCard({ node }: { node: AgentTreeNode }) {
  const config = STATUS_CONFIG[node.status];

  const card = (
    <OrgChartNode
      icon={<Cpu className={`w-3.5 h-3.5 flex-shrink-0 ${config.color}`} />}
      label={node.name}
      sublabel={<AgentStatusBadge status={node.status} pulse={false} />}
      tool={node.status === "working" ? node.current_tool : undefined}
    />
  );

  if (node.children.length === 0) return card;

  return (
    <div className="flex flex-col items-center">
      {card}
      <OrgChartChildren>
        {node.children.map((child) => (
          <AgentCard key={child.id} node={child} />
        ))}
      </OrgChartChildren>
    </div>
  );
}

/* ── Session node ──────────────────────────────────────────── */

function SessionCard({ session }: { session: OrchestrationSession }) {
  const isExecutive = session.worker_tier === "executive";

  return (
    <div className="flex flex-col items-center">
      <OrgChartNode
        icon={
          isExecutive ? (
            <Server className="w-3.5 h-3.5 flex-shrink-0 text-blue-400" />
          ) : (
            <Bot className="w-3.5 h-3.5 flex-shrink-0 text-violet-400" />
          )
        }
        label={session.worker_id}
        sublabel={
          <>
            <span
              className={`badge text-[10px] ${
                isExecutive
                  ? "bg-blue-500/10 border-blue-500/20 text-blue-400"
                  : "bg-violet-500/10 border-violet-500/20 text-violet-400"
              }`}
            >
              {isExecutive ? "executive" : "worker"}
            </span>
            <span
              className={`text-[10px] ${
                session.session_status === "active" ? "text-emerald-400" : "text-gray-500"
              }`}
            >
              {session.session_status}
            </span>
          </>
        }
      />
      {session.agents.length > 0 && (
        <OrgChartChildren>
          {session.agents.map((agent) => (
            <AgentCard key={agent.id} node={agent} />
          ))}
        </OrgChartChildren>
      )}
    </div>
  );
}

/* ── Task node (top level, recursive for subtasks) ──────────── */

function TaskCard({
  task,
  onSelectTask,
}: {
  task: TaskQueueItem;
  onSelectTask?: (taskId: string) => void;
}) {
  const statusCfg = TASK_STATUS_CONFIG[task.status] ?? {
    label: task.status,
    color: "text-gray-400",
    icon: "○",
  };

  // Collect all children: sessions first, then subtasks
  const childNodes: React.ReactNode[] = [];

  for (const session of task.sessions) {
    childNodes.push(<SessionCard key={session.session_id} session={session} />);
  }

  for (const subtask of task.subtasks) {
    childNodes.push(
      <TaskCard key={subtask.id} task={subtask} onSelectTask={onSelectTask} />
    );
  }

  return (
    <div className="flex flex-col items-center">
      <OrgChartNode
        icon={
          <GitBranch className={`w-3.5 h-3.5 flex-shrink-0 ${statusCfg.color}`} />
        }
        label={task.title}
        sublabel={
          <>
            <span className={`text-[10px] ${statusCfg.color}`}>{statusCfg.icon}</span>
            <span className={`text-[10px] ${statusCfg.color}`}>{statusCfg.label}</span>
          </>
        }
        onClick={() => onSelectTask?.(task.id)}
      />
      {childNodes.length > 0 && (
        <OrgChartChildren>{childNodes}</OrgChartChildren>
      )}
    </div>
  );
}

/* ── Main export ───────────────────────────────────────────── */

export function AgentTree({ tasks, onSelectTask }: AgentTreeProps) {
  if (tasks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-gray-500">
        <Bot className="w-8 h-8 mb-3 opacity-30" />
        <p className="text-sm">No active tasks</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <div className="inline-flex gap-8 p-4 min-w-fit">
        {tasks.map((task) => (
          <TaskCard key={task.id} task={task} onSelectTask={onSelectTask} />
        ))}
      </div>
    </div>
  );
}
