import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import TopNav from '../components/layout/TopNav';
import AlertFeed from '../components/AlertFeed/AlertFeed';
import CopilotPanel from '../components/Copilot/CopilotPanel';
import PatientDetailContent from '../components/patient/PatientDetailContent';
import { useMonitorWebSocket } from '../hooks/useMonitorWebSocket';
import { usePatientStore } from '../store/patientStore';
import { ChevronLeft, ArrowLeft } from 'lucide-react';

const PatientDetail = () => {
  // Bind live updates
  useMonitorWebSocket();
  const { id } = useParams();
  const navigate = useNavigate();
  
  const patients = usePatientStore((state) => state.patients);
  const patient = id ? patients[id] : null;

  return (
    <div className="min-h-screen bg-darkBg text-gray-200">
      <TopNav />

      <main className="mx-auto max-w-7xl px-6 py-8 space-y-6">
        
        {/* Back control */}
        <div className="flex items-center justify-between">
          <button
            onClick={() => navigate('/admin/patients')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Patients Registry</span>
          </button>
        </div>

        {patient ? (
          <div className="rounded-lg border border-darkBorder bg-darkCard p-6">
            <PatientDetailContent patientId={parseInt(id, 10)} />
          </div>
        ) : (
          <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-darkBorder bg-darkCard/25 text-center">
            <span className="text-sm text-gray-500 font-mono italic">Patient record '{id}' is either discharged or loading...</span>
            <button 
              onClick={() => navigate('/admin/patients')}
              className="text-xs text-accentCyan underline hover:text-cyan-300 font-mono"
            >
              Return to Patient List
            </button>
          </div>
        )}

      </main>

      {/* Slide-out feeds */}
      <AlertFeed />
      <CopilotPanel />
    </div>
  );
};

export default PatientDetail;
