import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  Lock,
  ShieldAlert,
} from 'lucide-react';
import type { LetterDetail } from '../../api/types';

/**
 * Shared Tailwind utility classes aligned with `Input.tsx` and `DrivePage.tsx` modals.
 */
export const LETTER_LABEL_CLASS = 'block text-sm font-medium text-slate-700 mb-1.5';

export const LETTER_FIELD_CLASS =
  'w-full rounded-xl bg-zinc-50/70 border border-zinc-200/80 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 transition-all focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:opacity-50';

export function getDirectionIndicator(direction: string): React.ReactNode {
  switch (direction) {
    case 'INWARD':
      return (
        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-600">
          <ArrowDownLeft className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Inward</span>
        </span>
      );
    case 'OUTWARD':
      return (
        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-600">
          <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Outward</span>
        </span>
      );
    case 'INTERNAL_MEMO':
      return (
        <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-600">
          <FileText className="w-4 h-4 text-slate-400 shrink-0" />
          <span>Internal Memo</span>
        </span>
      );
    default:
      return <span className="text-[13px] text-slate-600">{direction}</span>;
  }
}

export function getStatusBadge(status: string): React.ReactNode {
  let label = 'Draft';
  let dotClass = 'bg-slate-400';
  let containerClass = 'bg-white border-slate-200 text-slate-700';

  switch (status) {
    case 'APPROVED':
      label = 'Approved';
      dotClass = 'bg-emerald-600';
      break;
    case 'PENDING_APPROVAL':
      label = 'Pending Approval';
      dotClass = 'bg-amber-500';
      break;
    case 'DISPATCHED':
      label = 'Dispatched';
      dotClass = 'bg-blue-600';
      break;
    case 'RECEIVED':
      label = 'Received';
      dotClass = 'bg-slate-600';
      break;
    case 'ARCHIVED':
      label = 'Archived';
      dotClass = 'bg-slate-300';
      containerClass = 'bg-slate-50 border-slate-200 text-slate-500';
      break;
    case 'REJECTED':
      label = 'Rejected';
      dotClass = 'bg-red-600';
      containerClass = 'bg-red-50/50 border-red-200 text-red-700';
      break;
    case 'DRAFT':
    default:
      label = 'Draft';
      dotClass = 'bg-slate-400';
      break;
  }

  return (
    <span
      className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-md text-[13px] font-medium border whitespace-nowrap ${containerClass}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
      <span>{label}</span>
    </span>
  );
}

export function getConfidentialityIndicator(level: string): React.ReactNode {
  if (level === 'STRICTLY_CONFIDENTIAL') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-red-700">
        <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
        <span>Strictly Confidential</span>
      </span>
    );
  }
  if (level === 'CONFIDENTIAL') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-700">
        <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
        <span>Confidential</span>
      </span>
    );
  }
  return null;
}

export function getUrgencyLabel(urgency: string): string {
  switch (urgency) {
    case 'VERY_URGENT':
      return 'Very Urgent (24h SLA)';
    case 'URGENT':
      return 'Urgent (3 Days SLA)';
    case 'NORMAL':
    default:
      return 'Normal (5 Days SLA)';
  }
}

export function getConfidentialityLabel(level: string): string {
  switch (level) {
    case 'STRICTLY_CONFIDENTIAL':
      return 'Strictly Confidential';
    case 'CONFIDENTIAL':
      return 'Confidential';
    case 'NORMAL':
    default:
      return 'Standard';
  }
}

export function getDeliveryMethodLabel(method?: string): string {
  switch (method) {
    case 'HAND_DELIVERY':
      return 'Hand Delivery';
    case 'POSTAL':
      return 'Postal Mail';
    case 'EMAIL':
    case 'ELECTRONIC_EMAIL':
      return 'Official Email';
    case 'INTERNAL_DISPATCH':
      return 'Internal Dispatch';
    case 'FAX':
      return 'Fax';
    default:
      return method || 'Standard';
  }
}

export function getRoutingActionLabel(action: string): string {
  switch (action) {
    case 'FOR_ACTION':
      return 'For Action';
    case 'FOR_INFORMATION':
      return 'For Information';
    case 'FOR_APPROVAL':
      return 'For Approval';
    case 'FOR_COMMENT':
      return 'For Comment';
    case 'FOR_ARCHIVE':
    case 'FOR_FILING':
      return 'For Filing / Archive';
    default:
      return action;
  }
}

export function getAttachmentTypeLabel(type: string): string {
  switch (type) {
    case 'PRIMARY_SIGNED_PDF':
      return 'Primary Signed Document';
    case 'ANNEX':
      return 'Annex';
    case 'SUPPORTING_DOCUMENT':
    default:
      return 'Supporting Document';
  }
}

export function formatLetterBytes(bytes: number): string {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function isEditableOfficeDoc(filename: string): boolean {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  return ['docx', 'doc', 'xlsx', 'xls', 'csv', 'pptx', 'ppt', 'txt', 'md'].includes(ext);
}

export function isInlinePreviewable(fileName: string, mimeType?: string): boolean {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf') || mimeType === 'application/pdf') return true;
  if (
    /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(lower) ||
    (mimeType && mimeType.startsWith('image/'))
  ) {
    return true;
  }
  return false;
}

export function formatDateTimeReadable(isoString?: string): string {
  if (!isoString) return '';
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return isoString;
  return dt.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function escapeHtml(text?: string | null): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function printLetterRoutingSlip(letter: LetterDetail, organizationName?: string): void {
  const win = window.open('', '_blank', 'width=920,height=780');
  if (!win) return;

  const routingsRows =
    letter.routings && letter.routings.length > 0
      ? letter.routings
          .map(
            (r, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(r.from_department_name || 'Registry')}${r.from_user_name ? ` (${escapeHtml(r.from_user_name)})` : ''}</td>
        <td>${escapeHtml(r.to_department_name || '')}${r.to_user_name ? ` (${escapeHtml(r.to_user_name)})` : ''}</td>
        <td>${escapeHtml(getRoutingActionLabel(r.action_required))}</td>
        <td>${escapeHtml(r.status)}</td>
        <td>${escapeHtml(r.instructions || '-')}</td>
      </tr>`
          )
          .join('')
      : '<tr><td colspan="6" style="text-align:center;color:#64748b;padding:14px;">No departmental routing records logged yet.</td></tr>';

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Routing Slip - ${escapeHtml(letter.reference_number)}</title>
  <style>
    body { font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; margin: 32px; line-height: 1.45; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 14px; margin-bottom: 20px; }
    .org { font-size: 18px; font-weight: 700; margin: 0 0 4px; }
    .subtitle { font-size: 12px; color: #475569; text-transform: uppercase; letter-spacing: 0.08em; }
    .ref-box { text-align: right; }
    .ref-no { font-size: 16px; font-weight: 700; font-family: monospace; }
    .grid { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; }
    .grid td { border: 1px solid #cbd5e1; padding: 8px 10px; vertical-align: top; }
    .label { width: 190px; background: #f8fafc; font-weight: 600; color: #334155; }
    h3 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: #334155; margin: 22px 0 8px; }
    .custody { width: 100%; border-collapse: collapse; font-size: 12px; }
    .custody th, .custody td { border: 1px solid #cbd5e1; padding: 7px 8px; text-align: left; }
    .custody th { background: #f1f5f9; font-weight: 600; }
    .signatures { display: flex; justify-content: space-between; margin-top: 40px; font-size: 12px; color: #475569; }
    .sig-line { width: 220px; border-top: 1px solid #64748b; padding-top: 6px; text-align: center; }
    @media print { body { margin: 18px; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="org">${escapeHtml(organizationName || 'EthioOffice Enterprise')}</div>
      <div class="subtitle">Official Correspondence Routing Slip &amp; Cover Sheet</div>
    </div>
    <div class="ref-box">
      <div class="ref-no">${escapeHtml(letter.reference_number)}</div>
      <div style="font-size:12px;color:#475569;">Status: ${escapeHtml(letter.status)}</div>
    </div>
  </div>

  <table class="grid">
    <tr><td class="label">Subject</td><td><strong>${escapeHtml(letter.subject)}</strong></td></tr>
    <tr><td class="label">Direction / Type</td><td>${escapeHtml(letter.direction)}</td></tr>
    <tr><td class="label">Sender (From)</td><td>${escapeHtml(letter.sender_entity)}${letter.sender_contact ? ` (${escapeHtml(letter.sender_contact)})` : ''}</td></tr>
    <tr><td class="label">Recipient (To)</td><td>${escapeHtml(letter.recipient_entity)}${letter.recipient_contact ? ` (${escapeHtml(letter.recipient_contact)})` : ''}</td></tr>
    ${letter.cc_entities && letter.cc_entities.length > 0 ? `<tr><td class="label">CC Recipients</td><td>${escapeHtml(letter.cc_entities.join(', '))}</td></tr>` : ''}
    ${letter.external_reference_number ? `<tr><td class="label">External Ref No.</td><td>${escapeHtml(letter.external_reference_number)}</td></tr>` : ''}
    <tr><td class="label">Department</td><td>${escapeHtml(letter.department_name || 'General Registry')}</td></tr>
    <tr><td class="label">Registered Date</td><td>${escapeHtml(letter.date_gc)} / ${escapeHtml(letter.date_ec)}</td></tr>
    <tr><td class="label">SLA Due Date</td><td>${letter.due_date_gc ? `${escapeHtml(letter.due_date_gc)} / ${escapeHtml(letter.due_date_ec || '')}` : 'N/A'} (${escapeHtml(getUrgencyLabel(letter.urgency))})</td></tr>
    <tr><td class="label">Classification</td><td>${escapeHtml(getConfidentialityLabel(letter.confidentiality))}</td></tr>
    ${letter.notes ? `<tr><td class="label">Notes</td><td>${escapeHtml(letter.notes)}</td></tr>` : ''}
  </table>

  <h3>Chain of Custody / Departmental Routing</h3>
  <table class="custody">
    <thead>
      <tr>
        <th>#</th>
        <th>From</th>
        <th>To</th>
        <th>Action</th>
        <th>Status</th>
        <th>Instructions</th>
      </tr>
    </thead>
    <tbody>${routingsRows}</tbody>
  </table>

  <div class="signatures">
    <div class="sig-line">Registry Clerk Signature &amp; Stamp</div>
    <div class="sig-line">Receiving Officer Signature &amp; Date</div>
  </div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}
