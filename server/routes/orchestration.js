const { Router } = require("express");
const { stmts, db } = require("../db");

const router = Router();

// GET /api/orchestration/stats — aggregate task queue stats
router.get("/stats", (req, res) => {
  const rows = stmts.taskCacheStats.all();
  const stats = { pending: 0, claimed: 0, running: 0, completed: 0, failed: 0 };
  for (const row of rows) {
    if (stats.hasOwnProperty(row.status)) stats[row.status] = row.count;
  }
  stats.active_workers = (stats.claimed || 0) + (stats.running || 0);
  res.json(stats);
});

// GET /api/orchestration/tree — full agent hierarchy
router.get("/tree", (req, res) => {
  const tasks = stmts.listTaskCache.all();
  const orchSessions = stmts.listOrchestrationSessions.all();

  // Build task tree with linked sessions
  const taskMap = {};
  for (const task of tasks) {
    taskMap[task.id] = {
      ...task,
      sessions: [],
      subtasks: [],
    };
  }

  // Link subtasks to parents
  for (const task of tasks) {
    if (task.parent_id && taskMap[task.parent_id]) {
      taskMap[task.parent_id].subtasks.push(taskMap[task.id]);
    }
  }

  // Link sessions to tasks
  for (const os of orchSessions) {
    const taskId = os.task_id;
    // Find agents for this session
    const agents = stmts.listAgentsBySession?.all(os.session_id) || [];
    const sessionData = {
      ...os,
      agents: agents.map(a => ({
        ...a,
        children: agents.filter(c => c.parent_agent_id === a.id),
      })).filter(a => !a.parent_agent_id), // Only root agents
    };

    if (taskId && taskMap[taskId]) {
      taskMap[taskId].sessions.push(sessionData);
    }
  }

  // Return only root tasks (no parent_id)
  const rootTasks = tasks
    .filter(t => !t.parent_id)
    .map(t => taskMap[t.id]);

  res.json({ tasks: rootTasks });
});

// GET /api/orchestration/task/:taskId — single task detail
router.get("/task/:taskId", (req, res) => {
  const task = stmts.getTaskFromCache.get(req.params.taskId);
  if (!task) return res.status(404).json({ error: "Task not found" });

  const orchSessions = stmts.listOrchestrationSessions.all()
    .filter(os => os.task_id === task.id);

  // Get subtasks
  const subtasks = stmts.listTaskCache.all()
    .filter(t => t.parent_id === task.id);

  res.json({
    ...task,
    sessions: orchSessions,
    subtasks,
  });
});

// GET /api/orchestration/alerts — recent security alerts from hook events
router.get("/alerts", (req, res) => {
  const events = db.prepare(`
    SELECT e.created_at, e.session_id, e.summary, e.data,
           os.worker_id, os.worker_tier
    FROM events e
    LEFT JOIN orchestration_sessions os ON e.session_id = os.session_id
    WHERE json_extract(e.data, '$.security_alerts') IS NOT NULL
    ORDER BY e.created_at DESC
    LIMIT 50
  `).all();

  const alerts = events.map(e => {
    let securityAlerts = [];
    try {
      const data = JSON.parse(e.data);
      securityAlerts = data.security_alerts || [];
    } catch {}
    return {
      timestamp: e.created_at,
      session_id: e.session_id,
      worker_id: e.worker_id || "unknown",
      worker_tier: e.worker_tier || "worker",
      alerts: securityAlerts,
      tool_context: e.summary,
    };
  }).filter(e => e.alerts.length > 0);

  res.json({ alerts, total: alerts.length });
});

module.exports = router;
