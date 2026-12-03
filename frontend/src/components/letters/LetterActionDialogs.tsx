import React, { useState, useRef, useEffect } from 'react';
import {
  Paperclip,
  Upload,
  FolderOpen,
  Search,
  ShieldAlert,
  Send,
  CornerUpRight,
  CheckCircle2,
  AlertCircle,
  ScanLine,
} from 'lucide-react';
import { lettersApi, departmentsApi, filesApi } from '../../api/client';
import type {
  DepartmentItem,
  DepartmentMemberItem,
  FileItem,
  LetterRecord,
} from '../../api/types';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { LETTER_FIELD_CLASS, LETTER_LABEL_CLASS } from './letterUiHelpers';
import { DocumentScannerCapture } from './DocumentScannerCapture';

function parseErrorMessage(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (detail && typeof detail === 'object' && 'message' in detail) {
    return String((detail as { message: unknown }).message);
  }
  return fallback;
}

/* =====================================================================
   1. Attach Document Modal (Upload New OR Choose from Drive)
   ===================================================================== */
interface AttachDocumentModalProps {
  isOpen: boolean;
  letter: LetterRecord | null;
  onClose: () => void;
  onAttached: () => Promise<void>;
}

export const AttachDocumentModal: React.FC<AttachDocumentModalProps> = ({
  isOpen,
  letter,
  onClose,
  onAttached,
}) => {
  const [attachSource, setAttachSource] = useState<'UPLOAD' | 'SCAN' | 'DRIVE'>('UPLOAD');
  const [attachmentType, setAttachmentType] = useState<
    'PRIMARY_SIGNED_PDF' | 'SUPPORTING_DOCUMENT' | 'ANNEX'
  >('SUPPORTING_DOCUMENT');
  const [notes, setNotes] = useState('');
  const [driveFiles, setDriveFiles] = useState<FileItem[]>([]);
  const [driveSearch, setDriveSearch] = useState('');
  const [selectedDriveFileId, setSelectedDriveFileId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen || attachSource !== 'DRIVE') return;
    let cancelled = false;
    Promise.all([
      filesApi.list('COMPANY').catch(() => [] as FileItem[]),
      filesApi.list('PERSONAL').catch(() => [] as FileItem[]),
    ]).then(([companyFiles, personalFiles]) => {
      if (cancelled) return;
      setDriveFiles([...companyFiles, ...personalFiles].filter((f) => !f.is_folder));
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen, attachSource]);

  if (!letter) return null;

  const handleUploadNew = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const uploaded = await filesApi.upload(file, 'COMPANY');
      await lettersApi.attachFile(letter.id, uploaded.id, attachmentType, notes.trim() || undefined);
      setNotes('');
      await onAttached();
      onClose();
    } catch (err) {
      setError(parseErrorMessage(err, 'Failed to attach uploaded document.'));
    } finally {
      setIsSubmitting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleLinkDrive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDriveFileId) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await lettersApi.attachFile(
        letter.id,
        selectedDriveFileId,
        attachmentType,
        notes.trim() || undefined
      );
      setSelectedDriveFileId('');
      setNotes('');
      await onAttached();
      onClose();
    } catch (err) {
      setError(parseErrorMessage(err, 'Failed to link selected Drive file.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredDriveFiles = driveFiles.filter((f) =>
    driveSearch.trim() ? f.name.toLowerCase().includes(driveSearch.trim().toLowerCase()) : true
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      icon={<Paperclip className="w-5 h-5 text-slate-700" />}
      title="Attach Document"
      description={`${letter.reference_number} — ${letter.subject}`}
      maxWidth="xl"
    >
      <div className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => setAttachSource('UPLOAD')}
            className={`p-3 rounded-xl border text-left transition-all text-sm ${
              attachSource === 'UPLOAD'
                ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-semibold ring-1 ring-blue-500'
                : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50 font-medium'
            }`}
          >
            <div className="flex items-center gap-2">
              <Upload className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Upload New File</span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setAttachSource('SCAN')}
            className={`p-3 rounded-xl border text-left transition-all text-sm ${
              attachSource === 'SCAN'
                ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-semibold ring-1 ring-blue-500'
                : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50 font-medium'
            }`}
          >
            <div className="flex items-center gap-2">
              <ScanLine className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Scan Pages to PDF</span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setAttachSource('DRIVE')}
            className={`p-3 rounded-xl border text-left transition-all text-sm ${
              attachSource === 'DRIVE'
                ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-semibold ring-1 ring-blue-500'
                : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50 font-medium'
            }`}
          >
            <div className="flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-blue-600 shrink-0" />
              <span>Choose from Drive</span>
            </div>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={LETTER_LABEL_CLASS}>Attachment Role</label>
            <select
              value={attachmentType}
              onChange={(e) =>
                setAttachmentType(
                  e.target.value as 'PRIMARY_SIGNED_PDF' | 'SUPPORTING_DOCUMENT' | 'ANNEX'
                )
              }
              className={LETTER_FIELD_CLASS}
            >
              <option value="PRIMARY_SIGNED_PDF">Primary Signed Document</option>
              <option value="SUPPORTING_DOCUMENT">Supporting Document</option>
              <option value="ANNEX">Annex / Exhibit</option>
            </select>
          </div>
          <Input
            label="Note (Optional)"
            labelClassName={LETTER_LABEL_CLASS}
            placeholder="e.g. Signed PDF scan"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        {attachSource === 'UPLOAD' ? (
          <div className="p-6 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-3">
            <input type="file" ref={fileInputRef} onChange={handleUploadNew} className="hidden" />
            <p className="text-sm text-slate-600">
              Select a PDF, Word, Excel, or scanned image from your computer.
            </p>
            <div className="flex items-center justify-center gap-2">
              <Button variant="ghost" size="md" type="button" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                isLoading={isSubmitting}
                leftIcon={<Upload className="w-4 h-4" />}
                onClick={() => fileInputRef.current?.click()}
              >
                Select File to Upload
              </Button>
            </div>
          </div>
        ) : attachSource === 'SCAN' ? (
          <DocumentScannerCapture
            letterId={letter.id}
            departmentId={letter.department_id}
            attachmentType={attachmentType}
            notes={notes}
            defaultFilename={`${letter.reference_number.replace(/[^A-Za-z0-9_-]/g, '_')}_scan.pdf`}
            onCancel={onClose}
            onComplete={async () => {
              setNotes('');
              await onAttached();
              onClose();
            }}
          />
        ) : (
          <form onSubmit={handleLinkDrive} className="space-y-3">
            <Input
              placeholder="Filter Drive files by name..."
              value={driveSearch}
              onChange={(e) => setDriveSearch(e.target.value)}
              leftIcon={<Search className="w-4 h-4 text-slate-400" />}
            />
            <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
              {filteredDriveFiles.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-400">No Drive files found.</p>
              ) : (
                filteredDriveFiles.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSelectedDriveFileId(f.id)}
                    className={`w-full p-3 flex items-center justify-between text-left text-sm transition-colors ${
                      selectedDriveFileId === f.id
                        ? 'bg-blue-50/70 font-semibold text-blue-900'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="truncate pr-2">{f.name}</span>
                    <span className="text-[13px] text-slate-400 shrink-0">
                      {f.drive_type === 'COMPANY' ? 'Company Drive' : 'Personal Drive'}
                    </span>
                  </button>
                ))
              )}
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <Button variant="ghost" size="md" type="button" onClick={onClose}>
                Cancel
              </Button>
              <Button
                variant="primary"
                size="md"
                type="submit"
                isLoading={isSubmitting}
                disabled={!selectedDriveFileId}
              >
                Link Selected File
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};

/* =====================================================================
   2. Reject Letter Modal
   ===================================================================== */
interface RejectLetterModalProps {
  isOpen: boolean;
  letter: LetterRecord | null;
  onClose: () => void;
  onRejected: () => Promise<void>;
}

export const RejectLetterModal: React.FC<RejectLetterModalProps> = ({
  isOpen,
  letter,
  onClose,
  onRejected,
}) => {
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!letter) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await lettersApi.reject(letter.id, reason.trim());
      setReason('');
      await onRejected();
      onClose();
    } catch (err) {
      setError(parseErrorMessage(err, 'Failed to reject letter draft.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      icon={<ShieldAlert className="w-5 h-5 text-red-600" />}
      title="Reject Letter Draft"
      description={`${letter.reference_number} — Return to author for revisions`}
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <Input
          label="Reason for Rejection / Changes Requested"
          labelClassName={LETTER_LABEL_CLASS}
          placeholder="Enter feedback or explanation for the author..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
          autoFocus
        />
        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <Button variant="ghost" size="md" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" size="md" type="submit" isLoading={isSubmitting}>
            Confirm Rejection
          </Button>
        </div>
      </form>
    </Modal>
  );
};

/* =====================================================================
   3. Dispatch Letter Modal
   ===================================================================== */
interface DispatchLetterModalProps {
  isOpen: boolean;
  letter: LetterRecord | null;
  onClose: () => void;
  onDispatched: () => Promise<void>;
}

export const DispatchLetterModal: React.FC<DispatchLetterModalProps> = ({
  isOpen,
  letter,
  onClose,
  onDispatched,
}) => {
  const [deliveryMethod, setDeliveryMethod] = useState('HAND_DELIVERY');
  const [dispatchedDateGc, setDispatchedDateGc] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!letter) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      await lettersApi.dispatch(letter.id, {
        delivery_method: deliveryMethod,
        dispatched_date_gc: dispatchedDateGc || undefined,
      });
      setDispatchedDateGc('');
      await onDispatched();
      onClose();
    } catch (err) {
      setError(parseErrorMessage(err, 'Failed to dispatch letter.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      icon={<Send className="w-5 h-5 text-slate-700" />}
      title="Dispatch Official Letter"
      description={`${letter.reference_number} — ${letter.recipient_entity}`}
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div>
          <label className={LETTER_LABEL_CLASS}>Delivery Method</label>
          <select
            value={deliveryMethod}
            onChange={(e) => setDeliveryMethod(e.target.value)}
            className={LETTER_FIELD_CLASS}
          >
            <option value="HAND_DELIVERY">Hand Delivery</option>
            <option value="POSTAL">Postal Mail</option>
            <option value="EMAIL">Official Email</option>
            <option value="INTERNAL_DISPATCH">Internal Dispatch</option>
            <option value="FAX">Fax</option>
          </select>
        </div>

        <div>
          <label className={LETTER_LABEL_CLASS}>Dispatched Date (Optional override)</label>
          <input
            type="date"
            value={dispatchedDateGc}
            onChange={(e) => setDispatchedDateGc(e.target.value)}
            className={LETTER_FIELD_CLASS}
          />
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <Button variant="ghost" size="md" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="md" type="submit" isLoading={isSubmitting}>
            Confirm Dispatch
          </Button>
        </div>
      </form>
    </Modal>
  );
};

/* =====================================================================
   4. Route Letter Modal
   ===================================================================== */
interface RouteLetterModalProps {
  isOpen: boolean;
  letter: LetterRecord | null;
  departments: DepartmentItem[];
  onClose: () => void;
  onRouted: () => Promise<void>;
}

export const RouteLetterModal: React.FC<RouteLetterModalProps> = ({
  isOpen,
  letter,
  departments,
  onClose,
  onRouted,
}) => {
  const [toDepartmentId, setToDepartmentId] = useState('');
  const [toUserId, setToUserId] = useState('');
  const [actionRequired, setActionRequired] = useState('FOR_ACTION');
  const [priority, setPriority] = useState('NORMAL');
  const [instructions, setInstructions] = useState('');
  const [deptMembers, setDeptMembers] = useState<DepartmentMemberItem[]>([]);
  const [isLoadingMembers, setIsLoadingMembers] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!letter) return null;

  const handleDepartmentChange = async (nextDept: string) => {
    setToDepartmentId(nextDept);
    setToUserId('');
    if (!nextDept) {
      setDeptMembers([]);
      return;
    }
    setIsLoadingMembers(true);
    try {
      const members = await departmentsApi.listMembers(nextDept);
      setDeptMembers(members);
    } catch {
      setDeptMembers([]);
    } finally {
      setIsLoadingMembers(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!toDepartmentId) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await lettersApi.route(letter.id, {
        to_department_id: toDepartmentId,
        to_user_id: toUserId || undefined,
        action_required: actionRequired,
        priority,
        instructions: instructions.trim() || undefined,
      });
      setToDepartmentId('');
      setToUserId('');
      setInstructions('');
      setDeptMembers([]);
      await onRouted();
      onClose();
    } catch (err) {
      setError(parseErrorMessage(err, 'Failed to route letter.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      icon={<CornerUpRight className="w-5 h-5 text-slate-700" />}
      title="Route Letter to Department"
      description={`${letter.reference_number} — Assign chain-of-custody action`}
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div>
          <label className={LETTER_LABEL_CLASS}>Target Department</label>
          <select
            value={toDepartmentId}
            onChange={(e) => {
              void handleDepartmentChange(e.target.value);
            }}
            required
            className={LETTER_FIELD_CLASS}
          >
            <option value="">Select destination department...</option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name} ({dept.code})
              </option>
            ))}
          </select>
        </div>

        {toDepartmentId && (
          <div>
            <label className={LETTER_LABEL_CLASS}>Assign Specific Officer (Optional)</label>
            <select
              value={toUserId}
              onChange={(e) => setToUserId(e.target.value)}
              disabled={isLoadingMembers}
              className={LETTER_FIELD_CLASS}
            >
              <option value="">
                {isLoadingMembers ? 'Loading department members...' : 'Department Lead / Open Queue'}
              </option>
              {deptMembers.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name}
                  {m.is_lead ? ' (Lead)' : ''} - {m.email}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={LETTER_LABEL_CLASS}>Action Required</label>
            <select
              value={actionRequired}
              onChange={(e) => setActionRequired(e.target.value)}
              className={LETTER_FIELD_CLASS}
            >
              <option value="FOR_ACTION">For Action</option>
              <option value="FOR_INFORMATION">For Information</option>
              <option value="FOR_APPROVAL">For Approval</option>
              <option value="FOR_COMMENT">For Comment</option>
              <option value="FOR_ARCHIVE">For Filing / Archive</option>
            </select>
          </div>

          <div>
            <label className={LETTER_LABEL_CLASS}>Priority</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className={LETTER_FIELD_CLASS}
            >
              <option value="NORMAL">Normal</option>
              <option value="URGENT">Urgent</option>
              <option value="VERY_URGENT">Very Urgent</option>
            </select>
          </div>
        </div>

        <div>
          <label className={LETTER_LABEL_CLASS}>Routing Instructions</label>
          <textarea
            rows={3}
            placeholder="Enter instructions, notes, or required actions for the department..."
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            className={`${LETTER_FIELD_CLASS} resize-none`}
          />
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <Button variant="ghost" size="md" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="md" type="submit" isLoading={isSubmitting}>
            Route Letter
          </Button>
        </div>
      </form>
    </Modal>
  );
};

/* =====================================================================
   5. Complete Routing Task Modal
   ===================================================================== */
interface CompleteRoutingModalProps {
  routingId: string | null;
  onClose: () => void;
  onCompleted: () => Promise<void>;
}

export const CompleteRoutingModal: React.FC<CompleteRoutingModalProps> = ({
  routingId,
  onClose,
  onCompleted,
}) => {
  const [responseNotes, setResponseNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!routingId || !responseNotes.trim()) return;
    setIsSubmitting(true);
    setError(null);
    try {
      await lettersApi.completeRouting(routingId, {
        response_notes: responseNotes.trim(),
      });
      setResponseNotes('');
      await onCompleted();
      onClose();
    } catch (err) {
      setError(parseErrorMessage(err, 'Failed to complete routing task.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(routingId)}
      onClose={onClose}
      icon={<CheckCircle2 className="w-5 h-5 text-slate-700" />}
      title="Complete Routing Task"
      description="Record resolution notes for this departmental transfer"
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <div>
          <label className={LETTER_LABEL_CLASS}>Resolution Notes</label>
          <textarea
            rows={3}
            placeholder="Describe the action taken or resolution summary..."
            value={responseNotes}
            onChange={(e) => setResponseNotes(e.target.value)}
            required
            autoFocus
            className={`${LETTER_FIELD_CLASS} resize-none`}
          />
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
          <Button variant="ghost" size="md" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="md" type="submit" isLoading={isSubmitting}>
            Complete Task
          </Button>
        </div>
      </form>
    </Modal>
  );
};
