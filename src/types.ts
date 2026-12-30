export type TaskCategory = 'work' | 'personal' | 'urgent' | 'health' | 'shopping';
export type TaskPriority = 'low' | 'medium' | 'high';
export type FilterTab = 'all' | 'today' | 'upcoming' | 'overdue' | 'completed' | 'projects';

export interface TaskItem {
  id: string;
  ownerId: string;
  project: string;
  title: string;
  notes: string;
  category: TaskCategory;
  priority: TaskPriority;
  completed: boolean;
  dueAt: string;
  reminderAt: string;
  reminderSent: boolean;
  emailReminder: boolean;
  emailRecipient: string;
  lastEmailedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  ownerId: string;
  taskId: string;
  type: 'reminder' | 'overdue' | 'email_sent' | 'system';
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface EmailLogRecord {
  id: string;
  ownerId: string;
  to: string;
  subject: string;
  taskCount: number;
  status: 'sent' | 'failed';
  sentAt: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  message: string;
  variant: 'info' | 'success' | 'warning' | 'error';
}

export interface EmailModalState {
  mode: 'single' | 'digest';
  tasks: TaskItem[];
  defaultRecipient: string;
}

export interface BacklogTaskSeed {
  title: string;
  notes: string;
  priority: TaskPriority;
  category: TaskCategory;
}

export interface ProjectBacklogGroup {
  project: string;
  repoUrl: string;
  source: 'github' | 'local';
  tasks: BacklogTaskSeed[];
}
