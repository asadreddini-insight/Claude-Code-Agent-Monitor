import { useState } from "react";
import { ChevronDown, ChevronRight, Server, Bot, Cpu } from "lucide-react";
import { AgentStatusBadge } from "./StatusBadge";
import { STATUS_CONFIG, TASK_STATUS_CONFIG } from "../lib/types";
import type { TaskQueueItem, OrchestrationSession, AgentTreeNode } from "../lib/types";

interface AgentTreeProps {
  tasks: TaskQueueItem[];
  onSelectTask?: (taskId: string) => void;
}

interface AgentNodeProps {
  node: AgentTreeNode;
  depth: number;
}

function AgentNode({ node, depth }: AgentNodeProps) {
  const [expanded, setExpanded] = useState(
    node.status === "working" || node.status === "connected" || node.status === "waiting"
  );
  const hasChildren = node.children.length > 0;
  const config = STATUS_CONFIG[node.status];

  return (
    <div className="select-none">
      <div
        className={`flex items-center gap-1.5 py-1 px-2 rounded hover:bg-surface-2/50 cursor-pointer group`}
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={() => hasChildren && setExpanded((e) => !e)}
      >
        <span className="w-3.5 flex-shrink-0 text-gray-600">
          {hasChildren ? (
            expanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )
          ) : null}
        </span>

        <Cpu className={`w-3.5 h-3.5 flex-shrink-0 ${config.color}`} />

        <span className="text-xs text-gray-300 truncate flex-1">{node.name}</span>

        {node.current_tool && node.status === "working" && (
          <span className="text-[10px] font-mono text-gray-500 truncate max-w-[120px]">
            {node.current_tool}
          </span>
        )}

        <AgentStatusBadge status={node.status} pulse={false} />
      </div>

      {expanded && hasChildren && (
        <div>
          {node.children.map((child) => (
            <AgentNode key={child.id} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

interface SessionNodeProps {
  session: OrchestrationSession;
  depth: number;
}

function SessionNode({ session, depth }: SessionNodeProps) {
  const [expanded, setExpanded] = useState(session.session_status === "active");
  const hasChildren = session.agents.length > 0;
  const isExecutive = session.worker_tier === "executive";

  return (
    <div className="select-none">
      <div
        className="flex items-center gap-1.5 py-1 px-2 rounded hover:bg-surface-2/50 cursor-pointer"
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={() => hasChildren && setExpanded((e) => !e)}
      >
        <span className="w-3.5 flex-shrink-0 text-gray-600">
          {hasChildren ? (
            expanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )
          ) : null}
        </span>

        {isExecutive ? (
          <Server className="w-3.5 h-3.5 flex-shrink-0 text-blue-400" />
        ) : (
          <Bot className="w-3.5 h-3.5 flex-shrink-0 text-violet-400" />
        )}

        <span className="text-xs text-gray-300 truncate flex-1 font-mono">
          {session.worker_id}
        </span>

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
          className={`text-[10px] ml-1 ${
            session.session_status === "active" ? "text-emerald-400" : "text-gray-500"
          }`}
        >
          {session.session_status}
        </span>
      </div>

      {expanded && hasChildren && (
        <div>
          {session.agents.map((agent) => (
            <AgentNode key={agent.id} node={agent} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

interface TaskNodeProps {
  task: TaskQueueItem;
  depth: number;
  onSelectTask?: (taskId: string) => void;
}

function TaskNode({ task, depth, onSelectTask }: TaskNodeProps) {
  const [expanded, setExpanded] = useState(task.status === "running" || task.status === "claimed");
  const hasChildren = task.sessions.length > 0 || task.subtasks.length > 0;
  const statusCfg = TASK_STATUS_CONFIG[task.status] ?? { label: task.status, color: "text-gray-400", icon: "○" };

  return (
    <div className="select-none">
      <div
        className="flex items-center gap-1.5 py-1.5 px-2 rounded hover:bg-surface-2/50 cursor-pointer"
        style={{ paddingLeft: `${depth * 16 + 8}px` }}
        onClick={() => {
          if (hasChildren) setExpanded((e) => !e);
          onSelectTask?.(task.id);
        }}
      >
        <span className="w-3.5 flex-shrink-0 text-gray-600">
          {hasChildren ? (
            expanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )
          ) : null}
        </span>

        <span className={`text-sm flex-shrink-0 ${statusCfg.color}`}>{statusCfg.icon}</span>

        <span className="text-xs text-gray-200 truncate flex-1 font-medium">{task.title}</span>

        {task.checkpoint && (
          <span className="text-[10px] text-gray-500 truncate max-w-[100px]">{task.checkpoint}</span>
        )}

        <span className={`text-[10px] badge ml-1 ${statusCfg.color} bg-transparent border-transparent`}>
          {statusCfg.label}
        </span>
      </div>

      {expanded && (
        <div>
          {task.sessions.map((session) => (
            <SessionNode key={session.session_id} session={session} depth={depth + 1} />
          ))}
          {task.subtasks.map((subtask) => (
            <TaskNode key={subtask.id} task={subtask} depth={depth + 1} onSelectTask={onSelectTask} />
          ))}
        </div>
      )}
    </div>
  );
}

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
    <div className="text-sm">
      {tasks.map((task) => (
        <TaskNode key={task.id} task={task} depth={0} onSelectTask={onSelectTask} />
      ))}
    </div>
  );
}
