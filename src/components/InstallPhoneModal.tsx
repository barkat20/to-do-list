import { Smartphone, Download, Share, PlusSquare, BellRing, CheckCircle2, X } from 'lucide-react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallPhoneModalProps {
  open: boolean;
  onClose: () => void;
  deferredPrompt: BeforeInstallPromptEvent | null;
  onTriggerInstall: () => Promise<void>;
  isStandalone: boolean;
  permission: NotificationPermission | 'unsupported';
  onRequestNotifications: () => Promise<void>;
}

export function InstallPhoneModal({
  open,
  onClose,
  deferredPrompt,
  onTriggerInstall,
  isStandalone,
  permission,
  onRequestNotifications,
}: InstallPhoneModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-phone-title"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h2 id="install-phone-title" className="font-display text-base font-bold text-slate-900">
                Install TaskPulse on Your Phone
              </h2>
              <p className="text-xs text-slate-500">Works as a standalone mobile app with alerts</p>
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

        <div className="space-y-4 p-6 text-xs text-slate-700">
          {isStandalone ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-800">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              <p className="font-semibold">
                You are already running TaskPulse as an installed app!
              </p>
            </div>
          ) : deferredPrompt ? (
            <button
              type="button"
              onClick={() => void onTriggerInstall()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <Download className="h-4 w-4" />
              Install TaskPulse App Now
            </button>
          ) : null}

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="font-bold text-slate-900">Android (Chrome / Edge)</p>
            <ol className="list-inside list-decimal space-y-1 text-slate-600">
              <li>Open this URL in Chrome on your phone.</li>
              <li>
                Tap the browser menu (<strong>⋮</strong>) and choose{' '}
                <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </li>
              <li>Open TaskPulse from your Home Screen and tap <strong>Enable Notifications</strong>.</li>
            </ol>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="font-bold text-slate-900">iPhone / iPad (Safari)</p>
            <ol className="list-inside list-decimal space-y-1 text-slate-600">
              <li>
                Open this URL in Safari and tap the{' '}
                <Share className="inline h-3.5 w-3.5 text-indigo-600" /> <strong>Share</strong>{' '}
                button.
              </li>
              <li>
                Scroll down and tap{' '}
                <PlusSquare className="inline h-3.5 w-3.5 text-indigo-600" />{' '}
                <strong>Add to Home Screen</strong>.
              </li>
              <li>Launch the installed app from your Home Screen and allow notifications.</li>
            </ol>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50/60 p-3.5">
            <div className="flex items-center gap-2.5">
              <BellRing className="h-4 w-4 text-indigo-600" />
              <span className="font-medium text-slate-800">
                Phone alerts: {permission === 'granted' ? 'Enabled' : 'Not enabled yet'}
              </span>
            </div>
            {permission !== 'granted' && permission !== 'unsupported' && (
              <button
                type="button"
                onClick={() => void onRequestNotifications()}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white transition hover:bg-indigo-700"
              >
                Enable
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
