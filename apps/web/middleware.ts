import { getToken } from 'next-auth/jwt';
import { NextRequest, NextResponse } from 'next/server';

// Student-only routes — teachers and guardians are redirected away
const STUDENT_ONLY_PREFIXES = [
  '/trade', '/portfolio', '/learn', '/leaderboard', '/badges', '/challenges', '/ai-coach',
  '/settings', '/dashboard',
];

// Routes that teachers may also access (not student-exclusive)
const TEACHER_ALLOWED_PREFIXES = ['/settings', '/dashboard'];

export async function middleware(req: NextRequest) {
  const token = await getToken({ req });

  // Not authenticated — let NextAuth handle the redirect
  if (!token) return NextResponse.next();

  const { pathname } = req.nextUrl;
  const role = token.role as string | undefined;

  // T3.10: redirect guardians away from student/teacher routes → guardian dashboard
  if (role === 'guardian') {
    const isNonGuardianRoute = STUDENT_ONLY_PREFIXES.some((prefix) => pathname.startsWith(prefix));
    if (isNonGuardianRoute) {
      return NextResponse.redirect(new URL('/guardian', req.url));
    }
  }

  // T3.1: redirect teachers away from student-only routes (but allow settings/dashboard)
  if (role === 'teacher' || role === 'admin') {
    const isStudentRoute = STUDENT_ONLY_PREFIXES.some((prefix) => pathname.startsWith(prefix));
    const isTeacherAllowed = TEACHER_ALLOWED_PREFIXES.some((prefix) => pathname.startsWith(prefix));
    if (isStudentRoute && !isTeacherAllowed) {
      return NextResponse.redirect(new URL('/teacher', req.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  // Run on student-only route prefixes — skip static assets and API routes
  matcher: [
    '/trade/:path*',
    '/portfolio/:path*',
    '/learn/:path*',
    '/leaderboard/:path*',
    '/badges/:path*',
    '/challenges/:path*',
    '/ai-coach/:path*',
    '/settings/:path*',
    '/settings',
    '/dashboard/:path*',
    '/dashboard',
  ],
};
