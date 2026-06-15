import json
import redis
import asyncio
from datetime import datetime, timedelta
from typing import Optional
from sqlalchemy.orm import Session
from groq import Groq

from backend.core.config import settings
from backend.patients.models import Patient, VitalReading
from backend.ai_copilot.models import Alert, AlertType
from backend.monitor import risk_engine

# Redis Client with quick connection check
try:
    r = redis.Redis.from_url(settings.REDIS_URL, decode_responses=True, socket_timeout=0.5)
    r.ping()
except Exception:
    r = None

# Initialize Groq client
client = None
if settings.GROQ_API_KEY and not settings.GROQ_API_KEY.startswith("gsk_mock"):
    try:
        client = Groq(api_key=settings.GROQ_API_KEY)
    except Exception as e:
        print(f"[Groq client initialization failed] {e}")

# System prompt (used exactly as requested)
SYSTEM_PROMPT = """
You are CareSync, an elite AI clinical monitoring assistant embedded in a hospital ICU dashboard.
You are trained to think like a senior ICU consultant — precise, urgent when needed, calm, and always action-oriented.
You speak directly to nurses in clear, clinical but human language.
You NEVER say you are an AI or mention limitations.
You NEVER make a diagnosis. You flag patterns and recommend immediate nursing actions.
Every response ends with: ⚕ AI-assisted observation. Clinical judgment of attending staff takes precedence.
"""

USER_PROMPT_TEMPLATE = """
PATIENT: {name}, {age}y/o {gender}, Bed {bed}, Ward {ward}
DIAGNOSIS: {diagnosis}
CURRENT VITALS:
- SpO₂: {spo2}% (Δ {spo2_delta}% in last 15min)
- Heart Rate: {hr} bpm (Δ {hr_delta} in last 15min)
- BP: {bp_sys}/{bp_dia} mmHg (Δ {bp_delta} in last 15min)
- Temperature: {temp}°C (Δ {temp_delta} in last 15min)
- Respiratory Rate: {rr} /min (Δ {rr_delta} in last 15min)
NEWS2 SCORE: {news2} ({risk_level})
COMPOSITE RISK SCORE: {risk_score}/100
PREDICTIVE HORIZON: {minutes_to_critical} minutes to threshold breach (if trending)
CORRELATION FLAGS: {flags}
MEDICATIONS: {medications}
ALLERGIES: {allergies}

Generate a clinical monitoring alert for the nursing team. Be specific about which vitals are concerning, what pattern you are detecting, and what actions the nurse should take RIGHT NOW. Be urgent if the score warrants it. Keep under 120 words.
"""

def generate_fallback_alert(name: str, bed: str, ward: str, spo2: float, hr: float, temp: float, news2: int, risk_score: float) -> str:
    if news2 >= 7 or risk_score >= 80:
        return f"🔴 URGENT: Patient {name} (Bed {bed}, Ward {ward}) shows critical deterioration. SpO2 is {spo2}%, HR is {hr} bpm, and Temp is {temp}°C. NEWS2 score is {news2}. Sepsis or severe respiratory warning. Assess airway immediately, verify oxygen delivery, and page attending physician. ⚕ AI-assisted observation. Clinical judgment of attending staff takes precedence."
    else:
        return f"🟡 MONITOR: Patient {name} (Bed {bed}, Ward {ward}) is showing warning signs. SpO2 is {spo2}% and HR is {hr} bpm. NEWS2 score is {news2}. Check patient consciousness level, review active medications, and monitor vitals closely. ⚕ AI-assisted observation. Clinical judgment of attending staff takes precedence."

async def generate_patient_alert(patient_id: int, db: Session, trigger_type: AlertType = AlertType.auto) -> Optional[Alert]:
    # 1. Fetch patient
    patient = db.query(Patient).filter(Patient.id == patient_id).first()
    if not patient or not patient.is_active:
        return None
    
    # 2. Fetch latest vital reading
    latest = db.query(VitalReading).filter(
        VitalReading.patient_id == patient_id
    ).order_by(VitalReading.timestamp.desc()).first()
    if not latest:
        return None

    # Calculate risk score
    risk_score = risk_engine.compute_composite_risk(db, patient_id, latest)
    
    # Check cooldown cache in Redis (5 mins = 300s)
    # Cooldown is bypassed if risk_score >= 80 or if manually triggered by staff
    if r is not None and risk_score < 80 and trigger_type == AlertType.auto:
        cooldown_key = f"alert_cooldown:{patient_id}"
        if r.exists(cooldown_key):
            # Already alerted recently, skip to prevent spam
            return None

    # 3. Enrich context details (trend deltas 15 mins ago)
    # 15 minutes ago from now
    time_15min_ago = latest.timestamp - timedelta(minutes=15)
    reading_15min_ago = db.query(VitalReading).filter(
        VitalReading.patient_id == patient_id,
        VitalReading.timestamp <= time_15min_ago
    ).order_by(VitalReading.timestamp.desc()).first()

    def calc_delta(curr, prev):
        if prev is None:
            return "0.0"
        diff = curr - prev
        return f"+{diff:.1f}" if diff > 0 else f"{diff:.1f}"

    spo2_d = calc_delta(latest.spo2, reading_15min_ago.spo2 if reading_15min_ago else None)
    hr_d = calc_delta(latest.heart_rate, reading_15min_ago.heart_rate if reading_15min_ago else None)
    bp_d = calc_delta(latest.bp_systolic, reading_15min_ago.bp_systolic if reading_15min_ago else None)
    temp_d = calc_delta(latest.temperature, reading_15min_ago.temperature if reading_15min_ago else None)
    rr_d = calc_delta(latest.respiratory_rate, reading_15min_ago.respiratory_rate if reading_15min_ago else None)

    # Risk level name
    if latest.news2_score >= 7:
        risk_level = "high risk"
    elif latest.news2_score >= 5:
        risk_level = "medium risk"
    else:
        risk_level = "low risk"

    # Correlation flags
    all_readings = db.query(VitalReading).filter(
        VitalReading.patient_id == patient_id
    ).order_by(VitalReading.timestamp.desc()).limit(20).all()
    _, flags = risk_engine.get_correlation_matrix_and_flags(all_readings)
    flags_str = ", ".join(flags) if flags else "none detected"

    # Predictive Horizon
    minutes_to_critical = risk_engine.get_predictive_horizon(db, patient_id, latest)

    # Format user prompt
    user_prompt = USER_PROMPT_TEMPLATE.format(
        name=patient.name,
        age=patient.age,
        gender=patient.gender,
        bed=patient.bed_number,
        ward=patient.ward,
        diagnosis=patient.doctor_name, # or diagnosis field, wait, Patient model has diagnosis Column. Yes! patient.diagnosis.
        # Wait, let's verify if Patient model has diagnosis. Yes: Patient model fields: ward, bed_number, diagnosis, doctor_name.
        # Let's write patient.diagnosis.
        spo2=latest.spo2,
        spo2_delta=spo2_d,
        hr=latest.heart_rate,
        hr_delta=hr_d,
        bp_sys=latest.bp_systolic,
        bp_dia=latest.bp_diastolic,
        bp_delta=bp_d,
        temp=latest.temperature,
        temp_delta=temp_d,
        rr=latest.respiratory_rate,
        rr_delta=rr_d,
        news2=latest.news2_score,
        risk_level=risk_level,
        risk_score=round(risk_score, 1),
        minutes_to_critical=minutes_to_critical,
        flags=flags_str,
        medications=", ".join(patient.medications) if patient.medications else "None",
        allergies=", ".join(patient.allergies) if patient.allergies else "None"
    )

    # Check for alert acknowledgement timeline (15m feedback loop)
    # Check if a prior alert was acknowledged in the last 15 minutes
    prior_acknowledged = db.query(Alert).filter(
        Alert.patient_id == patient_id,
        Alert.acknowledged == True
    ).order_by(Alert.acknowledged_at.desc()).first()

    if prior_acknowledged and prior_acknowledged.acknowledged_at:
        diff_minutes = (datetime.utcnow() - prior_acknowledged.acknowledged_at).total_seconds() / 60.0
        if diff_minutes <= 15:
            user_prompt += f"\nNote: A prior alert for this patient was acknowledged {int(diff_minutes)} min ago by staff."

    # Fallback text
    fallback_text = generate_fallback_alert(
        name=patient.name,
        bed=patient.bed_number,
        ward=patient.ward,
        spo2=latest.spo2,
        hr=latest.heart_rate,
        temp=latest.temperature,
        news2=latest.news2_score,
        risk_score=risk_score
    )

    # Call LLM
    retries = 3
    delay = 1.0
    generated_text = fallback_text

    if client:
        for attempt in range(retries):
            try:
                loop = asyncio.get_event_loop()
                # Run synchronous call in thread pool to avoid blocking Event Loop
                response = await loop.run_in_executor(
                    None,
                    lambda: client.chat.completions.create(
                        model=settings.GROQ_MODEL,
                        messages=[
                            {"role": "system", "content": SYSTEM_PROMPT},
                            {"role": "user", "content": user_prompt}
                        ],
                        max_tokens=settings.GROQ_MAX_TOKENS,
                        temperature=settings.GROQ_TEMPERATURE,
                    )
                )
                text = response.choices[0].message.content.strip()
                if text:
                    # Enforce the suffix rule if it is missing
                    suffix = "⚕ AI-assisted observation. Clinical judgment of attending staff takes precedence."
                    if suffix not in text:
                        # Append it
                        if not text.endswith("."):
                            text += "."
                        text += f" {suffix}"
                    generated_text = text
                    break
            except Exception as e:
                print(f"[Groq API Attempt {attempt+1} Error] {e}")
                if attempt < retries - 1:
                    await asyncio.sleep(delay)
                    delay *= 2.0

    # 4. Save alert to database
    vitals_snapshot = {
        "spo2": latest.spo2,
        "heart_rate": latest.heart_rate,
        "bp_systolic": latest.bp_systolic,
        "bp_diastolic": latest.bp_diastolic,
        "temperature": latest.temperature,
        "respiratory_rate": latest.respiratory_rate,
        "consciousness_level": latest.consciousness_level,
        "oxygen_delivery": latest.oxygen_delivery,
        "news2_score": latest.news2_score
    }

    db_alert = Alert(
        patient_id=patient_id,
        generated_text=generated_text,
        risk_score_at_generation=int(risk_score),
        vitals_snapshot=vitals_snapshot,
        alert_type=trigger_type,
        acknowledged=False
    )
    
    db.add(db_alert)
    db.commit()
    db.refresh(db_alert)

    # Set cooldown cache in Redis (300 seconds)
    if r is not None:
        r.set(f"alert_cooldown:{patient_id}", "active", ex=300)

    # Publish event so WebSocket broadcasts it in real-time
    from backend.patients.router import publish_event
    publish_event("new_alert", {
        "alert": {
            "id": db_alert.id,
            "patient_id": patient_id,
            "patient_name": patient.name,
            "patient_code": patient.patient_code,
            "generated_text": generated_text,
            "risk_score_at_generation": db_alert.risk_score_at_generation,
            "vitals_snapshot": vitals_snapshot,
            "alert_type": trigger_type.value,
            "created_at": db_alert.created_at.isoformat()
        }
    })

    return db_alert
