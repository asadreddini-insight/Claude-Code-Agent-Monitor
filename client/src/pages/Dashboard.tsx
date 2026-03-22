import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  FolderOpen,
  Bot,
  Zap,
  DollarSign,
  Activity,
  ArrowRight,
  RefreshCw,
  GitBranch,
  ChevronDown,
  ChevronRight,
  Gauge,
  ListTodo,
  Server,
  CheckCircle2,
  ShieldAlert,
  ExternalLink,
} from "lucide-react";
import { api } from "../lib/api";
import { eventBus } from "../lib/eventBus";
import { TaskDashboardWidget } from "../components/TaskDashboardWidget";
import { StatCard } from "../components/StatCard";
import { AgentCard } from "../components/AgentCard";
import { AgentStatusBadge } from "../components/StatusBadge";
import { EmptyState } from "../components/EmptyState";
import { timeAgo, fmt, fmtCost } from "../lib/format";
import type { Stats, Agent, Session, DashboardEvent, WSMessage, UsageData, OrchestrationStats, TaskQueueItem, SecurityAlert } from "../lib/types";
import { TASK_STATUS_CONFIG } from "../lib/types";

const DEFAULT_ORCH_STATS: OrchestrationStats = { pending: 0, claimed: 0, running: 0, completed: 0, failed: 0, active_workers: 0 };

export function Dashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<Stats | null>(null);
  const [activeAgents, setActiveAgents] = useState<Agent[]>([]);
  const [recentEvents, setRecentEvents] = useState<DashboardEvent[]>([]);
  const [totalCost, setTotalCost] = useState<number | null>(null);
  const [allSubagents, setAllSubagents] = useState<Agent[]>([]);
  const [sessionsMap, setSessionsMap] = useState<Map<string, Session>>(new Map());
  const [expandedAgents, setExpandedAgents] = useState<Set<string>>(new Set());
  const [usage, setUsage] = useState<UsageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [orchStats, setOrchStats] = useState<OrchestrationStats>(DEFAULT_ORCH_STATS);
  const [orchTasks, setOrchTasks] = useState<TaskQueueItem[]>([]);
  const [securityAlerts, setSecurityAlerts] = useState<SecurityAlert[]>([]);

  const load = useCallback(async () => {
    try {
      const [statsRes, workingRes, connectedRes, idleRes, waitingRes, eventsRes, costRes, usageRes, orchStatsRes, orchTreeRes, alertsRes] =
        await Promise.all([
          api.stats.get(),
          api.agents.list({ status: "working", limit: 20 }),
          api.agents.list({ status: "connected", limit: 20 }),
          api.agents.list({ status: "idle", limit: 20 }),
          api.agents.list({ status: "waiting", limit: 20 }),
          api.events.list({ limit: 15 }),
          api.pricing.totalCost(),
          api.usage.get().catch(() => null),
          fetch("/api/orchestration/stats").then(r => r.json()).catch(() => DEFAULT_ORCH_STATS),
          fetch("/api/orchestration/tree").then(r => r.json()).catch(() => ({ tasks: [] })),
          fetch("/api/orchestration/alerts").then(r => r.json()).catch(() => ({ alerts: [] })),
        ]);
      setUsage(usageRes);
      setOrchStats(orchStatsRes ?? DEFAULT_ORCH_STATS);
      setOrchTasks((orchTreeRes?.tasks ?? []) as TaskQueueItem[]);
      setSecurityAlerts((alertsRes?.alerts ?? []) as SecurityAlert[]);
      setStats(statsRes);
      const active = [
        ...workingRes.agents,
        ...connectedRes.agents,
        ...waitingRes.agents,
        ...idleRes.agents,
      ];
      setActiveAgents(active);
      setRecentEvents(eventsRes.events);
      setTotalCost(costRes.total_cost);
      setError(null);

      // Fetch all subagents and session data for each active main agent's session
      const activeSessionIds = [
        ...new Set(active.filter((a) => a.type === "main").map((a) => a.session_id)),
      ];
      const [subagentResults, sessionResults] = await Promise.all([
        Promise.all(
          activeSessionIds.map((sid) => api.agents.list({ session_id: sid, limit: 100 }))
        ),
        Promise.all(activeSessionIds.map((sid) => api.sessions.get(sid))),
      ]);
      const subs = subagentResults.flatMap((r) => r.agents).filter((a) => a.type === "subagent");
      setAllSubagents(subs);
      const sMap = new Map<string, Session>();
      for (const r of sessionResults) {
        if (r.session) sMap.set(r.session.id, r.session);
      }
      setSessionsMap(sMap);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data");
    }
  }, []);

  useEffect(() => {
    load();
    const interval = setInterval(load, 10000);
    return () => clearInterval(interval);
  }, [load]);

  // Auto-expand agents with active subagents
  useEffect(() => {
    const parentsWithActive = new Set<string>();
    for (const a of allSubagents) {
      if (a.parent_agent_id && (a.status === "working" || a.status === "connected")) {
        parentsWithActive.add(a.parent_agent_id);
      }
    }
    if (parentsWithActive.size > 0) {
      setExpandedAgents((prev) => new Set([...prev, ...parentsWithActive]));
    }
  }, [allSubagents]);

  useEffect(() => {
    return eventBus.subscribe((msg: WSMessage) => {
      if (
        msg.type === "agent_created" ||
        msg.type === "agent_updated" ||
        msg.type === "session_created" ||
        msg.type === "session_updated" ||
        msg.type === "task_queue_updated" ||
        msg.type === "orchestration_updated"
      ) {
        load();
      }
      if (msg.type === "new_event") {
        setRecentEvents((prev) => [msg.data as DashboardEvent, ...prev.slice(0, 14)]);
      }
    });
  }, [load]);

  if (error) {
    return (
      <div className="text-center py-20">
        <p className="text-red-400 mb-2">Failed to connect to server</p>
        <p className="text-sm text-gray-500">{error}</p>
        <button onClick={load} className="btn-primary mt-4">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-gray-100 mb-1">Control Centre</h2>
          <p className="text-sm text-gray-500">Unified view of agents, workers, tasks, and security</p>
        </div>
        <button onClick={load} className="btn-ghost flex-shrink-0">
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {/* Worker Architecture */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Task Queue" value={orchStats.pending + orchStats.running} icon={ListTodo}
          trend={`${orchStats.pending} pending · ${orchStats.running} running`} accentColor="text-violet-400" />
        <StatCard label="Active Workers" value={orchStats.active_workers} icon={Server} accentColor="text-blue-400" />
        <StatCard label="Completed Tasks" value={orchStats.completed} icon={CheckCircle2} accentColor="text-emerald-400"
          trend={orchStats.failed > 0 ? `${orchStats.failed} failed` : undefined} />
        <StatCard label="Security Alerts" value={securityAlerts.length} icon={ShieldAlert}
          accentColor={securityAlerts.length > 0 ? "text-red-400" : "text-emerald-400"} />
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <StatCard
          label="Total Sessions"
          value={stats ? fmt(stats.total_sessions) : "-"}
          raw={stats ? stats.total_sessions.toLocaleString() : undefined}
          icon={FolderOpen}
          trend={stats ? `${stats.active_sessions} active` : undefined}
        />
        <StatCard
          label="Active Agents"
          value={stats?.active_agents ?? "-"}
          icon={Bot}
          accentColor="text-emerald-400"
        />
        <StatCard
          label="Active Subagents"
          value={
            allSubagents.filter((a) => a.status === "working" || a.status === "connected").length
          }
          icon={GitBranch}
          accentColor="text-violet-400"
          trend={`${allSubagents.length} total`}
        />
        <StatCard
          label="Events Today"
          value={stats ? fmt(stats.events_today) : "-"}
          raw={stats ? stats.events_today.toLocaleString() : undefined}
          icon={Zap}
          accentColor="text-yellow-400"
        />
        <StatCard
          label="Total Events"
          value={stats ? fmt(stats.total_events) : "-"}
          raw={stats ? stats.total_events.toLocaleString() : undefined}
          icon={Activity}
          accentColor="text-violet-400"
        />
        <StatCard
          label="Total Cost"
          value={totalCost !== null ? fmtCost(totalCost) : "-"}
          raw={
            totalCost !== null
              ? `$${totalCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
              : undefined
          }
          icon={DollarSign}
          accentColor="text-emerald-400"
        />
      </div>

      {/* Usage limits */}
      {usage && (
        <div>
          <h3 className="text-sm font-medium text-gray-300 mb-4 flex items-center gap-2">
            <Gauge className="w-4 h-4" />
            Usage Limits
          </h3>
          <div className="grid grid-cols-2 gap-4">
            {(() => {
              const buckets: Array<{
                label: string;
                bucket: { utilization: number; resets_at: string | null } | null;
                resetStyle: "time" | "datetime";
              }> = [
                { label: "5-Hour", bucket: usage?.five_hour ?? null, resetStyle: "time" },
                { label: "7-Day", bucket: usage?.seven_day ?? null, resetStyle: "datetime" },
              ];

              return (
                <>
                  {buckets.map(({ label, bucket, resetStyle }) => {
                    const pct = bucket ? Math.round(bucket.utilization) : 0;
                    const hasData = bucket !== null && bucket !== undefined;
                    const barColor =
                      pct >= 90 ? "bg-red-500" : pct >= 70 ? "bg-orange-500" : pct >= 50 ? "bg-yellow-500" : "bg-emerald-500";
                    const textColor =
                      pct >= 90 ? "text-red-400" : pct >= 70 ? "text-orange-400" : pct >= 50 ? "text-yellow-400" : "text-emerald-400";

                    const resetTime = bucket?.resets_at
                      ? (() => {
                          try {
                            const d = new Date(bucket.resets_at);
                            if (resetStyle === "time")
                              return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                            return (
                              d.toLocaleDateString([], { month: "short", day: "numeric" }) +
                              ", " +
                              d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                            );
                          } catch {
                            return null;
                          }
                        })()
                      : null;

                    return (
                      <div key={label} className="card p-4">
                        <div className="text-[11px] font-medium text-gray-500 uppercase tracking-wider mb-2">
                          {label}
                        </div>
                        <div className="flex items-end gap-1.5 mb-2">
                          <span className={`text-xl font-semibold ${hasData ? textColor : "text-gray-600"}`}>
                            {hasData ? `${pct}%` : "-"}
                          </span>
                        </div>
                        {hasData && (
                          <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden mb-1.5">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        )}
                        {resetTime && (
                          <p className="text-[10px] text-gray-600">
                            Resets {resetTime}
                          </p>
                        )}
                      </div>
                    );
                  })}

                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* Quick Links */}
      <div className="flex gap-2 flex-wrap">
        <button onClick={() => navigate("/orchestration")} className="btn-ghost text-xs flex items-center gap-1.5">
          <GitBranch className="w-3.5 h-3.5 text-violet-400" /> Orchestration View
          <ExternalLink className="w-3 h-3" />
        </button>
        {securityAlerts.length > 0 && (
          <button onClick={() => navigate("/orchestration")} className="btn-ghost text-xs text-red-400 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5" /> {securityAlerts.length} Security Alert{securityAlerts.length !== 1 ? "s" : ""}
            <ExternalLink className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Active Tasks Mini-View */}
      {orchTasks.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-medium text-gray-300 flex items-center gap-2">
              <ListTodo className="w-4 h-4 text-violet-400" />
              Active Tasks
            </h3>
            <button onClick={() => navigate("/orchestration")} className="btn-ghost text-xs flex items-center gap-1">
              View Tree <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {orchTasks.filter(t => t.status === "running" || t.status === "claimed").slice(0, 6).map(task => {
              const statusCfg = TASK_STATUS_CONFIG[task.status] ?? { icon: "○", color: "text-gray-400", label: task.status };
              return (
                <div key={task.id} className="card p-3 hover:bg-surface-2/50 cursor-pointer" onClick={() => navigate("/orchestration")}>
                  <div className="flex items-center gap-2 mb-1">
                    <span className={statusCfg.color}>{statusCfg.icon}</span>
                    <span className="text-xs text-gray-200 truncate font-medium">{task.title}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-gray-500">
                    {task.checkpoint && <span>Phase: {task.checkpoint}</span>}
                    <span>{task.sessions?.length || 0} agent{(task.sessions?.length || 0) !== 1 ? "s" : ""}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* My Tasks */}
      <TaskDashboardWidget onReload={load} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Active agents */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium text-gray-300">Active Agents</h3>
            <button onClick={() => navigate("/kanban")} className="btn-ghost text-xs">
              View Board <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {activeAgents.length === 0 ? (
            <EmptyState
              icon={Bot}
              title="No active agents"
              description="Agents will appear here when a Claude Code session is running."
            />
          ) : (
            <div className="space-y-2">
              {activeAgents
                .filter((a) => a.type === "main")
                .slice(0, 5)
                .map((main) => {
                  const children = allSubagents.filter((a) => a.parent_agent_id === main.id);
                  const isExpanded = expandedAgents.has(main.id);
                  const hasChildren = children.length > 0;
                  const activeCount = children.filter(
                    (c) => c.status === "working" || c.status === "connected"
                  ).length;

                  return (
                    <div key={main.id}>
                      <div className="flex items-center gap-1">
                        {hasChildren ? (
                          <button
                            onClick={() =>
                              setExpandedAgents((prev) => {
                                const next = new Set(prev);
                                if (next.has(main.id)) next.delete(main.id);
                                else next.add(main.id);
                                return next;
                              })
                            }
                            className="p-1 text-gray-500 hover:text-gray-300 transition-colors"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>
                        ) : (
                          <span className="flex items-center justify-center w-6">
                            <span className="w-1.5 h-1.5 rounded-full bg-gray-600" />
                          </span>
                        )}
                        <div className="flex-1">
                          <AgentCard agent={main} session={sessionsMap.get(main.session_id)} />
                        </div>
                      </div>

                      {hasChildren && isExpanded && (
                        <div className="ml-6 mt-1 space-y-1 border-l-2 border-violet-500/20 pl-3">
                          {children.map((sub) => (
                            <div key={sub.id} className="flex items-center gap-2">
                              <GitBranch className="w-3 h-3 text-violet-400 flex-shrink-0" />
                              <div className="flex-1">
                                <AgentCard agent={sub} session={sessionsMap.get(sub.session_id)} />
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {hasChildren && !isExpanded && (
                        <button
                          onClick={() => setExpandedAgents((prev) => new Set([...prev, main.id]))}
                          className="ml-7 mt-1 text-[11px] text-violet-400 hover:text-violet-300 transition-colors"
                        >
                          {children.length} subagent{children.length !== 1 ? "s" : ""}
                          {activeCount > 0 && (
                            <span className="text-emerald-400 ml-1">({activeCount} active)</span>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              {/* Show active subagents whose parent isn't in the active main agents list */}
              {(() => {
                const mainIds = new Set(
                  activeAgents.filter((a) => a.type === "main").map((a) => a.id)
                );
                return activeAgents
                  .filter(
                    (a) =>
                      a.type === "subagent" &&
                      (!a.parent_agent_id || !mainIds.has(a.parent_agent_id))
                  )
                  .map((agent) => (
                    <div key={agent.id} className="ml-7">
                      <AgentCard agent={agent} />
                    </div>
                  ));
              })()}
            </div>
          )}
        </div>

        {/* Recent activity */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium text-gray-300">Recent Activity</h3>
            <button onClick={() => navigate("/activity")} className="btn-ghost text-xs">
              View All <ArrowRight className="w-3 h-3" />
            </button>
          </div>
          {recentEvents.length === 0 ? (
            <EmptyState
              icon={Activity}
              title="No activity yet"
              description="Events from Claude Code sessions will stream here in real-time."
            />
          ) : (
            <div className="card divide-y divide-border">
              {recentEvents.slice(0, 8).map((event, i) => (
                <div
                  key={event.id ?? i}
                  className="px-4 py-3 flex items-center gap-3 hover:bg-surface-4 transition-colors cursor-pointer"
                  onClick={() => navigate(`/sessions/${event.session_id}`)}
                >
                  <AgentStatusBadge
                    status={
                      event.event_type === "Stop"
                        ? "completed"
                        : event.event_type === "PreToolUse"
                          ? "working"
                          : "connected"
                    }
                  />
                  <span className="text-sm text-gray-300 truncate flex-1">
                    {event.summary || event.event_type}
                  </span>
                  {event.tool_name && (
                    <span className="text-[11px] text-gray-500 font-mono">{event.tool_name}</span>
                  )}
                  <span className="text-[11px] text-gray-600 flex-shrink-0">
                    {timeAgo(event.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
