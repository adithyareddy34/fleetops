import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/app/auth/AuthContext';
import { api, ApiClientError } from '@/app/api/client';
import { formatCurrency, formatDate } from '@/lib/formatters';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Badge } from '@/components/ui/Badge';
import { Alert } from '@/components/ui/Alert';
import { Modal } from '@/components/ui/Modal';
import { Table, TableHead, TableBody, TableRow, TableHeaderCell, TableCell } from '@/components/ui/Table';
import { CreditCard, FileText } from 'lucide-react';

export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number | string;
  unitPricePaise: number;
  totalPricePaise: number;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  rentalId?: string;
  customerId: string;
  subtotalPaise: number;
  taxAmountPaise: number;
  totalAmountPaise: number;
  amountPaidPaise: number;
  balancePaise: number;
  dueDate: string;
  status: string;
  createdAt: string;
  customer?: {
    name: string;
    email: string;
  };
  items?: InvoiceItem[];
}

export function BillingPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const isStaff = user?.role === 'STAFF';
  const canRecordPayment = isAdmin || isStaff;

  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // View Details Modal
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);

  // Record Payment Modal
  const [paymentInvoice, setPaymentInvoice] = useState<InvoiceRecord | null>(null);
  const [paymentAmountRupees, setPaymentAmountRupees] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'BANK_TRANSFER' | 'UPI' | 'CARD' | 'CHEQUE' | 'CASH'>('BANK_TRANSFER');
  const [referenceId, setReferenceId] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('Full settlement of balance');
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const normalizeInvoice = (raw: any): InvoiceRecord => {
    const inv = raw.invoice || raw;
    const totalAmountPaise = inv.totalPaise ?? inv.totalAmountPaise ?? 0;
    const paidAmountPaise = inv.paidAmountPaise ?? inv.amountPaidPaise ?? 0;
    const balancePaise = Math.max(0, totalAmountPaise - paidAmountPaise);

    return {
      ...inv,
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      totalAmountPaise,
      subtotalPaise: inv.subtotalPaise ?? 0,
      taxAmountPaise: inv.taxPaise ?? inv.taxAmountPaise ?? 0,
      amountPaidPaise: paidAmountPaise,
      balancePaise,
      dueDate: inv.dueDate,
      status: inv.paymentStatus ?? inv.status ?? 'UNPAID',
      createdAt: inv.createdAt,
      customer: raw.customer || (raw.booking ? { name: `Booking #${raw.booking.id.slice(0, 8)}`, email: '' } : undefined),
      items: inv.items,
    };
  };

  const fetchInvoices = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.get<any>('/billing/invoices');
      const rawList = Array.isArray(data) ? data : (data?.items || []);
      setInvoices(rawList.map(normalizeInvoice));
    } catch (err: any) {
      setError(err.message || 'Failed to load invoices.');
      setInvoices([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  const viewInvoiceDetails = async (invoice: InvoiceRecord) => {
    setSelectedInvoice(invoice);
    try {
      const detailed = await api.get<any>(`/billing/invoices/${invoice.id}`);
      setSelectedInvoice(normalizeInvoice(detailed));
    } catch {
      // Keep basic info
    }
  };

  const handleOpenPayment = (invoice: InvoiceRecord) => {
    setPaymentInvoice(invoice);
    setPaymentAmountRupees(((invoice.balancePaise || 0) / 100).toString());
    setReferenceId(`TXN-${Date.now().toString().slice(-6)}`);
    setPaymentError(null);
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentInvoice) return;

    setPaymentError(null);
    const amountPaise = Math.round(parseFloat(paymentAmountRupees) * 100);

    if (isNaN(amountPaise) || amountPaise <= 0) {
      setPaymentError('Please enter a valid payment amount.');
      return;
    }

    if (amountPaise > paymentInvoice.balancePaise) {
      setPaymentError(`Payment amount cannot exceed outstanding balance of ${formatCurrency(paymentInvoice.balancePaise)}.`);
      return;
    }

    setIsSubmittingPayment(true);
    try {
      await api.post(`/billing/invoices/${paymentInvoice.id}/payments`, {
        amountPaise,
        paymentMethod,
        referenceId: referenceId.trim(),
        notes: paymentNotes.trim() || undefined,
      });

      setSuccess(`Payment of ${formatCurrency(amountPaise)} successfully recorded against ${paymentInvoice.invoiceNumber}!`);
      setPaymentInvoice(null);
      fetchInvoices();
    } catch (err: any) {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        setPaymentError('Idempotency Conflict: A payment with this Transaction Reference ID has already been recorded.');
      } else {
        setPaymentError(err.message || 'Failed to record payment.');
      }
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  const paymentMethodOptions = [
    { label: 'Bank Wire / RTGS / NEFT', value: 'BANK_TRANSFER' },
    { label: 'UPI / Immediate Payment', value: 'UPI' },
    { label: 'Corporate Card / Credit Card', value: 'CARD' },
    { label: 'Bank Cheque', value: 'CHEQUE' },
    { label: 'Cash (Yard Settlement)', value: 'CASH' },
  ];

  return (
    <div className="space-y-6 text-left">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Billing, Invoices & Payment Ledger</h2>
          <p className="text-xs text-slate-500 mt-1">
            Itemized tax invoicing, Net-15 terms, and deterministic integer paise accounting
          </p>
        </div>
      </div>

      {error && <Alert variant="error">{error}</Alert>}
      {success && <Alert variant="success">{success}</Alert>}

      {/* Invoices Table */}
      <Table isLoading={isLoading} isEmpty={invoices.length === 0} emptyMessage="No invoices generated yet.">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Invoice Number</TableHeaderCell>
            <TableHeaderCell>Issued Date</TableHeaderCell>
            <TableHeaderCell>Due Date (Net-15)</TableHeaderCell>
            <TableHeaderCell>Total Tariff</TableHeaderCell>
            <TableHeaderCell>Amount Due</TableHeaderCell>
            <TableHeaderCell>Status</TableHeaderCell>
            <TableHeaderCell className="text-right">Actions</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {invoices.map((inv) => (
            <TableRow key={inv.id}>
              <TableCell>
                <span className="font-mono text-xs font-bold text-slate-900 block">{inv.invoiceNumber}</span>
                <span className="text-[10px] text-slate-400">Customer: {inv.customer?.name || 'Client'}</span>
              </TableCell>
              <TableCell>
                <span className="text-xs text-slate-600">{formatDate(inv.createdAt)}</span>
              </TableCell>
              <TableCell>
                <span className="text-xs font-medium text-slate-700">{formatDate(inv.dueDate)}</span>
              </TableCell>
              <TableCell>
                <span className="font-semibold text-slate-900">{formatCurrency(inv.totalAmountPaise)}</span>
                <span className="text-[10px] text-slate-400 block">GST: {formatCurrency(inv.taxAmountPaise)}</span>
              </TableCell>
              <TableCell>
                <span className={`text-xs font-bold ${inv.balancePaise > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
                  {formatCurrency(inv.balancePaise)}
                </span>
                {inv.amountPaidPaise > 0 && (
                  <span className="text-[10px] text-slate-400 block">Paid: {formatCurrency(inv.amountPaidPaise)}</span>
                )}
              </TableCell>
              <TableCell>
                <Badge status={inv.status} />
              </TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => viewInvoiceDetails(inv)}
                    icon={<FileText className="w-3.5 h-3.5" />}
                  >
                    View
                  </Button>

                  {canRecordPayment && inv.status !== 'PAID' && (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => handleOpenPayment(inv)}
                      icon={<CreditCard className="w-3.5 h-3.5" />}
                    >
                      Pay
                    </Button>
                  )}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {/* Invoice Details Modal */}
      <Modal
        isOpen={!!selectedInvoice}
        onClose={() => setSelectedInvoice(null)}
        title={selectedInvoice?.invoiceNumber || 'Invoice Details'}
        description={`Issued on ${formatDate(selectedInvoice?.createdAt)} • Payment Due: ${formatDate(selectedInvoice?.dueDate)}`}
        maxWidth="lg"
      >
        {selectedInvoice && (
          <div className="space-y-5">
            {/* Invoice Header Details */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs grid grid-cols-2 gap-4">
              <div>
                <p className="font-bold text-slate-900">Billed To:</p>
                <p className="text-slate-700 mt-0.5">{selectedInvoice.customer?.name || 'Valued Client'}</p>
                <p className="text-slate-500">{selectedInvoice.customer?.email}</p>
              </div>
              <div className="text-right">
                <p className="font-bold text-slate-900">Payment Status:</p>
                <div className="mt-1 flex justify-end">
                  <Badge status={selectedInvoice.status} />
                </div>
              </div>
            </div>

            {/* Line Items Table */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Itemized Rental Ledger Breakdown
              </h4>
              <div className="border border-slate-200 rounded-lg overflow-hidden text-xs">
                <table className="w-full text-left">
                  <thead className="bg-slate-100 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="p-2.5">Item Description</th>
                      <th className="p-2.5 text-right">Quantity</th>
                      <th className="p-2.5 text-right">Unit Price</th>
                      <th className="p-2.5 text-right">Total Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(selectedInvoice.items && selectedInvoice.items.length > 0) ? (
                      selectedInvoice.items.map((item) => (
                        <tr key={item.id}>
                          <td className="p-2.5 text-slate-800 font-medium">{item.description}</td>
                          <td className="p-2.5 text-right text-slate-600">{item.quantity}</td>
                          <td className="p-2.5 text-right text-slate-600">{formatCurrency(item.unitPricePaise)}</td>
                          <td className="p-2.5 text-right text-slate-900 font-semibold">{formatCurrency(item.totalPricePaise)}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td className="p-2.5 text-slate-800 font-medium">Standard Equipment Shift Rental</td>
                        <td className="p-2.5 text-right text-slate-600">1</td>
                        <td className="p-2.5 text-right text-slate-600">{formatCurrency(selectedInvoice.subtotalPaise)}</td>
                        <td className="p-2.5 text-right text-slate-900 font-semibold">{formatCurrency(selectedInvoice.subtotalPaise)}</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Subtotal and Tax Calculations */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal (Net Charges):</span>
                <span>{formatCurrency(selectedInvoice.subtotalPaise)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Integrated GST (18.00%):</span>
                <span>{formatCurrency(selectedInvoice.taxAmountPaise)}</span>
              </div>
              <div className="flex justify-between text-slate-900 font-bold pt-2 border-t border-slate-200 text-sm">
                <span>Total Invoice Value:</span>
                <span>{formatCurrency(selectedInvoice.totalAmountPaise)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 font-medium">
                <span>Amount Paid:</span>
                <span>{formatCurrency(selectedInvoice.amountPaidPaise)}</span>
              </div>
              <div className="flex justify-between text-amber-700 font-bold text-sm pt-1 border-t border-slate-200">
                <span>Balance Remaining Due:</span>
                <span>{formatCurrency(selectedInvoice.balancePaise)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
              <Button variant="outline" onClick={() => setSelectedInvoice(null)}>
                Close Invoice
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        isOpen={!!paymentInvoice}
        onClose={() => setPaymentInvoice(null)}
        title="Record Customer Settlement"
        description={`Record credit for ${paymentInvoice?.invoiceNumber}`}
      >
        {paymentInvoice && (
          <form onSubmit={handlePaymentSubmit} className="space-y-4">
            {paymentError && <Alert variant="error">{paymentError}</Alert>}

            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs flex justify-between">
              <span className="text-slate-600">Total Outstanding Balance:</span>
              <span className="font-bold text-amber-600">{formatCurrency(paymentInvoice.balancePaise)}</span>
            </div>

            <Input
              type="number"
              step="1"
              label="Settlement Amount (₹)"
              placeholder="10000"
              required
              value={paymentAmountRupees}
              onChange={(e) => setPaymentAmountRupees(e.target.value)}
              helperText="Entered in Rupees; stored deterministically as integer paise"
            />

            <Select
              label="Settlement Channel"
              options={paymentMethodOptions}
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as any)}
            />

            <Input
              label="Bank Transaction Reference / UTR Number"
              placeholder="e.g. UTR-9821876321"
              required
              value={referenceId}
              onChange={(e) => setReferenceId(e.target.value)}
              helperText="Enforced unique by API idempotency controls"
            />

            <Input
              label="Notes"
              placeholder="Payment remarks"
              value={paymentNotes}
              onChange={(e) => setPaymentNotes(e.target.value)}
            />

            <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
              <Button type="button" variant="outline" onClick={() => setPaymentInvoice(null)} disabled={isSubmittingPayment}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" isLoading={isSubmittingPayment}>
                Record Payment
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
