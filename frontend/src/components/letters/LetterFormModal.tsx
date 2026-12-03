import React, { useState, useRef } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  Reply,
  Plus,
  X,
  AlertCircle,
  Mail,
  Edit3,
  ScanLine,
  Upload,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { lettersApi, filesApi } from '../../api/client';
import type {
  DepartmentItem,
  FileItem,
  LetterRecord,
  LetterScanPdfResponse,
} from '../../api/types';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { LETTER_FIELD_CLASS, LETTER_LABEL_CLASS } from './letterUiHelpers';
import { DocumentScannerCapture } from './DocumentScannerCapture';

interface LetterFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  departments: DepartmentItem[];
  editingLetter?: LetterRecord | null;
  replyToLetter?: LetterRecord | null;
  defaultDirection?: 'INWARD' | 'OUTWARD' | 'INTERNAL_MEMO';
  onSaved: (letter: LetterRecord) => void | Promise<void>;
}

interface InnerFormProps {
  onClose: () => void;
  departments: DepartmentItem[];
  editingLetter?: LetterRecord | null;
  replyToLetter?: LetterRecord | null;
  defaultDirection?: 'INWARD' | 'OUTWARD' | 'INTERNAL_MEMO';
  onSaved: (letter: LetterRecord) => void | Promise<void>;
}

const LetterFormInner: React.FC<InnerFormProps> = ({
  onClose,
  departments,
  editingLetter,
  replyToLetter,
  defaultDirection,
  onSaved,
}) => {
  const isEditing = Boolean(editingLetter);
  const isReply = Boolean(!editingLetter && replyToLetter);

  const [direction, setDirection] = useState<'INWARD' | 'OUTWARD' | 'INTERNAL_MEMO'>(() => {
    if (editingLetter) return editingLetter.direction;
    if (replyToLetter) return 'OUTWARD';
    return defaultDirection || 'INWARD';
  });
  const [departmentId, setDepartmentId] = useState(
    editingLetter?.department_id || replyToLetter?.department_id || ''
  );
  const [subject, setSubject] = useState(() => {
    if (editingLetter) return editingLetter.subject;
    if (replyToLetter) {
      return replyToLetter.subject.startsWith('Re:')
        ? replyToLetter.subject
        : `Re: ${replyToLetter.subject}`;
    }
    return '';
  });
  const [senderEntity, setSenderEntity] = useState(() => {
    if (editingLetter) return editingLetter.sender_entity;
    if (replyToLetter) return replyToLetter.recipient_entity;
    return '';
  });
  const [senderContact, setSenderContact] = useState(
    editingLetter?.sender_contact || replyToLetter?.recipient_contact || ''
  );
  const [recipientEntity, setRecipientEntity] = useState(() => {
    if (editingLetter) return editingLetter.recipient_entity;
    if (replyToLetter) return replyToLetter.sender_entity;
    return '';
  });
  const [recipientContact, setRecipientContact] = useState(
    editingLetter?.recipient_contact || replyToLetter?.sender_contact || ''
  );
  const [ccEntities, setCcEntities] = useState<string[]>(editingLetter?.cc_entities || []);
  const [ccInput, setCcInput] = useState('');
  const [referenceNumber, setReferenceNumber] = useState(editingLetter?.reference_number || '');
  const [externalReferenceNumber, setExternalReferenceNumber] = useState(
    editingLetter?.external_reference_number || ''
  );
  const [urgency, setUrgency] = useState<string>(editingLetter?.urgency || 'NORMAL');
  const [confidentiality, setConfidentiality] = useState<string>(
    editingLetter?.confidentiality || 'NORMAL'
  );
  const [notes, setNotes] = useState(editingLetter?.notes || '');
  const [showAttachIntake, setShowAttachIntake] = useState(false);
  const [intakeTab, setIntakeTab] = useState<'SCAN' | 'UPLOAD'>('SCAN');
  const [pendingFile, setPendingFile] = useState<FileItem | null>(null);
  const [scanResult, setScanResult] = useState<LetterScanPdfResponse | null>(null);
  const [isUploadingIntake, setIsUploadingIntake] = useState(false);
  const quickUploadRef = useRef<HTMLInputElement | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQuickUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingIntake(true);
    setError(null);
    try {
      const uploaded = await filesApi.upload(file, 'COMPANY');
      setPendingFile(uploaded);
      setScanResult(null);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setError(typeof detail === 'string' ? detail : 'Failed to upload attachment.');
    } finally {
      setIsUploadingIntake(false);
    }
  };

  const applyOcrSuggestions = (res: LetterScanPdfResponse) => {
    const s = res.suggested_metadata;
    if (!subject.trim() && s.subject) setSubject(s.subject);
    if (!externalReferenceNumber.trim() && s.external_reference_number) {
      setExternalReferenceNumber(s.external_reference_number);
    }
    if (!senderEntity.trim() && s.sender_entity) setSenderEntity(s.sender_entity);
  };

  const handleAddCc = () => {
    const trimmed = ccInput.trim();
    if (!trimmed) return;
    if (!ccEntities.includes(trimmed)) {
      setCcEntities((prev) => [...prev, trimmed]);
    }
    setCcInput('');
  };

  const handleRemoveCc = (entity: string) => {
    setCcEntities((prev) => prev.filter((item) => item !== entity));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !senderEntity.trim() || !recipientEntity.trim()) {
      setError('Subject, sender entity, and recipient entity are required.');
      return;
    }

    const finalCc =
      ccInput.trim() && !ccEntities.includes(ccInput.trim())
        ? [...ccEntities, ccInput.trim()]
        : ccEntities;

    setIsSubmitting(true);
    setError(null);
    try {
      let saved: LetterRecord;
      if (editingLetter) {
        saved = await lettersApi.update(editingLetter.id, {
          department_id: departmentId || null,
          external_reference_number: externalReferenceNumber.trim() || null,
          subject: subject.trim(),
          sender_entity: senderEntity.trim(),
          sender_contact: senderContact.trim() || undefined,
          recipient_entity: recipientEntity.trim(),
          recipient_contact: recipientContact.trim() || undefined,
          cc_entities: finalCc,
          urgency,
          confidentiality,
          notes: notes.trim() || undefined,
        });
      } else {
        saved = await lettersApi.create({
          direction,
          department_id: departmentId || undefined,
          subject: subject.trim(),
          sender_entity: senderEntity.trim(),
          sender_contact: senderContact.trim() || undefined,
          recipient_entity: recipientEntity.trim(),
          recipient_contact: recipientContact.trim() || undefined,
          cc_entities: finalCc.length > 0 ? finalCc : undefined,
          reference_number: referenceNumber.trim() || undefined,
          external_reference_number: externalReferenceNumber.trim() || undefined,
          attachment_file_id: pendingFile?.id,
          urgency,
          confidentiality,
          reply_to_letter_id: replyToLetter?.id,
          notes: notes.trim() || undefined,
        });
        if (pendingFile) {
          await lettersApi
            .attachFile(
              saved.id,
              pendingFile.id,
              'PRIMARY_SIGNED_PDF',
              scanResult
                ? `Scanned PDF (${scanResult.page_count} page${scanResult.page_count === 1 ? '' : 's'})`
                : 'Attached during letter registration'
            )
            .catch(() => {
              // Non-fatal: letter already references attachment_file_id
            });
        }
      }
      await onSaved(saved);
      onClose();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ||
        'Failed to save correspondence record.';
      setError(typeof msg === 'string' ? msg : 'Failed to save correspondence record.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
      {error && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isReply && replyToLetter && (
        <div className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700">
          <Reply className="w-4 h-4 text-slate-500 shrink-0" />
          <span>
            Replying to{' '}
            <strong className="font-mono font-semibold text-slate-900">
              {replyToLetter.reference_number}
            </strong>{' '}
            — {replyToLetter.subject}
          </span>
        </div>
      )}

      {/* Direction Selector Cards matching Drive/Share modal style */}
      {!isEditing && (
        <div>
          <label className={LETTER_LABEL_CLASS}>Correspondence Type</label>
          <div className="grid grid-cols-3 gap-2.5">
            {[
              {
                id: 'INWARD' as const,
                label: 'Inward Letter',
                icon: <ArrowDownLeft className="w-4 h-4 text-blue-600" />,
              },
              {
                id: 'OUTWARD' as const,
                label: 'Outward Letter',
                icon: <ArrowUpRight className="w-4 h-4 text-blue-600" />,
              },
              {
                id: 'INTERNAL_MEMO' as const,
                label: 'Internal Memo',
                icon: <FileText className="w-4 h-4 text-blue-600" />,
              },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDirection(opt.id)}
                className={`p-2.5 rounded-xl border text-sm transition-all flex items-center justify-center gap-2 ${
                  direction === opt.id
                    ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-semibold ring-1 ring-blue-500'
                    : 'border-slate-200/80 bg-white text-slate-600 hover:bg-slate-50 font-medium'
                }`}
              >
                {opt.icon}
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2">
          <Input
            label="Subject / Purpose"
            labelClassName={LETTER_LABEL_CLASS}
            placeholder="e.g. Annual Financial Audit Report 2026"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
            autoFocus
          />
        </div>
        <div>
          <label className={LETTER_LABEL_CLASS}>Department</label>
          <select
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            className={LETTER_FIELD_CLASS}
          >
            <option value="">General Registry (Organization Wide)</option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name} ({dept.code})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-3">
          <Input
            label="Sender Entity"
            labelClassName={LETTER_LABEL_CLASS}
            placeholder="e.g. Ministry of Finance or Partner Corp"
            value={senderEntity}
            onChange={(e) => setSenderEntity(e.target.value)}
            required
          />
          <Input
            label="Sender Contact (Optional)"
            labelClassName={LETTER_LABEL_CLASS}
            placeholder="Phone or email"
            value={senderContact}
            onChange={(e) => setSenderContact(e.target.value)}
          />
        </div>
        <div className="space-y-3">
          <Input
            label="Recipient Entity"
            labelClassName={LETTER_LABEL_CLASS}
            placeholder="e.g. Chief Executive Officer or HR Dept"
            value={recipientEntity}
            onChange={(e) => setRecipientEntity(e.target.value)}
            required
          />
          <Input
            label="Recipient Contact (Optional)"
            labelClassName={LETTER_LABEL_CLASS}
            placeholder="Phone or email"
            value={recipientContact}
            onChange={(e) => setRecipientContact(e.target.value)}
          />
        </div>
      </div>

      {/* CC Entities */}
      <div className="space-y-2">
        <label className={LETTER_LABEL_CLASS}>Copy / CC Recipients (Optional)</label>
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="Add copied department or organization (press Enter)"
            value={ccInput}
            onChange={(e) => setCcInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCc();
              }
            }}
            className={LETTER_FIELD_CLASS}
          />
          <Button
            type="button"
            variant="secondary"
            size="md"
            className="shrink-0"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={handleAddCc}
          >
            Add
          </Button>
        </div>
        {ccEntities.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {ccEntities.map((cc) => (
              <span
                key={cc}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[13px] font-medium text-slate-700"
              >
                <span>{cc}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveCc(cc)}
                  className="text-slate-400 hover:text-slate-700"
                  aria-label={`Remove ${cc}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={LETTER_LABEL_CLASS}>Urgency SLA</label>
          <select
            value={urgency}
            onChange={(e) => setUrgency(e.target.value)}
            className={LETTER_FIELD_CLASS}
          >
            <option value="NORMAL">Normal - 5 Working Days</option>
            <option value="URGENT">Urgent - 3 Working Days</option>
            <option value="VERY_URGENT">Very Urgent - 24 Hours</option>
          </select>
        </div>

        <div>
          <label className={LETTER_LABEL_CLASS}>Confidentiality Level</label>
          <select
            value={confidentiality}
            onChange={(e) => setConfidentiality(e.target.value)}
            className={LETTER_FIELD_CLASS}
          >
            <option value="NORMAL">Standard / Unclassified</option>
            <option value="CONFIDENTIAL">Confidential</option>
            <option value="STRICTLY_CONFIDENTIAL">Strictly Confidential</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {!isEditing && (
          <Input
            label="Reference Number (Auto-generated if empty)"
            labelClassName={LETTER_LABEL_CLASS}
            placeholder="e.g. EO/FIN/2018/0042"
            value={referenceNumber}
            onChange={(e) => setReferenceNumber(e.target.value)}
          />
        )}

        {(direction === 'INWARD' || isEditing) && (
          <Input
            label="External Reference Number (Sender's Ref)"
            labelClassName={LETTER_LABEL_CLASS}
            placeholder="e.g. MOF/04-2026"
            value={externalReferenceNumber}
            onChange={(e) => setExternalReferenceNumber(e.target.value)}
          />
        )}
      </div>

      <div>
        <label className={LETTER_LABEL_CLASS}>Notes / Description</label>
        <textarea
          rows={3}
          placeholder="Additional instructions, summary, or registry remarks..."
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className={`${LETTER_FIELD_CLASS} resize-none`}
        />
      </div>

      {/* Optional Direct Scan / Upload Intake when Registering */}
      {!isEditing && (
        <div className="rounded-xl border border-slate-200/90 bg-slate-50/50 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAttachIntake((prev) => !prev)}
            className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <ScanLine className="w-4 h-4 text-blue-600 shrink-0" />
              <span className="text-sm font-medium text-slate-800 truncate">
                {pendingFile
                  ? `Attached Scan: ${pendingFile.name}`
                  : 'Scan or Attach Source Document (Optional)'}
              </span>
            </div>
            {showAttachIntake ? (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            )}
          </button>

          {pendingFile && (
            <div className="px-3.5 py-2.5 bg-white border-t border-slate-200/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="text-[13px] font-medium text-slate-800 truncate">
                    {pendingFile.name}
                    {scanResult
                      ? ` (${scanResult.page_count} page${scanResult.page_count === 1 ? '' : 's'})`
                      : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingFile(null);
                    setScanResult(null);
                  }}
                  className="text-[13px] font-medium text-slate-500 hover:text-red-600 shrink-0"
                >
                  Remove
                </button>
              </div>

              {scanResult &&
                (scanResult.suggested_metadata.subject ||
                  scanResult.suggested_metadata.external_reference_number ||
                  scanResult.suggested_metadata.sender_entity) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-blue-50/70 border border-blue-200/80 text-[13px]">
                    <span className="inline-flex items-center gap-1.5 text-blue-900 font-medium">
                      <Sparkles className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      OCR detected fields in scan
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => applyOcrSuggestions(scanResult)}
                    >
                      Fill Empty Fields
                    </Button>
                  </div>
                )}
            </div>
          )}

          {showAttachIntake && !pendingFile && (
            <div className="p-3.5 border-t border-slate-200/80 bg-white space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIntakeTab('SCAN')}
                  className={`px-3 py-2 rounded-xl border text-sm flex items-center justify-center gap-2 transition-all ${
                    intakeTab === 'SCAN'
                      ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-semibold'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <ScanLine className="w-4 h-4 text-blue-600" />
                  <span>Scan Pages to PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIntakeTab('UPLOAD')}
                  className={`px-3 py-2 rounded-xl border text-sm flex items-center justify-center gap-2 transition-all ${
                    intakeTab === 'UPLOAD'
                      ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-semibold'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <Upload className="w-4 h-4 text-blue-600" />
                  <span>Upload Existing File</span>
                </button>
              </div>

              {intakeTab === 'SCAN' ? (
                <DocumentScannerCapture
                  departmentId={departmentId || undefined}
                  attachmentType="PRIMARY_SIGNED_PDF"
                  submitLabel="Assemble PDF & Attach to Letter"
                  onComplete={(res) => {
                    setPendingFile(res.file);
                    setScanResult(res);
                    applyOcrSuggestions(res);
                    setShowAttachIntake(false);
                  }}
                />
              ) : (
                <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-2.5">
                  <input
                    ref={quickUploadRef}
                    type="file"
                    onChange={handleQuickUploadFile}
                    className="hidden"
                  />
                  <p className="text-[13px] text-slate-600">
                    Upload a digital PDF, Word document, or single scan file into Company Drive.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    isLoading={isUploadingIntake}
                    leftIcon={<Upload className="w-4 h-4" />}
                    onClick={() => quickUploadRef.current?.click()}
                  >
                    Choose File
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
        <Button variant="ghost" size="md" type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" size="md" type="submit" isLoading={isSubmitting}>
          {isEditing ? 'Save Changes' : isReply ? 'Register Reply' : 'Register Letter'}
        </Button>
      </div>
    </form>
  );
};

export const LetterFormModal: React.FC<LetterFormModalProps> = ({
  isOpen,
  onClose,
  departments,
  editingLetter,
  replyToLetter,
  defaultDirection,
  onSaved,
}) => {
  const title = editingLetter
    ? 'Edit Correspondence Details'
    : replyToLetter
    ? 'Draft Reply Letter'
    : 'Register Official Letter';

  const description = editingLetter
    ? `${editingLetter.reference_number} — Update metadata and classification`
    : replyToLetter
    ? `Create an official outward response referencing ${replyToLetter.reference_number}`
    : 'Record inward, outward, or internal memo correspondence with SLA tracking';

  const icon = editingLetter ? (
    <Edit3 className="w-5 h-5 text-slate-700" />
  ) : replyToLetter ? (
    <Reply className="w-5 h-5 text-slate-700" />
  ) : (
    <Mail className="w-5 h-5 text-slate-700" />
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} icon={icon} title={title} description={description} maxWidth="xl">
      {isOpen && (
        <LetterFormInner
          key={`${editingLetter?.id || 'create'}-${replyToLetter?.id || 'root'}-${defaultDirection || 'INWARD'}`}
          onClose={onClose}
          departments={departments}
          editingLetter={editingLetter}
          replyToLetter={replyToLetter}
          defaultDirection={defaultDirection}
          onSaved={onSaved}
        />
      )}
    </Modal>
  );
};
