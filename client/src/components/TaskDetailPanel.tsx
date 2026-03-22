import { useState, useEffect } from "react";
import { X, FolderOpen } from "lucide-react";
import { api } from "../lib/api";
import type { UserTask, ProjectInfo } from "../lib/types";

interface TaskDetailPanelProps {
  task: UserTask;
  onUpdated: (task: UserTask) => void;
}

export function TaskDetailPanel({ task, onUpdated }: TaskDetailPanelProps) {
  const [expectations, setExpectations] = useState(task.expectations || "");
  const [filePaths, setFilePaths] = useState<string[]>(task.file_paths);
  const [pathInput, setPathInput] = useState("");
  const [projectRoot, setProjectRoot] = useState(task.project_root || "");
  const [target, setTarget] = useState(task.target);
  const [projects, setProjects] = useState<ProjectInfo[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.tasks.projects().then((r) => setProjects(r.projects)).catch(() => {});
  }, []);

  const save = async (updates: Partial<UserTask>) => {
    setSaving(true);
    try {
      const { task: updated } = await api.tasks.update(task.id, updates);
      onUpdated(updated);
    } catch (err) {
      console.error("Failed to save:", err);
    } finally {
      setSaving(false);
    }
  };

  const addPath = () => {
    const fullPath = projectRoot && !pathInput.startsWith("/")
      ? `${projectRoot}/${pathInput}`
      : pathInput;
    if (!fullPath.trim() || filePaths.includes(fullPath)) return;
    const updated = [...filePaths, fullPath.trim()];
    setFilePaths(updated);
    setPathInput("");
    save({ file_paths: updated });
  };

  const removePath = (idx: number) => {
    const updated = filePaths.filter((_, i) => i !== idx);
    setFilePaths(updated);
    save({ file_paths: updated });
  };

  return (
    <div className="space-y-4 pt-3 border-t border-border">
      {/* Expectations */}
      <div>
        <label className="text-xs text-gray-500 uppercase tracking-wider mb-1 block">
          Expectations
        </label>
        <textarea
          value={expectations}
          onChange={(e) => setExpectations(e.target.value)}
          onBlur={() => save({ expectations })}
          placeholder="What does 'done' look like?"
          className="input w-full text-sm resize-none"
          rows={3}
        />
      </div>

      {/* Project Root */}
      <div>
        <label className="text-xs text-gray-500 uppercase tracking-wider mb-1 block">
          Project Root
        </label>
        <select
          value={projectRoot}
          onChange={(e) => {
            setProjectRoot(e.target.value);
            save({ project_root: e.target.value || null });
          }}
          className="input w-full text-sm"
        >
          <option value="">None</option>
          {projects.map((p) => (
            <option key={p.path} value={p.path}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {/* File Paths */}
      <div>
        <label className="text-xs text-gray-500 uppercase tracking-wider mb-1 block">
          File Paths
        </label>
        <div className="flex flex-wrap gap-1.5 mb-2">
          {filePaths.map((fp, i) => (
            <span
              key={i}
              className="inline-flex items-center gap-1 text-xs font-mono bg-surface-2 border border-border rounded px-2 py-1 text-gray-400"
            >
              <FolderOpen className="w-3 h-3 text-gray-500" />
              {projectRoot && fp.startsWith(projectRoot)
                ? fp.slice(projectRoot.length + 1)
                : fp}
              <button
                onClick={() => removePath(i)}
                className="text-gray-600 hover:text-gray-300 ml-1"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={pathInput}
            onChange={(e) => setPathInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addPath();
              }
            }}
            placeholder={projectRoot ? "relative/path/to/file" : "/absolute/path/to/file"}
            className="input flex-1 text-sm font-mono"
          />
          <button onClick={addPath} className="btn-ghost text-xs px-2 py-1">
            Add
          </button>
        </div>
      </div>

      {/* Target */}
      <div>
        <label className="text-xs text-gray-500 uppercase tracking-wider mb-1 block">
          Target
        </label>
        <div className="flex gap-2">
          {(["general", "executive"] as const).map((t) => (
            <button
              key={t}
              onClick={() => {
                setTarget(t);
                save({ target: t });
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                target === t
                  ? "border-accent/30 bg-accent/10 text-accent"
                  : "border-border bg-surface-2 text-gray-400 hover:text-gray-200"
              }`}
            >
              {t === "general" ? "General Session" : "Executive Agent"}
            </button>
          ))}
        </div>
      </div>

      {saving && (
        <p className="text-xs text-gray-500 animate-pulse">Saving...</p>
      )}
    </div>
  );
}
