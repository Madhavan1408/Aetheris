import { create } from 'zustand';
import api from '../api/axios';

export const usePatientStore = create((set, get) => ({
  patients: {}, // id (number) -> Patient Object
  activePatientId: null,
  filters: { ward: '', status: '', search: '' },
  isLoading: false,
  lastUpdated: null,
  wsConnected: false,
  setWsConnected: (connected) => set({ wsConnected: connected }),

  fetchAllPatients: async () => {
    set({ isLoading: true });
    try {
      const response = await api.get('/patients/');
      const patientMap = {};
      response.data.forEach(p => {
        patientMap[p.id] = p;
      });
      set({ patients: patientMap, isLoading: false, lastUpdated: Date.now() });
    } catch (e) {
      console.error("Fetch all patients failed", e);
      set({ isLoading: false });
    }
  },

  updatePatientVitals: (id, telemetry) => {
    set(state => {
      const patient = state.patients[id];
      if (!patient) return {}; // If discharged or deleted, do nothing
      
      const updatedPatient = {
        ...patient,
        vitals: telemetry.vitals,
        risk_score: telemetry.risk_score,
        news2: telemetry.news2,
        minutes_to_critical: telemetry.minutes_to_critical,
        correlation_flags: telemetry.correlation_flags,
        alerts: telemetry.alerts || patient.alerts || []
      };

      return {
        patients: {
          ...state.patients,
          [id]: updatedPatient
        },
        lastUpdated: Date.now()
      };
    });
  },

  removePatient: (id) => {
    set(state => {
      const updatedPatients = { ...state.patients };
      delete updatedPatients[id];
      
      return {
        patients: updatedPatients,
        activePatientId: state.activePatientId === id ? null : state.activePatientId,
        lastUpdated: Date.now()
      };
    });
  },

  updateAssignment: (id, nurseId) => {
    set(state => {
      const patient = state.patients[id];
      if (!patient) return {};
      
      const updatedPatient = {
        ...patient,
        assigned_nurse_id: nurseId
      };
      
      return {
        patients: {
          ...state.patients,
          [id]: updatedPatient
        },
        lastUpdated: Date.now()
      };
    });
  },

  setActivePatient: (id) => {
    set({ activePatientId: id });
  },

  setFilters: (newFilters) => {
    set(state => ({
      filters: { ...state.filters, ...newFilters }
    }));
  },

  getFilteredPatients: () => {
    const { patients, filters } = get();
    let list = Object.values(patients);

    // 1. Text Search (name, code, ward, bed, diagnosis)
    if (filters.search) {
      const query = filters.search.toLowerCase().trim();
      list = list.filter(p => 
        p.name.toLowerCase().includes(query) ||
        p.patient_code.toLowerCase().includes(query) ||
        p.ward.toLowerCase().includes(query) ||
        p.bed_number.toLowerCase().includes(query) ||
        p.diagnosis.toLowerCase().includes(query)
      );
    }

    // 2. Ward filter
    if (filters.ward) {
      list = list.filter(p => p.ward === filters.ward);
    }

    // 3. Status filter
    if (filters.status) {
      list = list.filter(p => p.condition_status === filters.status);
    }

    // 4. Sort by risk score (descending)
    return list.sort((a, b) => (b.risk_score || 0) - (a.risk_score || 0));
  }
}));
