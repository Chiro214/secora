import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

export function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl;

    // We only protect the dashboard and scan routes
    if (pathname.startsWith('/dashboard') || pathname.startsWith('/scan')) {
        // Next.js middleware doesn't easily read localStorage (it runs on the server edge),
        // but it CAN read cookies. Our frontend currently uses localStorage for the JWT.
        // Wait, if we use localStorage, we CANNOT protect it via Next.js Edge Middleware easily
        // unless we migrate the token to a cookie.
        // Alternatively, we can let the client-side handle the redirect using a wrapper.
        // Since the current app uses localStorage.setItem('token', ...), the edge middleware 
        // won't see any cookies unless we explicitly set them.
        
        // Let's check if the 'token' cookie exists (in case we decide to set it).
        const hasCookieToken = request.cookies.has('token');
        
        // As a fallback for localStorage-only auth, we can't reliably block here at the edge.
        // But we will add it just in case we move to cookies.
    }
    
    return NextResponse.next();
}

export const config = {
    matcher: ['/dashboard/:path*', '/scan/:path*'],
};
