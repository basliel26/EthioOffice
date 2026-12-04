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
  ShieldCheck,
  Copy,
} from 'lucide-react';
import { authApi } from '../../api/client';
import type { UserSessionItem, MfaStatusInfo, MfaSetupInfo } from '../../api/types';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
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

  // Two-Factor Authentication (TOTP) state
  const [mfaStatus, setMfaStatus] = useState<MfaStatusInfo | null>(null);
  const [mfaSetup, setMfaSetup] = useState<MfaSetupInfo | null>(null);
  const [mfaSetupCode, setMfaSetupCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedRecovery, setCopiedRecovery] = useState(false);
  const [mfaError, setMfaError] = useState('');
  const [mfaSuccess, setMfaSuccess] = useState('');
  const [isBusyMfa, setIsBusyMfa] = useState(false);

  // Disable / Regenerate Modal state
  const [mfaModalMode, setMfaModalMode] = useState<'disable' | 'regenerate' | null>(null);
  const [mfaModalPassword, setMfaModalPassword] = useState('');
  const [mfaModalCode, setMfaModalCode] = useState('');
  const [mfaModalError, setMfaModalError] = useState('');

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

  const loadMfaStatus = useCallback(async () => {
    try {
      const status = await authApi.getMfaStatus();
      setMfaStatus(status);
    } catch {
      // ignore initial probe error
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(async () => {
      if (!cancelled) {
        await Promise.all([loadSessions(), loadMfaStatus()]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loadSessions, loadMfaStatus]);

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

  const handleStartMfaSetup = async () => {
    setMfaError('');
    setMfaSuccess('');
    setRecoveryCodes(null);
    setIsBusyMfa(true);
    try {
      const setup = await authApi.beginMfaSetup();
      setMfaSetup(setup);
      setMfaSetupCode('');
    } catch (err) {
      setMfaError(getApiErrorMessage(err, 'Unable to initialize two-factor setup.'));
    } finally {
      setIsBusyMfa(false);
    }
  };

  const handleConfirmMfaSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setMfaError('');
    setIsBusyMfa(true);
    try {
      const res = await authApi.confirmMfaSetup(mfaSetupCode.trim());
      setRecoveryCodes(res.recovery_codes);
      setCopiedRecovery(false);
      setMfaSetup(null);
      setMfaSetupCode('');
      setMfaSuccess('Two-factor authentication is now active. Save your recovery codes below.');
      await loadMfaStatus();
      try {
        const refreshed = await authApi.getMe();
        updateUser(refreshed);
      } catch {
        // non-critical
      }
    } catch (err) {
      setMfaError(getApiErrorMessage(err, 'Invalid authenticator verification code.'));
    } finally {
      setIsBusyMfa(false);
    }
  };

  const handleMfaModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaModalMode) return;
    setMfaModalError('');
    setIsBusyMfa(true);
    try {
      if (mfaModalMode === 'disable') {
        await authApi.disableMfa(mfaModalPassword, mfaModalCode.trim());
        setMfaSuccess('Two-factor authentication has been disabled.');
        setRecoveryCodes(null);
      } else {
        const res = await authApi.regenerateBackupCodes(mfaModalPassword, mfaModalCode.trim());
        setRecoveryCodes(res.recovery_codes);
        setCopiedRecovery(false);
        setMfaSuccess('Generated new one-time recovery codes. Previous codes are now invalid.');
      }
      setMfaModalMode(null);
      setMfaModalPassword('');
      setMfaModalCode('');
      await loadMfaStatus();
      try {
        const refreshed = await authApi.getMe();
        updateUser(refreshed);
      } catch {
        // non-critical
      }
    } catch (err) {
      setMfaModalError(getApiErrorMessage(err, 'Verification failed.'));
    } finally {
      setIsBusyMfa(false);
    }
  };

  const handleCopyRecoveryCodes = async () => {
    if (!recoveryCodes) return;
    try {
      await navigator.clipboard.writeText(recoveryCodes.join('\n'));
      setCopiedRecovery(true);
    } catch {
      // ignore clipboard errors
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

      {/* 4. Two-Factor Authentication (TOTP MFA) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-700">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="text-base font-bold text-slate-900">Two-Factor Authentication (2FA)</h3>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[13px] font-medium text-slate-700">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      mfaStatus?.mfa_enabled ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                  {mfaStatus?.mfa_enabled ? 'Enabled' : 'Not Enabled'}
                </span>
              </div>
              <p className="text-[13px] text-slate-500 mt-0.5">
                Protect your account with a 6-digit TOTP authenticator app and single-use backup codes.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mfaStatus?.mfa_enabled ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setMfaModalPassword('');
                    setMfaModalCode('');
                    setMfaModalError('');
                    setMfaModalMode('regenerate');
                  }}
                >
                  Regenerate Recovery Codes
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setMfaModalPassword('');
                    setMfaModalCode('');
                    setMfaModalError('');
                    setMfaModalMode('disable');
                  }}
                >
                  Disable 2FA
                </Button>
              </>
            ) : (
              !mfaSetup && (
                <Button variant="primary" size="sm" onClick={handleStartMfaSetup} isLoading={isBusyMfa}>
                  Set Up Authenticator
                </Button>
              )
            )}
          </div>
        </div>

        {mfaStatus?.org_requires_admin_mfa && !mfaStatus.mfa_enabled && (
          <div className="flex items-center gap-2.5 p-3 rounded-xl border border-amber-200 bg-amber-50/70 text-amber-900 text-sm">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Organization security policy requires administrators to enable Two-Factor Authentication.
            </span>
          </div>
        )}

        {mfaSuccess && (
          <div className="flex items-center gap-2.5 p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 text-emerald-900 text-sm">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{mfaSuccess}</span>
          </div>
        )}

        {mfaError && (
          <div className="flex items-center gap-2.5 p-3 rounded-xl border border-red-200 bg-red-50/70 text-red-800 text-sm">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{mfaError}</span>
          </div>
        )}

        {mfaStatus?.mfa_enabled && !mfaSetup && (
          <p className="text-[13px] text-slate-600">
            Backup recovery codes remaining: <strong>{mfaStatus.backup_codes_remaining}</strong>
          </p>
        )}

        {mfaSetup && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 rounded-xl border border-slate-200/80 bg-slate-50/60 p-5">
            <div className="flex flex-col items-center justify-center gap-3 bg-white rounded-xl border border-slate-200/80 p-4">
              <img
                src={mfaSetup.qr_svg_data_uri}
                alt="Scan QR code with authenticator app"
                className="w-44 h-44"
              />
              <div className="text-center space-y-1">
                <p className="text-[13px] font-medium text-slate-700">Manual Setup Key</p>
                <p className="text-[13px] font-mono text-slate-900 select-all break-all">
                  {mfaSetup.secret}
                </p>
              </div>
            </div>

            <form onSubmit={handleConfirmMfaSetup} className="space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-slate-900">Verify Authenticator App</h4>
                <p className="text-[13px] text-slate-600">
                  Scan the QR code using Google Authenticator, Microsoft Authenticator, or FreeOTP, then enter the 6-digit code below.
                </p>
                <Input
                  label="6-Digit Verification Code"
                  labelClassName={FIELD_LABEL_CLASS}
                  placeholder="123456"
                  value={mfaSetupCode}
                  onChange={(e) => setMfaSetupCode(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button variant="ghost" type="button" onClick={() => setMfaSetup(null)}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit" isLoading={isBusyMfa}>
                  Verify & Activate
                </Button>
              </div>
            </form>
          </div>
        )}

        {recoveryCodes && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-emerald-950">One-Time Backup Recovery Codes</h4>
                <p className="text-[13px] text-emerald-800">
                  Store these safely. Each code works once if you lose access to your authenticator device.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Copy className="w-3.5 h-3.5" />}
                onClick={handleCopyRecoveryCodes}
              >
                {copiedRecovery ? 'Copied' : 'Copy All'}
              </Button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {recoveryCodes.map((rc) => (
                <code
                  key={rc}
                  className="rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-center text-[13px] font-mono font-semibold text-slate-900"
                >
                  {rc}
                </code>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Disable / Regenerate Recovery Codes Modal */}
      <Modal
        isOpen={Boolean(mfaModalMode)}
        onClose={() => setMfaModalMode(null)}
        icon={<ShieldCheck className="w-5 h-5" />}
        title={mfaModalMode === 'disable' ? 'Disable Two-Factor Authentication' : 'Regenerate Recovery Codes'}
        description="Confirm your password and a valid authenticator code."
      >
        <form onSubmit={handleMfaModalSubmit} className="space-y-4">
          {mfaModalError && (
            <div className="rounded-xl border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-sm text-red-800">
              {mfaModalError}
            </div>
          )}

          <Input
            label="Current Password"
            labelClassName={FIELD_LABEL_CLASS}
            type="password"
            value={mfaModalPassword}
            onChange={(e) => setMfaModalPassword(e.target.value)}
            required
            autoFocus
          />

          <Input
            label={mfaModalMode === 'disable' ? '6-Digit Code or Backup Code' : '6-Digit Authenticator Code'}
            labelClassName={FIELD_LABEL_CLASS}
            placeholder="123456"
            value={mfaModalCode}
            onChange={(e) => setMfaModalCode(e.target.value)}
            required
          />

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button variant="ghost" type="button" onClick={() => setMfaModalMode(null)}>
              Cancel
            </Button>
            <Button
              variant={mfaModalMode === 'disable' ? 'danger' : 'primary'}
              type="submit"
              isLoading={isBusyMfa}
            >
              {mfaModalMode === 'disable' ? 'Disable 2FA' : 'Generate New Codes'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
