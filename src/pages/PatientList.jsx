import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import TopNav from '../components/layout/TopNav';
import AlertFeed from '../components/AlertFeed/AlertFeed';
import CopilotPanel from '../components/Copilot/CopilotPanel';
import AddVitalsModal from '../components/patient/AddVitalsModal';
import { usePatientStore } from '../store/patientStore';
import { useMonitorWebSocket } from '../hooks/useMonitorWebSocket';
import { Eye, Edit, UserCheck, Plus, Search, ChevronLeft, ChevronRight, Activity } from 'lucide-react';
import api from '../api/axios';

const PatientList = () => {
  // Setup alerts listener
  useMonitorWebSocket();
  const navigate = useNavigate();

  const fetchAllPatients = usePatientStore((state) => state.fetchAllPatients);
  const patients = usePatientStore((state) => state.patients);
  const filters = usePatientStore((state) => state.filters);
  const setFilters = usePatientStore((state) => state.setFilters);
  const getFilteredPatients = usePatientStore((state) => state.getFilteredPatients);

  // Local component states
  const [currentPage, setCurrentPage] = useState(1);
  const [searchVal, setSearchVal] = useState(filters.search);
  
  // Modals trigger states
  const [selectedPatientForVitals, setSelectedPatientForVitals] = useState(null);
  const [selectedPatientForAssign, setSelectedPatientForAssign] = useState(null);
  
  const [nursesList, setNursesList] = useState([]);
  const [assignedNurseId, setAssignedNurseId] = useState('');

  useEffect(() => {
    fetchAllPatients();
    // Fetch nurses for the assignment dropdown
    api.get('/auth/nurses').then(res => setNursesList(res.data)).catch(console.error);
  }, [fetchAllPatients]);

  const handleFilterChange = (key, val) => {
    if (key === 'search') setSearchVal(val);
    setFilters({ [key]: val });
    setCurrentPage(1); // Reset page on filter
  };

  const handleAssignNurseSubmit = async (e) => {
    e.preventDefault();
    if (!selectedPatientForAssign) return;

    try {
      await api.patch(`/patients/${selectedPatientForAssign.id}/assign`, {
        assigned_nurse_id: assignedNurseId ? parseInt(assignedNurseId, 10) : null
      });
      setSelectedPatientForAssign(null);
      setAssignedNurseId('');
      fetchAllPatients(); // Reload
    } catch (err) {
      console.error(err);
      alert("Failed to assign nurse.");
    }
  };

  // Filtered patients list
  const filteredList = getFilteredPatients();
  
  // Pagination logic (10 items per page)
  const itemsPerPage = 10;
  const totalPages = Math.ceil(filteredList.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedList = filteredList.slice(startIndex, startIndex + itemsPerPage);

  const getStatusBadgeStyle = (status) => {
    if (status === 'critical') return 'bg-red-950/40 text-accentRed border border-red-500/20';
    if (status === 'warning') return 'bg-amber-950/40 text-accentAmber border border-amber-500/20';
    if (status === 'stable') return 'bg-emerald-950/40 text-accentGreen border border-emerald-500/20';
    return 'bg-gray-950/40 text-gray-400 border border-gray-700/20';
  };

  return (
    <div className="min-h-screen bg-darkBg text-gray-200">
      <TopNav />

      <main className="mx-auto max-w-7xl px-6 py-8 space-y-6">
        
        {/* Header toolbar */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-white leading-none">Patients Registry</h1>
            <p className="text-xs text-gray-400">View, register, update, and manage ward assignment parameters for active patients.</p>
          </div>

          <button
            onClick={() => navigate('/admin/patients/new')}
            className="flex items-center justify-center gap-1.5 rounded bg-accentCyan px-4 py-2.5 text-xs font-bold text-darkBg transition-colors hover:bg-cyan-400"
          >
            <Plus className="h-4.5 w-4.5" />
            <span>Admit New Patient</span>
          </button>
        </div>

        {/* Filter bar */}
        <div className="flex flex-col gap-3 rounded-lg border border-darkBorder bg-darkCard p-4 sm:flex-row sm:items-center justify-between">
          <div className="flex flex-1 items-center gap-2">
            <Search className="h-4 w-4 text-gray-500 shrink-0" />
            <input
              type="text"
              value={searchVal}
              onChange={(e) => handleFilterChange('search', e.target.value)}
              placeholder="Search by patient code, name, diagnosis, or bed..."
              className="w-full rounded border border-darkBorder bg-darkBg px-3 py-1.5 text-xs text-white placeholder-gray-600 focus:border-accentCyan focus:outline-none"
            />
          </div>
          
          <div className="flex gap-2">
            <select
              value={filters.ward}
              onChange={(e) => handleFilterChange('ward', e.target.value)}
              className="rounded border border-darkBorder bg-darkBg px-3 py-1.5 text-xs text-white focus:outline-none"
            >
              <option value="">All Wards</option>
              <option value="ICU A">ICU A</option>
              <option value="Emergency">Emergency</option>
              <option value="Cardiac Ward">Cardiac Ward</option>
            </select>

            <select
              value={filters.status}
              onChange={(e) => handleFilterChange('status', e.target.value)}
              className="rounded border border-darkBorder bg-darkBg px-3 py-1.5 text-xs text-white focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="stable">Stable</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
              <option value="discharged">Discharged</option>
            </select>
          </div>
        </div>

        {/* Patient Catalog Table */}
        <div className="rounded-lg border border-darkBorder bg-darkCard p-6">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-sans">
              <thead>
                <tr className="border-b border-darkBorder text-gray-500 uppercase text-[10px] font-bold tracking-wider">
                  <th className="pb-3">Code</th>
                  <th className="pb-3">Demographics / Location</th>
                  <th className="pb-3">Diagnosis</th>
                  <th className="pb-3">Attending Nurse</th>
                  <th className="pb-3">Condition</th>
                  <th className="pb-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-darkBorder">
                {paginatedList.map((p) => (
                  <tr key={p.id} className="hover:bg-darkBg/30">
                    <td className="py-4 font-mono text-white font-semibold">{p.patient_code}</td>
                    <td className="py-4">
                      <div className="font-semibold text-white">{p.name}</div>
                      <div className="text-[10px] text-gray-400 mt-0.5">
                        {p.age}y/o &bull; {p.gender} &bull; {p.ward} (Bed {p.bed_number})
                      </div>
                    </td>
                    <td className="py-4 text-gray-400 font-medium">{p.diagnosis}</td>
                    <td className="py-4 font-mono text-gray-400">
                      {p.assigned_nurse ? p.assigned_nurse.username : (
                        <span className="text-gray-600 italic">Unassigned</span>
                      )}
                    </td>
                    <td className="py-4">
                      <span className={`inline-block rounded px-2 py-0.5 text-[9px] font-bold uppercase ${getStatusBadgeStyle(p.condition_status)}`}>
                        {p.condition_status}
                      </span>
                    </td>
                    <td className="py-4 text-right space-x-2">
                      {/* View Details */}
                      <button
                        onClick={() => navigate(`/admin/patients/${p.id}`)}
                        className="inline-flex items-center gap-1 rounded bg-gray-900 border border-darkBorder hover:border-gray-600 px-2 py-1 text-[10px] font-semibold text-gray-300 transition-colors"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>View Vitals</span>
                      </button>

                      {/* Add Vitals */}
                      <button
                        onClick={() => setSelectedPatientForVitals(p)}
                        className="inline-flex items-center gap-1 rounded bg-cyan-950/20 border border-cyan-500/20 hover:border-cyan-400 px-2 py-1 text-[10px] font-semibold text-accentCyan transition-colors"
                      >
                        <Activity className="h-3.5 w-3.5" />
                        <span>Add Vitals</span>
                      </button>

                      {/* Assign Nurse */}
                      <button
                        onClick={() => {
                          setSelectedPatientForAssign(p);
                          setAssignedNurseId(p.assigned_nurse_id || '');
                        }}
                        className="inline-flex items-center gap-1 rounded bg-gray-900 border border-darkBorder hover:border-gray-600 px-2 py-1 text-[10px] font-semibold text-gray-300 transition-colors"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>Assign Staff</span>
                      </button>
                    </td>
                  </tr>
                ))}

                {paginatedList.length === 0 && (
                  <tr>
                    <td colSpan="6" className="py-8 text-center text-gray-500 font-mono italic">No active patient records matches the search filter.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-darkBorder pt-4 mt-4 text-xs">
              <span className="text-gray-500">
                Showing {startIndex + 1} - {Math.min(startIndex + itemsPerPage, filteredList.length)} of {filteredList.length} patients
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                  className="rounded border border-darkBorder bg-darkBg p-1.5 text-gray-400 hover:text-white disabled:opacity-50"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                  className="rounded border border-darkBorder bg-darkBg p-1.5 text-gray-400 hover:text-white disabled:opacity-50"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>

      </main>

      {/* 1. Add Vitals Modal overlay */}
      <AddVitalsModal 
        isOpen={selectedPatientForVitals !== null}
        onClose={() => setSelectedPatientForVitals(null)}
        patient={selectedPatientForVitals}
        onSubmitSuccess={fetchAllPatients}
      />

      {/* 2. Assign Nurse Modal */}
      {selectedPatientForAssign && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
          <div className="w-full max-w-sm rounded-lg border border-darkBorder bg-darkCard p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-darkBorder pb-3">
              <h3 className="font-sans text-sm font-bold text-white uppercase">Assign Nurse Staff</h3>
              <button onClick={() => setSelectedPatientForAssign(null)} className="text-gray-400 hover:text-white">
                <X className="h-4.5 w-4.5" />
              </button>
            </div>
            
            <p className="text-xs text-gray-400">
              Select an attending nurse for patient <span className="font-semibold text-white">{selectedPatientForAssign.name}</span>.
            </p>

            <form onSubmit={handleAssignNurseSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold font-mono text-gray-500 uppercase">Available Nurses</label>
                <select
                  value={assignedNurseId}
                  onChange={(e) => setAssignedNurseId(e.target.value)}
                  className="w-full rounded border border-darkBorder bg-darkBg px-3 py-2 text-xs text-white focus:border-accentCyan focus:outline-none"
                >
                  <option value="">Unassigned (None)</option>
                  {nursesList.map(n => (
                    <option key={n.id} value={n.id}>{n.username} - {n.department || 'ICU'}</option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                className="w-full rounded bg-accentCyan py-2 text-xs font-bold text-darkBg hover:bg-cyan-400 transition-colors mt-2"
              >
                Assign Nurse
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Floating alerts */}
      <AlertFeed />
      <CopilotPanel />
    </div>
  );
};

export default PatientList;
