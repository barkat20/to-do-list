import { Bell, CheckCheck, Mail, Clock, AlertTriangle, Trash2, X, Volume2, VolumeX } from 'lucide-react';
import { NotificationRecord } from '../types';

interface NotificationDrawerProps {
  open: boolean;
  onClose: () => void;
  notifications: NotificationRecord[];
  permission: NotificationPermission | 'unsupported';
  soundEnabled: boolean;
  onToggleSound: () => void;
  onRequestPermission: () => void;
  onSendTestNotification: () => void;
  onMarkAllRead: () => void;
  onDeleteNotification: (id: string) => void;
}

export function NotificationDrawer({
  open,
  onClose,
  notifications,
  permission,
  soundEnabled,
  onToggleSound,
  onRequestPermission,
  onSendTestNotification,
  onMarkAllRead,
  onDeleteNotification,
}: NotificationDrawerProps) {
  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">Notifications</h2>
              <p className="text-xs text-slate-500">
                {unreadCount} unread · Browser &amp; email alerts
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close notifications"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-slate-100 bg-slate-50/80 px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                  permission === 'granted'
                    ? 'bg-emerald-50 text-emerald-700'
                    : permission === 'denied'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-amber-50 text-amber-700'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    permission === 'granted'
                      ? 'bg-emerald-500'
                      : permission === 'denied'
                        ? 'bg-rose-500'
                        : 'bg-amber-500'
                  }`}
                />
                {permission === 'granted'
                  ? 'Desktop alerts enabled'
                  : permission === 'denied'
                    ? 'Desktop alerts blocked'
                    : permission === 'unsupported'
                      ? 'Browser alerts unsupported'
                      : 'Desktop alerts off'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleSound}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                title={soundEnabled ? 'Mute reminder chime' : 'Enable reminder chime'}
              >
                {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-indigo-600" /> : <VolumeX className="h-3.5 w-3.5 text-slate-400" />}
                {soundEnabled ? 'Sound On' : 'Muted'}
              </button>

              {permission !== 'granted' && permission !== 'unsupported' ? (
                <button
                  type="button"
                  onClick={onRequestPermission}
                  className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700"
                >
                  Enable Alerts
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onSendTestNotification}
                  className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                >
                  Test Alert
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-2.5">
          <span className="text-xs font-medium text-slate-500">
            Activity Feed ({notifications.length})
          </span>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 transition hover:text-indigo-700"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {notifications.length === 0 ? (
            <div className="flex h-60 flex-col items-center justify-center text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <Bell className="h-6 w-6" />
              </div>
              <p className="text-sm font-semibold text-slate-700">No notifications yet</p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Set a reminder time on any task or send an email reminder to see alerts appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {notifications.map((item) => (
                <div
                  key={item.id}
                  className={`group relative rounded-xl border p-3.5 transition ${
                    item.read
                      ? 'border-slate-200/80 bg-white'
                      : 'border-indigo-200 bg-indigo-50/40'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        item.type === 'email_sent'
                          ? 'bg-emerald-100 text-emerald-700'
                          : item.type === 'overdue'
                            ? 'bg-rose-100 text-rose-700'
                            : 'bg-indigo-100 text-indigo-700'
                      }`}
                    >
                      {item.type === 'email_sent' ? (
                        <Mail className="h-4 w-4" />
                      ) : item.type === 'overdue' ? (
                        <AlertTriangle className="h-4 w-4" />
                      ) : (
                        <Clock className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                        <button
                          type="button"
                          onClick={() => onDeleteNotification(item.id)}
                          className="rounded p-1 text-slate-400 opacity-0 transition hover:bg-slate-100 hover:text-rose-600 group-hover:opacity-100"
                          aria-label="Delete notification"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{item.message}</p>
                      <p className="mt-1.5 text-[11px] text-slate-400">
                        {new Date(item.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
