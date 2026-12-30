import React, { useEffect, useState } from 'react';
import { Bell, Calendar, FolderGit2, Mail, Plus, Save, X } from 'lucide-react';
import { TaskCategory, TaskItem, TaskPriority } from '../types';

export interface TaskFormPayload {
  id?: string;
  title: string;
  notes: string;
  project: string;
  category: TaskCategory;
  priority: TaskPriority;
  dueAt: string;
  reminderAt: string;
  emailReminder: boolean;
  emailRecipient: string;
}

interface TaskEditorModalProps {
  open: boolean;
  editingTask: TaskItem | null;
  defaultEmail: string;
  projectOptions: string[];
  onClose: () => void;
  onSave: (payload: TaskFormPayload) => Promise<void>;
}

function toLocalDateTimeInput(isoOrDate: string | Date): string {
  if (!isoOrDate) return '';
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TaskEditorModal({
  open,
  editingTask,
  defaultEmail,
  projectOptions,
  onClose,
  onSave,
}: TaskEditorModalProps) {
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [project, setProject] = useState('General');
  const [category, setCategory] = useState<TaskCategory>('work');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueAtInput, setDueAtInput] = useState('');
  const [reminderAtInput, setReminderAtInput] = useState('');
  const [emailReminder, setEmailReminder] = useState(true);
  const [emailRecipient, setEmailRecipient] = useState(defaultEmail);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingTask) {
      setTitle(editingTask.title);
      setNotes(editingTask.notes);
      setProject(editingTask.project || 'General');
      setCategory(editingTask.category);
      setPriority(editingTask.priority);
      setDueAtInput(toLocalDateTimeInput(editingTask.dueAt));
      setReminderAtInput(toLocalDateTimeInput(editingTask.reminderAt));
      setEmailReminder(editingTask.emailReminder);
      setEmailRecipient(editingTask.emailRecipient || defaultEmail);
    } else {
      setTitle('');
      setNotes('');
      setProject('General');
      setCategory('work');
      setPriority('medium');
      setDueAtInput('');
      setReminderAtInput('');
      setEmailReminder(true);
      setEmailRecipient(defaultEmail);
    }
  }, [open, editingTask, defaultEmail]);

  if (!open) return null;

  function applyQuickTime(minutes: number | 'tomorrow') {
    const d = new Date();
    if (minutes === 'tomorrow') {
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
    } else {
      d.setMinutes(d.getMinutes() + minutes);
    }
    setReminderAtInput(toLocalDateTimeInput(d));
    if (!dueAtInput) {
      setDueAtInput(toLocalDateTimeInput(new Date(d.getTime() + 30 * 60_000)));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onSave({
        id: editingTask?.id,
        title: title.trim(),
        notes: notes.trim(),
        project: project.trim() || 'General',
        category,
        priority,
        dueAt: dueAtInput ? new Date(dueAtInput).toISOString() : '',
        reminderAt: reminderAtInput ? new Date(reminderAtInput).toISOString() : '',
        emailReminder,
        emailRecipient: emailRecipient.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-editor-title"
    >
      <div className="animate-sheet-up flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 id="task-editor-title" className="font-display text-base font-bold text-slate-900">
            {editingTask ? 'Edit Task' : 'New Task & Alert'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 space-y-4 overflow-y-auto p-5">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Task Title</label>
            <input
              type="text"
              required
              autoFocus
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What do you want to get done?"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-900 outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Notes</label>
            <textarea
              rows={2}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional checklist details or links..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>

          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <FolderGit2 className="h-3.5 w-3.5 text-indigo-500" />
              Project
            </label>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {projectOptions.slice(0, 6).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setProject(p)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    project === p
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <input
              type="text"
              maxLength={80}
              value={project}
              onChange={(e) => setProject(e.target.value)}
              placeholder="Project name (e.g. AY-MA, Personal)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Priority</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['low', 'medium', 'high'] as TaskPriority[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPriority(p)}
                    className={`rounded-xl border py-2 text-xs font-semibold capitalize transition ${
                      priority === p
                        ? p === 'high'
                          ? 'border-rose-500 bg-rose-50 text-rose-700'
                          : p === 'medium'
                            ? 'border-amber-500 bg-amber-50 text-amber-700'
                            : 'border-sky-500 bg-sky-50 text-sky-700'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as TaskCategory)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              >
                <option value="work">Work</option>
                <option value="personal">Personal</option>
                <option value="urgent">Urgent</option>
                <option value="health">Health</option>
                <option value="shopping">Shopping</option>
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                <Bell className="h-3.5 w-3.5 text-indigo-500" />
                Quick Reminder Presets
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'In 5m', val: 5 as const },
                { label: 'In 15m', val: 15 as const },
                { label: 'In 1h', val: 60 as const },
                { label: 'Tomorrow 9 AM', val: 'tomorrow' as const },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyQuickTime(preset.val)}
                  className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                Due Date &amp; Time
              </label>
              <input
                type="datetime-local"
                value={dueAtInput}
                onChange={(e) => setDueAtInput(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-xs font-semibold text-slate-700">
                <Bell className="h-3.5 w-3.5 text-indigo-500" />
                Notify At
              </label>
              <input
                type="datetime-local"
                value={reminderAtInput}
                onChange={(e) => setReminderAtInput(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={emailReminder}
                onChange={(e) => setEmailReminder(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <Mail className="h-3.5 w-3.5 text-indigo-500" />
              Email reminder recipient
            </label>
            {emailReminder && (
              <input
                type="email"
                maxLength={160}
                value={emailRecipient}
                onChange={(e) => setEmailRecipient(e.target.value)}
                placeholder="name@example.com"
                className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-indigo-500"
              />
            )}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {editingTask ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {saving ? 'Saving...' : editingTask ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
