import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Unsubscribe,
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Bell,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderGit2,
  ListTodo,
  LogOut,
  Mail,
  Plus,
  Search,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { clearAccessToken, initGoogleAuth } from './services/googleAuth';
import {
  getNotificationPermission,
  playReminderChime,
  requestBrowserNotificationPermission,
  showBrowserNotification,
} from './services/notifications';
import { AUDITED_PROJECT_BACKLOG } from './data/projectBacklog';
import {
  EmailLogRecord,
  EmailModalState,
  FilterTab,
  NotificationRecord,
  ProjectBacklogGroup,
  TaskCategory,
  TaskItem,
  TaskPriority,
  ToastMessage,
} from './types';
import { TaskCard } from './components/TaskCard';
import { NotificationDrawer } from './components/NotificationDrawer';
import { EmailConfirmModal } from './components/EmailConfirmModal';
import { DailyProgramModal, ParsedProgramItem } from './components/DailyProgramModal';
import { ProjectBacklogModal } from './components/ProjectBacklogModal';
import { BeforeInstallPromptEvent, InstallPhoneModal } from './components/InstallPhoneModal';

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showBrowserSignInLink, setShowBrowserSignInLink] = useState(false);

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLogRecord[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const [tasksLoadedOnce, setTasksLoadedOnce] = useState(false);
  const [notifsLoadedOnce, setNotifsLoadedOnce] = useState(false);
  const autoSeededRef = useRef(false);

  // Composer state
  const [title, setTitle] = useState('');
  const [projectInput, setProjectInput] = useState('General');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<TaskCategory>('work');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueAtInput, setDueAtInput] = useState('');
  const [reminderAtInput, setReminderAtInput] = useState('');
  const [emailReminder, setEmailReminder] = useState(true);
  const [emailRecipient, setEmailRecipient] = useState('');
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [savingTask, setSavingTask] = useState(false);

  // Filters & UI
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [categoryFilter, setCategoryFilter] = useState<TaskCategory | 'all'>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [emailModal, setEmailModal] = useState<EmailModalState | null>(null);
  const [programModalOpen, setProgramModalOpen] = useState(false);
  const [backlogModalOpen, setBacklogModalOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);

  // PWA install prompt
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);

  // Browser notification state
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [soundEnabled, setSoundEnabled] = useState(true);
  const firedReminderIdsRef = useRef<Set<string>>(new Set());

  const standaloneUrl = useMemo(() => {
    const u = new URL(window.location.href);
    if (u.hostname === '127.0.0.1') u.hostname = 'localhost';
    return u.toString();
  }, []);

  const addToast = useCallback(
    (titleText: string, message: string, variant: ToastMessage['variant'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [{ id, title: titleText, message, variant }, ...prev].slice(0, 4));
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5500);
    },
    []
  );

  // Normalize 127.0.0.1 -> localhost, init GSI, and listen for PWA install prompt
  useEffect(() => {
    const current = new URL(window.location.href);
    if (current.hostname === '127.0.0.1') {
      current.hostname = 'localhost';
      window.location.replace(current.toString());
      return;
    }

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
    setIsStandalone(standalone);

    const onBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt);

    const timer = window.setTimeout(() => {
      initGoogleAuth();
    }, 300);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt);
      window.clearTimeout(timer);
    };
  }, []);

  // Auth + scoped Firestore listeners
  useEffect(() => {
    let unsubTasks: Unsubscribe | null = null;
    let unsubNotifs: Unsubscribe | null = null;
    let unsubEmails: Unsubscribe | null = null;

    const cleanupListeners = () => {
      unsubTasks?.();
      unsubNotifs?.();
      unsubEmails?.();
      unsubTasks = null;
      unsubNotifs = null;
      unsubEmails = null;
    };

    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      cleanupListeners();
      setUser(currentUser);
      setAuthReady(true);
      setTasksLoadedOnce(false);
      setNotifsLoadedOnce(false);

      if (!currentUser) {
        clearAccessToken();
        autoSeededRef.current = false;
        setTasks([]);
        setNotifications([]);
        setEmailLogs([]);
        return;
      }

      if (!emailRecipient && currentUser.email) {
        setEmailRecipient(currentUser.email);
      }

      unsubTasks = onSnapshot(
        query(collection(db, 'tasks'), where('ownerId', '==', currentUser.uid)),
        (snap) => {
          const items: TaskItem[] = snap.docs.map((d) => {
            const raw = d.data() as Omit<TaskItem, 'id'>;
            return {
              ...raw,
              id: d.id,
              project: raw.project || 'General',
            };
          });
          items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          setTasks(items);
          setTasksLoadedOnce(true);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
      );

      unsubNotifs = onSnapshot(
        query(collection(db, 'notifications'), where('ownerId', '==', currentUser.uid)),
        (snap) => {
          const items: NotificationRecord[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<NotificationRecord, 'id'>),
          }));
          items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          setNotifications(items);
          setNotifsLoadedOnce(true);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      );

      unsubEmails = onSnapshot(
        query(collection(db, 'emailLogs'), where('ownerId', '==', currentUser.uid)),
        (snap) => {
          const items: EmailLogRecord[] = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<EmailLogRecord, 'id'>),
          }));
          items.sort((a, b) => b.sentAt.localeCompare(a.sentAt));
          setEmailLogs(items);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'emailLogs')
      );
    });

    return () => {
      cleanupListeners();
      unsubAuth();
    };
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    setAuthError(null);
    const current = new URL(window.location.href);
    if (current.hostname === '127.0.0.1') {
      current.hostname = 'localhost';
      window.location.replace(current.toString());
      return null;
    }

    if (window.self !== window.top) {
      setShowBrowserSignInLink(true);
    }

    try {
      const result = await signInWithPopup(auth, new GoogleAuthProvider());
      setShowBrowserSignInLink(false);
      return result.user;
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setShowBrowserSignInLink(true);
        setAuthError(
          'Sign-in popup could not complete inside this view. Open the app in a full browser tab to sign in.'
        );
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
      }
      return null;
    }
  }, []);

  const importProjectGroups = useCallback(
    async (groups: ProjectBacklogGroup[]): Promise<number> => {
      let currentUser = auth.currentUser;
      if (!currentUser) {
        currentUser = await signInWithGoogle();
        if (!currentUser) return 0;
      }

      const existingKeys = new Set(
        tasks.map((t) => `${t.project.toLowerCase()}::${t.title.toLowerCase()}`)
      );

      const batch = writeBatch(db);
      const nowIso = new Date().toISOString();
      let addedCount = 0;

      for (const group of groups) {
        const cleanProject = group.project.trim().slice(0, 80) || 'General';
        for (const seed of group.tasks) {
          const key = `${cleanProject.toLowerCase()}::${seed.title.trim().toLowerCase()}`;
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);

          const ref = doc(collection(db, 'tasks'));
          batch.set(ref, {
            ownerId: currentUser.uid,
            project: cleanProject,
            title: seed.title.trim().slice(0, 140),
            notes: seed.notes.trim().slice(0, 1000),
            category: seed.category,
            priority: seed.priority,
            completed: false,
            dueAt: '',
            reminderAt: '',
            reminderSent: false,
            emailReminder: true,
            emailRecipient: (currentUser.email || '').slice(0, 160),
            lastEmailedAt: '',
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          addedCount += 1;
        }
      }

      if (addedCount > 0) {
        const notifRef = doc(collection(db, 'notifications'));
        batch.set(notifRef, {
          ownerId: currentUser.uid,
          taskId: '',
          type: 'system',
          title: `Imported ${addedCount} project tasks`,
          message: `Synced unfinished tasks across ${groups.length} audited projects.`,
          read: false,
          createdAt: nowIso,
        });

        try {
          await batch.commit();
          addToast(
            'Projects Synced',
            `Added ${addedCount} unfinished tasks grouped by project.`,
            'success'
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'tasks');
        }
      }
      return addedCount;
    },
    [tasks, signInWithGoogle, addToast]
  );

  // Auto-seed the audited GitHub project backlog on a brand-new user's very first sign-in
  useEffect(() => {
    if (!user || !tasksLoadedOnce || !notifsLoadedOnce) return;
    if (autoSeededRef.current) return;
    if (tasks.length === 0 && notifications.length === 0) {
      autoSeededRef.current = true;
      void importProjectGroups(AUDITED_PROJECT_BACKLOG);
    }
  }, [user, tasksLoadedOnce, notifsLoadedOnce, tasks.length, notifications.length, importProjectGroups]);

  // Periodic reminder scheduler (every 15s)
  useEffect(() => {
    if (!user) return;

    const checkReminders = async () => {
      const now = Date.now();
      for (const task of tasks) {
        if (task.completed || task.reminderSent || !task.reminderAt) continue;
        if (firedReminderIdsRef.current.has(task.id)) continue;

        const targetMs = new Date(task.reminderAt).getTime();
        if (Number.isNaN(targetMs) || targetMs > now) continue;

        firedReminderIdsRef.current.add(task.id);

        const body = task.notes
          ? `[${task.project}] ${task.title} — ${task.notes}`
          : `[${task.project}] Scheduled reminder (${task.priority} priority)`;

        await showBrowserNotification(`Reminder: ${task.title}`, body);
        if (soundEnabled) playReminderChime();
        addToast(`Reminder: ${task.title}`, body, 'warning');

        try {
          await updateDoc(doc(db, 'tasks', task.id), {
            project: task.project || 'General',
            reminderSent: true,
            updatedAt: new Date().toISOString(),
          });
          await addDoc(collection(db, 'notifications'), {
            ownerId: user.uid,
            taskId: task.id,
            type: 'reminder',
            title: `Reminder: ${task.title}`.slice(0, 140),
            message: body.slice(0, 380),
            read: false,
            createdAt: new Date().toISOString(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `tasks/${task.id}`);
        }
      }
    };

    void checkReminders();
    const interval = window.setInterval(() => {
      void checkReminders();
    }, 15_000);

    return () => window.clearInterval(interval);
  }, [user, tasks, soundEnabled, addToast]);

  async function handleRequestPermission() {
    const result = await requestBrowserNotificationPermission();
    setPermission(result);
    if (result === 'granted') {
      await showBrowserNotification(
        'TaskPulse Alerts Enabled',
        'You will receive mobile and desktop notifications for scheduled reminders.'
      );
      addToast('Alerts Enabled', 'Notifications are ready on this device.', 'success');
    } else if (result === 'denied') {
      addToast('Notifications Blocked', 'Enable notifications in your browser site settings.', 'error');
    }
  }

  async function handleSendTestNotification() {
    if (permission !== 'granted') {
      await handleRequestPermission();
      return;
    }
    await showBrowserNotification('Test Task Reminder', 'Your mobile and desktop notifications are working!');
    if (soundEnabled) playReminderChime();
    addToast('Test Alert Fired', 'Notification and chime triggered.', 'info');

    if (auth.currentUser) {
      try {
        await addDoc(collection(db, 'notifications'), {
          ownerId: auth.currentUser.uid,
          taskId: '',
          type: 'system',
          title: 'Test notification triggered',
          message: 'Device alert and chime verified.',
          read: false,
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'notifications');
      }
    }
  }

  async function handleTriggerInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setDeferredPrompt(null);
      addToast('App Installed', 'TaskPulse has been added to your device.', 'success');
    }
  }

  function applyQuickReminder(minutesFromNow: number | 'tomorrow') {
    const d = new Date();
    if (minutesFromNow === 'tomorrow') {
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
    } else {
      d.setMinutes(d.getMinutes() + minutesFromNow);
    }
    setReminderAtInput(toLocalDateTimeInput(d));
    if (!dueAtInput) {
      const due = new Date(d.getTime() + 60 * 60 * 1000);
      setDueAtInput(toLocalDateTimeInput(due));
    }
    setComposerExpanded(true);
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    setSavingTask(true);
    try {
      let currentUser = auth.currentUser;
      if (!currentUser) {
        currentUser = await signInWithGoogle();
        if (!currentUser) {
          setSavingTask(false);
          return;
        }
      }

      const nowIso = new Date().toISOString();
      const dueIso = dueAtInput ? new Date(dueAtInput).toISOString() : '';
      const reminderIso = reminderAtInput ? new Date(reminderAtInput).toISOString() : '';
      const recipient = (emailRecipient.trim() || currentUser.email || '').slice(0, 160);
      const cleanProject = projectInput.trim().slice(0, 80) || 'General';

      const newTaskRef = await addDoc(collection(db, 'tasks'), {
        ownerId: currentUser.uid,
        project: cleanProject,
        title: trimmedTitle.slice(0, 140),
        notes: notes.trim().slice(0, 1000),
        category,
        priority,
        completed: false,
        dueAt: dueIso,
        reminderAt: reminderIso,
        reminderSent: false,
        emailReminder,
        emailRecipient: recipient,
        lastEmailedAt: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      });

      if (reminderIso) {
        await addDoc(collection(db, 'notifications'), {
          ownerId: currentUser.uid,
          taskId: newTaskRef.id,
          type: 'system',
          title: 'Reminder scheduled',
          message: `"${trimmedTitle.slice(0, 80)}" will alert at ${new Date(reminderIso).toLocaleString()}.`,
          read: false,
          createdAt: nowIso,
        });
      }

      setTitle('');
      setNotes('');
      setDueAtInput('');
      setReminderAtInput('');
      setComposerExpanded(false);
      addToast('Task added', `"${trimmedTitle}" saved under ${cleanProject}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'tasks');
    } finally {
      setSavingTask(false);
    }
  }

  async function handleImportDailyProgram(items: ParsedProgramItem[]) {
    let currentUser = auth.currentUser;
    if (!currentUser) {
      currentUser = await signInWithGoogle();
      if (!currentUser) return;
    }

    const batch = writeBatch(db);
    const nowIso = new Date().toISOString();

    for (const item of items) {
      const ref = doc(collection(db, 'tasks'));
      batch.set(ref, {
        ownerId: currentUser.uid,
        project: item.project.slice(0, 80) || 'Daily Program',
        title: item.title.slice(0, 140),
        notes: 'Scheduled via Daily Program',
        category: item.category,
        priority: item.priority,
        completed: false,
        dueAt: item.dueAt,
        reminderAt: item.reminderAt,
        reminderSent: false,
        emailReminder: true,
        emailRecipient: (currentUser.email || '').slice(0, 160),
        lastEmailedAt: '',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    const notifRef = doc(collection(db, 'notifications'));
    batch.set(notifRef, {
      ownerId: currentUser.uid,
      taskId: '',
      type: 'system',
      title: `Daily Program scheduled (${items.length} tasks)`,
      message: 'Your schedule and reminder notifications are active.',
      read: false,
      createdAt: nowIso,
    });

    try {
      await batch.commit();
      addToast(
        'Daily Program Scheduled',
        `${items.length} tasks and reminders added to your list.`,
        'success'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'tasks');
    }
  }

  async function handleToggleComplete(task: TaskItem) {
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        project: task.project || 'General',
        completed: !task.completed,
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
    }
  }

  async function handleDeleteTask(task: TaskItem) {
    try {
      await deleteDoc(doc(db, 'tasks', task.id));
      addToast('Task deleted', `"${task.title}" was removed.`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `tasks/${task.id}`);
    }
  }

  async function handleMarkAllNotificationsRead() {
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    try {
      const batch = writeBatch(db);
      for (const n of unread) {
        batch.update(doc(db, 'notifications', n.id), { read: true });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'notifications');
    }
  }

  async function handleDeleteNotification(id: string) {
    try {
      await deleteDoc(doc(db, 'notifications', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `notifications/${id}`);
    }
  }

  async function handleEmailSent(info: {
    to: string;
    subject: string;
    taskCount: number;
    taskIds: string[];
  }) {
    if (!auth.currentUser) return;
    const nowIso = new Date().toISOString();
    try {
      await addDoc(collection(db, 'emailLogs'), {
        ownerId: auth.currentUser.uid,
        to: info.to.slice(0, 160),
        subject: info.subject.slice(0, 200),
        taskCount: info.taskCount,
        status: 'sent',
        sentAt: nowIso,
      });

      await addDoc(collection(db, 'notifications'), {
        ownerId: auth.currentUser.uid,
        taskId: info.taskIds[0] || '',
        type: 'email_sent',
        title: 'Email reminder sent',
        message: `Sent "${info.subject.slice(0, 200)}" to ${info.to.slice(0, 160)}.`.slice(0, 400),
        read: false,
        createdAt: nowIso,
      });

      const batch = writeBatch(db);
      for (const tid of info.taskIds) {
        const matched = tasks.find((t) => t.id === tid);
        batch.update(doc(db, 'tasks', tid), {
          project: matched?.project || 'General',
          lastEmailedAt: nowIso,
          updatedAt: nowIso,
        });
      }
      await batch.commit();

      addToast('Email Sent', `Sent "${info.subject}" to ${info.to}.`, 'success');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'emailLogs');
    }
  }

  function handleOpenDigestModal(projectScoped?: string) {
    const activeTasks = tasks.filter(
      (t) => !t.completed && (!projectScoped || t.project === projectScoped)
    );
    if (activeTasks.length === 0) {
      addToast('No active tasks', 'Add at least one pending task to send an email digest.', 'info');
      return;
    }
    setEmailModal({
      mode: 'digest',
      tasks: activeTasks,
      defaultRecipient: emailRecipient || user?.email || '',
    });
  }

  const allProjectNames = useMemo(() => {
    const set = new Set<string>(['General', 'Daily Program']);
    for (const g of AUDITED_PROJECT_BACKLOG) set.add(g.project);
    for (const t of tasks) if (t.project) set.add(t.project);
    return Array.from(set);
  }, [tasks]);

  const stats = useMemo(() => {
    const now = Date.now();
    const todayStr = new Date().toDateString();
    const total = tasks.length;
    const completed = tasks.filter((t) => t.completed).length;
    const overdue = tasks.filter(
      (t) => !t.completed && t.dueAt && new Date(t.dueAt).getTime() < now
    ).length;
    const dueToday = tasks.filter(
      (t) => !t.completed && t.dueAt && new Date(t.dueAt).toDateString() === todayStr
    ).length;
    const pending = total - completed;
    const completionRate = total === 0 ? 0 : Math.round((completed / total) * 100);
    return { total, completed, pending, overdue, dueToday, completionRate };
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    const now = Date.now();
    const todayStr = new Date().toDateString();
    const q = searchQuery.trim().toLowerCase();

    return tasks.filter((task) => {
      if (categoryFilter !== 'all' && task.category !== categoryFilter) return false;
      if (projectFilter !== 'all' && task.project !== projectFilter) return false;
      if (
        q &&
        !task.title.toLowerCase().includes(q) &&
        !task.notes.toLowerCase().includes(q) &&
        !task.project.toLowerCase().includes(q)
      ) {
        return false;
      }

      if (activeTab === 'completed') return task.completed;
      if (activeTab === 'overdue') {
        return !task.completed && Boolean(task.dueAt) && new Date(task.dueAt).getTime() < now;
      }
      if (activeTab === 'today') {
        return (
          !task.completed &&
          Boolean(task.dueAt) &&
          new Date(task.dueAt).toDateString() === todayStr
        );
      }
      if (activeTab === 'upcoming') {
        return !task.completed && Boolean(task.dueAt) && new Date(task.dueAt).getTime() >= now;
      }
      return true;
    });
  }, [tasks, activeTab, categoryFilter, projectFilter, searchQuery]);

  const groupedByProject = useMemo(() => {
    const map = new Map<string, TaskItem[]>();
    for (const task of filteredTasks) {
      const key = task.project || 'General';
      const arr = map.get(key) || [];
      arr.push(task);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredTasks]);

  const unreadNotifications = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
              <ListTodo className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
                TaskPulse
              </h1>
              <p className="hidden text-xs text-slate-500 sm:block">
                Tasks, Projects, Mobile Alerts &amp; Email Reminders
              </p>
            </div>
          </div>

          <div className="hidden max-w-xs flex-1 lg:block">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks or projects..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setProgramModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
              title="Paste daily program"
            >
              <CalendarClock className="h-4 w-4 text-indigo-600" />
              <span className="hidden md:inline">Daily Program</span>
            </button>

            <button
              type="button"
              onClick={() => setBacklogModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
              title="View audited GitHub project tasks"
            >
              <FolderGit2 className="h-4 w-4 text-indigo-600" />
              <span className="hidden md:inline">Projects</span>
            </button>

            <button
              type="button"
              onClick={() => setInstallModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
              title="Install on phone"
            >
              <Smartphone className="h-4 w-4 text-indigo-600" />
              <span className="hidden xl:inline">Phone App</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenDigestModal()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
              title="Email active tasks digest"
            >
              <Mail className="h-4 w-4" />
              <span className="hidden sm:inline">Digest</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="relative inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-700 shadow-2xs transition hover:bg-slate-50"
              aria-label="Open notifications"
            >
              {unreadNotifications > 0 ? (
                <BellRing className="h-5 w-5 text-indigo-600" />
              ) : (
                <Bell className="h-5 w-5" />
              )}
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            {authReady && user ? (
              <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-1 pr-1.5 pl-1.5">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'User avatar'}
                    className="h-7 w-7 rounded-lg object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-100 text-xs font-bold text-indigo-700">
                    {(user.displayName || user.email || 'U')[0].toUpperCase()}
                  </div>
                )}
                <span className="hidden max-w-24 truncate text-xs font-semibold text-slate-700 sm:inline">
                  {user.displayName || user.email}
                </span>
                <button
                  type="button"
                  onClick={() => void signOut(auth)}
                  className="rounded-lg p-1 text-slate-400 transition hover:bg-white hover:text-slate-700"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800"
              >
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {(authError || showBrowserSignInLink) && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
          >
            <p className="font-medium">
              {authError ||
                'Signing in inside an embedded view? Open TaskPulse in a dedicated browser tab for smooth Google Sign-In.'}
            </p>
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-900 px-3 py-1.5 font-semibold text-white transition hover:bg-amber-800"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open in Browser to Sign In
            </a>
          </div>
        )}

        {/* Notification Permission Banner */}
        {permission !== 'granted' && permission !== 'unsupported' && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50 via-white to-violet-50 px-5 py-3.5 shadow-2xs">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
                <BellRing className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Enable notifications on your phone &amp; desktop
                </p>
                <p className="text-xs text-slate-600">
                  Get instant alerts and an optional chime right when a task or daily program item is due.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setInstallModalOpen(true)}
                className="rounded-xl border border-indigo-200 bg-white px-3 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-50"
              >
                Install on Phone
              </button>
              <button
                type="button"
                onClick={() => void handleRequestPermission()}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
              >
                Enable Notifications
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Column: Composer & Task List */}
          <div className="space-y-6 lg:col-span-8">
            {/* Task Composer */}
            <form
              onSubmit={(e) => void handleCreateTask(e)}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onFocus={() => setComposerExpanded(true)}
                  maxLength={140}
                  placeholder="Add a task or program item..."
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
                />
                <button
                  type="submit"
                  disabled={savingTask || !title.trim()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" />
                  {savingTask ? 'Saving...' : user ? 'Add Task' : 'Sign in & Add'}
                </button>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Quick notify:
                  </span>
                  <button
                    type="button"
                    onClick={() => applyQuickReminder(1)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    In 1 min
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickReminder(15)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    In 15 min
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickReminder('tomorrow')}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    Tomorrow 9 AM
                  </button>
                  <button
                    type="button"
                    onClick={() => setProgramModalOpen(true)}
                    className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                  >
                    + Paste Daily Program
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setComposerExpanded((prev) => !prev)}
                  className="text-xs font-semibold text-indigo-600 transition hover:text-indigo-700"
                >
                  {composerExpanded ? 'Hide options' : 'Project, schedule & email'}
                </button>
              </div>

              {composerExpanded && (
                <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Notes (optional)
                    </label>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Add details, links, or checklist context..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Project
                    </label>
                    <input
                      type="text"
                      list="composer-project-list"
                      maxLength={80}
                      value={projectInput}
                      onChange={(e) => setProjectInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    />
                    <datalist id="composer-project-list">
                      {allProjectNames.map((p) => (
                        <option key={p} value={p} />
                      ))}
                    </datalist>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Category
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as TaskCategory)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                      >
                        <option value="work">Work</option>
                        <option value="personal">Personal</option>
                        <option value="urgent">Urgent</option>
                        <option value="health">Health</option>
                        <option value="shopping">Shopping</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Priority
                      </label>
                      <select
                        value={priority}
                        onChange={(e) => setPriority(e.target.value as TaskPriority)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Due Date &amp; Time
                    </label>
                    <input
                      type="datetime-local"
                      value={dueAtInput}
                      onChange={(e) => setDueAtInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Notification Reminder Time
                    </label>
                    <input
                      type="datetime-local"
                      value={reminderAtInput}
                      onChange={(e) => setReminderAtInput(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 sm:col-span-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                      <input
                        type="checkbox"
                        checked={emailReminder}
                        onChange={(e) => setEmailReminder(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      Enable email reminder recipient
                    </label>

                    {emailReminder && (
                      <input
                        type="email"
                        value={emailRecipient}
                        onChange={(e) => setEmailRecipient(e.target.value)}
                        placeholder={user?.email || 'recipient@example.com'}
                        className="min-w-56 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500 focus:bg-white sm:max-w-xs"
                      />
                    )}
                  </div>
                </div>
              )}
            </form>

            {/* Filter Tabs & Project/Category Filter */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', 'All'],
                    ['projects', 'By Project'],
                    ['today', 'Today'],
                    ['upcoming', 'Upcoming'],
                    ['overdue', 'Overdue'],
                    ['completed', 'Completed'],
                  ] as Array<[FilterTab, string]>
                ).map(([tab, label]) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      activeTab === tab
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none"
                  aria-label="Filter by project"
                >
                  <option value="all">All Projects</option>
                  {allProjectNames.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>

                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as TaskCategory | 'all')}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 outline-none"
                  aria-label="Filter by category"
                >
                  <option value="all">All Categories</option>
                  <option value="work">Work</option>
                  <option value="personal">Personal</option>
                  <option value="urgent">Urgent</option>
                  <option value="health">Health</option>
                  <option value="shopping">Shopping</option>
                </select>
              </div>
            </div>

            {/* Task List */}
            {!user && authReady ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Your 6 GitHub projects have 16 unfinished tasks ready
                  </h2>
                  <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
                    Sign in with Google to auto-import all pending tasks per project (
                    <code className="font-mono">aymo-website</code>,{' '}
                    <code className="font-mono">school_apps</code>,{' '}
                    <code className="font-mono">d_social_video</code>,{' '}
                    <code className="font-mono">dr-amine-alloun-ophtalmologie</code>,{' '}
                    <code className="font-mono">madrassati-dz</code>,{' '}
                    <code className="font-mono">AY-MA</code>) and schedule your daily program.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void signInWithGoogle()}
                      className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
                    >
                      Sign in &amp; Sync Projects
                    </button>
                    <button
                      type="button"
                      onClick={() => setBacklogModalOpen(true)}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      Preview Audited Projects
                    </button>
                  </div>
                </div>
              </div>
            ) : filteredTasks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                <p className="text-sm font-semibold text-slate-700">No tasks match this view</p>
                <p className="mt-1 text-xs text-slate-500">
                  Add a task above, paste your Daily Program, or import tasks from Projects.
                </p>
              </div>
            ) : activeTab === 'projects' ? (
              <div className="space-y-6">
                {groupedByProject.map(([projName, projTasks]) => {
                  const doneCount = projTasks.filter((t) => t.completed).length;
                  return (
                    <section key={projName} className="space-y-3">
                      <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-2xs">
                        <div className="flex items-center gap-2">
                          <FolderGit2 className="h-4 w-4 text-indigo-600" />
                          <h2 className="font-display text-sm font-bold text-slate-900">
                            {projName}
                          </h2>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            {doneCount}/{projTasks.length} done
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenDigestModal(projName)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          Email Project
                        </button>
                      </div>
                      <div className="space-y-3">
                        {projTasks.map((task) => (
                          <TaskCard
                            key={task.id}
                            task={task}
                            onToggleComplete={(t) => void handleToggleComplete(t)}
                            onDelete={(t) => void handleDeleteTask(t)}
                            onOpenEmailModal={(t) =>
                              setEmailModal({
                                mode: 'single',
                                tasks: [t],
                                defaultRecipient: t.emailRecipient || user?.email || '',
                              })
                            }
                          />
                        ))}
                      </div>
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-3">
                {filteredTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    onToggleComplete={(t) => void handleToggleComplete(t)}
                    onDelete={(t) => void handleDeleteTask(t)}
                    onOpenEmailModal={(t) =>
                      setEmailModal({
                        mode: 'single',
                        tasks: [t],
                        defaultRecipient: t.emailRecipient || user?.email || '',
                      })
                    }
                  />
                ))}
              </div>
            )}
          </div>

          {/* Right Column: Progress, Project Backlog Card, Alerts & Email Logs */}
          <aside className="space-y-5 lg:col-span-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-slate-900">Daily Progress</h2>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
                  {stats.completionRate}%
                </span>
              </div>

              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-indigo-600 transition-all duration-500"
                  style={{ width: `${stats.completionRate}%` }}
                />
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] font-medium text-slate-500">Pending</p>
                  <p className="mt-0.5 text-xl font-bold text-slate-900">{stats.pending}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] font-medium text-slate-500">Due Today</p>
                  <p className="mt-0.5 text-xl font-bold text-indigo-600">{stats.dueToday}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] font-medium text-slate-500">Overdue</p>
                  <p className="mt-0.5 text-xl font-bold text-rose-600">{stats.overdue}</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-3">
                  <p className="text-[11px] font-medium text-slate-500">Completed</p>
                  <p className="mt-0.5 text-xl font-bold text-emerald-600">{stats.completed}</p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FolderGit2 className="h-4 w-4 text-indigo-600" />
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Project Backlog Audit
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setBacklogModalOpen(true)}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  Open
                </button>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                6 repositories scanned with 16 unfinished items organized per project.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('projects')}
                className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                View Tasks Grouped by Project
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-indigo-600" />
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Phone &amp; Desktop Alerts
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSendTestNotification()}
                  className="text-xs font-semibold text-indigo-600 transition hover:text-indigo-700"
                >
                  Test Alert
                </button>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                Install TaskPulse on your phone for home-screen access and native notification alerts.
              </p>
              <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
                <span className="font-medium text-slate-700">Chime on reminder</span>
                <button
                  type="button"
                  onClick={() => setSoundEnabled((prev) => !prev)}
                  className={`rounded-full px-2.5 py-1 font-semibold transition ${
                    soundEnabled ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {soundEnabled ? 'On' : 'Off'}
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-indigo-600" />
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Recent Email Activity
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenDigestModal()}
                  className="text-xs font-semibold text-indigo-600 transition hover:text-indigo-700"
                >
                  Send Digest
                </button>
              </div>

              {emailLogs.length === 0 ? (
                <p className="mt-3 text-xs leading-relaxed text-slate-500">
                  No emails sent yet. Click <strong>Email</strong> on any task or{' '}
                  <strong>Send Digest</strong> to email a summary.
                </p>
              ) : (
                <div className="mt-3 space-y-2.5">
                  {emailLogs.slice(0, 5).map((log) => (
                    <div
                      key={log.id}
                      className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs"
                    >
                      <p className="truncate font-semibold text-slate-800">{log.subject}</p>
                      <p className="mt-0.5 truncate text-slate-500">To: {log.to}</p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {new Date(log.sentAt).toLocaleString()} · {log.taskCount}{' '}
                        {log.taskCount === 1 ? 'task' : 'tasks'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>

      {/* Notification Slide-over */}
      <NotificationDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        notifications={notifications}
        permission={permission}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((prev) => !prev)}
        onRequestPermission={() => void handleRequestPermission()}
        onSendTestNotification={() => void handleSendTestNotification()}
        onMarkAllRead={() => void handleMarkAllNotificationsRead()}
        onDeleteNotification={(id) => void handleDeleteNotification(id)}
      />

      {/* Modals */}
      {emailModal && (
        <EmailConfirmModal
          modal={emailModal}
          onClose={() => setEmailModal(null)}
          onEmailSent={handleEmailSent}
        />
      )}

      <DailyProgramModal
        open={programModalOpen}
        onClose={() => setProgramModalOpen(false)}
        existingProjects={allProjectNames}
        onImportProgram={handleImportDailyProgram}
      />

      <ProjectBacklogModal
        open={backlogModalOpen}
        onClose={() => setBacklogModalOpen(false)}
        existingTasks={tasks}
        onImportGroups={importProjectGroups}
      />

      <InstallPhoneModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        deferredPrompt={deferredPrompt}
        onTriggerInstall={handleTriggerInstall}
        isStandalone={isStandalone}
        permission={permission}
        onRequestNotifications={handleRequestPermission}
      />

      {/* Toast Stack */}
      <div className="fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="animate-slide-in flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg"
          >
            <div>
              <p className="text-xs font-bold text-slate-900">{toast.title}</p>
              <p className="mt-0.5 text-xs text-slate-600">{toast.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Dismiss toast"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
