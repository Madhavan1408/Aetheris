import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { usePatientStore } from '../../store/patientStore';
import { useAlertStore } from '../../store/alertStore';
import { useCopilotStore } from '../../store/copilotStore';
import { Activity, LogOut, Bell, Brain, ShieldAlert } from 'lucide-react';

const TopNav = () => {
  const { user, logout } = useAuthStore();
  const wsConnected = usePatientStore((state) => state.wsConnected);
  const { unreadAlertCount, toggleSidebar } = useAlertStore();
  const openGeneralCopilot = useCopilotStore((state) => state.openGeneral);
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const isAdmin = user?.role === 'admin';

  return (
    <nav className="sticky top-0 z-40 border-b border-darkBorder bg-darkCard/95 px-6 py-3 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between">
        
        {/* Logo Section */}
        <div className="flex items-center gap-3">
          <Activity className="h-6 w-6 text-accentCyan animate-pulse" />
          <span className="font-sans text-lg font-bold tracking-tight text-white">
            NexusCare <span className="text-accentCyan">AI</span>
          </span>
        </div>

        {/* Navigation Links */}
        <div className="flex items-center gap-6">
          {isAdmin ? (
            <>
              <NavLink 
                to="/admin/nurses" 
                className={({ isActive }) => 
                  `text-sm font-medium transition-colors ${isActive ? 'text-accentCyan' : 'text-gray-400 hover:text-white'}`
                }
              >
                Nurses Panel
              </NavLink>
              <NavLink 
                to="/admin/patients" 
                className={({ isActive }) => 
                  `text-sm font-medium transition-colors ${isActive ? 'text-accentCyan' : 'text-gray-400 hover:text-white'}`
                }
              >
                Patients Registry
              </NavLink>
              <NavLink 
                to="/monitor" 
                className={({ isActive }) => 
                  `text-sm font-medium transition-colors ${isActive ? 'text-accentCyan' : 'text-gray-400 hover:text-white'}`
                }
              >
                Live Monitor
              </NavLink>
            </>
          ) : (
            <NavLink 
              to="/monitor" 
              className={({ isActive }) => 
                `text-sm font-medium transition-colors ${isActive ? 'text-accentCyan' : 'text-gray-400 hover:text-white'}`
              }
            >
              ICU Monitor
            </NavLink>
          )}
        </div>

        {/* Telemetry and Session Status */}
        <div className="flex items-center gap-4">
          
          {/* AI Copilot shortcut */}
          <button 
            onClick={openGeneralCopilot}
            className="flex items-center gap-1.5 rounded-md border border-cyan-500/20 bg-cyan-950/20 px-2.5 py-1 text-xs font-mono text-accentCyan hover:bg-cyan-950/40"
          >
            <Brain className="h-3.5 w-3.5" />
            <span>CareSync</span>
          </button>

          {/* Active Alerts Sidebar Trigger */}
          <button 
            onClick={toggleSidebar}
            className="relative rounded-full p-2 text-gray-400 transition-colors hover:bg-gray-800 hover:text-white"
            title="Toggle alerts feed"
          >
            <Bell className="h-5 w-5" />
            {unreadAlertCount > 0 && (
              <span className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-accentRed text-[9px] font-bold text-white">
                {unreadAlertCount}
              </span>
            )}
          </button>

          {/* WebSocket Status Indicator */}
          <div className="flex items-center gap-1.5 border-l border-darkBorder pl-4">
            <span 
              className={`h-2 w-2 rounded-full ${wsConnected ? 'bg-accentGreen animate-pulse' : 'bg-accentRed'}`}
              title={wsConnected ? 'Telemetry connected' : 'Telemetry disconnected'}
            ></span>
            <span className="text-xs font-mono text-gray-500">
              {wsConnected ? 'LIVE' : 'DISC'}
            </span>
          </div>

          {/* User Profile Card */}
          <div className="flex items-center gap-3 border-l border-darkBorder pl-4">
            <div className="flex flex-col items-end">
              <span className="text-sm font-medium text-white">{user?.username}</span>
              <span className="text-[10px] text-gray-400">{user?.department || 'ICU Staff'}</span>
            </div>
            
            {/* Role Badge */}
            {isAdmin ? (
              <span className="rounded bg-red-950/40 px-2 py-0.5 text-[10px] font-bold tracking-wider text-accentRed border border-red-500/20">
                ADMIN
              </span>
            ) : (
              <span className="rounded bg-cyan-950/40 px-2 py-0.5 text-[10px] font-bold tracking-wider text-accentCyan border border-cyan-500/20">
                NURSE
              </span>
            )}
          </div>

          {/* Logout Button */}
          <button 
            onClick={handleLogout}
            className="rounded p-2 text-gray-400 transition-colors hover:bg-gray-800 hover:text-white"
            title="Logout"
          >
            <LogOut className="h-4.5 w-4.5" />
          </button>
        </div>

      </div>
    </nav>
  );
};

export default TopNav;
