'use client';

import { useState, useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Trophy, TrendingUp, TrendingDown, Users } from 'lucide-react';
import apiClient from '@/lib/api-client';
import { formatUSD, formatPercent } from '@student-investing/shared-utils';
import { cn } from '@/lib/utils';

type LeaderboardEntry = {
  user_id: string;
  userId?: string;
  username: string;
  avatar_url?: string;
  current_level: number;
  level_name: string;
  total_value: number;
  return_pct?: number;
  returnPct?: number;
  rank: number;
};

type MyClass = {
  id: string;
  name: string;
  join_code: string;
  teacher_name: string;
  enrolled_at: string;
};

export default function LeaderboardPage() {
  // T3.5: fetch enrolled class to determine if class tab should show
  const { data: myClasses } = useQuery({
    queryKey: ['my-classes'],
    queryFn: () => apiClient.get('/classes/my').then((r: { data: MyClass[] }) => r.data),
  });

  const myClass = (myClasses ?? [])[0] as MyClass | undefined;
  const classId = myClass?.id;

  // T3.5: default to 'class' tab if enrolled, else 'global'
  // useState initial value runs once before myClasses resolves — classId is undefined at init.
  // Fix #12: useEffect flips to 'class' once classId resolves, but only if the user hasn't
  // already interacted with the tabs (hasInteracted ref).
  const [tab, setTab] = useState<'global' | 'class'>('global');
  const hasInteracted = useRef(false);

  useEffect(() => {
    if (classId && !hasInteracted.current) {
      setTab('class');
    }
  }, [classId]);

  const { data: globalLeaderboard } = useQuery({
    queryKey: ['leaderboard'],
    queryFn: () => apiClient.get('/leaderboard/global').then((r: { data: unknown[] }) => r.data),
    refetchInterval: 60000,
    enabled: tab === 'global',
  });

  const { data: classLeaderboard } = useQuery({
    queryKey: ['leaderboard-class', classId],
    queryFn: () =>
      apiClient
        .get(`/leaderboard/class/${classId}`)
        .then((r: { data: unknown[] }) => r.data),
    // T3.5 AC3: auto-refresh every 5 minutes
    refetchInterval: 5 * 60 * 1000,
    enabled: !!classId && tab === 'class',
  });

  const { data: myRank } = useQuery({
    queryKey: ['my-rank'],
    queryFn: () =>
      apiClient
        .get('/leaderboard/global/me')
        .then((r: { data: { rank: number; returnPct: number } }) => r.data),
    enabled: tab === 'global',
  });

  const globalEntries = (globalLeaderboard ?? []) as LeaderboardEntry[];
  const classEntries = (classLeaderboard ?? []) as LeaderboardEntry[];
  const myRankData = myRank as { rank: number; returnPct: number } | undefined;

  // Normalise: class endpoint returns returnPct, global returns return_pct
  function getReturnPct(entry: LeaderboardEntry): number {
    return entry.return_pct ?? entry.returnPct ?? 0;
  }
  function getUserId(entry: LeaderboardEntry): string {
    return entry.user_id ?? entry.userId ?? '';
  }

  const rankEmoji = (rank: number) => {
    if (rank === 1) return '🥇';
    if (rank === 2) return '🥈';
    if (rank === 3) return '🥉';
    return null;
  };

  const activeEntries = tab === 'class' ? classEntries : globalEntries;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <Trophy size={24} className="text-yellow-400" />
          Leaderboard
        </h1>
        {tab === 'global' && myRankData && (
          <div className="card px-4 py-2 text-sm">
            <span className="text-on-surface-variant">Your rank: </span>
            <span className="text-white font-bold">#{myRankData.rank}</span>
          </div>
        )}
      </div>

      {/* T3.5 AC1/AC4: Show tabs only when enrolled in a class */}
      {classId && (
        <div className="flex gap-2 border-b border-surface-container-high">
          <button
            onClick={() => { hasInteracted.current = true; setTab('class'); }}
            className={cn(
              'px-4 py-2 text-sm font-medium rounded-t-lg transition-colors flex items-center gap-1.5',
              tab === 'class'
                ? 'bg-primary-container/20 text-primary border-b-2 border-primary'
                : 'text-on-surface-variant hover:text-on-surface',
            )}
          >
            <Users size={14} />
            My Class
          </button>
          <button
            onClick={() => { hasInteracted.current = true; setTab('global'); }}
            className={cn(
              'px-4 py-2 text-sm font-medium rounded-t-lg transition-colors flex items-center gap-1.5',
              tab === 'global'
                ? 'bg-primary-container/20 text-primary border-b-2 border-primary'
                : 'text-on-surface-variant hover:text-on-surface',
            )}
          >
            <Trophy size={14} />
            Global
          </button>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="p-4 border-b border-surface-container-high grid grid-cols-12 text-xs text-on-surface-variant font-medium">
          <span className="col-span-1 text-center">Rank</span>
          <span className="col-span-5">Investor</span>
          <span className="col-span-3 text-right">Portfolio</span>
          <span className="col-span-3 text-right">Return</span>
        </div>
        <div className="divide-y divide-surface-container-high">
          {/* T3.5 AC5: Class empty state */}
          {tab === 'class' && classEntries.length === 0 && (
            <div className="p-8 text-center text-on-surface-variant">
              No class rankings yet — start trading to appear here!
            </div>
          )}
          {tab === 'global' && globalEntries.length === 0 && (
            <div className="p-8 text-center text-on-surface-variant">
              No data yet — be the first to trade!
            </div>
          )}
          {activeEntries.map((entry) => {
            const returnPct = getReturnPct(entry);
            const userId = getUserId(entry);
            const isPositive = returnPct >= 0;
            const emoji = rankEmoji(Number(entry.rank));
            return (
              <div
                key={userId}
                className="grid grid-cols-12 items-center px-4 py-3.5 hover:bg-surface-container-high/50 transition-colors"
              >
                <div className="col-span-1 text-center">
                  {emoji ? (
                    <span className="text-lg">{emoji}</span>
                  ) : (
                    <span className="text-on-surface-variant text-sm font-mono">{entry.rank}</span>
                  )}
                </div>
                <div className="col-span-5 flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-primary-container flex items-center justify-center text-xs font-bold shrink-0">
                    {entry.username[0].toUpperCase()}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-white">{entry.username}</p>
                    <p className="text-xs text-on-surface-variant">Lv.{entry.current_level} {entry.level_name}</p>
                  </div>
                </div>
                <div className="col-span-3 text-right">
                  <span className="text-sm text-on-surface-variant font-mono">{formatUSD(entry.total_value)}</span>
                </div>
                <div className={cn('col-span-3 text-right flex items-center justify-end gap-1 text-sm font-mono font-semibold', isPositive ? 'positive' : 'negative')}>
                  {isPositive ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
                  {formatPercent(returnPct)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
