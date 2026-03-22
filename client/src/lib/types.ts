export type SessionStatus = "active" | "completed" | "error" | "abandoned";
export type AgentStatus = "idle" | "connected" | "working" | "waiting" | "completed" | "error";
export type AgentType = "main" | "subagent";

export interface Session {
  id: string;
  name: string | null;
  status: SessionStatus;
  cwd: string | null;
  model: string | null;
  started_at: string;
  ended_at: string | null;
  metadata: string | null;
  context_window?: number;
  agent_count?: number;
  last_activity?: string;
}

/** Max context window sizes by model pattern (in tokens) */
export function getMaxContextTokens(model: string | null): number {
  if (!model) return 200000;
  const m = model.toLowerCase();
  // [1m] suffix explicitly indicates 1M context
  if (m.includes("[1m]")) return 1000000;
  if (m.includes("opus") && (m.includes("4-6") || m.includes("4-5"))) return 1000000;
  if (m.includes("opus")) return 200000;
  if (m.includes("sonnet")) return 200000;
  if (m.includes("haiku")) return 200000;
  return 200000;
}

export interface Agent {
  id: string;
  session_id: string;
  name: string;
  type: AgentType;
  subagent_type: string | null;
  status: AgentStatus;
  task: string | null;
  current_tool: string | null;
  started_at: string;
  ended_at: string | null;
  updated_at: string;
  parent_agent_id: string | null;
  metadata: string | null;
}

export interface DashboardEvent {
  id: number;
  session_id: string;
  agent_id: string | null;
  event_type: string;
  tool_name: string | null;
  summary: string | null;
  data: string | null;
  created_at: string;
}

export interface Stats {
  total_sessions: number;
  active_sessions: number;
  active_agents: number;
  total_agents: number;
  total_events: number;
  events_today: number;
  ws_connections: number;
  agents_by_status: Record<string, number>;
  sessions_by_status: Record<string, number>;
}

export interface Analytics {
  tokens: {
    total_input: number;
    total_output: number;
    total_cache_read: number;
    total_cache_write: number;
  };
  tool_usage: Array<{ tool_name: string; count: number }>;
  daily_events: Array<{ date: string; count: number }>;
  daily_sessions: Array<{ date: string; count: number }>;
  agent_types: Array<{ subagent_type: string; count: number }>;
  event_types: Array<{ event_type: string; count: number }>;
  avg_events_per_session: number;
  total_subagents: number;
  overview: {
    total_sessions: number;
    active_sessions: number;
    active_agents: number;
    total_agents: number;
    total_events: number;
  };
  agents_by_status: Record<string, number>;
  sessions_by_status: Record<string, number>;
}

export interface ModelPricing {
  model_pattern: string;
  display_name: string;
  input_per_mtok: number;
  output_per_mtok: number;
  cache_read_per_mtok: number;
  cache_write_per_mtok: number;
  updated_at: string;
}

export interface CostBreakdown {
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  cost: number;
  matched_rule: string | null;
}

export interface CostResult {
  total_cost: number;
  breakdown: CostBreakdown[];
}

export interface UsageBucket {
  utilization: number;
  resets_at: string | null;
}

export interface UsageData {
  five_hour: UsageBucket | null;
  seven_day: UsageBucket | null;
  seven_day_sonnet: UsageBucket | null;
  seven_day_opus: UsageBucket | null;
  extra_usage: {
    is_enabled: boolean;
    monthly_limit: number | null;
    used_credits: number | null;
    utilization: number | null;
  } | null;
}

export interface WSMessage {
  type: "session_created" | "session_updated" | "agent_created" | "agent_updated" | "new_event" | "task_queue_updated" | "orchestration_updated" | "task:created" | "task:updated" | "task:deleted" | "task:dispatched";
  data: Session | Agent | DashboardEvent | UserTask | { id: string };
  timestamp: string;
}

export const STATUS_CONFIG: Record<
  AgentStatus,
  { label: string; color: string; bg: string; dot: string }
> = {
  idle: {
    label: "Idle",
    color: "text-gray-400",
    bg: "bg-gray-500/10 border-gray-500/20",
    dot: "bg-gray-400",
  },
  connected: {
    label: "Connected",
    color: "text-blue-400",
    bg: "bg-blue-500/10 border-blue-500/20",
    dot: "bg-blue-400",
  },
  working: {
    label: "Working",
    color: "text-emerald-400",
    bg: "bg-emerald-500/10 border-emerald-500/20",
    dot: "bg-emerald-400",
  },
  waiting: {
    label: "Waiting",
    color: "text-orange-400",
    bg: "bg-orange-500/10 border-orange-500/20",
    dot: "bg-orange-400",
  },
  completed: {
    label: "Completed",
    color: "text-violet-400",
    bg: "bg-violet-500/10 border-violet-500/20",
    dot: "bg-violet-400",
  },
  error: {
    label: "Error",
    color: "text-red-400",
    bg: "bg-red-500/10 border-red-500/20",
    dot: "bg-red-400",
  },
};

export const SESSION_STATUS_CONFIG: Record<
  SessionStatus,
  { label: string; color: string; bg: string }
> = {
  active: {
    label: "Active",
    color: "text-emerald-400",
    bg: "bg-emerald-500/10 border-emerald-500/20",
  },
  completed: {
    label: "Completed",
    color: "text-violet-400",
    bg: "bg-violet-500/10 border-violet-500/20",
  },
  error: { label: "Error", color: "text-red-400", bg: "bg-red-500/10 border-red-500/20" },
  abandoned: {
    label: "Abandoned",
    color: "text-yellow-400",
    bg: "bg-yellow-500/10 border-yellow-500/20",
  },
};

// Orchestration types
export interface OrchestrationSession {
  session_id: string;
  worker_id: string;
  task_id: string | null;
  worker_tier: "executive" | "worker";
  parent_session_id: string | null;
  session_status: string;
  session_name: string;
  created_at: string;
  agents: AgentTreeNode[];
}

export interface AgentTreeNode {
  id: string;
  name: string;
  type: "main" | "subagent";
  status: AgentStatus;
  current_tool: string | null;
  started_at: string;
  ended_at: string | null;
  children: AgentTreeNode[];
}

export interface TaskQueueItem {
  id: string;
  parent_id: string | null;
  title: string;
  status: "pending" | "claimed" | "running" | "completed" | "failed";
  project: string | null;
  created_by: string;
  claimed_by: string | null;
  checkpoint: string | null;
  retry_count: number;
  error: string | null;
  created_at: string;
  updated_at: string;
  sessions: OrchestrationSession[];
  subtasks: TaskQueueItem[];
}

export interface OrchestrationTree {
  tasks: TaskQueueItem[];
}

export interface OrchestrationStats {
  pending: number;
  claimed: number;
  running: number;
  completed: number;
  failed: number;
  active_workers: number;
}

export const TASK_STATUS_CONFIG: Record<string, { label: string; color: string; icon: string }> = {
  pending: { label: "Pending", color: "text-gray-400", icon: "○" },
  claimed: { label: "Claimed", color: "text-blue-400", icon: "◉" },
  running: { label: "Running", color: "text-yellow-400", icon: "⚡" },
  completed: { label: "Completed", color: "text-green-400", icon: "✓" },
  failed: { label: "Failed", color: "text-red-400", icon: "✕" },
};

export interface SecurityAlert {
  timestamp: string;
  session_id: string;
  worker_id: string;
  worker_tier: string;
  alerts: string[];
  tool_context: string | null;
}

export const ALERT_SEVERITY_CONFIG: Record<string, { color: string; bg: string }> = {
  EXFIL: { color: "text-red-400", bg: "bg-red-500/10" },
  L3_ACCESS: { color: "text-orange-400", bg: "bg-orange-500/10" },
  L4_ACCESS: { color: "text-red-400", bg: "bg-red-500/10" },
  GIT_BYPASS: { color: "text-blue-400", bg: "bg-blue-500/10" },
  SECRETS: { color: "text-yellow-400", bg: "bg-yellow-500/10" },
  DESTRUCTIVE: { color: "text-red-400", bg: "bg-red-500/10" },
  PERMISSIONS: { color: "text-orange-400", bg: "bg-orange-500/10" },
};

// --- User Tasks ---

export type TaskPriority = "low" | "medium" | "high" | "critical";
export type TaskStatus = "draft" | "ready" | "dispatched" | "completed" | "archived";
export type TaskTarget = "general" | "executive";

export interface UserTask {
  id: string;
  title: string;
  description: string | null;
  expectations: string | null;
  file_paths: string[];
  project_root: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  target: TaskTarget;
  dispatched_task_id: string | null;
  ai_review_result: AIReviewResult | null;
  created_at: string;
  updated_at: string;
}

export interface ValidationCheck {
  label: string;
  passed: boolean;
  details?: string;
}

export interface ValidationResult {
  checks: ValidationCheck[];
  ready: boolean;
}

export interface AIReviewResult {
  passed: boolean | null;
  suggestions: string[];
  error?: string;
  reviewed_at: string;
}

export interface ProjectInfo {
  name: string;
  path: string;
}

export const TASK_PRIORITY_CONFIG = {
  low:      { label: "Low",      color: "text-gray-400",   bg: "bg-gray-400/10" },
  medium:   { label: "Medium",   color: "text-blue-400",   bg: "bg-blue-400/10" },
  high:     { label: "High",     color: "text-orange-400", bg: "bg-orange-400/10" },
  critical: { label: "Critical", color: "text-red-400",    bg: "bg-red-400/10" },
} as const;

export const USER_TASK_STATUS_CONFIG = {
  draft:      { label: "Draft",      color: "text-gray-400",    bg: "bg-gray-400/10" },
  ready:      { label: "Ready",      color: "text-yellow-400",  bg: "bg-yellow-400/10" },
  dispatched: { label: "Dispatched", color: "text-green-400",   bg: "bg-green-400/10" },
  completed:  { label: "Completed",  color: "text-emerald-400", bg: "bg-emerald-400/10" },
  archived:   { label: "Archived",   color: "text-gray-500",    bg: "bg-gray-500/10" },
} as const;
