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
  Calendar,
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
  SlidersHorizontal,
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
import { SCHEDULED_PROGRAM_ITEMS } from './data/dailyProgram';
import {
  EmailLogRecord,
  EmailModalState,
  FilterTab,
  NotificationRecord,
  ProjectBacklogGroup,
  TaskCategory,
  TaskItem,
  ToastMessage,
} from './types';
import { TaskCard } from './components/TaskCard';
import { NotificationDrawer } from './components/NotificationDrawer';
import { EmailConfirmModal } from './components/EmailConfirmModal';
import { DailyProgramModal, ParsedProgramItem } from './components/DailyProgramModal';
import { ProjectBacklogModal } from './components/ProjectBacklogModal';
import { BeforeInstallPromptEvent, InstallPhoneModal } from './components/InstallPhoneModal';
import { TaskEditorModal, TaskFormPayload } from './components/TaskEditorModal';

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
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

  // Quick-add inline title
  const [quickTitle, setQuickTitle] = useState('');
  const [savingQuick, setSavingQuick] = useState(false);

  // Filters & UI
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [categoryFilter, setCategoryFilter] = useState<TaskCategory | 'all'>('all');
  const [projectFilter, setProjectFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  // Modals / Drawers
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [emailModal, setEmailModal] = useState<EmailModalState | null>(null);
  const [programModalOpen, setProgramModalOpen] = useState(false);
  const [backlogModalOpen, setBacklogModalOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);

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
      }, 5000);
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

  // Auto-sync assistant-scheduled Daily Program items once per unique syncId
  const programSyncedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!user || !tasksLoadedOnce || !notifsLoadedOnce) return;

    const syncedIds = new Set(notifications.map((n) => n.taskId).filter(Boolean));
    const existingKeys = new Set(
      tasks.map((t) => `${t.project.toLowerCase()}::${t.title.toLowerCase()}`)
    );

    const pendingSeeds = SCHEDULED_PROGRAM_ITEMS.filter(
      (item) =>
        !programSyncedRef.current.has(item.syncId) &&
        !syncedIds.has(item.syncId) &&
        !existingKeys.has(`${item.project.toLowerCase()}::${item.title.toLowerCase()}`)
    );

    if (pendingSeeds.length === 0) return;

    const batch = writeBatch(db);
    const nowIso = new Date().toISOString();

    for (const seed of pendingSeeds) {
      programSyncedRef.current.add(seed.syncId);
      const existingToUpdate = seed.replacesTitle
        ? tasks.find(
            (t) =>
              t.project.toLowerCase() === seed.project.toLowerCase() &&
              t.title.toLowerCase() === seed.replacesTitle!.toLowerCase()
          )
        : undefined;

      if (existingToUpdate) {
        batch.update(doc(db, 'tasks', existingToUpdate.id), {
          project: seed.project.slice(0, 80),
          title: seed.title.slice(0, 140),
          notes: seed.notes.slice(0, 1000),
          category: seed.category,
          priority: seed.priority,
          dueAt: new Date(seed.dueAt).toISOString(),
          reminderAt: new Date(seed.reminderAt).toISOString(),
          reminderSent: false,
          updatedAt: nowIso,
        });
      } else {
        const taskRef = doc(collection(db, 'tasks'));
        batch.set(taskRef, {
          ownerId: user.uid,
          project: seed.project.slice(0, 80),
          title: seed.title.slice(0, 140),
          notes: seed.notes.slice(0, 1000),
          category: seed.category,
          priority: seed.priority,
          completed: false,
          dueAt: new Date(seed.dueAt).toISOString(),
          reminderAt: new Date(seed.reminderAt).toISOString(),
          reminderSent: false,
          emailReminder: true,
          emailRecipient: (user.email || '').slice(0, 160),
          lastEmailedAt: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }

      const notifRef = doc(collection(db, 'notifications'));
      batch.set(notifRef, {
        ownerId: user.uid,
        taskId: seed.syncId,
        type: 'system',
        title: `Scheduled: ${seed.title}`.slice(0, 140),
        message: `Reminder set for ${new Date(seed.reminderAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}.`.slice(0, 400),
        read: false,
        createdAt: nowIso,
      });
    }

    batch
      .commit()
      .then(() => {
        addToast(
          'Today’s Program Synced',
          `Added ${pendingSeeds.length} scheduled meeting${pendingSeeds.length > 1 ? 's' : ''} with alerts.`,
          'success'
        );
      })
      .catch((err) => handleFirestoreError(err, OperationType.WRITE, 'tasks'));
  }, [user, tasksLoadedOnce, notifsLoadedOnce, tasks, notifications, addToast]);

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

  async function handleQuickAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed) return;
    setSavingQuick(true);
    try {
      await handleSaveTask({
        title: trimmed,
        notes: '',
        project: projectFilter !== 'all' ? projectFilter : 'General',
        category: 'work',
        priority: 'medium',
        dueAt: '',
        reminderAt: '',
        emailReminder: true,
        emailRecipient: user?.email || '',
      });
      setQuickTitle('');
    } finally {
      setSavingQuick(false);
    }
  }

  async function handleSaveTask(payload: TaskFormPayload) {
    let currentUser = auth.currentUser;
    if (!currentUser) {
      currentUser = await signInWithGoogle();
      if (!currentUser) return;
    }

    const nowIso = new Date().toISOString();
    const cleanProject = payload.project.trim().slice(0, 80) || 'General';
    const cleanTitle = payload.title.trim().slice(0, 140);
    const cleanNotes = payload.notes.trim().slice(0, 1000);
    const recipient = (payload.emailRecipient.trim() || currentUser.email || '').slice(0, 160);

    try {
      if (payload.id) {
        const existing = tasks.find((t) => t.id === payload.id);
        const reminderChanged = existing?.reminderAt !== payload.reminderAt;
        if (reminderChanged) {
          firedReminderIdsRef.current.delete(payload.id);
        }
        await updateDoc(doc(db, 'tasks', payload.id), {
          project: cleanProject,
          title: cleanTitle,
          notes: cleanNotes,
          category: payload.category,
          priority: payload.priority,
          dueAt: payload.dueAt,
          reminderAt: payload.reminderAt,
          reminderSent: reminderChanged ? false : Boolean(existing?.reminderSent),
          emailReminder: payload.emailReminder,
          emailRecipient: recipient,
          updatedAt: nowIso,
        });
        addToast('Task updated', `"${cleanTitle}" saved.`, 'success');
      } else {
        const newRef = await addDoc(collection(db, 'tasks'), {
          ownerId: currentUser.uid,
          project: cleanProject,
          title: cleanTitle,
          notes: cleanNotes,
          category: payload.category,
          priority: payload.priority,
          completed: false,
          dueAt: payload.dueAt,
          reminderAt: payload.reminderAt,
          reminderSent: false,
          emailReminder: payload.emailReminder,
          emailRecipient: recipient,
          lastEmailedAt: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        if (payload.reminderAt) {
          await addDoc(collection(db, 'notifications'), {
            ownerId: currentUser.uid,
            taskId: newRef.id,
            type: 'system',
            title: 'Reminder scheduled',
            message: `"${cleanTitle.slice(0, 80)}" will alert at ${new Date(
              payload.reminderAt
            ).toLocaleString()}.`,
            read: false,
            createdAt: nowIso,
          });
        }

        addToast('Task added', `"${cleanTitle}" added to ${cleanProject}.`, 'success');
      }
    } catch (err) {
      handleFirestoreError(
        err,
        payload.id ? OperationType.UPDATE : OperationType.CREATE,
        payload.id ? `tasks/${payload.id}` : 'tasks'
      );
    }
  }

  async function handleQuickNotify(task: TaskItem, minutes: number) {
    const targetIso = new Date(Date.now() + minutes * 60_000).toISOString();
    firedReminderIdsRef.current.delete(task.id);
    try {
      await updateDoc(doc(db, 'tasks', task.id), {
        project: task.project || 'General',
        reminderAt: targetIso,
        reminderSent: false,
        updatedAt: new Date().toISOString(),
      });
      addToast(
        `Reminder set (+${minutes}m)`,
        `We'll notify you for "${task.title}" at ${new Date(targetIso).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}.`,
        'info'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tasks/${task.id}`);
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
      defaultRecipient: user?.email || '',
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
  const ringCircumference = 2 * Math.PI * 26;
  const ringOffset = ringCircumference * (1 - stats.completionRate / 100);

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-slate-50 pb-24 text-slate-900 md:pb-10">
      {/* Clean Mobile-First Top App Bar */}
      <header className="pt-safe sticky top-0 z-30 w-full border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 py-2.5 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/logo.png"
              alt="TaskPulse logo"
              className="h-9 w-9 shrink-0 rounded-xl shadow-xs sm:h-10 sm:w-10"
            />
            <div className="min-w-0">
              <h1 className="font-display truncate text-base font-extrabold tracking-tight text-slate-900 sm:text-lg">
                TaskPulse
              </h1>
              <p className="hidden text-xs text-slate-500 sm:block">
                Tasks, Projects, Phone Alerts &amp; Email Reminders
              </p>
            </div>
          </div>

          <div className="hidden max-w-xs flex-1 md:block">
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

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((prev) => !prev)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-2xs transition hover:bg-slate-50 md:hidden"
              aria-label="Toggle search"
            >
              <Search className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setProgramModalOpen(true)}
              className="hidden shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 shadow-2xs transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 md:inline-flex"
            >
              <CalendarClock className="h-4 w-4 text-indigo-600" />
              Daily Program
            </button>

            <button
              type="button"
              onClick={() => setBacklogModalOpen(true)}
              className="hidden shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 shadow-2xs transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 md:inline-flex"
            >
              <FolderGit2 className="h-4 w-4 text-indigo-600" />
              Projects
            </button>

            <button
              type="button"
              onClick={() => setInstallModalOpen(true)}
              className="hidden shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 shadow-2xs transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 sm:inline-flex"
              title="Install on Phone"
            >
              <Smartphone className="h-4 w-4 text-indigo-600" />
              <span className="hidden lg:inline">Phone App</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenDigestModal()}
              className="hidden shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold whitespace-nowrap text-slate-700 shadow-2xs transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 sm:inline-flex"
              title="Send Email Digest"
            >
              <Mail className="h-4 w-4" />
              <span className="hidden md:inline">Email</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-2xs transition hover:bg-slate-50"
              aria-label="Open notifications"
            >
              {unreadNotifications > 0 ? (
                <BellRing className="h-4 w-4 text-indigo-600" />
              ) : (
                <Bell className="h-4 w-4" />
              )}
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            {authReady && user ? (
              <div className="flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-1 pr-1.5 pl-1">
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
                className="inline-flex h-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 px-3.5 text-xs font-semibold whitespace-nowrap text-white shadow-xs transition hover:bg-slate-800"
              >
                Sign in
              </button>
            )}
          </div>
        </div>

        {/* Expandable Mobile Search Bar */}
        {mobileSearchOpen && (
          <div className="border-t border-slate-100 px-4 py-2.5 md:hidden">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks, notes, or projects..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-6xl px-4 py-4 sm:px-6 sm:py-6">
        {(authError || showBrowserSignInLink) && (
          <div
            role="alert"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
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

        {/* Hero Greeting & Progress Card (Full-width native card on mobile) */}
        <section className="mb-5 w-full overflow-hidden rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-700 p-5 text-white shadow-lg shadow-indigo-600/15 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1.5">
              <p className="text-[11px] font-semibold tracking-wider text-indigo-100 uppercase">
                {new Date().toLocaleDateString([], {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                })}
              </p>
              <h2 className="font-display text-xl font-extrabold sm:text-2xl">
                {getGreeting()}
                {user?.displayName ? `, ${user.displayName.split(' ')[0]}` : ''}
              </h2>
              <p className="max-w-md text-xs leading-relaxed text-indigo-100 sm:text-sm">
                {stats.pending === 0
                  ? 'You are all caught up. Add a task or paste your daily program to stay ahead.'
                  : `${stats.pending} active ${stats.pending === 1 ? 'task' : 'tasks'}${
                      stats.dueToday > 0 ? ` · ${stats.dueToday} due today` : ''
                    }${stats.overdue > 0 ? ` · ${stats.overdue} overdue` : ''}.`}
              </p>

              <div className="flex flex-wrap gap-2 pt-2">
                {permission !== 'granted' && permission !== 'unsupported' && (
                  <button
                    type="button"
                    onClick={() => void handleRequestPermission()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-bold whitespace-nowrap text-indigo-700 shadow-xs transition hover:bg-indigo-50"
                  >
                    <BellRing className="h-3.5 w-3.5" />
                    Enable Alerts
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setProgramModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-white backdrop-blur-xs transition hover:bg-white/25"
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  Daily Program
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenDigestModal()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-white backdrop-blur-xs transition hover:bg-white/25 sm:hidden"
                >
                  <Mail className="h-3.5 w-3.5" />
                  Email Digest
                </button>

                {!isStandalone && (
                  <button
                    type="button"
                    onClick={() => setInstallModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-white backdrop-blur-xs transition hover:bg-white/25"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    Install App
                  </button>
                )}
              </div>
            </div>

            {/* Full-width Circular Progress Block on Mobile */}
            <div className="flex w-full items-center justify-between gap-4 rounded-2xl bg-white/12 px-4 py-3 backdrop-blur-xs sm:w-auto sm:justify-start">
              <div className="relative flex h-16 w-16 shrink-0 items-center justify-center">
                <svg className="h-16 w-16 -rotate-90" viewBox="0 0 64 64">
                  <circle
                    cx="32"
                    cy="32"
                    r="26"
                    fill="none"
                    stroke="rgba(255,255,255,0.22)"
                    strokeWidth="6"
                  />
                  <circle
                    cx="32"
                    cy="32"
                    r="26"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="transition-all duration-500"
                  />
                </svg>
                <span className="absolute text-sm font-extrabold text-white">
                  {stats.completionRate}%
                </span>
              </div>
              <div className="grid flex-1 grid-cols-4 gap-2 text-center text-xs sm:flex-none sm:grid-cols-2 sm:gap-x-4 sm:gap-y-1 sm:text-left">
                <div>
                  <span className="text-[11px] text-indigo-200">Done</span>
                  <p className="font-bold text-white">{stats.completed}</p>
                </div>
                <div>
                  <span className="text-[11px] text-indigo-200">Pending</span>
                  <p className="font-bold text-white">{stats.pending}</p>
                </div>
                <div>
                  <span className="text-[11px] text-indigo-200">Today</span>
                  <p className="font-bold text-white">{stats.dueToday}</p>
                </div>
                <div>
                  <span className="text-[11px] text-indigo-200">Overdue</span>
                  <p className="font-bold text-rose-200">{stats.overdue}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Quick Add & Task List (min-w-0 prevents horizontal flex expansion!) */}
          <div className="min-w-0 space-y-4 lg:col-span-8">
            {/* Fast Quick-Add Bar */}
            <form
              onSubmit={(e) => void handleQuickAddSubmit(e)}
              className="flex w-full items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs"
            >
              <input
                type="text"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                maxLength={140}
                placeholder="Quick add a task..."
                className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400"
              />
              <button
                type="button"
                onClick={() => {
                  setEditingTask(null);
                  setEditorOpen(true);
                }}
                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                title="Open full task options"
                aria-label="Open full task options"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Options</span>
              </button>
              <button
                type="submit"
                disabled={savingQuick || !quickTitle.trim()}
                className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold whitespace-nowrap text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                {savingQuick ? '...' : 'Add'}
              </button>
            </form>

            {/* Scrollable Filter Tabs + Project/Category Selectors */}
            <div className="space-y-2.5">
              <div className="no-scrollbar flex w-full items-center gap-1.5 overflow-x-auto pb-0.5">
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
                    className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold whitespace-nowrap transition ${
                      activeTab === tab
                        ? 'bg-slate-900 text-white shadow-2xs'
                        : 'border border-slate-200/80 bg-white text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
                <select
                  value={projectFilter}
                  onChange={(e) => setProjectFilter(e.target.value)}
                  className="w-full truncate rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none sm:w-auto"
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
                  className="w-full truncate rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none sm:w-auto"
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

            {/* Mobile-friendly Audited Projects Strip when viewing Projects tab */}
            {activeTab === 'projects' && (
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/70 px-4 py-3 lg:hidden">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-indigo-950">GitHub Project Backlog</p>
                  <p className="truncate text-[11px] text-indigo-700">
                    6 repositories audited · 16 pending items
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setBacklogModalOpen(true)}
                  className="shrink-0 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs"
                >
                  Inspect / Sync
                </button>
              </div>
            )}

            {/* Task List */}
            {!user && authReady ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center sm:p-8">
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                  <Sparkles className="h-5 w-5" />
                </div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  16 unfinished tasks across 6 projects ready
                </h2>
                <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">
                  Sign in with Google to sync your project tasks, schedule phone notifications,
                  and manage your daily program.
                </p>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 sm:w-auto"
                  >
                    Sign in &amp; Sync Projects
                  </button>
                  <button
                    type="button"
                    onClick={() => setBacklogModalOpen(true)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:w-auto"
                  >
                    Preview Audited Projects
                  </button>
                </div>
              </div>
            ) : filteredTasks.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                <p className="text-sm font-semibold text-slate-700">No tasks match this view</p>
                <p className="mt-1 text-xs text-slate-500">
                  Tap + below to add a task, paste your Daily Program, or inspect Projects.
                </p>
              </div>
            ) : activeTab === 'projects' ? (
              <div className="space-y-5">
                {groupedByProject.map(([projName, projTasks]) => {
                  const doneCount = projTasks.filter((t) => t.completed).length;
                  return (
                    <section key={projName} className="space-y-3">
                      <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <FolderGit2 className="h-4 w-4 shrink-0 text-indigo-600" />
                          <h2 className="font-display truncate text-sm font-bold text-slate-900">
                            {projName}
                          </h2>
                          <span className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
                            {doneCount}/{projTasks.length}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenDigestModal(projName)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          Email
                        </button>
                      </div>
                      <div className="space-y-3">
                        {projTasks.map((task) => (
                          <TaskCard
                            key={task.id}
                            task={task}
                            onToggleComplete={(t) => void handleToggleComplete(t)}
                            onEdit={(t) => {
                              setEditingTask(t);
                              setEditorOpen(true);
                            }}
                            onQuickNotify={(t, mins) => void handleQuickNotify(t, mins)}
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
                    onEdit={(t) => {
                      setEditingTask(t);
                      setEditorOpen(true);
                    }}
                    onQuickNotify={(t, mins) => void handleQuickNotify(t, mins)}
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

          {/* Right Column (Desktop only — keeps mobile screen clean & focused) */}
          <aside className="hidden min-w-0 space-y-5 lg:col-span-4 lg:block">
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
                  Inspect
                </button>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                6 repositories scanned with 16 unfinished items organized per project.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('projects')}
                className="mt-3 w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                Group Tasks by Project
              </button>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-indigo-600" />
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Alerts &amp; Sound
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
                Reminders trigger mobile &amp; desktop popups, toast alerts, and an optional chime.
              </p>
              <div className="mt-3 flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs">
                <span className="font-medium text-slate-700">Chime on reminder</span>
                <button
                  type="button"
                  onClick={() => setSoundEnabled((prev) => !prev)}
                  className={`rounded-full px-3 py-1 font-semibold transition ${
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
                  No emails sent yet. Tap <strong>Email</strong> on any task or{' '}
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

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-center px-2 pt-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`flex flex-col items-center gap-0.5 py-1 text-[10px] font-semibold ${
              activeTab === 'all' ? 'text-indigo-600' : 'text-slate-500'
            }`}
          >
            <ListTodo className="h-5 w-5" />
            Tasks
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('today')}
            className={`flex flex-col items-center gap-0.5 py-1 text-[10px] font-semibold ${
              activeTab === 'today' ? 'text-indigo-600' : 'text-slate-500'
            }`}
          >
            <Calendar className="h-5 w-5" />
            Today
          </button>

          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => {
                setEditingTask(null);
                setEditorOpen(true);
              }}
              className="-mt-6 flex h-13 w-13 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-600/35 transition active:scale-95"
              aria-label="Add new task"
            >
              <Plus className="h-6 w-6 stroke-[2.5]" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab('projects')}
            className={`flex flex-col items-center gap-0.5 py-1 text-[10px] font-semibold ${
              activeTab === 'projects' ? 'text-indigo-600' : 'text-slate-500'
            }`}
          >
            <FolderGit2 className="h-5 w-5" />
            Projects
          </button>

          <button
            type="button"
            onClick={() => setProgramModalOpen(true)}
            className="flex flex-col items-center gap-0.5 py-1 text-[10px] font-semibold text-slate-500 hover:text-indigo-600"
          >
            <CalendarClock className="h-5 w-5" />
            Program
          </button>
        </div>
      </nav>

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
      <TaskEditorModal
        open={editorOpen}
        editingTask={editingTask}
        defaultEmail={user?.email || ''}
        projectOptions={allProjectNames}
        onClose={() => {
          setEditorOpen(false);
          setEditingTask(null);
        }}
        onSave={handleSaveTask}
      />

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
      <div className="fixed right-4 bottom-24 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 md:bottom-5">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="animate-slide-in flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 p-3.5 shadow-xl backdrop-blur-sm"
          >
            <div>
              <p className="text-xs font-bold text-slate-900">{toast.title}</p>
              <p className="mt-0.5 text-xs text-slate-600">{toast.message}</p>
            </div>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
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
