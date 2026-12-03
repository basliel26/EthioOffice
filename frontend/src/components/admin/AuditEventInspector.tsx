import React from 'react';
import {
  X,
  Info,
  ShieldCheck,
  AlertTriangle,
  User as UserIcon,
  Globe,
  Monitor,
  Hash,
  Clock,
  Layers,
} from 'lucide-react';
import type { AuditLogItem, AuditDashboardSummary } from '../../api/types';

interface AuditEventInspectorProps {
  event: AuditLogItem | null;
  summary: AuditDashboardSummary | null;
  isOpen: boolean;
  onClose: () => void;
  onQuickFilter: (filter: 'ALL' | 'CRITICAL' | 'FAILED' | 'LETTER') => void;
}

export const AuditEventInspector: React.FC<AuditEventInspectorProps> = ({
  event,
  summary,
  isOpen,
  onClose,
  onQuickFilter,
}) => {
  if (!isOpen) return null;

  const formatTimestamp = (iso: string) => {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    return dt.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const renderStatusPill = (status: string) => {
    const dotClass =
      status === 'SUCCESS'
        ? 'bg-emerald-600'
        : status === 'DENIED'
        ? 'bg-amber-500'
        : 'bg-red-600';
    const textClass = status === 'FAILED' ? 'text-red-700 border-red-200 bg-red-50/50' : 'text-slate-700 border-slate-200 bg-white';

    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[13px] font-medium ${textClass}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
        <span>{status}</span>
      </span>
    );
  };

  const renderSeverityPill = (severity: string) => {
    const dotClass =
      severity === 'CRITICAL'
        ? 'bg-red-600'
        : severity === 'WARNING'
        ? 'bg-amber-500'
        : 'bg-slate-400';

    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-slate-200 bg-white text-[13px] font-medium text-slate-700">
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
        <span>{severity}</span>
      </span>
    );
  };

  return (
    <aside
      aria-label="Audit event inspector"
      className="w-full lg:w-96 shrink-0 bg-white border border-slate-200/90 rounded-2xl shadow-sm flex flex-col font-sans overflow-hidden"
    >
      {/* Top Header Bar */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/50">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-blue-600" />
          <h3 className="text-[13px] font-semibold text-slate-800 tracking-wide uppercase">
            Event Inspector
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Close inspector panel"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 max-h-[calc(100vh-14rem)]">
        {!event ? (
          <div className="py-4 space-y-5">
            <div className="text-center space-y-2.5 pt-2">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-slate-900">Ledger Overview</h4>
                <p className="text-[13px] text-slate-500 leading-relaxed">
                  Select any audit log entry to inspect actor telemetry, sanitized details, and cryptographic SHA-256 chain hashes.
                </p>
              </div>
            </div>

            {summary && (
              <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl bg-white overflow-hidden text-sm">
                <button
                  type="button"
                  onClick={() => onQuickFilter('ALL')}
                  className="w-full flex items-center justify-between p-3 hover:bg-slate-50 transition-colors text-left"
                >
                  <span className="text-slate-600">Total Recorded Events</span>
                  <span className="font-semibold text-slate-900">{summary.total_events}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onQuickFilter('CRITICAL')}
                  className="w-full flex items-center justify-between p-3 hover:bg-slate-50 transition-colors text-left"
                >
                  <span className="text-slate-600">Critical Severity</span>
                  <span
                    className={`font-semibold ${
                      summary.critical_events > 0 ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    {summary.critical_events}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onQuickFilter('FAILED')}
                  className="w-full flex items-center justify-between p-3 hover:bg-slate-50 transition-colors text-left"
                >
                  <span className="text-slate-600">Failed / Denied Attempts</span>
                  <span
                    className={`font-semibold ${
                      summary.failed_events > 0 ? 'text-amber-700' : 'text-slate-900'
                    }`}
                  >
                    {summary.failed_events}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onQuickFilter('LETTER')}
                  className="w-full flex items-center justify-between p-3 hover:bg-slate-50 transition-colors text-left"
                >
                  <span className="text-slate-600">Letter Registry Events</span>
                  <span className="font-semibold text-slate-900">
                    {summary.action_category_breakdown?.LETTER ?? 0}
                  </span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Summary Header Card */}
            <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[13px] font-medium text-slate-500">
                  #{event.id}
                </span>
                {renderStatusPill(event.status)}
              </div>
              <h4 className="text-sm font-semibold text-slate-900 break-words leading-snug">
                {event.target_name || event.action}
              </h4>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-xs font-mono text-slate-700">
                  {event.action}
                </span>
                {renderSeverityPill(event.severity)}
              </div>
            </div>

            {/* Event Metadata */}
            <div className="space-y-2">
              <h5 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Actor &amp; Telemetry
              </h5>
              <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl bg-white overflow-hidden text-[13px]">
                <div className="p-3 space-y-0.5">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                    Actor
                  </span>
                  <span className="font-medium text-slate-900 block">
                    {event.user_name || 'System / Unauthenticated'}
                  </span>
                  {event.user_email && (
                    <span className="text-slate-500 block">{event.user_email}</span>
                  )}
                </div>

                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-slate-400" />
                    Target Type
                  </span>
                  <span className="font-medium text-slate-800">{event.target_type}</span>
                </div>

                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Globe className="w-3.5 h-3.5 text-slate-400" />
                    IP Address
                  </span>
                  <span className="font-mono text-slate-800">
                    {event.ip_address || 'Internal'}
                  </span>
                </div>

                {event.user_agent && (
                  <div className="p-3 space-y-0.5">
                    <span className="text-slate-500 flex items-center gap-1.5">
                      <Monitor className="w-3.5 h-3.5 text-slate-400" />
                      User Agent
                    </span>
                    <span className="text-slate-700 break-all block">{event.user_agent}</span>
                  </div>
                )}

                <div className="p-3 space-y-0.5">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-slate-400" />
                    Timestamp
                  </span>
                  <span className="font-medium text-slate-900 block">
                    {formatTimestamp(event.created_at)}
                  </span>
                  {event.ec_created_at && (
                    <span className="text-slate-500 block">{event.ec_created_at}</span>
                  )}
                </div>
              </div>
            </div>

            {/* Cryptographic Hash Chain Proof */}
            <div className="space-y-2">
              <h5 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Cryptographic Chain Proof
              </h5>
              <div className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-2.5 text-[13px]">
                <div>
                  <span className="text-slate-500 flex items-center gap-1.5 mb-0.5">
                    <Hash className="w-3.5 h-3.5 text-slate-400" />
                    Entry SHA-256 Hash
                  </span>
                  <code className="block font-mono text-xs text-slate-800 break-all bg-white p-2 rounded-lg border border-slate-200/80">
                    {event.entry_hash || 'Not sealed'}
                  </code>
                </div>
                <div>
                  <span className="text-slate-500 block mb-0.5">Previous Block Hash</span>
                  <code className="block font-mono text-xs text-slate-600 break-all bg-white p-2 rounded-lg border border-slate-200/80">
                    {event.prev_hash || 'N/A'}
                  </code>
                </div>
              </div>
            </div>

            {/* Details Payload */}
            {event.details && Object.keys(event.details).length > 0 && (
              <div className="space-y-2">
                <h5 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  Sanitized Event Details
                </h5>
                <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl bg-white overflow-hidden text-[13px]">
                  {Object.entries(event.details).map(([key, val]) => (
                    <div key={key} className="p-3 space-y-0.5">
                      <span className="text-slate-500 font-medium block">{key}</span>
                      <span className="text-slate-800 font-mono text-xs break-all block">
                        {typeof val === 'object' ? JSON.stringify(val) : String(val)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {event.severity === 'CRITICAL' && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 flex items-start gap-2 text-[13px] text-red-800">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                <span>
                  Flagged as high-severity compliance event requiring administrator oversight.
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
