import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  FileCheck,
  Download,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
  Activity,
  Search,
  Filter,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Info,
  AlertTriangle,
  Server,
  HardDrive,
  Database,
  Cpu,
  Clock,
  FileSpreadsheet,
} from 'lucide-react';
import { auditApi } from '../../api/client';
import type {
  AuditLogItem,
  AuditLedgerVerification,
  AuditDashboardSummary,
  SystemHealthResponse,
  AuditActionItem,
} from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { AuditEventInspector } from '../../components/admin/AuditEventInspector';

type AuditTab = 'ledger' | 'security' | 'health';
const PAGE_SIZE = 50;

function formatUptime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const days = Math.floor(s / 86400);
  const hrs = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m ${s % 60}s`;
}

export const AdminAuditPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AuditTab>('ledger');

  // Ledger state
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [pageOffset, setPageOffset] = useState(0);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);

  // Filters
  const [targetTypeFilter, setTargetTypeFilter] = useState('ALL');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [actionFilter, setActionFilter] = useState('ALL');
  const [ipFilter, setIpFilter] = useState('');
  const [dateFromFilter, setDateFromFilter] = useState('');
  const [dateToFilter, setDateToFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Dropdown popover & inspector state
  const [openFilterMenu, setOpenFilterMenu] = useState<'target' | 'severity' | 'more' | null>(null);
  const filterBarRef = useRef<HTMLDivElement>(null);
  const [selectedEvent, setSelectedEvent] = useState<AuditLogItem | null>(null);
  const [isInspectorOpen, setIsInspectorOpen] = useState(true);

  // Dashboard, Verification, Health & Actions catalog
  const [verification, setVerification] = useState<AuditLedgerVerification | null>(null);
  const [summary, setSummary] = useState<AuditDashboardSummary | null>(null);
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [actionsCatalog, setActionsCatalog] = useState<AuditActionItem[]>([]);

  const [isVerifying, setIsVerifying] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingCsv, setIsExportingCsv] = useState(false);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (filterBarRef.current && !filterBarRef.current.contains(e.target as Node)) {
        setOpenFilterMenu(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenFilterMenu(null);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const fetchOverviewData = useCallback(async () => {
    try {
      const [verRes, sumRes, hlthRes, actsRes] = await Promise.all([
        auditApi.verifyLedger(),
        auditApi.getSummary(),
        auditApi.getSystemHealth(),
        auditApi.getActions().catch(() => [] as AuditActionItem[]),
      ]);
      setVerification(verRes);
      setSummary(sumRes);
      setHealth(hlthRes);
      setActionsCatalog(actsRes);
    } catch {
      // ignore non-fatal errors
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    setIsLoadingLogs(true);
    try {
      const res = await auditApi.listLogs({
        target_type: targetTypeFilter === 'ALL' ? undefined : targetTypeFilter,
        severity: severityFilter === 'ALL' ? undefined : severityFilter,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        action: actionFilter === 'ALL' ? undefined : actionFilter,
        ip_address: ipFilter.trim() || undefined,
        date_from: dateFromFilter || undefined,
        date_to: dateToFilter || undefined,
        search: searchQuery.trim() || undefined,
        limit: PAGE_SIZE,
        offset: pageOffset,
      });
      setLogs(res.items);
      setTotalCount(res.total);
    } catch {
      // ignore
    } finally {
      setIsLoadingLogs(false);
    }
  }, [
    targetTypeFilter,
    severityFilter,
    statusFilter,
    actionFilter,
    ipFilter,
    dateFromFilter,
    dateToFilter,
    searchQuery,
    pageOffset,
  ]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(async () => {
      if (!cancelled) await fetchOverviewData();
    });
    return () => {
      cancelled = true;
    };
  }, [fetchOverviewData]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(async () => {
      if (!cancelled) await fetchLogs();
    });
    return () => {
      cancelled = true;
    };
  }, [fetchLogs]);

  const handleVerifyLedger = async () => {
    setIsVerifying(true);
    try {
      const [verRes, hlthRes] = await Promise.all([
        auditApi.verifyLedger(),
        auditApi.getSystemHealth(),
      ]);
      setVerification(verRes);
      setHealth(hlthRes);
    } catch {
      // ignore
    } finally {
      setIsVerifying(false);
    }
  };

  const activeFilterParams = () => ({
    target_type: targetTypeFilter === 'ALL' ? undefined : targetTypeFilter,
    severity: severityFilter === 'ALL' ? undefined : severityFilter,
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    action: actionFilter === 'ALL' ? undefined : actionFilter,
    ip_address: ipFilter.trim() || undefined,
    date_from: dateFromFilter || undefined,
    date_to: dateToFilter || undefined,
    search: searchQuery.trim() || undefined,
  });

  const handleExportExcel = async () => {
    setIsExportingExcel(true);
    try {
      await auditApi.exportExcel(activeFilterParams());
      void fetchLogs();
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleExportCsv = async () => {
    setIsExportingCsv(true);
    try {
      await auditApi.exportCsv(activeFilterParams());
      void fetchLogs();
    } finally {
      setIsExportingCsv(false);
    }
  };

  const handleResetFilters = () => {
    setTargetTypeFilter('ALL');
    setSeverityFilter('ALL');
    setStatusFilter('ALL');
    setActionFilter('ALL');
    setIpFilter('');
    setDateFromFilter('');
    setDateToFilter('');
    setSearchQuery('');
    setPageOffset(0);
  };

  const moreFiltersActiveCount =
    (actionFilter !== 'ALL' ? 1 : 0) +
    (statusFilter !== 'ALL' ? 1 : 0) +
    (ipFilter.trim() ? 1 : 0) +
    (dateFromFilter ? 1 : 0) +
    (dateToFilter ? 1 : 0);

  const isFiltered =
    targetTypeFilter !== 'ALL' ||
    severityFilter !== 'ALL' ||
    moreFiltersActiveCount > 0 ||
    searchQuery.trim().length > 0;

  const renderEventStatus = (log: AuditLogItem) => {
    const isError = log.status === 'FAILED' || log.severity === 'CRITICAL';
    const isWarn = log.status === 'DENIED' || log.severity === 'WARNING';
    const dotClass = isError ? 'bg-red-600' : isWarn ? 'bg-amber-500' : 'bg-emerald-600';
    const boxClass = isError
      ? 'bg-red-50/50 border-red-200 text-red-700'
      : 'bg-white border-slate-200 text-slate-700';

    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[13px] font-medium whitespace-nowrap ${boxClass}`}
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
        <span>{log.status}</span>
      </span>
    );
  };

  const getTabTitle = () => {
    switch (activeTab) {
      case 'security':
        return 'Security & Anomalies';
      case 'health':
        return 'System Health & Integrity';
      case 'ledger':
      default:
        return 'Cryptographic Ledger';
    }
  };

  return (
    <div className="space-y-3 select-none font-sans">
      {/* Top Header Bar matching DrivePage / LettersPage */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-slate-200/80">
        <div className="flex items-center gap-1.5 overflow-x-auto min-w-0">
          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className="text-[13px] sm:text-[14px] md:text-[16px] lg:text-[18px] font-normal text-slate-400 hover:text-slate-700 transition-colors whitespace-nowrap cursor-pointer"
          >
            Audit &amp; Compliance
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
          <span className="text-[13px] sm:text-[14px] md:text-[16px] lg:text-[18px] font-normal text-slate-800 whitespace-nowrap">
            {getTabTitle()}
          </span>
          {verification && (
            <span
              className={`ml-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[13px] font-medium whitespace-nowrap ${
                verification.is_valid
                  ? 'bg-white border-slate-200 text-slate-700'
                  : 'bg-red-50/70 border-red-200 text-red-700'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  verification.is_valid ? 'bg-emerald-600' : 'bg-red-600'
                }`}
              />
              <span>
                {verification.is_valid
                  ? `Chain Verified (${verification.total_records_checked})`
                  : 'Integrity Alert'}
              </span>
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
          <Button
            variant="subtle"
            size="sm"
            leftIcon={<RefreshCw className={`w-4 h-4 ${isVerifying ? 'animate-spin' : ''}`} />}
            onClick={handleVerifyLedger}
            disabled={isVerifying}
          >
            Verify Integrity
          </Button>
          <Button
            variant="secondary"
            size="sm"
            isLoading={isExportingCsv}
            leftIcon={<Download className="w-4 h-4 text-slate-600" />}
            onClick={handleExportCsv}
          >
            Export CSV
          </Button>
          <Button
            variant="primary"
            size="sm"
            isLoading={isExportingExcel}
            leftIcon={<FileSpreadsheet className="w-4 h-4" />}
            onClick={handleExportExcel}
          >
            Export Excel
          </Button>
        </div>
      </div>

      {/* Section Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex p-1 rounded-xl bg-slate-100/90 border border-slate-200/70">
          {[
            { id: 'ledger' as const, label: 'Audit Ledger', icon: <FileCheck className="w-4 h-4" /> },
            {
              id: 'security' as const,
              label: `Security & Anomalies${
                summary?.recent_anomalies?.length ? ` (${summary.recent_anomalies.length})` : ''
              }`,
              icon: <ShieldAlert className="w-4 h-4" />,
            },
            {
              id: 'health' as const,
              label: 'System Health & Integrity',
              icon: <Activity className="w-4 h-4" />,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-[13px] font-medium transition-all cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* =================================================================
          TAB 1: CRYPTOGRAPHIC AUDIT LEDGER
         ================================================================= */}
      {activeTab === 'ledger' && (
        <div className="space-y-3">
          {/* Drive-Style Filter Sub-Toolbar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 px-0.5">
            <div className="flex items-center gap-2 flex-wrap" ref={filterBarRef}>
              {/* 1. Target Type Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setOpenFilterMenu((prev) => (prev === 'target' ? null : 'target'))
                  }
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-[13px] rounded-xl border transition-all cursor-pointer ${
                    targetTypeFilter !== 'ALL'
                      ? 'bg-blue-50 border-blue-300 text-blue-700 font-semibold shadow-2xs'
                      : 'bg-white border-slate-200/80 text-slate-700 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <span>{targetTypeFilter === 'ALL' ? 'Target Type' : targetTypeFilter}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {openFilterMenu === 'target' && (
                  <div className="absolute left-0 top-full mt-1.5 w-48 rounded-xl bg-white shadow-xl border border-slate-200/90 py-1.5 z-40">
                    {['ALL', 'FILE', 'FOLDER', 'SHARE', 'USER', 'LETTER', 'ORGANIZATION', 'LICENSE'].map(
                      (t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            setTargetTypeFilter(t);
                            setPageOffset(0);
                            setOpenFilterMenu(null);
                          }}
                          className="w-full flex items-center justify-between px-3 py-2 text-[13px] text-left text-slate-700 hover:bg-slate-50 transition-colors"
                        >
                          <span>{t === 'ALL' ? 'All Targets' : t}</span>
                          {targetTypeFilter === t && <Check className="w-4 h-4 text-blue-600" />}
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>

              {/* 2. Severity Dropdown */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setOpenFilterMenu((prev) => (prev === 'severity' ? null : 'severity'))
                  }
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-[13px] rounded-xl border transition-all cursor-pointer ${
                    severityFilter !== 'ALL'
                      ? 'bg-blue-50 border-blue-300 text-blue-700 font-semibold shadow-2xs'
                      : 'bg-white border-slate-200/80 text-slate-700 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <span>{severityFilter === 'ALL' ? 'Severity' : severityFilter}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {openFilterMenu === 'severity' && (
                  <div className="absolute left-0 top-full mt-1.5 w-44 rounded-xl bg-white shadow-xl border border-slate-200/90 py-1.5 z-40">
                    {[
                      { id: 'ALL', label: 'All Severities' },
                      { id: 'INFO', label: 'Info' },
                      { id: 'WARNING', label: 'Warning' },
                      { id: 'CRITICAL', label: 'Critical' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setSeverityFilter(opt.id);
                          setPageOffset(0);
                          setOpenFilterMenu(null);
                        }}
                        className="w-full flex items-center justify-between px-3 py-2 text-[13px] text-left text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        <span>{opt.label}</span>
                        {severityFilter === opt.id && <Check className="w-4 h-4 text-blue-600" />}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 3. More Filters Popover */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenFilterMenu((prev) => (prev === 'more' ? null : 'more'))}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-[13px] rounded-xl border transition-all cursor-pointer ${
                    moreFiltersActiveCount > 0
                      ? 'bg-blue-50 border-blue-300 text-blue-700 font-semibold shadow-2xs'
                      : 'bg-white border-slate-200/80 text-slate-700 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <Filter className="w-3.5 h-3.5 text-slate-500" />
                  <span>
                    Filters{moreFiltersActiveCount > 0 ? ` (${moreFiltersActiveCount})` : ''}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {openFilterMenu === 'more' && (
                  <div className="absolute left-0 top-full mt-1.5 w-72 rounded-2xl bg-white shadow-xl border border-slate-200/90 p-4 space-y-3.5 z-40">
                    <div>
                      <label className="block text-[13px] font-medium text-slate-700 mb-1">
                        Audit Action
                      </label>
                      <select
                        value={actionFilter}
                        onChange={(e) => {
                          setActionFilter(e.target.value);
                          setPageOffset(0);
                        }}
                        className="w-full rounded-xl bg-zinc-50/70 border border-zinc-200/80 px-3 py-1.5 text-sm text-zinc-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                      >
                        <option value="ALL">All Actions</option>
                        {actionsCatalog.map((a) => (
                          <option key={a.action} value={a.action}>
                            {a.action} ({a.category})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[13px] font-medium text-slate-700 mb-1">
                        Outcome Status
                      </label>
                      <select
                        value={statusFilter}
                        onChange={(e) => {
                          setStatusFilter(e.target.value);
                          setPageOffset(0);
                        }}
                        className="w-full rounded-xl bg-zinc-50/70 border border-zinc-200/80 px-3 py-1.5 text-sm text-zinc-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                      >
                        <option value="ALL">All Outcomes</option>
                        <option value="SUCCESS">Success</option>
                        <option value="FAILED">Failed</option>
                        <option value="DENIED">Denied</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[13px] font-medium text-slate-700 mb-1">
                        Client IP Address
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. 196.188"
                        value={ipFilter}
                        onChange={(e) => {
                          setIpFilter(e.target.value);
                          setPageOffset(0);
                        }}
                        className="w-full rounded-xl bg-zinc-50/70 border border-zinc-200/80 px-3 py-1.5 text-sm text-zinc-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[13px] font-medium text-slate-700 mb-1">
                          From Date
                        </label>
                        <input
                          type="date"
                          value={dateFromFilter}
                          onChange={(e) => {
                            setDateFromFilter(e.target.value);
                            setPageOffset(0);
                          }}
                          className="w-full rounded-xl bg-zinc-50/70 border border-zinc-200/80 px-2.5 py-1.5 text-xs text-zinc-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[13px] font-medium text-slate-700 mb-1">
                          To Date
                        </label>
                        <input
                          type="date"
                          value={dateToFilter}
                          onChange={(e) => {
                            setDateToFilter(e.target.value);
                            setPageOffset(0);
                          }}
                          className="w-full rounded-xl bg-zinc-50/70 border border-zinc-200/80 px-2.5 py-1.5 text-xs text-zinc-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {isFiltered && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="flex items-center gap-1 text-[13px] font-medium text-slate-500 hover:text-slate-800 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            {/* Right: Search + Count + Inspector Toggle */}
            <div className="flex items-center gap-2.5 self-end md:self-auto shrink-0">
              <div className="w-56 sm:w-64">
                <Input
                  inputSize="sm"
                  placeholder="Search target, IP, user..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPageOffset(0);
                  }}
                  leftIcon={<Search className="w-3.5 h-3.5 text-slate-400" />}
                />
              </div>

              <span className="text-[13px] text-slate-500 font-medium whitespace-nowrap hidden sm:inline">
                {totalCount} {totalCount === 1 ? 'event' : 'events'}
              </span>

              <button
                type="button"
                onClick={() => setIsInspectorOpen((prev) => !prev)}
                title={isInspectorOpen ? 'Hide Event Inspector' : 'Show Event Inspector'}
                className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                  isInspectorOpen
                    ? 'bg-blue-50 border-blue-300 text-blue-600 shadow-2xs'
                    : 'bg-white border-slate-200/80 text-slate-500 hover:text-slate-800 hover:bg-slate-50'
                }`}
              >
                <Info className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Main Workspace Split Container matching DrivePage / LettersPage */}
          <div className="flex flex-col lg:flex-row gap-4 items-start">
            <div
              onClick={(e) => {
                if (e.target === e.currentTarget) setSelectedEvent(null);
              }}
              className="flex-1 w-full min-w-0 bg-white rounded-2xl shadow-xs border border-slate-200/80 p-2 sm:p-3 min-h-[460px]"
            >
              {isLoadingLogs ? (
                <div className="py-20 text-center text-sm font-medium text-slate-400">
                  Loading cryptographic audit trail...
                </div>
              ) : logs.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 space-y-2.5">
                  <FileCheck className="w-10 h-10 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-800">No audit entries found</p>
                  <p className="text-[13px] text-slate-500">
                    Adjust your active filters or search query.
                  </p>
                </div>
              ) : (
                <div className="space-y-1">
                  {/* Column Headers */}
                  <div className="hidden md:grid md:grid-cols-12 gap-3 px-4 py-2 text-[13px] font-medium text-slate-400 border-b border-slate-100">
                    <div className="col-span-5">Event &amp; Target</div>
                    <div className="col-span-3">Actor &amp; Network</div>
                    <div className="col-span-2">Status</div>
                    <div className="col-span-2 text-right">Timestamp</div>
                  </div>

                  {logs.map((log) => {
                    const isSelected = selectedEvent?.id === log.id;
                    return (
                      <div
                        key={log.id}
                        onClick={() => {
                          setSelectedEvent(log);
                          setIsInspectorOpen(true);
                        }}
                        className={`group flex flex-col md:grid md:grid-cols-12 md:items-center gap-2 md:gap-3 p-3 sm:px-4 rounded-xl border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50/50 border-blue-500 ring-1 ring-blue-500/30'
                            : 'border-transparent hover:border-slate-200/70 hover:bg-slate-50/80'
                        }`}
                      >
                        <div className="md:col-span-5 min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-slate-900 truncate">
                              {log.target_name || log.target_type}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[13px] text-slate-500">
                            <span className="font-mono text-xs text-slate-600">{log.action}</span>
                            <span>•</span>
                            <span>{log.target_type}</span>
                            {log.entry_hash && (
                              <>
                                <span className="hidden sm:inline">•</span>
                                <span className="hidden sm:inline font-mono text-xs text-slate-400">
                                  {log.entry_hash.slice(0, 10)}...
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="md:col-span-3 min-w-0 text-[13px]">
                          <span className="font-medium text-slate-800 truncate block">
                            {log.user_name || 'System'}
                          </span>
                          <span className="text-slate-500 font-mono text-xs truncate block">
                            {log.ip_address || 'Internal'}
                          </span>
                        </div>

                        <div className="md:col-span-2 flex items-center">
                          {renderEventStatus(log)}
                        </div>

                        <div className="md:col-span-2 md:text-right text-[13px]">
                          <span className="font-medium text-slate-800 block">
                            {new Date(log.created_at).toLocaleDateString()}
                          </span>
                          <span className="text-slate-500 block">
                            {new Date(log.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {totalCount > PAGE_SIZE && (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 mt-2 px-3 border-t border-slate-100 text-[13px] text-slate-600">
                      <span>
                        Showing {pageOffset + 1}–{Math.min(pageOffset + logs.length, totalCount)} of{' '}
                        {totalCount}
                      </span>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={pageOffset === 0}
                          leftIcon={<ChevronLeft className="w-4 h-4" />}
                          onClick={() => setPageOffset((prev) => Math.max(0, prev - PAGE_SIZE))}
                        >
                          Previous
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={pageOffset + PAGE_SIZE >= totalCount}
                          rightIcon={<ChevronRight className="w-4 h-4" />}
                          onClick={() => setPageOffset((prev) => prev + PAGE_SIZE)}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <AuditEventInspector
              event={selectedEvent}
              summary={summary}
              isOpen={isInspectorOpen}
              onClose={() => setIsInspectorOpen(false)}
              onQuickFilter={(filter) => {
                setPageOffset(0);
                if (filter === 'ALL') {
                  handleResetFilters();
                } else if (filter === 'CRITICAL') {
                  setSeverityFilter('CRITICAL');
                } else if (filter === 'FAILED') {
                  setStatusFilter('FAILED');
                } else if (filter === 'LETTER') {
                  setTargetTypeFilter('LETTER');
                }
              }}
            />
          </div>
        </div>
      )}

      {/* =================================================================
          TAB 2: SECURITY & ANOMALY DETECTION
         ================================================================= */}
      {activeTab === 'security' && (
        <div className="space-y-4">
          {summary ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label: 'Total Audited Events', value: summary.total_events, accent: 'text-slate-900' },
                  { label: 'Events Today (UTC)', value: summary.today_events, accent: 'text-slate-900' },
                  {
                    label: 'Critical Severity',
                    value: summary.critical_events,
                    accent: summary.critical_events > 0 ? 'text-red-700' : 'text-slate-900',
                  },
                  {
                    label: 'Failed / Denied Attempts',
                    value: summary.failed_events,
                    accent: summary.failed_events > 0 ? 'text-amber-700' : 'text-slate-900',
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-xs space-y-1"
                  >
                    <span className="text-[13px] font-medium text-slate-500 block">
                      {kpi.label}
                    </span>
                    <span className={`text-2xl font-bold block ${kpi.accent}`}>{kpi.value}</span>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Active Anomalies Feed */}
                <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Security Anomaly &amp; Intrusion Alerts (Last 24h)
                      </h3>
                      <p className="text-[13px] text-slate-500">
                        Brute force login spikes, mass download exfiltration, and off-hours activity
                      </p>
                    </div>
                  </div>

                  {summary.recent_anomalies.length === 0 ? (
                    <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl space-y-2">
                      <ShieldCheck className="w-8 h-8 text-emerald-600 mx-auto" />
                      <p className="text-sm font-semibold text-slate-800">
                        No suspicious anomalies detected
                      </p>
                      <p className="text-[13px] text-slate-500">
                        All authentication and file access activity falls within normal thresholds.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden">
                      {summary.recent_anomalies.map((anom, i) => (
                        <div key={`${anom.type}-${i}`} className="p-4 flex items-start gap-3">
                          <AlertTriangle
                            className={`w-5 h-5 shrink-0 mt-0.5 ${
                              anom.severity === 'CRITICAL' ? 'text-red-600' : 'text-amber-500'
                            }`}
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-slate-900">
                                {anom.type.replace(/_/g, ' ')}
                              </span>
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-slate-200 text-[13px] font-medium text-slate-700">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    anom.severity === 'CRITICAL' ? 'bg-red-600' : 'bg-amber-500'
                                  }`}
                                />
                                {anom.severity}
                              </span>
                            </div>
                            <p className="text-[13px] text-slate-700">{anom.description}</p>
                            <div className="text-xs text-slate-500 flex flex-wrap gap-3">
                              <span>Count: {anom.count}</span>
                              {anom.ip_address && <span className="font-mono">IP: {anom.ip_address}</span>}
                              {anom.actor_name && <span>User: {anom.actor_name}</span>}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Category Breakdown & Top Users */}
                <div className="space-y-4">
                  <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900">Events by Domain</h3>
                    <div className="divide-y divide-slate-100 text-[13px]">
                      {Object.entries(summary.action_category_breakdown).map(([cat, count]) => (
                        <div key={cat} className="py-2.5 flex items-center justify-between">
                          <span className="text-slate-600 font-medium">{cat}</span>
                          <span className="font-semibold text-slate-900">{count}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900">Most Active Users</h3>
                    {summary.top_active_users.length === 0 ? (
                      <p className="text-[13px] text-slate-400">No user activity recorded yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 text-[13px]">
                        {summary.top_active_users.map((u) => (
                          <div key={u.user_id} className="py-2.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-medium text-slate-900 truncate block">
                                {u.name}
                              </span>
                              <span className="text-xs text-slate-500 truncate block">{u.email}</span>
                            </div>
                            <span className="font-semibold text-slate-800 shrink-0">
                              {u.action_count}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="py-16 text-center bg-white rounded-2xl border border-slate-200/80 text-sm text-slate-400">
              Loading security analytics...
            </div>
          )}
        </div>
      )}

      {/* =================================================================
          TAB 3: SYSTEM HEALTH & HASH CHAIN INTEGRITY
         ================================================================= */}
      {activeTab === 'health' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Cryptographic Integrity Verification Report */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    verification?.is_valid
                      ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                      : 'bg-red-50 text-red-600 border border-red-200'
                  }`}
                >
                  {verification?.is_valid ? (
                    <ShieldCheck className="w-5 h-5" />
                  ) : (
                    <ShieldAlert className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Cryptographic Hash Chain Integrity
                  </h3>
                  <p className="text-[13px] text-slate-500">
                    Sequential SHA-256 non-repudiation verification
                  </p>
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isVerifying ? 'animate-spin' : ''}`} />}
                onClick={handleVerifyLedger}
                disabled={isVerifying}
              >
                Re-Verify
              </Button>
            </div>

            {verification && (
              <div className="space-y-3">
                {!verification.is_valid && verification.error_message && (
                  <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800 space-y-1">
                    <span className="font-semibold block">
                      Integrity Discrepancy (Row #{verification.compromised_row_id})
                    </span>
                    <p className="text-[13px] text-red-700">{verification.error_message}</p>
                  </div>
                )}

                <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden text-[13px]">
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-slate-500">Verification Status</span>
                    <span className="font-semibold text-slate-900">
                      {verification.is_valid ? 'Intact & Tamper-Free' : 'Compromised'}
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-slate-500">Total Records Verified</span>
                    <span className="font-semibold text-slate-900">
                      {verification.total_records_checked}
                    </span>
                  </div>
                  <div className="p-3 space-y-1">
                    <span className="text-slate-500 block">Genesis Block Hash</span>
                    <code className="font-mono text-xs text-slate-700 break-all block">
                      {verification.genesis_hash || 'N/A'}
                    </code>
                  </div>
                  <div className="p-3 space-y-1">
                    <span className="text-slate-500 block">Latest Chain Head Hash</span>
                    <code className="font-mono text-xs text-slate-700 break-all block">
                      {verification.latest_hash || 'N/A'}
                    </code>
                  </div>
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-slate-500">Last Verified</span>
                    <span className="text-slate-800">
                      {new Date(verification.verified_at).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Operational Observability Probe */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 border border-slate-200 flex items-center justify-center">
                <Server className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  System Health &amp; Resource Observability
                </h3>
                <p className="text-[13px] text-slate-500">
                  Live database pool, storage volume, and runtime telemetry
                </p>
              </div>
            </div>

            {health && (
              <div className="space-y-4">
                <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl overflow-hidden text-[13px]">
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-slate-500 flex items-center gap-2">
                      <Activity className="w-4 h-4 text-slate-400" />
                      Service Status
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-slate-200 bg-white font-medium text-slate-800">
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          health.status === 'HEALTHY' ? 'bg-emerald-600' : 'bg-amber-500'
                        }`}
                      />
                      {health.status} (v{health.version})
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-slate-500 flex items-center gap-2">
                      <Database className="w-4 h-4 text-slate-400" />
                      PostgreSQL Pool
                    </span>
                    <span className="font-medium text-slate-900">
                      {health.database_connected ? 'Connected' : 'Disconnected'} ({health.database_checked_out}/
                      {health.database_pool_size} active)
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-slate-500 flex items-center gap-2">
                      <Cpu className="w-4 h-4 text-slate-400" />
                      Process Memory &amp; CPU
                    </span>
                    <span className="font-medium text-slate-900">
                      {health.memory_process_mb} MB • {health.cpu_count} cores
                    </span>
                  </div>
                  <div className="p-3 flex items-center justify-between">
                    <span className="text-slate-500 flex items-center gap-2">
                      <Clock className="w-4 h-4 text-slate-400" />
                      API Uptime
                    </span>
                    <span className="font-medium text-slate-900">
                      {formatUptime(health.uptime_seconds)}
                    </span>
                  </div>
                </div>

                {/* Disk Usage Progress */}
                <div className="p-3.5 rounded-xl border border-slate-200/80 bg-slate-50/70 space-y-2">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="font-medium text-slate-700 flex items-center gap-1.5">
                      <HardDrive className="w-4 h-4 text-slate-500" />
                      Storage Volume Utilization
                    </span>
                    <span className="font-semibold text-slate-900">
                      {health.disk_used_gb} GB / {health.disk_total_gb} GB ({health.disk_usage_percent}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        health.disk_usage_percent >= 85 ? 'bg-red-600' : 'bg-blue-600'
                      }`}
                      style={{ width: `${Math.min(100, health.disk_usage_percent)}%` }}
                    />
                  </div>
                  <span className="text-xs text-slate-500 block">
                    {health.disk_free_gb} GB available on document storage partition
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
