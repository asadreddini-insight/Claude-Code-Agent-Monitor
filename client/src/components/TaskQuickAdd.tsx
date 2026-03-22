import { useState, useRef } from "react";
import { Plus } from "lucide-react";
import { api } from "../lib/api";
import type { UserTask } from "../lib/types";

interface TaskQuickAddProps {
  onCreated: (task: UserTask) => void;
}

export function TaskQuickAdd({ onCreated }: TaskQuickAddProps) {
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  const handleSubmit = async () => {
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      const { task } = await api.tasks.create({
        title: title.trim(),
        description: description.trim() || undefined,
      });
      onCreated(task);
      setTitle("");
      setDescription("");
      setExpanded(false);
    } catch (err) {
      console.error("Failed to create task:", err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
    if (e.key === "Escape") {
      setExpanded(false);
      setTitle("");
      setDescription("");
    }
  };

  if (!expanded) {
    return (
      <button
        onClick={() => {
          setExpanded(true);
          setTimeout(() => titleRef.current?.focus(), 0);
        }}
        className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-border text-gray-500 hover:text-gray-300 hover:border-gray-500 transition-colors text-sm"
      >
        <Plus className="w-4 h-4" />
        <span>Quick add task...</span>
      </button>
    );
  }

  return (
    <div className="card p-3 space-y-2">
      <input
        ref={titleRef}
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Task title"
        className="input w-full text-sm"
        autoFocus
      />
      <textarea
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Description (optional)"
        className="input w-full text-sm resize-none"
        rows={2}
      />
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-500">Enter to save, Esc to cancel</span>
        <div className="flex gap-2">
          <button
            onClick={() => {
              setExpanded(false);
              setTitle("");
              setDescription("");
            }}
            className="btn-ghost text-xs px-2 py-1"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!title.trim() || submitting}
            className="btn-primary text-xs px-3 py-1 disabled:opacity-50"
          >
            {submitting ? "Adding..." : "Add Task"}
          </button>
        </div>
      </div>
    </div>
  );
}
