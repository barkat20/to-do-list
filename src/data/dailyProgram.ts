import { TaskCategory, TaskPriority } from '../types';

export interface ScheduledProgramSeed {
  syncId: string;
  replacesTitle?: string;
  project: string;
  title: string;
  notes: string;
  category: TaskCategory;
  priority: TaskPriority;
  dueAt: string;
  reminderAt: string;
}

export const SCHEDULED_PROGRAM_ITEMS: ScheduledProgramSeed[] = [
  {
    syncId: 'program-2026-12-30-anis-1530',
    replacesTitle: 'Meeting with Anis (Evening)',
    project: 'Daily Program',
    title: 'Meeting with Anis (15:00–17:00 · go at 15:30)',
    notes: 'Confirmed 15:00–17:00 (Algeria time). Leave at 15:30 to meet Anis.',
    category: 'work',
    priority: 'high',
    dueAt: '2026-12-30T15:30:00+01:00',
    reminderAt: '2026-12-30T15:10:00+01:00',
  },
  {
    syncId: 'program-2026-12-30-houria-teknologies',
    project: 'Daily Program',
    title: 'Online meeting with Houria Teknologies',
    notes: 'Online meeting at 18:00 (Algeria time). Reminder set 15 minutes before.',
    category: 'work',
    priority: 'high',
    dueAt: '2026-12-30T18:00:00+01:00',
    reminderAt: '2026-12-30T17:45:00+01:00',
  },
];
