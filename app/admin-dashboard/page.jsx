import { notFound } from 'next/navigation';
import AdminDashboard from './AdminDashboard';

export const metadata = {
  title: 'Spaceee · Exhibition Control Center',
  description: 'Spaceee exhibition operations dashboard.',
  robots: { index: false, follow: false },
};

export default async function AdminDashboardPage({searchParams}) {
  if (process.env.NODE_ENV !== 'development' && process.env.SPACEEE_ADMIN_DASHBOARD_ENABLED !== '1') notFound();
  if ((await searchParams).mock==='1') {
    if (process.env.NODE_ENV!=='development') notFound();
    const {default:MockDashboard}=await import('./MockDashboard');
    return <MockDashboard />;
  }
  return <AdminDashboard />;
}
