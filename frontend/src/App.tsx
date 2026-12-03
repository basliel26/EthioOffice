import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SearchProvider } from './context/SearchContext';
import { AppShell } from './components/layout/AppShell';
import { CommandPalette } from './components/search/CommandPalette';
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterOrgPage } from './pages/auth/RegisterOrgPage';
import { DrivePage } from './pages/drive/DrivePage';
import { LettersPage } from './pages/letters/LettersPage';
import { SearchPage } from './pages/search/SearchPage';
import { AdminAuditPage } from './pages/admin/AdminAuditPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { AdminOrganizationPage } from './pages/admin/AdminOrganizationPage';
import { UserProfilePage } from './pages/profile/UserProfilePage';
import { DocumentEditorPage } from './pages/editor/DocumentEditorPage';
import { PublicSharePage } from './pages/public/PublicSharePage';
import { PublicDropboxPage } from './pages/public/PublicDropboxPage';

const ProtectedLayout: React.FC = () => {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading workspace...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return (
    <>
      <AppShell />
      <CommandPalette />
    </>
  );
};

const ProtectedEditorRoute: React.FC = () => {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 text-sm text-slate-500">
        Loading document...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <DocumentEditorPage />;
};

const AdminRoute: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
  if (!isAdmin) {
    return <Navigate to="/drive/personal" replace />;
  }
  return children;
};

export default function App() {
  return (
    <AuthProvider>
      <SearchProvider>
        <BrowserRouter>
          <Routes>
          {/* Public Portal & Auth Routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterOrgPage />} />
          <Route path="/share/:token" element={<PublicSharePage />} />
          <Route path="/dropbox/:token" element={<PublicDropboxPage />} />

          {/* Fullscreen Document Workspace Route */}
          <Route path="/editor/:fileId" element={<ProtectedEditorRoute />} />

          {/* Authenticated Application Shell Routes */}
          <Route element={<ProtectedLayout />}>
            <Route path="/" element={<Navigate to="/drive/personal" replace />} />
            
            {/* Drive & File Workspace */}
            <Route path="/drive" element={<Navigate to="/drive/personal" replace />} />
            <Route path="/drive/personal" element={<DrivePage key="PERSONAL" viewMode="PERSONAL" />} />
            <Route path="/drive/company" element={<DrivePage key="COMPANY" viewMode="COMPANY" />} />
            <Route path="/drive/shared" element={<DrivePage key="SHARED" viewMode="SHARED" />} />
            <Route path="/drive/starred" element={<DrivePage key="STARRED" viewMode="STARRED" />} />
            <Route path="/drive/recent" element={<DrivePage key="RECENT" viewMode="RECENT" />} />
            <Route path="/drive/trash" element={<DrivePage key="TRASH" viewMode="TRASH" />} />

            {/* Official Letter Registry */}
            <Route path="/letters" element={<LettersPage key="ALL" defaultDirection="ALL" />} />
            <Route path="/letters/inward" element={<LettersPage key="INWARD" defaultDirection="INWARD" />} />
            <Route path="/letters/outward" element={<LettersPage key="OUTWARD" defaultDirection="OUTWARD" />} />
            <Route path="/letters/memos" element={<LettersPage key="INTERNAL_MEMO" defaultDirection="INTERNAL_MEMO" />} />
            <Route path="/letters/:id" element={<LettersPage />} />

            {/* Workspace Search */}
            <Route path="/search" element={<SearchPage />} />

            {/* Admin & Compliance */}
            <Route
              path="/admin/organization"
              element={
                <AdminRoute>
                  <AdminOrganizationPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/audit"
              element={
                <AdminRoute>
                  <AdminAuditPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/users"
              element={
                <AdminRoute>
                  <AdminUsersPage />
                </AdminRoute>
              }
            />

            {/* User Profile */}
            <Route path="/profile" element={<UserProfilePage />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
      </SearchProvider>
    </AuthProvider>
  );
}
