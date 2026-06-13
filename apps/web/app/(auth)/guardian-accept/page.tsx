'use client';

import { useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import apiClient from '@/lib/api-client';

export default function GuardianAcceptPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const acceptMutation = useMutation({
    mutationFn: ({ token: t, password: p }: { token: string; password: string }) =>
      apiClient.post('/guardian/accept', { token: t, password: p }),
    onSuccess: () => {
      toast.success('Account created! Log in to view your student\'s progress.');
      router.push('/login');
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ??
        'Failed to accept invite — link may have expired.';
      toast.error(msg);
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setPasswordError('Password must be at least 8 characters');
      return;
    }
    if (password !== confirmPassword) {
      setPasswordError('Passwords do not match');
      return;
    }
    setPasswordError('');
    if (token) {
      acceptMutation.mutate({ token, password });
    }
  }

  if (!token) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <div className="card p-8 max-w-md w-full text-center space-y-4">
          <ShieldCheck size={40} className="text-on-surface-variant mx-auto" />
          <p className="text-white font-semibold">Invalid or Missing Invite Link</p>
          <p className="text-sm text-on-surface-variant">
            This invite link is missing a token. Please ask the student to resend their invite.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <div className="card p-8 max-w-md w-full space-y-6">
        <div className="text-center space-y-2">
          <ShieldCheck size={40} className="text-primary mx-auto" />
          <h1 className="text-xl font-bold text-white">Set Up Guardian Account</h1>
          <p className="text-sm text-on-surface-variant">
            Create a password to access your student's read-only progress dashboard.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="guardian-password" className="text-sm text-on-surface-variant block mb-1.5">
              Password
            </label>
            <input
              id="guardian-password"
              data-testid="guardian-password"
              type="password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setPasswordError(''); }}
              className="input w-full"
              placeholder="At least 8 characters"
              autoComplete="new-password"
            />
          </div>

          <div>
            <label htmlFor="guardian-confirm-password" className="text-sm text-on-surface-variant block mb-1.5">
              Confirm Password
            </label>
            <input
              id="guardian-confirm-password"
              data-testid="guardian-confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(e) => { setConfirmPassword(e.target.value); setPasswordError(''); }}
              className="input w-full"
              placeholder="Repeat password"
              autoComplete="new-password"
            />
          </div>

          {passwordError && (
            <p data-testid="guardian-password-error" className="text-negative text-xs">
              {passwordError}
            </p>
          )}

          <button
            data-testid="guardian-accept-submit"
            type="submit"
            disabled={acceptMutation.isPending}
            className="btn-primary w-full"
          >
            {acceptMutation.isPending ? 'Creating Account…' : 'Create Account & View Dashboard'}
          </button>
        </form>
      </div>
    </div>
  );
}
