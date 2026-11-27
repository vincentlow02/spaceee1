import {NextResponse} from 'next/server';
import {cloudDashboardEnabled,isCloudDashboardPath} from './features/exhibition/cloudDashboard.js';

export function proxy(request) {
  if (!cloudDashboardEnabled()) return NextResponse.next();
  const {pathname}=request.nextUrl;
  if (pathname==='/'&&(request.method==='GET'||request.method==='HEAD')) {
    return NextResponse.redirect(new URL('/admin-dashboard',request.url));
  }
  if (isCloudDashboardPath(pathname)) return NextResponse.next();
  return new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}});
}

export const config={matcher:['/((?!_next/static/).*)']};
