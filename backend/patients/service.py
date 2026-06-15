import json
from sqlalchemy.orm import Session
from sqlalchemy import select, func
from datetime import datetime
from typing import List, Optional
from fastapi import BackgroundTasks

from backend.patients.models import Patient, VitalReading, ConditionStatus
from backend.patients.schemas import PatientCreate, PatientUpdate, VitalReadingCreate
from backend.auth.models import User

# Calculated NEWS2 scoring function
def calculate_news2(
    respiratory_rate: float,
    spo2: float,
    oxygen_delivery: bool,
    bp_systolic: float,
    heart_rate: float,
    consciousness_level: str,
    temperature: float
):
    score = 0
    urgency_flag = False
    
    # Respiration Rate
    rr = int(respiratory_rate)
    if rr <= 8 or rr >= 25:
        score += 3
        urgency_flag = True
    elif rr >= 21 and rr <= 24:
        score += 2
    elif rr >= 9 and rr <= 11:
        score += 1
    
    # SpO2
    sp = int(spo2)
    if sp <= 91:
        score += 3
        urgency_flag = True
    elif sp >= 92 and sp <= 93:
        score += 2
    elif sp >= 94 and sp <= 95:
        score += 1
    
    # Oxygen delivery
    if oxygen_delivery:
        score += 2
    
    # Systolic BP
    sbp = int(bp_systolic)
    if sbp <= 90 or sbp >= 220:
        score += 3
        urgency_flag = True
    elif sbp >= 91 and sbp <= 100:
        score += 2
    elif sbp >= 101 and sbp <= 110:
        score += 1
        
    # Heart Rate
    hr = int(heart_rate)
    if hr <= 40 or hr >= 131:
        score += 3
        urgency_flag = True
    elif hr >= 111 and hr <= 130:
        score += 2
    elif hr >= 41 and hr <= 50 or hr >= 91 and hr <= 110:
        score += 1

    # Consciousness level (AVPU)
    cl = consciousness_level.upper().strip()
    if cl in ['V', 'P', 'U']:
        score += 3
        urgency_flag = True
    
    # Temperature
    t = float(temperature)
    if t <= 35.0:
        score += 3
        urgency_flag = True
    elif t >= 39.1:
        score += 2
    elif (t >= 35.1 and t <= 36.0) or (t >= 38.1 and t <= 39.0):
        score += 1
        
    if score >= 7:
        risk_level = "high"
    elif score >= 5:
        risk_level = "medium"
    else:
        risk_level = "low"
        
    return score, urgency_flag, risk_level

def generate_patient_code(db: Session) -> str:
    max_id = db.query(func.max(Patient.id)).scalar()
    next_id = (max_id or 0) + 1
    return f"PAT-{next_id:04d}"

def get_patient(db: Session, patient_id: int) -> Optional[Patient]:
    return db.query(Patient).filter(Patient.id == patient_id).first()

def get_patient_by_code(db: Session, patient_code: str) -> Optional[Patient]:
    return db.query(Patient).filter(Patient.patient_code == patient_code).first()

def get_active_patients(db: Session, user: Optional[User] = None) -> List[Patient]:
    # Admin sees all active patients, nurse sees only assigned active patients
    query = db.query(Patient).filter(Patient.is_active == True)
    if user and user.role.value == "nurse":
        query = query.filter(Patient.assigned_nurse_id == user.id)
    return query.all()

def create_patient(db: Session, patient_in: PatientCreate) -> Patient:
    patient_code = generate_patient_code(db)
    db_patient = Patient(
        patient_code=patient_code,
        name=patient_in.name,
        age=patient_in.age,
        gender=patient_in.gender,
        ward=patient_in.ward,
        bed_number=patient_in.bed_number,
        diagnosis=patient_in.diagnosis,
        doctor_name=patient_in.doctor_name,
        assigned_nurse_id=patient_in.assigned_nurse_id,
        condition_status=ConditionStatus.stable,
        blood_type=patient_in.blood_type,
        allergies=patient_in.allergies,
        medications=patient_in.medications,
        emergency_contact_name=patient_in.emergency_contact_name,
        emergency_contact_phone=patient_in.emergency_contact_phone,
        is_active=True
    )
    db.add(db_patient)
    db.commit()
    db.refresh(db_patient)
    return db_patient

def update_patient(db: Session, patient: Patient, patient_in: PatientUpdate) -> Patient:
    update_data = patient_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(patient, field, value)
    db.commit()
    db.refresh(patient)
    return patient

def soft_delete_patient(db: Session, patient: Patient) -> Patient:
    patient.is_active = False
    db.commit()
    db.refresh(patient)
    return patient

def get_patients_by_ward(db: Session, ward_name: str) -> List[Patient]:
    return db.query(Patient).filter(Patient.ward == ward_name, Patient.is_active == True).all()

def get_stats_summary(db: Session) -> dict:
    total = db.query(Patient).filter(Patient.is_active == True).count()
    stable = db.query(Patient).filter(Patient.condition_status == ConditionStatus.stable, Patient.is_active == True).count()
    warning = db.query(Patient).filter(Patient.condition_status == ConditionStatus.warning, Patient.is_active == True).count()
    critical = db.query(Patient).filter(Patient.condition_status == ConditionStatus.critical, Patient.is_active == True).count()
    discharged = db.query(Patient).filter(Patient.condition_status == ConditionStatus.discharged, Patient.is_active == True).count()
    return {
        "total_patients": total,
        "stable_count": stable,
        "warning_count": warning,
        "critical_count": critical,
        "discharged_count": discharged
    }

async def create_vital_reading(
    db: Session,
    patient_id: int,
    vital_in: VitalReadingCreate,
    recorded_by: Optional[int],
    background_tasks: BackgroundTasks
) -> VitalReading:
    # Compute NEWS2
    score, urgency_flag, risk_level = calculate_news2(
        respiratory_rate=vital_in.respiratory_rate,
        spo2=vital_in.spo2,
        oxygen_delivery=vital_in.oxygen_delivery,
        bp_systolic=vital_in.bp_systolic,
        heart_rate=vital_in.heart_rate,
        consciousness_level=vital_in.consciousness_level,
        temperature=vital_in.temperature
    )

    db_reading = VitalReading(
        patient_id=patient_id,
        recorded_by=recorded_by,
        spo2=vital_in.spo2,
        heart_rate=vital_in.heart_rate,
        bp_systolic=vital_in.bp_systolic,
        bp_diastolic=vital_in.bp_diastolic,
        temperature=vital_in.temperature,
        respiratory_rate=vital_in.respiratory_rate,
        consciousness_level=vital_in.consciousness_level,
        oxygen_delivery=vital_in.oxygen_delivery,
        news2_score=score,
        manually_entered=vital_in.manually_entered,
        notes=vital_in.notes
    )
    db.add(db_reading)
    db.commit()
    db.refresh(db_reading)

    # 1. Update condition_status of patient based on news2 score
    patient = get_patient(db, patient_id)
    if patient and patient.condition_status != ConditionStatus.discharged:
        if score >= 7:
            patient.condition_status = ConditionStatus.critical
        elif score >= 5:
            patient.condition_status = ConditionStatus.warning
        else:
            patient.condition_status = ConditionStatus.stable
        db.commit()

    # 2. Redis Operations Hooks (Deferred imports to prevent circular references)
    try:
        from backend.monitor import redis_state
        from backend.monitor import risk_engine
        
        # Calculate full composite risk score and correlation matrix
        composite_risk = risk_engine.compute_composite_risk(db, patient_id, db_reading)
        
        # Update Redis patient state
        await redis_state.update_patient_vitals(patient_id, db_reading, composite_risk, score)
        await redis_state.update_risk_score(patient_id, composite_risk)

        # Trigger AI Copilot automatic alerts
        if composite_risk > 60:
            from backend.ai_copilot.batch_processor import generate_alert_for_patient
            background_tasks.add_task(generate_alert_for_patient, patient_id, db)

    except Exception as e:
        # Fail-silent if Redis is not configured or offline
        print(f"[Redis Hook Exception] {e}")

    return db_reading

def get_vitals_history(db: Session, patient_id: int, limit: int = 50) -> List[VitalReading]:
    return db.query(VitalReading).filter(VitalReading.patient_id == patient_id).order_by(VitalReading.timestamp.desc()).limit(limit).all()
