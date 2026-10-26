import React, { useState } from 'react';
import { useAuth } from '@/app/auth/AuthContext';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Building2, Mail, Lock, ArrowRight } from 'lucide-react';

interface LoginPageProps {
  onNavigateToRegister: () => void;
  onSuccess: () => void;
}

export function LoginPage({ onNavigateToRegister, onSuccess }: LoginPageProps) {
  const { login } = useAuth();
  const isDemoEnabled = Boolean(import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO === 'true');
  const [organizationSlug, setOrganizationSlug] = useState(isDemoEnabled ? 'apex-rentals' : '');
  const [email, setEmail] = useState(isDemoEnabled ? 'admin@apexrentals.com' : '');
  const [password, setPassword] = useState(isDemoEnabled ? 'ApexAdminPass123!' : '');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      await login(email.trim(), password, organizationSlug.trim().toLowerCase());
      onSuccess();
    } catch (err: any) {
      setError(err.message || 'Invalid credentials or organization not found.');
    } finally {
      setIsLoading(false);
    }
  };

  const fillQuickDemo = (role: 'admin' | 'customer') => {
    if (!isDemoEnabled) return;
    if (role === 'admin') {
      setOrganizationSlug('apex-rentals');
      setEmail('admin@apexrentals.com');
      setPassword('ApexAdminPass123!');
    } else {
      setOrganizationSlug('apex-rentals');
      setEmail('client@infraprojects.com');
      setPassword('ClientPass123!');
    }
  };

  return (
    <div className="space-y-6">
      <div className="text-left">
        <h3 className="text-lg font-bold text-white tracking-tight">Sign in to your account</h3>
        <p className="text-xs text-slate-400 mt-1">
          Access your fleet operations, bookings, and yard workflows
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Organization Slug"
          placeholder="e.g. apex-rentals"
          required
          value={organizationSlug}
          onChange={(e) => setOrganizationSlug(e.target.value)}
          leftIcon={<Building2 className="w-4 h-4" />}
          className="bg-slate-900/60 border-slate-700 text-white placeholder-slate-500 focus:border-amber-400 focus:ring-amber-400"
        />

        <Input
          type="email"
          label="Email Address"
          placeholder="user@example.com"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          leftIcon={<Mail className="w-4 h-4" />}
          className="bg-slate-900/60 border-slate-700 text-white placeholder-slate-500 focus:border-amber-400 focus:ring-amber-400"
        />

        <Input
          type="password"
          label="Password"
          placeholder="••••••••"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          leftIcon={<Lock className="w-4 h-4" />}
          className="bg-slate-900/60 border-slate-700 text-white placeholder-slate-500 focus:border-amber-400 focus:ring-amber-400"
        />

        <Button
          type="submit"
          variant="primary"
          className="w-full justify-center py-2.5 mt-2"
          isLoading={isLoading}
          icon={<ArrowRight className="w-4 h-4" />}
        >
          Authenticate & Enter
        </Button>
      </form>

      {/* Quick Demo Fill Buttons (Dev / Demo environment only) */}
      {isDemoEnabled && (
        <div className="pt-4 border-t border-slate-700/60 text-left">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
            Quick Demo Credentials
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => fillQuickDemo('admin')}
              className="py-1.5 px-2.5 rounded-lg text-xs font-medium bg-slate-700/60 text-amber-300 hover:bg-slate-700 border border-slate-600/50 transition-colors text-center"
            >
              Admin Demo
            </button>
            <button
              type="button"
              onClick={() => fillQuickDemo('customer')}
              className="py-1.5 px-2.5 rounded-lg text-xs font-medium bg-slate-700/60 text-sky-300 hover:bg-slate-700 border border-slate-600/50 transition-colors text-center"
            >
              Customer Demo
            </button>
          </div>
        </div>
      )}

      <div className="pt-2 text-center">
        <button
          type="button"
          onClick={onNavigateToRegister}
          className="text-xs text-amber-400 hover:text-amber-300 font-medium transition-colors"
        >
          Need a new fleet organization? <span className="underline">Register here</span>
        </button>
      </div>
    </div>
  );
}
