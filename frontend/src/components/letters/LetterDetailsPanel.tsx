import React, { useState } from 'react';
import {
  X,
  Info,
  Mail,
  Send,
  Clock,
  CheckCircle2,
  CornerUpRight,
  Paperclip,
  Download,
  ExternalLink,
  Edit3,
  Reply,
  Archive,
  Maximize2,
  User as UserIcon,
  Building2,
  Calendar,
  AlertCircle,
  Check,
  Trash2,
  Eye,
  Printer,
  FilePlus2,
} from 'lucide-react';
import { filesApi } from '../../api/client';
import type {
  LetterRecord,
  LetterDetail,
  LetterAnalyticsSummary,
} from '../../api/types';
import { Button } from '../ui/Button';
import type { PreviewableAttachment } from './LetterAttachmentPreviewModal';
import {
  getDirectionIndicator,
  getStatusBadge,
  getConfidentialityIndicator,
  getUrgencyLabel,
  getDeliveryMethodLabel,
  getRoutingActionLabel,
  getAttachmentTypeLabel,
  formatLetterBytes,
  isEditableOfficeDoc,
  isInlinePreviewable,
  formatDateTimeReadable,
} from './letterUiHelpers';

interface LetterDetailsPanelProps {
  letter: LetterDetail | null;
  summary: LetterAnalyticsSummary | null;
  isOpen: boolean;
  isLoadingDetail?: boolean;
  isActionLoading?: boolean;
  onClose: () => void;
  onQuickFilter: (filter: 'ALL' | 'PENDING_APPROVAL' | 'DISPATCHED' | 'OVERDUE') => void;
  onOpenFullModal: (letterId: string) => void;
  onSelectLetter: (letterId: string) => void;
  onEdit: (letter: LetterRecord) => void;
  onDraftReply: (letter: LetterRecord) => void;
  onSubmitForApproval: (letterId: string) => void;
  onApprove: (letterId: string) => void;
  onOpenReject: (letter: LetterDetail) => void;
  onOpenDispatch: (letter: LetterDetail) => void;
  onArchive: (letterId: string) => void;
  onOpenAttach: (letter: LetterDetail) => void;
  onDeleteAttachment: (letterId: string, attachmentId: string) => void;
  onPreviewAttachment: (att: PreviewableAttachment) => void;
  onDraftDocument: (letterId: string) => void;
  onPrintSlip: (letter: LetterDetail) => void;
  onOpenRoute: (letter: LetterDetail) => void;
  onAcknowledgeRouting: (routingId: string) => void;
  onOpenCompleteRouting: (routingId: string) => void;
}

export const LetterDetailsPanel: React.FC<LetterDetailsPanelProps> = ({
  letter,
  summary,
  isOpen,
  isLoadingDetail = false,
  isActionLoading = false,
  onClose,
  onQuickFilter,
  onOpenFullModal,
  onSelectLetter,
  onEdit,
  onDraftReply,
  onSubmitForApproval,
  onApprove,
  onOpenReject,
  onOpenDispatch,
  onArchive,
  onOpenAttach,
  onDeleteAttachment,
  onPreviewAttachment,
  onDraftDocument,
  onPrintSlip,
  onOpenRoute,
  onAcknowledgeRouting,
  onOpenCompleteRouting,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'custody'>('overview');

  if (!isOpen) return null;

  const canModify = letter ? letter.status !== 'DISPATCHED' && letter.status !== 'ARCHIVED' : false;

  return (
    <aside
      aria-label="Letter details inspector"
      className="w-full lg:w-96 shrink-0 bg-white border border-slate-200/90 rounded-2xl shadow-sm flex flex-col font-sans overflow-hidden"
    >
      {/* Top Header Bar matching FileDetailsPanel */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/50">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-blue-600" />
          <h3 className="text-[13px] font-semibold text-slate-800 tracking-wide uppercase">
            Inspector &amp; Custody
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

      {/* Tabs Switcher matching FileDetailsPanel */}
      {letter && (
        <div className="flex border-b border-slate-200/80 bg-white px-2">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`flex-1 py-2.5 text-sm font-medium text-center transition-all border-b-2 cursor-pointer ${
              activeTab === 'overview'
                ? 'border-blue-600 text-blue-600 bg-blue-50/30 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('custody')}
            className={`flex-1 py-2.5 text-sm font-medium text-center transition-all border-b-2 flex items-center justify-center gap-2 cursor-pointer ${
              activeTab === 'custody'
                ? 'border-blue-600 text-blue-600 bg-blue-50/30 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
            }`}
          >
            <span>Custody</span>
            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
              {letter.routings?.length || 0}
            </span>
          </button>
        </div>
      )}

      {/* Panel Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 max-h-[calc(100vh-14rem)]">
        {isLoadingDetail ? (
          <div className="py-16 text-center text-sm text-slate-500">Loading details...</div>
        ) : !letter ? (
          /* Default Empty State: Registry Summary & Help */
          <div className="py-4 space-y-5">
            <div className="text-center space-y-2.5 pt-2">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600">
                <Mail className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-slate-900">
                  Registry Summary
                </h4>
                <p className="text-[13px] text-slate-500 leading-relaxed">
                  Select any letter in the table to inspect details, manage attachments, or route custody.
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
                  <span className="text-slate-600">Total Correspondence</span>
                  <span className="font-semibold text-slate-900">{summary.total_letters}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onQuickFilter('PENDING_APPROVAL')}
                  className="w-full flex items-center justify-between p-3 hover:bg-slate-50 transition-colors text-left"
                >
                  <span className="text-slate-600">Pending Approvals</span>
                  <span className="font-semibold text-slate-900">
                    {summary.pending_approval_count}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onQuickFilter('DISPATCHED')}
                  className="w-full flex items-center justify-between p-3 hover:bg-slate-50 transition-colors text-left"
                >
                  <span className="text-slate-600">Dispatched</span>
                  <span className="font-semibold text-slate-900">{summary.dispatched_count}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onQuickFilter('OVERDUE')}
                  className="w-full flex items-center justify-between p-3 hover:bg-slate-50 transition-colors text-left"
                >
                  <span className="text-slate-600">Overdue SLA</span>
                  <span
                    className={`font-semibold ${
                      summary.overdue_sla_count > 0 ? 'text-red-700' : 'text-slate-900'
                    }`}
                  >
                    {summary.overdue_sla_count}
                  </span>
                </button>
              </div>
            )}
          </div>
        ) : activeTab === 'overview' ? (
          <div className="space-y-4">
            {/* Header Summary Card matching FileDetailsPanel */}
            <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200/70 space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[13px] font-medium text-slate-600">
                    {letter.reference_number}
                  </span>
                  {getStatusBadge(letter.status)}
                </div>
                <h4 className="text-sm font-semibold text-slate-900 leading-snug">
                  {letter.subject}
                </h4>
              </div>

              {/* Quick Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-200/60">
                <Button
                  variant="subtle"
                  size="sm"
                  leftIcon={<Maximize2 className="w-3.5 h-3.5" />}
                  onClick={() => onOpenFullModal(letter.id)}
                >
                  Open Full View
                </Button>
                {canModify && (
                  <Button
                    variant="subtle"
                    size="sm"
                    leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                    onClick={() => onEdit(letter)}
                  >
                    Edit
                  </Button>
                )}
                <Button
                  variant="subtle"
                  size="sm"
                  leftIcon={<Reply className="w-3.5 h-3.5" />}
                  onClick={() => onDraftReply(letter)}
                >
                  Reply
                </Button>
                <Button
                  variant="subtle"
                  size="sm"
                  leftIcon={<Printer className="w-3.5 h-3.5" />}
                  onClick={() => onPrintSlip(letter)}
                >
                  Print Slip
                </Button>
                {letter.status !== 'ARCHIVED' && (
                  <Button
                    variant="subtle"
                    size="sm"
                    leftIcon={<FilePlus2 className="w-3.5 h-3.5" />}
                    disabled={isActionLoading}
                    onClick={() => onDraftDocument(letter.id)}
                  >
                    Draft Doc
                  </Button>
                )}
              </div>
            </div>

            {/* Contextual Primary Lifecycle Controls */}
            {((letter.direction === 'OUTWARD' &&
              (letter.status === 'DRAFT' || letter.status === 'REJECTED')) ||
              letter.status === 'PENDING_APPROVAL' ||
              (letter.direction === 'OUTWARD' && letter.status === 'APPROVED') ||
              letter.status === 'DISPATCHED' ||
              letter.status === 'RECEIVED' ||
              letter.status === 'APPROVED') && (
              <div className="p-3.5 rounded-xl border border-slate-200/80 bg-white space-y-2.5">
                <span className="block text-[13px] font-semibold text-slate-800">
                  Workflow Actions
                </span>
                <div className="flex flex-wrap gap-2">
                  {letter.direction === 'OUTWARD' &&
                    (letter.status === 'DRAFT' || letter.status === 'REJECTED') && (
                      <Button
                        variant="primary"
                        size="sm"
                        className="flex-1"
                        disabled={isActionLoading}
                        onClick={() => onSubmitForApproval(letter.id)}
                      >
                        {letter.status === 'REJECTED'
                          ? 'Resubmit for Approval'
                          : 'Submit for Approval'}
                      </Button>
                    )}

                  {letter.status === 'PENDING_APPROVAL' && (
                    <>
                      <Button
                        variant="primary"
                        size="sm"
                        className="flex-1"
                        disabled={isActionLoading}
                        onClick={() => onApprove(letter.id)}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={isActionLoading}
                        onClick={() => onOpenReject(letter)}
                      >
                        Reject
                      </Button>
                    </>
                  )}

                  {letter.direction === 'OUTWARD' && letter.status === 'APPROVED' && (
                    <Button
                      variant="primary"
                      size="sm"
                      className="flex-1"
                      leftIcon={<Send className="w-3.5 h-3.5" />}
                      disabled={isActionLoading}
                      onClick={() => onOpenDispatch(letter)}
                    >
                      Dispatch Letter
                    </Button>
                  )}

                  {(letter.status === 'DISPATCHED' ||
                    letter.status === 'RECEIVED' ||
                    letter.status === 'APPROVED') && (
                      <Button
                        variant="secondary"
                        size="sm"
                        leftIcon={<Archive className="w-3.5 h-3.5" />}
                        disabled={isActionLoading}
                        onClick={() => onArchive(letter.id)}
                      >
                        Archive
                      </Button>
                    )}
                </div>
              </div>
            )}

            {/* Rejection Alert */}
            {letter.status === 'REJECTED' && letter.rejection_reason && (
              <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-[13px] text-red-900 space-y-1">
                <div className="font-semibold flex items-center gap-1.5 text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Returned / Rejected</span>
                </div>
                <p className="text-red-700 leading-relaxed">&quot;{letter.rejection_reason}&quot;</p>
              </div>
            )}

            {/* Properties Table matching FileDetailsPanel */}
            <div className="space-y-2">
              <h5 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Correspondence Properties
              </h5>
              <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl bg-white overflow-hidden text-[13px]">
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500">Direction</span>
                  <span>{getDirectionIndicator(letter.direction)}</span>
                </div>
                <div className="p-3 space-y-0.5">
                  <span className="text-slate-500 block">From</span>
                  <span className="font-medium text-slate-900 block">{letter.sender_entity}</span>
                </div>
                <div className="p-3 space-y-0.5">
                  <span className="text-slate-500 block">To</span>
                  <span className="font-medium text-slate-900 block">{letter.recipient_entity}</span>
                </div>
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                    Department
                  </span>
                  <span className="font-medium text-slate-800 text-right">
                    {letter.department_name || 'General Registry'}
                  </span>
                </div>
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500">Priority</span>
                  <span className="font-medium text-slate-800">{getUrgencyLabel(letter.urgency)}</span>
                </div>
                {getConfidentialityIndicator(letter.confidentiality) && (
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Clearance</span>
                    <span>{getConfidentialityIndicator(letter.confidentiality)}</span>
                  </div>
                )}
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    Registered
                  </span>
                  <span className="font-medium text-slate-800">{letter.date_gc}</span>
                </div>
                {letter.due_date_gc && (
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-slate-500 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      SLA Deadline
                    </span>
                    <span
                      className={`font-medium ${
                        letter.is_overdue ? 'text-red-700 font-semibold' : 'text-slate-800'
                      }`}
                    >
                      {letter.due_date_gc}
                      {letter.is_overdue ? ' (Overdue)' : ''}
                    </span>
                  </div>
                )}
                {letter.status === 'DISPATCHED' && letter.delivery_method && (
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Delivery</span>
                    <span className="font-medium text-slate-800">
                      {getDeliveryMethodLabel(letter.delivery_method)}
                    </span>
                  </div>
                )}
                {letter.created_by_name && (
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-slate-500 flex items-center gap-1.5">
                      <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                      Prepared By
                    </span>
                    <span className="font-medium text-slate-800">{letter.created_by_name}</span>
                  </div>
                )}
                {letter.approved_by_name && (
                  <div className="p-3 flex items-center justify-between gap-2">
                    <span className="text-slate-500">Approved By</span>
                    <span className="font-medium text-slate-800">{letter.approved_by_name}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Reply Threading Link */}
            {(letter.reply_to_letter_id || (letter.replies && letter.replies.length > 0)) && (
              <div className="space-y-2">
                <h5 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  Correspondence Thread
                </h5>
                <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl bg-white overflow-hidden text-[13px]">
                  {letter.reply_to_letter_id && (
                    <button
                      type="button"
                      onClick={() => onSelectLetter(letter.reply_to_letter_id!)}
                      className="w-full p-3 flex items-center justify-between hover:bg-slate-50 text-left"
                    >
                      <span className="text-slate-600">
                        In reply to{' '}
                        <strong className="font-mono text-slate-900">
                          {letter.reply_to_reference_number || 'Original Letter'}
                        </strong>
                      </span>
                      <span className="text-blue-600 font-medium">View</span>
                    </button>
                  )}
                  {letter.replies?.map((rep) => (
                    <button
                      key={rep.id}
                      type="button"
                      onClick={() => onSelectLetter(rep.id)}
                      className="w-full p-3 flex items-center justify-between hover:bg-slate-50 text-left"
                    >
                      <span className="truncate pr-2 text-slate-800 font-medium">
                        {rep.reference_number}: {rep.subject}
                      </span>
                      <span className="text-blue-600 font-medium shrink-0">Open</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Attachments Section */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h5 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  Attachments ({letter.attachments?.length || 0})
                </h5>
                {letter.status !== 'ARCHIVED' && (
                  <button
                    type="button"
                    onClick={() => onOpenAttach(letter)}
                    className="text-[13px] font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    + Attach
                  </button>
                )}
              </div>

              {letter.attachments && letter.attachments.length > 0 ? (
                <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl bg-white overflow-hidden">
                  {letter.attachments.map((att) => (
                    <div key={att.id} className="p-3 space-y-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate" title={att.file_name}>
                          {att.file_name}
                        </p>
                        <p className="text-[13px] text-slate-500">
                          {formatLetterBytes(att.size_bytes)} • {getAttachmentTypeLabel(att.attachment_type)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {isInlinePreviewable(att.file_name, att.mime_type) && (
                          <button
                            type="button"
                            onClick={() =>
                              onPreviewAttachment({
                                file_id: att.file_id,
                                file_name: att.file_name,
                                mime_type: att.mime_type,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[13px] font-medium text-slate-700 transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Preview</span>
                          </button>
                        )}
                        {isEditableOfficeDoc(att.file_name) && (
                          <a
                            href={`/editor/${att.file_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[13px] font-medium text-slate-700 transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Editor</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => filesApi.downloadFile(att.file_id, att.file_name)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[13px] font-medium text-slate-700 transition-colors cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </button>
                        {letter.status !== 'ARCHIVED' && (
                          <button
                            type="button"
                            onClick={() => onDeleteAttachment(letter.id, att.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors ml-auto cursor-pointer"
                            title="Remove attachment"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3.5 text-center rounded-xl border border-dashed border-slate-200 text-slate-400 text-[13px]">
                  No files attached.
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Custody Timeline Tab matching FileDetailsPanel Version History timeline */
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h5 className="text-sm font-semibold text-slate-900">Departmental Routing</h5>
                <p className="text-[13px] text-slate-500">Chain of custody history</p>
              </div>
              {letter.status !== 'ARCHIVED' && (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<CornerUpRight className="w-3.5 h-3.5" />}
                  onClick={() => onOpenRoute(letter)}
                >
                  Route
                </Button>
              )}
            </div>

            {letter.routings && letter.routings.length > 0 ? (
              <div className="relative pl-4 space-y-4 before:absolute before:left-1.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                {letter.routings.map((r, idx) => (
                  <div
                    key={r.id}
                    className="relative p-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs space-y-2"
                  >
                    <span
                      className={`absolute -left-[19px] top-4 w-2.5 h-2.5 rounded-full ring-4 ring-white ${
                        idx === 0 ? 'bg-blue-600' : 'bg-slate-300'
                      }`}
                    />
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-semibold text-slate-900 leading-snug">
                        {r.from_department_name || 'Registry'} &rarr; {r.to_department_name}
                      </div>
                      <span className="text-xs font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                        {r.status}
                      </span>
                    </div>

                    <div className="text-[13px] text-slate-600 space-y-1">
                      <div>
                        Action: <span className="font-medium text-slate-800">{getRoutingActionLabel(r.action_required)}</span>
                      </div>
                      {r.to_user_name && (
                        <div>
                          Officer: <span className="font-medium text-slate-800">{r.to_user_name}</span>
                        </div>
                      )}
                      <div className="text-slate-400">{formatDateTimeReadable(r.transferred_at)}</div>
                    </div>

                    {r.instructions && (
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 text-[13px] text-slate-700">
                        &quot;{r.instructions}&quot;
                      </div>
                    )}

                    {r.response_notes && (
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[13px] text-slate-800">
                        <span className="font-semibold block text-slate-900 mb-0.5">Resolution:</span>
                        <span>{r.response_notes}</span>
                      </div>
                    )}

                    {(r.status === 'PENDING' || r.status === 'ACKNOWLEDGED') && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {r.status === 'PENDING' && (
                          <Button
                            variant="subtle"
                            size="sm"
                            leftIcon={<Check className="w-3.5 h-3.5" />}
                            onClick={() => onAcknowledgeRouting(r.id)}
                          >
                            Acknowledge
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="sm"
                          leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                          onClick={() => onOpenCompleteRouting(r.id)}
                        >
                          Complete
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-10 text-center space-y-2 border border-dashed border-slate-200 rounded-xl">
                <Paperclip className="w-6 h-6 text-slate-300 mx-auto hidden" />
                <Clock className="w-7 h-7 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-700">Not yet routed</p>
                <p className="text-[13px] text-slate-400 px-3">
                  Route this letter to assign action to a specific department or officer.
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
