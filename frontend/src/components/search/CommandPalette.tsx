import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Mail,
  Loader2,
  X,
  Folder,
  ArrowRight,
  Tag as TagIcon,
  FileText,
} from 'lucide-react';
import { searchApi, filesApi } from '../../api/client';
import { useSearchScope } from '../../context/SearchContext';
import type {
  SearchResultItem,
  UnifiedSearchLetterItem,
  SearchSuggestionItem,
} from '../../api/types';
import {
  renderHighlightSnippet,
  getSearchFileIcon,
  isOfficeEditableFile,
  formatSearchBytes,
  getDriveFolderRoute,
} from './searchUtils';

type PaletteEntry =
  | { kind: 'doc'; doc: SearchResultItem }
  | { kind: 'letter'; letter: UnifiedSearchLetterItem }
  | { kind: 'all' };

export const CommandPalette: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scopedFolder, setScopedFolder] = useState<{ folderId: string | null; folderName: string | null } | null>(null);
  const [results, setResults] = useState<{
    documents: SearchResultItem[];
    letters: UnifiedSearchLetterItem[];
    total_hits: number;
  }>({
    documents: [],
    letters: [],
    total_hits: 0,
  });
  const [suggestions, setSuggestions] = useState<SearchSuggestionItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const { scope } = useSearchScope();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      } else if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      if (scope.folderId && scope.folderName) {
        setScopedFolder({ folderId: scope.folderId, folderName: scope.folderName });
      } else {
        setScopedFolder(null);
      }
      setTimeout(() => inputRef.current?.focus(), 50);
    } else {
      setQuery('');
      setResults({ documents: [], letters: [], total_hits: 0 });
      setSuggestions([]);
      setSelectedIndex(0);
    }
  }, [isOpen, scope]);

  // Debounced unified search & typeahead suggestions
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults({ documents: [], letters: [], total_hits: 0 });
      setSuggestions([]);
      setIsLoading(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const [unifiedRes, suggestRes] = await Promise.all([
          searchApi.unified(trimmed, scopedFolder?.folderId || undefined, 8),
          trimmed.length >= 2 ? searchApi.autocomplete(trimmed, 4).catch(() => []) : Promise.resolve([]),
        ]);
        setResults({
          documents: unifiedRes.documents || [],
          letters: unifiedRes.letters || [],
          total_hits: unifiedRes.total_hits || 0,
        });
        setSuggestions(suggestRes);
        setSelectedIndex(0);
      } catch {
        // ignore transient search errors
      } finally {
        setIsLoading(false);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [query, scopedFolder]);

  if (!isOpen) return null;

  const docs = results.documents.slice(0, 6);
  const letters = results.letters.slice(0, 5);
  const trimmedQuery = query.trim();

  const entries: PaletteEntry[] = [
    ...docs.map((doc): PaletteEntry => ({ kind: 'doc', doc })),
    ...letters.map((letter): PaletteEntry => ({ kind: 'letter', letter })),
    ...(trimmedQuery ? [{ kind: 'all' as const }] : []),
  ];

  const handleOpenDocument = (doc: SearchResultItem) => {
    setIsOpen(false);
    if (doc.is_folder) {
      navigate(getDriveFolderRoute(doc.drive_type, doc.file_id));
    } else if (isOfficeEditableFile(doc.name)) {
      navigate(`/editor/${doc.file_id}`);
    } else {
      navigate(`/search?q=${encodeURIComponent(doc.name)}&scope=FILES`);
      filesApi.downloadFile(doc.file_id, doc.name).catch(() => {});
    }
  };

  const handleOpenLetter = (letter: UnifiedSearchLetterItem) => {
    setIsOpen(false);
    navigate(`/letters/${letter.id}`);
  };

  const handleOpenFullSearch = () => {
    setIsOpen(false);
    const qUrl = trimmedQuery ? `/search?q=${encodeURIComponent(trimmedQuery)}` : '/search';
    navigate(qUrl);
  };

  const activateEntry = (entry: PaletteEntry | undefined) => {
    if (!entry) {
      handleOpenFullSearch();
      return;
    }
    if (entry.kind === 'doc') {
      handleOpenDocument(entry.doc);
    } else if (entry.kind === 'letter') {
      handleOpenLetter(entry.letter);
    } else {
      handleOpenFullSearch();
    }
  };

  const totalHits = docs.length + letters.length;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-14 sm:pt-20 p-3 sm:p-4 select-none">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
        onClick={() => setIsOpen(false)}
      />

      {/* Palette Container */}
      <div className="relative w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden z-10 animate-scale-up font-sans">
        {/* Search Input Bar */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-slate-100 bg-slate-50/70">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />

          {/* Folder Scope Chip */}
          {scopedFolder?.folderId && (
            <div className="flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 text-xs font-medium shrink-0">
              <Folder className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span className="truncate max-w-[140px] sm:max-w-[180px]">{scopedFolder.folderName}</span>
              <button
                type="button"
                onClick={() => setScopedFolder(null)}
                className="text-slate-500 hover:text-slate-900 p-0.5 rounded hover:bg-slate-300/60 transition-colors ml-0.5"
                title="Clear folder filter and search all documents"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          <input
            ref={inputRef}
            type="text"
            placeholder={
              scopedFolder?.folderId
                ? `Search inside ${scopedFolder.folderName}...`
                : 'Search documents, spreadsheets, letters, or tags...'
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && !query && scopedFolder) {
                setScopedFolder(null);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (entries.length > 0) {
                  setSelectedIndex((prev) => (prev + 1) % entries.length);
                }
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (entries.length > 0) {
                  setSelectedIndex((prev) => (prev - 1 + entries.length) % entries.length);
                }
              } else if (e.key === 'Enter') {
                e.preventDefault();
                if (entries.length > 0 && selectedIndex < entries.length) {
                  activateEntry(entries[selectedIndex]);
                } else {
                  handleOpenFullSearch();
                }
              }
            }}
            className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />

          {isLoading ? (
            <Loader2 className="w-4 h-4 text-slate-500 animate-spin shrink-0" />
          ) : query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-slate-400 hover:text-slate-700 p-1 rounded-md hover:bg-slate-200/60 transition-colors"
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="text-xs bg-white text-slate-500 px-2 py-0.5 rounded-md font-mono border border-slate-200">
              ESC
            </kbd>
          )}
        </div>

        {/* Autocomplete Suggestion Chips */}
        {trimmedQuery && suggestions.length > 0 && (
          <div className="flex items-center gap-1.5 px-4 py-2 bg-slate-50/40 border-b border-slate-100 overflow-x-auto">
            <span className="text-xs text-slate-400 shrink-0">Suggestions:</span>
            {suggestions.map((s, i) => (
              <button
                key={`${s.type}-${s.text}-${i}`}
                type="button"
                onClick={() => setQuery(s.text)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-xs text-slate-700 shrink-0 transition-colors"
              >
                {s.type === 'tag' ? (
                  <TagIcon className="w-3 h-3 text-slate-400" />
                ) : (
                  <FileText className="w-3 h-3 text-slate-400" />
                )}
                <span className="truncate max-w-[180px]">{s.text}</span>
              </button>
            ))}
          </div>
        )}

        {/* Results List */}
        <div className="max-h-96 overflow-y-auto p-2 divide-y divide-slate-100">
          {!trimmedQuery && (
            <div className="py-10 px-4 text-center space-y-2">
              <p className="text-xs font-medium text-slate-600">
                Type keywords to search across Drive files and Official Letters, or open Workspace Search for filters.
              </p>
              <button
                type="button"
                onClick={handleOpenFullSearch}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-800 transition-colors"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Open Workspace Search</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {trimmedQuery && !isLoading && totalHits === 0 && (
            <div className="py-10 text-center space-y-2">
              <p className="text-xs text-slate-500">No matching files or letters found.</p>
            </div>
          )}

          {/* Documents Group */}
          {docs.length > 0 && (
            <div className="py-1.5">
              <p className="px-3 text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Documents & Files ({docs.length})
              </p>
              {docs.map((doc, idx) => {
                const isSelected = selectedIndex === idx;
                return (
                  <button
                    key={doc.file_id}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => handleOpenDocument(doc)}
                    className={`w-full flex items-start justify-between px-3 py-2 text-left rounded-xl transition-colors ${
                      isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1 pr-3">
                      <div className="mt-0.5">{getSearchFileIcon(doc.name, doc.is_folder, 'w-4 h-4')}</div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {doc.name}
                        </p>
                        {doc.highlight_snippet && (
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {renderHighlightSnippet(doc.highlight_snippet)}
                          </p>
                        )}
                      </div>
                    </div>
                    <span className="text-xs text-slate-500 ml-2 shrink-0 mt-0.5">
                      {doc.is_folder ? 'Folder' : formatSearchBytes(doc.size_bytes)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Letters Group */}
          {letters.length > 0 && (
            <div className="py-1.5">
              <p className="px-3 text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">
                Official Letters ({letters.length})
              </p>
              {letters.map((letter, idx) => {
                const entryIdx = docs.length + idx;
                const isSelected = selectedIndex === entryIdx;
                return (
                  <button
                    key={letter.id}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(entryIdx)}
                    onClick={() => handleOpenLetter(letter)}
                    className={`w-full flex items-start justify-between px-3 py-2 text-left rounded-xl transition-colors ${
                      isSelected ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1 pr-3">
                      <Mail className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {letter.subject}
                        </p>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {letter.reference_number} • {letter.sender_entity}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-slate-500 ml-2 shrink-0 mt-0.5">
                      {letter.date_gc}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer: Jump to Dedicated Workspace Search */}
        {trimmedQuery && (
          <div className="px-3 py-2 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
            <button
              type="button"
              onMouseEnter={() => setSelectedIndex(entries.length - 1)}
              onClick={handleOpenFullSearch}
              className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                selectedIndex === entries.length - 1
                  ? 'bg-slate-200/70 text-slate-900'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2">
                <Search className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  View all results & filters for &quot;{trimmedQuery}&quot;
                  {results.total_hits > 0 ? ` (${results.total_hits})` : ''}
                </span>
              </span>
              <span className="inline-flex items-center gap-1 text-slate-500">
                Open Workspace Search
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
