'use client';

import { useQuery } from '@tanstack/react-query';
import { TrendingUp, Zap, Flame, Award, BookOpen, Eye } from 'lucide-react';
import { formatUSD } from '@student-investing/shared-utils';
import apiClient from '@/lib/api-client';

type GuardianDashboardData = {
  student: { username: string; avatarUrl: string | null };
  portfolioValue: number;
  xp: { total_xp: number; current_level: number };
  streak: { current_streak: number; longest_streak: number };
  badgeCount: number;
  lessonsCompleted: number;
  modulesCompleted: number;
};

export default function GuardianDashboardPage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['guardian-dashboard'],
    queryFn: () =>
      apiClient
        .get('/guardian/dashboard')
        .then((r: { data: GuardianDashboardData }) => r.data),
    // Poll every 5 minutes — guardian view is near real-time but not live
    refetchInterval: 5 * 60 * 1000,
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="h-8 bg-surface-container-high rounded animate-pulse w-1/3" />
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-24 bg-surface-container-high rounded-2xl animate-pulse" />
        ))}
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="card p-12 text-center space-y-3">
        <Eye size={40} className="text-on-surface-variant mx-auto" />
        <p className="text-white font-semibold">No linked student found</p>
        <p className="text-sm text-on-surface-variant">
          Ask your student to send you a guardian invite from their Settings page.
        </p>
      </div>
    );
  }

  const stats = [
    {
      label: 'Portfolio Value',
      value: formatUSD(data.portfolioValue),
      icon: TrendingUp,
      color: 'text-positive',
      testId: 'guardian-portfolio-value',
    },
    {
      label: 'XP Earned',
      value: `${data.xp.total_xp} XP`,
      icon: Zap,
      color: 'text-yellow-400',
      testId: 'guardian-xp',
    },
    {
      label: 'Current Streak',
      value: `${data.streak.current_streak} days`,
      icon: Flame,
      color: 'text-orange-400',
      testId: 'guardian-streak',
    },
    {
      label: 'Badges Earned',
      value: data.badgeCount,
      icon: Award,
      color: 'text-purple-400',
      testId: 'guardian-badges',
    },
    {
      label: 'Lessons Completed',
      value: data.lessonsCompleted,
      icon: BookOpen,
      color: 'text-primary',
      testId: 'guardian-lessons',
    },
    // Fix #32: add modules completed stat
    {
      label: 'Modules Completed',
      value: data.modulesCompleted,
      icon: BookOpen,
      color: 'text-teal-400',
      testId: 'guardian-modules',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Student header */}
      <div className="flex items-center gap-4">
        <div className="w-14 h-14 rounded-full bg-primary-container flex items-center justify-center text-xl font-bold text-white">
          {data.student.username[0].toUpperCase()}
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">{data.student.username}</h1>
          <p className="text-sm text-on-surface-variant">Level {data.xp.current_level}</p>
        </div>
      </div>

      {/* Read-only banner */}
      <div
        data-testid="guardian-readonly-banner"
        className="bg-surface-container-high rounded-xl px-4 py-3 flex items-center gap-2 text-sm text-on-surface-variant"
      >
        <Eye size={16} />
        <span>Guardian View — Read Only. You can view but not change your student's account.</span>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {stats.map(({ label, value, icon: Icon, color, testId }) => (
          <div key={label} className="card p-5 space-y-2">
            <div className="flex items-center gap-2">
              <Icon size={16} className={color} />
              <p className="text-on-surface-variant text-xs">{label}</p>
            </div>
            <p data-testid={testId} className="text-2xl font-bold text-white">
              {value}
            </p>
          </div>
        ))}
      </div>

      {/* Longest streak note */}
      <p className="text-xs text-on-surface-variant text-center">
        Longest streak: {data.streak.longest_streak} days
      </p>
    </div>
  );
}
