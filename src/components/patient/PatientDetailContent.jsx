import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea } from 'recharts';
import { useCopilotStore } from '../../store/copilotStore';
import { usePatientStore } from '../../store/patientStore';
import { Activity, ShieldAlert, Sparkles, User, RefreshCw, Calendar, Heart, Thermometer, UserCheck } from 'lucide-react';
import api from '../../api/axios';

const VITAL_THRESHOLDS = {
  spo2: { low: 92, high: 100 },
  heart_rate: { low: 50, high: 120 },
  bp_systolic: { low: 90, high: 200 },
  temperature: { low: 35.5, high: 39.0 },
  respiratory_rate: { low: 9, high: 24 }
};

const PatientDetailContent = ({ patientId }) => {
  const patients = usePatientStore((state) => state.patients);
  const openCopilot = useCopilotStore((state) => state.openForPatient);
  
  const patient = patients[patientId];
  const [history, setHistory] = useState(null);
  const [aiSummary, setAiSummary] = useState(null);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const fetchHistory = async () => {
    if (!patientId) return;
    setIsLoadingHistory(true);
    try {
      const response = await api.get(`/monitor/patient/${patientId}/history`);
      // Transform history data for Recharts
      const dataPoints = response.data.timestamps.map((t, idx) => ({
        time: new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        spo2: response.data.spo2[idx],
        heart_rate: response.data.heart_rate[idx],
        bp_systolic: response.data.bp_systolic[idx],
        bp_diastolic: response.data.bp_diastolic[idx],
        temperature: response.data.temperature[idx],
        respiratory_rate: response.data.respiratory_rate[idx],
        news2_score: response.data.news2_score[idx]
      }));
      setHistory(dataPoints);
    } catch (e) {
      console.error("Fetch patient history failed", e);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const fetchAiSummary = async () => {
    if (!patientId) return;
    try {
      const response = await api.post(`/ai/alert/${patientId}`);
      setAiSummary(response.data);
    } catch (e) {
      console.warn("No prior AI summary found for patient yet", e);
    }
  };

  const generateAiSummary = async () => {
    setIsGeneratingAi(true);
    try {
      const response = await api.post(`/ai/alert/${patientId}`);
      setAiSummary(response.data);
    } catch (e) {
      console.error("AI summary generation failed", e);
    } finally {
      setIsGeneratingAi(false);
    }
  };

  useEffect(() => {
    fetchHistory();
    fetchAiSummary();
  }, [patientId]);

  if (!patient) {
    return (
      <div className="flex h-64 items-center justify-center text-sm font-mono text-gray-500">
        Select a patient to load detailed clinical telemetry.
      </div>
    );
  }

  // Check if summary generation is older than 10 minutes
  const isSummaryStale = () => {
    if (!aiSummary?.created_at) return true;
    const diff = (new Date() - new Date(aiSummary.created_at)) / 1000 / 60;
    return diff > 10;
  };

  const renderSparkline = (title, key, color, unit, thresholds) => {
    if (!history) return null;
    const latestVal = history[history.length - 1]?.[key];
    const isOut = latestVal < thresholds.low || (thresholds.high && latestVal > thresholds.high);

    return (
      <div className="rounded-lg border border-darkBorder bg-[#16202C] p-4">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">{title}</span>
          <span className={`font-mono text-lg font-bold ${isOut ? 'text-accentRed animate-pulse' : 'text-white'}`}>
            {latestVal} <span className="text-xs font-normal text-gray-400">{unit}</span>
          </span>
        </div>
        <div className="h-28 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={history} margin={{ top: 5, right: 5, left: -25, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#223447" vertical={false} />
              <XAxis dataKey="time" stroke="#526A82" fontSize={9} tickLine={false} />
              <YAxis stroke="#526A82" fontSize={9} domain={[dataMin => Math.max(0, Math.floor(dataMin - 5)), dataMax => Math.floor(dataMax + 5)]} />
              <Tooltip 
                contentStyle={{ backgroundColor: '#111820', border: '1px solid #1E2D3D', borderRadius: '4px', fontSize: '11px' }}
                labelClassName="text-accentCyan font-mono"
              />
              
              {/* Shaded Danger Areas */}
              {thresholds.low && (
                <ReferenceArea y1={0} y2={thresholds.low} fill="#FF4D6A" fillOpacity={0.12} />
              )}
              {thresholds.high && (
                <ReferenceArea y1={thresholds.high} y2={300} fill="#FF4D6A" fillOpacity={0.12} />
              )}
              
              <Line type="monotone" dataKey={key} stroke={color} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-1 flex justify-between text-[10px] text-gray-500 font-mono">
          <span>Norm: {thresholds.low}{thresholds.high ? ` - ${thresholds.high}` : '+'} {unit}</span>
          {isOut && <span className="text-accentRed font-bold">OUT OF RANGE</span>}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      
      {/* 1. AI Clinical Summary Card */}
      <div className="rounded-lg border border-cyan-500/20 bg-cyan-950/10 p-5 backdrop-blur-sm">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-accentCyan animate-pulse" />
            <h3 className="font-sans text-sm font-bold tracking-wide text-white uppercase">
              AI Clinical Summary
            </h3>
          </div>
          <button
            onClick={generateAiSummary}
            disabled={isGeneratingAi}
            className="flex items-center gap-1.5 rounded bg-accentCyan px-3 py-1.5 text-xs font-semibold text-darkBg transition-colors hover:bg-cyan-400 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${isGeneratingAi ? 'animate-spin' : ''}`} />
            {isGeneratingAi ? 'Analyzing...' : isSummaryStale() ? 'Generate AI Summary' : 'Regenerate'}
          </button>
        </div>

        {aiSummary ? (
          <div className="space-y-3">
            <p className="font-mono text-xs leading-relaxed text-gray-300">
              {aiSummary.generated_text}
            </p>
            <div className="flex items-center justify-between border-t border-cyan-500/10 pt-2 text-[10px] text-gray-500 font-mono">
              <span>Generated: {new Date(aiSummary.created_at).toLocaleString()}</span>
              <button 
                onClick={() => openCopilot(patient.id)}
                className="text-accentCyan underline hover:text-cyan-300"
              >
                Ask Copilot about this summary &rarr;
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center py-6 text-center">
            <Brain className="h-8 w-8 text-cyan-600/50 mb-2" />
            <p className="text-xs font-mono text-gray-400">
              No clinical narration generated for this patient in the last 10 minutes.
            </p>
          </div>
        )}
      </div>

      {/* 2. Patient Profile Header Card */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {/* Core demographic panel */}
        <div className="flex items-center gap-4 rounded-lg border border-darkBorder bg-darkCard p-4 col-span-2">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gray-800 text-gray-400">
            <User className="h-8 w-8" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-white leading-none">{patient.name}</h2>
              <span className="rounded bg-gray-800 px-1.5 py-0.5 text-[10px] font-mono text-gray-400">
                {patient.patient_code}
              </span>
            </div>
            <p className="text-xs text-gray-400">
              {patient.age} y/o &bull; {patient.gender} &bull; Blood Type: <span className="font-mono font-bold text-accentCyan">{patient.blood_type || 'N/A'}</span>
            </p>
            <p className="text-xs text-gray-400">
              Diagnosis: <span className="font-medium text-white">{patient.diagnosis}</span>
            </p>
          </div>
        </div>

        {/* Scoring & Ward details */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col justify-center rounded-lg border border-darkBorder bg-darkCard p-4 text-center">
            <span className="text-[10px] font-semibold text-gray-500 uppercase">NEWS2 Score</span>
            <span className={`font-mono text-2xl font-bold mt-1 ${patient.news2 >= 7 ? 'text-accentRed' : patient.news2 >= 5 ? 'text-accentAmber' : 'text-accentGreen'}`}>
              {patient.news2}
            </span>
          </div>
          <div className="flex flex-col justify-center rounded-lg border border-darkBorder bg-darkCard p-4 text-center">
            <span className="text-[10px] font-semibold text-gray-500 uppercase">Risk Level</span>
            <span className={`text-xs font-bold uppercase mt-2 ${patient.risk_score >= 60 ? 'text-accentRed' : patient.risk_score >= 30 ? 'text-accentAmber' : 'text-accentGreen'}`}>
              {patient.risk_score >= 60 ? 'CRITICAL' : patient.risk_score >= 30 ? 'WARNING' : 'STABLE'}
            </span>
          </div>
        </div>
      </div>

      {/* 3. Real-time Telemetry Charts */}
      <div>
        <h4 className="mb-3 font-sans text-xs font-bold tracking-wider text-gray-400 uppercase">
          Live Clinical Telemetry Trends (Last 24 Hours)
        </h4>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {renderSparkline("Oxygen Saturation (SpO₂)", "spo2", "#00E5FF", "%", VITAL_THRESHOLDS.spo2)}
          {renderSparkline("Heart Rate (HR)", "heart_rate", "#39FF8A", "bpm", VITAL_THRESHOLDS.heart_rate)}
          {renderSparkline("Systolic Blood Pressure (BP)", "bp_systolic", "#FFB547", "mmHg", VITAL_THRESHOLDS.bp_systolic)}
          {renderSparkline("Body Temperature (Temp)", "temperature", "#FF4D6A", "°C", VITAL_THRESHOLDS.temperature)}
          {renderSparkline("Respiratory Rate (RR)", "respiratory_rate", "#A78BFA", "/min", VITAL_THRESHOLDS.respiratory_rate)}
          
          {/* NEWS2 historical score chart */}
          {history && (
            <div className="rounded-lg border border-darkBorder bg-[#16202C] p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-gray-400">NEWS2 Score Trend</span>
                <span className="font-mono text-lg font-bold text-accentCyan">
                  {history[history.length - 1]?.news2_score}
                </span>
              </div>
              <div className="h-28 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={history} margin={{ top: 5, right: 5, left: -25, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#223447" vertical={false} />
                    <XAxis dataKey="time" stroke="#526A82" fontSize={9} tickLine={false} />
                    <YAxis stroke="#526A82" fontSize={9} domain={[0, 15]} />
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#111820', border: '1px solid #1E2D3D', borderRadius: '4px', fontSize: '11px' }}
                      labelClassName="text-accentCyan font-mono"
                    />
                    <ReferenceArea y1={5} y2={6} fill="#FFB547" fillOpacity={0.12} />
                    <ReferenceArea y1={7} y2={20} fill="#FF4D6A" fillOpacity={0.12} />
                    <Line type="monotone" dataKey="news2_score" stroke="#E2E8F0" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-1 flex justify-between text-[10px] text-gray-500 font-mono">
                <span>Low: 0-4 &bull; Med: 5-6 &bull; High: 7+</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 4. Clinical Details Panels */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Medications and Allergies */}
        <div className="rounded-lg border border-darkBorder bg-darkCard p-4 space-y-4">
          <div>
            <h5 className="mb-2 text-xs font-bold tracking-wider text-gray-500 uppercase">Active Medications</h5>
            <div className="flex flex-wrap gap-1.5">
              {patient.medications && patient.medications.length > 0 ? (
                patient.medications.map((m, i) => (
                  <span key={i} className="rounded bg-gray-800 px-2 py-0.5 text-xs font-mono text-gray-300">
                    {m}
                  </span>
                ))
              ) : (
                <span className="text-xs text-gray-500 italic">No medications recorded.</span>
              )}
            </div>
          </div>
          
          <div>
            <h5 className="mb-2 text-xs font-bold tracking-wider text-gray-500 uppercase">Allergies & Contraindications</h5>
            <div className="flex flex-wrap gap-1.5">
              {patient.allergies && patient.allergies.length > 0 ? (
                patient.allergies.map((a, i) => (
                  <span key={i} className="rounded bg-red-950/20 border border-red-500/20 px-2 py-0.5 text-xs font-mono text-accentRed font-semibold">
                    {a}
                  </span>
                ))
              ) : (
                <span className="text-xs text-accentGreen font-mono">No known allergies (NKA)</span>
              )}
            </div>
          </div>
        </div>

        {/* Emergency Contacts and Physicians */}
        <div className="rounded-lg border border-darkBorder bg-darkCard p-4 space-y-3">
          <h5 className="text-xs font-bold tracking-wider text-gray-500 uppercase">Care Team & Emergency Details</h5>
          <div className="space-y-2 text-xs">
            <div className="flex justify-between border-b border-darkBorder pb-1.5">
              <span className="text-gray-400">Attending Consultant:</span>
              <span className="font-semibold text-white">{patient.doctor_name}</span>
            </div>
            <div className="flex justify-between border-b border-darkBorder pb-1.5">
              <span className="text-gray-400">Assigned Ward Location:</span>
              <span className="font-semibold text-white">{patient.ward} - {patient.bed_number}</span>
            </div>
            <div className="flex justify-between border-b border-darkBorder pb-1.5">
              <span className="text-gray-400">Emergency Contact:</span>
              <span className="font-semibold text-white">{patient.emergency_contact_name || 'N/A'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-400">Contact Telephone:</span>
              <span className="font-mono text-accentCyan">{patient.emergency_contact_phone || 'N/A'}</span>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
};

export default PatientDetailContent;
