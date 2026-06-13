'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import Link from 'next/link';
import { TrendingUp, TrendingDown, BookOpen, Trophy, Flame, Zap, ArrowRight, GraduationCap, X } from 'lucide-react';
import { toast } from 'sonner';
import apiClient from '@/lib/api-client';
import { formatUSD, formatPercent } from '@student-investing/shared-utils';
import PortfolioMiniChart from '@/components/charts/PortfolioMiniChart';
import { cn } from '@/lib/utils';
import { computeXpProgress } from '@/lib/learn-utils';

export default function DashboardPage() {
  const qc = useQueryClient();

  // T3.3: join-a-class state
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState('');
  const [dismissed, setDismissed] = useState(false);

  const { data: portfolio } = useQuery({
    queryKey: ['portfolio'],
    queryFn: () => apiClient.get('/portfolio').then((r: { data: Record<string, unknown> }) => r.data),
  });

  const { data: xp } = useQuery({
    queryKey: ['xp'],
    queryFn: () => apiClient.get('/gamification/xp').then((r: { data: Record<string, unknown> }) => r.data),
  });

  const { data: streak } = useQuery({
    queryKey: ['streak'],
    queryFn: () => apiClient.get('/gamification/streak').then((r: { data: Record<string, unknown> }) => r.data),
  });

  const { data: history } = useQuery({
    queryKey: ['portfolio-history'],
    queryFn: () => apiClient.get('/portfolio/history').then((r: { data: unknown[] }) => r.data),
  });

  const { data: trending } = useQuery({
    queryKey: ['trending'],
    queryFn: () => apiClient.get('/market/trending').then((r: { data: unknown[] }) => r.data),
  });

  const { data: progress } = useQuery({
    queryKey: ['learn-progress'],
    queryFn: () => apiClient.get('/learn/progress').then((r: { data: unknown[] }) => r.data),
  });

  // T3.3 Task 2: fetch enrolled classes
  const { data: myClassesData } = useQuery({
    queryKey: ['my-classes'],
    queryFn: () => apiClient.get('/classes/my').then((r: { data: unknown[] }) => r.data),
  });

  // T3.3 Task 3: join mutation
  const joinMutation = useMutation({
    mutationFn: (code: string) =>
      apiClient.post('/classes/join', { joinCode: code.trim().toUpperCase() }),
    onSuccess: () => {
      toast.success('Joined! Welcome to your class 🎉');
      setJoinCode('');
      setJoinError('');
      qc.invalidateQueries({ queryKey: ['my-classes'] });
    },
    onError: (err: unknown) => {
      // apiClient interceptor rejects with err.response.data — shape: { error: string }
      const msg = (err as { error?: string })?.error;
      if (msg === 'Already enrolled') {
        setJoinError("You're already enrolled in a class (one class per student)");
      } else {
        setJoinError('Class not found — check your code and try again');
      }
    },
  });

  const portfolioData = portfolio as { total_value: number; total_return_pct: number; virtual_cash: number } | undefined;
  const xpData = xp as { total_xp: number; current_level: number; level_name: string; xp_to_next_level: number } | undefined;
  const xpProgress = xpData ? computeXpProgress(xpData.total_xp) : null;
  const streakData = streak as { current_streak: number; longest_streak: number } | undefined;
  const historyData = (history ?? []) as { value: number; date: string }[];
  const trendingData = (trending ?? []) as { symbol: string; price: number; change_pct: number }[];
  const progressData = (progress ?? []) as { title: string; lesson_count: number; completed_lessons: number }[];
  const myClasses = (myClassesData ?? []) as {
    id: string; name: string; join_code: string; teacher_name: string;
    student_count: string; enrolled_at: string;
  }[];
  const enrolledClass = myClasses[0] ?? null;

  const isPositive = (portfolioData?.total_return_pct ?? 0) >= 0;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Dashboard</h1>
        <p className="text-on-surface-variant text-sm mt-0.5">Your investing overview</p>
      </div>

      {/* T3.3 AC4/AC5: Class enrollment widget */}
      {enrolledClass ? (
        /* AC4: enrolled — show class info card */
        <div className="card p-4 flex items-center gap-4">
          <div className="w-10 h-10 rounded-xl bg-primary-container/20 flex items-center justify-center shrink-0">
            <GraduationCap size={20} className="text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white font-semibold truncate">{enrolledClass.name}</p>
            <p className="text-on-surface-variant text-xs mt-0.5">
              Teacher: {enrolledClass.teacher_name} · Joined{' '}
              {new Date(enrolledClass.enrolled_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </p>
          </div>
          <Link href="/leaderboard" className="btn-secondary text-sm shrink-0">
            Leaderboard
          </Link>
        </div>
      ) : !dismissed ? (
        /* AC5: unenrolled — dismissible join prompt */
        <div className="card p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 flex-1">
              <div className="w-10 h-10 rounded-xl bg-primary-container/20 flex items-center justify-center shrink-0">
                <BookOpen size={20} className="text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-white font-semibold text-sm">📚 Join your class</p>
                <p className="text-on-surface-variant text-xs mt-0.5">Enter the code your teacher gave you.</p>
              </div>
            </div>
            <button
              onClick={() => setDismissed(true)}
              aria-label="Dismiss"
              className="text-on-surface-variant hover:text-on-surface p-1 rounded transition-colors shrink-0"
            >
              <X size={16} />
            </button>
          </div>
          <div className="flex gap-2 mt-3">
            <input
              data-testid="join-code-input"
              className="input flex-1 uppercase text-sm"
              placeholder="AB12CD"
              maxLength={6}
              value={joinCode}
              onChange={(e) => {
                setJoinCode(e.target.value.toUpperCase().slice(0, 6));
                if (joinError) setJoinError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && joinCode.length > 0) joinMutation.mutate(joinCode);
              }}
            />
            <button
              data-testid="join-class-button"
              className="btn-primary text-sm px-4"
              disabled={joinCode.length === 0 || joinMutation.isPending}
              onClick={() => joinMutation.mutate(joinCode)}
            >
              {joinMutation.isPending ? 'Joining…' : 'Join'}
            </button>
          </div>
          {joinError && (
            <p data-testid="join-error" className="text-negative text-xs mt-2">{joinError}</p>
          )}
        </div>
      ) : null}

      <div className="grid lg:grid-cols-[1fr_320px] gap-6">
        {/* Left column — portfolio summary */}
        <div className="space-y-6">
          {/* Portfolio Summary */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="card p-5 md:col-span-2">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <p className="text-on-surface-variant text-sm">Portfolio Value</p>
                  <p className="text-3xl font-bold text-white mt-1">
                    {portfolioData ? formatUSD(portfolioData.total_value) : '—'}
                  </p>
                  <p className={cn('text-sm font-medium mt-1', isPositive ? 'positive' : 'negative')}>
                    {portfolioData ? formatPercent(portfolioData.total_return_pct) : '—'}
                    {isPositive ? <TrendingUp size={14} className="inline ml-1" /> : <TrendingDown size={14} className="inline ml-1" />}
                  </p>
                </div>
                <Link href="/trade" className="btn-primary text-sm">
                  Trade
                </Link>
              </div>
              <PortfolioMiniChart data={historyData} />
            </div>

            <div className="space-y-4">
              {/* XP Card */}
              <div className="card p-4">
                <div className="flex items-center gap-2 mb-3">
                  <Zap size={18} className="text-yellow-400" />
                  <span className="font-semibold text-white">Level {xpProgress?.levelId ?? xpData?.current_level ?? 1}</span>
                  <span className="text-on-surface-variant text-sm">{xpProgress?.levelName ?? xpData?.level_name}</span>
                </div>
                <div className="w-full h-2 bg-surface-container-high rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-primary-container to-primary rounded-full transition-all duration-1000"
                    style={{ width: `${xpProgress?.pct ?? 0}%` }}
                  />
                </div>
                <p className="text-xs text-on-surface-variant mt-1.5">
                  {xpProgress
                    ? xpProgress.isMaxLevel
                      ? `${xpProgress.totalXp} XP — Max Level!`
                      : `${xpProgress.xpIntoLevel} / ${xpProgress.xpNeeded} XP to next level`
                    : '0 XP'
                  }
                </p>
              </div>

              {/* Streak Card */}
              <div className="card p-4">
                <div className="flex items-center gap-2">
                  <Flame size={18} className="text-orange-400" />
                  <div>
                    <p className="font-semibold text-white">{streakData?.current_streak ?? 0} day streak</p>
                    <p className="text-xs text-on-surface-variant">Best: {streakData?.longest_streak ?? 0} days</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right aside — market movers + learning progress */}
        <aside className="space-y-6">
          {/* Market Movers */}
          <div className="card p-5">
            <div className="flex justify-between items-center mb-4">
              <h2 className="font-semibold text-white">Market Movers</h2>
              <Link href="/trade" className="text-primary text-sm hover:text-primary flex items-center gap-1">
                Trade <ArrowRight size={14} />
              </Link>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
              {trendingData.map((q) => (
                <Link
                  key={q.symbol}
                  href={`/trade?symbol=${q.symbol}`}
                  className="bg-surface-container-high hover:bg-surface-bright rounded-lg p-3 transition-colors"
                >
                  <p className="font-semibold text-white text-sm">{q.symbol}</p>
                  <p className="text-white font-mono text-sm mt-1">{formatUSD(q.price)}</p>
                  <p className={cn('text-xs mt-0.5', q.change_pct >= 0 ? 'positive' : 'negative')}>
                    {formatPercent(q.change_pct)}
                  </p>
                </Link>
              ))}
            </div>
          </div>

          {/* Learning Progress */}
          <div className="card p-5">
            <div className="flex justify-between items-center mb-4">
              <h2 className="font-semibold text-white flex items-center gap-2">
                <BookOpen size={18} className="text-primary" />
                Learning
              </h2>
              <Link href="/learn" className="text-primary text-sm hover:text-primary flex items-center gap-1">
                All <ArrowRight size={14} />
              </Link>
            </div>
            <div className="space-y-3">
              {progressData.map((m) => {
                const pct = m.lesson_count > 0
                  ? Math.round((m.completed_lessons / m.lesson_count) * 100)
                  : 0;
                return (
                  <div key={m.title} className="flex items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-on-surface-variant truncate">{m.title}</span>
                        <span className="text-on-surface-variant ml-2 shrink-0">{pct}%</span>
                      </div>
                      <div className="w-full h-1.5 bg-surface-container-high rounded-full">
                        <div
                          className="h-full bg-primary-container rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
              {progressData.length === 0 && (
                <p className="text-on-surface-variant text-sm">
                  No modules started yet.{' '}
                  <Link href="/learn" className="text-primary hover:text-primary">
                    Start learning →
                  </Link>
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
