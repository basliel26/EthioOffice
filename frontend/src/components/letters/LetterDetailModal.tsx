import React, { useState } from 'react';
import {
  Mail,
  Send,
  ShieldAlert,
  Download,
  ExternalLink,
  Check,
  CheckCircle2,
  Upload,
  CornerUpRight,
  Trash2,
  Edit3,
  Reply,
  Archive,
  User as UserIcon,
  Clock,
  FileText,
  Paperclip,
  Eye,
  Printer,
  FilePlus2,
} from 'lucide-react';
import { filesApi } from '../../api/client';
import type { LetterRecord, LetterDetail } from '../../api/types';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { Tabs } from '../ui/Tabs';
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

interface LetterDetailModalProps {
  letter: LetterDetail | null;
  isActionLoading?: boolean;
  onClose: () => void;
  onSelectLetter: (letterId: string) => void;
  onEditLetter: (letter: LetterRecord) => void;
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

export const LetterDetailModal: React.FC<LetterDetailModalProps> = ({
  letter,
  isActionLoading = false,
  onClose,
  onSelectLetter,
  onEditLetter,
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
  const [activeTab, setActiveTab] = useState<'overview' | 'attachments' | 'custody'>('overview');

  if (!letter) return null;

  const canModify = letter.status !== 'DISPATCHED' && letter.status !== 'ARCHIVED';

  return (
    <Modal
      isOpen={Boolean(letter)}
      onClose={onClose}
      icon={<Mail className="w-5 h-5 text-slate-700" />}
      title={letter.reference_number}
      description={letter.subject}
      maxWidth="2xl"
    >
      <div className="space-y-5 max-h-[78vh] overflow-y-auto pr-1">
        {/* Top Status & Tab Navigation */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Tabs
            activeId={activeTab}
            onChange={(id) => setActiveTab(id as 'overview' | 'attachments' | 'custody')}
            items={[
              { id: 'overview', label: 'Overview' },
              {
                id: 'attachments',
                label: 'Attachments',
                count: letter.attachments?.length || 0,
              },
              {
                id: 'custody',
                label: 'Chain of Custody',
                count: letter.routings?.length || 0,
              },
            ]}
          />

          <div className="flex items-center gap-2.5">
            {getConfidentialityIndicator(letter.confidentiality)}
            {getStatusBadge(letter.status)}
          </div>
        </div>

        {/* =====================================================
            TAB 1: OVERVIEW
           ===================================================== */}
        {activeTab === 'overview' && (
          <div className="space-y-4">
            {/* Parent Reply Banner */}
            {letter.reply_to_letter_id && (
              <button
                type="button"
                onClick={() => onSelectLetter(letter.reply_to_letter_id!)}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-sm text-slate-700 transition-colors"
              >
                <span className="flex items-center gap-2">
                  <Reply className="w-4 h-4 text-slate-500" />
                  <span>
                    In reply to{' '}
                    <strong className="font-mono font-semibold text-slate-900">
                      {letter.reply_to_reference_number || 'View Original Letter'}
                    </strong>
                  </span>
                </span>
                <span className="text-blue-600 font-medium">Open original</span>
              </button>
            )}

            {/* Reviewer Rejection Alert */}
            {letter.status === 'REJECTED' && letter.rejection_reason && (
              <div className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-sm text-red-900 space-y-1">
                <div className="font-semibold text-red-800 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                  <span>Reviewer Feedback / Reason for Rejection</span>
                </div>
                <p className="text-red-700">&quot;{letter.rejection_reason}&quot;</p>
              </div>
            )}

            {/* Dispatch Confirmation Banner */}
            {letter.status === 'DISPATCHED' && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Send className="w-4 h-4 text-slate-600 shrink-0" />
                  <div>
                    <span className="font-semibold block">Officially Dispatched</span>
                    <span className="text-slate-600 text-[13px]">
                      Delivery Method: {getDeliveryMethodLabel(letter.delivery_method)}
                    </span>
                  </div>
                </div>
                {letter.dispatched_at_gc && (
                  <span className="font-medium text-slate-700 text-[13px]">
                    {formatDateTimeReadable(letter.dispatched_at_gc)}
                  </span>
                )}
              </div>
            )}

            {/* Structured Parties Card */}
            <div className="p-4 rounded-xl border border-slate-200/80 bg-white space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
                    Sender Entity
                  </span>
                  <div className="font-semibold text-slate-900">{letter.sender_entity}</div>
                  {letter.sender_contact && (
                    <div className="text-[13px] text-slate-500">{letter.sender_contact}</div>
                  )}
                </div>
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
                    Recipient Entity
                  </span>
                  <div className="font-semibold text-slate-900">{letter.recipient_entity}</div>
                  {letter.recipient_contact && (
                    <div className="text-[13px] text-slate-500">{letter.recipient_contact}</div>
                  )}
                </div>
              </div>

              {letter.cc_entities && letter.cc_entities.length > 0 && (
                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-[13px] font-medium text-slate-500">CC:</span>
                  {letter.cc_entities.map((cc) => (
                    <span
                      key={cc}
                      className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[13px] font-medium"
                    >
                      {cc}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Clean Divided Metadata Grid */}
            <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-xl bg-white overflow-hidden text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500">Direction</span>
                  <span>{getDirectionIndicator(letter.direction)}</span>
                </div>
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500">Department</span>
                  <span className="font-medium text-slate-900">
                    {letter.department_name || 'General Registry'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500">Registered Date</span>
                  <span className="font-medium text-slate-900">{letter.date_gc}</span>
                </div>
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500">SLA Deadline</span>
                  <span
                    className={`font-medium ${
                      letter.is_overdue ? 'text-red-700 font-semibold' : 'text-slate-900'
                    }`}
                  >
                    {letter.due_date_gc ? letter.due_date_gc : 'Within SLA'}
                    {letter.is_overdue
                      ? ' (Overdue)'
                      : letter.days_remaining !== undefined && letter.days_remaining !== null
                      ? ` (${letter.days_remaining}d left)`
                      : ''}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500">Urgency</span>
                  <span className="font-medium text-slate-900">{getUrgencyLabel(letter.urgency)}</span>
                </div>
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-slate-500">Sender External Ref</span>
                  <span className="font-mono font-medium text-slate-800">
                    {letter.external_reference_number || '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Accountability Trail */}
            {(letter.created_by_name ||
              letter.assigned_to_name ||
              letter.approved_by_name ||
              letter.rejected_by_name ||
              letter.dispatched_by_name) && (
              <div className="flex flex-wrap gap-x-5 gap-y-2 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[13px] text-slate-600">
                {letter.created_by_name && (
                  <span className="inline-flex items-center gap-1.5">
                    <UserIcon className="w-4 h-4 text-slate-400" />
                    <span>
                      Prepared by{' '}
                      <strong className="font-semibold text-slate-900">
                        {letter.created_by_name}
                      </strong>
                    </span>
                  </span>
                )}
                {letter.assigned_to_name && (
                  <span>
                    Assigned to{' '}
                    <strong className="font-semibold text-slate-900">
                      {letter.assigned_to_name}
                    </strong>
                  </span>
                )}
                {letter.approved_by_name && (
                  <span>
                    Approved by{' '}
                    <strong className="font-semibold text-slate-900">
                      {letter.approved_by_name}
                    </strong>
                  </span>
                )}
                {letter.rejected_by_name && (
                  <span>
                    Returned by{' '}
                    <strong className="font-semibold text-slate-900">
                      {letter.rejected_by_name}
                    </strong>
                  </span>
                )}
                {letter.dispatched_by_name && (
                  <span>
                    Dispatched by{' '}
                    <strong className="font-semibold text-slate-900">
                      {letter.dispatched_by_name}
                    </strong>
                  </span>
                )}
              </div>
            )}

            {/* Notes */}
            {letter.notes && (
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/70 text-sm">
                <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                  Registry Notes
                </span>
                <p className="text-slate-700 whitespace-pre-line leading-relaxed">{letter.notes}</p>
              </div>
            )}

            {/* Linked Replies */}
            {letter.replies && letter.replies.length > 0 && (
              <div className="space-y-2">
                <h5 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                  Linked Replies ({letter.replies.length})
                </h5>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden bg-white">
                  {letter.replies.map((rep) => (
                    <button
                      key={rep.id}
                      type="button"
                      onClick={() => onSelectLetter(rep.id)}
                      className="w-full p-3 flex items-center justify-between hover:bg-slate-50 transition-colors text-left text-sm"
                    >
                      <div className="min-w-0 pr-3">
                        <span className="font-mono font-semibold text-slate-800 mr-2">
                          {rep.reference_number}
                        </span>
                        <span className="text-slate-700 font-medium">{rep.subject}</span>
                      </div>
                      <span className="text-[13px] text-slate-400 shrink-0">{rep.date_gc}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* =====================================================
            TAB 2: ATTACHMENTS
           ===================================================== */}
        {activeTab === 'attachments' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl">
              <div>
                <h5 className="text-sm font-semibold text-slate-900">Attached Documents</h5>
                <p className="text-[13px] text-slate-500">
                  Signed scans, supporting files, or Drive annexes
                </p>
              </div>
              {letter.status !== 'ARCHIVED' && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<FilePlus2 className="w-4 h-4" />}
                    disabled={isActionLoading}
                    onClick={() => onDraftDocument(letter.id)}
                  >
                    Draft in Euro-Office
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<Upload className="w-4 h-4" />}
                    onClick={() => onOpenAttach(letter)}
                  >
                    Attach Document
                  </Button>
                </div>
              )}
            </div>

            {letter.attachments && letter.attachments.length > 0 ? (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden bg-white">
                {letter.attachments.map((att) => (
                  <div
                    key={att.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors text-sm"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="font-medium text-slate-900 truncate block">
                          {att.file_name}
                        </span>
                        <span className="text-[13px] text-slate-500 block">
                          {formatLetterBytes(att.size_bytes)} •{' '}
                          {getAttachmentTypeLabel(att.attachment_type)}
                          {att.attached_by_name ? ` • Added by ${att.attached_by_name}` : ''}
                        </span>
                        {att.notes && (
                          <span className="text-[13px] text-slate-500 block mt-0.5">
                            {att.notes}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {isInlinePreviewable(att.file_name, att.mime_type) && (
                        <Button
                          type="button"
                          variant="subtle"
                          size="sm"
                          leftIcon={<Eye className="w-3.5 h-3.5" />}
                          onClick={() =>
                            onPreviewAttachment({
                              file_id: att.file_id,
                              file_name: att.file_name,
                              mime_type: att.mime_type,
                            })
                          }
                        >
                          Preview
                        </Button>
                      )}
                      {isEditableOfficeDoc(att.file_name) && (
                        <a
                          href={`/editor/${att.file_id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Open in Euro-Office
                        </a>
                      )}
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        leftIcon={<Download className="w-3.5 h-3.5" />}
                        onClick={() => filesApi.downloadFile(att.file_id, att.file_name)}
                      >
                        Download
                      </Button>
                      {letter.status !== 'ARCHIVED' && (
                        <button
                          type="button"
                          onClick={() => onDeleteAttachment(letter.id, att.id)}
                          className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                          title="Remove attachment"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl space-y-2">
                <Paperclip className="w-7 h-7 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-700">No documents attached</p>
                <p className="text-[13px] text-slate-400">
                  Upload a scanned copy or link an existing Drive document.
                </p>
              </div>
            )}
          </div>
        )}

        {/* =====================================================
            TAB 3: CHAIN OF CUSTODY ROUTING
           ===================================================== */}
        {activeTab === 'custody' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3.5 bg-slate-50 border border-slate-200/80 rounded-xl">
              <div>
                <h5 className="text-sm font-semibold text-slate-900">
                  Chain of Custody &amp; Departmental Routing
                </h5>
                <p className="text-[13px] text-slate-500">
                  Immutable inter-departmental transfers and task acknowledgments
                </p>
              </div>
              {letter.status !== 'ARCHIVED' && (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<CornerUpRight className="w-4 h-4" />}
                  onClick={() => onOpenRoute(letter)}
                >
                  Route Letter
                </Button>
              )}
            </div>

            {letter.routings && letter.routings.length > 0 ? (
              <div className="relative pl-5 space-y-4 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                {letter.routings.map((r, idx) => (
                  <div
                    key={r.id}
                    className="relative p-4 rounded-xl bg-white border border-slate-200/80 shadow-2xs space-y-2.5 text-sm"
                  >
                    <span
                      className={`absolute -left-[19px] top-5 w-2.5 h-2.5 rounded-full ring-4 ring-white ${
                        idx === 0 ? 'bg-blue-600' : 'bg-slate-300'
                      }`}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-slate-900">
                        {r.from_department_name || 'General Registry'}
                        {r.from_user_name ? ` (${r.from_user_name})` : ''} &rarr;{' '}
                        {r.to_department_name}
                        {r.to_user_name ? ` (${r.to_user_name})` : ''}
                      </div>
                      <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[13px] font-medium">
                        {r.status}
                      </span>
                    </div>

                    {r.instructions && (
                      <p className="text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                        &quot;{r.instructions}&quot;
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-[13px] text-slate-500">
                      <div className="space-y-0.5">
                        <span>Action: {getRoutingActionLabel(r.action_required)}</span>
                        <span className="block text-slate-400">
                          Routed: {formatDateTimeReadable(r.transferred_at)}
                          {r.acknowledged_at
                            ? ` • Acknowledged: ${formatDateTimeReadable(r.acknowledged_at)}`
                            : ''}
                          {r.completed_at
                            ? ` • Completed: ${formatDateTimeReadable(r.completed_at)}`
                            : ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        {r.status === 'PENDING' && (
                          <Button
                            variant="subtle"
                            size="sm"
                            leftIcon={<Check className="w-3.5 h-3.5" />}
                            disabled={isActionLoading}
                            onClick={() => onAcknowledgeRouting(r.id)}
                          >
                            Acknowledge Receipt
                          </Button>
                        )}
                        {(r.status === 'PENDING' || r.status === 'ACKNOWLEDGED') && (
                          <Button
                            variant="secondary"
                            size="sm"
                            leftIcon={<CheckCircle2 className="w-3.5 h-3.5" />}
                            disabled={isActionLoading}
                            onClick={() => onOpenCompleteRouting(r.id)}
                          >
                            Complete Task
                          </Button>
                        )}
                      </div>
                    </div>

                    {r.response_notes && (
                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-sm text-slate-800">
                        <span className="font-semibold block text-slate-900 mb-0.5">
                          Resolution Note:
                        </span>
                        <span>{r.response_notes}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl space-y-2">
                <Clock className="w-7 h-7 text-slate-300 mx-auto" />
                <p className="text-sm font-medium text-slate-700">
                  This letter has not been routed to any department yet
                </p>
              </div>
            )}
          </div>
        )}

        {/* Bottom Workflow Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="md" onClick={onClose}>
              Done
            </Button>
            {canModify && (
              <Button
                variant="secondary"
                size="md"
                leftIcon={<Edit3 className="w-4 h-4" />}
                onClick={() => onEditLetter(letter)}
              >
                Edit Details
              </Button>
            )}
            <Button
              variant="secondary"
              size="md"
              leftIcon={<Reply className="w-4 h-4" />}
              onClick={() => onDraftReply(letter)}
            >
              Draft Reply
            </Button>
            <Button
              variant="secondary"
              size="md"
              leftIcon={<Printer className="w-4 h-4" />}
              onClick={() => onPrintSlip(letter)}
            >
              Print Slip
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {letter.direction === 'OUTWARD' &&
              (letter.status === 'DRAFT' || letter.status === 'REJECTED') && (
                <Button
                  variant="primary"
                  size="md"
                  disabled={isActionLoading}
                  onClick={() => onSubmitForApproval(letter.id)}
                >
                  {letter.status === 'REJECTED' ? 'Resubmit for Approval' : 'Submit for Approval'}
                </Button>
              )}

            {letter.status === 'PENDING_APPROVAL' && (
              <>
                <Button
                  variant="danger"
                  size="md"
                  disabled={isActionLoading}
                  onClick={() => onOpenReject(letter)}
                >
                  Reject
                </Button>
                <Button
                  variant="primary"
                  size="md"
                  disabled={isActionLoading}
                  onClick={() => onApprove(letter.id)}
                >
                  Approve Outward Letter
                </Button>
              </>
            )}

            {letter.direction === 'OUTWARD' && letter.status === 'APPROVED' && (
              <Button
                variant="primary"
                size="md"
                leftIcon={<Send className="w-4 h-4" />}
                disabled={isActionLoading}
                onClick={() => onOpenDispatch(letter)}
              >
                Dispatch Letter
              </Button>
            )}

            {letter.status !== 'ARCHIVED' &&
              (letter.status === 'DISPATCHED' ||
                letter.status === 'RECEIVED' ||
                letter.status === 'APPROVED') && (
                <Button
                  variant="ghost"
                  size="md"
                  leftIcon={<Archive className="w-4 h-4" />}
                  disabled={isActionLoading}
                  onClick={() => onArchive(letter.id)}
                >
                  Archive Letter
                </Button>
              )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
