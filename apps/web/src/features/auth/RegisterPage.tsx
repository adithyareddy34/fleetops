import React, { useState } from 'react';
import { useAuth } from '@/app/auth/AuthContext';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { Building2, Mail, Lock, User, ArrowLeft, CheckCircle2 } from 'lucide-react';

interface RegisterPageProps {
  onNavigateToLogin: () => void;
  onSuccess: () => void;
}

export function RegisterPage({ onNavigateToLogin, onSuccess }: RegisterPageProps) {
  const { register } = useAuth();
  const [organizationName, setOrganizationName] = useState('');
  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // Auto-generate slug from organization name
  const handleOrgNameChange = (val: string) => {
    setOrganizationName(val);
    const generatedSlug = val
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    setSlug(generatedSlug);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('Password must be at least 8 characters long');
      return;
    }

    setIsLoading(true);
    try {
      await register({
        organizationName: organizationName.trim(),
        slug: slug.trim().toLowerCase(),
        name: name.trim(),
        email: email.trim(),
        password,
      });
      onSuccess();
    } catch (err: any) {
      setError(err.message || 'Registration failed. Check if slug or email is already taken.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="text-left">
        <h3 className="text-lg font-bold text-white tracking-tight">Create your FleetOps Organization</h3>
        <p className="text-xs text-slate-400 mt-1">
          Set up multi-tenant equipment rental operations for your company
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Company / Organization Name"
          placeholder="e.g. Metro Crane Services"
          required
          value={organizationName}
          onChange={(e) => handleOrgNameChange(e.target.value)}
          leftIcon={<Building2 className="w-4 h-4" />}
          className="bg-slate-900/60 border-slate-700 text-white placeholder-slate-500 focus:border-amber-400 focus:ring-amber-400"
        />

        <Input
          label="Tenant URL Slug"
          placeholder="e.g. metro-crane-services"
          required
          value={slug}
          onChange={(e) => setSlug(e.target.value.toLowerCase())}
          helperText="Unique identifier used for subdomains and API routing"
          className="bg-slate-900/60 border-slate-700 text-white placeholder-slate-500 focus:border-amber-400 focus:ring-amber-400"
        />

        <Input
          label="Owner Full Name"
          placeholder="e.g. Rajesh Sharma"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          leftIcon={<User className="w-4 h-4" />}
          className="bg-slate-900/60 border-slate-700 text-white placeholder-slate-500 focus:border-amber-400 focus:ring-amber-400"
        />

        <Input
          type="email"
          label="Administrator Email"
          placeholder="admin@company.com"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          leftIcon={<Mail className="w-4 h-4" />}
          className="bg-slate-900/60 border-slate-700 text-white placeholder-slate-500 focus:border-amber-400 focus:ring-amber-400"
        />

        <Input
          type="password"
          label="Master Password"
          placeholder="At least 8 characters"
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
          icon={<CheckCircle2 className="w-4 h-4" />}
        >
          Provision Organization
        </Button>
      </form>

      <div className="pt-2 text-center">
        <button
          type="button"
          onClick={onNavigateToLogin}
          className="text-xs text-amber-400 hover:text-amber-300 font-medium inline-flex items-center gap-1.5 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Already registered? Back to sign in
        </button>
      </div>
    </div>
  );
}
