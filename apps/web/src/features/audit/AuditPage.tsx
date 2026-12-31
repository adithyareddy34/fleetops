import { useState, useEffect, useCallback } from 'react';
import { api } from '@/app/api/client';
import { formatDateTime } from '@/lib/formatters';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Table, TableHead, TableBody, TableRow, TableHeaderCell, TableCell } from '@/components/ui/Table';
import { ShieldCheck, Search, RefreshCw, Eye } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';

export interface AuditLogItem {
  id: string;
  userId?: string;
  action: string;
  entity: string;
  entityId: string;
  changes?: Record<string, any>;
  ipAddress?: string;
  createdAt: string;
}

export function AuditPage() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await api.get<any>('/audit');
      const list = Array.isArray(data) ? data : (data?.items || []);
      setLogs(list);
    } catch {
      setLogs([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const filteredLogs = logs.filter((l) => {
    if (!search) return true;
    const term = search.toLowerCase();
    return (
      l.action.toLowerCase().includes(term) ||
      l.entity.toLowerCase().includes(term) ||
      l.entityId.toLowerCase().includes(term)
    );
  });

  return (
    <div className="space-y-6 text-left">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200/80 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-500" />
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">Compliance & Audit Trail</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Immutable, append-only security logs recording all tenant mutations and approvals
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchLogs} icon={<RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />}>
            Refresh Logs
          </Button>
        </div>
      </div>

      {/* Search Input */}
      <div className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-xs max-w-md">
        <Input
          placeholder="Filter by action or entity (e.g. BOOKING, APPROVE)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftIcon={<Search className="w-4 h-4" />}
        />
      </div>

      {/* Audit Log Table */}
      <Table isLoading={isLoading} isEmpty={filteredLogs.length === 0} emptyMessage="No audit records found.">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Timestamp</TableHeaderCell>
            <TableHeaderCell>Action Performed</TableHeaderCell>
            <TableHeaderCell>Entity Type</TableHeaderCell>
            <TableHeaderCell>Entity Identifier</TableHeaderCell>
            <TableHeaderCell>Network Origin</TableHeaderCell>
            <TableHeaderCell className="text-right">Payload</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {filteredLogs.map((log) => (
            <TableRow key={log.id}>
              <TableCell>
                <span className="text-xs font-mono text-slate-700">{formatDateTime(log.createdAt)}</span>
              </TableCell>
              <TableCell>
                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-mono font-semibold bg-slate-100 text-slate-800">
                  {log.action}
                </span>
              </TableCell>
              <TableCell>
                <span className="text-xs font-semibold text-slate-800">{log.entity}</span>
              </TableCell>
              <TableCell>
                <span className="text-xs font-mono text-slate-500 truncate max-w-[120px] block" title={log.entityId}>
                  {log.entityId.slice(0, 12)}...
                </span>
              </TableCell>
              <TableCell>
                <span className="text-xs font-mono text-slate-500">{log.ipAddress || '127.0.0.1'}</span>
              </TableCell>
              <TableCell className="text-right">
                {log.changes ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setSelectedLog(log)}
                    icon={<Eye className="w-3.5 h-3.5" />}
                  >
                    Details
                  </Button>
                ) : (
                  <span className="text-xs text-slate-400 italic">None</span>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {/* JSON Payload Inspection Modal */}
      <Modal
        isOpen={!!selectedLog}
        onClose={() => setSelectedLog(null)}
        title="Audit Event Data"
        description={`Event ID: ${selectedLog?.id} • Action: ${selectedLog?.action}`}
      >
        {selectedLog && (
          <div className="space-y-4">
            <div className="bg-slate-900 text-slate-100 p-4 rounded-xl text-xs font-mono overflow-x-auto max-h-80">
              <pre>{JSON.stringify(selectedLog.changes, null, 2)}</pre>
            </div>
            <div className="flex justify-end pt-3 border-t border-slate-100">
              <Button variant="outline" onClick={() => setSelectedLog(null)}>
                Close Viewer
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
