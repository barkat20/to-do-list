import {
  Bell,
  BellPlus,
  Calendar,
  Check,
  FolderGit2,
  Mail,
  Pencil,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import { TaskItem } from '../types';

interface TaskCardProps {
  task: TaskItem;
  onToggleComplete: (task: TaskItem) => void;
  onEdit: (task: TaskItem) => void;
  onQuickNotify: (task: TaskItem, minutes: number) => void;
  onDelete: (task: TaskItem) => void;
  onOpenEmailModal: (task: TaskItem) => void;
}

const PRIORITY_STYLES = {
  high: 'bg-rose-50 text-rose-700 border-rose-200',
  medium: 'bg-amber-50 text-amber-700 border-amber-200',
  low: 'bg-sky-50 text-sky-700 border-sky-200',
};

const PRIORITY_BAR = {
  high: 'bg-rose-500',
  medium: 'bg-amber-400',
  low: 'bg-sky-400',
};

const CATEGORY_STYLES = {
  work: 'bg-indigo-50 text-indigo-700',
  personal: 'bg-violet-50 text-violet-700',
  urgent: 'bg-rose-50 text-rose-700',
  health: 'bg-emerald-50 text-emerald-700',
  shopping: 'bg-teal-50 text-teal-700',
};

export function TaskCard({
  task,
  onToggleComplete,
  onEdit,
  onQuickNotify,
  onDelete,
  onOpenEmailModal,
}: TaskCardProps) {
  const isOverdue =
    !task.completed && Boolean(task.dueAt) && new Date(task.dueAt).getTime() < Date.now();

  return (
    <div
      className={`group relative overflow-hidden rounded-2xl border bg-white transition-all duration-200 hover:shadow-md ${
        task.completed
          ? 'border-slate-200/70 bg-slate-50/70 opacity-75'
          : isOverdue
            ? 'border-rose-200 shadow-xs'
            : 'border-slate-200/90 shadow-xs'
      }`}
    >
      {/* Left priority indicator bar */}
      <div
        className={`absolute inset-y-0 left-0 w-1 ${
          task.completed ? 'bg-slate-200' : PRIORITY_BAR[task.priority]
        }`}
      />

      <div className="flex items-start gap-3 p-4 pl-5">
        <button
          type="button"
          onClick={() => onToggleComplete(task)}
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition active:scale-95 ${
            task.completed
              ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
              : 'border-slate-300 bg-white hover:border-indigo-500'
          }`}
          aria-label={task.completed ? 'Mark task incomplete' : 'Mark task complete'}
        >
          {task.completed && <Check className="h-3.5 w-3.5 stroke-[3]" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3
              onClick={() => onEdit(task)}
              className={`cursor-pointer text-sm leading-snug font-semibold transition hover:text-indigo-600 ${
                task.completed ? 'text-slate-500 line-through' : 'text-slate-900'
              }`}
            >
              {task.title}
            </h3>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {task.project && task.project !== 'General' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                <FolderGit2 className="h-3 w-3 text-indigo-500" />
                {task.project}
              </span>
            )}

            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${PRIORITY_STYLES[task.priority]}`}
            >
              {task.priority}
            </span>

            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${CATEGORY_STYLES[task.category]}`}
            >
              {task.category}
            </span>

            {isOverdue && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                <AlertCircle className="h-3 w-3" />
                Overdue
              </span>
            )}
          </div>

          {task.notes && (
            <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">{task.notes}</p>
          )}

          <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-slate-500">
            {task.dueAt && (
              <span
                className={`inline-flex items-center gap-1 ${
                  isOverdue ? 'font-semibold text-rose-600' : ''
                }`}
              >
                <Calendar className="h-3.5 w-3.5" />
                Due {new Date(task.dueAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
              </span>
            )}

            {task.reminderAt && (
              <span
                className={`inline-flex items-center gap-1 font-medium ${
                  task.reminderSent ? 'text-emerald-600' : 'text-indigo-600'
                }`}
              >
                <Bell className="h-3.5 w-3.5" />
                {task.reminderSent
                  ? 'Notified'
                  : `${new Date(task.reminderAt).toLocaleString([], {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}`}
              </span>
            )}

            {task.lastEmailedAt && (
              <span className="inline-flex items-center gap-1 text-emerald-600">
                <Mail className="h-3.5 w-3.5" />
                Emailed {new Date(task.lastEmailedAt).toLocaleTimeString([], { timeStyle: 'short' })}
              </span>
            )}
          </div>

          {/* Practical 1-tap action strip */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {!task.completed && (
                <button
                  type="button"
                  onClick={() => onQuickNotify(task, 15)}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-100 bg-indigo-50/70 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 transition hover:bg-indigo-100 active:scale-95"
                  title="Schedule or snooze alert 15 minutes from now"
                >
                  <BellPlus className="h-3 w-3" />
                  Notify +15m
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenEmailModal(task)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 active:scale-95"
                title="Send email reminder for this task"
              >
                <Mail className="h-3 w-3" />
                Email
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onEdit(task)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                aria-label="Edit task"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>

              <button
                type="button"
                onClick={() => onDelete(task)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                aria-label="Delete task"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
