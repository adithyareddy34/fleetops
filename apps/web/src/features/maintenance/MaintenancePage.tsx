import { useState, useEffect, useCallback } from 'react';
import { api, ApiClientError } from '@/app/api/client';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { Table, TableHead, TableBody, TableRow, TableHeaderCell, TableCell } from '@/components/ui/Table';
import type { EquipmentItem } from '../equipment/EquipmentFormModal';
import {
  Plus,
  CheckCircle,
  XCircle,
} from 'lucide-react';

export interface MaintenanceRecord {
  id: string;
  equipmentId: string;
  title: string;
  description?: string;
  startDate: string;
  endDate: string;
  status: string;
  estimatedCostPaise?: number;
  actualCostPaise?: number;
  equipment?: {
    name: string;
    serialNumber: string;
  };
}

export function MaintenancePage() {
  const [tickets, setTickets] = useState<MaintenanceRecord[]>([]);
  const [equipmentList, setEquipmentList] = useState<EquipmentItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Schedule Modal
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [selectedEquipmentId, setSelectedEquipmentId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const todayStr = new Date().toISOString().split('T')[0];
  const nextWeekStr = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(nextWeekStr);
  const [estimatedCostRupees, setEstimatedCostRupees] = useState('25000');
  const [isSubmittingSchedule, setIsSubmittingSchedule] = useState(false);

  // Complete Modal
  const [completeTicket, setCompleteTicket] = useState<MaintenanceRecord | null>(null);
  const [actualCostRupees, setActualCostRupees] = useState('25000');
  const [resolutionNotes, setResolutionNotes] = useState('Service completed and engine load tested');
  const [isSubmittingComplete, setIsSubmittingComplete] = useState(false);

  // Cancel Modal
  const [cancelTicket, setCancelTicket] = useState<MaintenanceRecord | null>(null);
  const [isSubmittingCancel, setIsSubmittingCancel] = useState(false);

  const fetchMaintenance = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.get<any>('/maintenance');
      const items = Array.isArray(data) ? data : (data?.items || []);
      const mapped: MaintenanceRecord[] = items.map((item: any) => {
        if (item.maintenance) {
          return {
            ...item.maintenance,
            title: item.maintenance.description || 'Preventative Maintenance',
            description: item.maintenance.notes,
            equipment: item.equipment,
          };
        }
        return item;
      });
      setTickets(mapped);
    } catch {
      setTickets([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchEquipment = useCallback(async () => {
    try {
      const data = await api.get<any>('/equipment');
      const items = Array.isArray(data) ? data : (data?.items || []);
      setEquipmentList(items);
      if (items.length > 0 && !selectedEquipmentId) {
        setSelectedEquipmentId(items[0].id);
      }
    } catch {
      setEquipmentList([]);
    }
  }, [selectedEquipmentId]);

  useEffect(() => {
    fetchMaintenance();
    fetchEquipment();
  }, [fetchMaintenance, fetchEquipment]);

  // Schedule Maintenance Submit
  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEquipmentId) return;

    setError(null);
    setSuccess(null);
    setIsSubmittingSchedule(true);

    try {
      const costPaise = Math.round(parseFloat(estimatedCostRupees || '0') * 100);
      await api.post('/maintenance', {
        equipmentId: selectedEquipmentId,
        title: title.trim(),
        description: description.trim() || undefined,
        startDate: new Date(startDate).toISOString(),
        endDate: new Date(endDate).toISOString(),
        estimatedCostPaise: costPaise > 0 ? costPaise : undefined,
      });

      setSuccess('Maintenance blackout window scheduled! Machine temporally locked in GiST index.');
      setIsScheduleOpen(false);
      setTitle('');
      setDescription('');
      fetchMaintenance();
    } catch (err: any) {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        setError('PostgreSQL GiST Conflict: This equipment already has an active booking or service during these dates.');
      } else {
        setError(err.message || 'Failed to schedule maintenance.');
      }
    } finally {
      setIsSubmittingSchedule(false);
    }
  };

  // Complete Service Submit
  const handleCompleteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeTicket) return;

    setError(null);
    setSuccess(null);
    setIsSubmittingComplete(true);

    try {
      const costPaise = Math.round(parseFloat(actualCostRupees || '0') * 100);
      await api.post(`/maintenance/${completeTicket.id}/complete`, {
        actualCostPaise: costPaise > 0 ? costPaise : undefined,
        resolutionNotes: resolutionNotes.trim() || undefined,
      });

      setSuccess(`Maintenance on ${completeTicket.equipment?.name || 'machine'} completed! Equipment restored to AVAILABLE.`);
      setCompleteTicket(null);
      fetchMaintenance();
    } catch (err: any) {
      setError(err.message || 'Failed to complete maintenance.');
    } finally {
      setIsSubmittingComplete(false);
    }
  };

  // Cancel Maintenance Submit
  const handleCancelSubmit = async () => {
    if (!cancelTicket) return;

    setError(null);
    setSuccess(null);
    setIsSubmittingCancel(true);

    try {
      await api.post(`/maintenance/${cancelTicket.id}/cancel`);
      setSuccess(`Maintenance ticket cancelled and GiST temporal allocation released.`);
      setCancelTicket(null);
      fetchMaintenance();
    } catch (err: any) {
      setError(err.message || 'Failed to cancel maintenance.');
    } finally {
      setIsSubmittingCancel(false);
    }
  };

  const equipmentOptions = equipmentList.map((eq) => ({
    label: `${eq.name} (VIN: ${eq.serialNumber})`,
    value: eq.id,
  }));

  return (
    <div className="space-y-6 text-left">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Fleet Maintenance & Service Blackouts</h2>
          <p className="text-xs text-slate-500 mt-1">
            Enforce preventative service schedules with atomic GiST temporal lockout
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          onClick={() => setIsScheduleOpen(true)}
          icon={<Plus className="w-4 h-4" />}
        >
          Schedule Service
        </Button>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {/* Maintenance Tickets Table */}
      <Table isLoading={isLoading} isEmpty={tickets.length === 0} emptyMessage="No maintenance tickets on record.">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Service Title / Ref</TableHeaderCell>
            <TableHeaderCell>Machine Asset</TableHeaderCell>
            <TableHeaderCell>Service Blackout Window</TableHeaderCell>
            <TableHeaderCell>Est / Actual Cost</TableHeaderCell>
            <TableHeaderCell>Status</TableHeaderCell>
            <TableHeaderCell className="text-right">Actions</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {tickets.map((t) => {
            const isOngoing = t.status === 'SCHEDULED' || t.status === 'IN_PROGRESS';
            return (
              <TableRow key={t.id}>
                <TableCell>
                  <span className="font-semibold text-slate-900 block">{t.title}</span>
                  <span className="text-xs text-slate-400">{t.description || 'Standard preventative inspection'}</span>
                </TableCell>
                <TableCell>
                  <span className="text-xs font-semibold text-slate-800 block">{t.equipment?.name || 'Heavy Equipment'}</span>
                  <span className="font-mono text-[10px] text-slate-400">VIN: {t.equipment?.serialNumber || '—'}</span>
                </TableCell>
                <TableCell>
                  <span className="text-xs text-slate-700 block font-medium">
                    {formatDate(t.startDate)} ➔ {formatDate(t.endDate)}
                  </span>
                </TableCell>
                <TableCell>
                  <span className="text-xs text-slate-900 block font-semibold">
                    {formatCurrency(t.actualCostPaise ?? t.estimatedCostPaise ?? 0)}
                  </span>
                </TableCell>
                <TableCell>
                  <Badge status={t.status} />
                </TableCell>
                <TableCell className="text-right">
                  {isOngoing ? (
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          setCompleteTicket(t);
                          setActualCostRupees(((t.estimatedCostPaise || 2500000) / 100).toString());
                        }}
                        icon={<CheckCircle className="w-3.5 h-3.5" />}
                      >
                        Complete
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setCancelTicket(t)}
                        icon={<XCircle className="w-3.5 h-3.5 text-rose-500" />}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400 italic">Resolved</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {/* Schedule Maintenance Modal */}
      <Modal
        isOpen={isScheduleOpen}
        onClose={() => setIsScheduleOpen(false)}
        title="Schedule Preventative Service Window"
        description="Creates a temporal GiST lock preventing booking reservations during service"
      >
        <form onSubmit={handleScheduleSubmit} className="space-y-4">
          <Select
            label="Equipment Unit"
            options={equipmentOptions}
            value={selectedEquipmentId}
            onChange={(e) => setSelectedEquipmentId(e.target.value)}
            required
          />

          <Input
            label="Service Title"
            placeholder="e.g. 500-Hour Hydraulic Pump & Filter Replacement"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <Input
            label="Detailed Scope / Description"
            placeholder="e.g. Drain and refill ISO 46 hydraulic fluid, replace primary return filters"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              type="date"
              label="Blackout Start Date"
              required
              value={startDate}
              min={todayStr}
              onChange={(e) => setStartDate(e.target.value)}
            />
            <Input
              type="date"
              label="Blackout End Date"
              required
              value={endDate}
              min={startDate || todayStr}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>

          <Input
            type="number"
            step="500"
            label="Estimated Budget (₹)"
            placeholder="25000"
            value={estimatedCostRupees}
            onChange={(e) => setEstimatedCostRupees(e.target.value)}
          />

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setIsScheduleOpen(false)} disabled={isSubmittingSchedule}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmittingSchedule}>
              Schedule & Enforce Lock
            </Button>
          </div>
        </form>
      </Modal>

      {/* Complete Maintenance Modal */}
      <Modal
        isOpen={!!completeTicket}
        onClose={() => setCompleteTicket(null)}
        title="Complete Maintenance Ticket"
        description="Release machine back to AVAILABLE inventory"
      >
        {completeTicket && (
          <form onSubmit={handleCompleteSubmit} className="space-y-4">
            <Input
              type="number"
              step="500"
              label="Actual Incurred Cost (₹)"
              placeholder="25000"
              required
              value={actualCostRupees}
              onChange={(e) => setActualCostRupees(e.target.value)}
            />

            <Input
              label="Technician Resolution Notes"
              placeholder="e.g. All hydraulic lines pressure-tested to 350 bar; operational tests normal"
              required
              value={resolutionNotes}
              onChange={(e) => setResolutionNotes(e.target.value)}
            />

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
              <Button type="button" variant="outline" onClick={() => setCompleteTicket(null)} disabled={isSubmittingComplete}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSubmittingComplete}>
                Confirm & Restore Equipment
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Cancel Maintenance Modal */}
      <Modal
        isOpen={!!cancelTicket}
        onClose={() => setCancelTicket(null)}
        title="Cancel Maintenance Schedule"
        description="Releases the GiST allocation row and unlocks the equipment"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Cancelling service for <strong>{cancelTicket?.equipment?.name || 'machine'}</strong> will immediately delete its GiST reservation lock and make it available for customer bookings.
          </p>
          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <Button variant="outline" onClick={() => setCancelTicket(null)} disabled={isSubmittingCancel}>
              Keep Scheduled
            </Button>
            <Button variant="danger" onClick={handleCancelSubmit} isLoading={isSubmittingCancel}>
              Confirm Cancellation
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
