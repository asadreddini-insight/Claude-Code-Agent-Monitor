import { useState, useEffect } from "react";
import { X, Check, AlertTriangle, Loader2, Brain } from "lucide-react";
import { api } from "../lib/api";
import type { UserTask, ValidationCheck, AIReviewResult } from "../lib/types";

interface DispatchModalProps {
  task: UserTask;
  onClose: () => void;
  onDispatched: (task: UserTask) => void;
}

export function DispatchModal({ task, onClose, onDispatched }: DispatchModalProps) {
  const [checks, setChecks] = useState<ValidationCheck[]>([]);
  const [validating, setValidating] = useState(true);
  const [allPassed, setAllPassed] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiReview, setAiReview] = useState<AIReviewResult | null>(task.ai_review_result);
  const [aiLoading, setAiLoading] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Run structural validation on open
  useEffect(() => {
    api.tasks
      .validate(task.id)
      .then((result) => {
        setChecks(result.checks);
        setAllPassed(result.ready);
      })
      .catch((err) => setError(err.message))
      .finally(() => setValidating(false));
  }, [task.id]);

  const runAiReview = async () => {
    setAiLoading(true);
    setError(null);
    try {
      const { review } = await api.tasks.aiReview(task.id);
      setAiReview(review);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI review failed");
    } finally {
      setAiLoading(false);
    }
  };

  const handleDispatch = async () => {
    setDispatching(true);
    setError(null);
    try {
      const { task: updated } = await api.tasks.dispatch(task.id);
      onDispatched(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dispatch failed");
      setDispatching(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-surface-2 border border-border rounded-xl w-full max-w-lg mx-4 shadow-xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div>
            <h3 className="text-sm font-semibold text-gray-100">
              Dispatch: {task.title}
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Review and validate before sending to orchestration queue
            </p>
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-300">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-4 space-y-4 max-h-[60vh] overflow-y-auto">
          {/* Structural Checks */}
          <div>
            <h4 className="text-xs text-gray-500 uppercase tracking-wider mb-2">
              Structural Checks
            </h4>
            {validating ? (
              <div className="flex items-center gap-2 text-sm text-gray-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                Validating...
              </div>
            ) : (
              <div className="bg-surface-1 rounded-lg p-3 space-y-1.5">
                {checks.map((check, i) => (
                  <div key={i} className="flex items-center gap-2 text-sm">
                    {check.passed ? (
                      <Check className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
                    )}
                    <span className="text-gray-300">{check.label}</span>
                    {check.details && (
                      <span className="text-xs text-gray-500 ml-auto">
                        {check.details}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* AI Review */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-xs text-gray-500 uppercase tracking-wider">
                AI Review
              </h4>
              <button
                onClick={() => {
                  const next = !aiEnabled;
                  setAiEnabled(next);
                  if (next && !aiReview) runAiReview();
                }}
                className="flex items-center gap-1.5"
              >
                <div
                  className={`w-8 h-[18px] rounded-full relative transition-colors ${
                    aiEnabled ? "bg-accent" : "bg-surface-4"
                  }`}
                >
                  <div
                    className={`w-3.5 h-3.5 bg-white rounded-full absolute top-[2px] transition-all ${
                      aiEnabled ? "right-[2px]" : "left-[2px]"
                    }`}
                  />
                </div>
                <span className={`text-[11px] ${aiEnabled ? "text-accent" : "text-gray-500"}`}>
                  {aiEnabled ? "Enabled" : "Disabled"}
                </span>
              </button>
            </div>

            {aiEnabled && (
              <div className="bg-surface-1 rounded-lg p-3 border-l-[3px] border-accent">
                {aiLoading ? (
                  <div className="flex items-center gap-2 text-sm text-gray-400">
                    <Brain className="w-4 h-4 animate-pulse" />
                    Running AI review... this may take up to 60s
                  </div>
                ) : aiReview ? (
                  <div>
                    <p
                      className={`text-xs font-medium mb-1 ${
                        aiReview.passed === null
                          ? "text-gray-400"
                          : aiReview.passed
                          ? "text-emerald-400"
                          : "text-amber-400"
                      }`}
                    >
                      {aiReview.error
                        ? `Error: ${aiReview.error}`
                        : aiReview.passed
                        ? "AI Assessment: Ready to dispatch"
                        : "AI Assessment: Needs improvement"}
                    </p>
                    {aiReview.suggestions.length > 0 && (
                      <ul className="space-y-1 mt-2">
                        {aiReview.suggestions.map((s, i) => (
                          <li key={i} className="text-xs text-gray-400">
                            &bull; {s}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : (
                  <button
                    onClick={runAiReview}
                    className="text-xs text-accent hover:text-accent-hover"
                  >
                    Run AI Review
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Error */}
          {error && (
            <p className="text-xs text-red-400">{error}</p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-border">
          <button onClick={onClose} className="btn-ghost text-sm px-4 py-2">
            Cancel
          </button>
          <button
            onClick={handleDispatch}
            disabled={dispatching}
            className="btn-primary text-sm px-4 py-2 disabled:opacity-50"
          >
            {dispatching ? "Dispatching..." : "Dispatch to Queue"}
          </button>
        </div>
      </div>
    </div>
  );
}
