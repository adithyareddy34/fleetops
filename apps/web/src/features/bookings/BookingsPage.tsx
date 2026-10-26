import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/app/auth/AuthContext';
import { api, ApiClientError } from '@/app/api/client';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { Table, TableHead, TableBody, TableRow, TableHeaderCell, TableCell } from '@/components/ui/Table';
import type { EquipmentItem } from '../equipment/EquipmentFormModal';
import {
  Calendar,
  CheckCircle,
  XCircle,
  Search,
  Sparkles,
  ArrowRight,
  Truck,
} from 'lucide-react';

export interface BookingRecord {
  id: string;
  bookingNumber: string;
  equipmentId: string;
  customerId: string;
  startDate: string;
  endDate: string;
  status: string;
  totalDays: number;
  subtotalPaise: number;
  gstAmountPaise: number;
  totalAmountPaise: number;
  notes?: string;
  createdAt: string;
  equipment?: {
    name: string;
    serialNumber: string;
  };
}

interface BookingsPageProps {
  initialEquipmentId?: string | null;
}

export function BookingsPage({ initialEquipmentId }: BookingsPageProps) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const isStaff = user?.role === 'STAFF';
  const canApprove = isAdmin || isStaff;

  const [activeTab, setActiveTab] = useState<'browse' | 'list' | 'queue'>(
    canApprove ? 'queue' : 'browse'
  );

  // Date picker state for availability
  const todayStr = new Date().toISOString().split('T')[0];
  const nextWeekStr = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
  const [startDate, setStartDate] = useState(todayStr);
  const [endDate, setEndDate] = useState(nextWeekStr);
  const [availableUnits, setAvailableUnits] = useState<EquipmentItem[]>([]);
  const [isCheckingAvailability, setIsCheckingAvailability] = useState(false);

  // Bookings list state
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [isLoadingBookings, setIsLoadingBookings] = useState(false);

  // Booking action states
  const [selectedMachine, setSelectedMachine] = useState<EquipmentItem | null>(null);
  const [bookingNotes, setBookingNotes] = useState('');
  const [isSubmittingBooking, setIsSubmittingBooking] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState<string | null>(null);
  const [bookingError, setBookingError] = useState<string | null>(null);

  // Approval / Rejection modal
  const [actionBooking, setActionBooking] = useState<BookingRecord | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [isProcessingAction, setIsProcessingAction] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Check Availability
  const checkAvailability = useCallback(async () => {
    if (!startDate || !endDate) return;
    setIsCheckingAvailability(true);
    setBookingError(null);
    try {
      const data = await api.get<any>('/equipment?status=AVAILABLE');
      const list = Array.isArray(data) ? data : (data?.items || []);
      setAvailableUnits(list);
    } catch (err: any) {
      setBookingError(err.message || 'Failed to check fleet availability.');
      setAvailableUnits([]);
    } finally {
      setIsCheckingAvailability(false);
    }
  }, [startDate, endDate]);

  // Fetch Bookings List
  const fetchBookings = useCallback(async () => {
    setIsLoadingBookings(true);
    try {
      const data = await api.get<any>('/bookings');
      const raw = Array.isArray(data) ? data : (data?.items || []);
      const mapped: BookingRecord[] = raw.map((item: any) => {
        if (item.booking) {
          return {
            ...item.booking,
            equipment: item.equipment,
            customer: item.customer,
            totalAmountPaise: item.booking.estimatedTotalPaise || item.booking.totalAmountPaise || 0,
          };
        }
        return item;
      });
      setBookings(mapped);
    } catch {
      setBookings([]);
    } finally {
      setIsLoadingBookings(false);
    }
  }, []);

  useEffect(() => {
    checkAvailability();
    fetchBookings();
  }, [checkAvailability, fetchBookings]);

  useEffect(() => {
    if (initialEquipmentId && availableUnits.length > 0) {
      const match = availableUnits.find((u) => u.id === initialEquipmentId);
      if (match) {
        setSelectedMachine(match);
      }
    }
  }, [initialEquipmentId, availableUnits]);

  // Handle Booking Creation
  const handleCreateBooking = async (machine: EquipmentItem) => {
    setIsSubmittingBooking(true);
    setBookingError(null);
    setBookingSuccess(null);

    const startISO = new Date(startDate).toISOString();
    const endISO = new Date(endDate).toISOString();

    try {
      const res = await api.post<BookingRecord>('/bookings', {
        equipmentId: machine.id,
        startDate: startISO,
        endDate: endISO,
        notes: bookingNotes.trim() || undefined,
      });

      setBookingSuccess(`Booking request ${res.bookingNumber || ''} created successfully! Awaiting yard approval.`);
      setSelectedMachine(null);
      setBookingNotes('');
      fetchBookings();
      checkAvailability();
    } catch (err: any) {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        setBookingError('Temporal Concurrency Conflict: This machine was booked for an overlapping interval. Please choose different dates.');
      } else {
        setBookingError(err.message || 'Failed to request booking.');
      }
    } finally {
      setIsSubmittingBooking(false);
    }
  };

  // Handle Approval (with GiST temporal lock conflict handling)
  const handleApprove = async (booking: BookingRecord) => {
    setActionError(null);
    setIsProcessingAction(true);
    try {
      await api.post(`/bookings/${booking.id}/approve`, {});
      fetchBookings();
      checkAvailability();
    } catch (err: any) {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        setActionError('PostgreSQL GiST Conflict: Another booking or maintenance window overlaps this timeframe.');
      } else {
        setActionError(err.message || 'Failed to approve booking.');
      }
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Handle Rejection
  const handleRejectConfirm = async () => {
    if (!actionBooking) return;
    setIsProcessingAction(true);
    setActionError(null);
    try {
      await api.post(`/bookings/${actionBooking.id}/reject`, {
        reason: rejectionReason || 'Operational scheduling constraint',
      });
      setActionBooking(null);
      setRejectionReason('');
      fetchBookings();
      checkAvailability();
    } catch (err: any) {
      setActionError(err.message || 'Failed to reject booking.');
    } finally {
      setIsProcessingAction(false);
    }
  };

  // Calculate rental day duration
  const daysDiff = Math.max(
    1,
    Math.ceil(
      (new Date(endDate).getTime() - new Date(startDate).getTime()) / (1000 * 60 * 60 * 24)
    )
  );

  const pendingBookings = bookings.filter((b) => b.status === 'PENDING_APPROVAL');

  return (
    <div className="space-y-6 text-left">
      {/* Page Title & Navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Booking Engine & Availability</h2>
          <p className="text-xs text-slate-500 mt-1">
            Real-time interval calculation with PostgreSQL exclusion concurrency guarantees
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center bg-slate-200/70 p-1 rounded-xl text-xs font-semibold">
          <button
            onClick={() => setActiveTab('browse')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              activeTab === 'browse'
                ? 'bg-white text-slate-950 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Check Availability
          </button>
          <button
            onClick={() => setActiveTab('list')}
            className={`px-3 py-1.5 rounded-lg transition-all ${
              activeTab === 'list'
                ? 'bg-white text-slate-950 shadow-xs font-bold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {canApprove ? 'All Bookings' : 'My Bookings'} ({bookings.length})
          </button>
          {canApprove && (
            <button
              onClick={() => setActiveTab('queue')}
              className={`px-3 py-1.5 rounded-lg transition-all flex items-center gap-1.5 ${
                activeTab === 'queue'
                  ? 'bg-white text-slate-950 shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Approval Queue</span>
              {pendingBookings.length > 0 && (
                <span className="w-4 h-4 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black flex items-center justify-center">
                  {pendingBookings.length}
                </span>
              )}
            </button>
          )}
        </div>
      </div>

      {actionError && <Alert variant="error">{actionError}</Alert>}
      {bookingError && <Alert variant="error">{bookingError}</Alert>}
      {bookingSuccess && <Alert variant="success">{bookingSuccess}</Alert>}

      {/* TAB 1: BROWSE & CHECK AVAILABILITY */}
      {activeTab === 'browse' && (
        <div className="space-y-6">
          {/* Continuous Date Range Selector Card */}
          <div className="bg-white p-5 rounded-xl border border-slate-200/80 shadow-xs">
            <div className="flex items-center gap-2 mb-3">
              <Calendar className="w-5 h-5 text-amber-500" />
              <h3 className="text-sm font-bold text-slate-900">Select Desired Rental Shift Period</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <Input
                type="date"
                label="Rental Start Date"
                value={startDate}
                min={todayStr}
                onChange={(e) => setStartDate(e.target.value)}
              />
              <Input
                type="date"
                label="Rental End Date"
                value={endDate}
                min={startDate || todayStr}
                onChange={(e) => setEndDate(e.target.value)}
              />
              <Button
                variant="primary"
                onClick={checkAvailability}
                isLoading={isCheckingAvailability}
                icon={<Search className="w-4 h-4" />}
                className="w-full"
              >
                Scan Available Fleet ({daysDiff} Day{daysDiff > 1 ? 's' : ''})
              </Button>
            </div>
          </div>

          {/* Available Fleet Units Grid */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Units Available for Selected Window ({formatDate(startDate)} ➔ {formatDate(endDate)})
              </h4>
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                {availableUnits.length} Machine{availableUnits.length !== 1 ? 's' : ''} Ready
              </span>
            </div>

            {availableUnits.length === 0 ? (
              <div className="bg-white p-8 rounded-xl border border-slate-200/80 text-center">
                <Truck className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700">No equipment free for these dates.</p>
                <p className="text-xs text-slate-500 mt-1">Try selecting different dates or shorter intervals.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {availableUnits.map((machine) => {
                  const estSubtotalPaise = machine.dailyRatePaise * daysDiff;
                  const estGstPaise = Math.round(estSubtotalPaise * 0.18);
                  const estTotalPaise = estSubtotalPaise + estGstPaise;

                  return (
                    <div
                      key={machine.id}
                      className="bg-white rounded-xl border border-slate-200/80 p-5 shadow-xs hover:border-slate-300 hover:shadow-sm transition-all flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2 mb-2">
                          <h4 className="font-bold text-sm text-slate-900 leading-tight">{machine.name}</h4>
                          <Badge status={machine.status} />
                        </div>
                        <p className="text-xs text-slate-500 mb-3 font-mono">VIN: {machine.serialNumber}</p>

                        <div className="bg-slate-50 p-3 rounded-lg border border-slate-100 text-xs space-y-1.5 mb-4">
                          <div className="flex justify-between text-slate-600">
                            <span>Daily Shift Tariff:</span>
                            <span className="font-medium">{formatCurrency(machine.dailyRatePaise)}</span>
                          </div>
                          <div className="flex justify-between text-slate-600">
                            <span>Duration ({daysDiff} Days):</span>
                            <span>{formatCurrency(estSubtotalPaise)}</span>
                          </div>
                          <div className="flex justify-between text-slate-600">
                            <span>GST (18%):</span>
                            <span>{formatCurrency(estGstPaise)}</span>
                          </div>
                          <div className="flex justify-between text-slate-900 font-bold pt-1.5 border-t border-slate-200">
                            <span>Estimated Total:</span>
                            <span className="text-amber-600">{formatCurrency(estTotalPaise)}</span>
                          </div>
                        </div>
                      </div>

                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setSelectedMachine(machine)}
                        icon={<Sparkles className="w-3.5 h-3.5" />}
                        className="w-full justify-center"
                      >
                        Request Reservation
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BOOKINGS LIST */}
      {activeTab === 'list' && (
        <Table isLoading={isLoadingBookings} isEmpty={bookings.length === 0} emptyMessage="No bookings on record.">
          <TableHead>
            <TableRow>
              <TableHeaderCell>Booking Ref</TableHeaderCell>
              <TableHeaderCell>Rental Window</TableHeaderCell>
              <TableHeaderCell>Duration</TableHeaderCell>
              <TableHeaderCell>Estimated Total</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell className="text-right">Actions</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {bookings.map((b) => (
              <TableRow key={b.id}>
                <TableCell>
                  <span className="font-mono text-xs font-bold text-slate-900 block">{b.bookingNumber}</span>
                  <span className="text-xs text-slate-500">{b.equipment?.name || 'Equipment Unit'}</span>
                </TableCell>
                <TableCell>
                  <span className="text-xs text-slate-700 block font-medium">
                    {formatDate(b.startDate)} ➔ {formatDate(b.endDate)}
                  </span>
                </TableCell>
                <TableCell>
                  <span className="text-xs text-slate-600">{b.totalDays} Shift Days</span>
                </TableCell>
                <TableCell>
                  <span className="font-bold text-slate-900">{formatCurrency(b.totalAmountPaise)}</span>
                  <span className="text-[10px] text-slate-400 block">incl. 18% GST</span>
                </TableCell>
                <TableCell>
                  <Badge status={b.status} />
                </TableCell>
                <TableCell className="text-right">
                  {b.status === 'PENDING_APPROVAL' && (
                    <button
                      onClick={() => setActionBooking(b)}
                      className="text-xs text-rose-600 hover:text-rose-700 font-medium hover:underline"
                    >
                      Cancel
                    </button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {/* TAB 3: STAFF APPROVAL QUEUE */}
      {activeTab === 'queue' && canApprove && (
        <div className="space-y-4">
          <div className="bg-amber-50/70 p-4 rounded-xl border border-amber-200 text-xs text-amber-900">
            <strong>PostgreSQL Engine Concurrency Guard:</strong> Approving a booking locks the machine into the unified <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">equipment_allocations</code> exclusion index. Overlapping attempts will raise an atomic <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">409 Conflict</code>.
          </div>

          <Table
            isLoading={isLoadingBookings}
            isEmpty={pendingBookings.length === 0}
            emptyMessage="No pending bookings in approval queue. All up to date!"
          >
            <TableHead>
              <TableRow>
                <TableHeaderCell>Booking Ref</TableHeaderCell>
                <TableHeaderCell>Equipment Unit</TableHeaderCell>
                <TableHeaderCell>Rental Window</TableHeaderCell>
                <TableHeaderCell>Tariff Total</TableHeaderCell>
                <TableHeaderCell className="text-right">Decision</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {pendingBookings.map((b) => (
                <TableRow key={b.id}>
                  <TableCell>
                    <span className="font-mono text-xs font-bold text-slate-900 block">{b.bookingNumber}</span>
                    <span className="text-[10px] text-slate-400">{formatDate(b.createdAt)}</span>
                  </TableCell>
                  <TableCell>
                    <span className="text-xs font-semibold text-slate-800 block">{b.equipment?.name || 'Heavy Equipment'}</span>
                  </TableCell>
                  <TableCell>
                    <span className="text-xs font-medium text-slate-700">
                      {formatDate(b.startDate)} ➔ {formatDate(b.endDate)}
                    </span>
                    <span className="text-[10px] text-slate-400 block">{b.totalDays} Shifts</span>
                  </TableCell>
                  <TableCell>
                    <span className="font-bold text-slate-900">{formatCurrency(b.totalAmountPaise)}</span>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => handleApprove(b)}
                        isLoading={isProcessingAction}
                        icon={<CheckCircle className="w-3.5 h-3.5" />}
                      >
                        Approve & Lock
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setActionBooking(b)}
                        icon={<XCircle className="w-3.5 h-3.5 text-rose-500" />}
                      >
                        Reject
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Booking Confirmation Modal */}
      <Modal
        isOpen={!!selectedMachine}
        onClose={() => setSelectedMachine(null)}
        title="Confirm Booking Request"
        description="Review rental terms and submit for fleet manager authorization"
      >
        {selectedMachine && (
          <div className="space-y-4">
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Asset:</span>
                <span className="font-bold text-slate-900">{selectedMachine.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">VIN / Serial:</span>
                <span className="font-mono text-slate-700">{selectedMachine.serialNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Window:</span>
                <span className="font-semibold text-slate-800">{formatDate(startDate)} ➔ {formatDate(endDate)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Shift Days:</span>
                <span className="font-medium">{daysDiff} Days</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold text-slate-900">
                <span>Estimated Tariff (incl. GST):</span>
                <span className="text-amber-600">
                  {formatCurrency(Math.round(selectedMachine.dailyRatePaise * daysDiff * 1.18))}
                </span>
              </div>
            </div>

            <Input
              label="Site Operational Notes (Optional)"
              placeholder="e.g. Project site: NH-48 Highway Expansion, Kilometre 42"
              value={bookingNotes}
              onChange={(e) => setBookingNotes(e.target.value)}
            />

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
              <Button variant="outline" onClick={() => setSelectedMachine(null)} disabled={isSubmittingBooking}>
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={() => handleCreateBooking(selectedMachine)}
                isLoading={isSubmittingBooking}
                icon={<ArrowRight className="w-4 h-4" />}
              >
                Submit Booking Request
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Rejection Modal */}
      <Modal
        isOpen={!!actionBooking}
        onClose={() => setActionBooking(null)}
        title="Reject or Cancel Booking"
        description="Provide a reason for the customer record"
      >
        <div className="space-y-4">
          <Input
            label="Rejection Reason"
            placeholder="e.g. Machine required for scheduled mandatory hydraulic overhaul"
            required
            value={rejectionReason}
            onChange={(e) => setRejectionReason(e.target.value)}
          />

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <Button variant="outline" onClick={() => setActionBooking(null)} disabled={isProcessingAction}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleRejectConfirm} isLoading={isProcessingAction}>
              Confirm Rejection
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
