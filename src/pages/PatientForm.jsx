import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import TopNav from '../components/layout/TopNav';
import AlertFeed from '../components/AlertFeed/AlertFeed';
import CopilotPanel from '../components/Copilot/CopilotPanel';
import { useMonitorWebSocket } from '../hooks/useMonitorWebSocket';
import { UserCheck, Activity, ChevronRight, ChevronLeft, Check, AlertTriangle, Plus, X } from 'lucide-react';
import api from '../api/axios';

const COMMON_ALLERGENS = ["Penicillin", "Sulfa Drugs", "Aspirin", "Ibuprofen", "Latex", "Contrast Dye", "Peanuts", "Codeine", "Morphine", "Eggs"];

const PatientForm = () => {
  useMonitorWebSocket();
  const navigate = useNavigate();

  const [step, setStep] = useState(1);
  const [nurses, setNurses] = useState([]);

  // Step 1: Basic Info
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('Male');
  const [ward, setWard] = useState('ICU A');
  const [bedNumber, setBedNumber] = useState('');
  
  // Live Bed Availability status
  const [bedStatus, setBedStatus] = useState(null); // 'checking', 'available', 'occupied'

  // Step 2: Medical Info
  const [diagnosis, setDiagnosis] = useState('');
  const [doctorName, setDoctorName] = useState('');
  const [bloodType, setBloodType] = useState('O+');
  const [selectedAllergies, setSelectedAllergies] = useState([]);
  
  // Medications chip inputs
  const [medInput, setMedInput] = useState('');
  const [medications, setMedications] = useState([]);

  // Step 3: Assignment
  const [assignedNurseId, setAssignedNurseId] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [apiError, setApiError] = useState('');

  // Fetch nurses list
  useEffect(() => {
    api.get('/auth/nurses')
      .then(res => setNurses(res.data))
      .catch(console.error);
  }, []);

  // Bed Checker
  useEffect(() => {
    if (!bedNumber || !ward) {
      setBedStatus(null);
      return;
    }

    const checkBed = async () => {
      setBedStatus('checking');
      try {
        const response = await api.get(`/patients/check-bed?ward=${encodeURIComponent(ward)}&bed=${encodeURIComponent(bedNumber)}`);
        setBedStatus(response.data.available ? 'available' : 'occupied');
      } catch (e) {
        setBedStatus(null);
      }
    };

    // Debounce checker
    const delayDebounce = setTimeout(checkBed, 500);
    return () => clearTimeout(delayDebounce);
  }, [ward, bedNumber]);

  const addMedication = () => {
    const trimmed = medInput.trim();
    if (trimmed && !medications.includes(trimmed)) {
      setMedications([...medications, trimmed]);
      setMedInput('');
    }
  };

  const removeMedication = (med) => {
    setMedications(medications.filter(m => m !== med));
  };

  const toggleAllergy = (allergy) => {
    if (selectedAllergies.includes(allergy)) {
      setSelectedAllergies(selectedAllergies.filter(a => a !== allergy));
    } else {
      setSelectedAllergies([...selectedAllergies, allergy]);
    }
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    setApiError('');

    try {
      await api.post('/patients/', {
        name: name.trim(),
        age: parseInt(age, 10),
        gender,
        ward,
        bed_number: bedNumber.trim(),
        diagnosis: diagnosis.trim(),
        doctor_name: doctorName.trim(),
        blood_type: bloodType,
        allergies: selectedAllergies,
        medications: medications,
        emergency_contact_name: emergencyName.trim(),
        emergency_contact_phone: emergencyPhone.trim(),
        assigned_nurse_id: assignedNurseId ? parseInt(assignedNurseId, 10) : null
      });

      navigate('/admin/patients');
    } catch (err) {
      console.error(err);
      setApiError(err.response?.data?.detail || "Admission registration failed.");
      setIsSubmitting(false);
    }
  };

  const isStep1Valid = name.trim() !== '' && age !== '' && bedNumber.trim() !== '' && bedStatus === 'available';
  const isStep2Valid = diagnosis.trim() !== '' && doctorName.trim() !== '';

  return (
    <div className="min-h-screen bg-darkBg text-gray-200">
      <TopNav />

      <main className="mx-auto max-w-2xl px-6 py-8 space-y-6">
        
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-white leading-none">Admit Patient</h1>
          <p className="text-xs text-gray-400">Initialize a new patient record, allocate beds, and delegate nurse roles.</p>
        </div>

        {/* Step Progress indicators */}
        <div className="flex justify-between items-center rounded-lg border border-darkBorder bg-darkCard px-6 py-4">
          {[1, 2, 3].map((num) => (
            <div key={num} className="flex items-center gap-2">
              <div className={`flex h-6 w-6 items-center justify-center rounded-full border text-xs font-mono font-bold leading-none ${
                step > num 
                  ? 'bg-accentGreen border-accentGreen text-darkBg' 
                  : step === num 
                    ? 'bg-accentCyan border-accentCyan text-darkBg' 
                    : 'border-gray-700 text-gray-500'
              }`}>
                {step > num ? <Check className="h-3.5 w-3.5" /> : num}
              </div>
              <span className={`text-xs font-semibold ${step === num ? 'text-white' : 'text-gray-500'}`}>
                {num === 1 && 'Basic Information'}
                {num === 2 && 'Medical Evaluation'}
                {num === 3 && 'Staff Allocation'}
              </span>
              {num < 3 && <span className="h-px w-8 bg-darkBorder mx-2" />}
            </div>
          ))}
        </div>

        {/* Form box */}
        <div className="rounded-lg border border-darkBorder bg-darkCard p-6 space-y-6">
          
          {apiError && (
            <div className="rounded border border-red-500/20 bg-red-950/25 p-3 text-xs font-mono text-accentRed flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              <span>{apiError}</span>
            </div>
          )}

          {/* STEP 1: Basic Info */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Patient Name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter patient full name"
                  className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs text-white focus:border-accentCyan focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Age</label>
                  <input
                    type="number"
                    required
                    value={age}
                    onChange={(e) => setAge(e.target.value)}
                    placeholder="e.g. 58"
                    className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs font-mono text-white focus:border-accentCyan focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Gender</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs text-white focus:border-accentCyan focus:outline-none"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Ward Selection</label>
                  <select
                    value={ward}
                    onChange={(e) => setWard(e.target.value)}
                    className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs text-white focus:border-accentCyan focus:outline-none"
                  >
                    <option value="ICU A">ICU A</option>
                    <option value="Emergency">Emergency</option>
                    <option value="Cardiac Ward">Cardiac Ward</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Bed Allocation</label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={bedNumber}
                      onChange={(e) => setBedNumber(e.target.value)}
                      placeholder="e.g. Bed-12"
                      className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs font-mono text-white focus:border-accentCyan focus:outline-none"
                    />
                    
                    {/* Live Bed Checker Badge */}
                    {bedStatus && (
                      <span className={`absolute right-3 top-2.5 text-[9px] font-bold font-mono leading-none ${
                        bedStatus === 'checking' 
                          ? 'text-gray-500 animate-pulse' 
                          : bedStatus === 'available' 
                            ? 'text-accentGreen' 
                            : 'text-accentRed'
                      }`}>
                        {bedStatus === 'checking' && 'checking...'}
                        {bedStatus === 'available' && 'AVAILABLE'}
                        {bedStatus === 'occupied' && 'OCCUPIED'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Medical Info */}
          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Primary Diagnosis</label>
                <input
                  type="text"
                  required
                  value={diagnosis}
                  onChange={(e) => setDiagnosis(e.target.value)}
                  placeholder="Primary clinical symptom or admit reason"
                  className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs text-white focus:border-accentCyan focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Attending Doctor Name</label>
                  <input
                    type="text"
                    required
                    value={doctorName}
                    onChange={(e) => setDoctorName(e.target.value)}
                    placeholder="e.g. Dr. Carter"
                    className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs text-white focus:border-accentCyan focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Blood Type</label>
                  <select
                    value={bloodType}
                    onChange={(e) => setBloodType(e.target.value)}
                    className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs font-mono text-white focus:border-accentCyan focus:outline-none"
                  >
                    <option value="O+">O+</option>
                    <option value="A+">A+</option>
                    <option value="B+">B+</option>
                    <option value="AB+">AB+</option>
                    <option value="O-">O-</option>
                    <option value="A-">A-</option>
                    <option value="B-">B-</option>
                    <option value="AB-">AB-</option>
                  </select>
                </div>
              </div>

              {/* Medications Dynamic Chips */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold font-mono text-gray-500 uppercase block">Add Medications</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={medInput}
                    onChange={(e) => setMedInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addMedication())}
                    placeholder="e.g. Lisinopril (press Enter or add)"
                    className="flex-1 rounded border border-darkBorder bg-darkBg px-3 py-1.5 text-xs text-white focus:border-accentCyan focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={addMedication}
                    className="rounded bg-gray-800 border border-darkBorder hover:border-gray-600 px-3 text-xs text-white"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                
                {/* Chips container */}
                <div className="flex flex-wrap gap-1.5 pt-1.5">
                  {medications.map((med) => (
                    <span key={med} className="inline-flex items-center gap-1 rounded bg-gray-900 border border-darkBorder px-2 py-0.5 text-xs font-mono text-gray-300">
                      {med}
                      <button type="button" onClick={() => removeMedication(med)} className="text-gray-500 hover:text-white">
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              {/* Allergies Multi-select */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold font-mono text-gray-500 uppercase block font-semibold">Allergies & Contraindications</label>
                <div className="grid grid-cols-2 gap-2 rounded border border-darkBorder bg-darkBg/60 p-3 max-h-[140px] overflow-y-auto">
                  {COMMON_ALLERGENS.map((allergy) => (
                    <label key={allergy} className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={selectedAllergies.includes(allergy)}
                        onChange={() => toggleAllergy(allergy)}
                        className="h-3.5 w-3.5 rounded border border-darkBorder bg-darkBg text-accentCyan focus:ring-0"
                      />
                      <span className="text-xs text-gray-300">{allergy}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Assignment */}
          {step === 3 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Emergency Contact Name</label>
                <input
                  type="text"
                  value={emergencyName}
                  onChange={(e) => setEmergencyName(e.target.value)}
                  placeholder="Enter relative or guardian name"
                  className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs text-white focus:border-accentCyan focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Emergency Contact Telephone</label>
                <input
                  type="text"
                  value={emergencyPhone}
                  onChange={(e) => setEmergencyPhone(e.target.value)}
                  placeholder="e.g. +1-555-0199"
                  className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs font-mono text-white focus:border-accentCyan focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Assign Nurse Staff</label>
                <select
                  value={assignedNurseId}
                  onChange={(e) => setAssignedNurseId(e.target.value)}
                  className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs text-white focus:border-accentCyan focus:outline-none"
                >
                  <option value="">Unassigned (None)</option>
                  {nurses.map(n => (
                    <option key={n.id} value={n.id}>{n.username} - {n.department || 'ICU'}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Back/Next Controls */}
          <div className="flex items-center justify-between border-t border-darkBorder pt-4 mt-2">
            <button
              type="button"
              onClick={() => step > 1 && setStep(step - 1)}
              disabled={step === 1}
              className="inline-flex items-center gap-1 rounded bg-gray-900 border border-darkBorder hover:border-gray-600 px-4 py-2 text-xs font-semibold text-gray-300 transition-colors disabled:opacity-50"
            >
              <ChevronLeft className="h-4 w-4" />
              <span>Back</span>
            </button>

            {step < 3 ? (
              <button
                type="button"
                onClick={() => setStep(step + 1)}
                disabled={(step === 1 && !isStep1Valid) || (step === 2 && !isStep2Valid)}
                className="inline-flex items-center gap-1 rounded bg-accentCyan px-4 py-2 text-xs font-bold text-darkBg transition-colors hover:bg-cyan-400 disabled:opacity-50"
              >
                <span>Next</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="inline-flex items-center gap-1.5 rounded bg-accentGreen px-4 py-2 text-xs font-bold text-darkBg transition-colors hover:bg-emerald-400"
              >
                <span>Admit Patient</span>
              </button>
            )}
          </div>

        </div>

      </main>

      {/* Overlays */}
      <AlertFeed />
      <CopilotPanel />
    </div>
  );
};

export default PatientForm;
