'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { GraduationCap, Users, Plus } from 'lucide-react';
import apiClient from '@/lib/api-client';

export default function TeacherDashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['teacher-dashboard'],
    queryFn: () =>
      apiClient
        .get('/teacher/dashboard')
        .then((r: { data: { class_count: number; student_count: number } }) => r.data),
  });

  const classCount = data?.class_count ?? 0;
  const studentCount = data?.student_count ?? 0;

  return (
    <div className="max-w-4xl mx-auto space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white">Teacher Dashboard</h1>
        <p className="text-on-surface-variant mt-1">Welcome back — here's your classroom at a glance.</p>
      </div>

      {/* Stats */}
      {!isLoading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="card p-6 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-primary-container/20 flex items-center justify-center shrink-0">
              <GraduationCap size={24} className="text-primary" />
            </div>
            <div>
              <p className="text-on-surface-variant text-sm">Active Classes</p>
              <p className="text-3xl font-bold text-white">{classCount}</p>
            </div>
          </div>
          <div className="card p-6 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-primary-container/20 flex items-center justify-center shrink-0">
              <Users size={24} className="text-primary" />
            </div>
            <div>
              <p className="text-on-surface-variant text-sm">Total Students</p>
              <p className="text-3xl font-bold text-white">{studentCount}</p>
            </div>
          </div>
        </div>
      )}

      {/* Empty state */}
      {!isLoading && classCount === 0 && (
        <div className="card p-12 text-center space-y-4">
          <GraduationCap size={48} className="text-on-surface-variant mx-auto" />
          <p className="text-white font-semibold text-lg">No classes yet</p>
          <p className="text-on-surface-variant text-sm">
            Create your first class to get a join code and start onboarding students.
          </p>
          <Link href="/teacher/classes" className="btn-primary inline-flex items-center gap-2 mx-auto">
            <Plus size={16} />
            Create your first class
          </Link>
        </div>
      )}

      {/* Quick actions */}
      {!isLoading && classCount > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-medium text-on-surface-variant uppercase tracking-wider">Quick Actions</h2>
          <div className="flex flex-wrap gap-3">
            <Link href="/teacher/classes" className="btn-primary flex items-center gap-2">
              <GraduationCap size={16} />
              My Classes
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
