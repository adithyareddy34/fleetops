import { useState, useEffect, useCallback } from 'react';
import { api } from '@/app/api/client';
import { formatCurrency } from '@/lib/formatters';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/Card';
import {
  TrendingUp,
  Truck,
  CalendarCheck,
  Wrench,
  DollarSign,
  ArrowUpRight,
  Activity,
} from 'lucide-react';

export interface DashboardMetrics {
  totalEquipment: number;
  availableEquipment: number;
  rentedEquipment: number;
  maintenanceEquipment: number;
  utilizationRate: number;
  activeRentals: number;
  pendingBookings: number;
  overdueRentals: number;
  monthlyRevenuePaise: number;
}

interface DashboardPageProps {
  onNavigate: (path: string) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchMetrics = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.get<DashboardMetrics>('/dashboard/metrics');
      setMetrics(data);
    } catch {
      // Fallback empty metrics
      setMetrics({
        totalEquipment: 0,
        availableEquipment: 0,
        rentedEquipment: 0,
        maintenanceEquipment: 0,
        utilizationRate: 0,
        activeRentals: 0,
        pendingBookings: 0,
        overdueRentals: 0,
        monthlyRevenuePaise: 0,
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMetrics();
  }, [fetchMetrics]);

  return (
    <div className="space-y-6 text-left">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">Executive Operations Dashboard</h2>
          <p className="text-xs text-slate-500 mt-1">
            Real-time fleet utilization, operational capacity, and revenue performance
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchMetrics}>
            Refresh Metrics
          </Button>
        </div>
      </div>

      {/* Primary KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Fleet Utilization */}
        <Card hoverEffect>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Fleet Utilization</span>
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl font-black text-slate-900">
                {isLoading ? '—' : `${(metrics?.utilizationRate ?? 0).toFixed(1)}%`}
              </span>
              <div className="w-full bg-slate-100 h-1.5 rounded-full mt-2 overflow-hidden">
                <div
                  className="bg-amber-500 h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.min(100, metrics?.utilizationRate ?? 0)}%` }}
                />
              </div>
              <p className="text-[11px] text-slate-500 mt-2">Active on customer job sites</p>
            </div>
          </CardContent>
        </Card>

        {/* Monthly Revenue */}
        <Card hoverEffect>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Monthly Revenue</span>
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <DollarSign className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl font-black text-slate-900">
                {isLoading ? '—' : formatCurrency(metrics?.monthlyRevenuePaise ?? 0)}
              </span>
              <p className="text-[11px] text-emerald-600 font-medium mt-2 flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Deterministic integer paise billing</span>
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Active Rentals */}
        <Card hoverEffect>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Active Rentals</span>
              <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                <Activity className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl font-black text-slate-900">
                {isLoading ? '—' : metrics?.activeRentals ?? 0}
              </span>
              <p className="text-[11px] text-slate-500 mt-2">Dispatched under active contracts</p>
            </div>
          </CardContent>
        </Card>

        {/* Pending Approvals */}
        <Card hoverEffect>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Pending Approvals</span>
              <div className="w-8 h-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
                <CalendarCheck className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-3">
              <span className="text-2xl font-black text-slate-900">
                {isLoading ? '—' : metrics?.pendingBookings ?? 0}
              </span>
              <p className="text-[11px] text-slate-500 mt-2">Awaiting GiST temporal lock verification</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Fleet Inventory Distribution Status */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Machinery Status Breakdown */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Fleet Operational Allocation Status</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-2">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 text-center">
                <p className="text-2xl font-black text-slate-900">{metrics?.totalEquipment ?? 0}</p>
                <p className="text-xs text-slate-500 font-semibold uppercase tracking-wider mt-1">Total Assets</p>
              </div>
              <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-100 text-center">
                <p className="text-2xl font-black text-emerald-700">{metrics?.availableEquipment ?? 0}</p>
                <p className="text-xs text-emerald-800 font-semibold uppercase tracking-wider mt-1">Available Ready</p>
              </div>
              <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 text-center">
                <p className="text-2xl font-black text-blue-700">{metrics?.rentedEquipment ?? 0}</p>
                <p className="text-xs text-blue-800 font-semibold uppercase tracking-wider mt-1">On Hire / Rented</p>
              </div>
              <div className="bg-rose-50 p-4 rounded-xl border border-rose-100 text-center">
                <p className="text-2xl font-black text-rose-700">{metrics?.maintenanceEquipment ?? 0}</p>
                <p className="text-xs text-rose-800 font-semibold uppercase tracking-wider mt-1">Under Service</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Quick Operations Launchpad */}
        <Card>
          <CardHeader>
            <CardTitle>Operations Shortcuts</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <button
              onClick={() => onNavigate('/bookings')}
              className="w-full p-3 rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50/50 flex items-center justify-between text-xs font-semibold text-slate-800 transition-colors"
            >
              <div className="flex items-center gap-2">
                <CalendarCheck className="w-4 h-4 text-amber-500" />
                <span>Review Pending Booking Requests</span>
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-400" />
            </button>

            <button
              onClick={() => onNavigate('/rentals')}
              className="w-full p-3 rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50/50 flex items-center justify-between text-xs font-semibold text-slate-800 transition-colors"
            >
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-sky-500" />
                <span>Dispatch / Handover Yard Equipment</span>
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-400" />
            </button>

            <button
              onClick={() => onNavigate('/maintenance')}
              className="w-full p-3 rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50/50 flex items-center justify-between text-xs font-semibold text-slate-800 transition-colors"
            >
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-rose-500" />
                <span>Schedule Preventative Maintenance</span>
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-400" />
            </button>

            <button
              onClick={() => onNavigate('/billing')}
              className="w-full p-3 rounded-lg border border-slate-200 hover:border-amber-400 hover:bg-amber-50/50 flex items-center justify-between text-xs font-semibold text-slate-800 transition-colors"
            >
              <div className="flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-500" />
                <span>Check Outstanding Invoices & Pay Ledger</span>
              </div>
              <ArrowUpRight className="w-4 h-4 text-slate-400" />
            </button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
