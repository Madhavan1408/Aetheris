import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAlertStore } from '../../store/alertStore';
import AlertCard from './AlertCard';
import { X, ShieldAlert } from 'lucide-react';

const AlertFeed = () => {
  const { alerts, isSidebarOpen, toggleSidebar, fetchActiveAlerts } = useAlertStore();

  useEffect(() => {
    // Initial fetch of unacknowledged alerts
    fetchActiveAlerts();
  }, [fetchActiveAlerts]);

  return (
    <AnimatePresence>
      {isSidebarOpen && (
        <>
          {/* Backdrop Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 0.4 }}
            exit={{ opacity: 0 }}
            onClick={toggleSidebar}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs"
          />

          {/* Alert Sliding Tray */}
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 20, stiffness: 200 }}
            className="fixed bottom-0 right-0 top-0 z-50 flex h-full w-[310px] flex-col border-l border-darkBorder bg-darkCard shadow-2xl"
          >
            {/* Header Panel */}
            <div className="flex items-center justify-between border-b border-darkBorder px-4 py-3 bg-[#16202C]">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-accentRed animate-pulse" />
                <h2 className="font-sans text-sm font-bold tracking-wider text-white uppercase">
                  Telemetry Warnings
                </h2>
              </div>
              <button 
                onClick={toggleSidebar}
                className="rounded p-1.5 text-gray-400 hover:bg-gray-800 hover:text-white"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            {/* Warnings list feed */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {alerts.length > 0 ? (
                alerts.map((alert) => (
                  <AlertCard key={alert.id} alert={alert} />
                ))
              ) : (
                <div className="flex flex-col items-center justify-center h-48 text-center">
                  <ShieldAlert className="h-8 w-8 text-gray-600 mb-2" />
                  <p className="text-xs font-mono text-gray-500">No active warnings. All patient metrics are within nominal ranges.</p>
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};

export default AlertFeed;
