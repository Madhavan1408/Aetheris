import React, { useState, useEffect } from 'react';
import { X, Activity, AlertTriangle, CheckCircle } from 'lucide-react';
import api from '../../api/axios';

// Local NEWS2 scoring for live preview
const calculateLocalNEWS2 = (vitals) => {
  let score = 0;
  let hasCritical = false;

  // 1. RR
  const rr = parseInt(vitals.respiratory_rate);
  if (!isNaN(rr)) {
    if (rr <= 8 || rr >= 25) { score += 3; hasCritical = true; }
    else if (rr >= 21 && rr <= 24) { score += 2; }
    else if (rr >= 9 && rr <= 11) { score += 1; }
  }

  // 2. SpO2
  const sp = parseInt(vitals.spo2);
  if (!isNaN(sp)) {
    if (sp <= 91) { score += 3; hasCritical = true; }
    else if (sp >= 92 && sp <= 93) { score += 2; }
    else if (sp >= 94 && sp <= 95) { score += 1; }
  }

  // 3. Oxygen Delivery
  if (vitals.oxygen_delivery) {
    score += 2;
  }

  // 4. Systolic BP
  const sbp = parseInt(vitals.bp_systolic);
  if (!isNaN(sbp)) {
    if (sbp <= 90 || sbp >= 220) { score += 3; hasCritical = true; }
    else if (sbp >= 91 && sbp <= 100) { score += 2; }
    else if (sbp >= 101 && sbp <= 110) { score += 1; }
  }

  // 5. HR
  const hr = parseInt(vitals.heart_rate);
  if (!isNaN(hr)) {
    if (hr <= 40 || hr >= 131) { score += 3; hasCritical = true; }
    else if (hr >= 111 && hr <= 130) { score += 2; }
    else if (hr >= 41 && hr <= 50 || hr >= 91 && hr <= 110) { score += 1; }
  }

  // 6. Consciousness (AVPU)
  if (vitals.consciousness_level && vitals.consciousness_level !== 'A') {
    score += 3;
    hasCritical = true;
  }

  // 7. Temp
  const t = parseFloat(vitals.temperature);
  if (!isNaN(t)) {
    if (t <= 35.0) { score += 3; hasCritical = true; }
    else if (t >= 39.1) { score += 2; }
    else if ((t >= 35.1 && t <= 36.0) || (t >= 38.1 && t <= 39.0)) { score += 1; }
  }

  return { score, hasCritical };
};

const AddVitalsModal = ({ isOpen, onClose, patient, onSubmitSuccess }) => {
  const [spo2, setSpo2] = useState('');
  const [hr, setHr] = useState('');
  const [sbp, setSbp] = useState('');
  const [dbp, setDbp] = useState('');
  const [temp, setTemp] = useState('');
  const [rr, setRr] = useState('');
  const [avpu, setAvpu] = useState('A');
  const [o2, setO2] = useState(false);
  const [notes, setNotes] = useState('');

  const [liveNews2, setLiveNews2] = useState(0);
  const [liveCritical, setLiveCritical] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  // Update live preview when fields change
  useEffect(() => {
    const { score, hasCritical } = calculateLocalNEWS2({
      respiratory_rate: rr,
      spo2,
      oxygen_delivery: o2,
      bp_systolic: sbp,
      heart_rate: hr,
      consciousness_level: avpu,
      temperature: temp
    });
    setLiveNews2(score);
    setLiveCritical(hasCritical);
  }, [rr, spo2, o2, sbp, hr, avpu, temp]);

  if (!isOpen || !patient) return null;

  // Validation boundary colors helper
  const getInputColor = (val, type) => {
    if (!val) return 'border-darkBorder';
    const num = parseFloat(val);
    if (isNaN(num)) return 'border-darkBorder';

    if (type === 'spo2') {
      if (num <= 91) return 'border-accentRed focus:border-accentRed';
      if (num <= 95) return 'border-accentAmber focus:border-accentAmber';
    }
    if (type === 'hr') {
      if (num <= 40 || num >= 131) return 'border-accentRed focus:border-accentRed';
      if (num <= 50 || num >= 91) return 'border-accentAmber focus:border-accentAmber';
    }
    if (type === 'sbp') {
      if (num <= 90 || num >= 220) return 'border-accentRed focus:border-accentRed';
      if (num <= 110) return 'border-accentAmber focus:border-accentAmber';
    }
    if (type === 'temp') {
      if (num <= 35.0) return 'border-accentRed focus:border-accentRed';
      if (num >= 39.1 || (num >= 35.1 && num <= 36.0) || (num >= 38.1 && num <= 39.0)) return 'border-accentAmber focus:border-accentAmber';
    }
    if (type === 'rr') {
      if (num <= 8 || num >= 25) return 'border-accentRed focus:border-accentRed';
      if (num >= 21 || num <= 11) return 'border-accentAmber focus:border-accentAmber';
    }
    return 'border-darkBorder';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    try {
      await api.post(`/patients/${patient.id}/vitals`, {
        spo2: parseFloat(spo2),
        heart_rate: parseFloat(hr),
        bp_systolic: parseFloat(sbp),
        bp_diastolic: parseFloat(dbp),
        temperature: parseFloat(temp),
        respiratory_rate: parseFloat(rr),
        consciousness_level: avpu,
        oxygen_delivery: o2,
        notes: notes.trim(),
        manually_entered: true
      });

      setToastMessage("Vitals submitted — Monitor updated");
      setTimeout(() => {
        setToastMessage('');
        setIsSubmitting(false);
        onSubmitSuccess();
        onClose();
        // Clear fields
        setSpo2('');
        setHr('');
        setSbp('');
        setDbp('');
        setTemp('');
        setRr('');
        setAvpu('A');
        setO2(false);
        setNotes('');
      }, 1500);

    } catch (err) {
      console.error(err);
      alert(err.response?.data?.detail || "Failed to submit patient vital readings.");
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/60">
      
      {/* Toast Alert overlay */}
      {toastMessage && (
        <div className="absolute left-6 top-6 z-50 rounded-lg border border-emerald-500 bg-emerald-950 px-4 py-3 text-xs font-semibold text-accentGreen flex items-center gap-2 shadow-2xl animate-bounce">
          <CheckCircle className="h-4 w-4" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Slide tray backdrop click close */}
      <div className="absolute inset-0 z-0" onClick={onClose} />

      {/* Form tray */}
      <div className="relative z-10 flex h-full w-full max-w-[420px] flex-col border-l border-darkBorder bg-darkCard shadow-2xl">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-darkBorder px-4 py-3 bg-[#16202C]">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-accentCyan animate-pulse" />
            <div>
              <h3 className="font-sans text-sm font-bold text-white uppercase leading-none">Record Patient Vitals</h3>
              <span className="text-[9px] font-mono text-gray-500 uppercase">{patient.name} ({patient.patient_code})</span>
            </div>
          </div>
          <button onClick={onClose} className="rounded p-1 text-gray-400 hover:bg-gray-800 hover:text-white">
            <X className="h-4.5 w-4.5" />
          </button>
        </div>

        {/* Form area */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-4">
          
          <div className="grid grid-cols-2 gap-3">
            {/* SpO2 */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold font-mono text-gray-500 uppercase">Oxygen Sat (SpO₂)</label>
              <input
                type="number"
                step="0.1"
                required
                value={spo2}
                onChange={(e) => setSpo2(e.target.value)}
                placeholder="e.g. 98"
                className={`w-full rounded border bg-darkBg px-3 py-1.5 text-xs text-white focus:outline-none font-mono ${getInputColor(spo2, 'spo2')}`}
              />
              <span className="text-[8px] text-gray-500 font-mono block">Norm: &gt;= 95%</span>
            </div>

            {/* Heart Rate */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold font-mono text-gray-500 uppercase">Heart Rate (HR)</label>
              <input
                type="number"
                required
                value={hr}
                onChange={(e) => setHr(e.target.value)}
                placeholder="e.g. 72"
                className={`w-full rounded border bg-darkBg px-3 py-1.5 text-xs text-white focus:outline-none font-mono ${getInputColor(hr, 'hr')}`}
              />
              <span className="text-[8px] text-gray-500 font-mono block">Norm: 60 - 100 bpm</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* BP Systolic */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold font-mono text-gray-500 uppercase">BP Systolic</label>
              <input
                type="number"
                required
                value={sbp}
                onChange={(e) => setSbp(e.target.value)}
                placeholder="e.g. 120"
                className={`w-full rounded border bg-darkBg px-3 py-1.5 text-xs text-white focus:outline-none font-mono ${getInputColor(sbp, 'sbp')}`}
              />
              <span className="text-[8px] text-gray-500 font-mono block">Norm: 111 - 219 mmHg</span>
            </div>

            {/* BP Diastolic */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold font-mono text-gray-500 uppercase">BP Diastolic</label>
              <input
                type="number"
                required
                value={dbp}
                onChange={(e) => setDbp(e.target.value)}
                placeholder="e.g. 80"
                className="w-full rounded border border-darkBorder bg-darkBg px-3 py-1.5 text-xs text-white focus:border-accentCyan focus:outline-none font-mono"
              />
              <span className="text-[8px] text-gray-500 font-mono block">Norm: 70 - 90 mmHg</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Temperature */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold font-mono text-gray-500 uppercase">Temperature</label>
              <input
                type="number"
                step="0.1"
                required
                value={temp}
                onChange={(e) => setTemp(e.target.value)}
                placeholder="e.g. 36.8"
                className={`w-full rounded border bg-darkBg px-3 py-1.5 text-xs text-white focus:outline-none font-mono ${getInputColor(temp, 'temp')}`}
              />
              <span className="text-[8px] text-gray-500 font-mono block">Norm: 36.1 - 38.0 °C</span>
            </div>

            {/* Resp Rate */}
            <div className="space-y-1">
              <label className="text-[9px] font-bold font-mono text-gray-500 uppercase">Resp Rate (RR)</label>
              <input
                type="number"
                required
                value={rr}
                onChange={(e) => setRr(e.target.value)}
                placeholder="e.g. 14"
                className={`w-full rounded border bg-darkBg px-3 py-1.5 text-xs text-white focus:outline-none font-mono ${getInputColor(rr, 'rr')}`}
              />
              <span className="text-[8px] text-gray-500 font-mono block">Norm: 12 - 20 /min</span>
            </div>
          </div>

          {/* AVPU Consciousness */}
          <div className="space-y-1.5">
            <label className="text-[9px] font-bold font-mono text-gray-500 uppercase block">Consciousness Level (AVPU)</label>
            <select
              value={avpu}
              onChange={(e) => setAvpu(e.target.value)}
              className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs text-white focus:border-accentCyan focus:outline-none"
            >
              <option value="A">Alert (A)</option>
              <option value="V">Voice Response (V)</option>
              <option value="P">Pain Response (P)</option>
              <option value="U">Unresponsive (U)</option>
            </select>
          </div>

          {/* Supplemental Oxygen */}
          <div className="pt-2">
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={o2}
                onChange={(e) => setO2(e.target.checked)}
                className="h-3.5 w-3.5 rounded border border-darkBorder bg-darkBg text-accentCyan focus:ring-0"
              />
              <div className="text-xs text-gray-300">
                Patient is receiving Supplemental Oxygen
              </div>
            </label>
          </div>

          {/* Notes */}
          <div className="space-y-1">
            <label className="text-[9px] font-bold font-mono text-gray-500 uppercase">Clinical Observations / Notes</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows="3"
              placeholder="Record notes on airway, cardiovascular state, or medical alerts..."
              className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs text-white placeholder-gray-600 focus:border-accentCyan focus:outline-none font-mono"
            />
          </div>

        </form>

        {/* Live NEWS2 Preview & Submit */}
        <div className="border-t border-darkBorder p-4 bg-[#16202C] space-y-4">
          <div className="flex items-center justify-between rounded border border-darkBorder bg-darkBg p-3">
            <div className="flex flex-col gap-0.5">
              <span className="text-[9px] font-bold font-mono text-gray-500 uppercase tracking-wider">Live NEWS2 Preview</span>
              <span className="text-[10px] text-gray-400">Values update instantly</span>
            </div>
            <div className="flex items-center gap-2">
              {liveCritical && <AlertTriangle className="h-4.5 w-4.5 text-accentRed animate-pulse" />}
              <span className={`font-mono text-2xl font-bold ${
                liveNews2 >= 7 ? 'text-accentRed' : liveNews2 >= 5 ? 'text-accentAmber' : 'text-accentGreen'
              }`}>
                {liveNews2}
              </span>
            </div>
          </div>

          <button
            onClick={handleSubmit}
            disabled={isSubmitting || !spo2 || !hr || !sbp || !dbp || !temp || !rr}
            className="w-full flex items-center justify-center gap-2 rounded bg-accentCyan py-2.5 font-bold text-darkBg hover:bg-cyan-400 disabled:opacity-50 text-xs transition-transform focus:scale-[0.98] animate-pulse"
          >
            <span>Confirm and Record Telemetry</span>
          </button>
        </div>

      </div>

    </div>
  );
};

export default AddVitalsModal;
