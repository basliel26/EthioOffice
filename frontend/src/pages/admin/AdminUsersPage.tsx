import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Search,
  Users2,
  UserPlus,
  Lock,
  Unlock,
  KeyRound,
  Building2,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Trash2,
  UserCog,
  MonitorSmartphone,
} from 'lucide-react';
import { authApi, departmentsApi, licensesApi } from '../../api/client';
import type { UserProfile, DepartmentItem, CurrentLicenseInfo, UserSessionItem } from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { getApiErrorMessage } from '../../utils/error';

const FIELD_LABEL_CLASS = 'block text-sm font-medium text-slate-700 mb-1.5';
const FIELD_CLASS =
  'w-full rounded-xl bg-slate-50/70 border border-slate-200/80 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-all focus:bg-white focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100';

type RoleFilter = 'ALL' | 'ADMIN' | 'MANAGER' | 'STAFF';
type StatusFilter = 'ALL' | 'ACTIVE' | 'INACTIVE' | 'LOCKED';

const ROLE_OPTIONS: { value: 'STAFF' | 'MANAGER' | 'ADMIN'; label: string }[] = [
  { value: 'STAFF', label: 'Staff' },
  { value: 'MANAGER', label: 'Manager' },
  { value: 'ADMIN', label: 'Administrator' },
];

export const AdminUsersPage: React.FC = () => {
  const { user: currentUser } = useAuth();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [licenseInfo, setLicenseInfo] = useState<CurrentLicenseInfo | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');

  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create Employee Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createFullName, setCreateFullName] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [createRole, setCreateRole] = useState<'STAFF' | 'MANAGER' | 'ADMIN'>('STAFF');
  const [createDepartmentId, setCreateDepartmentId] = useState('');
  const [createIsLead, setCreateIsLead] = useState(false);
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);
  const [createError, setCreateError] = useState('');

  // Department & Role Management Modal
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignDeptId, setAssignDeptId] = useState('');
  const [assignIsLead, setAssignIsLead] = useState(false);
  const [assignRole, setAssignRole] = useState<'STAFF' | 'MANAGER' | 'ADMIN'>('STAFF');
  const [isSubmittingAssign, setIsSubmittingAssign] = useState(false);
  const [assignError, setAssignError] = useState('');

  // Lock Modal
  const [showLockModal, setShowLockModal] = useState(false);
  const [lockDuration, setLockDuration] = useState('24');
  const [lockReason, setLockReason] = useState('');
  const [isSubmittingLock, setIsSubmittingLock] = useState(false);
  const [lockError, setLockError] = useState('');

  // Reset Password Modal
  const [showResetModal, setShowResetModal] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [isSubmittingReset, setIsSubmittingReset] = useState(false);
  const [resetError, setResetError] = useState('');

  // Edit User & Sessions Modal
  const [showEditModal, setShowEditModal] = useState(false);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');
  const [userSessions, setUserSessions] = useState<UserSessionItem[]>([]);
  const [isLoadingUserSessions, setIsLoadingUserSessions] = useState(false);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);

  const loadDirectoryData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [usersRes, deptsRes, licRes] = await Promise.allSettled([
        authApi.listUsers(),
        departmentsApi.list(),
        licensesApi.getCurrent(),
      ]);

      if (usersRes.status === 'fulfilled') {
        setUsers(usersRes.value);
      } else {
        setBanner({ type: 'error', text: getApiErrorMessage(usersRes.reason, 'Failed to load employees.') });
      }
      if (deptsRes.status === 'fulfilled') {
        setDepartments(deptsRes.value);
      }
      if (licRes.status === 'fulfilled') {
        setLicenseInfo(licRes.value);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(async () => {
      if (!cancelled) {
        await loadDirectoryData();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadDirectoryData]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (statusFilter === 'ACTIVE' && (!u.is_active || u.is_locked)) return false;
      if (statusFilter === 'INACTIVE' && u.is_active) return false;
      if (statusFilter === 'LOCKED' && !u.is_locked) return false;
      if (!q) return true;
      const inDepts = u.departments?.some(
        (d) => d.name.toLowerCase().includes(q) || d.code.toLowerCase().includes(q)
      );
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        Boolean(inDepts)
      );
    });
  }, [users, searchQuery, roleFilter, statusFilter]);

  const openCreateModal = () => {
    setCreateFullName('');
    setCreateEmail('');
    setCreatePassword('');
    setCreateRole('STAFF');
    setCreateDepartmentId(departments[0]?.id || '');
    setCreateIsLead(false);
    setCreateError('');
    setShowCreateModal(true);
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    setIsSubmittingCreate(true);
    try {
      const created = await authApi.createUser({
        full_name: createFullName.trim(),
        email: createEmail.trim(),
        password: createPassword,
        role: createRole,
      });

      if (createDepartmentId) {
        await departmentsApi.assignMember(createDepartmentId, {
          user_id: created.id,
          is_lead: createIsLead,
        });
      }

      setShowCreateModal(false);
      setBanner({ type: 'success', text: `Employee account created for ${created.full_name}.` });
      await loadDirectoryData();
    } catch (err) {
      setCreateError(getApiErrorMessage(err, 'Unable to create employee account.'));
    } finally {
      setIsSubmittingCreate(false);
    }
  };

  const openAssignModal = (user: UserProfile) => {
    setSelectedUser(user);
    setAssignDeptId(departments[0]?.id || '');
    setAssignIsLead(false);
    setAssignRole((user.role === 'SUPER_ADMIN' ? 'ADMIN' : user.role) as 'STAFF' | 'MANAGER' | 'ADMIN');
    setAssignError('');
    setShowAssignModal(true);
  };

  const handleSaveRole = async () => {
    if (!selectedUser) return;
    setAssignError('');
    setIsSubmittingAssign(true);
    try {
      await authApi.updateUserRole(selectedUser.id, assignRole);
      setBanner({ type: 'success', text: `Updated role for ${selectedUser.full_name} to ${assignRole}.` });
      await loadDirectoryData();
      setSelectedUser((prev) => (prev ? { ...prev, role: assignRole } : prev));
    } catch (err) {
      setAssignError(getApiErrorMessage(err, 'Failed to update employee role.'));
    } finally {
      setIsSubmittingAssign(false);
    }
  };

  const handleAssignDepartment = async () => {
    if (!selectedUser || !assignDeptId) return;
    setAssignError('');
    setIsSubmittingAssign(true);
    try {
      await departmentsApi.assignMember(assignDeptId, {
        user_id: selectedUser.id,
        is_lead: assignIsLead,
      });
      setBanner({ type: 'success', text: `Updated department membership for ${selectedUser.full_name}.` });
      await loadDirectoryData();
      const refreshedUsers = await authApi.listUsers();
      const updated = refreshedUsers.find((u) => u.id === selectedUser.id) || null;
      setSelectedUser(updated);
    } catch (err) {
      setAssignError(getApiErrorMessage(err, 'Failed to assign department membership.'));
    } finally {
      setIsSubmittingAssign(false);
    }
  };

  const handleRemoveDepartment = async (departmentId: string) => {
    if (!selectedUser) return;
    setAssignError('');
    setIsSubmittingAssign(true);
    try {
      await departmentsApi.removeMember(departmentId, selectedUser.id);
      setBanner({ type: 'success', text: `Removed department assignment for ${selectedUser.full_name}.` });
      await loadDirectoryData();
      const refreshedUsers = await authApi.listUsers();
      const updated = refreshedUsers.find((u) => u.id === selectedUser.id) || null;
      setSelectedUser(updated);
    } catch (err) {
      setAssignError(getApiErrorMessage(err, 'Failed to remove employee from department.'));
    } finally {
      setIsSubmittingAssign(false);
    }
  };

  const handleUnlockUser = async (target: UserProfile) => {
    try {
      await authApi.unlockUser(target.id);
      setBanner({ type: 'success', text: `Unlocked account for ${target.full_name}.` });
      await loadDirectoryData();
    } catch (err) {
      setBanner({ type: 'error', text: getApiErrorMessage(err, 'Failed to unlock employee account.') });
    }
  };

  const handleLockUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setLockError('');
    setIsSubmittingLock(true);
    try {
      await authApi.lockUser(selectedUser.id, {
        lock_duration_hours: Number(lockDuration),
        reason: lockReason.trim() || undefined,
      });
      setShowLockModal(false);
      setLockReason('');
      setBanner({ type: 'success', text: `Locked account for ${selectedUser.full_name}.` });
      await loadDirectoryData();
    } catch (err) {
      setLockError(getApiErrorMessage(err, 'Failed to lock employee account.'));
    } finally {
      setIsSubmittingLock(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser || !newPassword) return;
    setResetError('');
    setIsSubmittingReset(true);
    try {
      await authApi.resetUserPassword(selectedUser.id, newPassword);
      setShowResetModal(false);
      setNewPassword('');
      setBanner({ type: 'success', text: `Password reset completed for ${selectedUser.full_name}.` });
    } catch (err) {
      setResetError(getApiErrorMessage(err, 'Failed to reset password.'));
    } finally {
      setIsSubmittingReset(false);
    }
  };

  const openEditModal = async (target: UserProfile) => {
    setSelectedUser(target);
    setEditFullName(target.full_name || '');
    setEditPhone(target.phone_number || '');
    setEditIsActive(target.is_active);
    setEditError('');
    setUserSessions([]);
    setShowEditModal(true);
    setIsLoadingUserSessions(true);
    try {
      const list = await authApi.listUserSessions(target.id);
      setUserSessions(list);
    } catch {
      setUserSessions([]);
    } finally {
      setIsLoadingUserSessions(false);
    }
  };

  const handleSaveEmployeeEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setEditError('');
    setIsSavingEdit(true);
    try {
      const updated = await authApi.updateUser(selectedUser.id, {
        full_name: editFullName.trim(),
        phone_number: editPhone.trim(),
        is_active: editIsActive,
      });
      setSelectedUser(updated);
      setShowEditModal(false);
      setBanner({ type: 'success', text: `Updated account details for ${updated.full_name}.` });
      await loadDirectoryData();
    } catch (err) {
      setEditError(getApiErrorMessage(err, 'Failed to update employee details.'));
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleRevokeEmployeeSession = async (sessionId: string) => {
    if (!selectedUser) return;
    setRevokingSessionId(sessionId);
    setEditError('');
    try {
      await authApi.revokeUserSession(selectedUser.id, sessionId);
      setUserSessions((prev) => prev.filter((s) => s.id !== sessionId));
      setBanner({ type: 'success', text: `Revoked session for ${selectedUser.full_name}.` });
    } catch (err) {
      setEditError(getApiErrorMessage(err, 'Failed to revoke session.'));
    } finally {
      setRevokingSessionId(null);
    }
  };

  const handleResetUserMfa = async () => {
    if (!selectedUser) return;
    setEditError('');
    setIsSavingEdit(true);
    try {
      await authApi.resetUserMfa(selectedUser.id);
      setSelectedUser((prev) => (prev ? { ...prev, mfa_enabled: false } : prev));
      setUserSessions([]);
      setBanner({ type: 'success', text: `Reset 2FA device registration for ${selectedUser.full_name}.` });
      await loadDirectoryData();
    } catch (err) {
      setEditError(getApiErrorMessage(err, 'Failed to reset user 2FA.'));
    } finally {
      setIsSavingEdit(false);
    }
  };

  const lockedCount = users.filter((u) => u.is_locked).length;
  const inactiveCount = users.filter((u) => !u.is_active).length;
  const activeCount = users.filter((u) => u.is_active && !u.is_locked).length;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200/70">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Employee Directory</h1>
          <p className="text-[13px] text-slate-500 mt-1">
            Provision staff accounts, manage department leads, assign roles, and enforce account security.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {licenseInfo && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-medium text-slate-700">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span>
                Seats: <strong className="text-slate-900">{licenseInfo.active_users}</strong> / {licenseInfo.max_users}
              </span>
            </div>
          )}

          <Button
            variant="secondary"
            size="sm"
            leftIcon={<RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />}
            onClick={loadDirectoryData}
            disabled={isLoading}
          >
            Refresh
          </Button>

          <Button
            variant="primary"
            size="sm"
            leftIcon={<UserPlus className="w-4 h-4" />}
            onClick={openCreateModal}
          >
            Add Employee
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

      {/* Search & Filter Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200/80 p-3.5 shadow-xs">
        <div className="w-full md:w-80">
          <Input
            placeholder="Search by name, email, or department..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center rounded-xl bg-slate-100 p-1">
            {(['ALL', 'ADMIN', 'MANAGER', 'STAFF'] as RoleFilter[]).map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => setRoleFilter(role)}
                className={`px-3 py-1.5 rounded-lg text-[13px] font-medium transition-all ${
                  roleFilter === role
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {role === 'ALL' ? 'All Roles' : role.charAt(0) + role.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by account status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-[13px] font-medium text-slate-700 focus:outline-none focus:border-blue-500"
          >
            <option value="ALL">All Status ({users.length})</option>
            <option value="ACTIVE">Active ({activeCount})</option>
            <option value="INACTIVE">Inactive ({inactiveCount})</option>
            <option value="LOCKED">Locked ({lockedCount})</option>
          </select>
        </div>
      </div>

      {/* Directory Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        {isLoading ? (
          <div className="py-20 text-center text-sm text-slate-500">Loading employee directory...</div>
        ) : filteredUsers.length === 0 ? (
          <div className="py-20 text-center space-y-2.5">
            <Users2 className="w-9 h-9 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-900">No employees match your filters</p>
            <p className="text-[13px] text-slate-500">
              Try adjusting your search criteria or add a new employee account.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/60">
                  <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Employee</th>
                  <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Role</th>
                  <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Departments</th>
                  <th className="py-3 px-4 text-[13px] font-semibold text-slate-600">Status</th>
                  <th className="py-3 px-4 text-[13px] font-semibold text-slate-600 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Employee identity */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center font-semibold text-sm shrink-0">
                            {u.full_name?.slice(0, 1).toUpperCase() || '?'}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-slate-900 truncate">
                                {u.full_name}
                              </span>
                              {u.mfa_enabled && (
                                <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[12px] font-medium text-slate-700">
                                  2FA
                                </span>
                              )}
                              {isSelf && (
                                <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[12px] font-medium text-slate-600">
                                  You
                                </span>
                              )}
                            </div>
                            <p className="text-[13px] text-slate-500 truncate">{u.email}</p>
                          </div>
                        </div>
                      </td>

                      {/* Role */}
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[13px] font-medium text-slate-700">
                          <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
                          {u.role}
                        </span>
                      </td>

                      {/* Departments */}
                      <td className="py-3.5 px-4">
                        {u.departments && u.departments.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {u.departments.map((d) => (
                              <span
                                key={d.id}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[13px] text-slate-700"
                              >
                                <span className="font-medium">{d.code}</span>
                                {d.is_lead && (
                                  <span className="text-[12px] font-semibold text-blue-700">Lead</span>
                                )}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[13px] text-slate-400">Unassigned</span>
                        )}
                      </td>

                      {/* Account Status */}
                      <td className="py-3.5 px-4">
                        {!u.is_active ? (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1 text-[13px] font-medium text-amber-800">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            Inactive
                          </span>
                        ) : u.is_locked ? (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1 text-[13px] font-medium text-red-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                            Locked
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[13px] font-medium text-slate-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Active
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<UserCog className="w-3.5 h-3.5 text-slate-500" />}
                            onClick={() => openEditModal(u)}
                          >
                            Edit
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<Building2 className="w-3.5 h-3.5 text-slate-500" />}
                            onClick={() => openAssignModal(u)}
                          >
                            Role & Dept
                          </Button>

                          {u.is_locked ? (
                            <Button
                              variant="subtle"
                              size="sm"
                              leftIcon={<Unlock className="w-3.5 h-3.5" />}
                              onClick={() => handleUnlockUser(u)}
                            >
                              Unlock
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={isSelf || u.role === 'SUPER_ADMIN'}
                              leftIcon={<Lock className="w-3.5 h-3.5 text-slate-500" />}
                              onClick={() => {
                                setSelectedUser(u);
                                setLockDuration('24');
                                setLockReason('');
                                setLockError('');
                                setShowLockModal(true);
                              }}
                            >
                              Lock
                            </Button>
                          )}

                          <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<KeyRound className="w-3.5 h-3.5 text-slate-500" />}
                            onClick={() => {
                              setSelectedUser(u);
                              setNewPassword('');
                              setResetError('');
                              setShowResetModal(true);
                            }}
                          >
                            Reset Password
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Employee Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        icon={<UserPlus className="w-5 h-5" />}
        title="Add New Employee"
        description="Provision an organization user account and optionally assign a department."
        maxWidth="lg"
      >
        <form onSubmit={handleCreateEmployee} className="space-y-4">
          {createError && (
            <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-sm text-red-800">
              {createError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Full Name"
              labelClassName={FIELD_LABEL_CLASS}
              placeholder="e.g. Abebe Kebede"
              value={createFullName}
              onChange={(e) => setCreateFullName(e.target.value)}
              required
              autoFocus
            />

            <Input
              label="Work Email"
              labelClassName={FIELD_LABEL_CLASS}
              type="email"
              placeholder="name@organization.et"
              value={createEmail}
              onChange={(e) => setCreateEmail(e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Initial Password"
              labelClassName={FIELD_LABEL_CLASS}
              type="password"
              placeholder="Minimum 8 chars with letters & numbers"
              value={createPassword}
              onChange={(e) => setCreatePassword(e.target.value)}
              required
            />

            <div>
              <label className={FIELD_LABEL_CLASS}>Account Role</label>
              <select
                value={createRole}
                onChange={(e) => setCreateRole(e.target.value as 'STAFF' | 'MANAGER' | 'ADMIN')}
                className={FIELD_CLASS}
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {departments.length > 0 && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-3">
              <div>
                <label className={FIELD_LABEL_CLASS}>Initial Department (Optional)</label>
                <select
                  value={createDepartmentId}
                  onChange={(e) => setCreateDepartmentId(e.target.value)}
                  className={FIELD_CLASS}
                >
                  <option value="">No initial department</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              {createDepartmentId && (
                <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createIsLead}
                    onChange={(e) => setCreateIsLead(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-blue-500"
                  />
                  <span>Designate as Department Lead</span>
                </label>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="ghost" type="button" onClick={() => setShowCreateModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" isLoading={isSubmittingCreate}>
              Create Employee
            </Button>
          </div>
        </form>
      </Modal>

      {/* Role & Department Membership Modal */}
      <Modal
        isOpen={showAssignModal}
        onClose={() => setShowAssignModal(false)}
        icon={<Building2 className="w-5 h-5" />}
        title="Role & Department Access"
        description={selectedUser ? `${selectedUser.full_name} (${selectedUser.email})` : ''}
        maxWidth="lg"
      >
        <div className="space-y-5">
          {assignError && (
            <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-sm text-red-800">
              {assignError}
            </div>
          )}

          {/* Role Section */}
          <div className="rounded-xl border border-slate-200/80 p-4 space-y-3">
            <h4 className="text-sm font-semibold text-slate-900">Organizational Role</h4>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <select
                value={assignRole}
                onChange={(e) => setAssignRole(e.target.value as 'STAFF' | 'MANAGER' | 'ADMIN')}
                disabled={currentUser?.id === selectedUser?.id || selectedUser?.role === 'SUPER_ADMIN'}
                className={`${FIELD_CLASS} flex-1`}
              >
                {ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <Button
                variant="secondary"
                size="md"
                onClick={handleSaveRole}
                isLoading={isSubmittingAssign}
                disabled={
                  currentUser?.id === selectedUser?.id ||
                  selectedUser?.role === 'SUPER_ADMIN' ||
                  assignRole === selectedUser?.role
                }
              >
                Update Role
              </Button>
            </div>
            {currentUser?.id === selectedUser?.id && (
              <p className="text-[13px] text-slate-500">You cannot modify your own administrative role.</p>
            )}
          </div>

          {/* Current Departments */}
          <div className="space-y-2.5">
            <h4 className="text-sm font-semibold text-slate-900">Current Department Memberships</h4>
            {selectedUser?.departments && selectedUser.departments.length > 0 ? (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden">
                {selectedUser.departments.map((d) => (
                  <div key={d.id} className="flex items-center justify-between px-3.5 py-2.5 bg-white">
                    <div className="flex items-center gap-2.5">
                      <span className="text-sm font-medium text-slate-900">{d.name}</span>
                      <span className="text-[13px] text-slate-500">({d.code})</span>
                      {d.is_lead && (
                        <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[12px] font-medium text-blue-700">
                          Department Lead
                        </span>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Trash2 className="w-3.5 h-3.5 text-slate-500" />}
                      onClick={() => handleRemoveDepartment(d.id)}
                      disabled={isSubmittingAssign}
                    >
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-slate-500 rounded-xl border border-dashed border-slate-200 px-3.5 py-3">
                Not assigned to any department yet.
              </p>
            )}
          </div>

          {/* Assign / Update Department */}
          {departments.length > 0 && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4 space-y-3">
              <h4 className="text-sm font-semibold text-slate-900">Assign or Update Department</h4>
              <div>
                <label className={FIELD_LABEL_CLASS}>Department</label>
                <select
                  value={assignDeptId}
                  onChange={(e) => setAssignDeptId(e.target.value)}
                  className={FIELD_CLASS}
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.code})
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={assignIsLead}
                  onChange={(e) => setAssignIsLead(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-blue-500"
                />
                <span>Set as Department Lead (approver for department routing)</span>
              </label>

              <div className="flex justify-end">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleAssignDepartment}
                  isLoading={isSubmittingAssign}
                  disabled={!assignDeptId}
                >
                  Save Membership
                </Button>
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <Button variant="ghost" onClick={() => setShowAssignModal(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>

      {/* Lock User Modal */}
      <Modal
        isOpen={showLockModal}
        onClose={() => setShowLockModal(false)}
        icon={<Lock className="w-5 h-5" />}
        title="Lock Employee Account"
        description={selectedUser ? `${selectedUser.full_name} (${selectedUser.email})` : ''}
      >
        <form onSubmit={handleLockUser} className="space-y-4">
          {lockError && (
            <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-sm text-red-800">
              {lockError}
            </div>
          )}

          <div>
            <label className={FIELD_LABEL_CLASS}>Lock Duration</label>
            <select
              value={lockDuration}
              onChange={(e) => setLockDuration(e.target.value)}
              className={FIELD_CLASS}
            >
              <option value="1">1 hour</option>
              <option value="24">24 hours</option>
              <option value="168">7 days</option>
              <option value="87600">Indefinite suspension</option>
            </select>
          </div>

          <Input
            label="Reason"
            labelClassName={FIELD_LABEL_CLASS}
            placeholder="Security investigation or policy suspension..."
            value={lockReason}
            onChange={(e) => setLockReason(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="ghost" type="button" onClick={() => setShowLockModal(false)}>
              Cancel
            </Button>
            <Button variant="danger" type="submit" isLoading={isSubmittingLock}>
              Confirm Lock
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        isOpen={showResetModal}
        onClose={() => setShowResetModal(false)}
        icon={<KeyRound className="w-5 h-5" />}
        title="Force Password Reset"
        description={selectedUser ? `${selectedUser.full_name} (${selectedUser.email})` : ''}
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          {resetError && (
            <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-sm text-red-800">
              {resetError}
            </div>
          )}

          <Input
            label="New Password"
            labelClassName={FIELD_LABEL_CLASS}
            type="password"
            placeholder="Minimum 8 characters with letters and numbers"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            required
            autoFocus
          />

          <p className="text-[13px] text-slate-500">
            Resetting this password terminates all active sessions and unlocks any temporary lockout.
          </p>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="ghost" type="button" onClick={() => setShowResetModal(false)}>
              Cancel
            </Button>
            <Button variant="primary" type="submit" isLoading={isSubmittingReset}>
              Reset Password
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Employee & Active Sessions Modal */}
      <Modal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        icon={<UserCog className="w-5 h-5" />}
        title="Edit Employee & Sessions"
        description={selectedUser ? `${selectedUser.full_name} (${selectedUser.email})` : ''}
        maxWidth="lg"
      >
        <div className="space-y-5">
          {editError && (
            <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-sm text-red-800">
              {editError}
            </div>
          )}

          <form onSubmit={handleSaveEmployeeEdit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Full Name"
                labelClassName={FIELD_LABEL_CLASS}
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                required
              />

              <Input
                label="Phone Number"
                labelClassName={FIELD_LABEL_CLASS}
                placeholder="+251 91 123 4567"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
              />
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-slate-900">Account Active</div>
                <p className="text-[13px] text-slate-500">
                  Deactivating prevents login and revokes all active device sessions immediately.
                </p>
              </div>
              <input
                type="checkbox"
                aria-label="Account active"
                checked={editIsActive}
                onChange={(e) => setEditIsActive(e.target.checked)}
                disabled={currentUser?.id === selectedUser?.id || selectedUser?.role === 'SUPER_ADMIN'}
                className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-blue-500 shrink-0"
              />
            </div>

            <div className="flex justify-between items-center gap-2">
              {selectedUser?.mfa_enabled ? (
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  onClick={handleResetUserMfa}
                  disabled={isSavingEdit}
                >
                  Reset 2FA Device
                </Button>
              ) : (
                <span />
              )}
              <Button variant="primary" size="sm" type="submit" isLoading={isSavingEdit}>
                Save Employee Details
              </Button>
            </div>
          </form>

          {/* Employee Active Sessions */}
          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <MonitorSmartphone className="w-4 h-4 text-slate-600" />
              <span>Active Sessions ({userSessions.length})</span>
            </div>

            {isLoadingUserSessions ? (
              <p className="text-[13px] text-slate-500 py-3">Loading active sessions...</p>
            ) : userSessions.length === 0 ? (
              <p className="text-[13px] text-slate-500 rounded-xl border border-dashed border-slate-200 px-3.5 py-3">
                No active refresh sessions recorded for this employee.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 overflow-hidden max-h-48 overflow-y-auto">
                {userSessions.map((session) => (
                  <div
                    key={session.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {session.user_agent || 'Web Client Session'}
                      </p>
                      <p className="text-[13px] text-slate-500">
                        IP: {session.client_ip || 'Unknown'} · Active{' '}
                        {new Date(session.last_active_at).toLocaleString()}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRevokeEmployeeSession(session.id)}
                      isLoading={revokingSessionId === session.id}
                    >
                      Revoke
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <Button variant="ghost" onClick={() => setShowEditModal(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
