import React, { useState, useRef, useEffect } from 'react';
import {
  Camera,
  Upload,
  RotateCw,
  Contrast,
  ChevronLeft,
  ChevronRight,
  Trash2,
  FileText,
  AlertCircle,
  ScanLine,
  X,
} from 'lucide-react';
import { lettersApi } from '../../api/client';
import type { LetterScanPdfResponse } from '../../api/types';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { LETTER_LABEL_CLASS } from './letterUiHelpers';

interface QueuedScanPage {
  id: string;
  kind: 'IMAGE' | 'PDF';
  name: string;
  rawUrl?: string;
  previewUrl?: string;
  pdfFile?: File;
  rotation: 0 | 90 | 180 | 270;
  enhanced: boolean;
}

interface DocumentScannerCaptureProps {
  letterId?: string;
  departmentId?: string;
  attachmentType: 'PRIMARY_SIGNED_PDF' | 'SUPPORTING_DOCUMENT' | 'ANNEX';
  notes?: string;
  defaultFilename?: string;
  submitLabel?: string;
  onCancel?: () => void;
  onComplete: (result: LetterScanPdfResponse) => void | Promise<void>;
}

async function renderProcessedImageFile(
  rawUrl: string,
  rotation: 0 | 90 | 180 | 270,
  enhanced: boolean,
  fileName: string
): Promise<File> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode captured page image'));
    el.src = rawUrl;
  });

  const swapAxes = rotation === 90 || rotation === 270;
  const maxDim = 2200;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = swapAxes ? h : w;
  canvas.height = swapAxes ? w : h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();

  if (enhanced) {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    // Document enhancement: grayscale conversion + highlight paper white & crisp dark ink
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      // S-curve contrast stretch keeping paper crisp white without crushing text
      let out = (lum - 128) * 1.45 + 140;
      if (out > 230) out = 255;
      if (out < 25) out = 0;
      out = Math.max(0, Math.min(255, out));
      data[i] = out;
      data[i + 1] = out;
      data[i + 2] = out;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to encode scan page'));
      },
      'image/jpeg',
      0.88
    );
  });

  const safeBase = fileName.replace(/\.[^.]+$/, '') || 'page';
  return new File([blob], `${safeBase}.jpg`, { type: 'image/jpeg' });
}

export const DocumentScannerCapture: React.FC<DocumentScannerCaptureProps> = ({
  letterId,
  departmentId,
  attachmentType,
  notes,
  defaultFilename,
  submitLabel,
  onCancel,
  onComplete,
}) => {
  const [pages, setPages] = useState<QueuedScanPage[]>([]);
  const [filename, setFilename] = useState(
    () => defaultFilename || `Letter_Scan_${new Date().toISOString().slice(0, 10)}.pdf`
  );
  const [extractOcr, setExtractOcr] = useState(true);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const batchInputRef = useRef<HTMLInputElement | null>(null);
  const mobileCameraRef = useRef<HTMLInputElement | null>(null);
  const createdUrlsRef = useRef<string[]>([]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraOpen(false);
  };

  useEffect(() => {
    const urls = createdUrlsRef.current;
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const handleOpenCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      // Fallback gracefully to native mobile camera file capture if available
      mobileCameraRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      streamRef.current = stream;
      setIsCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      });
    } catch {
      setError(
        'Could not access camera. Check browser permissions or upload scanned images/PDFs directly.'
      );
    }
  };

  const handleCaptureCameraFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.92)
    );
    if (!blob) return;

    const rawUrl = URL.createObjectURL(blob);
    createdUrlsRef.current.push(rawUrl);

    const previewFile = await renderProcessedImageFile(rawUrl, 0, true, `scan-${Date.now()}`);
    const previewUrl = URL.createObjectURL(previewFile);
    createdUrlsRef.current.push(previewUrl);

    setPages((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        kind: 'IMAGE',
        name: `Captured Page ${prev.length + 1}`,
        rawUrl,
        previewUrl,
        rotation: 0,
        enhanced: true,
      },
    ]);
  };

  const handleAddFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0) return;

    setError(null);
    const nextPages: QueuedScanPage[] = [];

    for (const file of selected) {
      const lower = file.name.toLowerCase();
      if (file.type === 'application/pdf' || lower.endsWith('.pdf')) {
        nextPages.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          kind: 'PDF',
          name: file.name,
          pdfFile: file,
          rotation: 0,
          enhanced: false,
        });
      } else if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|tiff?)$/i.test(lower)) {
        const rawUrl = URL.createObjectURL(file);
        createdUrlsRef.current.push(rawUrl);
        nextPages.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          kind: 'IMAGE',
          name: file.name,
          rawUrl,
          previewUrl: rawUrl,
          rotation: 0,
          enhanced: false,
        });
      }
    }

    if (nextPages.length === 0) {
      setError('Please select scanned image files (JPG, PNG, WEBP, TIFF) or PDF pages.');
      return;
    }

    setPages((prev) => [...prev, ...nextPages]);
  };

  const updateImageTransform = async (
    pageId: string,
    nextRotation: 0 | 90 | 180 | 270,
    nextEnhanced: boolean
  ) => {
    const target = pages.find((p) => p.id === pageId);
    if (!target || target.kind !== 'IMAGE' || !target.rawUrl) return;
    try {
      const processed = await renderProcessedImageFile(
        target.rawUrl,
        nextRotation,
        nextEnhanced,
        target.name
      );
      const nextPreviewUrl = URL.createObjectURL(processed);
      createdUrlsRef.current.push(nextPreviewUrl);

      setPages((prev) =>
        prev.map((p) =>
          p.id === pageId
            ? {
                ...p,
                rotation: nextRotation,
                enhanced: nextEnhanced,
                previewUrl: nextPreviewUrl,
              }
            : p
        )
      );
    } catch {
      setError('Failed to process page transformation.');
    }
  };

  const handleMovePage = (idx: number, delta: -1 | 1) => {
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= pages.length) return;
    setPages((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleRemovePage = (pageId: string) => {
    setPages((prev) => prev.filter((p) => p.id !== pageId));
  };

  const handleAssembleAndSave = async () => {
    if (pages.length === 0) {
      setError('Add or capture at least one scanned page before saving.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    stopCamera();

    try {
      const uploadFiles: File[] = [];
      for (let i = 0; i < pages.length; i += 1) {
        const p = pages[i];
        if (p.kind === 'PDF' && p.pdfFile) {
          uploadFiles.push(p.pdfFile);
        } else if (p.kind === 'IMAGE' && p.rawUrl) {
          const processedFile = await renderProcessedImageFile(
            p.rawUrl,
            p.rotation,
            p.enhanced,
            `scan-page-${i + 1}`
          );
          uploadFiles.push(processedFile);
        }
      }

      const result = await lettersApi.scanToPdf({
        files: uploadFiles,
        filename: filename.trim() || undefined,
        drive_type: 'COMPANY',
        department_id: departmentId || undefined,
        letter_id: letterId,
        attachment_type: attachmentType,
        notes: notes?.trim() || undefined,
        extract_ocr: extractOcr,
      });

      await onComplete(result);
    } catch (err: unknown) {
      const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
      setError(
        typeof detail === 'string'
          ? detail
          : 'Failed to assemble and save scanned PDF document.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Hidden inputs for multi-image/PDF picker and mobile camera fallback */}
      <input
        ref={batchInputRef}
        type="file"
        multiple
        accept="image/*,.pdf"
        onChange={handleAddFiles}
        className="hidden"
      />
      <input
        ref={mobileCameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleAddFiles}
        className="hidden"
      />

      {/* Capture Source Bar */}
      <div className="p-3.5 rounded-xl border border-slate-200/90 bg-slate-50/70 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-slate-800">
              Multi-Page Scanner &amp; Document Capture
            </p>
            <p className="text-[13px] text-slate-500">
              Snap pages with your camera or select scanned images/PDFs to merge into one PDF.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isCameraOpen ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                leftIcon={<Camera className="w-4 h-4 text-blue-600" />}
                onClick={handleOpenCamera}
              >
                Use Camera
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                leftIcon={<X className="w-4 h-4" />}
                onClick={stopCamera}
              >
                Close Camera
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Upload className="w-4 h-4 text-slate-600" />}
              onClick={() => batchInputRef.current?.click()}
            >
              Add Scan Pages
            </Button>
          </div>
        </div>

        {/* Live Webcam / Document Camera View */}
        {isCameraOpen && (
          <div className="rounded-xl overflow-hidden border border-slate-300 bg-slate-950 space-y-2 p-2">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full max-h-64 object-contain rounded-lg bg-black"
            />
            <div className="flex items-center justify-between px-1 pb-1">
              <span className="text-[13px] text-slate-300">
                Hold physical letter steady, then capture page
              </span>
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<ScanLine className="w-4 h-4" />}
                onClick={handleCaptureCameraFrame}
              >
                Capture Page ({pages.length + 1})
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Queued Pages Grid */}
      {pages.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-slate-700">
              Queued Pages ({pages.length})
            </span>
            <button
              type="button"
              onClick={() => setPages([])}
              className="text-[13px] font-medium text-slate-500 hover:text-red-600 transition-colors"
            >
              Clear All
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-60 overflow-y-auto pr-1">
            {pages.map((page, index) => (
              <div
                key={page.id}
                className="rounded-xl border border-slate-200 bg-white p-2 flex flex-col gap-2"
              >
                <div className="relative h-28 rounded-lg bg-slate-100 overflow-hidden flex items-center justify-center">
                  {page.kind === 'IMAGE' && page.previewUrl ? (
                    <img
                      src={page.previewUrl}
                      alt={page.name}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <div className="flex flex-col items-center gap-1 px-2 text-center">
                      <FileText className="w-7 h-7 text-slate-500" />
                      <span className="text-xs font-medium text-slate-600 truncate max-w-full">
                        {page.name}
                      </span>
                    </div>
                  )}
                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-xs font-medium">
                    Page {index + 1}
                  </span>
                </div>

                {/* Page Controls */}
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => handleMovePage(index, -1)}
                      title="Move Left"
                      className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === pages.length - 1}
                      onClick={() => handleMovePage(index, 1)}
                      title="Move Right"
                      className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5">
                    {page.kind === 'IMAGE' && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            updateImageTransform(
                              page.id,
                              ((page.rotation + 90) % 360) as 0 | 90 | 180 | 270,
                              page.enhanced
                            )
                          }
                          title="Rotate 90 degrees"
                          className="p-1 rounded hover:bg-slate-100 text-slate-600"
                        >
                          <RotateCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateImageTransform(page.id, page.rotation, !page.enhanced)
                          }
                          title={
                            page.enhanced
                              ? 'Disable B&W document contrast filter'
                              : 'Enable B&W document contrast filter'
                          }
                          className={`p-1 rounded transition-colors ${
                            page.enhanced
                              ? 'bg-blue-50 text-blue-600'
                              : 'hover:bg-slate-100 text-slate-500'
                          }`}
                        >
                          <Contrast className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemovePage(page.id)}
                      title="Remove page"
                      className="p-1 rounded hover:bg-red-50 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Output Settings */}
      <div className="space-y-3 pt-1">
        <Input
          label="Merged PDF Filename"
          labelClassName={LETTER_LABEL_CLASS}
          placeholder="e.g. Inward_Letter_Scan.pdf"
          value={filename}
          onChange={(e) => setFilename(e.target.value)}
        />

        <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={extractOcr}
            onChange={(e) => setExtractOcr(e.target.checked)}
            className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4"
          />
          <span>Run OCR text extraction for search &amp; letter metadata suggestions</span>
        </label>
      </div>

      {/* Footer Actions */}
      <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
        {onCancel && (
          <Button variant="ghost" size="md" type="button" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button
          variant="primary"
          size="md"
          type="button"
          isLoading={isSubmitting}
          disabled={pages.length === 0 || isSubmitting}
          leftIcon={<ScanLine className="w-4 h-4" />}
          onClick={handleAssembleAndSave}
        >
          {submitLabel || `Save ${pages.length || ''} Page PDF & Attach`.trim()}
        </Button>
      </div>
    </div>
  );
};
