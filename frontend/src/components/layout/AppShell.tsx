import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  HardDrive,
  Users2,
  Share2,
  Star,
  Clock,
  Trash2,
  Mail,
  ChevronDown,
  ChevronRight,
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  Shield,
  FileCheck,
  Search,
  LogOut,
  Building2,
  FolderKanban,
  Database,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSearchScope } from '../../context/SearchContext';
import { filesApi } from '../../api/client';
import { NotificationDropdown } from './NotificationDropdown';
import { DualCalendarDropdown } from './DualCalendarDropdown';
import type { StorageAnalytics } from '../../api/types';

export const AppShell: React.FC = () => {
  const { user, logout } = useAuth();
  const { scope } = useSearchScope();
  const navigate = useNavigate();
  const location = useLocation();

  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isLettersOpen, setIsLettersOpen] = useState(() => location.pathname.startsWith('/letters'));
  const [analytics, setAnalytics] = useState<StorageAnalytics | null>(null);

  useEffect(() => {
    const loadStorage = async () => {
      try {
        const data = await filesApi.getAnalytics();
        setAnalytics(data);
      } catch {
        // non-fatal
      }
    };
    loadStorage();
  }, []);

  // Close mobile drawer on route change
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const getPageTitle = (path: string): string => {
    if (path.startsWith('/search')) return 'Workspace Search';
    if (path.startsWith('/drive/personal')) return 'Personal Drive';
    if (path.startsWith('/drive/company')) return 'Company Drive';
    if (path.startsWith('/drive/shared')) return 'Shared with me';
    if (path.startsWith('/drive/starred')) return 'Starred Documents';
    if (path.startsWith('/drive/recent')) return 'Recent Activity';
    if (path.startsWith('/drive/trash')) return 'Recycle Bin';
    if (path.startsWith('/letters/inward')) return 'Inward Letters';
    if (path.startsWith('/letters/outward')) return 'Outward Letters';
    if (path.startsWith('/letters/memos')) return 'Internal Memos';
    if (path.startsWith('/letters')) return 'Letter Registry';
    if (path.startsWith('/admin/organization')) return 'Organization Profile';
    if (path.startsWith('/admin/audit')) return 'Audit Ledger & Compliance';
    if (path.startsWith('/admin/users')) return 'Employee Directory';
    if (path.startsWith('/profile')) return 'User Profile';
    return 'Workspace';
  };

  const navItemClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 px-3 py-2.5 text-sm font-semibold rounded-xl transition-all duration-150 select-none ${
      isCollapsed ? 'md:justify-center md:px-2 md:py-2.5' : ''
    } ${
      isActive
        ? 'bg-blue-50 text-blue-700 shadow-2xs font-bold'
        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 font-medium'
    }`;

  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
  const canViewStorage = isAdmin || user?.role === 'MANAGER';

  const formatBytes = (bytes: number) => {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const usedBytes = analytics?.total_used_bytes || 0;
  const quotaBytes = analytics?.storage_limit_bytes || 100 * 1024 * 1024 * 1024;
  const percentageUsed = Math.min(100, Math.round((usedBytes / quotaBytes) * 100));

  return (
    <div className="h-screen w-full flex bg-slate-50/70 font-sans text-slate-900 antialiased overflow-hidden">
      {/* Mobile Drawer Backdrop */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs z-40 md:hidden transition-opacity"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Collapsible / Responsive Left Sidebar */}
      <aside
        className={`bg-white border-r border-slate-200/80 flex flex-col shrink-0 h-full shadow-2xs transition-all duration-200 ease-in-out
          fixed inset-y-0 left-0 z-50 md:static md:h-full
          ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
          ${isCollapsed ? 'md:w-18 w-64' : 'w-64'}
        `}
      >
        {/* Organization Brand Header (Company Logo collapses/expands sidebar) */}
        <div
          className={`p-4 flex items-center border-b border-slate-100 shrink-0 ${
            isCollapsed ? 'md:justify-center justify-between' : 'justify-between'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="w-10 h-10 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200/80 text-blue-600 flex items-center justify-center font-bold text-xs tracking-wider shrink-0 shadow-xs transition-all active:scale-95 cursor-pointer focus:outline-none"
              title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              <FolderKanban className="w-5 h-5 text-blue-600" />
            </button>
            <div className={`min-w-0 flex-1 ${isCollapsed ? 'md:hidden' : ''}`}>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate tracking-tight font-sans">
                {user?.organization.name || 'Wine Technologies'}
              </h2>
            </div>
          </div>

          {/* Mobile close button */}
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen(false)}
            className="md:hidden p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
            title="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Items (Windows Explorer Organization) */}
        <div className="flex-1 overflow-y-auto p-3 space-y-5 min-h-0">
          {/* Quick Access Section */}
            <div>
              <p className={`px-3 text-xs font-bold text-slate-400 uppercase tracking-wider mb-2.5 ${isCollapsed ? 'md:hidden' : ''}`}>
                Quick Access
              </p>
              <nav className="space-y-1">
                <NavLink to="/search" className={navItemClass} title="Workspace Search">
                  <Search className="w-[18px] h-[18px] shrink-0" />
                  <span className={isCollapsed ? 'md:hidden' : ''}>Search</span>
                </NavLink>
                <NavLink
                  to="/drive/starred"
                  className={navItemClass}
                  title="Starred"
                  onClick={() => window.dispatchEvent(new CustomEvent('ethiooffice-nav-root', { detail: { targetMode: 'STARRED' } }))}
                >
                  <Star className="w-[18px] h-[18px] shrink-0" />
                  <span className={isCollapsed ? 'md:hidden' : ''}>Starred</span>
                </NavLink>
                <NavLink
                  to="/drive/recent"
                  className={navItemClass}
                  title="Recent"
                  onClick={() => window.dispatchEvent(new CustomEvent('ethiooffice-nav-root', { detail: { targetMode: 'RECENT' } }))}
                >
                  <Clock className="w-[18px] h-[18px] shrink-0" />
                  <span className={isCollapsed ? 'md:hidden' : ''}>Recent</span>
                </NavLink>
              </nav>
            </div>

            {/* Drives & Locations Section */}
            <div>
              <p className={`px-3 text-xs font-bold text-slate-400 uppercase tracking-wider mb-2.5 ${isCollapsed ? 'md:hidden' : ''}`}>
                Drives & Locations
              </p>
              <nav className="space-y-1">
                <NavLink
                  to="/drive/personal"
                  className={navItemClass}
                  title="Personal Drive"
                  onClick={() => window.dispatchEvent(new CustomEvent('ethiooffice-nav-root', { detail: { targetMode: 'PERSONAL' } }))}
                >
                  <HardDrive className="w-[18px] h-[18px] shrink-0" />
                  <span className={isCollapsed ? 'md:hidden' : ''}>Personal Drive</span>
                </NavLink>
                <NavLink
                  to="/drive/company"
                  className={navItemClass}
                  title="Company Drive"
                  onClick={() => window.dispatchEvent(new CustomEvent('ethiooffice-nav-root', { detail: { targetMode: 'COMPANY' } }))}
                >
                  <Building2 className="w-[18px] h-[18px] shrink-0" />
                  <span className={isCollapsed ? 'md:hidden' : ''}>Company Drive</span>
                </NavLink>
                <NavLink
                  to="/drive/shared"
                  className={navItemClass}
                  title="Shared with me"
                  onClick={() => window.dispatchEvent(new CustomEvent('ethiooffice-nav-root', { detail: { targetMode: 'SHARED' } }))}
                >
                  <Share2 className="w-[18px] h-[18px] shrink-0" />
                  <span className={isCollapsed ? 'md:hidden' : ''}>Shared with me</span>
                </NavLink>
                <NavLink
                  to="/drive/trash"
                  className={navItemClass}
                  title="Recycle Bin"
                  onClick={() => window.dispatchEvent(new CustomEvent('ethiooffice-nav-root', { detail: { targetMode: 'TRASH' } }))}
                >
                  <Trash2 className="w-[18px] h-[18px] shrink-0" />
                  <span className={isCollapsed ? 'md:hidden' : ''}>Recycle Bin</span>
                </NavLink>
              </nav>
            </div>

            {/* Official Letters Section */}
            <div>
              <p className={`px-3 text-xs font-bold text-slate-400 uppercase tracking-wider mb-2.5 ${isCollapsed ? 'md:hidden' : ''}`}>
                Correspondence
              </p>
              <nav className="space-y-1">
                {isCollapsed ? (
                  <NavLink to="/letters" className={navItemClass} title="Letter Registry">
                    <Mail className="w-[18px] h-[18px] shrink-0" />
                  </NavLink>
                ) : (
                  <div>
                    <div
                      className={`flex items-center rounded-xl transition-all duration-150 ${
                        location.pathname.startsWith('/letters')
                          ? 'bg-blue-50/70 text-blue-700'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
                      }`}
                    >
                      <NavLink
                        to="/letters"
                        onClick={() => setIsLettersOpen(true)}
                        className="flex-1 flex items-center gap-3 px-3 py-2.5 text-sm font-semibold min-w-0"
                        title="Letter Registry"
                      >
                        <Mail className="w-[18px] h-[18px] shrink-0" />
                        <span className="truncate">Letter Registry</span>
                      </NavLink>
                      <button
                        type="button"
                        onClick={() => setIsLettersOpen((prev) => !prev)}
                        aria-label={isLettersOpen ? 'Collapse letter folders' : 'Expand letter folders'}
                        className="p-2 mr-1 rounded-lg hover:bg-blue-100/60 text-current transition-colors cursor-pointer"
                      >
                        {isLettersOpen ? (
                          <ChevronDown className="w-4 h-4 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 shrink-0" />
                        )}
                      </button>
                    </div>

                    {isLettersOpen && (
                      <div className="mt-1 ml-4 pl-2.5 border-l border-slate-200/80 space-y-0.5">
                        <NavLink
                          to="/letters"
                          end
                          className={({ isActive }) =>
                            `flex items-center gap-2.5 px-3 py-2 text-[13px] rounded-xl transition-all ${
                              isActive
                                ? 'bg-blue-50 text-blue-700 font-semibold'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 font-medium'
                            }`
                          }
                        >
                          <Mail className="w-4 h-4 shrink-0" />
                          <span>All Correspondence</span>
                        </NavLink>
                        <NavLink
                          to="/letters/inward"
                          className={({ isActive }) =>
                            `flex items-center gap-2.5 px-3 py-2 text-[13px] rounded-xl transition-all ${
                              isActive
                                ? 'bg-blue-50 text-blue-700 font-semibold'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 font-medium'
                            }`
                          }
                        >
                          <ArrowDownLeft className="w-4 h-4 shrink-0" />
                          <span>Inward Letters</span>
                        </NavLink>
                        <NavLink
                          to="/letters/outward"
                          className={({ isActive }) =>
                            `flex items-center gap-2.5 px-3 py-2 text-[13px] rounded-xl transition-all ${
                              isActive
                                ? 'bg-blue-50 text-blue-700 font-semibold'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 font-medium'
                            }`
                          }
                        >
                          <ArrowUpRight className="w-4 h-4 shrink-0" />
                          <span>Outward Letters</span>
                        </NavLink>
                        <NavLink
                          to="/letters/memos"
                          className={({ isActive }) =>
                            `flex items-center gap-2.5 px-3 py-2 text-[13px] rounded-xl transition-all ${
                              isActive
                                ? 'bg-blue-50 text-blue-700 font-semibold'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 font-medium'
                            }`
                          }
                        >
                          <FileText className="w-4 h-4 shrink-0" />
                          <span>Internal Memos</span>
                        </NavLink>
                      </div>
                    )}
                  </div>
                )}
              </nav>
            </div>

            {/* Admin Section */}
            {isAdmin && (
              <div>
                <p className={`px-3 text-xs font-bold text-slate-400 uppercase tracking-wider mb-2.5 ${isCollapsed ? 'md:hidden' : ''}`}>
                  Administration
                </p>
                <nav className="space-y-1">
                  <NavLink to="/admin/organization" className={navItemClass} title="Organization Profile">
                    <Shield className="w-[18px] h-[18px] shrink-0" />
                    <span className={isCollapsed ? 'md:hidden' : ''}>Organization Profile</span>
                  </NavLink>
                  <NavLink to="/admin/audit" className={navItemClass} title="Audit Ledger">
                    <FileCheck className="w-[18px] h-[18px] shrink-0" />
                    <span className={isCollapsed ? 'md:hidden' : ''}>Audit Ledger</span>
                  </NavLink>
                  <NavLink to="/admin/users" className={navItemClass} title="Employee Directory">
                    <Users2 className="w-[18px] h-[18px] shrink-0" />
                    <span className={isCollapsed ? 'md:hidden' : ''}>Employee Directory</span>
                  </NavLink>
                </nav>
              </div>
            )}
        </div>

        {/* Bottom Section: Storage Quota Meter + User Card */}
        <div className="p-3 border-t border-slate-100 bg-white space-y-2.5 shrink-0">
          {/* Storage Quota Bar (Restricted to Company Admin, Super Admin, and Department Managers) */}
          {canViewStorage && (
            <div className={isCollapsed ? 'hidden md:block' : ''}>
              {isCollapsed ? (
                <div className="flex justify-center py-1" title={`Storage: ${percentageUsed}% used`}>
                  <Database className="w-4 h-4 text-blue-600" />
                </div>
              ) : (
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5 text-blue-600" />
                      <span>Storage</span>
                    </span>
                    <span className="text-slate-500 font-medium">{percentageUsed}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full transition-all duration-300"
                      style={{ width: `${percentageUsed}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-slate-400">
                    {formatBytes(usedBytes)} of {formatBytes(quotaBytes)} used
                  </p>
                </div>
              )}
            </div>
          )}

          {/* User Profile Card */}
          <div
            className={`flex items-center rounded-xl hover:bg-slate-50 transition-colors border border-transparent hover:border-slate-100 ${
              isCollapsed ? 'md:justify-center md:p-1 justify-between p-2' : 'justify-between p-2'
            }`}
          >
            <NavLink to="/profile" className="flex items-center gap-2.5 min-w-0 flex-1" title={user?.full_name}>
              <div className="w-8 h-8 rounded-full bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center font-bold text-xs shrink-0">
                {user?.full_name?.slice(0, 1).toUpperCase() || 'U'}
              </div>
              <div className={`min-w-0 flex-1 text-left ${isCollapsed ? 'md:hidden' : ''}`}>
                <p className="text-xs font-bold text-slate-900 truncate">{user?.full_name}</p>
                <p className="text-[10px] text-slate-400 font-medium truncate">{user?.email}</p>
              </div>
            </NavLink>
            <button
              onClick={handleLogout}
              className={`p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-slate-100 transition-colors shrink-0 ${
                isCollapsed ? 'md:hidden' : ''
              }`}
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Top Header Bar */}
        <header className="h-14 bg-white border-b border-slate-200/80 px-2.5 sm:px-4 md:px-6 flex items-center justify-between shrink-0 z-30 shadow-2xs gap-1.5 sm:gap-3 w-full min-w-0">
          {/* Left: Mobile Menu Toggle + Page Title (Pure English & Prominent) */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 shrink">
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="md:hidden p-1.5 sm:p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors focus:outline-none shrink-0"
              title="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <h1 className="text-sm sm:text-base md:text-lg lg:text-xl font-bold text-slate-900 tracking-tight truncate min-w-0">
              {getPageTitle(location.pathname)}
            </h1>
          </div>

          {/* Center: Search Bar (Fluid & Gracefully Collapsing) */}
          <div className="flex-1 max-w-xs md:max-w-md mx-1 sm:mx-2 md:mx-4 min-w-0 flex justify-center">
            {/* Full search button on sm and up */}
            <button
              onClick={() => {
                const event = new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true });
                window.dispatchEvent(event);
              }}
              className="hidden sm:flex w-full items-center justify-between px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-slate-100/80 hover:bg-slate-200/70 border border-slate-200/60 text-slate-500 hover:text-slate-800 transition-all text-xs font-medium shadow-2xs min-w-0"
            >
              <div className="flex items-center gap-2 truncate min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                {scope.folderId && scope.folderName ? (
                  <>
                    <span className="truncate hidden md:inline text-blue-600 font-medium">Search in &quot;{scope.folderName}&quot;...</span>
                    <span className="truncate md:hidden text-blue-600 font-medium">Search folder...</span>
                  </>
                ) : (
                  <>
                    <span className="truncate hidden md:inline">Search documents, files, letters...</span>
                    <span className="truncate md:hidden">Search...</span>
                  </>
                )}
              </div>
              <kbd className="hidden lg:inline-block text-[10px] bg-white text-slate-400 px-1.5 py-0.5 rounded-md shadow-2xs font-mono ml-2 border border-slate-200/60 shrink-0">
                Ctrl+K
              </kbd>
            </button>

            {/* Compact search icon button on narrow mobile < sm */}
            <button
              onClick={() => {
                const event = new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true });
                window.dispatchEvent(event);
              }}
              className="sm:hidden p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors shrink-0"
              title="Search (Ctrl+K)"
            >
              <Search className="w-4 h-4" />
            </button>
          </div>

          {/* Right: Dual Calendar Popover + Notification Dropdown */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Interactive Dual Calendar Dropdown */}
            <DualCalendarDropdown />

            {/* Notification Dropdown */}
            <NotificationDropdown />
          </div>
        </header>

        {/* Page Content Canvas */}
        <main className="flex-1 pt-1 sm:pt-1.5 px-3 sm:px-6 pb-6 overflow-y-auto min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
