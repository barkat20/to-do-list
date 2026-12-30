import React, { useMemo, useState } from 'react';
import { CalendarClock, Bell, Plus, X } from 'lucide-react';
import { TaskCategory, TaskPriority } from '../types';

export interface ParsedProgramItem {
  title: string;
  dueAt: string;
  reminderAt: string;
  project: string;
  priority: TaskPriority;
  category: TaskCategory;
}

interface DailyProgramModalProps {
  open: boolean;
  onClose: () => void;
  existingProjects: string[];
  onImportProgram: (items: ParsedProgramItem[]) => Promise<void>;
}

const SAMPLE_PROGRAM = `09:00 Review AY-MA open pull requests and client DMs
11:00 Update madrassati-dz billing & student tests
14:30 Check dr-amine-alloun-ophtalmologie map & booking UI
17:00 Gym and evening review`;

function parseProgramText(
  rawText: string,
  dayOffset: number,
  leadMinutes: number,
  defaultProject: string
): ParsedProgramItem[] {
  const baseDate = new Date();
  baseDate.setDate(baseDate.getDate() + dayOffset);

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^[-*•]\s*(\[\s*\])?\s*/, ''))
    .filter(Boolean);

  return lines.map((line) => {
    // Match times like "09:00", "9:30 AM", "14h30", "17:00 -"
    const match = line.match(/^(\d{1,2})[:h](\d{2})\s*(AM|PM)?\s*[-–:]?\s*(.+)$/i);
    let hour = 9;
    let minute = 0;
    let hasExplicitTime = false;
    let cleanTitle = line;

    if (match) {
      hasExplicitTime = true;
      hour = Number(match[1]);
      minute = Number(match[2]);
      const meridiem = match[3]?.toUpperCase();
      if (meridiem === 'PM' && hour < 12) hour += 12;
      if (meridiem === 'AM' && hour === 12) hour = 0;
      cleanTitle = match[4].trim();
    }

    // Detect optional [Project] prefix or #project
    let project = defaultProject.trim() || 'Daily Program';
    const bracketMatch = cleanTitle.match(/^\[([^\]]+)\]\s*(.+)$/);
    if (bracketMatch) {
      project = bracketMatch[1].trim().slice(0, 80);
      cleanTitle = bracketMatch[2].trim();
    }

    let dueAt = '';
    let reminderAt = '';
    if (hasExplicitTime && hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const dueDate = new Date(baseDate);
      dueDate.setHours(hour, minute, 0, 0);
      const reminderDate = new Date(dueDate.getTime() - leadMinutes * 60_000);
      dueAt = dueDate.toISOString();
      reminderAt = reminderDate.toISOString();
    }

    const lower = cleanTitle.toLowerCase();
    const priority: TaskPriority =
      lower.includes('urgent') || lower.includes('fix') || lower.includes('deploy')
        ? 'high'
        : 'medium';
    const category: TaskCategory =
      lower.includes('gym') || lower.includes('workout') || lower.includes('doctor')
        ? 'health'
        : lower.includes('buy') || lower.includes('shop')
          ? 'shopping'
          : 'work';

    return {
      title: cleanTitle.slice(0, 140),
      dueAt,
      reminderAt,
      project,
      priority,
      category,
    };
  });
}

export function DailyProgramModal({
  open,
  onClose,
  existingProjects,
  onImportProgram,
}: DailyProgramModalProps) {
  const [text, setText] = useState(SAMPLE_PROGRAM);
  const [dayOffset, setDayOffset] = useState<0 | 1>(0);
  const [leadMinutes, setLeadMinutes] = useState(10);
  const [projectLabel, setProjectLabel] = useState('Daily Program');
  const [submitting, setSubmitting] = useState(false);

  const parsedItems = useMemo(
    () => parseProgramText(text, dayOffset, leadMinutes, projectLabel),
    [text, dayOffset, leadMinutes, projectLabel]
  );

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (parsedItems.length === 0) return;
    setSubmitting(true);
    try {
      await onImportProgram(parsedItems);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-program-title"
    >
      <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div>
              <h2 id="daily-program-title" className="font-display text-base font-bold text-slate-900">
                Daily Program &amp; Auto-Notifications
              </h2>
              <p className="text-xs text-slate-500">
                Paste your schedule with times to schedule tasks &amp; alerts in one click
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

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-6">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Day</label>
              <select
                value={dayOffset}
                onChange={(e) => setDayOffset(Number(e.target.value) as 0 | 1)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              >
                <option value={0}>Today</option>
                <option value={1}>Tomorrow</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Notify Before
              </label>
              <select
                value={leadMinutes}
                onChange={(e) => setLeadMinutes(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              >
                <option value={0}>At exact time</option>
                <option value={5}>5 min before</option>
                <option value={10}>10 min before</option>
                <option value={15}>15 min before</option>
                <option value={30}>30 min before</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Project Tag</label>
              <input
                type="text"
                list="program-project-list"
                maxLength={80}
                value={projectLabel}
                onChange={(e) => setProjectLabel(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              />
              <datalist id="program-project-list">
                <option value="Daily Program" />
                {existingProjects.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Your Program (one line per task, optional <code className="font-mono">HH:MM</code> or{' '}
              <code className="font-mono">[Project]</code>)
            </label>
            <textarea
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="09:00 Check emails&#10;14:00 [AY-MA] Deploy update"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-900 outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50/70 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Preview ({parsedItems.length} scheduled tasks)
            </p>
            {parsedItems.map((item, i) => (
              <div key={i} className="flex items-center justify-between gap-2 text-xs text-slate-700">
                <span className="truncate font-medium">
                  <span className="mr-1.5 rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                    {item.project}
                  </span>
                  {item.title}
                </span>
                {item.reminderAt ? (
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-indigo-600">
                    <Bell className="h-3 w-3" />
                    {new Date(item.reminderAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                ) : (
                  <span className="shrink-0 text-[11px] text-slate-400">No time</span>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || parsedItems.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {submitting ? 'Scheduling...' : `Schedule ${parsedItems.length} Tasks`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
