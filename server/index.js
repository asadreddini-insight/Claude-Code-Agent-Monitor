if (!process.env.NODE_ENV) process.env.NODE_ENV = "production";

const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const http = require("http");
const { initWebSocket } = require("./websocket");

const sessionsRouter = require("./routes/sessions");
const agentsRouter = require("./routes/agents");
const eventsRouter = require("./routes/events");
const statsRouter = require("./routes/stats");
const hooksRouter = require("./routes/hooks");
const analyticsRouter = require("./routes/analytics");
const pricingRouter = require("./routes/pricing");
const settingsRouter = require("./routes/settings");
const orchestrationRouter = require("./routes/orchestration");
const tasksRouter = require("./routes/tasks");

function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  app.use("/api/sessions", sessionsRouter);
  app.use("/api/agents", agentsRouter);
  app.use("/api/events", eventsRouter);
  app.use("/api/stats", statsRouter);
  app.use("/api/hooks", hooksRouter);
  app.use("/api/analytics", analyticsRouter);
  app.use("/api/pricing", pricingRouter);
  app.use("/api/settings", settingsRouter);
  app.use("/api/orchestration", orchestrationRouter);
  app.use("/api/tasks", tasksRouter);

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // Usage limits — reads the cached data from the status line's API call
  app.get("/api/usage", (_req, res) => {
    // statusline.sh always writes to /tmp/claude/ (not $TMPDIR)
    const cacheFile = "/tmp/claude/statusline-usage-cache.json";
    try {
      if (fs.existsSync(cacheFile)) {
        const data = JSON.parse(fs.readFileSync(cacheFile, "utf8"));
        res.json(data);
      } else {
        res.json(null);
      }
    } catch {
      res.json(null);
    }
  });

  return app;
}

function startServer(app, port) {
  const server = http.createServer(app);
  initWebSocket(server);

  const isProduction = process.env.NODE_ENV === "production";
  if (isProduction) {
    const clientDist = path.join(__dirname, "..", "client", "dist");
    app.use(express.static(clientDist));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

  return new Promise((resolve) => {
    server.listen(port, () => {
      const mode = isProduction ? "production" : "development";
      console.log(`Agent Dashboard server running on http://localhost:${port} (${mode})`);
      if (!isProduction) {
        console.log(`Client dev server expected at http://localhost:5173`);
      }
      resolve(server);
    });
  });
}

if (require.main === module) {
  const PORT = parseInt(process.env.DASHBOARD_PORT || "4820", 10);
  const app = createApp();
  startServer(app, PORT);

  // Auto-install Claude Code hooks on every startup so users don't have to
  try {
    const { installHooks } = require("../scripts/install-hooks");
    installHooks(true);
    console.log("Claude Code hooks auto-configured.");
  } catch {
    // Non-fatal — user can run npm run install-hooks manually
  }

  // Periodic maintenance sweep (every 2 min):
  // 1. Mark abandoned sessions that slipped through event-based detection
  // 2. Scan active sessions' JSONL files for new compaction entries
  //    (/compact fires no hooks, so compaction agents only appear on next hook event
  //    without this scanner)
  const cleanupDb = require("./db");
  const { broadcast } = require("./websocket");
  const { importCompactions, findCompactionsInFile } = require("../scripts/import-history");
  setInterval(
    () => {
      // 1. Stale session cleanup
      const stale = cleanupDb.stmts.findStaleSessions.all("__periodic__", 5);
      const now = new Date().toISOString();
      for (const s of stale) {
        const agents = cleanupDb.stmts.listAgentsBySession.all(s.id);
        for (const agent of agents) {
          if (agent.status !== "completed" && agent.status !== "error") {
            cleanupDb.stmts.updateAgent.run(null, "completed", null, null, now, null, agent.id);
            broadcast("agent_updated", cleanupDb.stmts.getAgent.get(agent.id));
          }
        }
        cleanupDb.stmts.updateSession.run(null, "abandoned", now, null, s.id);
        broadcast("session_updated", cleanupDb.stmts.getSession.get(s.id));
      }

      // 2. Scan active sessions for new compaction entries
      const active = cleanupDb.db
        .prepare(
          "SELECT DISTINCT e.session_id, json_extract(e.data, '$.transcript_path') as tp FROM events e JOIN sessions s ON s.id = e.session_id WHERE s.status = 'active' AND json_extract(e.data, '$.transcript_path') IS NOT NULL GROUP BY e.session_id ORDER BY MAX(e.id) DESC"
        )
        .all();
      for (const row of active) {
        if (!row.tp) continue;
        try {
          const compactions = findCompactionsInFile(row.tp);
          if (compactions.length === 0) continue;
          const mainAgentId = `${row.session_id}-main`;
          const created = importCompactions(cleanupDb, row.session_id, mainAgentId, compactions);
          if (created > 0) {
            broadcast(
              "agent_created",
              cleanupDb.stmts.getAgent.get(
                `${row.session_id}-compact-${compactions[compactions.length - 1].uuid}`
              )
            );
          }
        } catch {
          continue;
        }
      }
    },
    2 * 60 * 1000
  );

  // === Orchestration: Task queue sync ===
  // Polls the task-queue volume every 10 seconds to mirror state into dashboard DB
  const TASK_QUEUE_PATH = process.env.TASK_QUEUE_PATH || null;

  let _tqDatabase;
  try {
    _tqDatabase = require("better-sqlite3");
  } catch {
    try {
      _tqDatabase = require("./compat-sqlite");
    } catch {
      _tqDatabase = null;
    }
  }

  function syncTaskQueue() {
    if (!TASK_QUEUE_PATH || !_tqDatabase) return;
    try {
      if (!fs.existsSync(TASK_QUEUE_PATH)) return;
      // Copy to temp file before opening — VirtioFS (Podman on macOS) doesn't
      // support the file locking SQLite requires on volume mounts
      const os = require("os");
      const tmpPath = path.join(os.tmpdir(), "task-queue-sync.db");
      fs.copyFileSync(TASK_QUEUE_PATH, tmpPath);

      const tqDb = new _tqDatabase(tmpPath, { readonly: true });
      tqDb.pragma("busy_timeout = 2000");

      const tasks = tqDb.prepare("SELECT * FROM tasks").all();
      const upsert = cleanupDb.stmts.upsertTaskCache;

      const sync = cleanupDb.db.transaction(() => {
        for (const t of tasks) {
          upsert.run(t.id, t.parent_id, t.title, t.status, t.project,
            t.created_by, t.claimed_by, t.checkpoint, t.retry_count, t.error,
            t.created_at, t.updated_at);
        }
      });
      sync();
      tqDb.close();
      try { fs.unlinkSync(tmpPath); } catch {}

      broadcast("task_queue_updated", { count: tasks.length });
    } catch (err) {
      if (process.env.NODE_ENV !== "production") {
        console.log("Task queue sync skipped:", err.message);
      }
    }
  }

  if (TASK_QUEUE_PATH) {
    setInterval(syncTaskQueue, 10000);
    syncTaskQueue();
    console.log(`Task queue polling: ${TASK_QUEUE_PATH}`);
  }

  // Sync user task statuses from task_queue_cache (runs regardless of TASK_QUEUE_PATH)
  setInterval(() => {
    try {
      const dispatchedTasks = cleanupDb.stmts.listUserTasksByStatus.all("dispatched", 100, 0);
      for (const ut of dispatchedTasks) {
        if (!ut.dispatched_task_id) continue;
        const cached = cleanupDb.stmts.getTaskFromCache.get(ut.dispatched_task_id);
        if (cached && cached.status === "completed") {
          cleanupDb.stmts.syncUserTaskStatus.run("completed", ut.dispatched_task_id);
          broadcast("task:updated", { id: ut.id, status: "completed" });
        } else if (cached && cached.status === "failed") {
          cleanupDb.stmts.syncUserTaskStatus.run("ready", ut.dispatched_task_id);
          broadcast("task:updated", { id: ut.id, status: "ready" });
        }
      }
    } catch (err) {
      if (process.env.NODE_ENV !== "production") {
        console.error("User task sync error:", err.message);
      }
    }
  }, 10000);

  // === Orchestration: Checkpoint watcher ===
  // Watches _Claude/checkpoints/ for real-time phase progress updates
  const VAULT_CHECKPOINT_DIR = process.env.VAULT_CHECKPOINT_DIR || null;

  if (VAULT_CHECKPOINT_DIR && fs.existsSync(VAULT_CHECKPOINT_DIR)) {
    fs.watch(VAULT_CHECKPOINT_DIR, { recursive: true }, (eventType, filename) => {
      if (filename?.endsWith("checkpoint.yaml") || filename?.endsWith("checkpoint.yml")) {
        const fullPath = path.join(VAULT_CHECKPOINT_DIR, filename);
        const taskId = path.basename(path.dirname(fullPath));
        try {
          const content = fs.readFileSync(fullPath, "utf8");
          broadcast("checkpoint_updated", { task_id: taskId, raw: content });
        } catch {}
      }
    });
    console.log(`Checkpoint watcher: ${VAULT_CHECKPOINT_DIR}`);
  }

  // Auto-import legacy sessions and backfill compaction tracking on startup
  const { importAllSessions, backfillCompactions } = require("../scripts/import-history");
  const dbModule = require("./db");
  importAllSessions(dbModule)
    .then(({ imported, skipped, errors }) => {
      if (imported > 0) console.log(`Imported ${imported} legacy sessions from ~/.claude/`);
      if (errors > 0) console.log(`${errors} session files had errors during import`);
    })
    .then(() => backfillCompactions(dbModule))
    .then(({ backfilled }) => {
      if (backfilled > 0) console.log(`Backfilled ${backfilled} compaction events from ~/.claude/`);
    })
    .catch(() => {
      // Non-fatal — legacy import is best-effort
    });
}

module.exports = { createApp, startServer };
