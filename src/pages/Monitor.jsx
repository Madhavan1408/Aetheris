import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { usePatientStore } from '../store/patientStore';
import { useCopilotStore } from '../store/copilotStore';
import { useAlertStore } from '../store/alertStore';
import { useAuthStore } from '../store/authStore';
import { useMonitorWebSocket } from '../hooks/useMonitorWebSocket';

import TopNav from '../components/layout/TopNav';
import PatientCard from '../components/patient/PatientCard';
import PatientDetailContent from '../components/patient/PatientDetailContent';
import AlertFeed from '../components/AlertFeed/AlertFeed';
import CopilotPanel from '../components/Copilot/CopilotPanel';

import { Activity, Brain, Clock, Users, ShieldAlert, Sparkles, X, Filter } from 'lucide-react';

const Monitor = () => {
  const { id: routePatientId } = useParams();
  const navigate = useNavigate();

  // Setup live telemetry socket connection
  const { reconnect } = useMonitorWebSocket();

  // Read stores
  const fetchAllPatients = usePatientStore((state) => state.fetchAllPatients);
  const patients = usePatientStore((state) => state.patients);
  const activePatientId = usePatientStore((state) => state.activePatientId);
  const setActivePatientId = usePatientStore((state) => state.setActivePatient);
  const filters = usePatientStore((state) => state.filters);
  const setFilters = usePatientStore((state) => state.setFilters);
  const getFilteredPatients = usePatientStore((state) => state.getFilteredPatients);
  const wsConnected = usePatientStore((state) => state.wsConnected);
  
  const currentUser = useAuthStore((state) => state.user);
  const openCopilot = useCopilotStore((state) => state.openForPatient);
  const unreadAlertCount = useAlertStore((state) => state.unreadAlertCount);
  const openGeneralCopilot = useCopilotStore((state) => state.openGeneral);

  // Filter input states
  const [searchVal, setSearchVal] = useState(filters.search);
  const [selectedWard, setSelectedWard] = useState(filters.ward);
  const [selectedStatus, setSelectedStatus] = useState(filters.status);
  
  // Header live clock
  const [currentTime, setCurrentTime] = useState(new Date());

  useEffect(() => {
    // Fetch initial patient baseline
    fetchAllPatients();
    
    // Ticking clock
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, [fetchAllPatients]);

  // Synchronize route parameters with Zustand active patient
  useEffect(() => {
    if (routePatientId) {
      const numericId = parseInt(routePatientId, 10);
      if (!isNaN(numericId)) {
        setActivePatientId(numericId);
      }
    } else {
      setActivePatientId(null);
    }
  }, [routePatientId, setActivePatientId]);

  // Handle active card selection
  const handleCardClick = (id) => {
    navigate(`/monitor/patient/${id}`);
  };

  const handleCloseDetailPanel = () => {
    navigate('/monitor');
  };

  // Submit local filters to store
  const handleFilterChange = (key, value) => {
    if (key === 'search') setSearchVal(value);
    if (key === 'ward') setSelectedWard(value);
    if (key === 'status') setSelectedStatus(value);
    
    setFilters({ [key]: value });
  };

  // Extract statistics dynamically
  const activeList = Object.values(patients);
  const totalCount = activeList.length;
  const criticalCount = activeList.filter(p => p.condition_status === 'critical').length;
  const warningCount = activeList.filter(p => p.condition_status === 'warning').length;
  const stableCount = activeList.filter(p => p.condition_status === 'stable').length;

  const filteredPatientsList = getFilteredPatients();

  return (
    <div className="min-h-screen bg-darkBg text-gray-200">
      <TopNav />

      {/* Reconnecting banner if WebSocket drops */}
      {!wsConnected && (
        <div className="bg-red-950/40 border-b border-red-500/20 text-center py-2 text-xs font-mono text-accentRed flex items-center justify-center gap-2 animate-pulse">
          <ShieldAlert className="h-4 w-4" />
          <span>Telemetry systems disconnected. Attempting automatic reconnection...</span>
          <button onClick={reconnect} className="underline hover:text-white font-bold ml-2">Retry Now</button>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-6 py-6 space-y-6">
        
        {/* Dashboard Title & Stats Header */}
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white leading-none">ICU Monitor Console</h1>
            <div className="flex items-center gap-2 text-xs text-gray-500 mt-1.5 font-mono">
              <Clock className="h-3.5 w-3.5" />
              <span>{currentTime.toLocaleTimeString()} &bull; {currentTime.toLocaleDateString()}</span>
            </div>
          </div>
          
          {/* Stat counters */}
          <div className="grid grid-cols-4 gap-2 w-full md:w-auto">
            <div className="rounded border border-darkBorder bg-darkCard px-3 py-2 text-center md:min-w-[90px]">
              <span className="text-[9px] text-gray-500 font-bold block uppercase">Total</span>
              <span className="font-mono text-lg font-bold text-white mt-0.5">{totalCount}</span>
            </div>
            <div className="rounded border border-red-500/20 bg-red-950/10 px-3 py-2 text-center md:min-w-[90px]">
              <span className="text-[9px] text-accentRed font-bold block uppercase">Critical</span>
              <span className="font-mono text-lg font-bold text-accentRed mt-0.5">{criticalCount}</span>
            </div>
            <div className="rounded border border-amber-500/20 bg-amber-950/10 px-3 py-2 text-center md:min-w-[90px]">
              <span className="text-[9px] text-accentAmber font-bold block uppercase">Warning</span>
              <span className="font-mono text-lg font-bold text-accentAmber mt-0.5">{warningCount}</span>
            </div>
            <div className="rounded border border-emerald-500/20 bg-emerald-950/10 px-3 py-2 text-center md:min-w-[90px]">
              <span className="text-[9px] text-accentGreen font-bold block uppercase">Stable</span>
              <span className="font-mono text-lg font-bold text-accentGreen mt-0.5">{stableCount}</span>
            </div>
          </div>
        </div>

        {/* Filter Toolbar */}
        <div className="flex flex-col gap-3 rounded-lg border border-darkBorder bg-darkCard p-4 md:flex-row md:items-center justify-between">
          <div className="flex flex-1 items-center gap-2">
            <Filter className="h-4 w-4 text-gray-500 shrink-0" />
            <input
              type="text"
              value={searchVal}
              onChange={(e) => handleFilterChange('search', e.target.value)}
              placeholder="Search by name, bed, diagnosis, or ward..."
              className="w-full rounded border border-darkBorder bg-darkBg px-3 py-1.5 text-xs text-white placeholder-gray-600 focus:border-accentCyan focus:outline-none"
            />
          </div>
          
          <div className="flex gap-2">
            <select
              value={selectedWard}
              onChange={(e) => handleFilterChange('ward', e.target.value)}
              className="rounded border border-darkBorder bg-darkBg px-3 py-1.5 text-xs text-white focus:outline-none font-sans"
            >
              <option value="">All Wards</option>
              <option value="ICU A">ICU A</option>
              <option value="Emergency">Emergency</option>
              <option value="Cardiac Ward">Cardiac Ward</option>
            </select>

            <select
              value={selectedStatus}
              onChange={(e) => handleFilterChange('status', e.target.value)}
              className="rounded border border-darkBorder bg-darkBg px-3 py-1.5 text-xs text-white focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="stable">Stable</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>
          </div>
        </div>

        {/* Patient Grid (Animate re-sorts via Framer Layout) */}
        {filteredPatientsList.length > 0 ? (
          <motion.div 
            layout 
            className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
          >
            {filteredPatientsList.map((patient) => (
              <motion.div 
                layout 
                key={patient.id}
                className="h-full"
              >
                <PatientCard 
                  patient={patient} 
                  onClick={() => handleCardClick(patient.id)}
                />
              </motion.div>
            ))}
          </motion.div>
        ) : (
          <div className="flex flex-col items-center justify-center py-20 text-center rounded-lg border border-dashed border-darkBorder bg-darkCard/20">
            <Users className="h-10 w-10 text-gray-600 mb-2" />
            <p className="text-sm text-gray-400 font-mono">No matching telemetry sources found.</p>
          </div>
        )}

      </main>

      {/* Slide-in Patient Details Panel Overlay */}
      <AnimatePresence>
        {activePatientId && (
          <>
            {/* Dark background Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.5 }}
              exit={{ opacity: 0 }}
              onClick={handleCloseDetailPanel}
              className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs"
            />

            {/* Sliding Panel */}
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 24, stiffness: 180 }}
              className="fixed bottom-0 right-0 top-0 z-50 flex h-full w-full max-w-[500px] flex-col border-l border-darkBorder bg-darkCard shadow-2xl"
            >
              {/* Slide panel Header */}
              <div className="flex items-center justify-between border-b border-darkBorder px-4 py-3 bg-[#16202C]">
                <div className="flex items-center gap-2">
                  <Activity className="h-5 w-5 text-accentCyan animate-pulse" />
                  <h2 className="font-sans text-sm font-bold text-white uppercase tracking-wider">
                    Clinical Metrics Details
                  </h2>
                </div>
                <button 
                  onClick={handleCloseDetailPanel}
                  className="rounded p-1.5 text-gray-400 hover:bg-gray-800 hover:text-white"
                >
                  <X className="h-4.5 w-4.5" />
                </button>
              </div>

              {/* Patient details graphs inside */}
              <div className="flex-1 overflow-y-auto p-5 space-y-6">
                <PatientDetailContent patientId={activePatientId} />
              </div>

              {/* AI Copilot bottom shortcut */}
              <div className="border-t border-darkBorder p-4 bg-[#16202C] flex items-center justify-end">
                <button
                  onClick={() => openCopilot(activePatientId)}
                  className="flex items-center gap-2 rounded bg-accentCyan px-4 py-2 text-xs font-bold text-darkBg transition-colors hover:bg-cyan-400"
                >
                  <Brain className="h-4 w-4" />
                  <span>Ask CareSync AI Copilot</span>
                </button>
              </div>

            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Floating Action Button (FAB) for AI Copilot */}
      <div className="fixed bottom-6 right-6 z-40">
        <button
          onClick={openGeneralCopilot}
          className="relative flex h-14 w-14 items-center justify-center rounded-full bg-darkCard border border-accentCyan/30 text-accentCyan shadow-2xl hover:border-accentCyan hover:scale-105 transition-all duration-300"
          title="Ask CareSync Copilot"
        >
          {/* Pulsing glow ring */}
          <span className="absolute inset-0 rounded-full border border-cyan-500/40 animate-ping opacity-75"></span>
          <Brain className="h-6 w-6" />
          
          {/* Warnings count badge if present */}
          {unreadAlertCount > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accentRed text-[10px] font-bold text-white border border-darkCard">
              {unreadAlertCount}
            </span>
          )}
        </button>
      </div>

      {/* Floating Alert overlays */}
      <AlertFeed />
      <CopilotPanel />
    </div>
  );
};

export default Monitor;
