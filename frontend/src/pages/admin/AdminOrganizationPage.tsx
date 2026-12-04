import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  HardDrive,
  KeyRound,
  Layers,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users2,
  CheckCircle2,
  AlertCircle,
  GlobeLock,
  Trash2,
  UserPlus,
  Pencil,
  Sparkles,
  Copy,
  ServerCog,
  Play,
} from 'lucide-react';
import {
  authApi,
  departmentsApi,
  directoryApi,
  filesApi,
  licensesApi,
  organizationsApi,
} from '../../api/client';
import type {
  CurrentLicenseInfo,
  DepartmentItem,
  DepartmentMemberItem,
  DirectoryConfigInfo,
  DirectorySyncResult,
  DirectoryTestResult,
  LicenseGeneratedInfo,
  LicenseHistoryItem,
  OrganizationDetail,
  StorageAnalytics,
  UserProfile,
} from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { getApiErrorMessage } from '../../utils/error';

type OrgTab = 'overview' | 'departments' | 'licensing' | 'directory';

const FIELD_LABEL_CLASS = 'block text-sm font-medium text-slate-700 mb-1.5';
const FIELD_CLASS =
  'w-full rounded-xl bg-slate-50/70 border border-slate-200/80 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-all focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';

function formatGbFromBytes(bytes: number): string {
  return (bytes / 1024 / 1024 / 1024).toFixed(2);
}

function formatDate(dateStr?: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime())
    ? dateStr
    : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export const AdminOrganizationPage: React.FC = () => {
  const { user: currentUser, updateUser } = useAuth();
  const [activeTab, setActiveTab] = useState<OrgTab>('overview');
  const [isLoading, setIsLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Core data
  const [orgDetail, setOrgDetail] = useState<OrganizationDetail | null>(null);
  const [analytics, setAnalytics] = useState<StorageAnalytics | null>(null);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [licenseInfo, setLicenseInfo] = useState<CurrentLicenseInfo | null>(null);
  const [licenseHistory, setLicenseHistory] = useState<LicenseHistoryItem[]>([]);

  // Organization Profile Form
  const [orgName, setOrgName] = useState('');
  const [tinNumber, setTinNumber] = useState('');
  const [themeColor, setThemeColor] = useState('#0f172a');
  const [logoUrl, setLogoUrl] = useState('');
  const [allowedIpRanges, setAllowedIpRanges] = useState('');
  const [mfaEnforcedForAdmins, setMfaEnforcedForAdmins] = useState(false);
  const [isSavingOrg, setIsSavingOrg] = useState(false);

  // Enterprise Directory Sync (LDAP / AD) State
  const [dirConfig, setDirConfig] = useState<DirectoryConfigInfo | null>(null);
  const [dirEnabled, setDirEnabled] = useState(false);
  const [dirServerUrl, setDirServerUrl] = useState('');
  const [dirUseSsl, setDirUseSsl] = useState(true);
  const [dirBaseDn, setDirBaseDn] = useState('');
  const [dirBindDn, setDirBindDn] = useState('');
  const [dirBindPassword, setDirBindPassword] = useState('');
  const [dirSearchFilter, setDirSearchFilter] = useState('(&(objectClass=person)(mail=*))');
  const [dirEmailAttr, setDirEmailAttr] = useState('mail');
  const [dirNameAttr, setDirNameAttr] = useState('displayName');
  const [dirDeptAttr, setDirDeptAttr] = useState('department');
  const [dirDefaultRole, setDirDefaultRole] = useState<'STAFF' | 'MANAGER'>('STAFF');
  const [isSavingDir, setIsSavingDir] = useState(false);
  const [isTestingDir, setIsTestingDir] = useState(false);
  const [isSyncingDir, setIsSyncingDir] = useState(false);
  const [dirTestResult, setDirTestResult] = useState<DirectoryTestResult | null>(null);
  const [dirSyncResult, setDirSyncResult] = useState<DirectorySyncResult | null>(null);

  // Create / Edit Department Modal
  const [showDeptModal, setShowDeptModal] = useState(false);
  const [editingDept, setEditingDept] = useState<DepartmentItem | null>(null);
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptDesc, setDeptDesc] = useState('');
  const [deptParentId, setDeptParentId] = useState('');
  const [deptQuotaGb, setDeptQuotaGb] = useState('');
  const [isSavingDept, setIsSavingDept] = useState(false);
  const [deptFormError, setDeptFormError] = useState('');

  // Department Members Modal
  const [inspectDept, setInspectDept] = useState<DepartmentItem | null>(null);
  const [deptMembers, setDeptMembers] = useState<DepartmentMemberItem[]>([]);
  const [isLoadingMembers, setIsLoadingMembers] = useState(false);
  const [addMemberUserId, setAddMemberUserId] = useState('');
  const [addMemberIsLead, setAddMemberIsLead] = useState(false);
  const [isUpdatingMember, setIsUpdatingMember] = useState(false);
  const [memberError, setMemberError] = useState('');

  // Activate License Modal
  const [showLicenseModal, setShowLicenseModal] = useState(false);
  const [licenseKeyInput, setLicenseKeyInput] = useState('');
  const [isActivatingLicense, setIsActivatingLicense] = useState(false);
  const [licenseError, setLicenseError] = useState('');

  // Super Admin License Generator Modal
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [genOrgSlug, setGenOrgSlug] = useState('');
  const [genTier, setGenTier] = useState<'STARTER' | 'BUSINESS' | 'ENTERPRISE'>('BUSINESS');
  const [genMaxUsers, setGenMaxUsers] = useState('50');
  const [genStorageGb, setGenStorageGb] = useState('100');
  const [genValidDays, setGenValidDays] = useState('365');
  const [genGraceDays, setGenGraceDays] = useState('14');
  const [genFingerprint, setGenFingerprint] = useState('');
  const [isGeneratingLicense, setIsGeneratingLicense] = useState(false);
  const [generateError, setGenerateError] = useState('');
  const [generatedResult, setGeneratedResult] = useState<LicenseGeneratedInfo | null>(null);
  const [copiedGeneratedKey, setCopiedGeneratedKey] = useState(false);

  const syncOrgForm = (detail: OrganizationDetail) => {
    setOrgName(detail.name || '');
    setTinNumber(detail.tin_number || '');
    setThemeColor(detail.theme_color || '#0f172a');
    setLogoUrl(detail.logo_url || '');
    setAllowedIpRanges(detail.allowed_ip_ranges || '');
    setMfaEnforcedForAdmins(Boolean(detail.mfa_enforced_for_admins));
  };

  const syncDirForm = (cfg: DirectoryConfigInfo) => {
    setDirEnabled(Boolean(cfg.enabled));
    setDirServerUrl(cfg.server_url || '');
    setDirUseSsl(cfg.use_ssl);
    setDirBaseDn(cfg.base_dn || '');
    setDirBindDn(cfg.bind_dn || '');
    setDirBindPassword('');
    setDirSearchFilter(cfg.user_search_filter || '(&(objectClass=person)(mail=*))');
    setDirEmailAttr(cfg.email_attribute || 'mail');
    setDirNameAttr(cfg.name_attribute || 'displayName');
    setDirDeptAttr(cfg.department_attribute || 'department');
    setDirDefaultRole(cfg.default_role === 'MANAGER' ? 'MANAGER' : 'STAFF');
  };

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      const [orgRes, analyticsRes, deptsRes, licRes, histRes, usersRes, dirRes] = await Promise.allSettled([
        organizationsApi.getProfile(),
        filesApi.getAnalytics(),
        departmentsApi.list(),
        licensesApi.getCurrent(),
        licensesApi.getHistory(),
        authApi.listUsers(),
        directoryApi.getConfig(),
      ]);

      if (orgRes.status === 'fulfilled') {
        setOrgDetail(orgRes.value);
        syncOrgForm(orgRes.value);
      } else {
        setBanner({ type: 'error', text: getApiErrorMessage(orgRes.reason, 'Failed to load organization profile.') });
      }
      if (analyticsRes.status === 'fulfilled') setAnalytics(analyticsRes.value);
      if (deptsRes.status === 'fulfilled') setDepartments(deptsRes.value);
      if (licRes.status === 'fulfilled') setLicenseInfo(licRes.value);
      if (histRes.status === 'fulfilled') setLicenseHistory(histRes.value);
      if (usersRes.status === 'fulfilled') setUsers(usersRes.value);
      if (dirRes.status === 'fulfilled') {
        setDirConfig(dirRes.value);
        syncDirForm(dirRes.value);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(async () => {
      if (!cancelled) {
        await loadAll();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadAll]);

  const handleSaveOrgProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);

    const trimmedTin = tinNumber.trim();
    if (trimmedTin && !/^\d{10}$/.test(trimmedTin)) {
      setBanner({ type: 'error', text: 'Tax Identification Number (TIN) must be exactly 10 numeric digits.' });
      return;
    }

    const trimmedColor = themeColor.trim();
    if (trimmedColor && !/^#[0-9a-fA-F]{6}$/.test(trimmedColor)) {
      setBanner({ type: 'error', text: 'Theme accent color must be a 6-digit hex code (e.g. #059669).' });
      return;
    }

    setIsSavingOrg(true);
    try {
      const updated = await organizationsApi.updateProfile({
        name: orgName.trim(),
        tin_number: trimmedTin || undefined,
        theme_color: trimmedColor || undefined,
        logo_url: logoUrl.trim() || undefined,
        allowed_ip_ranges: allowedIpRanges.trim(),
        mfa_enforced_for_admins: mfaEnforcedForAdmins,
      });
      setOrgDetail(updated);
      syncOrgForm(updated);
      try {
        const refreshedUser = await authApi.getMe();
        updateUser(refreshedUser);
      } catch {
        // non-critical
      }
      setBanner({ type: 'success', text: 'Organization profile and security policy updated.' });
    } catch (err) {
      setBanner({ type: 'error', text: getApiErrorMessage(err, 'Failed to save organization profile.') });
    } finally {
      setIsSavingOrg(false);
    }
  };

  const openCreateDepartmentModal = () => {
    setEditingDept(null);
    setDeptName('');
    setDeptCode('');
    setDeptDesc('');
    setDeptParentId('');
    setDeptQuotaGb('');
    setDeptFormError('');
    setShowDeptModal(true);
  };

  const openEditDepartmentModal = (dept: DepartmentItem) => {
    setEditingDept(dept);
    setDeptName(dept.name);
    setDeptCode(dept.code);
    setDeptDesc(dept.description || '');
    setDeptParentId(dept.parent_id || '');
    setDeptQuotaGb(dept.storage_quota_gb ? String(dept.storage_quota_gb) : '');
    setDeptFormError('');
    setShowDeptModal(true);
  };

  const handleSaveDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeptFormError('');
    setIsSavingDept(true);
    try {
      const quotaNum = deptQuotaGb.trim() ? Number(deptQuotaGb) : undefined;
      if (quotaNum !== undefined && (Number.isNaN(quotaNum) || quotaNum < 1)) {
        setDeptFormError('Storage quota must be at least 1 GB.');
        setIsSavingDept(false);
        return;
      }

      if (editingDept) {
        const updated = await departmentsApi.update(editingDept.id, {
          name: deptName.trim(),
          code: deptCode.trim().toUpperCase(),
          description: deptDesc.trim() || null,
          parent_id: deptParentId || null,
          storage_quota_gb: quotaNum ?? null,
        });
        setBanner({ type: 'success', text: `Updated department "${updated.name}" (${updated.code}).` });
      } else {
        const created = await departmentsApi.create({
          name: deptName.trim(),
          code: deptCode.trim().toUpperCase(),
          description: deptDesc.trim() || undefined,
          parent_id: deptParentId || undefined,
          storage_quota_gb: quotaNum,
        });
        setBanner({ type: 'success', text: `Created department "${created.name}" (${created.code}).` });
      }

      setShowDeptModal(false);
      await loadAll();
    } catch (err) {
      setDeptFormError(getApiErrorMessage(err, editingDept ? 'Unable to update department.' : 'Unable to create department.'));
    } finally {
      setIsSavingDept(false);
    }
  };

  const openGenerateLicenseModal = () => {
    setGenOrgSlug(orgDetail?.slug || '');
    setGenTier('BUSINESS');
    setGenMaxUsers(String(licenseInfo?.max_users || 50));
    setGenStorageGb(String(licenseInfo?.storage_limit_gb || 100));
    setGenValidDays('365');
    setGenGraceDays('14');
    setGenFingerprint(licenseInfo?.machine_fingerprint || '');
    setGenerateError('');
    setGeneratedResult(null);
    setCopiedGeneratedKey(false);
    setShowGenerateModal(true);
  };

  const handleGenerateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerateError('');
    setIsGeneratingLicense(true);
    setCopiedGeneratedKey(false);
    try {
      const result = await licensesApi.generate({
        organization_slug: genOrgSlug.trim().toLowerCase(),
        tier: genTier,
        max_users: Number(genMaxUsers),
        storage_limit_gb: Number(genStorageGb),
        valid_days: Number(genValidDays),
        grace_period_days: Number(genGraceDays),
        machine_fingerprint: genFingerprint.trim() || undefined,
      });
      setGeneratedResult(result);
    } catch (err) {
      setGenerateError(getApiErrorMessage(err, 'Failed to generate signed license key.'));
    } finally {
      setIsGeneratingLicense(false);
    }
  };

  const handleCopyGeneratedKey = async () => {
    if (!generatedResult?.license_key) return;
    try {
      await navigator.clipboard.writeText(generatedResult.license_key);
      setCopiedGeneratedKey(true);
    } catch {
      // clipboard fallback ignored
    }
  };

  const handleSaveDirectoryConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setDirTestResult(null);
    setIsSavingDir(true);
    try {
      const saved = await directoryApi.saveConfig({
        enabled: dirEnabled,
        server_url: dirServerUrl.trim(),
        use_ssl: dirUseSsl,
        base_dn: dirBaseDn.trim(),
        bind_dn: dirBindDn.trim(),
        bind_password: dirBindPassword || undefined,
        user_search_filter: dirSearchFilter.trim(),
        email_attribute: dirEmailAttr.trim(),
        name_attribute: dirNameAttr.trim(),
        department_attribute: dirDeptAttr.trim(),
        default_role: dirDefaultRole,
      });
      setDirConfig(saved);
      syncDirForm(saved);
      setBanner({ type: 'success', text: 'Directory synchronization configuration saved.' });
    } catch (err) {
      setBanner({ type: 'error', text: getApiErrorMessage(err, 'Failed to save directory configuration.') });
    } finally {
      setIsSavingDir(false);
    }
  };

  const handleTestDirectoryConnection = async () => {
    setBanner(null);
    setDirTestResult(null);
    setIsTestingDir(true);
    try {
      const res = await directoryApi.testConnection();
      setDirTestResult(res);
    } catch (err) {
      setBanner({ type: 'error', text: getApiErrorMessage(err, 'Directory connection test failed.') });
    } finally {
      setIsTestingDir(false);
    }
  };

  const handleRunDirectorySync = async (dryRun: boolean) => {
    setBanner(null);
    setDirSyncResult(null);
    setIsSyncingDir(true);
    try {
      const res = await directoryApi.runSync(dryRun);
      setDirSyncResult(res);
      if (!dryRun) {
        await loadAll();
      }
    } catch (err) {
      setBanner({ type: 'error', text: getApiErrorMessage(err, 'Directory synchronization failed.') });
    } finally {
      setIsSyncingDir(false);
    }
  };

  const openDepartmentMembers = async (dept: DepartmentItem) => {
    setInspectDept(dept);
    setMemberError('');
    setAddMemberUserId(users[0]?.id || '');
    setAddMemberIsLead(false);
    setIsLoadingMembers(true);
    try {
      const list = await departmentsApi.listMembers(dept.id);
      setDeptMembers(list);
    } catch (err) {
      setMemberError(getApiErrorMessage(err, 'Failed to load department members.'));
      setDeptMembers([]);
    } finally {
      setIsLoadingMembers(false);
    }
  };

  const handleAssignDeptMember = async () => {
    if (!inspectDept || !addMemberUserId) return;
    setMemberError('');
    setIsUpdatingMember(true);
    try {
      await departmentsApi.assignMember(inspectDept.id, {
        user_id: addMemberUserId,
        is_lead: addMemberIsLead,
      });
      const updatedMembers = await departmentsApi.listMembers(inspectDept.id);
      setDeptMembers(updatedMembers);
      await loadAll();
    } catch (err) {
      setMemberError(getApiErrorMessage(err, 'Failed to assign member.'));
    } finally {
      setIsUpdatingMember(false);
    }
  };

  const handleRemoveDeptMember = async (userId: string) => {
    if (!inspectDept) return;
    setMemberError('');
    setIsUpdatingMember(true);
    try {
      await departmentsApi.removeMember(inspectDept.id, userId);
      const updatedMembers = await departmentsApi.listMembers(inspectDept.id);
      setDeptMembers(updatedMembers);
      await loadAll();
    } catch (err) {
      setMemberError(getApiErrorMessage(err, 'Failed to remove member from department.'));
    } finally {
      setIsUpdatingMember(false);
    }
  };

  const handleActivateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    setLicenseError('');
    setIsActivatingLicense(true);
    try {
      const activated = await licensesApi.activate(licenseKeyInput.trim());
      setLicenseInfo(activated);
      setShowLicenseModal(false);
      setLicenseKeyInput('');
      setBanner({
        type: 'success',
        text: `Activated ${activated.tier} license (${activated.max_users} seats, ${activated.storage_limit_gb} GB).`,
      });
      try {
        const refreshedUser = await authApi.getMe();
        updateUser(refreshedUser);
      } catch {
        // non-critical
      }
      await loadAll();
    } catch (err) {
      setLicenseError(getApiErrorMessage(err, 'Invalid or incompatible license key.'));
    } finally {
      setIsActivatingLicense(false);
    }
  };

  const licenseDotColor =
    licenseInfo?.status === 'VALID'
      ? 'bg-emerald-500'
      : licenseInfo?.status === 'IN_GRACE_PERIOD'
        ? 'bg-amber-500'
        : 'bg-red-500';

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/70">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Organization & Licensing</h1>
          <p className="text-[13px] text-slate-500 mt-1">
            Configure organization profile, IP restrictions, department hierarchy, storage quota, and enterprise license keys.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {licenseInfo && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-medium text-slate-700">
              <span className={`w-2 h-2 rounded-full ${licenseDotColor}`} />
              <span>
                {licenseInfo.tier} · {licenseInfo.status}
              </span>
            </div>
          )}

          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />}
            onClick={loadAll}
            disabled={isLoading}
          >
            Refresh
          </Button>
        </div>
      </div>

      {/* Status Banner */}
      {banner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
              : 'border-red-200 bg-red-50/70 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-[13px] font-medium opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="inline-flex items-center rounded-xl bg-slate-100 p-1">
        {(
          [
            { id: 'overview', label: 'Profile & Storage', icon: Building2 },
            { id: 'departments', label: `Departments (${departments.length})`, icon: Layers },
            { id: 'licensing', label: 'License & Entitlements', icon: KeyRound },
            { id: 'directory', label: 'Directory Sync', icon: ServerCog },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-all ${
                active
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: Profile & Storage */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Organization Profile Form */}
          <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3.5">
                <div
                  className="w-12 h-12 rounded-2xl text-white flex items-center justify-center font-bold text-base shrink-0"
                  style={{ backgroundColor: themeColor || '#0f172a' }}
                >
                  {orgDetail?.name?.slice(0, 2).toUpperCase() || 'EO'}
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {orgDetail?.name || 'Organization Profile'}
                  </h2>
                  <p className="text-[13px] text-slate-500 mt-0.5">
                    @{orgDetail?.slug || 'tenant'} · Status: {orgDetail?.status || 'ACTIVE'}
                  </p>
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[13px] font-medium text-slate-700">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                {orgDetail?.status || 'ACTIVE'}
              </span>
            </div>

            <form onSubmit={handleSaveOrgProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Input
                  label="Organization Name"
                  labelClassName={FIELD_LABEL_CLASS}
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  required
                />

                <Input
                  label="Ethiopian TIN (10 digits)"
                  labelClassName={FIELD_LABEL_CLASS}
                  placeholder="0012345678"
                  value={tinNumber}
                  onChange={(e) => setTinNumber(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={FIELD_LABEL_CLASS}>Brand Accent Color</label>
                  <div className="flex items-center gap-2.5">
                    <input
                      type="color"
                      aria-label="Pick brand accent color"
                      value={/^#[0-9a-fA-F]{6}$/.test(themeColor) ? themeColor : '#0f172a'}
                      onChange={(e) => setThemeColor(e.target.value)}
                      className="w-10 h-10 rounded-xl border border-slate-200 bg-white p-1 cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={themeColor}
                      onChange={(e) => setThemeColor(e.target.value)}
                      placeholder="#059669"
                      className={FIELD_CLASS}
                    />
                  </div>
                </div>

                <Input
                  label="Corporate Logo URL (Optional)"
                  labelClassName={FIELD_LABEL_CLASS}
                  placeholder="https://intranet.org.et/logo.png"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                />
              </div>

              <div>
                <label className={FIELD_LABEL_CLASS}>
                  Allowed Corporate IP / CIDR Ranges (Optional)
                </label>
                <div className="relative">
                  <GlobeLock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    value={allowedIpRanges}
                    onChange={(e) => setAllowedIpRanges(e.target.value)}
                    placeholder="e.g. 10.0.0.0/8, 192.168.1.0/24 (leave blank to allow any IP)"
                    className={`${FIELD_CLASS} pl-9`}
                  />
                </div>
                <p className="text-[13px] text-slate-500 mt-1.5">
                  Restricts employee authentication requests to approved corporate networks or VPN gateways.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Require Two-Factor Authentication for Administrators
                  </div>
                  <p className="text-[13px] text-slate-500">
                    Mandates authenticator-app 2FA for all ADMIN and SUPER_ADMIN accounts in this tenant.
                  </p>
                </div>
                <input
                  type="checkbox"
                  aria-label="Require 2FA for administrators"
                  checked={mfaEnforcedForAdmins}
                  onChange={(e) => setMfaEnforcedForAdmins(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-blue-500 shrink-0"
                />
              </div>

              <div className="flex justify-end pt-3 border-t border-slate-100">
                <Button variant="primary" type="submit" isLoading={isSavingOrg}>
                  Save Organization Settings
                </Button>
              </div>
            </form>
          </div>

          {/* Storage Quota Card */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-700">
                  <HardDrive className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Storage Quota</h3>
                  <p className="text-[13px] text-slate-500">Organization usage & allocation</p>
                </div>
              </div>
            </div>

            {analytics ? (
              <div className="space-y-4">
                <div>
                  <div className="flex items-baseline justify-between text-sm mb-2">
                    <span className="font-medium text-slate-700">Total Consumed</span>
                    <span className="font-semibold text-slate-900">
                      {formatGbFromBytes(analytics.total_used_bytes)} GB / {formatGbFromBytes(analytics.storage_limit_bytes)} GB
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        analytics.percentage_used > 90
                          ? 'bg-red-600'
                          : analytics.percentage_used > 75
                            ? 'bg-amber-500'
                            : 'bg-slate-900'
                      }`}
                      style={{ width: `${Math.min(analytics.percentage_used, 100)}%` }}
                    />
                  </div>
                  <p className="text-[13px] text-slate-500 mt-1.5">
                    {analytics.percentage_used.toFixed(1)}% of licensed storage utilized
                  </p>
                </div>

                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/70 bg-slate-50/50">
                  <div className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                    <span className="text-slate-600">Company Drive</span>
                    <span className="font-medium text-slate-900">
                      {formatGbFromBytes(analytics.company_drive_bytes)} GB
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                    <span className="text-slate-600">Personal Drives</span>
                    <span className="font-medium text-slate-900">
                      {formatGbFromBytes(analytics.personal_drive_bytes)} GB
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                    <span className="text-slate-600">Trash Bin</span>
                    <span className="font-medium text-slate-900">
                      {formatGbFromBytes(analytics.trash_bytes)} GB
                    </span>
                  </div>
                  <div className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                    <span className="text-slate-600">Indexed Objects</span>
                    <span className="font-medium text-slate-900">
                      {analytics.total_files} files · {analytics.total_folders} folders
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500 py-8 text-center">Storage analytics unavailable.</p>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Departments */}
      {activeTab === 'departments' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
            <div>
              <h2 className="text-base font-bold text-slate-900">Department Structure</h2>
              <p className="text-[13px] text-slate-500 mt-0.5">
                Organize teams, letter routing targets, department leads, and storage quotas.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              leftIcon={<Plus className="w-4 h-4" />}
              onClick={openCreateDepartmentModal}
            >
              New Department
            </Button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            {departments.length === 0 ? (
              <div className="py-16 text-center space-y-2.5">
                <Layers className="w-9 h-9 text-slate-300 mx-auto" />
                <p className="text-sm font-semibold text-slate-900">No departments created yet</p>
                <p className="text-[13px] text-slate-500">
                  Create your first department to enable structured letter routing and shared drives.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50/60">
                      <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Department</th>
                      <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Code</th>
                      <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Leads</th>
                      <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Members</th>
                      <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Storage Quota</th>
                      <th className="py-3 px-4 text-[13px] font-semibold text-slate-600 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {departments.map((dept) => (
                      <tr key={dept.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-sm text-slate-900">{dept.name}</div>
                          {dept.description && (
                            <div className="text-[13px] text-slate-500 line-clamp-1">{dept.description}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[13px] font-semibold text-slate-700">
                            {dept.code}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-[13px] text-slate-700">
                          {dept.leads && dept.leads.length > 0 ? (
                            dept.leads.join(', ')
                          ) : (
                            <span className="text-slate-400">No lead assigned</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-sm text-slate-700">
                          {dept.member_count} {dept.member_count === 1 ? 'member' : 'members'}
                        </td>
                        <td className="py-3.5 px-4 text-[13px] text-slate-700">
                          {dept.storage_quota_gb
                            ? `${(dept.used_storage_gb ?? 0).toFixed(2)} / ${dept.storage_quota_gb} GB`
                            : 'Organization Shared Pool'}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<Pencil className="w-3.5 h-3.5 text-slate-500" />}
                              onClick={() => openEditDepartmentModal(dept)}
                            >
                              Edit
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              leftIcon={<Users2 className="w-3.5 h-3.5 text-slate-500" />}
                              onClick={() => openDepartmentMembers(dept)}
                            >
                              Manage Members
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Licensing */}
      {activeTab === 'licensing' && (
        <div className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-700">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    {licenseInfo ? `${licenseInfo.tier} License` : 'License Status'}
                  </h2>
                  <p className="text-[13px] text-slate-500">
                    {licenseInfo?.license_key_masked || 'Cryptographic offline entitlement summary'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {currentUser?.role === 'SUPER_ADMIN' && (
                  <Button
                    variant="secondary"
                    size="sm"
                    leftIcon={<Sparkles className="w-4 h-4" />}
                    onClick={openGenerateLicenseModal}
                  >
                    Generate License Key
                  </Button>
                )}

                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<KeyRound className="w-4 h-4" />}
                  onClick={() => {
                    setLicenseError('');
                    setLicenseKeyInput('');
                    setShowLicenseModal(true);
                  }}
                >
                  Activate License Key
                </Button>
              </div>
            </div>

            {licenseInfo?.warning && (
              <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{licenseInfo.warning}</span>
              </div>
            )}

            {licenseInfo ? (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
                    <div className="text-[13px] font-medium text-slate-500">License Status</div>
                    <div className="mt-1.5 flex items-center gap-2 text-base font-bold text-slate-900">
                      <span className={`w-2 h-2 rounded-full ${licenseDotColor}`} />
                      {licenseInfo.status}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
                    <div className="text-[13px] font-medium text-slate-500">Employee Seats</div>
                    <div className="mt-1.5 text-base font-bold text-slate-900">
                      {licenseInfo.active_users} / {licenseInfo.max_users}
                    </div>
                    <div className="text-[13px] text-slate-500 mt-0.5">
                      {licenseInfo.available_seats} seats available
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
                    <div className="text-[13px] font-medium text-slate-500">Storage Allowance</div>
                    <div className="mt-1.5 text-base font-bold text-slate-900">
                      {licenseInfo.used_storage_gb.toFixed(2)} / {licenseInfo.storage_limit_gb} GB
                    </div>
                    <div className="text-[13px] text-slate-500 mt-0.5">
                      {licenseInfo.storage_usage_percent.toFixed(1)}% utilized
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
                    <div className="text-[13px] font-medium text-slate-500">Expiration</div>
                    <div className="mt-1.5 text-base font-bold text-slate-900">
                      {formatDate(licenseInfo.expires_at)}
                    </div>
                    <div className="text-[13px] text-slate-500 mt-0.5">
                      {licenseInfo.days_remaining > 0
                        ? `${licenseInfo.days_remaining} days remaining`
                        : `${licenseInfo.grace_days_remaining} grace days remaining`}
                    </div>
                  </div>
                </div>

                {licenseInfo.capabilities.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-slate-900">Enabled Capabilities</h3>
                    <div className="flex flex-wrap gap-2">
                      {licenseInfo.capabilities.map((cap) => (
                        <span
                          key={cap}
                          className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[13px] font-medium text-slate-700"
                        >
                          {cap}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-slate-500 py-8 text-center">No active license record found.</p>
            )}
          </div>

          {/* License Activation History */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Activation History</h3>
              <p className="text-[13px] text-slate-500 mt-0.5">
                Audit trail of offline license keys applied to this organization.
              </p>
            </div>
            {licenseHistory.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                No previous license activation records.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200/80 bg-slate-50/60">
                      <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Tier</th>
                      <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Key</th>
                      <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Quotas</th>
                      <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Activated</th>
                      <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Expires</th>
                      <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Activated By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {licenseHistory.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-4 text-sm font-semibold text-slate-900">{item.tier}</td>
                        <td className="py-3 px-4 text-[13px] font-mono text-slate-600">
                          {item.license_key_masked}
                        </td>
                        <td className="py-3 px-4 text-[13px] text-slate-700">
                          {item.max_users} seats · {item.storage_limit_gb} GB
                        </td>
                        <td className="py-3 px-4 text-[13px] text-slate-600">
                          {formatDate(item.activated_at)}
                        </td>
                        <td className="py-3 px-4 text-[13px] text-slate-600">
                          {formatDate(item.expires_at)}
                        </td>
                        <td className="py-3 px-4 text-[13px] text-slate-600">
                          {item.activated_by_email || 'System'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Directory Sync (LDAP / AD) */}
      {activeTab === 'directory' && (
        <div className="space-y-6">
          {!dirConfig?.licensed ? (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-8 text-center space-y-3">
              <ServerCog className="w-10 h-10 text-slate-300 mx-auto" />
              <h2 className="text-base font-bold text-slate-900">
                LDAP & Active Directory Sync Requires Enterprise Tier
              </h2>
              <p className="text-sm text-slate-500 max-w-xl mx-auto">
                Upgrade your organization license to Enterprise to synchronize corporate Active Directory or OpenLDAP accounts and departments automatically.
              </p>
              <div>
                <Button variant="primary" size="sm" onClick={() => setActiveTab('licensing')}>
                  View License & Upgrade
                </Button>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-700">
                    <ServerCog className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">Active Directory / LDAP Synchronization</h2>
                    <p className="text-[13px] text-slate-500">
                      {dirConfig.last_sync_at
                        ? `Last sync (${dirConfig.last_sync_status}): ${dirConfig.last_sync_summary || formatDate(dirConfig.last_sync_at)}`
                        : 'Configure your corporate LDAP/AD bind and attribute mappings.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleTestDirectoryConnection}
                    isLoading={isTestingDir}
                    disabled={!dirConfig.configured}
                  >
                    Test Connection
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleRunDirectorySync(true)}
                    isLoading={isSyncingDir}
                    disabled={!dirConfig.configured}
                  >
                    Dry Run
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    leftIcon={<Play className="w-3.5 h-3.5" />}
                    onClick={() => handleRunDirectorySync(false)}
                    isLoading={isSyncingDir}
                    disabled={!dirConfig.configured || !dirEnabled}
                  >
                    Sync Now
                  </Button>
                </div>
              </div>

              {dirTestResult && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
                  <div className="text-sm font-semibold text-emerald-950">{dirTestResult.message}</div>
                  {dirTestResult.sample_users.length > 0 && (
                    <div className="text-[13px] text-emerald-900 space-y-1">
                      {dirTestResult.sample_users.map((u) => (
                        <div key={u.dn}>
                          {u.full_name} ({u.email}){u.department ? ` · ${u.department}` : ''}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {dirSyncResult && (
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                  <div className="text-sm font-semibold text-slate-900">
                    {dirSyncResult.dry_run ? 'Dry Run Preview' : 'Synchronization Complete'} ·{' '}
                    {dirSyncResult.matched_entries} matched ({dirSyncResult.created_count} created,{' '}
                    {dirSyncResult.updated_count} updated, {dirSyncResult.skipped_count} skipped,{' '}
                    {dirSyncResult.department_assignments} department links)
                  </div>
                  {dirSyncResult.errors.length > 0 && (
                    <ul className="text-[13px] text-red-700 list-disc pl-5">
                      {dirSyncResult.errors.map((errMsg, idx) => (
                        <li key={idx}>{errMsg}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <form onSubmit={handleSaveDirectoryConfig} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="LDAP / AD Server URL"
                    labelClassName={FIELD_LABEL_CLASS}
                    placeholder="ldaps://ad.company.et:636"
                    value={dirServerUrl}
                    onChange={(e) => setDirServerUrl(e.target.value)}
                    required
                  />
                  <Input
                    label="Base Search DN"
                    labelClassName={FIELD_LABEL_CLASS}
                    placeholder="DC=company,DC=et"
                    value={dirBaseDn}
                    onChange={(e) => setDirBaseDn(e.target.value)}
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <Input
                    label="Service Bind DN"
                    labelClassName={FIELD_LABEL_CLASS}
                    placeholder="CN=svc-ethiooffice,OU=ServiceAccounts,DC=company,DC=et"
                    value={dirBindDn}
                    onChange={(e) => setDirBindDn(e.target.value)}
                    required
                  />
                  <Input
                    label={
                      dirConfig.has_bind_password
                        ? 'Bind Password (leave blank to keep existing)'
                        : 'Bind Password'
                    }
                    labelClassName={FIELD_LABEL_CLASS}
                    type="password"
                    placeholder="••••••••"
                    value={dirBindPassword}
                    onChange={(e) => setDirBindPassword(e.target.value)}
                  />
                </div>

                <Input
                  label="LDAP User Filter"
                  labelClassName={FIELD_LABEL_CLASS}
                  value={dirSearchFilter}
                  onChange={(e) => setDirSearchFilter(e.target.value)}
                  required
                />

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                  <Input
                    label="Email Attribute"
                    labelClassName={FIELD_LABEL_CLASS}
                    value={dirEmailAttr}
                    onChange={(e) => setDirEmailAttr(e.target.value)}
                    required
                  />
                  <Input
                    label="Full Name Attribute"
                    labelClassName={FIELD_LABEL_CLASS}
                    value={dirNameAttr}
                    onChange={(e) => setDirNameAttr(e.target.value)}
                    required
                  />
                  <Input
                    label="Department Attribute"
                    labelClassName={FIELD_LABEL_CLASS}
                    value={dirDeptAttr}
                    onChange={(e) => setDirDeptAttr(e.target.value)}
                    required
                  />
                  <div>
                    <label className={FIELD_LABEL_CLASS}>Default Synced Role</label>
                    <select
                      value={dirDefaultRole}
                      onChange={(e) => setDirDefaultRole(e.target.value as 'STAFF' | 'MANAGER')}
                      className={FIELD_CLASS}
                    >
                      <option value="STAFF">Staff</option>
                      <option value="MANAGER">Manager</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-6 pt-1">
                  <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dirUseSsl}
                      onChange={(e) => setDirUseSsl(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-blue-500"
                    />
                    <span>Use LDAPS / TLS Encryption</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dirEnabled}
                      onChange={(e) => setDirEnabled(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-blue-500"
                    />
                    <span>Enable Directory Synchronization</span>
                  </label>
                </div>

                <div className="flex justify-end pt-3 border-t border-slate-100">
                  <Button variant="primary" type="submit" isLoading={isSavingDir}>
                    Save Directory Configuration
                  </Button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Department Modal */}
      <Modal
        isOpen={showDeptModal}
        onClose={() => setShowDeptModal(false)}
        icon={<Layers className="w-5 h-5" />}
        title={editingDept ? `Edit Department (${editingDept.code})` : 'Create Department'}
        description={
          editingDept
            ? 'Update department name, routing code, parent branch, or storage quota.'
            : 'Add a new organizational unit for letter routing and team access.'
        }
      >
        <form onSubmit={handleSaveDepartment} className="space-y-4">
          {deptFormError && (
            <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-sm text-red-800">
              {deptFormError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <Input
                label="Department Name"
                labelClassName={FIELD_LABEL_CLASS}
                placeholder="e.g. Finance & Procurement"
                value={deptName}
                onChange={(e) => setDeptName(e.target.value)}
                required
                autoFocus
              />
            </div>

            <Input
              label="Code"
              labelClassName={FIELD_LABEL_CLASS}
              placeholder="e.g. FIN"
              value={deptCode}
              onChange={(e) => setDeptCode(e.target.value.toUpperCase())}
              required
            />
          </div>

          <Input
            label="Description (Optional)"
            labelClassName={FIELD_LABEL_CLASS}
            placeholder="Responsibilities and routing scope..."
            value={deptDesc}
            onChange={(e) => setDeptDesc(e.target.value)}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={FIELD_LABEL_CLASS}>Parent Department (Optional)</label>
              <select
                value={deptParentId}
                onChange={(e) => setDeptParentId(e.target.value)}
                className={FIELD_CLASS}
              >
                <option value="">Top-level department</option>
                {departments
                  .filter((d) => !editingDept || d.id !== editingDept.id)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
              </select>
            </div>

            <Input
              label="Storage Quota GB (Optional)"
              labelClassName={FIELD_LABEL_CLASS}
              type="number"
              min="1"
              step="1"
              placeholder="Unlimited"
              value={deptQuotaGb}
              onChange={(e) => setDeptQuotaGb(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="ghost" type="button" onClick={() => setShowDeptModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" isLoading={isSavingDept}>
              {editingDept ? 'Save Department' : 'Create Department'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Department Members Modal */}
      <Modal
        isOpen={Boolean(inspectDept)}
        onClose={() => setInspectDept(null)}
        icon={<Users2 className="w-5 h-5" />}
        title={inspectDept ? `${inspectDept.name} (${inspectDept.code})` : 'Department Members'}
        description="Inspect team roster, designate department leads, or assign employees."
        maxWidth="lg"
      >
        <div className="space-y-5">
          {memberError && (
            <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-sm text-red-800">
              {memberError}
            </div>
          )}

          {isLoadingMembers ? (
            <div className="py-8 text-center text-sm text-slate-500">Loading department members...</div>
          ) : deptMembers.length === 0 ? (
            <p className="text-[13px] text-slate-500 rounded-xl border border-dashed border-slate-200 px-3.5 py-4 text-center">
              No employees are currently assigned to this department.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden max-h-64 overflow-y-auto">
              {deptMembers.map((m) => (
                <div key={m.user_id} className="flex items-center justify-between px-3.5 py-2.5 bg-white">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">{m.full_name}</span>
                      {m.is_lead && (
                        <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[12px] font-medium text-blue-700">
                          Lead
                        </span>
                      )}
                    </div>
                    <p className="text-[13px] text-slate-500">{m.email}</p>
                  </div>

                  <Button
                    variant="ghost"
                    size="sm"
                    leftIcon={<Trash2 className="w-3.5 h-3.5 text-slate-500" />}
                    onClick={() => handleRemoveDeptMember(m.user_id)}
                    disabled={isUpdatingMember}
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          )}

          {users.length > 0 && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-3">
              <h4 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-slate-600" />
                Assign or Update Member
              </h4>
              <select
                value={addMemberUserId}
                onChange={(e) => setAddMemberUserId(e.target.value)}
                className={FIELD_CLASS}
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} ({u.email})
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={addMemberIsLead}
                  onChange={(e) => setAddMemberIsLead(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-blue-500"
                />
                <span>Assign as Department Lead</span>
              </label>

              <div className="flex justify-end">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleAssignDeptMember}
                  isLoading={isUpdatingMember}
                  disabled={!addMemberUserId}
                >
                  Save Member
                </Button>
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <Button variant="ghost" onClick={() => setInspectDept(null)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>

      {/* Activate License Key Modal */}
      <Modal
        isOpen={showLicenseModal}
        onClose={() => setShowLicenseModal(false)}
        icon={<KeyRound className="w-5 h-5" />}
        title="Activate Offline License Key"
        description="Paste your cryptographically signed EthioOffice enterprise license key."
      >
        <form onSubmit={handleActivateLicense} className="space-y-4">
          {licenseError && (
            <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-sm text-red-800">
              {licenseError}
            </div>
          )}

          <div>
            <label className={FIELD_LABEL_CLASS}>Signed License Key</label>
            <textarea
              rows={4}
              value={licenseKeyInput}
              onChange={(e) => setLicenseKeyInput(e.target.value)}
              placeholder="Paste full signed token string..."
              required
              autoFocus
              className={`${FIELD_CLASS} font-mono`}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="ghost" type="button" onClick={() => setShowLicenseModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" isLoading={isActivatingLicense}>
              Activate License
            </Button>
          </div>
        </form>
      </Modal>

      {/* Super Admin Generate Offline License Key Modal */}
      <Modal
        isOpen={showGenerateModal}
        onClose={() => setShowGenerateModal(false)}
        icon={<Sparkles className="w-5 h-5" />}
        title="Generate Offline License Key"
        description="Issue a signed cryptographic license token (Super Admin only)."
        maxWidth="lg"
      >
        <form onSubmit={handleGenerateLicense} className="space-y-4">
          {generateError && (
            <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-sm text-red-800">
              {generateError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Organization Slug"
              labelClassName={FIELD_LABEL_CLASS}
              placeholder="e.g. wine-tech"
              value={genOrgSlug}
              onChange={(e) => setGenOrgSlug(e.target.value)}
              required
            />

            <div>
              <label className={FIELD_LABEL_CLASS}>License Tier</label>
              <select
                value={genTier}
                onChange={(e) => setGenTier(e.target.value as 'STARTER' | 'BUSINESS' | 'ENTERPRISE')}
                className={FIELD_CLASS}
              >
                <option value="STARTER">STARTER</option>
                <option value="BUSINESS">BUSINESS</option>
                <option value="ENTERPRISE">ENTERPRISE</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <Input
              label="Max Users"
              labelClassName={FIELD_LABEL_CLASS}
              type="number"
              min="1"
              value={genMaxUsers}
              onChange={(e) => setGenMaxUsers(e.target.value)}
              required
            />
            <Input
              label="Storage GB"
              labelClassName={FIELD_LABEL_CLASS}
              type="number"
              min="1"
              value={genStorageGb}
              onChange={(e) => setGenStorageGb(e.target.value)}
              required
            />
            <Input
              label="Valid Days"
              labelClassName={FIELD_LABEL_CLASS}
              type="number"
              min="1"
              value={genValidDays}
              onChange={(e) => setGenValidDays(e.target.value)}
              required
            />
            <Input
              label="Grace Days"
              labelClassName={FIELD_LABEL_CLASS}
              type="number"
              min="0"
              value={genGraceDays}
              onChange={(e) => setGenGraceDays(e.target.value)}
              required
            />
          </div>

          <Input
            label="Node Hardware Fingerprint (Optional)"
            labelClassName={FIELD_LABEL_CLASS}
            placeholder="NODE-XXXX-XXXX-XXXX-XXXX (leave blank for portable key)"
            value={genFingerprint}
            onChange={(e) => setGenFingerprint(e.target.value)}
          />

          {generatedResult && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-emerald-900">
                  Signed {generatedResult.tier} Key Issued (expires {formatDate(generatedResult.expires_at)})
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  leftIcon={<Copy className="w-3.5 h-3.5" />}
                  onClick={handleCopyGeneratedKey}
                >
                  {copiedGeneratedKey ? 'Copied' : 'Copy Key'}
                </Button>
              </div>
              <textarea
                readOnly
                rows={3}
                value={generatedResult.license_key}
                className="w-full rounded-xl border border-emerald-200 bg-white px-3 py-2 text-[13px] font-mono text-slate-900 focus:outline-none"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="ghost" type="button" onClick={() => setShowGenerateModal(false)}>
              Close
            </Button>
            <Button variant="primary" type="submit" isLoading={isGeneratingLicense}>
              Generate Signed Key
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
