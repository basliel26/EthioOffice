import React, { useState, useEffect } from 'react';
import { Eye, Download, ExternalLink, AlertCircle, FileText } from 'lucide-react';
import { filesApi } from '../../api/client';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { isEditableOfficeDoc } from './letterUiHelpers';

export interface PreviewableAttachment {
  file_id: string;
  file_name: string;
  mime_type?: string;
}

interface LetterAttachmentPreviewModalProps {
  attachment: PreviewableAttachment | null;
  onClose: () => void;
}

export const LetterAttachmentPreviewModal: React.FC<LetterAttachmentPreviewModalProps> = ({
  attachment,
  onClose,
}) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [resolvedMime, setResolvedMime] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!attachment) return;
    let cancelled = false;
    let createdUrl: string | null = null;

    Promise.resolve().then(async () => {
      if (cancelled) return;
      setIsLoading(true);
      setError(null);
      setObjectUrl(null);
      try {
        const blob = await filesApi.fetchBlob(attachment.file_id);
        if (cancelled) return;
        const mime = attachment.mime_type || blob.type || '';
        const typedBlob = mime && !blob.type ? new Blob([blob], { type: mime }) : blob;
        createdUrl = URL.createObjectURL(typedBlob);
        setResolvedMime(mime);
        setObjectUrl(createdUrl);
      } catch {
        if (!cancelled) setError('Failed to load document preview.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [attachment]);

  if (!attachment) return null;

  const lowerName = attachment.file_name.toLowerCase();
  const isPdf = lowerName.endsWith('.pdf') || resolvedMime.includes('pdf');
  const isImage =
    /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(lowerName) || resolvedMime.startsWith('image/');

  return (
    <Modal
      isOpen={Boolean(attachment)}
      onClose={onClose}
      icon={<Eye className="w-5 h-5 text-slate-700" />}
      title={attachment.file_name}
      description="Document Preview"
      maxWidth="2xl"
    >
      <div className="space-y-4">
        {isLoading ? (
          <div className="h-[60vh] flex items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500">
            Loading document preview...
          </div>
        ) : error ? (
          <div className="h-48 flex flex-col items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 text-sm text-red-700 p-6 text-center">
            <AlertCircle className="w-6 h-6" />
            <span>{error}</span>
          </div>
        ) : objectUrl && isPdf ? (
          <iframe
            src={objectUrl}
            title={attachment.file_name}
            className="w-full h-[68vh] rounded-xl border border-slate-200 bg-slate-100"
          />
        ) : objectUrl && isImage ? (
          <div className="max-h-[68vh] overflow-auto rounded-xl border border-slate-200 bg-slate-100 p-3 flex items-center justify-center">
            <img
              src={objectUrl}
              alt={attachment.file_name}
              className="max-w-full max-h-[62vh] object-contain rounded-lg shadow-xs bg-white"
            />
          </div>
        ) : (
          <div className="py-12 px-6 text-center rounded-xl border border-slate-200 bg-slate-50 space-y-2">
            <FileText className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-medium text-slate-800">
              Inline browser preview is available for PDFs and scanned images.
            </p>
            <p className="text-[13px] text-slate-500">
              Use Download or Open in Euro-Office below to inspect this file.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-100">
          {isEditableOfficeDoc(attachment.file_name) && (
            <a
              href={`/editor/${attachment.file_id}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Open in Euro-Office</span>
            </a>
          )}
          <Button
            type="button"
            variant="secondary"
            size="md"
            leftIcon={<Download className="w-4 h-4" />}
            onClick={() => filesApi.downloadFile(attachment.file_id, attachment.file_name)}
          >
            Download
          </Button>
          <Button type="button" variant="primary" size="md" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
};
