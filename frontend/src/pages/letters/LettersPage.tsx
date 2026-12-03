import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Mail,
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Filter,
  Check,
  X,
  Info,
  Hash,
  MoreVertical,
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  Edit3,
  CornerUpRight,
  Reply,
  Maximize2,
  Send,
  Archive,
  Paperclip,
  Lock,
  Download,
} from 'lucide-react';
import { lettersApi, departmentsApi } from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import type {
  LetterRecord,
  LetterDetail,
  LetterAnalyticsSummary,
  DepartmentItem,
} from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { LetterFormModal } from '../../components/letters/LetterFormModal';
import { LetterDetailModal } from '../../components/letters/LetterDetailModal';
import { LetterDetailsPanel } from '../../components/letters/LetterDetailsPanel';
import { LetterSequenceModal } from '../../components/letters/LetterSequenceModal';
import {
  LetterAttachmentPreviewModal,
  type PreviewableAttachment,
} from '../../components/letters/LetterAttachmentPreviewModal';
import {
  AttachDocumentModal,
  RejectLetterModal,
  DispatchLetterModal,
  RouteLetterModal,
  CompleteRoutingModal,
} from '../../components/letters/LetterActionDialogs';
import {
  getStatusBadge,
  getDirectionIndicator,
  printLetterRoutingSlip,
} from '../../components/letters/letterUiHelpers';

const PAGE_SIZE = 50;

type DirectionMode = 'ALL' | 'INWARD' | 'OUTWARD' | 'INTERNAL_MEMO';

interface LettersPageProps {
  defaultDirection?: DirectionMode;
}

export const LettersPage: React.FC<LettersPageProps> = ({ defaultDirection = 'ALL' }) => {
  const { id: routeLetterId } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';

  const [letters, setLetters] = useState<LetterRecord[]>([]);
  const [summary, setSummary] = useState<LetterAnalyticsSummary | null>(null);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Filter States (Drive-style sub-toolbar dropdowns)
  const directionMode: DirectionMode = routeLetterId ? 'ALL' : defaultDirection;
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [urgencyFilter, setUrgencyFilter] = useState<string>('ALL');
  const [confidentialityFilter, setConfidentialityFilter] = useState<string>('ALL');
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [yearFilter, setYearFilter] = useState<string>('ALL');
  const [isOverdueOnly, setIsOverdueOnly] = useState<boolean>(false);
  const [isAssignedToMe, setIsAssignedToMe] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pageOffset, setPageOffset] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [isExporting, setIsExporting] = useState(false);

  // Dropdown popover open state matching DrivePage
  const [openFilterMenu, setOpenFilterMenu] = useState<'status' | 'more' | null>(null);
  const [activeRowMenuId, setActiveRowMenuId] = useState<string | null>(null);
  const filterBarRef = useRef<HTMLDivElement>(null);

  // Selection & Right-Side Details Inspector (matching DrivePage)
  const [selectedRowId, setSelectedRowId] = useState<string | null>(null);
  const [inspectedLetter, setInspectedLetter] = useState<LetterDetail | null>(null);
  const [isLoadingInspector, setIsLoadingInspector] = useState(false);
  const [modalLetter, setModalLetter] = useState<LetterDetail | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ethiooffice_letters_details_open') !== 'false';
    } catch {
      return true;
    }
  });

  // Form & Dialog States
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingLetter, setEditingLetter] = useState<LetterRecord | null>(null);
  const [replyToLetter, setReplyToLetter] = useState<LetterRecord | null>(null);
  const [showSequenceModal, setShowSequenceModal] = useState(false);

  const [actionTarget, setActionTarget] = useState<LetterDetail | null>(null);
  const [showAttachModal, setShowAttachModal] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [showDispatchModal, setShowDispatchModal] = useState(false);
  const [showRouteModal, setShowRouteModal] = useState(false);
  const [completingRoutingId, setCompletingRoutingId] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<PreviewableAttachment | null>(null);
  const [isActionLoading, setIsActionLoading] = useState(false);

  // Close menus on outside click or Escape (matching DrivePage)
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (filterBarRef.current && !filterBarRef.current.contains(target as Node)) {
        setOpenFilterMenu(null);
      }
      if (!target?.closest?.('[data-row-menu]')) {
        setActiveRowMenuId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenFilterMenu(null);
        setActiveRowMenuId(null);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const loadSummaryAndDepts = useCallback(async () => {
    try {
      const [sum, depts] = await Promise.all([
        lettersApi.getAnalyticsSummary(),
        departmentsApi.list().catch(() => []),
      ]);
      setSummary(sum);
      setDepartments(depts);
    } catch {
      // ignore
    }
  }, []);

  const loadLetters = useCallback(async () => {
    setIsLoading(true);
    try {
      const { items, total } = await lettersApi.listPaged({
        direction: directionMode === 'ALL' ? undefined : directionMode,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        urgency: urgencyFilter === 'ALL' ? undefined : urgencyFilter,
        confidentiality: confidentialityFilter === 'ALL' ? undefined : confidentialityFilter,
        department_id: departmentFilter === 'ALL' ? undefined : departmentFilter,
        ethiopian_year: yearFilter === 'ALL' ? undefined : Number(yearFilter),
        is_overdue: isOverdueOnly ? true : undefined,
        assigned_to_me: isAssignedToMe ? true : undefined,
        search: searchQuery.trim() || undefined,
        limit: PAGE_SIZE,
        offset: pageOffset,
      });
      setLetters(items);
      setTotalCount(total);
    } catch {
      // ignore
    } finally {
      setIsLoading(false);
    }
  }, [
    directionMode,
    statusFilter,
    urgencyFilter,
    confidentialityFilter,
    departmentFilter,
    yearFilter,
    isOverdueOnly,
    isAssignedToMe,
    searchQuery,
    pageOffset,
  ]);

  useEffect(() => {
    loadSummaryAndDepts();
  }, [loadSummaryAndDepts]);

  useEffect(() => {
    loadLetters();
  }, [loadLetters]);

  const fetchLetterDetail = useCallback(async (id: string): Promise<LetterDetail | null> => {
    try {
      return await lettersApi.getDetail(id);
    } catch {
      return null;
    }
  }, []);

  const handleSelectRow = useCallback(
    async (id: string) => {
      setSelectedRowId(id);
      setIsLoadingInspector(true);
      const detail = await fetchLetterDetail(id);
      setIsLoadingInspector(false);
      if (detail) {
        setInspectedLetter(detail);
      }
    },
    [fetchLetterDetail]
  );

  const handleOpenFullModal = useCallback(
    async (id: string) => {
      setSelectedRowId(id);
      const detail = await fetchLetterDetail(id);
      if (detail) {
        setInspectedLetter(detail);
        setModalLetter(detail);
      }
    },
    [fetchLetterDetail]
  );

  useEffect(() => {
    if (routeLetterId) {
      handleOpenFullModal(routeLetterId);
    }
  }, [routeLetterId, handleOpenFullModal]);

  const refreshActiveLetter = useCallback(
    async (id: string) => {
      const detail = await fetchLetterDetail(id);
      if (detail) {
        if (inspectedLetter?.id === id || selectedRowId === id) {
          setInspectedLetter(detail);
        }
        if (modalLetter?.id === id) {
          setModalLetter(detail);
        }
      }
      loadLetters();
      loadSummaryAndDepts();
    },
    [fetchLetterDetail, inspectedLetter?.id, selectedRowId, modalLetter?.id, loadLetters, loadSummaryAndDepts]
  );

  const runDirectAction = async (letterId: string, fn: () => Promise<unknown>) => {
    setIsActionLoading(true);
    try {
      await fn();
      await refreshActiveLetter(letterId);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      alert(typeof detail === 'string' ? detail : 'Action could not be completed.');
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleDraftDocument = async (letterId: string) => {
    setIsActionLoading(true);
    try {
      const attachment = await lettersApi.draftDocument(letterId);
      await refreshActiveLetter(letterId);
      window.open(`/editor/${attachment.file_id}`, '_blank', 'noopener,noreferrer');
    } catch {
      // ignore
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleExportLedger = async () => {
    setIsExporting(true);
    try {
      await lettersApi.exportLedger({
        direction: directionMode === 'ALL' ? undefined : directionMode,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
        urgency: urgencyFilter === 'ALL' ? undefined : urgencyFilter,
        confidentiality: confidentialityFilter === 'ALL' ? undefined : confidentialityFilter,
        department_id: departmentFilter === 'ALL' ? undefined : departmentFilter,
        ethiopian_year: yearFilter === 'ALL' ? undefined : Number(yearFilter),
        is_overdue: isOverdueOnly ? true : undefined,
        assigned_to_me: isAssignedToMe ? true : undefined,
        search: searchQuery.trim() || undefined,
      });
    } catch {
      // ignore
    } finally {
      setIsExporting(false);
    }
  };

  const handleToggleDetails = () => {
    setIsDetailsOpen((prev) => {
      const next = !prev;
      localStorage.setItem('ethiooffice_letters_details_open', next ? 'true' : 'false');
      return next;
    });
  };

  const handleResetFilters = () => {
    setStatusFilter('ALL');
    setUrgencyFilter('ALL');
    setConfidentialityFilter('ALL');
    setDepartmentFilter('ALL');
    setYearFilter('ALL');
    setIsOverdueOnly(false);
    setIsAssignedToMe(false);
    setSearchQuery('');
    setPageOffset(0);
  };

  const isFiltered =
    statusFilter !== 'ALL' ||
    urgencyFilter !== 'ALL' ||
    confidentialityFilter !== 'ALL' ||
    departmentFilter !== 'ALL' ||
    yearFilter !== 'ALL' ||
    isOverdueOnly ||
    isAssignedToMe ||
    searchQuery.trim().length > 0;

  const getDirectionTitle = (mode: DirectionMode): string => {
    switch (mode) {
      case 'INWARD':
        return 'Inward Correspondence';
      case 'OUTWARD':
        return 'Outward Correspondence';
      case 'INTERNAL_MEMO':
        return 'Internal Memos';
      case 'ALL':
      default:
        return 'All Correspondence';
    }
  };

  const getStatusLabel = (status: string): string => {
    switch (status) {
      case 'PENDING_APPROVAL':
        return 'Pending Approval';
      case 'DRAFT':
        return 'Draft';
      case 'APPROVED':
        return 'Approved';
      case 'DISPATCHED':
        return 'Dispatched';
      case 'RECEIVED':
        return 'Received';
      case 'REJECTED':
        return 'Rejected';
      case 'ARCHIVED':
        return 'Archived';
      default:
        return 'Status';
    }
  };

  const moreFiltersActiveCount =
    (urgencyFilter !== 'ALL' ? 1 : 0) +
    (confidentialityFilter !== 'ALL' ? 1 : 0) +
    (departmentFilter !== 'ALL' ? 1 : 0) +
    (yearFilter !== 'ALL' ? 1 : 0) +
    (isOverdueOnly ? 1 : 0) +
    (isAssignedToMe ? 1 : 0);

  return (
    <div className="space-y-3 select-none font-sans">
      {/* Top Location Breadcrumbs & Action Buttons matching DrivePage */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-slate-200/80">
        <div className="flex items-center gap-1.5 overflow-x-auto min-w-0">
          <button
            type="button"
            onClick={() => {
              if (directionMode !== 'ALL') {
                navigate('/letters');
              }
            }}
            className={`transition-colors whitespace-nowrap text-[13px] sm:text-[14px] md:text-[16px] lg:text-[18px] font-normal ${
              directionMode === 'ALL'
                ? 'text-slate-800 cursor-default'
                : 'text-slate-400 hover:text-slate-700 cursor-pointer'
            }`}
          >
            All Correspondence
          </button>
          {directionMode !== 'ALL' && (
            <>
              <ChevronRight className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              <span className="text-[13px] sm:text-[14px] md:text-[16px] lg:text-[18px] font-normal text-slate-800 whitespace-nowrap">
                {getDirectionTitle(directionMode)}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 shrink-0">
          <Button
            variant="subtle"
            size="sm"
            isLoading={isExporting}
            leftIcon={<Download className="w-4 h-4 text-slate-600" />}
            onClick={handleExportLedger}
          >
            Export Excel
          </Button>
          {isAdmin && (
            <Button
              variant="subtle"
              size="sm"
              leftIcon={<Hash className="w-4 h-4 text-slate-600" />}
              onClick={() => setShowSequenceModal(true)}
            >
              Numbering Formats
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => {
              setEditingLetter(null);
              setReplyToLetter(null);
              setShowFormModal(true);
            }}
          >
            Register Letter
          </Button>
        </div>
      </div>

      {/* Sub-Toolbar matching DrivePage */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 px-0.5">
        {/* Left: Drive-style Filter Popover Controls */}
        <div className="flex items-center gap-2 flex-wrap" ref={filterBarRef}>
          {/* 1. Status Filter Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenFilterMenu((prev) => (prev === 'status' ? null : 'status'))}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-[13px] rounded-xl border transition-all cursor-pointer ${
                statusFilter !== 'ALL'
                  ? 'bg-blue-50 border-blue-300 text-blue-700 font-semibold shadow-2xs'
                  : 'bg-white border-slate-200/80 text-slate-700 hover:bg-slate-50 font-medium'
              }`}
            >
              <span>{statusFilter === 'ALL' ? 'Status' : getStatusLabel(statusFilter)}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {openFilterMenu === 'status' && (
              <div className="absolute left-0 top-full mt-1.5 w-52 rounded-xl bg-white shadow-xl border border-slate-200/90 py-1.5 z-40">
                {[
                  { id: 'ALL', label: 'All Statuses' },
                  { id: 'DRAFT', label: 'Draft' },
                  { id: 'PENDING_APPROVAL', label: 'Pending Approval' },
                  { id: 'APPROVED', label: 'Approved' },
                  { id: 'DISPATCHED', label: 'Dispatched' },
                  { id: 'RECEIVED', label: 'Received' },
                  { id: 'REJECTED', label: 'Rejected' },
                  { id: 'ARCHIVED', label: 'Archived' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(opt.id);
                      setPageOffset(0);
                      setOpenFilterMenu(null);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-[13px] text-left text-slate-700 hover:bg-slate-50 transition-colors"
                  >
                    <span>{opt.label}</span>
                    {statusFilter === opt.id && <Check className="w-4 h-4 text-blue-600" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 2. Additional Attributes Popover (Department, Urgency, Clearance, Year, Overdue) */}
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
                    Department
                  </label>
                  <select
                    value={departmentFilter}
                    onChange={(e) => {
                      setDepartmentFilter(e.target.value);
                      setPageOffset(0);
                    }}
                    className="w-full rounded-xl bg-zinc-50/70 border border-zinc-200/80 px-3 py-1.5 text-sm text-zinc-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="ALL">All Departments</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">
                    Urgency SLA
                  </label>
                  <select
                    value={urgencyFilter}
                    onChange={(e) => {
                      setUrgencyFilter(e.target.value);
                      setPageOffset(0);
                    }}
                    className="w-full rounded-xl bg-zinc-50/70 border border-zinc-200/80 px-3 py-1.5 text-sm text-zinc-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="ALL">All Urgencies</option>
                    <option value="NORMAL">Normal (5 Days SLA)</option>
                    <option value="URGENT">Urgent (3 Days SLA)</option>
                    <option value="VERY_URGENT">Very Urgent (24h SLA)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">
                    Confidentiality
                  </label>
                  <select
                    value={confidentialityFilter}
                    onChange={(e) => {
                      setConfidentialityFilter(e.target.value);
                      setPageOffset(0);
                    }}
                    className="w-full rounded-xl bg-zinc-50/70 border border-zinc-200/80 px-3 py-1.5 text-sm text-zinc-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="ALL">All Clearances</option>
                    <option value="NORMAL">Standard</option>
                    <option value="CONFIDENTIAL">Confidential</option>
                    <option value="STRICTLY_CONFIDENTIAL">Strictly Confidential</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[13px] font-medium text-slate-700 mb-1">
                    Fiscal Year
                  </label>
                  <select
                    value={yearFilter}
                    onChange={(e) => {
                      setYearFilter(e.target.value);
                      setPageOffset(0);
                    }}
                    className="w-full rounded-xl bg-zinc-50/70 border border-zinc-200/80 px-3 py-1.5 text-sm text-zinc-900 focus:bg-white focus:border-blue-500 focus:outline-none"
                  >
                    <option value="ALL">All Years</option>
                    <option value="2019">2019</option>
                    <option value="2018">2018</option>
                    <option value="2017">2017</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 text-sm font-medium text-slate-700 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isOverdueOnly}
                    onChange={(e) => {
                      setIsOverdueOnly(e.target.checked);
                      setPageOffset(0);
                    }}
                    className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4"
                  />
                  <span>Show overdue SLA letters only</span>
                </label>

                <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isAssignedToMe}
                    onChange={(e) => {
                      setIsAssignedToMe(e.target.checked);
                      setPageOffset(0);
                    }}
                    className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4"
                  />
                  <span>Assigned or routed to me only</span>
                </label>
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

        {/* Right: Search + Count + Details Inspector Toggle matching DrivePage */}
        <div className="flex items-center gap-2.5 self-end md:self-auto shrink-0">
          <div className="w-56 sm:w-64">
            <Input
              inputSize="sm"
              placeholder="Search ref, subject, sender..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPageOffset(0);
              }}
              leftIcon={<Search className="w-3.5 h-3.5 text-slate-400" />}
            />
          </div>

          <span className="text-[13px] text-slate-500 font-medium whitespace-nowrap hidden sm:inline">
            {totalCount} {totalCount === 1 ? 'letter' : 'letters'}
          </span>

          <button
            type="button"
            onClick={handleToggleDetails}
            title={isDetailsOpen ? 'Hide Details Inspector' : 'Show Details Inspector'}
            className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
              isDetailsOpen
                ? 'bg-blue-50 border-blue-300 text-blue-600 shadow-2xs'
                : 'bg-white border-slate-200/80 text-slate-500 hover:text-slate-800 hover:bg-slate-50'
            }`}
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Split Workspace matching DrivePage */}
      <div className="flex flex-col lg:flex-row gap-4 items-start">
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setSelectedRowId(null);
              setInspectedLetter(null);
            }
          }}
          className="flex-1 w-full min-w-0 bg-white rounded-2xl shadow-xs border border-slate-200/80 p-2 sm:p-3 min-h-[460px]"
        >
          {isLoading ? (
            <div className="py-20 text-center text-sm font-medium text-slate-400">
              Loading correspondence...
            </div>
          ) : letters.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 space-y-2.5">
              <Mail className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">No correspondence found</p>
              <p className="text-[13px] text-slate-500">
                Register a new letter or adjust your active filters.
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {/* Clean Column Header Strip */}
              <div className="hidden md:grid md:grid-cols-12 gap-3 px-4 py-2 text-[13px] font-medium text-slate-400 border-b border-slate-100">
                <div className="col-span-5">Subject &amp; Reference</div>
                <div className="col-span-3">Parties</div>
                <div className="col-span-2">Status</div>
                <div className="col-span-2 text-right">Date &amp; SLA</div>
              </div>

              {letters.map((letter) => {
                const isSelected = selectedRowId === letter.id;
                const canModify =
                  letter.status !== 'DISPATCHED' && letter.status !== 'ARCHIVED';

                return (
                  <div
                    key={letter.id}
                    onClick={() => handleSelectRow(letter.id)}
                    onDoubleClick={() => handleOpenFullModal(letter.id)}
                    className={`group flex flex-col md:grid md:grid-cols-12 md:items-center gap-2 md:gap-3 p-3 sm:px-4 rounded-xl border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/50 border-blue-500 ring-1 ring-blue-500/30'
                        : 'border-transparent hover:border-slate-200/70 hover:bg-slate-50/80'
                    }`}
                  >
                    {/* Column 1: Icon + Reference + Subject + Subtle Meta */}
                    <div className="md:col-span-5 flex items-start gap-3 min-w-0">
                      <div className="mt-0.5 shrink-0">
                        {letter.direction === 'INWARD' ? (
                          <ArrowDownLeft className="w-5 h-5 text-slate-500" />
                        ) : letter.direction === 'OUTWARD' ? (
                          <ArrowUpRight className="w-5 h-5 text-slate-500" />
                        ) : (
                          <FileText className="w-5 h-5 text-slate-500" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                            {letter.subject}
                          </span>
                          {letter.confidentiality !== 'NORMAL' && (
                            <Lock
                              className="w-3.5 h-3.5 text-slate-400 shrink-0"
                              aria-label={letter.confidentiality}
                            />
                          )}
                          {letter.attachment_file_id && (
                            <Paperclip
                              className="w-3.5 h-3.5 text-slate-400 shrink-0"
                              aria-label="Has attached document"
                            />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[13px] text-slate-500">
                          <span className="font-mono text-slate-600">
                            {letter.reference_number}
                          </span>
                          {letter.department_name && (
                            <>
                              <span>•</span>
                              <span className="truncate">{letter.department_name}</span>
                            </>
                          )}
                          {letter.created_by_name && (
                            <>
                              <span className="hidden sm:inline">•</span>
                              <span className="hidden sm:inline truncate">
                                {letter.created_by_name}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Column 2: Sender & Recipient */}
                    <div className="md:col-span-3 min-w-0 text-[13px]">
                      <div className="text-slate-700 font-medium truncate">
                        {letter.direction === 'INWARD'
                          ? `From: ${letter.sender_entity}`
                          : `To: ${letter.recipient_entity}`}
                      </div>
                      <div className="text-slate-400 truncate">
                        {getDirectionIndicator(letter.direction)}
                      </div>
                    </div>

                    {/* Column 3: Single Professional Status Indicator */}
                    <div className="md:col-span-2 flex items-center">
                      {getStatusBadge(letter.status)}
                    </div>

                    {/* Column 4: Date, SLA & Three-Dots Actions */}
                    <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-2">
                      <div className="text-left md:text-right text-[13px]">
                        <span className="font-medium text-slate-700 block">{letter.date_gc}</span>
                        {letter.days_remaining !== undefined && letter.days_remaining !== null && (
                          <span
                            className={`block ${
                              letter.is_overdue
                                ? 'text-red-700 font-medium'
                                : 'text-slate-400'
                            }`}
                          >
                            {letter.is_overdue
                              ? 'Overdue'
                              : `${letter.days_remaining}d remaining`}
                          </span>
                        )}
                      </div>

                      {/* Three-Dots Action Menu matching DrivePage */}
                      <div className="relative" data-row-menu>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveRowMenuId(activeRowMenuId === letter.id ? null : letter.id);
                          }}
                          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                            activeRowMenuId === letter.id
                              ? 'bg-slate-100 text-slate-800'
                              : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                          }`}
                          title="More options"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {activeRowMenuId === letter.id && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 top-full mt-1 w-56 rounded-xl bg-white shadow-xl border border-slate-200/90 py-1.5 z-40 text-left"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setActiveRowMenuId(null);
                                handleOpenFullModal(letter.id);
                              }}
                              className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-50 text-[13px] font-medium text-slate-800 hover:text-blue-600 transition-colors"
                            >
                              <Maximize2 className="w-4 h-4 text-slate-500" />
                              <span>Open Full Details</span>
                            </button>

                            {canModify && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveRowMenuId(null);
                                  setEditingLetter(letter);
                                  setReplyToLetter(null);
                                  setShowFormModal(true);
                                }}
                                className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-50 text-[13px] font-medium text-slate-800 hover:text-blue-600 transition-colors"
                              >
                                <Edit3 className="w-4 h-4 text-slate-500" />
                                <span>Edit Metadata</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setActiveRowMenuId(null);
                                setEditingLetter(null);
                                setReplyToLetter(letter);
                                setShowFormModal(true);
                              }}
                              className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-50 text-[13px] font-medium text-slate-800 hover:text-blue-600 transition-colors"
                            >
                              <Reply className="w-4 h-4 text-slate-500" />
                              <span>Draft Reply</span>
                            </button>

                            {letter.status !== 'ARCHIVED' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  setActiveRowMenuId(null);
                                  const detail = await fetchLetterDetail(letter.id);
                                  if (detail) {
                                    setActionTarget(detail);
                                    setShowRouteModal(true);
                                  }
                                }}
                                className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-50 text-[13px] font-medium text-slate-800 hover:text-blue-600 transition-colors"
                              >
                                <CornerUpRight className="w-4 h-4 text-slate-500" />
                                <span>Route to Department</span>
                              </button>
                            )}

                            {letter.direction === 'OUTWARD' && letter.status === 'APPROVED' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  setActiveRowMenuId(null);
                                  const detail = await fetchLetterDetail(letter.id);
                                  if (detail) {
                                    setActionTarget(detail);
                                    setShowDispatchModal(true);
                                  }
                                }}
                                className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-50 text-[13px] font-medium text-slate-800 hover:text-blue-600 transition-colors"
                              >
                                <Send className="w-4 h-4 text-slate-500" />
                                <span>Dispatch Letter</span>
                              </button>
                            )}

                            {letter.status !== 'ARCHIVED' &&
                              (letter.status === 'DISPATCHED' ||
                                letter.status === 'RECEIVED' ||
                                letter.status === 'APPROVED') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveRowMenuId(null);
                                    runDirectAction(letter.id, () => lettersApi.archive(letter.id));
                                  }}
                                  className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-slate-50 text-[13px] font-medium text-slate-600 transition-colors"
                                >
                                  <Archive className="w-4 h-4 text-slate-400" />
                                  <span>Archive Letter</span>
                                </button>
                              )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {totalCount > PAGE_SIZE && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 mt-2 px-3 border-t border-slate-100 text-[13px] text-slate-600">
                  <span>
                    Showing {pageOffset + 1}–{Math.min(pageOffset + letters.length, totalCount)} of{' '}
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

        {/* Right-Side Inspector Panel matching DrivePage FileDetailsPanel */}
        <LetterDetailsPanel
          letter={inspectedLetter}
          summary={summary}
          isOpen={isDetailsOpen}
          isLoadingDetail={isLoadingInspector}
          isActionLoading={isActionLoading}
          onClose={() => {
            setIsDetailsOpen(false);
            localStorage.setItem('ethiooffice_letters_details_open', 'false');
          }}
          onQuickFilter={(filterType) => {
            setPageOffset(0);
            if (filterType === 'ALL') {
              handleResetFilters();
            } else if (filterType === 'OVERDUE') {
              setIsOverdueOnly(true);
              setStatusFilter('ALL');
            } else {
              setStatusFilter(filterType);
              setIsOverdueOnly(false);
            }
          }}
          onOpenFullModal={handleOpenFullModal}
          onSelectLetter={handleOpenFullModal}
          onEdit={(letter) => {
            setEditingLetter(letter);
            setReplyToLetter(null);
            setShowFormModal(true);
          }}
          onDraftReply={(letter) => {
            setEditingLetter(null);
            setReplyToLetter(letter);
            setShowFormModal(true);
          }}
          onSubmitForApproval={(id) => runDirectAction(id, () => lettersApi.submit(id))}
          onApprove={(id) => runDirectAction(id, () => lettersApi.approve(id))}
          onOpenReject={(letter) => {
            setActionTarget(letter);
            setShowRejectModal(true);
          }}
          onOpenDispatch={(letter) => {
            setActionTarget(letter);
            setShowDispatchModal(true);
          }}
          onArchive={(id) => runDirectAction(id, () => lettersApi.archive(id))}
          onOpenAttach={(letter) => {
            setActionTarget(letter);
            setShowAttachModal(true);
          }}
          onDeleteAttachment={(letterId, attId) =>
            runDirectAction(letterId, () => lettersApi.deleteAttachment(letterId, attId))
          }
          onPreviewAttachment={setPreviewAttachment}
          onDraftDocument={handleDraftDocument}
          onPrintSlip={(letter) => printLetterRoutingSlip(letter, user?.organization?.name)}
          onOpenRoute={(letter) => {
            setActionTarget(letter);
            setShowRouteModal(true);
          }}
          onAcknowledgeRouting={(routingId) => {
            if (inspectedLetter) {
              runDirectAction(inspectedLetter.id, () =>
                lettersApi.acknowledgeRouting(routingId)
              );
            }
          }}
          onOpenCompleteRouting={(routingId) => setCompletingRoutingId(routingId)}
        />
      </div>

      {/* Register / Edit / Draft Reply Modal */}
      <LetterFormModal
        isOpen={showFormModal}
        onClose={() => {
          setShowFormModal(false);
          setEditingLetter(null);
          setReplyToLetter(null);
        }}
        departments={departments}
        editingLetter={editingLetter}
        replyToLetter={replyToLetter}
        defaultDirection={directionMode === 'ALL' ? 'INWARD' : directionMode}
        onSaved={async (saved) => {
          await refreshActiveLetter(saved.id);
          if (replyToLetter) {
            await handleOpenFullModal(saved.id);
          }
        }}
      />

      {/* Full Expanded Detail Modal */}
      <LetterDetailModal
        letter={modalLetter}
        isActionLoading={isActionLoading}
        onClose={() => {
          setModalLetter(null);
          if (routeLetterId) {
            navigate('/letters', { replace: true });
          }
        }}
        onSelectLetter={handleOpenFullModal}
        onEditLetter={(letterToEdit) => {
          setEditingLetter(letterToEdit);
          setReplyToLetter(null);
          setShowFormModal(true);
        }}
        onDraftReply={(parentLetter) => {
          setEditingLetter(null);
          setReplyToLetter(parentLetter);
          setShowFormModal(true);
        }}
        onSubmitForApproval={(id) => runDirectAction(id, () => lettersApi.submit(id))}
        onApprove={(id) => runDirectAction(id, () => lettersApi.approve(id))}
        onOpenReject={(letter) => {
          setActionTarget(letter);
          setShowRejectModal(true);
        }}
        onOpenDispatch={(letter) => {
          setActionTarget(letter);
          setShowDispatchModal(true);
        }}
        onArchive={(id) => runDirectAction(id, () => lettersApi.archive(id))}
        onOpenAttach={(letter) => {
          setActionTarget(letter);
          setShowAttachModal(true);
        }}
        onDeleteAttachment={(letterId, attId) =>
          runDirectAction(letterId, () => lettersApi.deleteAttachment(letterId, attId))
        }
        onPreviewAttachment={setPreviewAttachment}
        onDraftDocument={handleDraftDocument}
        onPrintSlip={(letter) => printLetterRoutingSlip(letter, user?.organization?.name)}
        onOpenRoute={(letter) => {
          setActionTarget(letter);
          setShowRouteModal(true);
        }}
        onAcknowledgeRouting={(routingId) => {
          const targetId = modalLetter?.id || inspectedLetter?.id;
          if (targetId) {
            runDirectAction(targetId, () => lettersApi.acknowledgeRouting(routingId));
          }
        }}
        onOpenCompleteRouting={(routingId) => setCompletingRoutingId(routingId)}
      />

      {/* Shared Action Dialogs */}
      <AttachDocumentModal
        isOpen={showAttachModal}
        letter={actionTarget}
        onClose={() => setShowAttachModal(false)}
        onAttached={async () => {
          if (actionTarget) await refreshActiveLetter(actionTarget.id);
        }}
      />

      <RejectLetterModal
        isOpen={showRejectModal}
        letter={actionTarget}
        onClose={() => setShowRejectModal(false)}
        onRejected={async () => {
          if (actionTarget) await refreshActiveLetter(actionTarget.id);
        }}
      />

      <DispatchLetterModal
        isOpen={showDispatchModal}
        letter={actionTarget}
        onClose={() => setShowDispatchModal(false)}
        onDispatched={async () => {
          if (actionTarget) await refreshActiveLetter(actionTarget.id);
        }}
      />

      <RouteLetterModal
        isOpen={showRouteModal}
        letter={actionTarget}
        departments={departments}
        onClose={() => setShowRouteModal(false)}
        onRouted={async () => {
          if (actionTarget) await refreshActiveLetter(actionTarget.id);
        }}
      />

      <CompleteRoutingModal
        routingId={completingRoutingId}
        onClose={() => setCompletingRoutingId(null)}
        onCompleted={async () => {
          const targetId = modalLetter?.id || inspectedLetter?.id || actionTarget?.id;
          if (targetId) await refreshActiveLetter(targetId);
        }}
      />

      {/* Admin Numbering Format Settings Modal */}
      <LetterSequenceModal
        isOpen={showSequenceModal}
        onClose={() => setShowSequenceModal(false)}
        departments={departments}
      />

      {/* Inline PDF / Image Attachment Preview Modal */}
      <LetterAttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </div>
  );
};
