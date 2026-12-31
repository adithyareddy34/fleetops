import { useState, useEffect, useCallback } from 'react';
import { api } from '@/app/api/client';
import { formatDate } from '@/lib/formatters';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { Table, TableHead, TableBody, TableRow, TableHeaderCell, TableCell } from '@/components/ui/Table';
import { UserPlus, Shield, Mail, User, Lock, RefreshCw } from 'lucide-react';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  role: string;
  organizationId: string;
  createdAt: string;
}

export function StaffPage() {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // New Staff Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('StaffPass123!');
  const [role, setRole] = useState<'STAFF' | 'ADMIN'>('STAFF');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await api.get<any>('/auth/users');
      const list = Array.isArray(res) ? res : (res?.items || []);
      const mapped = list.map((u: any) => ({
        id: u.id,
        name: u.name || `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'User',
        email: u.email,
        role: u.role,
        organizationId: u.organizationId,
        createdAt: u.createdAt,
      }));
      setUsers(mapped);
    } catch {
      setUsers([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (password.length < 8) {
      setError('Password must be at least 8 characters long');
      return;
    }

    const nameParts = name.trim().split(/\s+/);
    const firstName = nameParts[0] || 'Staff';
    const lastName = nameParts.slice(1).join(' ') || 'Member';

    setIsSubmitting(true);
    try {
      await api.post('/auth/staff', {
        firstName,
        lastName,
        name: name.trim(),
        email: email.trim(),
        password,
        role,
      });

      setSuccess(`User account for ${name} (${role}) provisioned successfully!`);
      setIsModalOpen(false);
      setName('');
      setEmail('');
      setPassword('StaffPass123!');
      fetchUsers();
    } catch (err: any) {
      setError(err.message || 'Failed to create staff account. Check if email already exists.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const roleOptions = [
    { label: 'Yard Staff (Check-in / Handover / Fleet)', value: 'STAFF' },
    { label: 'Administrator (Full Organizational Privileges)', value: 'ADMIN' },
  ];

  return (
    <div className="space-y-6 text-left">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Staff & Team Management</h2>
          <p className="text-xs text-slate-500 mt-1">
            Provision yard operators, technicians, and administrators with scoped multi-tenant RBAC
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchUsers} icon={<RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />}>
            Refresh
          </Button>
          <Button variant="primary" size="sm" onClick={() => setIsModalOpen(true)} icon={<UserPlus className="w-4 h-4" />}>
            Provision Staff
          </Button>
        </div>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {/* Users Table */}
      <Table isLoading={isLoading} isEmpty={users.length === 0} emptyMessage="No team members registered.">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Team Member</TableHeaderCell>
            <TableHeaderCell>Email Address</TableHeaderCell>
            <TableHeaderCell>System Role</TableHeaderCell>
            <TableHeaderCell>Provisioned Date</TableHeaderCell>
            <TableHeaderCell className="text-right">Access Status</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {users.map((u) => (
            <TableRow key={u.id}>
              <TableCell>
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 flex items-center justify-center uppercase">
                    {u.name?.slice(0, 2) || 'US'}
                  </div>
                  <span className="font-semibold text-slate-900">{u.name}</span>
                </div>
              </TableCell>
              <TableCell>
                <span className="text-xs text-slate-600 font-mono">{u.email}</span>
              </TableCell>
              <TableCell>
                <Badge status={u.role} />
              </TableCell>
              <TableCell>
                <span className="text-xs text-slate-600">{formatDate(u.createdAt)}</span>
              </TableCell>
              <TableCell className="text-right">
                <span className="inline-flex items-center gap-1 text-xs text-emerald-600 font-medium">
                  <Shield className="w-3.5 h-3.5" />
                  Active
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {/* Provision Staff Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title="Provision Team Member"
        description="Add a new operator or manager to your fleet organization"
      >
        <form onSubmit={handleCreateStaff} className="space-y-4">
          <Input
            label="Full Name"
            placeholder="e.g. Vikram Patel"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            leftIcon={<User className="w-4 h-4" />}
          />

          <Input
            type="email"
            label="Work Email"
            placeholder="operator@company.com"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            leftIcon={<Mail className="w-4 h-4" />}
          />

          <Select
            label="Role & Authorization Level"
            options={roleOptions}
            value={role}
            onChange={(e) => setRole(e.target.value as any)}
          />

          <Input
            type="password"
            label="Initial Temporary Password"
            placeholder="At least 8 characters"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            leftIcon={<Lock className="w-4 h-4" />}
            helperText="The user can rotate this anytime via their account settings"
          />

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmitting}>
              Create User
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
