import React, { useState, useEffect } from 'react';
import { useCopilotStore } from '../../store/copilotStore';
import { usePatientStore } from '../../store/patientStore';
import { Brain, Heart, ArrowUp, ArrowDown, MoveRight, AlertTriangle, UserCheck } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

const PatientCard = ({ patient, onClick }) => {
  const currentUser = useAuthStore((state) => state.user);
  const openCopilot = useCopilotStore((state) => state.openForPatient);
  
  // Local countdown state
  const [secondsRemaining, setSecondsRemaining] = useState(null);

  // Setup live countdown for predictive horizon
  useEffect(() => {
    if (!patient.minutes_to_critical || patient.minutes_to_critical === 'STABLE') {
      setSecondsRemaining(null);
      return;
    }

    const minutes = parseInt(patient.minutes_to_critical, 10);
    if (isNaN(minutes)) {
      setSecondsRemaining(null);
      return;
    }

    // Target timestamp
    const targetTimestamp = Date.now() + minutes * 60 * 1000;
    
    const tick = () => {
      const diff = Math.max(0, Math.floor((targetTimestamp - Date.now()) / 1000));
      setSecondsRemaining(diff);
    };

    tick(); // Run immediately
    const interval = setInterval(tick, 1000);

    return () => clearInterval(interval);
  }, [patient.minutes_to_critical]);

  const formatCountdown = (totalSecs) => {
    if (totalSecs === null) return null;
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins}:${secs.toString().padStart(2, '0')} min`;
  };

  const getRiskColor = (score) => {
    if (score >= 60) return 'text-accentRed border-accentRed';
    if (score >= 30) return 'text-accentAmber border-accentAmber';
    return 'text-accentGreen border-accentGreen';
  };

  const isSepsis = patient.correlation_flags?.includes('sepsis_pattern');
  const isAssigned = patient.assigned_nurse_id === currentUser?.id;

  const renderVitalBadge = (label, val, thresholds, unit = '') => {
    if (val === undefined || val === null) {
      return (
        <div className="flex flex-col items-center rounded bg-gray-900/50 py-1 px-1.5 border border-darkBorder">
          <span className="text-[9px] text-gray-500 uppercase">{label}</span>
          <span className="font-mono text-xs text-gray-600">--</span>
        </div>
      );
    }

    const isLow = val < thresholds.low;
    const isHigh = thresholds.high && val > thresholds.high;
    const isOut = isLow || isHigh;

    return (
      <div className={`flex flex-col items-center rounded py-1 px-1.5 border ${
        isOut 
          ? 'bg-red-950/20 border-red-500/30 text-accentRed animate-pulse' 
          : 'bg-darkBg/60 border-darkBorder text-gray-300'
      }`}>
        <span className="text-[9px] text-gray-400 uppercase">{label}</span>
        <span className="flex items-center gap-0.5 font-mono text-xs font-bold leading-none mt-0.5">
          {val}
          {isHigh && <ArrowUp className="h-2.5 w-2.5 text-accentRed" />}
          {isLow && <ArrowDown className="h-2.5 w-2.5 text-accentRed" />}
        </span>
      </div>
    );
  };

  return (
    <div 
      className={`relative flex flex-col justify-between rounded-lg border bg-darkCard p-4 transition-all duration-300 cursor-pointer hover:border-accentCyan/40 hover:-translate-y-0.5 shadow-lg ${
        isSepsis 
          ? 'border-red-500/50 shadow-red-950/20' 
          : isAssigned 
            ? 'border-cyan-500/30 shadow-cyan-950/20' 
            : 'border-darkBorder'
      }`}
      onClick={onClick}
    >
      {/* 1. Header Details */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="font-sans text-sm font-bold text-white leading-none">{patient.name}</h3>
            {isAssigned && (
              <span 
                className="rounded-full bg-cyan-950/40 p-0.5 border border-cyan-500/20" 
                title="Assigned to you"
              >
                <UserCheck className="h-3 w-3 text-accentCyan" />
              </span>
            )}
          </div>
          <p className="text-[10px] text-gray-400 mt-1">
            {patient.age}y/o &bull; {patient.gender} &bull; Bed {patient.bed_number} ({patient.ward})
          </p>
          <p className="text-[10px] text-gray-400 mt-0.5 truncate max-w-[150px]" title={patient.diagnosis}>
            Diag: <span className="text-gray-300 font-medium">{patient.diagnosis}</span>
          </p>
        </div>

        {/* Risk Score Ring Widget */}
        <div className="flex flex-col items-center">
          <div className={`flex h-11 w-11 items-center justify-center rounded-full border-2 bg-darkBg/50 font-mono text-sm font-bold leading-none ${getRiskColor(patient.risk_score)}`}>
            {Math.round(patient.risk_score)}
          </div>
          <span className="text-[8px] text-gray-500 mt-0.5 uppercase tracking-wider font-mono">RISK</span>
        </div>
      </div>

      {/* 2. Deterioration/Sepsis Alarm Banner */}
      {isSepsis && (
        <div className="mt-3 flex items-center gap-1.5 rounded border border-red-500/30 bg-red-950/30 px-2 py-1 text-[10px] font-bold tracking-wide text-accentRed animate-pulse">
          <AlertTriangle className="h-3.5 w-3.5" />
          <span>SEPSIS PATTERN DETECTED</span>
        </div>
      )}

      {/* 3. Real-time Vital Badges */}
      <div className="mt-3 grid grid-cols-5 gap-1">
        {renderVitalBadge("SpO2", patient.vitals?.spo2, { low: 92 }, "%")}
        {renderVitalBadge("HR", patient.vitals?.heart_rate, { low: 50, high: 120 })}
        {renderVitalBadge("BP", patient.vitals?.bp_systolic, { low: 90, high: 200 })}
        {renderVitalBadge("Temp", patient.vitals?.temperature, { low: 35.5, high: 39.0 })}
        {renderVitalBadge("RR", patient.vitals?.respiratory_rate, { low: 9, high: 24 })}
      </div>

      {/* 4. Footer Actions & Predictive Countdown */}
      <div className="mt-4 flex items-center justify-between border-t border-darkBorder pt-3">
        {/* Live Horizon Countdown */}
        {secondsRemaining !== null ? (
          <div className="flex items-center gap-1">
            <AlertTriangle className={`h-3.5 w-3.5 ${secondsRemaining < 300 ? 'text-accentRed animate-pulse-fast' : 'text-accentAmber animate-pulse'}`} />
            <span className={`font-mono text-[10px] font-bold tracking-tight ${
              secondsRemaining < 300 ? 'text-accentRed font-extrabold' : 'text-accentAmber'
            }`}>
              {formatCountdown(secondsRemaining)} to critical
            </span>
          </div>
        ) : (
          <span className="font-mono text-[10px] text-gray-500 uppercase">
            &bull; Trend Stable
          </span>
        )}

        {/* Ask AI Trigger */}
        <button
          onClick={(e) => {
            e.stopPropagation(); // Prevent card navigation click
            openCopilot(patient.id);
          }}
          className="flex items-center gap-1 rounded bg-darkBg border border-cyan-500/20 hover:border-cyan-400 px-2 py-1 text-[10px] font-mono text-accentCyan hover:bg-cyan-950/30 transition-colors"
        >
          <Brain className="h-3 w-3" />
          <span>⚡ Ask AI</span>
        </button>
      </div>

    </div>
  );
};

export default PatientCard;
