import React, { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';

// Page Imports
import Login from '../pages/Login';
import AdminPanel from '../pages/AdminPanel';
import Monitor from '../pages/Monitor';
import PatientList from '../pages/PatientList';
import PatientForm from '../pages/PatientForm';
import PatientDetail from '../pages/PatientDetail';

// Protected Route Guard (Nurse + Admin)
const ProtectedRoute = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuthStore();
  
  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-darkBg">
        <div className="flex flex-col items-center gap-4">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-t-accentCyan border-gray-700"></div>
          <div className="text-sm font-mono text-accentCyan">Authenticating telemetry systems...</div>
        </div>
      </div>
    );
  }
  
  return isAuthenticated ? children : <Navigate to="/login" replace />;
};

// Admin Only Guard
const AdminRoute = ({ children }) => {
  const { role, isAuthenticated, isLoading } = useAuthStore();
  
  if (isLoading) return null;
  
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  
  return role === 'admin' ? children : <Navigate to="/monitor" replace />;
};

const AppRouter = () => {
  const loadFromStorage = useAuthStore((state) => state.loadFromStorage);
  const verifySession = useAuthStore((state) => state.verifySession);

  useEffect(() => {
    // Check local storage credentials on app initialization
    loadFromStorage();
    verifySession();
  }, [loadFromStorage, verifySession]);

  return (
    <BrowserRouter>
      <Routes>
        {/* Public Route */}
        <Route path="/login" element={<Login />} />

        {/* Protected Dashboard Redirect */}
        <Route 
          path="/dashboard" 
          element={
            <AdminRoute>
              <Navigate to="/admin/nurses" replace />
            </AdminRoute>
          } 
        />

        {/* Admin Only Paths */}
        <Route 
          path="/admin/nurses" 
          element={
            <AdminRoute>
              <AdminPanel />
            </AdminRoute>
          } 
        />
        <Route 
          path="/admin/patients" 
          element={
            <AdminRoute>
              <PatientList />
            </AdminRoute>
          } 
        />
        <Route 
          path="/admin/patients/new" 
          element={
            <AdminRoute>
              <PatientForm />
            </AdminRoute>
          } 
        />
        <Route 
          path="/admin/patients/:id" 
          element={
            <AdminRoute>
              <PatientDetail />
            </AdminRoute>
          } 
        />

        {/* Shared Routes (Nurses + Admins) */}
        <Route 
          path="/monitor" 
          element={
            <ProtectedRoute>
              <Monitor />
            </ProtectedRoute>
          } 
        />
        <Route 
          path="/monitor/patient/:id" 
          element={
            <ProtectedRoute>
              {/* Opens monitor page with active patient panel overlayed directly */}
              <Monitor />
            </ProtectedRoute>
          } 
        />

        {/* Catch-all Wildcard Route */}
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
};

export default AppRouter;
