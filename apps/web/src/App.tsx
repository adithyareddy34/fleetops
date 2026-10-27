import { useState } from 'react';
import { useAuth } from '@/app/auth/AuthContext';
import { AuthLayout } from '@/components/layouts/AuthLayout';
import { AppLayout } from '@/components/layouts/AppLayout';
import { LoginPage } from '@/features/auth/LoginPage';
import { RegisterPage } from '@/features/auth/RegisterPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { EquipmentListPage } from '@/features/equipment/EquipmentListPage';
import { BookingsPage } from '@/features/bookings/BookingsPage';
import { RentalsPage } from '@/features/rentals/RentalsPage';
import { MaintenancePage } from '@/features/maintenance/MaintenancePage';
import { BillingPage } from '@/features/billing/BillingPage';
import { StaffPage } from '@/features/staff/StaffPage';
import { AuditPage } from '@/features/audit/AuditPage';
import { KnowledgeBasePage } from '@/features/ai/KnowledgeBasePage';
import { Truck, Loader2 } from 'lucide-react';

export function App() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [authView, setAuthView] = useState<'login' | 'register'>('login');
  
  // Track active route
  const defaultPath = user?.role === 'ADMIN' ? '/dashboard' : user?.role === 'STAFF' ? '/rentals' : '/equipment';
  const [currentPath, setCurrentPath] = useState<string>(defaultPath);
  const [bookingEquipmentId, setBookingEquipmentId] = useState<string | null>(null);

  // Loading Splash Screen
  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center text-white">
        <div className="w-16 h-16 rounded-2xl bg-amber-500 text-slate-950 flex items-center justify-center font-black mb-4 shadow-xl shadow-amber-500/20 animate-pulse">
          <Truck className="w-9 h-9" />
        </div>
        <h2 className="text-xl font-bold tracking-tight">Fleet<span className="text-amber-400">Ops</span></h2>
        <div className="flex items-center gap-2 mt-4 text-xs text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-amber-500" />
          <span>Restoring tenant session & cryptography tokens...</span>
        </div>
      </div>
    );
  }

  // Unauthenticated: Show Login or Register
  if (!isAuthenticated) {
    return (
      <AuthLayout>
        {authView === 'login' ? (
          <LoginPage
            onNavigateToRegister={() => setAuthView('register')}
            onSuccess={() => setCurrentPath(defaultPath)}
          />
        ) : (
          <RegisterPage
            onNavigateToLogin={() => setAuthView('login')}
            onSuccess={() => setCurrentPath(defaultPath)}
          />
        )}
      </AuthLayout>
    );
  }

  const role = user?.role || 'CUSTOMER';

  // Navigate helper with role guards
  const handleNavigate = (path: string) => {
    // Admin only routes
    if (['/dashboard', '/staff', '/audit'].includes(path) && role !== 'ADMIN') {
      setCurrentPath(role === 'STAFF' ? '/rentals' : '/equipment');
      return;
    }
    // Staff & Admin only routes
    if (['/rentals', '/maintenance', '/knowledge-base'].includes(path) && role === 'CUSTOMER') {
      setCurrentPath('/equipment');
      return;
    }
    setCurrentPath(path);
  };

  const handleBookEquipment = (equipmentId: string) => {
    setBookingEquipmentId(equipmentId);
    setCurrentPath('/bookings');
  };

  // Render Page Component based on currentPath
  const renderActivePage = () => {
    switch (currentPath) {
      case '/dashboard':
        return role === 'ADMIN' ? (
          <DashboardPage onNavigate={handleNavigate} />
        ) : (
          <EquipmentListPage onNavigateToBooking={handleBookEquipment} />
        );

      case '/equipment':
        return <EquipmentListPage onNavigateToBooking={handleBookEquipment} />;

      case '/bookings':
        return <BookingsPage initialEquipmentId={bookingEquipmentId} />;

      case '/rentals':
        return role !== 'CUSTOMER' ? (
          <RentalsPage />
        ) : (
          <EquipmentListPage onNavigateToBooking={handleBookEquipment} />
        );

      case '/maintenance':
        return role !== 'CUSTOMER' ? (
          <MaintenancePage />
        ) : (
          <EquipmentListPage onNavigateToBooking={handleBookEquipment} />
        );

      case '/billing':
        return <BillingPage />;

      case '/knowledge-base':
        return role !== 'CUSTOMER' ? (
          <KnowledgeBasePage />
        ) : (
          <EquipmentListPage onNavigateToBooking={handleBookEquipment} />
        );

      case '/staff':
        return role === 'ADMIN' ? (
          <StaffPage />
        ) : (
          <EquipmentListPage onNavigateToBooking={handleBookEquipment} />
        );

      case '/audit':
        return role === 'ADMIN' ? (
          <AuditPage />
        ) : (
          <EquipmentListPage onNavigateToBooking={handleBookEquipment} />
        );

      default:
        return <EquipmentListPage onNavigateToBooking={handleBookEquipment} />;
    }
  };

  return (
    <AppLayout currentPath={currentPath} onNavigate={handleNavigate}>
      {renderActivePage()}
    </AppLayout>
  );
}
