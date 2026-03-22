const { Router } = require("express");
const crypto = require("crypto");
const path = require("path");
const fs = require("fs");
const { execFile } = require("child_process");
const { stmts } = require("../db");
const { broadcast } = require("../websocket");

const router = Router();

const REPOS_DIR = path.join(
  process.env.HOME || process.env.USERPROFILE || "/",
  "Documents",
  "github-repos"
);

// Helper: parse task row (deserialize JSON fields)
function parseTask(row) {
  if (!row) return null;
  return {
    ...row,
    file_paths: row.file_paths ? JSON.parse(row.file_paths) : [],
    ai_review_result: row.ai_review_result ? JSON.parse(row.ai_review_result) : null,
  };
}

const AI_REVIEW_TIMEOUT = 60000;

const AI_REVIEW_PROMPT_TEMPLATE = `You are reviewing a task before it gets dispatched to an AI executive agent.
Assess whether the task has enough context for an agent to successfully deliver.

Task: {title}
Description: {description}
Expectations: {expectations}
File paths: {file_paths}

--- File contents ---
{file_snippets}
---

Respond with JSON only:
{
  "passed": true/false,
  "suggestions": ["suggestion 1", "suggestion 2"]
}

Return passed=true if the task is clear enough to dispatch.
Return passed=false with suggestions if critical context is missing.`;

function buildReviewPrompt(task) {
  let fileSnippets = "";
  for (const filePath of task.file_paths) {
    try {
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, "utf8");
        const lines = content.split("\n").slice(0, 100).join("\n");
        fileSnippets += `\n### ${filePath}\n${lines}\n`;
      } else {
        fileSnippets += `\n### ${filePath}\n[FILE NOT FOUND]\n`;
      }
    } catch {
      fileSnippets += `\n### ${filePath}\n[READ ERROR]\n`;
    }
  }

  return AI_REVIEW_PROMPT_TEMPLATE
    .replace("{title}", task.title || "")
    .replace("{description}", task.description || "(none)")
    .replace("{expectations}", task.expectations || "(none)")
    .replace("{file_paths}", task.file_paths.join(", ") || "(none)")
    .replace("{file_snippets}", fileSnippets || "(no files)");
}

// GET /api/tasks/projects — must be before /:id
router.get("/projects", (_req, res) => {
  try {
    if (!fs.existsSync(REPOS_DIR)) {
      return res.json({ projects: [] });
    }
    const entries = fs.readdirSync(REPOS_DIR, { withFileTypes: true });
    const projects = entries
      .filter((e) => e.isDirectory() && !e.name.startsWith("."))
      .map((e) => ({
        name: e.name,
        path: path.join(REPOS_DIR, e.name),
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({ projects });
  } catch (err) {
    res.status(500).json({ error: { code: "PROJECTS_ERROR", message: err.message } });
  }
});

// GET /api/tasks
router.get("/", (req, res) => {
  const { status, priority, limit = "50", offset = "0" } = req.query;
  const lim = Math.min(parseInt(limit, 10) || 50, 200);
  const off = parseInt(offset, 10) || 0;

  let rows;
  if (status && priority) {
    rows = stmts.listUserTasksByStatusAndPriority.all(status, priority, lim, off);
  } else if (status) {
    rows = stmts.listUserTasksByStatus.all(status, lim, off);
  } else if (priority) {
    rows = stmts.listUserTasksByPriority.all(priority, lim, off);
  } else {
    rows = stmts.listUserTasks.all(lim, off);
  }
  res.json({ tasks: rows.map(parseTask), limit: lim, offset: off });
});

// GET /api/tasks/:id
router.get("/:id", (req, res) => {
  const row = stmts.getUserTask.get(req.params.id);
  if (!row) {
    return res.status(404).json({ error: { code: "NOT_FOUND", message: "Task not found" } });
  }
  res.json({ task: parseTask(row) });
});

// POST /api/tasks
router.post("/", (req, res) => {
  const { title, description, priority } = req.body;
  if (!title || !title.trim()) {
    return res.status(400).json({ error: { code: "VALIDATION", message: "Title is required" } });
  }
  const id = crypto.randomUUID();
  stmts.insertUserTask.run(id, title.trim(), description?.trim() || null, priority || "medium");
  const task = parseTask(stmts.getUserTask.get(id));
  broadcast("task:created", task);
  res.status(201).json({ task });
});

// PUT /api/tasks/:id
router.put("/:id", (req, res) => {
  const existing = stmts.getUserTask.get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: { code: "NOT_FOUND", message: "Task not found" } });
  }
  const {
    title, description, expectations, file_paths,
    project_root, priority, status, target,
    dispatched_task_id, ai_review_result,
  } = req.body;

  stmts.updateUserTask.run(
    title ?? null,
    description ?? null,
    expectations ?? null,
    file_paths ? JSON.stringify(file_paths) : null,
    project_root ?? null,
    priority ?? null,
    status ?? null,
    target ?? null,
    dispatched_task_id ?? null,
    ai_review_result ? JSON.stringify(ai_review_result) : null,
    req.params.id
  );

  const task = parseTask(stmts.getUserTask.get(req.params.id));
  broadcast("task:updated", task);
  res.json({ task });
});

// DELETE /api/tasks/:id
router.delete("/:id", (req, res) => {
  const existing = stmts.getUserTask.get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: { code: "NOT_FOUND", message: "Task not found" } });
  }
  stmts.deleteUserTask.run(req.params.id);
  broadcast("task:deleted", { id: req.params.id });
  res.json({ deleted: true });
});

// POST /api/tasks/:id/ai-review
router.post("/:id/ai-review", (req, res) => {
  const row = stmts.getUserTask.get(req.params.id);
  if (!row) {
    return res.status(404).json({ error: { code: "NOT_FOUND", message: "Task not found" } });
  }
  const task = parseTask(row);
  const prompt = buildReviewPrompt(task);

  execFile(
    "claude",
    ["-p", prompt, "--output-format", "json"],
    { timeout: AI_REVIEW_TIMEOUT, maxBuffer: 1024 * 1024 },
    (err, stdout, _stderr) => {
      if (err) {
        const result = {
          passed: null,
          suggestions: [],
          error: err.killed ? "Review timed out" : err.message,
          reviewed_at: new Date().toISOString(),
        };
        stmts.updateUserTask.run(
          null, null, null, null, null, null, null, null, null,
          JSON.stringify(result),
          req.params.id
        );
        return res.json({ review: result });
      }

      try {
        // claude --output-format json wraps in {"result": "..."}
        const outer = JSON.parse(stdout);
        const content = typeof outer.result === "string" ? outer.result : JSON.stringify(outer.result);
        // Extract JSON from the content (may have markdown fences)
        const jsonMatch = content.match(/\{[\s\S]*\}/);
        const parsed = jsonMatch ? JSON.parse(jsonMatch[0]) : { passed: null, suggestions: ["Could not parse AI response"] };

        const result = {
          passed: !!parsed.passed,
          suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
          reviewed_at: new Date().toISOString(),
        };

        stmts.updateUserTask.run(
          null, null, null, null, null, null, null, null, null,
          JSON.stringify(result),
          req.params.id
        );

        res.json({ review: result });
      } catch (parseErr) {
        const result = {
          passed: null,
          suggestions: [],
          error: "Failed to parse AI response",
          reviewed_at: new Date().toISOString(),
        };
        stmts.updateUserTask.run(
          null, null, null, null, null, null, null, null, null,
          JSON.stringify(result),
          req.params.id
        );
        res.json({ review: result });
      }
    }
  );
});

// POST /api/tasks/:id/validate
router.post("/:id/validate", (req, res) => {
  const row = stmts.getUserTask.get(req.params.id);
  if (!row) {
    return res.status(404).json({ error: { code: "NOT_FOUND", message: "Task not found" } });
  }
  const task = parseTask(row);
  const checks = [];

  // Title
  checks.push({ label: "Title provided", passed: !!task.title?.trim() });

  // Description
  checks.push({
    label: "Description has context",
    passed: !!task.description?.trim() && task.description.trim().length >= 10,
  });

  // Expectations
  checks.push({ label: "Expectations defined", passed: !!task.expectations?.trim() });

  // File paths exist
  if (task.file_paths.length > 0) {
    const valid = task.file_paths.filter((p) => fs.existsSync(p));
    checks.push({
      label: "File paths exist on disk",
      passed: valid.length === task.file_paths.length,
      details: `${valid.length}/${task.file_paths.length} paths valid`,
    });
  } else {
    checks.push({ label: "File paths provided", passed: false });
  }

  // Priority
  checks.push({
    label: "Priority set",
    passed: task.priority !== "medium",
    details: task.priority === "medium" ? "Defaults to medium" : undefined,
  });

  const ready = checks.every((c) => c.passed);
  res.json({ checks, ready });
});

// POST /api/tasks/:id/dispatch
router.post("/:id/dispatch", (req, res) => {
  const row = stmts.getUserTask.get(req.params.id);
  if (!row) {
    return res.status(404).json({ error: { code: "NOT_FOUND", message: "Task not found" } });
  }
  const task = parseTask(row);

  if (task.status === "dispatched") {
    return res.status(400).json({
      error: { code: "ALREADY_DISPATCHED", message: "Task already dispatched" },
    });
  }

  const queueTaskId = crypto.randomUUID();
  const metadata = JSON.stringify({
    description: task.description,
    expectations: task.expectations,
    file_paths: task.file_paths,
    project_root: task.project_root,
    priority: task.priority,
    source: "control-centre",
  });

  // Write to task_queue_cache
  stmts.upsertTaskCache.run(
    queueTaskId,
    null, // parent_id
    task.title,
    "pending",
    task.project_root,
    "host",
    null, // claimed_by
    null, // checkpoint
    0,    // retry_count
    null, // error
    new Date().toISOString(),
    new Date().toISOString()
  );

  // Store metadata on the cache entry (if column exists)
  try {
    const db = require("../db").db;
    db.prepare("UPDATE task_queue_cache SET metadata = ? WHERE id = ?").run(metadata, queueTaskId);
  } catch {
    // metadata column may not exist yet — non-fatal
  }

  // Write to real task queue if TASK_QUEUE_PATH is set
  const taskQueuePath = process.env.TASK_QUEUE_PATH;
  if (taskQueuePath && fs.existsSync(taskQueuePath)) {
    try {
      const Database = require("better-sqlite3");
      const taskDb = new Database(taskQueuePath);
      taskDb.prepare(
        `INSERT OR IGNORE INTO tasks (id, parent_id, title, status, project, created_by, claimed_by, checkpoint, retry_count, error, metadata, created_at, updated_at)
         VALUES (?, NULL, ?, 'pending', ?, 'host', NULL, NULL, 0, NULL, ?, ?, ?)`
      ).run(
        queueTaskId,
        task.title,
        task.project_root,
        metadata,
        new Date().toISOString(),
        new Date().toISOString()
      );
      taskDb.close();
    } catch (err) {
      console.error("Failed to write to task queue:", err.message);
    }
  }

  // Update user task
  stmts.updateUserTask.run(
    null, null, null, null, null, null,
    "dispatched", null, queueTaskId, null,
    req.params.id
  );

  const updated = parseTask(stmts.getUserTask.get(req.params.id));
  broadcast("task:dispatched", { task: updated, queue_task_id: queueTaskId });
  res.json({ task: updated, queue_task_id: queueTaskId });
});

module.exports = router;
