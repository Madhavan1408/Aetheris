import enum
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Enum, ForeignKey, Float, JSON, UniqueConstraint
from sqlalchemy.orm import relationship
from datetime import datetime
from backend.core.database import Base

class ConditionStatus(str, enum.Enum):
    stable = "stable"
    warning = "warning"
    critical = "critical"
    discharged = "discharged"

class Patient(Base):
    __tablename__ = "patients"

    id = Column(Integer, primary_key=True, index=True)
    patient_code = Column(String, unique=True, index=True, nullable=False)
    name = Column(String, nullable=False)
    age = Column(Integer, nullable=False)
    gender = Column(String, nullable=False)
    ward = Column(String, nullable=False)
    bed_number = Column(String, nullable=False)
    admission_date = Column(DateTime, default=datetime.utcnow)
    diagnosis = Column(String, nullable=False)
    doctor_name = Column(String, nullable=False)
    assigned_nurse_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    condition_status = Column(Enum(ConditionStatus), default=ConditionStatus.stable, nullable=False)
    blood_type = Column(String, nullable=True)
    allergies = Column(JSON, default=list)
    medications = Column(JSON, default=list)
    emergency_contact_name = Column(String, nullable=True)
    emergency_contact_phone = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    is_active = Column(Boolean, default=True)

    __table_args__ = (UniqueConstraint('ward', 'bed_number', name='_ward_bed_uc'),)

    assigned_nurse = relationship("User", foreign_keys=[assigned_nurse_id])
    vitals = relationship("VitalReading", back_populates="patient", cascade="all, delete-orphan")

class VitalReading(Base):
    __tablename__ = "vital_readings"

    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=False)
    recorded_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    timestamp = Column(DateTime, default=datetime.utcnow)
    
    spo2 = Column(Float, nullable=False)
    heart_rate = Column(Float, nullable=False)
    bp_systolic = Column(Float, nullable=False)
    bp_diastolic = Column(Float, nullable=False)
    temperature = Column(Float, nullable=False)
    respiratory_rate = Column(Float, nullable=False)
    consciousness_level = Column(String, nullable=False) # AVPU scale
    oxygen_delivery = Column(Boolean, default=False) # True = Oxygen, False = Air
    
    news2_score = Column(Integer, nullable=False)
    manually_entered = Column(Boolean, default=True)
    notes = Column(String, nullable=True)

    patient = relationship("Patient", back_populates="vitals")
    nurse = relationship("User", foreign_keys=[recorded_by])
