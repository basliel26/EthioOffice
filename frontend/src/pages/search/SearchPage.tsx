import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search,
  FileText,
  Mail,
  Database,
  RefreshCw,
  Download,
  ExternalLink,
  RotateCcw,
  Tag as TagIcon,
  Building2,
  User as UserIcon,
  Calendar,
  FolderOpen,
  ArrowUpRight,
  ArrowDownLeft,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  X,
} from 'lucide-react';
import {
  searchApi,
  lettersApi,
  departmentsApi,
  tagsApi,
  filesApi,
} from '../../api/client';
import { useAuth } from '../../context/AuthContext';
import type {
  SearchResultItem,
  SearchFacets,
  SearchStatsResponse,
  SearchSuggestionItem,
  LetterRecord,
  DepartmentItem,
  TagItem,
  ReindexResponse,
} from '../../api/types';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { Tabs } from '../../components/ui/Tabs';
import {
  renderHighlightSnippet,
  getSearchFileIcon,
  isOfficeEditableFile,
  formatSearchBytes,
  getDriveFolderRoute,
} from '../../components/search/searchUtils';

type SearchScopeTab = 'ALL' | 'FILES' | 'LETTERS';

const PAGE_SIZE = 20;

export const SearchPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';

  // Form input & active search parameters
  const [inputQuery, setInputQuery] = useState(searchParams.get('q') || '');
  const [activeQuery, setActiveQuery] = useState(searchParams.get('q') || '');
  const [scopeTab, setScopeTab] = useState<SearchScopeTab>(() => {
    const param = searchParams.get('scope');
    return param === 'FILES' || param === 'LETTERS' ? param : 'ALL';
  });

  // Faceted Filters
  const [fileTypeFilter, setFileTypeFilter] = useState(searchParams.get('fileType') || '');
  const [driveTypeFilter, setDriveTypeFilter] = useState<'ALL' | 'PERSONAL' | 'COMPANY'>(() => {
    const param = searchParams.get('driveType');
    return param === 'PERSONAL' || param === 'COMPANY' ? param : 'ALL';
  });
  const [departmentFilter, setDepartmentFilter] = useState(searchParams.get('departmentId') || '');
  const [tagFilter, setTagFilter] = useState(searchParams.get('tag') || '');
  const [dateFrom, setDateFrom] = useState(searchParams.get('dateFrom') || '');
  const [dateTo, setDateTo] = useState(searchParams.get('dateTo') || '');
  const [sortBy, setSortBy] = useState(searchParams.get('sortBy') || 'relevance');
  const [offset, setOffset] = useState(0);

  // Reference metadata
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [tags, setTags] = useState<TagItem[]>([]);
  const [stats, setStats] = useState<SearchStatsResponse | null>(null);

  // Results state
  const [fileResults, setFileResults] = useState<SearchResultItem[]>([]);
  const [totalFileHits, setTotalFileHits] = useState(0);
  const [facets, setFacets] = useState<SearchFacets>({});
  const [letterResults, setLetterResults] = useState<LetterRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Autocomplete state
  const [suggestions, setSuggestions] = useState<SearchSuggestionItem[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const prevUrlQueryRef = useRef<string>(searchParams.get('q') || '');

  // Re-index feedback state
  const [isReindexing, setIsReindexing] = useState(false);
  const [reindexingFileId, setReindexingFileId] = useState<string | null>(null);
  const [reindexNotice, setReindexNotice] = useState<ReindexResponse | null>(null);

  // Load filter options and indexing health once
  const loadMetaAndStats = useCallback(async () => {
    try {
      const [depts, tagList, searchStats] = await Promise.all([
        departmentsApi.list().catch(() => []),
        tagsApi.list().catch(() => []),
        searchApi.getStats().catch(() => null),
      ]);
      setDepartments(depts);
      setTags(tagList);
      setStats(searchStats);
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    loadMetaAndStats();
  }, [loadMetaAndStats]);

  // Sync URL query param updates into local input state (e.g. from CommandPalette jump)
  useEffect(() => {
    const qParam = searchParams.get('q') || '';
    if (qParam !== prevUrlQueryRef.current) {
      prevUrlQueryRef.current = qParam;
      setInputQuery(qParam);
      setActiveQuery(qParam);
      setOffset(0);
    }
  }, [searchParams]);

  // Click-outside closes autocomplete dropdown
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowSuggestions(false);
      }
    };
    window.addEventListener('mousedown', handleClickOutside);
    return () => window.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Typeahead autocomplete suggestions
  useEffect(() => {
    const trimmed = inputQuery.trim();
    if (!trimmed || trimmed.length < 2) {
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const items = await searchApi.autocomplete(trimmed, 8);
        setSuggestions(items);
      } catch {
        setSuggestions([]);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [inputQuery]);

  const hasFileFilters = Boolean(
    fileTypeFilter ||
      driveTypeFilter !== 'ALL' ||
      departmentFilter ||
      tagFilter ||
      dateFrom ||
      dateTo
  );

  const hasAnyCriteria = Boolean(activeQuery.trim() || hasFileFilters);

  // Execute search when criteria or pagination change
  const executeSearch = useCallback(async () => {
    if (!hasAnyCriteria) {
      setFileResults([]);
      setTotalFileHits(0);
      setFacets({});
      setLetterResults([]);
      return;
    }

    setIsLoading(true);
    try {
      const q = activeQuery.trim() || undefined;
      const shouldFetchFiles = scopeTab === 'ALL' || scopeTab === 'FILES';
      const shouldFetchLetters =
        (scopeTab === 'ALL' || scopeTab === 'LETTERS') &&
        !fileTypeFilter &&
        driveTypeFilter === 'ALL' &&
        !tagFilter;

      const filePromise = shouldFetchFiles
        ? searchApi.search({
            q,
            file_type: fileTypeFilter || undefined,
            drive_type: driveTypeFilter === 'ALL' ? undefined : driveTypeFilter,
            department_id: departmentFilter || undefined,
            tag: tagFilter || undefined,
            date_from: dateFrom || undefined,
            date_to: dateTo || undefined,
            sort_by: sortBy,
            limit: PAGE_SIZE,
            offset,
          })
        : Promise.resolve(null);

      const letterPromise =
        shouldFetchLetters && (q || departmentFilter)
          ? lettersApi.list({
              search: q,
              department_id: departmentFilter || undefined,
              limit: 20,
            })
          : Promise.resolve([] as LetterRecord[]);

      const [fileResp, letterResp] = await Promise.all([filePromise, letterPromise]);

      if (fileResp) {
        setFileResults(fileResp.items);
        setTotalFileHits(fileResp.total_hits);
        setFacets(fileResp.facets || {});
      } else {
        setFileResults([]);
        setTotalFileHits(0);
        setFacets({});
      }

      setLetterResults(letterResp);
    } catch {
      setFileResults([]);
      setTotalFileHits(0);
      setLetterResults([]);
    } finally {
      setIsLoading(false);
    }
  }, [
    activeQuery,
    scopeTab,
    fileTypeFilter,
    driveTypeFilter,
    departmentFilter,
    tagFilter,
    dateFrom,
    dateTo,
    sortBy,
    offset,
    hasAnyCriteria,
  ]);

  useEffect(() => {
    executeSearch();
  }, [executeSearch]);

  const updateUrlAndQuery = (nextQ: string) => {
    const trimmed = nextQ.trim();
    setActiveQuery(trimmed);
    setOffset(0);
    setShowSuggestions(false);
    const params: Record<string, string> = {};
    if (trimmed) params.q = trimmed;
    if (scopeTab !== 'ALL') params.scope = scopeTab;
    if (fileTypeFilter) params.fileType = fileTypeFilter;
    if (driveTypeFilter !== 'ALL') params.driveType = driveTypeFilter;
    if (departmentFilter) params.departmentId = departmentFilter;
    if (tagFilter) params.tag = tagFilter;
    setSearchParams(params, { replace: true });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateUrlAndQuery(inputQuery);
  };

  const handleSelectSuggestion = (text: string) => {
    setInputQuery(text);
    updateUrlAndQuery(text);
  };

  const handleResetAll = () => {
    setInputQuery('');
    setActiveQuery('');
    setScopeTab('ALL');
    setFileTypeFilter('');
    setDriveTypeFilter('ALL');
    setDepartmentFilter('');
    setTagFilter('');
    setDateFrom('');
    setDateTo('');
    setSortBy('relevance');
    setOffset(0);
    setSearchParams({}, { replace: true });
  };

  const handleBulkReindex = async () => {
    setIsReindexing(true);
    setReindexNotice(null);
    try {
      const res = await searchApi.reindexAll(true);
      setReindexNotice(res);
      await Promise.all([loadMetaAndStats(), executeSearch()]);
    } catch {
      // ignore
    } finally {
      setIsReindexing(false);
    }
  };

  const handleReindexSingle = async (fileId: string) => {
    setReindexingFileId(fileId);
    try {
      await searchApi.reindexFile(fileId, true);
      await Promise.all([loadMetaAndStats(), executeSearch()]);
    } catch {
      // ignore
    } finally {
      setReindexingFileId(null);
    }
  };

  const totalCombinedHits = totalFileHits + letterResults.length;
  const totalPages = Math.max(1, Math.ceil(totalFileHits / PAGE_SIZE));
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;

  const scopeTabs = [
    { id: 'ALL', label: 'All Results', count: hasAnyCriteria ? totalCombinedHits : undefined },
    { id: 'FILES', label: 'Documents & Files', count: hasAnyCriteria ? totalFileHits : undefined },
    { id: 'LETTERS', label: 'Official Letters', count: hasAnyCriteria ? letterResults.length : undefined },
  ];

  const renderDirectionLabel = (direction: string) => {
    if (direction === 'INWARD') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
          <ArrowDownLeft className="w-3.5 h-3.5 text-slate-500" />
          Inward
        </span>
      );
    }
    if (direction === 'OUTWARD') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
          <ArrowUpRight className="w-3.5 h-3.5 text-slate-500" />
          Outward
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded">
        <FileText className="w-3.5 h-3.5 text-slate-500" />
        Memo
      </span>
    );
  };

  return (
    <div className="space-y-5 select-none font-sans">
      {/* Header & Index Coverage Summary */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight">
            Workspace Search
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Full-text search across documents, spreadsheets, presentations, and official letters
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {stats && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 text-xs text-slate-700 font-medium">
              <Database className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <span>
                {stats.indexed_files} of {stats.total_files} files indexed
              </span>
              <span className="text-slate-400">•</span>
              <span className="text-slate-500">
                {stats.total_words_indexed.toLocaleString()} words
              </span>
            </div>
          )}

          {isAdmin && (
            <Button
              variant="subtle"
              size="sm"
              leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isReindexing ? 'animate-spin' : ''}`} />}
              onClick={handleBulkReindex}
              disabled={isReindexing}
            >
              {isReindexing ? 'Indexing...' : 'Re-index All'}
            </Button>
          )}
        </div>
      </div>

      {/* Admin Reindex Confirmation Banner */}
      {reindexNotice && (
        <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              <strong className="font-semibold">Indexing complete:</strong> {reindexNotice.message}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setReindexNotice(null)}
            className="text-slate-400 hover:text-slate-700 p-1 rounded"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search Form with Typeahead Autocomplete */}
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1" ref={searchBoxRef}>
          <Input
            placeholder="Search document names, body text, tags, or letter subjects & reference numbers..."
            value={inputQuery}
            onChange={(e) => {
              const val = e.target.value;
              setInputQuery(val);
              if (val.trim().length < 2) {
                setSuggestions([]);
              }
              setShowSuggestions(true);
            }}
            onFocus={() => setShowSuggestions(true)}
            leftIcon={<Search className="w-4 h-4 text-slate-400" />}
            rightIcon={
              inputQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setInputQuery('');
                    setSuggestions([]);
                  }}
                  className="text-slate-400 hover:text-slate-700 p-0.5 rounded cursor-pointer"
                  aria-label="Clear search query"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : undefined
            }
          />

          {/* Typeahead Suggestions Popover */}
          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-1.5 rounded-xl bg-white shadow-xl border border-slate-200 py-1.5 z-40">
              <p className="px-3 py-1 text-xs font-semibold text-slate-400">
                Suggestions
              </p>
              {suggestions.map((item, idx) => (
                <button
                  key={`${item.type}-${item.text}-${idx}`}
                  type="button"
                  onClick={() => handleSelectSuggestion(item.text)}
                  className="w-full flex items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-slate-800 font-medium truncate">
                    {item.type === 'tag' ? (
                      <TagIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    <span className="truncate">{item.text}</span>
                  </span>
                  <span className="text-xs text-slate-400 capitalize ml-2 shrink-0">
                    {item.type}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <Button type="submit" variant="primary" size="md" leftIcon={<Search className="w-4 h-4" />}>
          Search
        </Button>
      </form>

      {/* Scope Tabs & Multi-Attribute Faceted Filters */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <Tabs
            items={scopeTabs}
            activeId={scopeTab}
            onChange={(id) => {
              setScopeTab(id as SearchScopeTab);
              setOffset(0);
            }}
          />

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500">Sort by:</span>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value);
                setOffset(0);
              }}
              aria-label="Sort search results"
              className="text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:border-slate-400"
            >
              <option value="relevance">Most Relevant</option>
              <option value="date_desc">Newest Updated</option>
              <option value="date_asc">Oldest Updated</option>
              <option value="name_asc">Name (A-Z)</option>
              <option value="name_desc">Name (Z-A)</option>
              <option value="size_desc">Largest First</option>
              <option value="size_asc">Smallest First</option>
            </select>
          </div>
        </div>

        {/* Facet Filter Bar */}
        {scopeTab !== 'LETTERS' && (
          <div className="flex flex-wrap items-center gap-2">
            {/* File Type */}
            <select
              value={fileTypeFilter}
              onChange={(e) => {
                setFileTypeFilter(e.target.value);
                setOffset(0);
              }}
              aria-label="Filter by file type"
              className="text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:border-slate-400"
            >
              <option value="">All File Types</option>
              <option value="document">
                Word Documents{facets.file_types?.document ? ` (${facets.file_types.document})` : ''}
              </option>
              <option value="spreadsheet">
                Spreadsheets{facets.file_types?.spreadsheet ? ` (${facets.file_types.spreadsheet})` : ''}
              </option>
              <option value="presentation">
                Presentations{facets.file_types?.presentation ? ` (${facets.file_types.presentation})` : ''}
              </option>
              <option value="pdf">
                PDF Documents{facets.file_types?.pdf ? ` (${facets.file_types.pdf})` : ''}
              </option>
              <option value="text">
                Plain Text{facets.file_types?.text ? ` (${facets.file_types.text})` : ''}
              </option>
              <option value="folder">
                Folders{facets.file_types?.folder ? ` (${facets.file_types.folder})` : ''}
              </option>
            </select>

            {/* Drive Partition */}
            <select
              value={driveTypeFilter}
              onChange={(e) => {
                setDriveTypeFilter(e.target.value as 'ALL' | 'PERSONAL' | 'COMPANY');
                setOffset(0);
              }}
              aria-label="Filter by drive partition"
              className="text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:border-slate-400"
            >
              <option value="ALL">All Drives</option>
              <option value="PERSONAL">
                Personal Drive{facets.drive_types?.PERSONAL ? ` (${facets.drive_types.PERSONAL})` : ''}
              </option>
              <option value="COMPANY">
                Company Drive{facets.drive_types?.COMPANY ? ` (${facets.drive_types.COMPANY})` : ''}
              </option>
            </select>

            {/* Department */}
            {departments.length > 0 && (
              <select
                value={departmentFilter}
                onChange={(e) => {
                  setDepartmentFilter(e.target.value);
                  setOffset(0);
                }}
                aria-label="Filter by department"
                className="text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:border-slate-400"
              >
                <option value="">All Departments</option>
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name} ({dept.code})
                  </option>
                ))}
              </select>
            )}

            {/* Tags */}
            {tags.length > 0 && (
              <select
                value={tagFilter}
                onChange={(e) => {
                  setTagFilter(e.target.value);
                  setOffset(0);
                }}
                aria-label="Filter by tag"
                className="text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:border-slate-400"
              >
                <option value="">All Tags</option>
                {tags.map((t) => (
                  <option key={t.id} value={t.name}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}

            {/* Updated Date Bounds */}
            <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs text-slate-600">
              <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDateFrom(e.target.value);
                  setOffset(0);
                }}
                aria-label="Updated from date"
                className="bg-transparent text-xs text-slate-700 focus:outline-none"
              />
              <span className="text-slate-400">-</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDateTo(e.target.value);
                  setOffset(0);
                }}
                aria-label="Updated to date"
                className="bg-transparent text-xs text-slate-700 focus:outline-none"
              />
            </div>

            {hasAnyCriteria && (
              <button
                type="button"
                onClick={handleResetAll}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Filters
              </button>
            )}
          </div>
        )}
      </div>

      {/* Search Results Body */}
      {!hasAnyCriteria ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-5">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Search className="w-5 h-5" />
          </div>
          <div className="max-w-md mx-auto space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">
              Search across your entire organization
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Enter a keyword above to search inside Word, PDF, Excel, PowerPoint, and text files as well as Official Letter Registry subjects, reference numbers, and notes.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {[
              { label: 'Word Documents', type: 'document' },
              { label: 'Spreadsheets', type: 'spreadsheet' },
              { label: 'Presentations', type: 'presentation' },
              { label: 'PDF Files', type: 'pdf' },
              { label: 'Folders', type: 'folder' },
            ].map((quick) => (
              <button
                key={quick.type}
                type="button"
                onClick={() => {
                  setScopeTab('FILES');
                  setFileTypeFilter(quick.type);
                  setOffset(0);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700 transition-colors"
              >
                {quick.label}
              </button>
            ))}
          </div>
        </div>
      ) : isLoading ? (
        <div className="bg-white rounded-xl border border-slate-200 py-20 text-center text-xs text-slate-500">
          Searching workspace records...
        </div>
      ) : totalCombinedHits === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 py-16 text-center space-y-2">
          <Search className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-medium text-slate-900">No matching results found</p>
          <p className="text-xs text-slate-500">
            Try different keywords or clear one of your active filters.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Official Letters Results */}
          {(scopeTab === 'ALL' || scopeTab === 'LETTERS') && letterResults.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 text-slate-400" />
                  <span>Official Letters ({letterResults.length})</span>
                </h2>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                {letterResults.map((letter) => (
                  <div
                    key={letter.id}
                    onClick={() => navigate(`/letters/${letter.id}`)}
                    className="p-4 hover:bg-slate-50/70 transition-colors cursor-pointer flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-slate-800 bg-slate-100 px-2 py-0.5 rounded">
                          {letter.reference_number}
                        </span>
                        {renderDirectionLabel(letter.direction)}
                        <Badge variant="neutral">{letter.status.replace('_', ' ')}</Badge>
                        {letter.department_name && (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                            <Building2 className="w-3.5 h-3.5 text-slate-400" />
                            {letter.department_name}
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-medium text-slate-900 truncate">
                        {letter.subject}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>From: {letter.sender_entity}</span>
                        <span>•</span>
                        <span>To: {letter.recipient_entity}</span>
                        <span>•</span>
                        <span>Date: {letter.date_gc}</span>
                      </div>
                    </div>

                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Documents & Files Results */}
          {(scopeTab === 'ALL' || scopeTab === 'FILES') && fileResults.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider flex items-center gap-2">
                  <FileText className="w-3.5 h-3.5 text-slate-400" />
                  <span>Documents & Files ({totalFileHits})</span>
                </h2>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                {fileResults.map((item) => (
                  <div
                    key={item.file_id}
                    className="p-4 hover:bg-slate-50/70 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {getSearchFileIcon(item.name, item.is_folder, 'w-4 h-4')}
                        <button
                          type="button"
                          onClick={() => {
                            if (item.is_folder) {
                              navigate(getDriveFolderRoute(item.drive_type, item.file_id));
                            } else if (isOfficeEditableFile(item.name)) {
                              navigate(`/editor/${item.file_id}`);
                            } else {
                              filesApi.downloadFile(item.file_id, item.name);
                            }
                          }}
                          className="text-sm font-medium text-slate-900 hover:text-blue-600 transition-colors truncate text-left"
                        >
                          {item.name}
                        </button>
                        <span className="text-xs font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                          {item.drive_type === 'COMPANY' ? 'Company Drive' : 'Personal Drive'}
                        </span>
                        {item.department_name && (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                            <Building2 className="w-3.5 h-3.5 text-slate-400" />
                            {item.department_name}
                          </span>
                        )}
                      </div>

                      {item.highlight_snippet && (
                        <p className="text-xs text-slate-600 leading-relaxed line-clamp-2 pl-6">
                          {renderHighlightSnippet(item.highlight_snippet)}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 pl-6">
                        {item.owner_name && (
                          <span className="inline-flex items-center gap-1">
                            <UserIcon className="w-3.5 h-3.5 text-slate-400" />
                            {item.owner_name}
                          </span>
                        )}
                        <span>{item.is_folder ? 'Folder' : formatSearchBytes(item.size_bytes)}</span>
                        <span>Updated {new Date(item.updated_at).toLocaleDateString()}</span>
                        {item.tags.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            {item.tags.map((tagName) => (
                              <span
                                key={tagName}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs"
                              >
                                <TagIcon className="w-3 h-3 text-slate-400" />
                                {tagName}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Item Actions */}
                    <div className="flex items-center gap-1.5 shrink-0 pl-6 sm:pl-0">
                      {item.is_folder ? (
                        <Button
                          variant="subtle"
                          size="sm"
                          leftIcon={<FolderOpen className="w-3.5 h-3.5" />}
                          onClick={() => navigate(getDriveFolderRoute(item.drive_type, item.file_id))}
                        >
                          Open Folder
                        </Button>
                      ) : (
                        <>
                          {isOfficeEditableFile(item.name) && (
                            <Button
                              variant="subtle"
                              size="sm"
                              leftIcon={<ExternalLink className="w-3.5 h-3.5" />}
                              onClick={() => navigate(`/editor/${item.file_id}`)}
                            >
                              Open in Editor
                            </Button>
                          )}
                          <Button
                            variant="subtle"
                            size="sm"
                            leftIcon={<Download className="w-3.5 h-3.5" />}
                            onClick={() => filesApi.downloadFile(item.file_id, item.name)}
                          >
                            Download
                          </Button>
                          {isAdmin && (
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Re-index file contents"
                              onClick={() => handleReindexSingle(item.file_id)}
                              disabled={reindexingFileId === item.file_id}
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 text-slate-500 ${
                                  reindexingFileId === item.file_id ? 'animate-spin' : ''
                                }`}
                              />
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Pagination Controls */}
              {totalFileHits > PAGE_SIZE && (
                <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
                  <span>
                    Showing {offset + 1}-{Math.min(offset + PAGE_SIZE, totalFileHits)} of {totalFileHits} files
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="subtle"
                      size="sm"
                      leftIcon={<ChevronLeft className="w-3.5 h-3.5" />}
                      disabled={currentPage <= 1}
                      onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                    >
                      Previous
                    </Button>
                    <span className="px-2 font-medium text-slate-700">
                      Page {currentPage} of {totalPages}
                    </span>
                    <Button
                      variant="subtle"
                      size="sm"
                      rightIcon={<ChevronRight className="w-3.5 h-3.5" />}
                      disabled={currentPage >= totalPages}
                      onClick={() => setOffset(offset + PAGE_SIZE)}
                    >
                      Next
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
