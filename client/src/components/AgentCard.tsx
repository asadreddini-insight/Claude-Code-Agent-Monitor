import { Bot, GitBranch, Clock, Wrench, FolderOpen } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { AgentStatusBadge } from "./StatusBadge";
import type { Agent, Session } from "../lib/types";
import { getMaxContextTokens } from "../lib/types";
import { formatDuration, timeAgo } from "../lib/format";

interface AgentCardProps {
  agent: Agent;
  session?: Session | null;
  onClick?: () => void;
}

function formatTokenCount(tokens: number): string {
  if (tokens >= 1000000) return `${(tokens / 1000000).toFixed(1)}M`;
  if (tokens >= 1000) return `${(tokens / 1000).toFixed(0)}K`;
  return String(tokens);
}

function getContextColor(pct: number): string {
  if (pct >= 90) return "bg-red-500";
  if (pct >= 75) return "bg-orange-500";
  if (pct >= 50) return "bg-yellow-500";
  if (pct >= 25) return "bg-emerald-500";
  return "bg-blue-500";
}

function getContextTextColor(pct: number): string {
  if (pct >= 90) return "text-red-400";
  if (pct >= 75) return "text-orange-400";
  if (pct >= 50) return "text-yellow-400";
  return "text-gray-500";
}

export function AgentCard({ agent, session, onClick }: AgentCardProps) {
  const navigate = useNavigate();
  const isActive = agent.status === "working" || agent.status === "connected";
  const isWaiting = agent.status === "waiting";

  const contextTokens = session?.context_window || 0;
  const maxContext = getMaxContextTokens(session?.model || null);
  const contextPct = maxContext > 0 ? Math.min(100, Math.round((contextTokens / maxContext) * 100)) : 0;
  const showContext = agent.type === "main" && contextTokens > 0;

  const cwd = session?.cwd || null;
  const shortCwd = cwd ? cwd.replace(/^\/Users\/[^/]+\//, "~/") : null;

  function handleClick() {
    if (onClick) {
      onClick();
    } else {
      navigate(`/sessions/${agent.session_id}`);
    }
  }

  return (
    <div
      onClick={handleClick}
      className={`card-hover p-4 cursor-pointer animate-fade-in ${
        isWaiting
          ? "border-l-2 border-l-orange-500/50"
          : isActive
            ? "border-l-2 border-l-emerald-500/50"
            : ""
      }`}
    >
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0 ${
              agent.type === "main"
                ? "bg-accent/15 text-accent"
                : "bg-violet-500/15 text-violet-400"
            }`}
          >
            {agent.type === "main" ? (
              <Bot className="w-3.5 h-3.5" />
            ) : (
              <GitBranch className="w-3.5 h-3.5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-gray-200 truncate">{agent.name}</p>
            {agent.subagent_type && (
              <p className="text-[11px] text-gray-500 truncate">{agent.subagent_type}</p>
            )}
          </div>
        </div>
        <AgentStatusBadge status={agent.status} />
      </div>

      {shortCwd && (
        <div className="flex items-center gap-1.5 text-[11px] text-gray-500 mb-2 truncate">
          <FolderOpen className="w-3 h-3 flex-shrink-0" />
          <span className="font-mono truncate">{shortCwd}</span>
        </div>
      )}

      {agent.task && (
        <p className="text-xs text-gray-400 mb-3 line-clamp-2 leading-relaxed">{agent.task}</p>
      )}

      {showContext && (
        <div className="mb-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] text-gray-500 uppercase tracking-wider">Context</span>
            <span className={`text-[10px] font-mono ${getContextTextColor(contextPct)}`}>
              {formatTokenCount(contextTokens)} / {formatTokenCount(maxContext)} ({contextPct}%)
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${getContextColor(contextPct)}`}
              style={{ width: `${contextPct}%` }}
            />
          </div>
        </div>
      )}

      <div className="flex items-center gap-4 text-[11px] text-gray-500">
        {agent.current_tool && (
          <span className="flex items-center gap-1">
            <Wrench className="w-3 h-3" />
            {agent.current_tool}
          </span>
        )}
        {agent.ended_at ? (
          <>
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              ran {formatDuration(agent.started_at, agent.ended_at)}
            </span>
            <span className="text-gray-600">{timeAgo(agent.ended_at)}</span>
          </>
        ) : (
          <span className="flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {timeAgo(agent.updated_at || agent.started_at)}
          </span>
        )}
        <span className="ml-auto font-mono opacity-50">{agent.session_id.slice(0, 8)}</span>
      </div>
    </div>
  );
}
