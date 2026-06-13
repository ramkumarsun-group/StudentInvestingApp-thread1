'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ChevronLeft, Trophy, Clock, Zap, Users } from 'lucide-react';
import { useSession } from 'next-auth/react';
import { toast } from 'sonner';
import apiClient from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { formatPercent } from '@student-investing/shared-utils';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

const TYPE_LABELS: Record<string, string> = {
  return_pct: 'Best Return',
  quiz_score: 'Quiz Score',
  module_complete: 'Modules Done',
  streak: 'Streak',
};

type Participant = {
  username: string;
  avatar_url?: string;
  current_value: number;
  rank: number;
  is_completed: boolean;
};

type ChallengeDetail = {
  id: string;
  title: string;
  description: string;
  challenge_type: string;
  xp_reward: number;
  starts_at: string;
  ends_at: string;
  status: 'scheduled' | 'active' | 'completed';
  participants: Participant[];
  myProgress: Participant | null;
};

export default function ChallengeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data: session } = useSession();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['challenge-detail', id],
    queryFn: () =>
      apiClient
        .get(`/challenges/${id}`)
        .then((r: { data: ChallengeDetail }) => r.data),
  });

  const joinMutation = useMutation({
    mutationFn: () => apiClient.post(`/challenges/${id}/join`, {}),
    onSuccess: () => {
      toast.success('Joined challenge!');
      qc.invalidateQueries({ queryKey: ['challenge-detail', id] });
      qc.invalidateQueries({ queryKey: ['challenges'] });
    },
    onError: () => toast.error('Failed to join'),
  });

  const challenge = data as ChallengeDetail | undefined;
  const myUsername = (session?.user as { username?: string } | undefined)?.username;

  if (isLoading || !challenge) {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="h-8 bg-surface-container-high rounded animate-pulse w-1/3 mb-6" />
        <div className="card p-8 space-y-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-10 bg-surface-container-high rounded animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const isActive = challenge.status === 'active';
  const isCompleted = challenge.status === 'completed';
  const isScheduled = challenge.status === 'scheduled';
  const hasJoined = challenge.myProgress !== null;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <Link
        href="/challenges"
        className="flex items-center gap-1 text-on-surface-variant hover:text-on-surface text-sm"
      >
        <ChevronLeft size={16} />
        Challenges
      </Link>

      {/* Challenge header */}
      <div className="card p-6 space-y-4">
        <div className="flex justify-between items-start gap-4">
          <div className="min-w-0">
            <span className="text-xs text-purple-400 font-medium bg-purple-400/10 px-2 py-0.5 rounded-full">
              {TYPE_LABELS[challenge.challenge_type] ?? challenge.challenge_type}
            </span>
            <h1 className="text-xl font-bold text-white mt-2">{challenge.title}</h1>
            {challenge.description && (
              <p className="text-on-surface-variant text-sm mt-1">{challenge.description}</p>
            )}
          </div>
          <span className="text-primary font-semibold text-sm flex items-center gap-1 shrink-0">
            <Zap size={14} />
            {challenge.xp_reward} XP
          </span>
        </div>

        {/* Status banner */}
        {isCompleted && (
          <div
            data-testid="challenge-completed-banner"
            className="bg-surface-container-high rounded-lg px-4 py-3 text-center"
          >
            <p className="text-on-surface-variant font-medium">🏁 Challenge Completed</p>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Ended {dayjs(challenge.ends_at).fromNow()}
            </p>
          </div>
        )}

        {isScheduled && (
          <div
            data-testid="challenge-upcoming-banner"
            className="bg-yellow-400/10 rounded-lg px-4 py-3 text-center"
          >
            <p className="text-yellow-400 font-medium">⏰ Upcoming</p>
            <p className="text-xs text-yellow-400/70 mt-0.5">
              Starts {dayjs(challenge.starts_at).fromNow()}
            </p>
          </div>
        )}

        {isActive && (
          <div className="flex items-center gap-4 text-sm text-on-surface-variant">
            <span className="flex items-center gap-1.5">
              <Clock size={14} className="text-positive" />
              {dayjs(challenge.ends_at).fromNow(true)} remaining
            </span>
            <span className="flex items-center gap-1.5">
              <Users size={14} />
              {challenge.participants.length} participants
            </span>
          </div>
        )}

        {/* Join button — only for active challenges not yet joined */}
        {isActive && !hasJoined && (
          <button
            data-testid="join-challenge-detail"
            onClick={() => joinMutation.mutate()}
            disabled={joinMutation.isPending}
            className="btn-primary w-full"
          >
            {joinMutation.isPending ? 'Joining…' : 'Join Challenge'}
          </button>
        )}

        {isActive && hasJoined && (
          <div
            data-testid="challenge-joined-status"
            className="bg-purple-400/10 text-purple-400 text-center text-sm py-2 rounded-lg"
          >
            ⚡ In Progress{challenge.myProgress?.rank ? ` · Rank #${challenge.myProgress.rank}` : ''}
          </div>
        )}
      </div>

      {/* Rankings table */}
      {challenge.participants.length > 0 && (
        <div className="card overflow-hidden">
          <div className="p-4 border-b border-surface-container-high flex items-center gap-2">
            <Trophy size={16} className="text-yellow-400" />
            <h2 className="font-semibold text-white text-sm">
              {isCompleted ? 'Final Rankings' : 'Live Rankings'}
            </h2>
          </div>
          <div className="divide-y divide-surface-container-high">
            {challenge.participants.map((p) => {
              const isMe = myUsername && p.username === myUsername;
              return (
                <div
                  key={p.username}
                  data-testid={isMe ? 'my-challenge-row' : undefined}
                  className={cn(
                    'grid grid-cols-12 items-center px-4 py-3 text-sm',
                    isMe && 'bg-primary-container/10 border-l-2 border-primary',
                  )}
                >
                  <div className="col-span-1 text-center text-on-surface-variant font-mono">
                    {p.rank <= 3 ? ['🥇', '🥈', '🥉'][p.rank - 1] : `#${p.rank}`}
                  </div>
                  <div className="col-span-7 flex items-center gap-3">
                    <div className="w-7 h-7 rounded-full bg-primary-container flex items-center justify-center text-xs font-bold shrink-0">
                      {p.username[0].toUpperCase()}
                    </div>
                    <span className={cn('font-medium', isMe ? 'text-primary' : 'text-white')}>
                      {p.username}
                      {isMe && <span className="text-xs text-on-surface-variant ml-1">(you)</span>}
                    </span>
                  </div>
                  <div className="col-span-3 text-right font-mono text-on-surface-variant">
                    {challenge.challenge_type === 'return_pct'
                      ? formatPercent(p.current_value ?? 0)
                      : (p.current_value ?? 0)}
                  </div>
                  <div className="col-span-1 text-right">
                    {p.is_completed && <span className="text-positive text-xs">✅</span>}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {challenge.participants.length === 0 && (
        <div className="card p-8 text-center text-on-surface-variant text-sm">
          No participants yet — be the first to join!
        </div>
      )}
    </div>
  );
}
