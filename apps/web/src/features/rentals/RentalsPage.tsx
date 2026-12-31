import { useState, useEffect, useCallback } from 'react';
import { api } from '@/app/api/client';
import { formatDate, formatMeterHours, formatFuel } from '@/lib/formatters';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { Table, TableHead, TableBody, TableRow, TableHeaderCell, TableCell } from '@/components/ui/Table';
import type { BookingRecord } from '../bookings/BookingsPage';
import {
  ClipboardCheck,
  CheckCircle2,
  RotateCcw,
  Fuel,
  Gauge,
  FileSignature,
} from 'lucide-react';

export interface RentalRecord {
  id: string;
  rentalNumber: string;
  bookingId: string;
  equipmentId: string;
  handoverDate: string;
  startingMeterHours: number | string;
  startingFuelPercent: number;
  expectedReturnDate: string;
  actualReturnDate?: string;
  returnMeterHours?: number | string;
  returnFuelPercent?: number;
  conditionStatus?: string;
  damageNotes?: string;
  status: string;
  equipment?: {
    name: string;
    serialNumber: string;
  };
}

export function RentalsPage() {
  const [rentals, setRentals] = useState<RentalRecord[]>([]);
  const [approvedBookings, setApprovedBookings] = useState<BookingRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Handover Modal State
  const [isHandoverOpen, setIsHandoverOpen] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [startMeter, setStartMeter] = useState('250.0');
  const [startFuel, setStartFuel] = useState('100');
  const [signature, setSignature] = useState('Yard Operator Sign-off - verified');
  const [isSubmittingHandover, setIsSubmittingHandover] = useState(false);

  // Return Modal State
  const [returnRental, setReturnRental] = useState<RentalRecord | null>(null);
  const [endMeter, setEndMeter] = useState('285.5');
  const [endFuel, setEndFuel] = useState('90');
  const [condition, setCondition] = useState<'EXCELLENT' | 'GOOD' | 'FAIR' | 'DAMAGED'>('GOOD');
  const [damageNotes, setDamageNotes] = useState('');
  const [damageFeeRupees, setDamageFeeRupees] = useState('0');
  const [isSubmittingReturn, setIsSubmittingReturn] = useState(false);

  const fetchRentals = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.get<any>('/rentals');
      const items = Array.isArray(data) ? data : (data?.items || []);
      const mapped = items.map((item: any) => {
        if (item.booking && item.handover) {
          return {
            id: item.handover.id,
            bookingId: item.booking.id,
            rentalNumber: item.booking.bookingNumber || `RNT-${item.handover.id.slice(0, 8)}`,
            equipmentId: item.equipment.id,
            handoverDate: item.handover.handoverDate || item.handover.createdAt,
            startingMeterHours: item.handover.startMeterHours,
            startingFuelPercent: item.handover.startFuelLevel,
            expectedReturnDate: item.booking.endDate,
            status: item.booking.status,
            equipment: item.equipment,
            customer: item.customer,
          };
        }
        return item;
      });
      setRentals(mapped);
    } catch {
      setRentals([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchApprovedBookings = useCallback(async () => {
    try {
      const data = await api.get<any>('/bookings');
      const raw = Array.isArray(data) ? data : (data?.items || []);
      const mapped: BookingRecord[] = raw.map((item: any) => {
        if (item.booking) {
          return {
            ...item.booking,
            equipment: item.equipment,
            customer: item.customer,
          };
        }
        return item;
      });
      const approved = mapped.filter((b) => b.status === 'APPROVED');
      setApprovedBookings(approved);
      if (approved.length > 0 && !selectedBookingId) {
        setSelectedBookingId(approved[0].id);
      }
    } catch {
      setApprovedBookings([]);
    }
  }, [selectedBookingId]);

  useEffect(() => {
    fetchRentals();
    fetchApprovedBookings();
  }, [fetchRentals, fetchApprovedBookings]);

  // Handover Submit
  const handleHandoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBookingId) return;

    setError(null);
    setSuccess(null);
    setIsSubmittingHandover(true);

    try {
      await api.post(`/rentals/${selectedBookingId}/handover`, {
        startingMeterHours: parseFloat(startMeter) || 0,
        startingFuelPercent: parseInt(startFuel, 10) || 100,
        checklist: {
          hydraulicsVerified: true,
          tracksTiresInspected: true,
          fluidsLevelChecked: true,
          safetyBeaconWorking: true,
        },
        signature: signature.trim(),
      });

      setSuccess('Machinery successfully dispatched from yard! Rental contract ACTIVE.');
      setIsHandoverOpen(false);
      fetchRentals();
      fetchApprovedBookings();
    } catch (err: any) {
      setError(err.message || 'Failed to dispatch equipment.');
    } finally {
      setIsSubmittingHandover(false);
    }
  };

  // Return Submit
  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnRental) return;

    setError(null);
    setSuccess(null);
    setIsSubmittingReturn(true);

    try {
      const feePaise = Math.round(parseFloat(damageFeeRupees || '0') * 100);
      await api.post(`/rentals/${returnRental.id}/return`, {
        bookingId: returnRental.bookingId,
        returnMeterHours: parseFloat(endMeter) || 0,
        returnFuelPercent: parseInt(endFuel, 10) || 100,
        conditionStatus: condition,
        damageNotes: damageNotes.trim() || undefined,
        additionalDamageFeePaise: feePaise > 0 ? feePaise : undefined,
      });

      setSuccess(`Rental ${returnRental.rentalNumber} completed! Final invoice generated with overtime and fuel deductions.`);
      setReturnRental(null);
      fetchRentals();
    } catch (err: any) {
      setError(err.message || 'Failed to process equipment return.');
    } finally {
      setIsSubmittingReturn(false);
    }
  };

  const bookingOptions = approvedBookings.map((b) => ({
    label: `${b.bookingNumber} (${b.equipment?.name || 'Equipment'} • ${formatDate(b.startDate)})`,
    value: b.id,
  }));

  const conditionOptions = [
    { label: 'Good (Normal operational wear)', value: 'GOOD' },
    { label: 'Excellent (Clean, like new)', value: 'EXCELLENT' },
    { label: 'Fair (Requires wash/detailing)', value: 'FAIR' },
    { label: 'Damaged (Requires repair)', value: 'DAMAGED' },
  ];

  return (
    <div className="space-y-6 text-left">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Yard Operations & Active Contracts</h2>
          <p className="text-xs text-slate-500 mt-1">
            Dispatch equipment, verify hour meters & fuel tanks, and check-in returned fleet
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsHandoverOpen(true)}
            disabled={approvedBookings.length === 0}
            icon={<ClipboardCheck className="w-4 h-4" />}
          >
            Dispatch Machine ({approvedBookings.length} Ready)
          </Button>
        </div>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {/* Active Rentals Table */}
      <Table isLoading={isLoading} isEmpty={rentals.length === 0} emptyMessage="No active rental dispatches currently on site.">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Contract Ref</TableHeaderCell>
            <TableHeaderCell>Asset / Machine</TableHeaderCell>
            <TableHeaderCell>Dispatch Specs</TableHeaderCell>
            <TableHeaderCell>Expected Return</TableHeaderCell>
            <TableHeaderCell>Contract Status</TableHeaderCell>
            <TableHeaderCell className="text-right">Actions</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rentals.map((r) => {
            const isActive = r.status === 'ACTIVE' || r.status === 'IN_PROGRESS';
            return (
              <TableRow key={r.id}>
                <TableCell>
                  <span className="font-mono text-xs font-bold text-slate-900 block">{r.rentalNumber}</span>
                  <span className="text-[10px] text-slate-400">Out: {formatDate(r.handoverDate)}</span>
                </TableCell>
                <TableCell>
                  <span className="text-xs font-semibold text-slate-800 block">{r.equipment?.name || 'Heavy Equipment'}</span>
                  <span className="font-mono text-[10px] text-slate-400">VIN: {r.equipment?.serialNumber || '—'}</span>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-3 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Gauge className="w-3.5 h-3.5 text-amber-500" />
                      {formatMeterHours(r.startingMeterHours)}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Fuel className="w-3.5 h-3.5 text-sky-500" />
                      {formatFuel(r.startingFuelPercent)}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <span className="text-xs font-medium text-slate-700 block">
                    {formatDate(r.expectedReturnDate)}
                  </span>
                  {r.actualReturnDate && (
                    <span className="text-[10px] text-emerald-600 block">
                      Returned: {formatDate(r.actualReturnDate)}
                    </span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge status={r.status} />
                </TableCell>
                <TableCell className="text-right">
                  {isActive ? (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        setReturnRental(r);
                        setEndMeter((parseFloat(r.startingMeterHours.toString()) + 30).toString());
                      }}
                      icon={<RotateCcw className="w-3.5 h-3.5" />}
                    >
                      Process Return
                    </Button>
                  ) : (
                    <span className="text-xs text-slate-400 italic">Closed & Invoiced</span>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {/* Handover Modal */}
      <Modal
        isOpen={isHandoverOpen}
        onClose={() => setIsHandoverOpen(false)}
        title="Yard Handover Checklist & Dispatch"
        description="Verify machinery physical condition, start hour meter, and fuel levels prior to site release"
      >
        <form onSubmit={handleHandoverSubmit} className="space-y-4">
          <Select
            label="Approved Booking Reference"
            options={bookingOptions}
            value={selectedBookingId}
            onChange={(e) => setSelectedBookingId(e.target.value)}
            required
          />

          <div className="grid grid-cols-2 gap-3">
            <Input
              type="number"
              step="0.1"
              label="Starting Hour Meter"
              placeholder="250.0"
              required
              value={startMeter}
              onChange={(e) => setStartMeter(e.target.value)}
              helperText="Exact engine meter on clock"
            />
            <Input
              type="number"
              min="0"
              max="100"
              label="Starting Fuel Level (%)"
              placeholder="100"
              required
              value={startFuel}
              onChange={(e) => setStartFuel(e.target.value)}
              helperText="Full tank expected (100%)"
            />
          </div>

          <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs space-y-1.5">
            <p className="font-semibold text-slate-800">Pre-Dispatch Inspection Checklist:</p>
            <div className="grid grid-cols-2 gap-1.5 text-slate-600">
              <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Hydraulics & Hoses</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Tracks / Tires Wear</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Engine Fluids & Coolant</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Beacon & Horn Tested</span>
            </div>
          </div>

          <Input
            label="Digital Handover Sign-off"
            placeholder="Operator name / signature"
            required
            value={signature}
            onChange={(e) => setSignature(e.target.value)}
            leftIcon={<FileSignature className="w-4 h-4" />}
          />

          <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setIsHandoverOpen(false)} disabled={isSubmittingHandover}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isLoading={isSubmittingHandover}>
              Confirm Handover & Release Asset
            </Button>
          </div>
        </form>
      </Modal>

      {/* Return Modal */}
      <Modal
        isOpen={!!returnRental}
        onClose={() => setReturnRental(null)}
        title="Check-in Machine & Process Yard Return"
        description="Inspect return condition, calculate overtime or missing fuel penalties, and trigger invoice"
      >
        {returnRental && (
          <form onSubmit={handleReturnSubmit} className="space-y-4">
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs">
              <p className="font-bold text-slate-900">{returnRental.equipment?.name || 'Heavy Equipment'}</p>
              <div className="flex justify-between text-slate-500 mt-1">
                <span>Dispatched at: {formatMeterHours(returnRental.startingMeterHours)}</span>
                <span>Fuel Out: {formatFuel(returnRental.startingFuelPercent)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Input
                type="number"
                step="0.1"
                label="Return Hour Meter"
                placeholder="280.0"
                required
                value={endMeter}
                onChange={(e) => setEndMeter(e.target.value)}
                helperText="Must be >= starting meter"
              />
              <Input
                type="number"
                min="0"
                max="100"
                label="Return Fuel (%)"
                placeholder="85"
                required
                value={endFuel}
                onChange={(e) => setEndFuel(e.target.value)}
                helperText="Penalty assessed if < start fuel"
              />
            </div>

            <Select
              label="Machine Condition on Inspection"
              options={conditionOptions}
              value={condition}
              onChange={(e) => setCondition(e.target.value as any)}
            />

            <Input
              label="Damage / Operational Incident Notes (Optional)"
              placeholder="e.g. Scratched bucket tooth, hydraulic hose leak"
              value={damageNotes}
              onChange={(e) => setDamageNotes(e.target.value)}
            />

            <Input
              type="number"
              step="100"
              label="Additional Damage / Repair Fee (₹)"
              placeholder="0"
              value={damageFeeRupees}
              onChange={(e) => setDamageFeeRupees(e.target.value)}
              helperText="Added as a separate line item to the customer invoice"
            />

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
              <Button type="button" variant="outline" onClick={() => setReturnRental(null)} disabled={isSubmittingReturn}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSubmittingReturn}>
                Accept Return & Generate Invoice
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
