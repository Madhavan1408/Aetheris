import json
import redis
from typing import Optional, List
from backend.core.config import settings

# Redis Client with quick connection check
try:
    r = redis.Redis.from_url(settings.REDIS_URL, decode_responses=True, socket_timeout=0.5)
    r.ping()
except Exception:
    r = None

async def update_patient_vitals(patient_id: int, vital_reading, risk_score: float, news2: int):
    if r is None:
        return
    try:
        key = f"patient:{patient_id}:latest_vitals"
        vital_data = {
            "spo2": vital_reading.spo2,
            "heart_rate": vital_reading.heart_rate,
            "bp_systolic": vital_reading.bp_systolic,
            "bp_diastolic": vital_reading.bp_diastolic,
            "temperature": vital_reading.temperature,
            "respiratory_rate": vital_reading.respiratory_rate,
            "consciousness_level": vital_reading.consciousness_level,
            "oxygen_delivery": getattr(vital_reading, "oxygen_delivery", False),
            "news2_score": news2,
            "risk_score": risk_score,
            "timestamp": vital_reading.timestamp.isoformat() if hasattr(vital_reading.timestamp, "isoformat") else str(vital_reading.timestamp)
        }
        r.set(key, json.dumps(vital_data), ex=60) # use 60s TTL for safety margin
        r.sadd("active_patients", str(patient_id))
    except redis.RedisError as e:
        print(f"[Redis update_patient_vitals Error] {e}")

async def update_risk_score(patient_id: int, risk_score: float):
    if r is None:
        return
    try:
        r.zadd("risk_scores", {str(patient_id): risk_score})
    except redis.RedisError as e:
        print(f"[Redis update_risk_score Error] {e}")

async def get_latest_vitals(patient_id: int) -> Optional[dict]:
    if r is None:
        return None
    try:
        data = r.get(f"patient:{patient_id}:latest_vitals")
        if data:
            return json.loads(data)
    except redis.RedisError:
        pass
    return None

async def remove_active_patient(patient_id: int):
    if r is None:
        return
    try:
        r.srem("active_patients", str(patient_id))
        r.zrem("risk_scores", str(patient_id))
        r.delete(f"patient:{patient_id}:latest_vitals")
        r.delete(f"patient:{patient_id}:scenario")
    except redis.RedisError:
        pass

async def get_active_patient_ids() -> List[int]:
    if r is None:
        return []
    try:
        members = r.smembers("active_patients")
        return [int(m) for m in members]
    except redis.RedisError:
        return []

async def set_scenario_state(patient_id: int, scenario: str):
    if r is None:
        return
    try:
        r.set(f"patient:{patient_id}:scenario", scenario)
    except redis.RedisError:
        pass

async def get_scenario_state(patient_id: int) -> str:
    if r is None:
        return "stable_recovery"
    try:
        val = r.get(f"patient:{patient_id}:scenario")
        return val if val else "stable_recovery"
    except redis.RedisError:
        return "stable_recovery"
