import { useState } from 'react';
import { FolderGit2, CheckCircle2, ExternalLink, Plus, X, Lock } from 'lucide-react';
import { AUDITED_PROJECT_BACKLOG } from '../data/projectBacklog';
import { ProjectBacklogGroup, TaskItem } from '../types';

interface ProjectBacklogModalProps {
  open: boolean;
  onClose: () => void;
  existingTasks: TaskItem[];
  onImportGroups: (groups: ProjectBacklogGroup[]) => Promise<number>;
}

export function ProjectBacklogModal({
  open,
  onClose,
  existingTasks,
  onImportGroups,
}: ProjectBacklogModalProps) {
  const [importing, setImporting] = useState(false);

  if (!open) return null;

  const existingKeys = new Set(
    existingTasks.map((t) => `${t.project.toLowerCase()}::${t.title.toLowerCase()}`)
  );

  const missingGroups = AUDITED_PROJECT_BACKLOG.map((g) => ({
    ...g,
    tasks: g.tasks.filter(
      (t) => !existingKeys.has(`${g.project.toLowerCase()}::${t.title.toLowerCase()}`)
    ),
  })).filter((g) => g.tasks.length > 0);

  const totalMissing = missingGroups.reduce((acc, g) => acc + g.tasks.length, 0);

  async function handleImport(groups: ProjectBacklogGroup[]) {
    setImporting(true);
    try {
      await onImportGroups(groups);
    } finally {
      setImporting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-backlog-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <FolderGit2 className="h-5 w-5" />
            </div>
            <div>
              <h2 id="project-backlog-title" className="font-display text-base font-bold text-slate-900">
                Audited GitHub &amp; Local Project Backlog
              </h2>
              <p className="text-xs text-slate-500">
                Unfinished tasks discovered across 6 active repositories
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
            <div className="flex items-start gap-2">
              <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
              <p>
                Private repositories (<code className="font-mono">prodect_finder</code>,{' '}
                <code className="font-mono">masoode</code>,{' '}
                <code className="font-mono">maropos-backend</code>) require attaching to your
                Antigravity project before scanning. All 9 accessible public repositories and local
                directories were scanned.
              </p>
            </div>
          </div>

          {AUDITED_PROJECT_BACKLOG.map((group) => {
            const pendingInGroup = group.tasks.filter(
              (t) => !existingKeys.has(`${group.project.toLowerCase()}::${t.title.toLowerCase()}`)
            );
            const allImported = pendingInGroup.length === 0;

            return (
              <div
                key={group.project}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-sm font-bold text-slate-900">
                      {group.project}
                    </h3>
                    <a
                      href={group.repoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:underline"
                    >
                      GitHub
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  {allImported ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Synced to list
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={importing}
                      onClick={() =>
                        void handleImport([{ ...group, tasks: pendingInGroup }])
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Import {pendingInGroup.length}
                    </button>
                  )}
                </div>

                <ul className="mt-3 space-y-2">
                  {group.tasks.map((task, idx) => {
                    const imported = existingKeys.has(
                      `${group.project.toLowerCase()}::${task.title.toLowerCase()}`
                    );
                    return (
                      <li key={idx} className="flex items-start justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p
                            className={`font-medium ${
                              imported ? 'text-slate-400 line-through' : 'text-slate-800'
                            }`}
                          >
                            {task.title}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">{task.notes}</p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            task.priority === 'high'
                              ? 'bg-rose-50 text-rose-700'
                              : task.priority === 'medium'
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-sky-50 text-sky-700'
                          }`}
                        >
                          {task.priority}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/80 px-6 py-4">
          <span className="text-xs font-medium text-slate-600">
            {totalMissing === 0
              ? 'All audited project tasks are in your list.'
              : `${totalMissing} unfinished tasks ready to import`}
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Close
            </button>
            {totalMissing > 0 && (
              <button
                type="button"
                disabled={importing}
                onClick={() => void handleImport(missingGroups)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {importing ? 'Importing...' : `Import All (${totalMissing})`}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
