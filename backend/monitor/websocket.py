import asyncio
import json
import redis.asyncio as async_redis
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query, Depends
from sqlalchemy.orm import Session
from typing import Set, Optional

from backend.core.database import SessionLocal
from backend.core.dependencies import get_optional_user
from backend.patients.models import Patient, VitalReading, ConditionStatus
from backend.monitor import risk_engine
from backend.ai_copilot.models import Alert
from backend.core.config import settings

router = APIRouter()

# WebSocket connection manager
class ConnectionManager:
    def __init__(self):
        self.monitor_connections: Set[WebSocket] = set()
        self.alert_connections: Set[WebSocket] = set()

    async def connect_monitor(self, websocket: WebSocket):
        await websocket.accept()
        self.monitor_connections.add(websocket)

    def disconnect_monitor(self, websocket: WebSocket):
        self.monitor_connections.discard(websocket)

    async def connect_alert(self, websocket: WebSocket):
        await websocket.accept()
        self.alert_connections.add(websocket)

    def disconnect_alert(self, websocket: WebSocket):
        self.alert_connections.discard(websocket)

    async def broadcast_monitor(self, message: dict):
        dead = []
        for ws in self.monitor_connections:
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.monitor_connections.discard(ws)

    async def broadcast_alert(self, message: dict):
        dead = []
        for ws in self.alert_connections:
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.alert_connections.discard(ws)

manager = ConnectionManager()
redis_listener_task = None

def get_patient_card_state(db: Session, patient: Patient) -> dict:
    latest = db.query(VitalReading).filter(
        VitalReading.patient_id == patient.id
    ).order_by(VitalReading.timestamp.desc()).first()
    
    if not latest:
        vitals = None
        risk_score = 0.0
        news2 = 0
        minutes_to_critical = "STABLE"
        flags = []
    else:
        all_readings = db.query(VitalReading).filter(
            VitalReading.patient_id == patient.id
        ).order_by(VitalReading.timestamp.desc()).limit(20).all()
        
        _, flags = risk_engine.get_correlation_matrix_and_flags(all_readings)
        risk_score = risk_engine.compute_composite_risk(db, patient.id, latest)
        minutes_to_critical = risk_engine.get_predictive_horizon(db, patient.id, latest)
        news2 = latest.news2_score
        
        vitals = {
            "spo2": latest.spo2,
            "heart_rate": latest.heart_rate,
            "bp_systolic": latest.bp_systolic,
            "bp_diastolic": latest.bp_diastolic,
            "temperature": latest.temperature,
            "respiratory_rate": latest.respiratory_rate,
            "consciousness_level": latest.consciousness_level,
            "oxygen_delivery": latest.oxygen_delivery,
            "timestamp": latest.timestamp.isoformat()
        }

    # Unacknowledged alerts list
    alerts = db.query(Alert).filter(
        Alert.patient_id == patient.id,
        Alert.acknowledged == False
    ).order_by(Alert.created_at.desc()).limit(3).all()
    
    alert_list = [{
        "id": a.id,
        "text": a.generated_text,
        "risk_score": a.risk_score_at_generation,
        "created_at": a.created_at.isoformat()
    } for a in alerts]

    return {
        "id": patient.id,
        "patient_code": patient.patient_code,
        "name": patient.name,
        "age": patient.age,
        "gender": patient.gender,
        "ward": patient.ward,
        "bed_number": patient.bed_number,
        "doctor_name": patient.doctor_name,
        "assigned_nurse_id": patient.assigned_nurse_id,
        "condition_status": patient.condition_status.value,
        "blood_type": patient.blood_type,
        "allergies": patient.allergies,
        "medications": patient.medications,
        "emergency_contact_name": patient.emergency_contact_name,
        "emergency_contact_phone": patient.emergency_contact_phone,
        "is_active": patient.is_active,
        "vitals": vitals,
        "risk_score": round(risk_score, 1),
        "news2": news2,
        "minutes_to_critical": minutes_to_critical,
        "correlation_flags": flags,
        "alerts": alert_list
    }

# WebSocket route for the Real-time Telemetry Monitor
@router.websocket("/monitor")
async def websocket_monitor(websocket: WebSocket, token: Optional[str] = Query(None)):
    db = SessionLocal()
    try:
        user = await get_optional_user(token, db)
        if not user:
            await websocket.accept()
            await websocket.send_json({"type": "error", "message": "Unauthorized"})
            await websocket.close(code=1008)
            return

        await manager.connect_monitor(websocket)
        
        # Push initial state for all active patients immediately
        active_patients = db.query(Patient).filter(
            Patient.is_active == True,
            Patient.condition_status != ConditionStatus.discharged
        ).all()
        
        state_list = [get_patient_card_state(db, p) for p in active_patients]
        await websocket.send_json({"type": "full_state", "patients": state_list})
        
        # Keep connection open
        while True:
            # We don't expect messages from client, but we wait to catch disconnection
            await websocket.receive_text()

    except WebSocketDisconnect:
        manager.disconnect_monitor(websocket)
    except Exception as e:
        print(f"[WebSocket Monitor Exception] {e}")
        manager.disconnect_monitor(websocket)
    finally:
        db.close()

# WebSocket route for Alerts
@router.websocket("/alerts")
async def websocket_alerts(websocket: WebSocket, token: Optional[str] = Query(None)):
    db = SessionLocal()
    try:
        user = await get_optional_user(token, db)
        if not user:
            await websocket.accept()
            await websocket.send_json({"type": "error", "message": "Unauthorized"})
            await websocket.close(code=1008)
            return

        await manager.connect_alert(websocket)
        
        while True:
            await websocket.receive_text()

    except WebSocketDisconnect:
        manager.disconnect_alert(websocket)
    except Exception as e:
        print(f"[WebSocket Alerts Exception] {e}")
        manager.disconnect_alert(websocket)
    finally:
        db.close()

# Redis Pub/Sub async listener task
async def redis_pubsub_listener():
    while True:
        try:
            client = async_redis.from_url(settings.REDIS_URL, decode_responses=True)
            pubsub = client.pubsub()
            await pubsub.subscribe("vitals_updates")
            print("[Redis PubSub] Successfully subscribed to 'vitals_updates'.")
            
            async for message in pubsub.listen():
                if message["type"] == "message":
                    try:
                        payload = json.loads(message["data"])
                        event_type = payload.get("type")
                        patient_id = payload.get("patient_id")
                        
                        db = SessionLocal()
                        try:
                            if event_type == "patient_update" and patient_id:
                                patient = db.query(Patient).filter(Patient.id == patient_id).first()
                                if patient:
                                    card_state = get_patient_card_state(db, patient)
                                    await manager.broadcast_monitor({
                                        "type": "patient_update",
                                        "patient_id": patient.patient_code,
                                        "id": patient.id,
                                        "vitals": card_state["vitals"],
                                        "risk_score": card_state["risk_score"],
                                        "news2": card_state["news2"],
                                        "minutes_to_critical": card_state["minutes_to_critical"],
                                        "alerts": card_state["alerts"],
                                        "correlation_flags": card_state["correlation_flags"]
                                    })
                                    
                            elif event_type == "patient_discharged" and patient_id:
                                await manager.broadcast_monitor({
                                    "type": "patient_discharged",
                                    "patient_id": patient_id
                                })
                                
                            elif event_type == "assignment_changed" and patient_id:
                                await manager.broadcast_monitor({
                                    "type": "assignment_changed",
                                    "patient_id": patient_id,
                                    "nurse_id": payload.get("nurse_id")
                                })
                                
                            elif event_type == "new_alert":
                                alert_data = payload.get("alert")
                                # Broadcast to both monitor and alert channels
                                await manager.broadcast_monitor({
                                    "type": "new_alert",
                                    "alert": alert_data
                                })
                                await manager.broadcast_alert({
                                    "type": "new_alert",
                                    "alert": alert_data
                                })
                        finally:
                            db.close()
                            
                    except Exception as json_err:
                        print(f"[Redis PubSub JSON Parse Error] {json_err}")
        except Exception as conn_err:
            print(f"[Redis PubSub Connection Error] {conn_err}. Reconnecting in 5s...")
            await asyncio.sleep(5)

def start_redis_listener():
    global redis_listener_task
    if redis_listener_task is None:
        redis_listener_task = asyncio.create_task(redis_pubsub_listener())

def stop_redis_listener():
    global redis_listener_task
    if redis_listener_task is not None:
        redis_listener_task.cancel()
        redis_listener_task = None
