import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { Activity, Eye, EyeOff, ShieldAlert, WifiOff, KeyRound } from 'lucide-react';

const Login = () => {
  const { login, isAuthenticated, role } = useAuthStore();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  
  const [errorType, setErrorType] = useState(null); // 'wrong_password', 'disabled', 'network', 'other'
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    // If already logged in, redirect directly
    if (isAuthenticated) {
      if (role === 'admin') navigate('/admin/nurses');
      else navigate('/monitor');
    }
  }, [isAuthenticated, role, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) return;

    setIsSubmitting(true);
    setErrorType(null);
    setErrorMsg('');

    try {
      const user = await login(username.trim(), password.trim(), rememberMe);
      if (user.role === 'admin') {
        navigate('/admin/nurses');
      } else {
        navigate('/monitor');
      }
    } catch (err) {
      console.error(err);
      const detail = err.detail || "";
      if (detail.includes("Invalid username or password")) {
        setErrorType('wrong_password');
        setErrorMsg("Incorrect username or password. Check credentials and retry.");
      } else if (detail.includes("Account is disabled")) {
        setErrorType('disabled');
        setErrorMsg("Account deactivated. Contact hospital system administration.");
      } else if (err.message && err.message.includes("Connection failed")) {
        setErrorType('network');
        setErrorMsg("Local gateway offline. Check internet connection.");
      } else {
        setErrorType('other');
        setErrorMsg(detail || "An unexpected security authentication failure occurred.");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-darkBg px-4">
      
      {/* Animated Floating Crosses Background */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden">
        {/* Floating cross 1 */}
        <div className="absolute left-[10%] animate-float-1">
          <svg className="h-12 w-12 text-accentCyan/5 fill-current" viewBox="0 0 24 24">
            <path d="M19 10.5h-5.5V5c0-.8-.7-1.5-1.5-1.5s-1.5.7-1.5 1.5v5.5H5c-.8 0-1.5.7-1.5 1.5s.7 1.5 1.5 1.5h5.5V19c0 .8.7 1.5 1.5 1.5s1.5-.7 1.5-1.5v-5.5H19c.8 0 1.5-.7 1.5-1.5s-.7-1.5-1.5-1.5z"/>
          </svg>
        </div>
        {/* Floating cross 2 */}
        <div className="absolute left-[35%] animate-float-2">
          <svg className="h-8 w-8 text-accentCyan/5 fill-current" viewBox="0 0 24 24">
            <path d="M19 10.5h-5.5V5c0-.8-.7-1.5-1.5-1.5s-1.5.7-1.5 1.5v5.5H5c-.8 0-1.5.7-1.5 1.5s.7 1.5 1.5 1.5h5.5V19c0 .8.7 1.5 1.5 1.5s1.5-.7 1.5-1.5v-5.5H19c.8 0 1.5-.7 1.5-1.5s-.7-1.5-1.5-1.5z"/>
          </svg>
        </div>
        {/* Floating cross 3 */}
        <div className="absolute right-[15%] animate-float-3">
          <svg className="h-14 w-14 text-accentCyan/5 fill-current" viewBox="0 0 24 24">
            <path d="M19 10.5h-5.5V5c0-.8-.7-1.5-1.5-1.5s-1.5.7-1.5 1.5v5.5H5c-.8 0-1.5.7-1.5 1.5s.7 1.5 1.5 1.5h5.5V19c0 .8.7 1.5 1.5 1.5s1.5-.7 1.5-1.5v-5.5H19c.8 0 1.5-.7 1.5-1.5s-.7-1.5-1.5-1.5z"/>
          </svg>
        </div>
        {/* Floating cross 4 */}
        <div className="absolute right-[45%] animate-float-4">
          <svg className="h-10 w-10 text-accentCyan/5 fill-current" viewBox="0 0 24 24">
            <path d="M19 10.5h-5.5V5c0-.8-.7-1.5-1.5-1.5s-1.5.7-1.5 1.5v5.5H5c-.8 0-1.5.7-1.5 1.5s.7 1.5 1.5 1.5h5.5V19c0 .8.7 1.5 1.5 1.5s1.5-.7 1.5-1.5v-5.5H19c.8 0 1.5-.7 1.5-1.5s-.7-1.5-1.5-1.5z"/>
          </svg>
        </div>
        {/* Floating cross 5 */}
        <div className="absolute left-[20%] animate-float-5">
          <svg className="h-16 w-16 text-accentCyan/5 fill-current" viewBox="0 0 24 24">
            <path d="M19 10.5h-5.5V5c0-.8-.7-1.5-1.5-1.5s-1.5.7-1.5 1.5v5.5H5c-.8 0-1.5.7-1.5 1.5s.7 1.5 1.5 1.5h5.5V19c0 .8.7 1.5 1.5 1.5s1.5-.7 1.5-1.5v-5.5H19c.8 0 1.5-.7 1.5-1.5s-.7-1.5-1.5-1.5z"/>
          </svg>
        </div>
      </div>

      {/* Login Box container */}
      <div className="relative z-10 w-full max-w-md rounded-xl border border-darkBorder bg-darkCard/90 p-8 shadow-2xl backdrop-blur-md">
        
        {/* Header Logo */}
        <div className="flex flex-col items-center gap-2 text-center mb-8">
          <div className="flex items-center justify-center rounded-full bg-cyan-950/40 p-4 border border-cyan-500/25">
            <Activity className="h-8 w-8 text-accentCyan animate-pulse" />
          </div>
          <h1 className="font-sans text-xl font-bold tracking-tight text-white">
            NexusCare <span className="text-accentCyan">AI</span>
          </h1>
          <p className="text-xs font-mono text-gray-500 uppercase tracking-widest">Clinical Monitoring Engine</p>
        </div>

        {/* Dynamic Styled Error State Diagnoses */}
        {errorType && (
          <div className={`mb-6 rounded border p-3.5 text-xs font-mono flex items-start gap-3 ${
            errorType === 'wrong_password'
              ? 'bg-red-950/25 border-red-500/30 text-accentRed'
              : errorType === 'disabled'
                ? 'bg-amber-950/25 border-amber-500/30 text-accentAmber'
                : 'bg-slate-900 border-slate-700 text-gray-400'
          }`}>
            {errorType === 'network' ? (
              <WifiOff className="h-4.5 w-4.5 shrink-0" />
            ) : (
              <ShieldAlert className="h-4.5 w-4.5 shrink-0" />
            )}
            <div>
              <span className="font-bold uppercase block mb-1">
                {errorType === 'wrong_password' && 'Authentication Failure'}
                {errorType === 'disabled' && 'Access Forbidden'}
                {errorType === 'network' && 'Connection Interrupted'}
                {errorType === 'other' && 'Security Halt'}
              </span>
              {errorMsg}
            </div>
          </div>
        )}

        {/* Input Forms */}
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-1.5">
            <label className="text-[10px] font-bold font-mono text-gray-500 uppercase tracking-wider block">Username</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter staff username"
              className="w-full rounded border border-darkBorder bg-darkBg px-4 py-2.5 text-sm font-mono text-white placeholder-gray-600 focus:border-accentCyan focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-bold font-mono text-gray-500 uppercase tracking-wider block">Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded border border-darkBorder bg-darkBg pl-4 pr-10 py-2.5 text-sm font-mono text-white placeholder-gray-600 focus:border-accentCyan focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-3 text-gray-500 hover:text-white"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Remember me & submit controls */}
          <div className="flex items-center justify-between pt-1">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-3.5 w-3.5 rounded border border-darkBorder bg-darkBg text-accentCyan focus:ring-0"
              />
              <span className="text-xs text-gray-500">Remember session credentials</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !username.trim() || !password.trim()}
            className="w-full flex items-center justify-center gap-2 rounded bg-accentCyan py-3 font-semibold text-darkBg transition-colors hover:bg-cyan-400 disabled:opacity-50 mt-2 text-sm"
          >
            <KeyRound className="h-4 w-4" />
            {isSubmitting ? 'Authenticating...' : 'Sign In'}
          </button>
        </form>

      </div>
    </div>
  );
};

export default Login;
