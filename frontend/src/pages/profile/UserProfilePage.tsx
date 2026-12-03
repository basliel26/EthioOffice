import React, { useState, useEffect, useCallback } from 'react';
import {
  User,
  Phone,
  KeyRound,
  Lock,
  CheckCircle2,
  AlertCircle,
  MonitorSmartphone,
  LogOut,
  RefreshCw,
  Building2,
} from 'lucide-react';
import { authApi } from '../../api/client';
import type { UserSessionItem } from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { getApiErrorMessage } from '../../utils/error';

const FIELD_LABEL_CLASS = 'block text-sm font-medium text-slate-700 mb-1.5';

function formatTimestamp(dateStr?: string): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime())
    ? dateStr
    : d.toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
}

export const UserProfilePage: React.FC = () => {
  const { user, updateUser, logout } = useAuth();

  // Profile form state
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phoneNumber, setPhoneNumber] = useState(user?.phone_number || '');
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState(false);
  const [profileError, setProfileError] = useState('');

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  // Sessions state
  const [sessions, setSessions] = useState<UserSessionItem[]>([]);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);
  const [sessionsError, setSessionsError] = useState('');
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [isLoggingOutAll, setIsLoggingOutAll] = useState(false);

  const loadSessions = useCallback(async () => {
    setIsLoadingSessions(true);
    setSessionsError('');
    try {
      const list = await authApi.listSessions();
      setSessions(list);
    } catch (err) {
      setSessionsError(getApiErrorMessage(err, 'Unable to load active sessions.'));
    } finally {
      setIsLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(async () => {
      if (!cancelled) {
        await loadSessions();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadSessions]);

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileSuccess(false);
    setProfileError('');
    setIsUpdatingProfile(true);
    try {
      const updated = await authApi.updateProfile({
        full_name: fullName.trim(),
        phone_number: phoneNumber.trim() || undefined,
      });
      updateUser(updated);
      setProfileSuccess(true);
    } catch (err) {
      setProfileError(getApiErrorMessage(err, 'Failed to update profile details.'));
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordSuccess(false);
    setPasswordError('');

    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setIsChangingPassword(true);
    try {
      await authApi.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setPasswordSuccess(true);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await loadSessions();
    } catch (err) {
      setPasswordError(getApiErrorMessage(err, 'Failed to update password.'));
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setRevokingId(sessionId);
    setSessionsError('');
    try {
      await authApi.revokeSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    } catch (err) {
      setSessionsError(getApiErrorMessage(err, 'Failed to revoke device session.'));
    } finally {
      setRevokingId(null);
    }
  };

  const handleLogoutAllDevices = async () => {
    setIsLoggingOutAll(true);
    setSessionsError('');
    try {
      await authApi.logoutAll();
      logout();
    } catch (err) {
      setSessionsError(getApiErrorMessage(err, 'Failed to revoke all sessions.'));
      setIsLoggingOutAll(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      {/* Header */}
      <div className="pb-4 border-b border-slate-200/70">
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">Profile & Security</h1>
        <p className="text-[13px] text-slate-500 mt-1">
          Manage your personal account information, password, and active device sessions.
        </p>
      </div>

      {/* Organization & Membership Card */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold text-sm shrink-0">
            {user?.organization.name?.slice(0, 2).toUpperCase() || 'EO'}
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">{user?.organization.name}</h2>
            <p className="text-[13px] text-slate-500 mt-0.5">Work account: {user?.email}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user?.departments?.map((d) => (
            <span
              key={d.id}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[13px] font-medium text-slate-700"
            >
              <Building2 className="w-3.5 h-3.5 text-slate-500" />
              {d.name}
              {d.is_lead ? ' (Lead)' : ''}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[13px] font-semibold text-slate-800">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            {user?.role}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Profile Details Form */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Personal Details</h3>
            <p className="text-[13px] text-slate-500 mt-0.5">
              Update your display name and office contact number.
            </p>
          </div>

          {profileSuccess && (
            <div className="flex items-center gap-2.5 p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-900 text-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Profile details saved successfully.</span>
            </div>
          )}

          {profileError && (
            <div className="flex items-center gap-2.5 p-3 rounded-xl border border-red-200 bg-red-50/70 text-red-800 text-sm">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{profileError}</span>
            </div>
          )}

          <form onSubmit={handleUpdateProfile} className="space-y-4">
            <Input
              label="Full Name"
              labelClassName={FIELD_LABEL_CLASS}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              leftIcon={<User className="w-4 h-4" />}
              required
            />

            <Input
              label="Phone Number"
              labelClassName={FIELD_LABEL_CLASS}
              placeholder="+251 91 123 4567"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              leftIcon={<Phone className="w-4 h-4" />}
            />

            <div className="flex justify-end pt-2">
              <Button variant="primary" size="sm" type="submit" isLoading={isUpdatingProfile}>
                Save Profile
              </Button>
            </div>
          </form>
        </div>

        {/* 2. Change Password Form */}
        <div className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">Change Password</h3>
            <p className="text-[13px] text-slate-500 mt-0.5">
              Use at least 8 characters including both letters and numbers.
            </p>
          </div>

          {passwordSuccess && (
            <div className="flex items-center gap-2.5 p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-900 text-sm">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Password updated successfully.</span>
            </div>
          )}

          {passwordError && (
            <div className="flex items-center gap-2.5 p-3 rounded-xl border border-red-200 bg-red-50/70 text-red-800 text-sm">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{passwordError}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-3.5">
            <Input
              label="Current Password"
              labelClassName={FIELD_LABEL_CLASS}
              type="password"
              placeholder="Enter current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              leftIcon={<KeyRound className="w-4 h-4" />}
              required
            />

            <Input
              label="New Password"
              labelClassName={FIELD_LABEL_CLASS}
              type="password"
              placeholder="Minimum 8 chars with letters & numbers"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              leftIcon={<Lock className="w-4 h-4" />}
              required
            />

            <Input
              label="Confirm New Password"
              labelClassName={FIELD_LABEL_CLASS}
              type="password"
              placeholder="Re-enter new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              leftIcon={<Lock className="w-4 h-4" />}
              required
            />

            <div className="flex justify-end pt-2">
              <Button variant="primary" size="sm" type="submit" isLoading={isChangingPassword}>
                Update Password
              </Button>
            </div>
          </form>
        </div>
      </div>

      {/* 3. Active Device Sessions */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-700">
              <MonitorSmartphone className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Active Sessions</h3>
              <p className="text-[13px] text-slate-500">
                Review active sign-ins and revoke unrecognized devices.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isLoadingSessions ? 'animate-spin' : ''}`} />}
              onClick={loadSessions}
              disabled={isLoadingSessions}
            >
              Refresh
            </Button>
            <Button
              variant="danger"
              size="sm"
              leftIcon={<LogOut className="w-3.5 h-3.5" />}
              onClick={handleLogoutAllDevices}
              isLoading={isLoggingOutAll}
              disabled={sessions.length === 0}
            >
              Sign Out All Devices
            </Button>
          </div>
        </div>

        {sessionsError && (
          <div className="m-4 flex items-center gap-2.5 p-3 rounded-xl border border-red-200 bg-red-50/70 text-red-800 text-sm">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{sessionsError}</span>
          </div>
        )}

        {isLoadingSessions ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading active sessions...</div>
        ) : sessions.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No active refresh token sessions recorded.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {sessions.map((session) => (
              <div
                key={session.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-6 py-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {session.user_agent || 'Web Client Session'}
                    </span>
                    {session.is_current && (
                      <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[12px] font-medium text-slate-700">
                        Current
                      </span>
                    )}
                  </div>
                  <p className="text-[13px] text-slate-500 mt-0.5">
                    IP: {session.client_ip || 'Unknown'} · Last active: {formatTimestamp(session.last_active_at)} · Signed in: {formatTimestamp(session.created_at)}
                  </p>
                </div>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleRevokeSession(session.id)}
                  isLoading={revokingId === session.id}
                >
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
