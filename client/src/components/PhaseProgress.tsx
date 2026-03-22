interface PhaseProgressProps {
  checkpoint: string | null;
}

interface Phase {
  name: string;
  status: string;
  completedAt: string | null;
}

function parsePhases(yaml: string): Phase[] {
  const phases: Phase[] = [];
  // Split into phase blocks by "- name:" entries
  const blocks = yaml.split(/(?=^\s*-\s+name:)/m);
  for (const block of blocks) {
    const nameMatch = block.match(/^\s*-\s+name:\s*(.+)/m);
    if (!nameMatch) continue;
    const name = nameMatch[1].trim();
    const statusMatch = block.match(/^\s+status:\s*(.+)/m);
    const status = statusMatch ? statusMatch[1].trim() : "pending";
    const completedAtMatch = block.match(/^\s+completed_at:\s*(.+)/m);
    const completedAt =
      completedAtMatch && completedAtMatch[1].trim() !== "null"
        ? completedAtMatch[1].trim()
        : null;
    phases.push({ name, status, completedAt });
  }
  return phases;
}

function phaseIcon(status: string): { icon: string; color: string } {
  if (status === "completed") return { icon: "✓", color: "text-green-400" };
  if (status === "running" || status === "in-progress" || status === "in_progress")
    return { icon: "⚡", color: "text-yellow-400" };
  return { icon: "○", color: "text-gray-400" };
}

export function PhaseProgress({ checkpoint }: PhaseProgressProps) {
  if (!checkpoint) {
    return (
      <div className="card p-5">
        <h3 className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">
          Phase Progress
        </h3>
        <p className="text-sm text-gray-500">No checkpoint data</p>
      </div>
    );
  }

  const phases = parsePhases(checkpoint);
  const completedCount = phases.filter((p) => p.status === "completed").length;
  const totalPhases = phases.length;
  const progressPct = totalPhases > 0 ? (completedCount / totalPhases) * 100 : 0;

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-xs font-medium text-gray-500 uppercase tracking-wider">
          Phase Progress
        </h3>
        <span className="text-xs text-gray-500">
          {completedCount}/{totalPhases}
        </span>
      </div>
      <div className="w-full h-1.5 bg-white/5 rounded-full mb-4 overflow-hidden">
        <div
          className="h-full bg-green-500 rounded-full transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>
      <div className="space-y-2">
        {phases.map((phase, i) => {
          const { icon, color } = phaseIcon(phase.status);
          return (
            <div key={i} className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={`text-sm ${color}`}>{icon}</span>
                <span className="text-sm text-gray-300 truncate">{phase.name}</span>
              </div>
              {phase.completedAt && (
                <span className="text-xs text-gray-500 flex-shrink-0 ml-2">
                  {phase.completedAt}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
