'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ChevronLeft, Users, TrendingUp, BookOpen, Copy, TrendingDown,
  ShoppingCart, Swords, Plus, X, Download,
} from 'lucide-react';
import { toast } from 'sonner';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { useSession } from 'next-auth/react';
import apiClient from '@/lib/api-client';
import { formatUSD, formatPercent } from '@student-investing/shared-utils';
import { cn } from '@/lib/utils';

dayjs.extend(relativeTime);

const TYPE_LABELS: Record<string, string> = {
  return_pct: 'Best Return',
  quiz_score: 'Quiz Score',
  module_complete: 'Modules Done',
  streak: 'Streak',
};

type Student = {
  id: string; username: string; total_value: number; total_return_pct: number;
  total_xp: number; level_name: string; lessons_completed: number;
  trades_placed: number; last_active: string | null;
};

type ClassChallenge = {
  id: string; title: string; description: string; challenge_type: string;
  starts_at: string; ends_at: string; status: string; xp_reward: number;
  participant_count: number;
};

type ClassDetail = {
  name: string; join_code: string; semester: string;
  students: Student[];
};

export default function ClassDetailPage() {
  const { classId } = useParams<{ classId: string }>();
  const qc = useQueryClient();
  const { data: session } = useSession();

  // ── T3.8: Export state ────────────────────────────────────────────────────
  const [exporting, setExporting] = useState(false);

  // ── Create Challenge modal state ──────────────────────────────────────────
  const [showChallenge, setShowChallenge] = useState(false);
  const [challengeTitle, setChallengeTitle] = useState('');
  const [challengeDesc, setChallengeDesc] = useState('');
  const [challengeType, setChallengeType] = useState('return_pct');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [xpReward, setXpReward] = useState(200);
  const [titleError, setTitleError] = useState('');
  const [dateError, setDateError] = useState('');

  const { data } = useQuery({
    queryKey: ['class-detail', classId],
    queryFn: () => apiClient.get(`/teacher/classes/${classId}`).then((r: { data: Record<string, unknown> }) => r.data),
  });

  const { data: challengesData } = useQuery({
    queryKey: ['class-challenges', classId],
    queryFn: () => apiClient.get(`/teacher/classes/${classId}/challenges`).then((r: { data: ClassChallenge[] }) => r.data),
  });

  const challengeMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiClient.post(`/teacher/classes/${classId}/challenges`, payload),
    onSuccess: () => {
      toast.success('Challenge created!');
      setShowChallenge(false);
      resetChallengeForm();
      qc.invalidateQueries({ queryKey: ['class-challenges', classId] });
    },
    onError: () => toast.error('Failed to create challenge'),
  });

  function resetChallengeForm() {
    setChallengeTitle(''); setChallengeDesc(''); setChallengeType('return_pct');
    setStartsAt(''); setEndsAt(''); setXpReward(200);
    setTitleError(''); setDateError('');
  }

  function handleCreateChallenge() {
    let valid = true;
    if (!challengeTitle.trim()) { setTitleError('Title is required'); valid = false; } else setTitleError('');
    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
      setDateError('End date must be after start date'); valid = false;
    } else setDateError('');
    if (!valid) return;

    challengeMutation.mutate({
      title: challengeTitle.trim(),
      description: challengeDesc,
      challengeType,
      xpReward,
      startsAt: startsAt ? new Date(startsAt).toISOString() : undefined,
      endsAt: endsAt ? new Date(endsAt).toISOString() : undefined,
    });
  }

  // T3.8: use native fetch + blob (apiClient returns parsed JSON, not binary)
  const handleExport = async () => {
    setExporting(true);
    try {
      const accessToken = (session as { accessToken?: string } | null)?.accessToken;
      const response = await fetch(`/api/backend/teacher/classes/${classId}/export`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!response.ok) throw new Error('Export failed');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const disposition = response.headers.get('content-disposition') ?? '';
      a.download = disposition.match(/filename="(.+)"/)?.[1] ?? 'report.csv';
      a.click();
      URL.revokeObjectURL(url);
      // Fix #34: confirm to the teacher that the download started
      toast.success('Report downloaded!');
    } catch {
      toast.error('Export failed — please try again');
    } finally {
      setExporting(false);
    }
  };

  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Copied ${code}!`);
    } catch {
      toast.error('Copy failed — please copy manually');
    }
  };

  const cls = data as ClassDetail | undefined;
  const challenges = (challengesData ?? []) as ClassChallenge[];
  const totalTrades = cls?.students.reduce((sum, s) => sum + (s.trades_placed ?? 0), 0) ?? 0;

  function statusPill(status: string) {
    if (status === 'scheduled') return 'bg-yellow-400/10 text-yellow-400';
    if (status === 'active') return 'bg-positive/10 text-positive';
    return 'bg-surface-container-high text-on-surface-variant';
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <Link href="/teacher/classes" className="flex items-center gap-1 text-on-surface-variant hover:text-on-surface text-sm">
        <ChevronLeft size={16} />
        My Classes
      </Link>

      {cls && (
        <>
          {/* Header */}
          <div className="flex justify-between items-start">
            <div>
              <h1 className="text-2xl font-bold text-white">{cls.name}</h1>
              <p className="text-on-surface-variant mt-1">{cls.semester}</p>
            </div>
            <div className="flex items-center gap-3">
              {/* T3.8: Export Report button */}
              <button
                onClick={handleExport}
                disabled={exporting}
                data-testid="export-report-btn"
                className="btn-secondary flex items-center gap-2 text-sm"
              >
                <Download size={14} />
                {exporting ? 'Exporting…' : 'Export Report'}
              </button>
              {/* T3.6: Create Challenge button */}
              <button
                onClick={() => setShowChallenge(true)}
                data-testid="create-challenge-btn"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-400/10 text-purple-400 hover:bg-purple-400/20 transition-colors text-sm font-medium"
              >
                <Plus size={14} />
                Create Challenge
              </button>
              {/* Join code with copy */}
              <div className="flex items-center gap-2">
                <span className="text-on-surface-variant text-sm">Join code:</span>
                <span className="bg-surface-container-high text-white px-3 py-1.5 rounded-lg font-mono tracking-widest text-lg font-bold">
                  {cls.join_code}
                </span>
                <button
                  onClick={() => handleCopy(cls.join_code)}
                  className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                  aria-label="Copy join code"
                >
                  <Copy size={16} />
                </button>
              </div>
            </div>
          </div>

          {/* Summary stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {[
              { label: 'Students', value: cls.students.length, icon: Users },
              {
                label: 'Avg Return',
                value: formatPercent(cls.students.reduce((s, st) => s + (st.total_return_pct ?? 0), 0) / (cls.students.length || 1)),
                icon: TrendingUp,
              },
              {
                label: 'Avg Portfolio',
                value: formatUSD(cls.students.reduce((s, st) => s + (st.total_value ?? 100000), 0) / (cls.students.length || 1)),
                icon: TrendingDown,
              },
              {
                label: 'Avg Lessons',
                value: Math.round(cls.students.reduce((s, st) => s + (st.lessons_completed ?? 0), 0) / (cls.students.length || 1)),
                icon: BookOpen,
              },
              { label: 'Total Trades', value: totalTrades, icon: ShoppingCart },
            ].map(({ label, value, icon: Icon }) => (
              <div key={label} className="card p-4">
                <div className="flex items-center gap-2 mb-1">
                  <Icon size={14} className="text-primary" />
                  <p className="text-on-surface-variant text-xs">{label}</p>
                </div>
                <p className="text-xl font-bold text-white">{value}</p>
              </div>
            ))}
          </div>

          {/* Empty state / Student Table */}
          {cls.students.length === 0 ? (
            <div className="card p-12 text-center space-y-4">
              <Users size={48} className="text-on-surface-variant mx-auto" />
              <p className="text-white font-semibold text-lg">No students enrolled yet.</p>
              <p className="text-sm text-on-surface-variant">Share this code with your students to get started:</p>
              <div className="flex items-center justify-center gap-3">
                <span
                  data-testid="empty-state-join-code"
                  className="bg-surface-container-high text-white px-6 py-3 rounded-xl font-mono tracking-[0.3em] text-3xl font-bold"
                >
                  {cls.join_code}
                </span>
                <button
                  onClick={() => handleCopy(cls.join_code)}
                  aria-label="Copy join code"
                  className="p-2.5 rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                >
                  <Copy size={20} />
                </button>
              </div>
            </div>
          ) : (
            <div className="card overflow-hidden">
              <div className="p-5 border-b border-surface-container-high">
                <h2 className="font-semibold text-white">Student Performance</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-xs text-on-surface-variant border-b border-surface-container-high">
                      <th className="text-left px-5 py-3">Rank</th>
                      <th className="text-left px-5 py-3">Student</th>
                      <th className="text-right px-5 py-3">Portfolio</th>
                      <th className="text-right px-5 py-3">Return</th>
                      <th className="text-right px-5 py-3">XP</th>
                      <th className="text-right px-5 py-3">Lessons</th>
                      <th className="text-right px-5 py-3">Trades</th>
                      <th className="text-right px-5 py-3">Last Active</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cls.students.map((s, i) => (
                      <tr key={s.id} className="border-b border-surface-container-high hover:bg-surface-container-high/30">
                        <td className="px-5 py-3 text-on-surface-variant text-sm">#{i + 1}</td>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-7 h-7 bg-primary-container rounded-full flex items-center justify-center text-xs font-bold shrink-0">
                              {s.username[0].toUpperCase()}
                            </div>
                            <div>
                              <p className="text-sm text-white font-medium">{s.username}</p>
                              <p className="text-xs text-on-surface-variant">{s.level_name}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3 text-right text-sm text-on-surface-variant font-mono">{formatUSD(s.total_value ?? 100000)}</td>
                        <td className={cn('px-5 py-3 text-right text-sm font-mono font-semibold', (s.total_return_pct ?? 0) >= 0 ? 'positive' : 'negative')}>
                          {formatPercent(s.total_return_pct ?? 0)}
                        </td>
                        <td className="px-5 py-3 text-right text-sm text-yellow-400 font-semibold">{s.total_xp ?? 0}</td>
                        <td className="px-5 py-3 text-right text-sm text-on-surface-variant">{s.lessons_completed ?? 0}</td>
                        <td className="px-5 py-3 text-right text-sm text-on-surface-variant">{s.trades_placed ?? 0}</td>
                        <td className="px-5 py-3 text-right text-sm text-on-surface-variant">
                          {s.last_active ? dayjs(s.last_active).fromNow() : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* T3.6 Task 5: Challenges section */}
          <div className="card overflow-hidden">
            <div className="p-5 border-b border-surface-container-high flex justify-between items-center">
              <h2 className="font-semibold text-white flex items-center gap-2">
                <Swords size={16} className="text-purple-400" />
                Challenges
              </h2>
              <button
                onClick={() => setShowChallenge(true)}
                className="text-sm text-purple-400 hover:text-purple-300 flex items-center gap-1"
              >
                <Plus size={14} />
                New
              </button>
            </div>
            {challenges.length === 0 ? (
              <div className="p-8 text-center text-on-surface-variant text-sm">
                No challenges yet — create one to motivate your students
              </div>
            ) : (
              <div className="divide-y divide-surface-container-high">
                {challenges.map((c) => (
                  <div key={c.id} className="px-5 py-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-white truncate">{c.title}</p>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-purple-400/10 text-purple-400 shrink-0">
                          {TYPE_LABELS[c.challenge_type] ?? c.challenge_type}
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant mt-0.5">
                        {dayjs(c.starts_at).format('MMM D')} – {dayjs(c.ends_at).format('MMM D, YYYY')}
                        {' · '}{c.participant_count} participants
                      </p>
                    </div>
                    <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium shrink-0', statusPill(c.status))}>
                      {c.status === 'scheduled' ? 'Upcoming' : c.status === 'active' ? 'Active' : 'Completed'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* T3.6 Task 4: Create Challenge modal */}
      {showChallenge && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-surface-container rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="font-semibold text-white text-lg">Create Challenge</h2>
              <button
                onClick={() => { setShowChallenge(false); resetChallengeForm(); }}
                className="text-on-surface-variant hover:text-on-surface"
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            {/* Title */}
            <div>
              <label className="text-sm text-on-surface-variant block mb-1">Title *</label>
              <input
                data-testid="challenge-title"
                value={challengeTitle}
                onChange={(e) => setChallengeTitle(e.target.value)}
                className="input w-full"
                placeholder="e.g. Best Portfolio Return"
              />
              {titleError && <p data-testid="challenge-title-error" className="text-red-400 text-xs mt-1">{titleError}</p>}
            </div>

            {/* Description */}
            <div>
              <label className="text-sm text-on-surface-variant block mb-1">Description</label>
              <textarea
                value={challengeDesc}
                onChange={(e) => setChallengeDesc(e.target.value)}
                className="input w-full resize-none"
                rows={2}
                placeholder="Optional details"
              />
            </div>

            {/* Type */}
            <div>
              <label className="text-sm text-on-surface-variant block mb-1">Challenge Type</label>
              <select
                data-testid="challenge-type"
                value={challengeType}
                onChange={(e) => setChallengeType(e.target.value)}
                className="input w-full"
              >
                {Object.entries(TYPE_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>{label}</option>
                ))}
              </select>
            </div>

            {/* Dates */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm text-on-surface-variant block mb-1">Start Date *</label>
                <input
                  data-testid="challenge-starts-at"
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  className="input w-full"
                />
              </div>
              <div>
                <label className="text-sm text-on-surface-variant block mb-1">End Date *</label>
                <input
                  data-testid="challenge-ends-at"
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  className="input w-full"
                />
              </div>
            </div>
            {dateError && <p data-testid="challenge-date-error" className="text-red-400 text-xs -mt-2">{dateError}</p>}

            {/* XP Reward */}
            <div>
              <label className="text-sm text-on-surface-variant block mb-1">XP Reward</label>
              <input
                type="number"
                value={xpReward}
                onChange={(e) => setXpReward(Number(e.target.value))}
                className="input w-full"
                min={0}
              />
            </div>

            <button
              data-testid="challenge-submit"
              onClick={handleCreateChallenge}
              disabled={challengeMutation.isPending}
              className="btn-primary w-full"
            >
              {challengeMutation.isPending ? 'Creating…' : 'Create Challenge'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
