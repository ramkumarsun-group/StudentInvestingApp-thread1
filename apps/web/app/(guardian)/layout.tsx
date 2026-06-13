import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';

/**
 * T3.10: Guardian layout — server-side route guard.
 * Only users with role='guardian' can access routes under (guardian)/.
 * All other roles are redirected to their home route.
 */
export default async function GuardianLayout({ children }: { children: React.ReactNode }) {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect('/login');
  }

  if (session.user.role !== 'guardian') {
    // Students and teachers go to their respective home pages
    redirect(session.user.role === 'teacher' ? '/teacher' : '/dashboard');
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface">
      <nav className="border-b border-surface-container-high px-6 py-4 flex items-center justify-between">
        <span className="text-white font-semibold">StockPlay</span>
        <span className="text-xs text-on-surface-variant bg-surface-container-high px-3 py-1 rounded-full">
          👀 Guardian View — Read Only
        </span>
      </nav>
      <main className="max-w-3xl mx-auto px-4 py-8">{children}</main>
    </div>
  );
}
