'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
// T3.2: added Copy icon (Task 2/3), CheckCircle for success state (Task 1)
import { Plus, Users, GraduationCap, ChevronRight, Copy, CheckCircle } from 'lucide-react';
import Link from 'next/link';
import apiClient from '@/lib/api-client';

export default function TeacherClassesPage() {
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', semester: '', academicYear: '2025-2026' });
  // T3.2 Task 1: success state — stores join code returned by API after create
  const [newClassCode, setNewClassCode] = useState<string | null>(null);
  // T3.2 Task 5: inline validation error for class name
  const [nameError, setNameError] = useState('');

  const { data } = useQuery({
    queryKey: ['teacher-classes'],
    queryFn: () => apiClient.get('/teacher/classes').then((r: { data: unknown[] }) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: (data: object) => apiClient.post('/teacher/classes', data),
    // T3.2 Task 1: capture join code, show success state — do NOT close modal yet
    onSuccess: (result) => {
      const joinCode = (result as { data: { join_code: string } }).data.join_code;
      setNewClassCode(joinCode);
      qc.invalidateQueries({ queryKey: ['teacher-classes'] });
    },
    onError: () => toast.error('Failed to create class'),
  });

  const classes = (data ?? []) as {
    id: string; name: string; join_code: string; student_count: number;
    semester: string; academic_year: string; is_active: boolean;
    created_at: string; // T3.2 Task 2: needed for formatted date display
  }[];

  // T3.2 Task 3: shared copy helper used by modal success state and class cards
  const handleCopy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Copied ${code}!`);
    } catch {
      toast.error('Copy failed — please copy manually');
    }
  };

  // T3.2 Task 5: submit handler with inline name validation
  const handleCreate = () => {
    if (!form.name.trim()) {
      setNameError('Class name is required');
      return;
    }
    setNameError('');
    createMutation.mutate(form);
  };

  const handleCloseModal = () => {
    setShowCreate(false);
    setNewClassCode(null);
    setNameError('');
    setForm({ name: '', semester: '', academicYear: '2025-2026' });
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <GraduationCap size={24} className="text-primary" />
          My Classes
        </h1>
        <button onClick={() => setShowCreate(true)} className="btn-primary flex items-center gap-2">
          <Plus size={16} />
          New Class
        </button>
      </div>

      {/* Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="card p-6 w-full max-w-md">
            {/* T3.2 Task 1: success state — show after class is created */}
            {newClassCode ? (
              <div className="text-center space-y-5">
                <div className="flex justify-center">
                  <CheckCircle size={40} className="text-green-400" />
                </div>
                <div>
                  <p className="text-white font-semibold text-lg">Class created!</p>
                  <p className="text-on-surface-variant text-sm mt-1">
                    Share this join code with your students to let them join.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-3">
                  <span
                    data-testid="new-class-join-code"
                    className="font-mono tracking-[0.3em] text-3xl font-bold text-white bg-surface-container-high px-6 py-3 rounded-xl"
                  >
                    {newClassCode}
                  </span>
                  <button
                    onClick={() => handleCopy(newClassCode)}
                    aria-label="Copy join code"
                    className="p-2.5 rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors"
                  >
                    <Copy size={20} />
                  </button>
                </div>
                <button className="btn-primary w-full" onClick={handleCloseModal}>
                  Done
                </button>
              </div>
            ) : (
              /* Create form */
              <div>
                <h2 className="text-lg font-semibold text-white mb-4">Create New Class</h2>
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm text-on-surface-variant mb-1">Class Name</label>
                    <input
                      className="input"
                      placeholder="AP Finance Period 1"
                      value={form.name}
                      onChange={(e) => {
                        setForm({ ...form, name: e.target.value });
                        // T3.2 Task 5: clear error on change
                        if (nameError) setNameError('');
                      }}
                    />
                    {/* T3.2 Task 5: inline validation error */}
                    {nameError && <p className="text-negative text-xs mt-1">{nameError}</p>}
                  </div>
                  <div>
                    <label className="block text-sm text-on-surface-variant mb-1">Semester</label>
                    <input className="input" placeholder="Fall 2025" value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} />
                  </div>
                  <div>
                    <label className="block text-sm text-on-surface-variant mb-1">Academic Year</label>
                    <input className="input" value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} />
                  </div>
                  <div className="flex gap-3 pt-2">
                    <button className="btn-secondary flex-1" onClick={handleCloseModal}>Cancel</button>
                    <button
                      className="btn-primary flex-1"
                      disabled={createMutation.isPending}
                      onClick={handleCreate}
                    >
                      {createMutation.isPending ? 'Creating…' : 'Create'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Classes Grid */}
      {classes.length === 0 ? (
        <div className="card p-12 text-center">
          <GraduationCap size={48} className="text-on-surface-variant mx-auto mb-4" />
          <p className="text-on-surface-variant">No classes yet. Create your first class to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {classes.map((c) => (
            <Link
              key={c.id}
              href={`/teacher/classes/${c.id}`}
              className="card p-5 hover:border-surface-bright transition-all group"
            >
              <div className="flex justify-between items-start">
                <div>
                  <h3 className="font-semibold text-white group-hover:text-primary transition-colors">{c.name}</h3>
                  <p className="text-on-surface-variant text-sm mt-0.5">{c.semester} · {c.academic_year}</p>
                </div>
                <ChevronRight size={16} className="text-on-surface-variant group-hover:text-on-surface" />
              </div>
              <div className="flex items-center gap-4 mt-4 text-sm">
                <span className="flex items-center gap-1.5 text-on-surface-variant">
                  <Users size={14} />
                  {c.student_count} students
                </span>
                {/* T3.2 Task 2: join code pill + copy button */}
                <span className="flex items-center gap-1">
                  <span className="bg-surface-container-high text-on-surface-variant px-2 py-0.5 rounded font-mono text-xs tracking-widest">
                    {c.join_code}
                  </span>
                  <button
                    onClick={(e) => { e.preventDefault(); handleCopy(c.join_code); }}
                    className="text-on-surface-variant hover:text-on-surface transition-colors p-1 rounded"
                    aria-label="Copy join code"
                  >
                    <Copy size={13} />
                  </button>
                </span>
              </div>
              {/* T3.2 Task 2: formatted creation date */}
              {c.created_at && (
                <p className="text-on-surface-variant text-xs mt-2">
                  {new Date(c.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </p>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
