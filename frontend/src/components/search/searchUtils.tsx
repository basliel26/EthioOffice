import React from 'react';
import {
  Folder,
  FileText,
  FileSpreadsheet,
  Presentation,
  FileCode,
  Archive,
} from 'lucide-react';

/**
 * Safely renders a backend search highlight snippet containing `**match**` markers
 * into styled React `<mark>` elements without injecting raw HTML.
 */
export function renderHighlightSnippet(snippet?: string): React.ReactNode {
  if (!snippet) return null;

  const parts = snippet.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <mark
          key={index}
          className="bg-amber-100 text-slate-900 font-semibold px-1 rounded-xs"
        >
          {part.slice(2, -2)}
        </mark>
      );
    }
    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

export function getSearchFileIcon(
  name: string,
  isFolder: boolean,
  sizeClass: string = 'w-4 h-4'
): React.ReactNode {
  if (isFolder) {
    return <Folder className={`${sizeClass} text-blue-600 fill-blue-50/70 shrink-0`} />;
  }
  const lower = name.toLowerCase();
  if (lower.endsWith('.docx') || lower.endsWith('.doc') || lower.endsWith('.odt')) {
    return <FileText className={`${sizeClass} text-blue-600 shrink-0`} />;
  }
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv') || lower.endsWith('.ods')) {
    return <FileSpreadsheet className={`${sizeClass} text-emerald-600 shrink-0`} />;
  }
  if (lower.endsWith('.pptx') || lower.endsWith('.ppt') || lower.endsWith('.odp')) {
    return <Presentation className={`${sizeClass} text-amber-600 shrink-0`} />;
  }
  if (lower.endsWith('.pdf')) {
    return <FileText className={`${sizeClass} text-rose-600 shrink-0`} />;
  }
  if (lower.endsWith('.zip') || lower.endsWith('.tar') || lower.endsWith('.gz') || lower.endsWith('.rar')) {
    return <Archive className={`${sizeClass} text-slate-500 shrink-0`} />;
  }
  if (lower.endsWith('.json') || lower.endsWith('.xml') || lower.endsWith('.yaml') || lower.endsWith('.yml')) {
    return <FileCode className={`${sizeClass} text-slate-500 shrink-0`} />;
  }
  return <FileText className={`${sizeClass} text-slate-500 shrink-0`} />;
}

export function isOfficeEditableFile(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return ['docx', 'doc', 'xlsx', 'xls', 'csv', 'pptx', 'ppt', 'odt', 'ods', 'odp', 'rtf', 'txt', 'md'].includes(ext);
}

export function formatSearchBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function getDriveFolderRoute(driveType: string, folderId: string): string {
  const driveSegment = driveType === 'COMPANY' ? 'company' : 'personal';
  return `/drive/${driveSegment}?folderId=${encodeURIComponent(folderId)}`;
}
