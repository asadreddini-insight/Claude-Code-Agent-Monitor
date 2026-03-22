const { Router } = require("express");
const { stmts, db } = require("../db");

const router = Router();

// Calculate cost for a set of token rows against pricing rules
function calculateCost(tokenRows, pricingRules) {
  let totalCost = 0;
  const breakdown = [];

  // Sort by pattern length descending so specific patterns (e.g. claude-opus-4-5%)
  // match before catch-all patterns (e.g. claude-opus-4%)
  const sortedRules = [...pricingRules].sort(
    (a, b) => b.model_pattern.length - a.model_pattern.length
  );

  for (const row of tokenRows) {
    const rule = sortedRules.find((p) => {
      const pattern = p.model_pattern.replace(/%/g, ".*");
      return new RegExp("^" + pattern + "$").test(row.model);
    });

    const rates = rule || {
      input_per_mtok: 0,
      output_per_mtok: 0,
      cache_read_per_mtok: 0,
      cache_write_per_mtok: 0,
    };
    const cost =
      (row.input_tokens / 1e6) * rates.input_per_mtok +
      (row.output_tokens / 1e6) * rates.output_per_mtok +
      (row.cache_read_tokens / 1e6) * rates.cache_read_per_mtok +
      (row.cache_write_tokens / 1e6) * rates.cache_write_per_mtok;

    totalCost += cost;
    breakdown.push({
      model: row.model,
      input_tokens: row.input_tokens,
      output_tokens: row.output_tokens,
      cache_read_tokens: row.cache_read_tokens,
      cache_write_tokens: row.cache_write_tokens,
      cost: Math.round(cost * 10000) / 10000,
      matched_rule: rule?.model_pattern || null,
    });
  }

  return { total_cost: Math.round(totalCost * 10000) / 10000, breakdown };
}

// GET /api/pricing - List all pricing rules
router.get("/", (_req, res) => {
  const rules = stmts.listPricing.all();
  res.json({ pricing: rules });
});

// PUT /api/pricing - Create or update a pricing rule
router.put("/", (req, res) => {
  const {
    model_pattern,
    display_name,
    input_per_mtok,
    output_per_mtok,
    cache_read_per_mtok,
    cache_write_per_mtok,
  } = req.body;
  if (!model_pattern || !display_name) {
    return res.status(400).json({
      error: { code: "INVALID_INPUT", message: "model_pattern and display_name are required" },
    });
  }

  stmts.upsertPricing.run(
    model_pattern,
    display_name,
    input_per_mtok ?? 0,
    output_per_mtok ?? 0,
    cache_read_per_mtok ?? 0,
    cache_write_per_mtok ?? 0
  );

  const rule = stmts.getPricing.get(model_pattern);
  res.json({ pricing: rule });
});

// DELETE /api/pricing/:pattern - Delete a pricing rule
router.delete("/:pattern", (req, res) => {
  const pattern = decodeURIComponent(req.params.pattern);
  const existing = stmts.getPricing.get(pattern);
  if (!existing) {
    return res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Pricing rule not found" } });
  }
  stmts.deletePricing.run(pattern);
  res.json({ ok: true });
});

// GET /api/pricing/cost - Get total cost across all sessions
router.get("/cost", (_req, res) => {
  const allTokens = db
    .prepare(
      "SELECT model, SUM(input_tokens) as input_tokens, SUM(output_tokens) as output_tokens, SUM(cache_read_tokens) as cache_read_tokens, SUM(cache_write_tokens) as cache_write_tokens FROM token_usage GROUP BY model"
    )
    .all();
  const rules = stmts.listPricing.all();
  const result = calculateCost(allTokens, rules);
  res.json(result);
});

// GET /api/pricing/cost/period/:days - Get cost for the last N days
router.get("/cost/period/:days", (req, res) => {
  const days = parseInt(req.params.days, 10) || 30;
  const tokenRows = db
    .prepare(
      `SELECT t.model,
        SUM(t.input_tokens + t.baseline_input) as input_tokens,
        SUM(t.output_tokens + t.baseline_output) as output_tokens,
        SUM(t.cache_read_tokens + t.baseline_cache_read) as cache_read_tokens,
        SUM(t.cache_write_tokens + t.baseline_cache_write) as cache_write_tokens
      FROM token_usage t
      JOIN sessions s ON s.id = t.session_id
      WHERE s.started_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-' || ? || ' days')
      GROUP BY t.model`
    )
    .all(days);
  const rules = stmts.listPricing.all();
  const result = calculateCost(tokenRows, rules);
  const sessionCount = db
    .prepare(
      "SELECT COUNT(*) as count FROM sessions WHERE started_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-' || ? || ' days')"
    )
    .get(days);
  res.json({ ...result, sessions: sessionCount.count, days });
});

// GET /api/pricing/cost/:sessionId - Get cost for a specific session
router.get("/cost/:sessionId", (req, res) => {
  const tokenRows = stmts.getTokensBySession.all(req.params.sessionId);
  const rules = stmts.listPricing.all();
  const result = calculateCost(tokenRows, rules);
  res.json(result);
});

module.exports = router;
