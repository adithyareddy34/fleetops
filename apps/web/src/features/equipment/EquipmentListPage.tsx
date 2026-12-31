import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/app/auth/AuthContext';
import { api } from '@/app/api/client';
import { formatCurrency, formatMeterHours } from '@/lib/formatters';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { Table, TableHead, TableBody, TableRow, TableHeaderCell, TableCell } from '@/components/ui/Table';
import { Modal } from '@/components/ui/Modal';
import { EquipmentFormModal, type Category, type EquipmentItem } from './EquipmentFormModal';
import { CategoryFormModal } from './CategoryFormModal';
import {
  Plus,
  Search,
  CalendarCheck,
  Archive,
  Edit2,
  FolderPlus,
  RefreshCw,
} from 'lucide-react';

interface EquipmentListPageProps {
  onNavigateToBooking?: (equipmentId: string) => void;
}

export function EquipmentListPage({ onNavigateToBooking }: EquipmentListPageProps) {
  const { user } = useAuth();
  const [equipment, setEquipment] = useState<EquipmentItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  // Modals state
  const [isEquipmentModalOpen, setIsEquipmentModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<EquipmentItem | null>(null);
  const [archiveItem, setArchiveItem] = useState<EquipmentItem | null>(null);
  const [isArchiving, setIsArchiving] = useState(false);

  const isAdmin = user?.role === 'ADMIN';
  const isStaff = user?.role === 'STAFF';
  const canManage = isAdmin || isStaff;

  const fetchCategories = useCallback(async () => {
    try {
      const data = await api.get<any>('/equipment/categories');
      const list = Array.isArray(data) ? data : (data?.items || []);
      setCategories(list);
    } catch {
      // Ignore
    }
  }, []);

  const fetchEquipment = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.append('search', search);
      if (categoryFilter) params.append('categoryId', categoryFilter);
      if (statusFilter) params.append('status', statusFilter);

      const queryStr = params.toString() ? `?${params.toString()}` : '';
      const data = await api.get<any>(`/equipment${queryStr}`);
      const list = Array.isArray(data) ? data : (data?.items || []);
      setEquipment(list);
    } catch {
      setEquipment([]);
    } finally {
      setIsLoading(false);
    }
  }, [search, categoryFilter, statusFilter]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  useEffect(() => {
    fetchEquipment();
  }, [fetchEquipment]);

  const handleEdit = (item: EquipmentItem) => {
    setEditingItem(item);
    setIsEquipmentModalOpen(true);
  };

  const handleArchiveConfirm = async () => {
    if (!archiveItem) return;
    setIsArchiving(true);
    try {
      await api.delete(`/equipment/${archiveItem.id}`);
      setArchiveItem(null);
      fetchEquipment();
    } catch (err: any) {
      alert(err.message || 'Failed to archive equipment');
    } finally {
      setIsArchiving(false);
    }
  };

  const categoryOptions = [
    { label: 'All Categories', value: '' },
    ...categories.map((c) => ({ label: c.name, value: c.id })),
  ];

  const statusOptions = [
    { label: 'All Statuses', value: '' },
    { label: 'Available', value: 'AVAILABLE' },
    { label: 'Rented', value: 'RENTED' },
    { label: 'Maintenance', value: 'MAINTENANCE' },
    { label: 'Archived', value: 'ARCHIVED' },
  ];

  const getCategoryName = (id: string) => {
    return categories.find((c) => c.id === id)?.name || 'General';
  };

  return (
    <div className="space-y-6 text-left">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Fleet Machinery Inventory</h2>
          <p className="text-xs text-slate-500 mt-1">
            Browse heavy machines, track operating hours, and verify tariffs
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchEquipment}
            icon={<RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />}
          >
            Refresh
          </Button>
          {isAdmin && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsCategoryModalOpen(true)}
              icon={<FolderPlus className="w-3.5 h-3.5 text-slate-600" />}
            >
              Category
            </Button>
          )}
          {canManage && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEditingItem(null);
                setIsEquipmentModalOpen(true);
              }}
              icon={<Plus className="w-4 h-4" />}
            >
              Add Machine
            </Button>
          )}
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-slate-200/80 shadow-xs grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Input
          placeholder="Search name, serial, or make..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="w-4 h-4" />}
        />
        <Select
          options={categoryOptions}
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        />
        <Select
          options={statusOptions}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        />
      </div>

      {/* Equipment Data Table */}
      <Table isLoading={isLoading} isEmpty={equipment.length === 0} emptyMessage="No machinery matching filters.">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Machine / Asset</TableHeaderCell>
            <TableHeaderCell>Category</TableHeaderCell>
            <TableHeaderCell>Serial / VIN</TableHeaderCell>
            <TableHeaderCell>Daily Rate (INR)</TableHeaderCell>
            <TableHeaderCell>Engine Hours</TableHeaderCell>
            <TableHeaderCell>Status</TableHeaderCell>
            <TableHeaderCell className="text-right">Actions</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {equipment.map((item) => (
            <TableRow key={item.id}>
              <TableCell>
                <div>
                  <span className="font-semibold text-slate-900 block">{item.name}</span>
                  <span className="text-xs text-slate-400">
                    {[item.make, item.model, item.year].filter(Boolean).join(' • ') || 'Standard Specification'}
                  </span>
                </div>
              </TableCell>
              <TableCell>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-slate-100 text-slate-700">
                  {getCategoryName(item.categoryId)}
                </span>
              </TableCell>
              <TableCell>
                <span className="font-mono text-xs text-slate-600 bg-slate-50 px-2 py-1 rounded border border-slate-200">
                  {item.serialNumber}
                </span>
              </TableCell>
              <TableCell>
                <span className="font-semibold text-slate-900">{formatCurrency(item.dailyRatePaise)}</span>
                <span className="text-[10px] text-slate-400 block">/ 24h shift</span>
              </TableCell>
              <TableCell>
                <span className="text-xs font-medium text-slate-700">{formatMeterHours(item.currentMeterHours)}</span>
              </TableCell>
              <TableCell>
                <Badge status={item.status} />
              </TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-1.5">
                  {/* Customer Booking Action */}
                  {item.status === 'AVAILABLE' && onNavigateToBooking && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => onNavigateToBooking(item.id)}
                      icon={<CalendarCheck className="w-3.5 h-3.5" />}
                    >
                      Book
                    </Button>
                  )}

                  {/* Staff / Admin Actions */}
                  {canManage && (
                    <button
                      onClick={() => handleEdit(item)}
                      className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                      title="Edit Machine Details"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  )}

                  {isAdmin && item.status !== 'ARCHIVED' && (
                    <button
                      onClick={() => setArchiveItem(item)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                      title="Archive Equipment"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {/* Equipment Add/Edit Modal */}
      <EquipmentFormModal
        isOpen={isEquipmentModalOpen}
        onClose={() => setIsEquipmentModalOpen(false)}
        onSuccess={fetchEquipment}
        categories={categories}
        initialData={editingItem}
      />

      {/* Category Creation Modal */}
      <CategoryFormModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        onSuccess={fetchCategories}
      />

      {/* Archive Confirmation Modal */}
      <Modal
        isOpen={!!archiveItem}
        onClose={() => setArchiveItem(null)}
        title="Archive Equipment Unit"
        description="Are you sure you want to archive this machine?"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Archiving <strong>{archiveItem?.name}</strong> (VIN: {archiveItem?.serialNumber}) will remove it from customer search and booking availability. Past bookings and invoices remain intact.
          </p>
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <Button variant="outline" onClick={() => setArchiveItem(null)} disabled={isArchiving}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleArchiveConfirm} isLoading={isArchiving}>
              Confirm Archive
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
