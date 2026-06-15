import React, { useState } from 'react';
import { useCopilotStore } from '../../store/copilotStore';
import { useAlertStore } from '../../store/alertStore';
import { Brain, Check, ShieldAlert, ArrowDown, ArrowUp } from 'lucide-react';

const MEDICAL_TERMS = [
  "sepsis", "pneumonia", "tachycardia", "bradycardia", "hypoxia", "acidosis",
  "respiratory distress", "hypotension", "hypertension", "hyperthermia", "hypothermia",
  "metoprolol", "heparin", "norepinephrine", "insulin", "albuterol", "furosemide",
  "fentanyl", "spo2", "heart rate", "news2", "blood pressure", "airway", "intubation",
  "lactate", "antibiotics", "pulmonary embolism", "renal failure"
];

const AlertCard = ({ alert }) => {
  const openCopilot = useCopilotStore((state) => state.openForPatient);
  const acknowledgeAlert = useAlertStore((state) => state.acknowledgeAlert);
  const [isExpanded, setIsExpanded] = useState(false);

  // Parse and highlight medical terminology safely
  const highlightTerms = (text) => {
    if (!text) return "";
    
    const pattern = new RegExp(`\\b(${MEDICAL_TERMS.join('|')})\\b`, 'gi');
    const parts = text.split(pattern);
    
    return parts.map((part, i) => {
      const isMatch = MEDICAL_TERMS.some(t => t.toLowerCase() === part.toLowerCase());
      return isMatch ? (
        <span key={i} className="text-accentCyan font-mono font-semibold">{part}</span>
      ) : (
        part
      );
    });
  };

  const isCritical = alert.risk_score_at_generation >= 80 || alert.vitals_snapshot?.news2_score >= 7;

  // Calculates seconds elapsed since alert creation
  const getElapsedString = (timestampStr) => {
    const elapsedSecs = Math.max(0, Math.floor((new Date() - new Date(timestampStr)) / 1000));
    if (elapsedSecs < 60) return "Just now";
    const mins = Math.floor(elapsedSecs / 60);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ago`;
  };

  return (
    <div className={`rounded-lg border bg-darkBg p-3.5 space-y-3 transition-colors ${
      isCritical ? 'border-accentRed/40 bg-red-950/5' : 'border-darkBorder bg-darkBg'
    }`}>
      {/* Header Panel */}
      <div className="flex items-start justify-between">
        <div>
          <h4 className="text-xs font-bold text-white leading-none">{alert.patient_name}</h4>
          <span className="font-mono text-[9px] text-gray-500">{alert.patient_code}</span>
        </div>
        
        {/* Severity Indicator badge */}
        <span className={`rounded font-mono text-[9px] font-bold px-1.5 py-0.5 border ${
          isCritical 
            ? 'bg-red-950/40 text-accentRed border-red-500/20' 
            : 'bg-amber-950/40 text-accentAmber border-amber-500/20'
        }`}>
          {isCritical ? 'CRITICAL' : 'WARNING'} ({alert.risk_score_at_generation})
        </span>
      </div>

      {/* Alert Content with Highlighted Terms */}
      <div className="space-y-1">
        <p className={`font-mono text-xs leading-relaxed text-gray-300 ${isExpanded ? '' : 'line-clamp-3'}`}>
          {highlightTerms(alert.generated_text)}
        </p>
        
        {alert.generated_text?.length > 140 && (
          <button 
            onClick={() => setIsExpanded(!isExpanded)}
            className="text-[10px] text-accentCyan hover:underline font-mono"
          >
            {isExpanded ? 'Collapse text' : 'Read full text'}
          </button>
        )}
      </div>

      {/* Vitals delta badges if present */}
      {alert.vitals_snapshot && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          <span className="rounded bg-gray-900 px-1.5 py-0.5 text-[9px] font-mono text-gray-400">
            SpO₂: {alert.vitals_snapshot.spo2}%
          </span>
          <span className="rounded bg-gray-900 px-1.5 py-0.5 text-[9px] font-mono text-gray-400">
            HR: {alert.vitals_snapshot.heart_rate}
          </span>
          <span className="rounded bg-gray-900 px-1.5 py-0.5 text-[9px] font-mono text-gray-400">
            BP: {alert.vitals_snapshot.bp_systolic}
          </span>
        </div>
      )}

      {/* Footer operations */}
      <div className="flex items-center justify-between border-t border-darkBorder pt-2 mt-1.5">
        <span className="text-[9px] text-gray-500 font-mono">
          {getElapsedString(alert.created_at)}
        </span>
        
        <div className="flex gap-2">
          {/* Ask AI Copilot */}
          <button
            onClick={() => openCopilot(alert.patient_id)}
            className="flex items-center gap-1 rounded border border-cyan-500/20 bg-cyan-950/10 px-2 py-1 text-[9px] font-mono text-accentCyan hover:bg-cyan-950/20 transition-colors"
          >
            <Brain className="h-3 w-3" />
            <span>Ask AI</span>
          </button>
          
          {/* Acknowledge Alert */}
          <button
            onClick={() => acknowledgeAlert(alert.id)}
            className="flex items-center gap-1 rounded bg-accentGreen/15 border border-accentGreen/20 px-2 py-1 text-[9px] font-mono text-accentGreen hover:bg-accentGreen/30 transition-colors font-bold"
          >
            <Check className="h-3 w-3" />
            <span>Acknowledge</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default AlertCard;
