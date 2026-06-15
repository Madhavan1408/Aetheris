from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime
from backend.patients.models import ConditionStatus
from backend.auth.schemas import UserResponse

class PatientBase(BaseModel):
    name: str
    age: int
    gender: str
    ward: str
    bed_number: str
    diagnosis: str
    doctor_name: str
    blood_type: Optional[str] = None
    allergies: List[str] = Field(default_factory=list)
    medications: List[str] = Field(default_factory=list)
    emergency_contact_name: Optional[str] = None
    emergency_contact_phone: Optional[str] = None
    assigned_nurse_id: Optional[int] = None

class PatientCreate(PatientBase):
    pass

class PatientUpdate(BaseModel):
    name: Optional[str] = None
    age: Optional[int] = None
    gender: Optional[str] = None
    ward: Optional[str] = None
    bed_number: Optional[str] = None
    diagnosis: Optional[str] = None
    doctor_name: Optional[str] = None
    assigned_nurse_id: Optional[int] = None
    condition_status: Optional[ConditionStatus] = None
    blood_type: Optional[str] = None
    allergies: Optional[List[str]] = None
    medications: Optional[List[str]] = None
    emergency_contact_name: Optional[str] = None
    emergency_contact_phone: Optional[str] = None
    is_active: Optional[bool] = None

class PatientResponse(PatientBase):
    id: int
    patient_code: str
    condition_status: ConditionStatus
    created_at: datetime
    updated_at: datetime
    is_active: bool
    assigned_nurse: Optional[UserResponse] = None

    class Config:
        from_attributes = True

class VitalReadingBase(BaseModel):
    spo2: float = Field(..., description="SpO2 percentage (e.g. 98)")
    heart_rate: float = Field(..., description="Heart rate in bpm")
    bp_systolic: float = Field(..., description="Systolic Blood Pressure")
    bp_diastolic: float = Field(..., description="Diastolic Blood Pressure")
    temperature: float = Field(..., description="Temperature in Celcius")
    respiratory_rate: float = Field(..., description="Respiratory rate per minute")
    consciousness_level: str = Field(..., description="AVPU scale (A, V, P, or U)")
    oxygen_delivery: bool = Field(False, description="True if on oxygen, False if on air")
    notes: Optional[str] = None
    manually_entered: bool = True

class VitalReadingCreate(VitalReadingBase):
    pass

class VitalReadingResponse(VitalReadingBase):
    id: int
    patient_id: int
    recorded_by: Optional[int] = None
    timestamp: datetime
    news2_score: int

    class Config:
        from_attributes = True

class PatientStatsSummary(BaseModel):
    total_patients: int
    stable_count: int
    warning_count: int
    critical_count: int
    discharged_count: int
