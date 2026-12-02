import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;

    const isProtected = pathname.startsWith('/dashboard') || 
                        pathname.startsWith('/scan') || 
                        pathname.startsWith('/scans') || 
                        pathname.startsWith('/targets') || 
                        pathname.startsWith('/reports') ||
                        pathname.startsWith('/binary-scan') ||
                        pathname.startsWith('/intruder') ||
                        pathname.startsWith('/repeater') ||
                        pathname.startsWith('/proxy');

    if (isProtected) {
        const token = request.cookies.get('secora_token')?.value || request.cookies.get('token')?.value;

        // If no authenticated session cookie is present, redirect strictly to /login
        if (!token) {
            const loginUrl = new URL('/login', request.url);
            loginUrl.searchParams.set('redirect', pathname);
            return NextResponse.redirect(loginUrl);
        }
    }

    return NextResponse.next();
}

export const config = {
    matcher: [
        '/dashboard/:path*', 
        '/scan/:path*', 
        '/scans/:path*', 
        '/targets/:path*', 
        '/reports/:path*',
        '/binary-scan/:path*',
        '/intruder/:path*',
        '/repeater/:path*',
        '/proxy/:path*'
    ],
};
