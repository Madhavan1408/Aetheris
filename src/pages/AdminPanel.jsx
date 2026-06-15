import React, { useState, useEffect } from 'react';
import TopNav from '../components/layout/TopNav';
import AlertFeed from '../components/AlertFeed/AlertFeed';
import CopilotPanel from '../components/Copilot/CopilotPanel';
import { useMonitorWebSocket } from '../hooks/useMonitorWebSocket';
import { UserCheck, UserX, RefreshCw, KeyRound, UserPlus } from 'lucide-react';
import api from '../api/axios';

const AdminPanel = () => {
  // Setup WebSocket connection in background for alerts
  useMonitorWebSocket();

  const [nurses, setNurses] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  // Form states
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [password, setPassword] = useState('');
  const [formSuccess, setFormSuccess] = useState('');
  const [formError, setFormError] = useState('');

  // Password reset modal states
  const [selectedNurse, setSelectedNurse] = useState(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetSuccess, setResetSuccess] = useState('');
  const [resetError, setResetError] = useState('');

  const fetchNurses = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await api.get('/auth/nurses');
      setNurses(response.data);
    } catch (e) {
      console.error(e);
      setError("Failed to load registered nurses log.");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchNurses();
  }, []);

  const handleRegister = async (e) => {
    e.preventDefault();
    setFormError('');
    setFormSuccess('');

    try {
      await api.post('/auth/register', {
        username: username.trim(),
        email: email.trim(),
        role: 'nurse',
        department: department.trim(),
        password: password
      });
      
      setFormSuccess(`Nurse user '${username}' registered successfully!`);
      setUsername('');
      setEmail('');
      setDepartment('');
      setPassword('');
      fetchNurses(); // Refresh list
    } catch (err) {
      console.error(err);
      setFormError(err.response?.data?.detail || "Registration failed. Check parameters.");
    }
  };

  const handleToggleStatus = async (id, currentStatus) => {
    try {
      await api.patch(`/auth/users/${id}/status`, { is_active: !currentStatus });
      fetchNurses();
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || "Status update failed.");
    }
  };

  const handlePasswordReset = async (e) => {
    e.preventDefault();
    setResetError('');
    setResetSuccess('');
    
    if (!selectedNurse) return;

    try {
      await api.patch(`/auth/users/${selectedNurse.id}/reset-password`, {
        new_password: newPassword
      });
      setResetSuccess(`Password for ${selectedNurse.username} updated successfully!`);
      setNewPassword('');
      setTimeout(() => {
        setSelectedNurse(null);
        setResetSuccess('');
      }, 2000);
    } catch (err) {
      console.error(err);
      setResetError(err.response?.data?.detail || "Password reset failed.");
    }
  };

  return (
    <div className="min-h-screen bg-darkBg text-gray-200">
      <TopNav />

      <main className="mx-auto max-w-7xl px-6 py-8 space-y-8">
        
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-white leading-none">Administration Panel</h1>
          <p className="text-xs text-gray-400">Manage registered ICU nurses, credential permissions, and system controls.</p>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          
          {/* Table List (2/3 cols) */}
          <div className="rounded-lg border border-darkBorder bg-darkCard p-6 col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-sans text-sm font-bold tracking-wide text-white uppercase">ICU Nurse Staff Registry</h2>
              <button 
                onClick={fetchNurses} 
                className="text-gray-400 hover:text-white transition-colors"
                title="Refresh staff registry"
              >
                <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {error ? (
              <div className="rounded bg-red-950/20 border border-red-500/20 p-4 text-xs font-mono text-accentRed">
                {error}
              </div>
            ) : isLoading && nurses.length === 0 ? (
              <div className="flex h-36 items-center justify-center text-xs font-mono text-gray-500">Loading nurses logs...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-sans">
                  <thead>
                    <tr className="border-b border-darkBorder text-gray-500 uppercase text-[10px] font-bold tracking-wider">
                      <th className="pb-3">Name / Handle</th>
                      <th className="pb-3">Email Address</th>
                      <th className="pb-3">Department</th>
                      <th className="pb-3">Status</th>
                      <th className="pb-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-darkBorder">
                    {nurses.map((nurse) => (
                      <tr key={nurse.id} className="hover:bg-darkBg/30">
                        <td className="py-3.5 font-medium text-white">{nurse.username}</td>
                        <td className="py-3.5 font-mono text-gray-400">{nurse.email}</td>
                        <td className="py-3.5 text-gray-400">{nurse.department || 'Unassigned'}</td>
                        <td className="py-3.5">
                          <span className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold ${
                            nurse.is_active 
                              ? 'bg-emerald-950/40 text-accentGreen border border-emerald-500/20' 
                              : 'bg-red-950/40 text-accentRed border border-red-500/20'
                          }`}>
                            {nurse.is_active ? 'ACTIVE' : 'DEACTIVATED'}
                          </span>
                        </td>
                        <td className="py-3.5 text-right space-x-2">
                          {/* Toggle Status */}
                          <button
                            onClick={() => handleToggleStatus(nurse.id, nurse.is_active)}
                            className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold transition-colors ${
                              nurse.is_active 
                                ? 'bg-red-950/40 border border-red-500/20 text-accentRed hover:bg-red-950/60' 
                                : 'bg-emerald-950/40 border border-emerald-500/20 text-accentGreen hover:bg-emerald-950/60'
                            }`}
                          >
                            {nurse.is_active ? <UserX className="h-3 w-3" /> : <UserCheck className="h-3 w-3" />}
                            <span>{nurse.is_active ? 'Deactivate' : 'Activate'}</span>
                          </button>
                          
                          {/* Reset Password */}
                          <button
                            onClick={() => setSelectedNurse(nurse)}
                            className="inline-flex items-center gap-1 rounded bg-gray-900 border border-darkBorder hover:border-gray-600 px-2 py-1 text-[10px] font-semibold text-gray-300 transition-colors"
                          >
                            <KeyRound className="h-3 w-3" />
                            <span>Reset Credentials</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                    {nurses.length === 0 && (
                      <tr>
                        <td colSpan="5" className="py-8 text-center text-gray-500 font-mono italic">No nurses registered yet.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Creation Form Panel (1/3 col) */}
          <div className="rounded-lg border border-darkBorder bg-darkCard p-6 space-y-4 h-fit">
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-accentCyan" />
              <h2 className="font-sans text-sm font-bold tracking-wide text-white uppercase">Register Nurse Profile</h2>
            </div>

            {formSuccess && (
              <div className="rounded border border-emerald-500/20 bg-emerald-950/25 p-3 text-xs font-mono text-accentGreen">
                {formSuccess}
              </div>
            )}
            {formError && (
              <div className="rounded border border-red-500/20 bg-red-950/25 p-3 text-xs font-mono text-accentRed">
                {formError}
              </div>
            )}

            <form onSubmit={handleRegister} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Username / Staff ID</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. nurse_lee"
                  className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs font-mono text-white focus:border-accentCyan focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Email Address</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. lee@nexuscare.ai"
                  className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs font-mono text-white focus:border-accentCyan focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Department / Ward</label>
                <input
                  type="text"
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="e.g. ICU B"
                  className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs text-white focus:border-accentCyan focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Temp Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars, number, special char"
                  className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs font-mono text-white focus:border-accentCyan focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded bg-accentCyan py-2.5 text-xs font-bold text-darkBg hover:bg-cyan-400 transition-colors mt-2"
              >
                Register Account
              </button>
            </form>
          </div>

        </div>

      </main>

      {/* Password Reset Modal */}
      {selectedNurse && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-sm rounded-lg border border-darkBorder bg-darkCard p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-darkBorder pb-3">
              <h3 className="font-sans text-sm font-bold text-white uppercase">Reset Staff Credentials</h3>
              <button 
                onClick={() => setSelectedNurse(null)} 
                className="text-gray-400 hover:text-white"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>
            
            <p className="text-xs text-gray-400">
              Provide a new temporary password for nurse user <span className="font-mono text-white font-semibold">{selectedNurse.username}</span>.
            </p>

            {resetSuccess && (
              <div className="rounded border border-emerald-500/20 bg-emerald-950/25 p-3 text-xs font-mono text-accentGreen">
                {resetSuccess}
              </div>
            )}
            {resetError && (
              <div className="rounded border border-red-500/20 bg-red-950/25 p-3 text-xs font-mono text-accentRed">
                {resetError}
              </div>
            )}

            <form onSubmit={handlePasswordReset} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">New Temp Password</label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 8 chars, number, special char"
                  className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs font-mono text-white focus:border-accentCyan focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded bg-accentRed py-2.5 text-xs font-bold text-white hover:bg-red-500 transition-colors mt-2"
              >
                Reset Password
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Floating Alert overlays */}
      <AlertFeed />
      <CopilotPanel />
    </div>
  );
};

export default AdminPanel;
