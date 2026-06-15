import json
import redis
from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks, Request
from sqlalchemy.orm import Session
from typing import List

from backend.core.database import get_db
from backend.core.config import settings
from backend.core.dependencies import get_current_user, require_role
from backend.auth.models import User, UserRole
from backend.patients.schemas import (
    PatientCreate, PatientUpdate, PatientResponse,
    VitalReadingCreate, VitalReadingResponse, PatientStatsSummary
)
from backend.patients import service as patient_service
from backend.patients.models import ConditionStatus, Patient

router = APIRouter()

# Redis Client
try:
    redis_client = redis.Redis.from_url(settings.REDIS_URL, decode_responses=True, socket_timeout=0.5)
    redis_client.ping()
except Exception:
    redis_client = None

def publish_event(event_type: str, data: dict):
    if not redis_client:
        return
    try:
        message = {"type": event_type, **data}
        redis_client.publish("vitals_updates", json.dumps(message))
    except redis.RedisError:
        pass

@router.post("/", response_model=PatientResponse)
def create_new_patient(
    patient_in: PatientCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin"))
):
    # Check bed availability first
    existing_bed = db.query(Patient).filter(
        Patient.ward == patient_in.ward,
        Patient.bed_number == patient_in.bed_number,
        Patient.is_active == True,
        Patient.condition_status != ConditionStatus.discharged
    ).first()
    if existing_bed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Bed {patient_in.bed_number} in Ward {patient_in.ward} is already occupied."
        )
    return patient_service.create_patient(db, patient_in)

@router.get("/", response_model=List[PatientResponse])
def read_patients(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return patient_service.get_active_patients(db, current_user)

@router.get("/stats/summary", response_model=PatientStatsSummary)
def read_stats_summary(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return patient_service.get_stats_summary(db)

@router.get("/ward/{ward_name}", response_model=List[PatientResponse])
def read_patients_by_ward(
    ward_name: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return patient_service.get_patients_by_ward(db, ward_name)

@router.get("/check-bed")
def check_bed(
    ward: str,
    bed: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    exists = db.query(Patient).filter(
        Patient.ward == ward,
        Patient.bed_number == bed,
        Patient.is_active == True,
        Patient.condition_status != ConditionStatus.discharged
    ).first()
    return {"available": exists is None}

@router.get("/{id}", response_model=PatientResponse)
def read_patient_detail(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    patient = patient_service.get_patient(db, id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    
    # Nurses can only view assigned patients
    if current_user.role.value == "nurse" and patient.assigned_nurse_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied. Patient not assigned to you.")
    
    return patient

@router.patch("/{id}", response_model=PatientResponse)
def update_patient_detail(
    id: int,
    patient_in: PatientUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    patient = patient_service.get_patient(db, id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    
    # Admin can update anyone, nurse can only update assigned patient
    if current_user.role.value == "nurse" and patient.assigned_nurse_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied. Patient not assigned to you.")
    
    # If bed/ward is changed, check availability
    if patient_in.ward or patient_in.bed_number:
        target_ward = patient_in.ward if patient_in.ward else patient.ward
        target_bed = patient_in.bed_number if patient_in.bed_number else patient.bed_number
        if target_ward != patient.ward or target_bed != patient.bed_number:
            existing_bed = db.query(Patient).filter(
                Patient.ward == target_ward,
                Patient.bed_number == target_bed,
                Patient.is_active == True,
                Patient.condition_status != ConditionStatus.discharged,
                Patient.id != id
            ).first()
            if existing_bed:
                raise HTTPException(
                    status_code=400,
                    detail=f"Bed {target_bed} in Ward {target_ward} is occupied."
                )

    old_status = patient.condition_status
    updated_patient = patient_service.update_patient(db, patient, patient_in)
    
    # If discharged: remove from Redis and publish event
    if patient_in.condition_status == ConditionStatus.discharged and old_status != ConditionStatus.discharged:
        try:
            from backend.monitor import redis_state
            # Clean up active state in Redis
            import asyncio
            # Since router is synchronous, run Redis async actions in an event loop
            try:
                loop = asyncio.get_event_loop()
            except RuntimeError:
                loop = asyncio.new_event_loop()
                asyncio.set_event_loop(loop)
                
            if loop.is_running():
                asyncio.ensure_future(redis_state.remove_active_patient(id))
            else:
                loop.run_until_complete(redis_state.remove_active_patient(id))
        except Exception as e:
            print(f"[Redis Discharge Hook Exception] {e}")
            
        publish_event("patient_discharged", {"patient_id": id})
        
    return updated_patient

@router.delete("/{id}", response_model=PatientResponse)
def delete_patient_record(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin"))
):
    patient = patient_service.get_patient(db, id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    
    deleted_patient = patient_service.soft_delete_patient(db, patient)
    
    # Remove from active Redis tracking
    try:
        from backend.monitor import redis_state
        import asyncio
        try:
            loop = asyncio.get_event_loop()
        except RuntimeError:
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)
            
        if loop.is_running():
            asyncio.ensure_future(redis_state.remove_active_patient(id))
        else:
            loop.run_until_complete(redis_state.remove_active_patient(id))
    except Exception as e:
        print(f"[Redis SoftDelete Exception] {e}")

    publish_event("patient_discharged", {"patient_id": id})
    return deleted_patient

@router.patch("/{id}/assign", response_model=PatientResponse)
def assign_nurse(
    id: int,
    nurse_in: PatientUpdate, # We can reuse assigned_nurse_id field
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin"))
):
    patient = patient_service.get_patient(db, id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    
    if nurse_in.assigned_nurse_id is not None:
        nurse = db.query(User).filter(User.id == nurse_in.assigned_nurse_id).first()
        if not nurse or nurse.role.value != "nurse":
            raise HTTPException(status_code=400, detail="Assigned user must be a nurse")

    updated_patient = patient_service.update_patient(db, patient, nurse_in)
    
    publish_event("assignment_changed", {
        "patient_id": id,
        "nurse_id": nurse_in.assigned_nurse_id
    })
    
    return updated_patient

@router.get("/{id}/vitals", response_model=List[VitalReadingResponse])
def read_vitals_history(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    patient = patient_service.get_patient(db, id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    
    # Nurses can only view assigned patients
    if current_user.role.value == "nurse" and patient.assigned_nurse_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied. Patient not assigned to you.")
        
    return patient_service.get_vitals_history(db, id)

@router.post("/{id}/vitals", response_model=VitalReadingResponse)
async def add_vitals(
    id: int,
    vital_in: VitalReadingCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user) # Nurse action
):
    patient = patient_service.get_patient(db, id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    
    # Nurses can only record vitals for their assigned patients
    if current_user.role.value == "nurse" and patient.assigned_nurse_id != current_user.id:
        raise HTTPException(status_code=403, detail="Access denied. Patient not assigned to you.")
        
    reading = await patient_service.create_vital_reading(
        db=db,
        patient_id=id,
        vital_in=vital_in,
        recorded_by=current_user.id,
        background_tasks=background_tasks
    )

    # Publish vitals update event
    publish_event("patient_update", {
        "patient_id": id,
        "vitals": {
            "spo2": reading.spo2,
            "heart_rate": reading.heart_rate,
            "bp_systolic": reading.bp_systolic,
            "bp_diastolic": reading.bp_diastolic,
            "temperature": reading.temperature,
            "respiratory_rate": reading.respiratory_rate,
            "consciousness_level": reading.consciousness_level,
            "oxygen_delivery": reading.oxygen_delivery,
            "news2_score": reading.news2_score
        }
    })
    
    return reading
