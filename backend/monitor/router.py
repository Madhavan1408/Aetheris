from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from datetime import datetime
from typing import List, Dict, Any

from backend.core.database import get_db
from backend.core.dependencies import get_current_user
from backend.auth.models import User
from backend.patients.models import Patient, VitalReading, ConditionStatus
from backend.monitor import risk_engine, redis_state
from backend.ai_copilot.models import Alert

router = APIRouter()

@router.get("/patients")
def get_monitor_patients(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    from backend.monitor.websocket import get_patient_card_state
    active_patients = db.query(Patient).filter(
        Patient.is_active == True,
        Patient.condition_status != ConditionStatus.discharged
    ).all()
    return [get_patient_card_state(db, p) for p in active_patients]

@router.get("/patient/{id}/history")
def get_patient_history(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Retrieve ascending history for charts
    readings = db.query(VitalReading).filter(
        VitalReading.patient_id == id
    ).order_by(VitalReading.timestamp.asc()).all()
    
    return {
        "timestamps": [r.timestamp.isoformat() for r in readings],
        "spo2": [r.spo2 for r in readings],
        "heart_rate": [r.heart_rate for r in readings],
        "bp_systolic": [r.bp_systolic for r in readings],
        "bp_diastolic": [r.bp_diastolic for r in readings],
        "temperature": [r.temperature for r in readings],
        "respiratory_rate": [r.respiratory_rate for r in readings],
        "news2_score": [r.news2_score for r in readings],
    }

@router.get("/patient/{id}/correlation")
def get_patient_correlation(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    readings = db.query(VitalReading).filter(
        VitalReading.patient_id == id
    ).order_by(VitalReading.timestamp.desc()).limit(20).all()
    
    matrix, flags = risk_engine.get_correlation_matrix_and_flags(readings)
    return {
        "matrix": matrix,
        "flags": flags,
        "vitals_order": ["spo2", "heart_rate", "bp_systolic", "temperature", "respiratory_rate"]
    }

@router.get("/alerts/active")
def get_active_alerts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    alerts = db.query(Alert).filter(Alert.acknowledged == False).order_by(Alert.created_at.desc()).all()
    result = []
    for a in alerts:
        patient = db.query(Patient).filter(Patient.id == a.patient_id).first()
        result.append({
            "id": a.id,
            "patient_id": a.patient_id,
            "patient_name": patient.name if patient else "Unknown",
            "patient_code": patient.patient_code if patient else "",
            "generated_text": a.generated_text,
            "risk_score_at_generation": a.risk_score_at_generation,
            "vitals_snapshot": a.vitals_snapshot,
            "alert_type": a.alert_type,
            "created_at": a.created_at.isoformat()
        })
    return result

@router.post("/alerts/{id}/acknowledge")
def acknowledge_alert(
    id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    alert = db.query(Alert).filter(Alert.id == id).first()
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
    
    alert.acknowledged = True
    alert.acknowledged_by = current_user.id
    alert.acknowledged_at = datetime.utcnow()
    db.commit()
    db.refresh(alert)
    
    # Broadcast alert acknowledgment event
    from backend.patients.router import publish_event
    publish_event("alert_acknowledged", {
        "alert_id": id,
        "acknowledged_by": current_user.username,
        "acknowledged_at": alert.acknowledged_at.isoformat()
    })
    
    return {"status": "success", "alert_id": id}
