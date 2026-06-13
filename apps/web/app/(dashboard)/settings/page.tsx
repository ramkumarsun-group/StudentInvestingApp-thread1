'use client';

import { useState, useEffect } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useSession, signOut } from 'next-auth/react';
import { User, AlertTriangle, Trash2, ShieldCheck, Copy } from 'lucide-react';
import { toast } from 'sonner';
import apiClient from '@/lib/api-client';

type PendingInvite = {
  id: string;
  invite_email: string;
  status: string;
  expires_at: string;
} | null;

export default function SettingsPage() {
  const { data: session, update } = useSession();
  const user = session?.user as { name?: string; email?: string; role?: string; isMinor?: boolean } | undefined;
  const isMinorStudent = user?.role === 'student' && user?.isMinor === true;

  // ── Profile section ───────────────────────────────────────────────────────
  // Fix #30: useState initial value runs before session hydrates — user?.name is undefined.
  // useEffect syncs the field once the session resolves.
  const [username, setUsername] = useState(user?.name ?? '');
  const [usernameError, setUsernameError] = useState('');

  useEffect(() => {
    if (user?.name) setUsername(user.name);
  }, [user?.name]);

  const updateMutation = useMutation({
    mutationFn: (newUsername: string) => apiClient.patch('/auth/profile', { username: newUsername }),
    onSuccess: () => {
      toast.success('Username updated!');
      setUsernameError('');
      // Refresh session so session.user.name reflects the new username
      update();
    },
    onError: (err: unknown) => {
      const code = (err as { response?: { data?: { error?: { code?: string } } } })
        ?.response?.data?.error?.code;
      if (code === 'DUPLICATE_USERNAME') {
        setUsernameError('This username is already taken');
      } else {
        setUsernameError('Failed to update — please try again');
      }
    },
  });

  function handleSaveUsername() {
    if (!username.trim()) {
      setUsernameError('Username cannot be empty');
      return;
    }
    setUsernameError('');
    updateMutation.mutate(username.trim());
  }

  // ── T3.10: Guardian invite ────────────────────────────────────────────────
  const [guardianEmail, setGuardianEmail] = useState('');
  const [lastInviteUrl, setLastInviteUrl] = useState('');

  const { data: pendingInvite, refetch: refetchInvite } = useQuery({
    queryKey: ['pending-guardian-invite'],
    queryFn: () =>
      apiClient
        .get('/guardian/pending-invite')
        .then((r: { data: PendingInvite }) => r.data),
    enabled: isMinorStudent,
  });

  const inviteMutation = useMutation({
    mutationFn: (email: string) => apiClient.post('/guardian/invite', { guardianEmail: email }),
    onSuccess: (res) => {
      const data = res as unknown as { inviteUrl?: string };
      toast.success('Guardian invite sent!');
      setGuardianEmail('');
      refetchInvite();
      if (data.inviteUrl) {
        setLastInviteUrl(data.inviteUrl);
        navigator.clipboard.writeText(data.inviteUrl).catch(() => {});
      }
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'Failed to send invite';
      toast.error(msg);
    },
  });

  // ── Account deletion flow ─────────────────────────────────────────────────
  // Steps: idle → warn-teacher (teachers only) → confirm-input → deleting
  const [deleteStep, setDeleteStep] = useState<'idle' | 'warn-teacher' | 'confirm-input'>('idle');
  const [confirmText, setConfirmText] = useState('');
  const [teacherWarning, setTeacherWarning] = useState<{
    message: string;
    classCount: number;
  } | null>(null);

  const deleteMutation = useMutation({
    mutationFn: (confirmed: boolean) =>
      apiClient.delete('/auth/account', { data: { confirmed } }),
    onSuccess: (res) => {
      const data = res as unknown as { warning?: boolean; message?: string; classCount?: number };
      if (data.warning) {
        // Teacher with active classes — show warning before final confirmation
        setTeacherWarning({ message: data.message ?? '', classCount: data.classCount ?? 0 });
        setDeleteStep('warn-teacher');
      } else {
        // Deletion confirmed — sign out and redirect to home
        signOut({ callbackUrl: '/' });
      }
    },
    onError: () => toast.error('Deletion failed — please try again'),
  });

  function handleDeleteClick() {
    // First call: check for teacher warning (confirmed=false)
    deleteMutation.mutate(false);
  }

  function handleTeacherWarningContinue() {
    // Teacher acknowledged the warning — move to final confirmation step
    setDeleteStep('confirm-input');
  }

  function handleConfirmDelete() {
    if (confirmText.trim() !== 'DELETE') return;
    deleteMutation.mutate(true);
  }

  const canDelete = confirmText.trim() === 'DELETE';

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <h1 className="text-2xl font-bold text-white">Settings</h1>

      {/* ── Profile section ──────────────────────────────────────────────── */}
      <section className="card p-6 space-y-5">
        <div className="flex items-center gap-2 mb-1">
          <User size={18} className="text-primary" />
          <h2 className="font-semibold text-white">Profile</h2>
        </div>

        <div>
          <label className="text-sm text-on-surface-variant block mb-1.5">Email</label>
          <p className="text-on-surface text-sm">{user?.email ?? '—'}</p>
        </div>

        <div>
          <label htmlFor="username-input" className="text-sm text-on-surface-variant block mb-1.5">
            Display Name (username)
          </label>
          <input
            id="username-input"
            data-testid="username-input"
            value={username}
            onChange={(e) => { setUsername(e.target.value); setUsernameError(''); }}
            className="input w-full"
            placeholder="e.g. trader_joe"
          />
          {usernameError && (
            <p data-testid="username-error" className="text-negative text-xs mt-1">
              {usernameError}
            </p>
          )}
        </div>

        <button
          data-testid="save-username-btn"
          onClick={handleSaveUsername}
          disabled={updateMutation.isPending}
          className="btn-primary"
        >
          {updateMutation.isPending ? 'Saving…' : 'Save Changes'}
        </button>
      </section>

      {/* ── T3.10: Guardian Access (minor students only) ─────────────────── */}
      {isMinorStudent && (
        <section data-testid="guardian-section" className="card p-6 space-y-5">
          <div className="flex items-center gap-2 mb-1">
            <ShieldCheck size={18} className="text-primary" />
            <h2 className="font-semibold text-white">Guardian Access</h2>
          </div>

          {pendingInvite ? (
            <div className="bg-surface-container-high rounded-lg p-4 space-y-2">
              <p className="text-sm text-on-surface-variant">
                Pending invite sent to{' '}
                <span className="text-white font-medium">{pendingInvite.invite_email}</span>
              </p>
              <p className="text-xs text-on-surface-variant">
                Expires {new Date(pendingInvite.expires_at).toLocaleDateString()}
              </p>
            </div>
          ) : (
            <>
              <p className="text-sm text-on-surface-variant">
                Invite a parent or guardian to view your progress in read-only mode.
              </p>
              <div>
                <label className="text-sm text-on-surface-variant block mb-1.5">
                  Guardian email address
                </label>
                <input
                  data-testid="guardian-email-input"
                  type="email"
                  value={guardianEmail}
                  onChange={(e) => setGuardianEmail(e.target.value)}
                  className="input w-full"
                  placeholder="parent@example.com"
                />
              </div>
              <button
                data-testid="send-guardian-invite-btn"
                onClick={() => guardianEmail.trim() && inviteMutation.mutate(guardianEmail.trim())}
                disabled={inviteMutation.isPending || !guardianEmail.trim()}
                className="btn-secondary flex items-center gap-2 text-sm"
              >
                <Copy size={14} />
                {inviteMutation.isPending ? 'Sending…' : 'Send Invite'}
              </button>

              {/* Fix #33: show the invite link so teachers/students without email service can share it manually */}
              {lastInviteUrl && (
                <div
                  data-testid="invite-url-section"
                  className="bg-surface-container-high rounded-lg p-3 space-y-2"
                >
                  <p className="text-xs text-on-surface-variant">Share this link with your guardian:</p>
                  <div className="flex items-center gap-2">
                    <code
                      data-testid="invite-url"
                      className="text-xs text-primary break-all flex-1"
                    >
                      {lastInviteUrl}
                    </code>
                    <button
                      data-testid="copy-invite-url-btn"
                      onClick={() => {
                        navigator.clipboard.writeText(lastInviteUrl).then(
                          () => toast.success('Link copied!'),
                          () => toast.error('Failed to copy'),
                        );
                      }}
                      className="shrink-0 p-1.5 rounded hover:bg-surface-container transition-colors"
                      title="Copy link"
                    >
                      <Copy size={14} className="text-on-surface-variant" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* ── Danger Zone ──────────────────────────────────────────────────── */}
      <section className="card p-6 space-y-4 border border-negative/30">
        <div className="flex items-center gap-2">
          <AlertTriangle size={18} className="text-negative" />
          <h2 className="font-semibold text-negative">Danger Zone</h2>
        </div>

        <p className="text-on-surface-variant text-sm">
          Permanently delete your account and all associated data. This cannot be undone.
        </p>

        {deleteStep === 'idle' && (
          <button
            data-testid="delete-account-btn"
            onClick={handleDeleteClick}
            disabled={deleteMutation.isPending}
            className="flex items-center gap-2 px-4 py-2 rounded-lg border border-negative/50 text-negative hover:bg-negative/10 transition-colors text-sm font-medium disabled:opacity-50"
          >
            <Trash2 size={14} />
            {deleteMutation.isPending ? 'Checking…' : 'Delete Account'}
          </button>
        )}

        {/* Step 2: Teacher warning about active classes */}
        {deleteStep === 'warn-teacher' && teacherWarning && (
          <div
            data-testid="teacher-warning"
            className="bg-yellow-400/10 border border-yellow-400/30 rounded-lg p-4 space-y-3"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle size={16} className="text-yellow-400 mt-0.5 shrink-0" />
              <div>
                <p className="text-yellow-400 font-medium text-sm">Active Classes Detected</p>
                <p className="text-on-surface-variant text-sm mt-1">
                  Deleting your account will remove your {teacherWarning.classCount} active{' '}
                  {teacherWarning.classCount === 1 ? 'class' : 'classes'}. Enrolled students will
                  retain their own data.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                data-testid="teacher-warning-continue"
                onClick={handleTeacherWarningContinue}
                className="px-3 py-1.5 rounded-lg bg-negative/10 text-negative hover:bg-negative/20 transition-colors text-sm font-medium"
              >
                Continue with Deletion
              </button>
              <button
                onClick={() => setDeleteStep('idle')}
                className="px-3 py-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors text-sm"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Confirmation input */}
        {deleteStep === 'confirm-input' && (
          <div
            data-testid="delete-confirm-section"
            className="bg-negative/5 border border-negative/30 rounded-lg p-4 space-y-3"
          >
            <p className="text-on-surface text-sm">
              This is irreversible. Type{' '}
              <span className="font-mono font-bold text-negative">DELETE</span> to confirm.
            </p>
            <input
              data-testid="delete-confirm-input"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              className="input w-full"
              placeholder="Type DELETE"
              autoComplete="off"
            />
            <div className="flex gap-2">
              <button
                data-testid="confirm-delete-btn"
                onClick={handleConfirmDelete}
                disabled={!canDelete || deleteMutation.isPending}
                className="px-4 py-2 rounded-lg bg-negative text-white text-sm font-medium disabled:opacity-40 hover:bg-negative/80 transition-colors"
              >
                {deleteMutation.isPending ? 'Deleting…' : 'Delete My Account'}
              </button>
              <button
                onClick={() => { setDeleteStep('idle'); setConfirmText(''); }}
                className="px-4 py-2 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors text-sm"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
