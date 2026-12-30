import React, { useMemo, useState } from 'react';
import { Mail, Send, X, AlertCircle, ExternalLink } from 'lucide-react';
import { EmailModalState } from '../types';
import {
  hasValidAccessToken,
  isGoogleClientConfigured,
  sendGmailMessage,
} from '../services/googleAuth';
import { GoogleAuthorizeButton } from './GoogleAuthorizeButton';

interface EmailConfirmModalProps {
  modal: EmailModalState;
  onClose: () => void;
  onEmailSent: (info: { to: string; subject: string; taskCount: number; taskIds: string[] }) => Promise<void>;
}

export function EmailConfirmModal({ modal, onClose, onEmailSent }: EmailConfirmModalProps) {
  const [recipient, setRecipient] = useState(modal.defaultRecipient);
  const [customNote, setCustomNote] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const clientConfigured = isGoogleClientConfigured();
  const hasToken = hasValidAccessToken();

  const subject = useMemo(() => {
    if (modal.mode === 'single' && modal.tasks[0]) {
      return `Task Reminder: ${modal.tasks[0].title}`;
    }
    return `To-Do List Digest (${modal.tasks.length} ${modal.tasks.length === 1 ? 'task' : 'tasks'})`;
  }, [modal]);

  const bodyText = useMemo(() => {
    const lines: string[] = [];
    if (modal.mode === 'single' && modal.tasks[0]) {
      const t = modal.tasks[0];
      lines.push(`Reminder for your task: ${t.title}`);
      lines.push(`Priority: ${t.priority.toUpperCase()} | Category: ${t.category}`);
      if (t.dueAt) lines.push(`Due: ${new Date(t.dueAt).toLocaleString()}`);
      if (t.notes) lines.push(`\nNotes:\n${t.notes}`);
    } else {
      lines.push(`Here is your To-Do List summary (${modal.tasks.length} tasks):`);
      lines.push('');
      modal.tasks.forEach((t, idx) => {
        const due = t.dueAt ? ` — Due ${new Date(t.dueAt).toLocaleString()}` : '';
        const status = t.completed ? '[Done]' : '[Pending]';
        lines.push(`${idx + 1}. ${status} ${t.title} (${t.priority.toUpperCase()})${due}`);
        if (t.notes) lines.push(`   Note: ${t.notes}`);
      });
    }
    if (customNote.trim()) {
      lines.push('');
      lines.push(`Personal note: ${customNote.trim()}`);
    }
    lines.push('');
    lines.push('— Sent from TaskPulse To-Do List');
    return lines.join('\n');
  }, [modal, customNote]);

  const mailtoHref = useMemo(() => {
    const params = new URLSearchParams({
      subject,
      body: bodyText,
    });
    return `mailto:${encodeURIComponent(recipient.trim())}?${params.toString()}`;
  }, [recipient, subject, bodyText]);

  async function handleConfirmSend(e: React.FormEvent) {
    e.preventDefault();
    const target = recipient.trim();
    if (!target || !target.includes('@')) {
      setErrorMsg('Please enter a valid recipient email address.');
      return;
    }

    setSending(true);
    setErrorMsg(null);
    try {
      await sendGmailMessage({
        to: target,
        subject,
        bodyText,
      });
      await onEmailSent({
        to: target,
        subject,
        taskCount: modal.tasks.length,
        taskIds: modal.tasks.map((t) => t.id),
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send email via Gmail.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="email-modal-title"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h2 id="email-modal-title" className="font-display text-base font-bold text-slate-900">
                {modal.mode === 'single' ? 'Send Task Reminder Email' : 'Send Task Digest Email'}
              </h2>
              <p className="text-xs text-slate-500">
                Action: Send via Gmail · {modal.tasks.length}{' '}
                {modal.tasks.length === 1 ? 'task' : 'tasks'} included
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

        <form onSubmit={handleConfirmSend} className="space-y-4 p-6">
          {!clientConfigured && (
            <div
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div className="space-y-1.5">
                  <p className="font-semibold">Direct Gmail API Client ID not configured yet</p>
                  <p className="leading-relaxed text-amber-800">
                    Set <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">VITE_GOOGLE_CLIENT_ID</code> in{' '}
                    <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">.env</code> to send directly via Gmail,
                    or use your default mail client below.
                  </p>
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div className="space-y-2">
                <p>{errorMsg}</p>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="email-recipient" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Recipient Email
            </label>
            <input
              id="email-recipient"
              type="email"
              required
              maxLength={160}
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="name@example.com"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <label htmlFor="email-note" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Optional Note
            </label>
            <input
              id="email-note"
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="Add context for this reminder..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Email Preview</span>
              <span className="text-[11px] font-medium text-slate-500">Subject: {subject}</span>
            </div>
            <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700">
              {bodyText}
            </pre>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <a
              href={mailtoHref}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition hover:text-indigo-600"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Open in Mail App
            </a>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Cancel
              </button>

              {clientConfigured && !hasToken ? (
                <GoogleAuthorizeButton
                  label={sending ? 'Sending...' : 'Confirm & Send via Gmail'}
                  onClick={() => {
                    const fakeEvent = { preventDefault: () => {} } as React.FormEvent;
                    void handleConfirmSend(fakeEvent);
                  }}
                  disabled={sending}
                />
              ) : (
                <button
                  type="submit"
                  disabled={sending || !clientConfigured}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  {sending ? 'Sending...' : 'Confirm & Send'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
