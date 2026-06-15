import asyncio
import redis
from sqlalchemy.orm import Session
from datetime import datetime, timedelta

from backend.core.database import SessionLocal
from backend.core.config import settings
from backend.ai_copilot.alert_narrator import generate_patient_alert
from backend.ai_copilot.models import Alert

# Background task handle
batch_processor_task = None

# Redis Client with quick connection check
try:
    r = redis.Redis.from_url(settings.REDIS_URL, decode_responses=True, socket_timeout=0.5)
    r.ping()
except Exception:
    r = None

async def generate_alert_for_patient(patient_id: int, db: Session):
    # Wrapper helper to trigger alert creation (e.g. on new vitals posted)
    try:
        await generate_patient_alert(patient_id, db)
    except Exception as e:
        print(f"[generate_alert_for_patient Exception] {e}")

async def scan_risk_scores_and_alert():
    if r is None:
        return
    db = SessionLocal()
    try:
        # Fetch patients with risk scores
        risk_entries = r.zrange("risk_scores", 0, -1, withscores=True)
        if not risk_entries:
            return
            
        for pat_id_str, score in risk_entries:
            try:
                patient_id = int(pat_id_str)
                if score > 60:
                    # Check if an alert was generated in the last 10 minutes
                    ten_mins_ago = datetime.utcnow() - timedelta(minutes=10)
                    exists = db.query(Alert).filter(
                        Alert.patient_id == patient_id,
                        Alert.created_at >= ten_mins_ago
                    ).first()
                    
                    if not exists:
                        # First breach - trigger alert
                        await generate_patient_alert(patient_id, db)
                    elif score >= 80:
                        # Critical breach - bypass cooldown if no alert in the last 1 minute (to avoid spamming every 5 seconds)
                        one_min_ago = datetime.utcnow() - timedelta(minutes=1)
                        recent_alert = db.query(Alert).filter(
                            Alert.patient_id == patient_id,
                            Alert.created_at >= one_min_ago
                        ).first()
                        if not recent_alert:
                            await generate_patient_alert(patient_id, db)
            except Exception as item_err:
                print(f"[Batch Scanner Item Error for Patient {pat_id_str}] {item_err}")
    except Exception as scan_err:
        print(f"[Batch Scanner Scan Error] {scan_err}")
    finally:
        db.close()

async def batch_processor_loop():
    # Wait 10s on startup to allow database seed and uvicorn startup
    await asyncio.sleep(10)
    while True:
        try:
            await scan_risk_scores_and_alert()
        except Exception as loop_err:
            print(f"[Batch Processor Loop Error] {loop_err}")
        await asyncio.sleep(60)

def start_batch_processor():
    global batch_processor_task
    if batch_processor_task is None:
        batch_processor_task = asyncio.create_task(batch_processor_loop())
        print("[Batch Processor] Background scan task started.")

def stop_batch_processor():
    global batch_processor_task
    if batch_processor_task is not None:
        batch_processor_task.cancel()
        batch_processor_task = None
        print("[Batch Processor] Background scan task stopped.")
