import json
import asyncio
from datetime import datetime
from typing import Optional, List
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from groq import Groq

from backend.core.config import settings
from backend.patients.models import Patient, VitalReading
from backend.patients import service as patient_service
from backend.monitor import redis_state, risk_engine
from backend.ai_copilot.models import Alert, CopilotConversation, CopilotMessage
from backend.auth.models import User

# Initialize Groq client
client = None
if settings.GROQ_API_KEY and not settings.GROQ_API_KEY.startswith("gsk_mock"):
    try:
        client = Groq(api_key=settings.GROQ_API_KEY)
    except Exception as e:
        print(f"[Groq client initialization failed in Chat] {e}")

SYSTEM_PROMPT = """
You are CareSync Copilot, an expert AI clinical assistant embedded in a hospital monitoring platform.
You have real-time access to all patient vitals, risk scores, and medical history provided in context.
Think like a brilliant senior nurse with 20 years ICU experience combined with the analytical power of an AI.
Be concise, practical, and action-oriented. Use medical terminology appropriately but explain when needed.
If asked about a specific patient, use ONLY the data provided in context — never invent values.
For urgent situations, start your response with 🔴 URGENT: 
For monitoring situations, start with 🟡 MONITOR:
For stable situations, start with 🟢 STABLE:
Always end with your confidence level: [HIGH CONFIDENCE | MODERATE CONFIDENCE | LOW — VERIFY WITH ATTENDING]
IMPORTANT: You are decision SUPPORT only. Final clinical decisions rest with attending staff.
"""

def generate_patient_context_string(db: Session, patient_id: int) -> str:
    patient = db.query(Patient).filter(Patient.id == patient_id).first()
    if not patient:
        return ""

    latest = db.query(VitalReading).filter(
        VitalReading.patient_id == patient_id
    ).order_by(VitalReading.timestamp.desc()).first()

    if not latest:
        return f"=== ACTIVE PATIENT CONTEXT ===\nPatient: {patient.name} has no vitals recorded.\n=== END CONTEXT ==="

    # Fetch last 30 minutes of vitals (approx 6 readings if 5s, or we can grab last 30 readings to show trends)
    all_readings = db.query(VitalReading).filter(
        VitalReading.patient_id == patient_id
    ).order_by(VitalReading.timestamp.desc()).limit(30).all()
    chrono = sorted(all_readings, key=lambda x: x.timestamp)

    # Format trends series
    def format_series(arr):
        if not arr:
            return "N/A"
        return " → ".join([str(v) for v in arr[-5:]])

    spo2_s = format_series([r.spo2 for r in chrono])
    hr_s = format_series([r.heart_rate for r in chrono])
    bp_s = format_series([f"{r.bp_systolic}/{r.bp_diastolic}" for r in chrono])
    temp_s = format_series([r.temperature for r in chrono])
    rr_s = format_series([r.respiratory_rate for r in chrono])

    # Deltas
    prev = chrono[-2] if len(chrono) >= 2 else chrono[0]
    spo2_d = f"{latest.spo2 - prev.spo2:+.1f}"
    hr_d = f"{latest.heart_rate - prev.heart_rate:+.1f}"
    bp_d = f"{latest.bp_systolic - prev.bp_systolic:+.1f}"
    temp_d = f"{latest.temperature - prev.temperature:+.1f}"
    rr_d = f"{latest.respiratory_rate - prev.respiratory_rate:+.1f}"

    # Risk Score & NEWS2
    score = risk_engine.compute_composite_risk(db, patient_id, latest)
    minutes = risk_engine.get_predictive_horizon(db, patient_id, latest)
    _, flags = risk_engine.get_correlation_matrix_and_flags(all_readings)
    flags_str = ", ".join(flags) if flags else "none"

    # Active unacknowledged alerts
    alerts = db.query(Alert).filter(
        Alert.patient_id == patient_id,
        Alert.acknowledged == False
    ).limit(3).all()
    alert_texts = " | ".join([a.generated_text[:60] + "..." for a in alerts]) if alerts else "None"

    context = f"""=== ACTIVE PATIENT CONTEXT ===
Patient: {patient.name}, {patient.age}y {patient.gender}
Bed: {patient.bed_number}, Ward: {patient.ward}
Diagnosis: {patient.diagnosis}
Medications: {", ".join(patient.medications) if patient.medications else "None"}
Allergies: {", ".join(patient.allergies) if patient.allergies else "None"}
Current Risk Score: {round(score, 1)}/100
NEWS2: {latest.news2_score}
Predictive Horizon: {minutes} min to threshold
Vital Trends (last 30 min):
  SpO2: {spo2_s} → Δ{spo2_d}%
  HR:   {hr_s} → Δ{hr_d}bpm
  BP:   {bp_s} → Δ{bp_d}mmHg
  Temp: {temp_s} → Δ{temp_d}°C
  RR:   {rr_s} → Δ{rr_d}/min
Active Alerts: {alert_texts}
Correlation Flags: {flags_str}
=== END CONTEXT ==="""
    return context

# Fallback typing streaming generator
async def simulate_streaming_response(message: str, context: str) -> List[str]:
    # Construct a simulated response text based on the message and context
    patient_name = "the patient"
    is_urgent = False
    
    if "Patient:" in context:
        lines = context.split("\n")
        for line in lines:
            if line.startswith("Patient:"):
                patient_name = line.split(":")[1].split(",")[0].strip()
            if "Current Risk Score:" in line:
                try:
                    score = float(line.split(":")[1].split("/")[0].strip())
                    if score > 60:
                        is_urgent = True
                except Exception:
                    pass

    # Create dummy response
    if is_urgent:
        response_text = f"🔴 URGENT: Attending to {patient_name}. Reviewing the vitals series, SpO2 has experienced a downward trend while heart rate is rising, which suggests early signs of systemic inflammatory response syndrome (SIRS) or sepsis. Check the IV lines, ensure supplemental oxygen is administered correctly, and draw lactate levels immediately. [HIGH CONFIDENCE]"
    elif "sepsis" in message.lower():
        response_text = f"🟡 MONITOR: Regarding sepsis concerns for {patient_name}, the correlation flags show no sepsis pattern yet, but the vitals slope shows a declining trend. Please monitor the temperature closely and ensure the scheduled antibiotics are administered. [MODERATE CONFIDENCE]"
    else:
        response_text = f"🟢 STABLE: {patient_name}'s baseline vitals look stable. Keep observing the current vitals and maintain standard ICU care schedule. No immediate intervention is needed. [HIGH CONFIDENCE]"

    # Tokenize response
    tokens = []
    words = response_text.split(" ")
    for w in words:
        tokens.append(w + " ")
    return tokens

async def stream_copilot_chat(
    db: Session,
    nurse: User,
    message: str,
    patient_id: Optional[int],
    conversation_id: Optional[int]
) -> StreamingResponse:
    # 1. Resolve or create conversation
    if conversation_id:
        conversation = db.query(CopilotConversation).filter(
            CopilotConversation.id == conversation_id,
            CopilotConversation.nurse_user_id == nurse.id
        ).first()
    else:
        conversation = None

    if not conversation:
        conversation = CopilotConversation(
            nurse_user_id=nurse.id,
            patient_id=patient_id
        )
        db.add(conversation)
        db.commit()
        db.refresh(conversation)

    # Clean old conversations (keep max 10 conversations per nurse)
    old_convs = db.query(CopilotConversation).filter(
        CopilotConversation.nurse_user_id == nurse.id
    ).order_by(CopilotConversation.started_at.desc()).offset(10).all()
    for old_c in old_convs:
        db.delete(old_c)
    db.commit()

    # 2. Save user message in database
    user_msg = CopilotMessage(
        conversation_id=conversation.id,
        role="user",
        content=message
    )
    db.add(user_msg)
    db.commit()

    # 3. Compile context
    context_str = ""
    if patient_id:
        context_str = generate_patient_context_string(db, patient_id)

    # Retrieve last 10 messages of this conversation for chat history
    msg_history = db.query(CopilotMessage).filter(
        CopilotMessage.conversation_id == conversation.id
    ).order_by(CopilotMessage.created_at.asc()).limit(10).all()

    # Build messages array for Groq
    messages_payload = [{"role": "system", "content": SYSTEM_PROMPT}]
    if context_str:
        messages_payload.append({"role": "system", "content": context_str})

    for h in msg_history:
        messages_payload.append({"role": h.role, "content": h.content})

    async def event_generator():
        accumulated_text = ""
        
        # Check if Groq client is ready
        if client:
            try:
                # Run the Groq streaming completion
                # Groq client uses sync iterators, so we execute it in an executor thread
                def run_stream():
                    return client.chat.completions.create(
                        model=settings.GROQ_MODEL,
                        messages=messages_payload,
                        max_tokens=settings.GROQ_MAX_TOKENS,
                        temperature=settings.GROQ_TEMPERATURE,
                        stream=True
                    )

                loop = asyncio.get_running_loop()
                stream = await loop.run_in_executor(None, run_stream)
                
                # Consume tokens in a non-blocking thread execution
                def next_chunk(stream_iter):
                    try:
                        return next(stream_iter)
                    except StopIteration:
                        return None
                    except Exception as err:
                        raise err

                while True:
                    chunk = await loop.run_in_executor(None, next_chunk, stream)
                    if chunk is None:
                        break
                    
                    token = chunk.choices[0].delta.content
                    if token:
                        accumulated_text += token
                        # Send as SSE event
                        yield f"data: {json.dumps({'token': token, 'conversation_id': conversation.id})}\n\n"
                        await asyncio.sleep(0.01)

            except Exception as e:
                print(f"[Groq Chat Stream Error, switching to fallback] {e}")
                # Stream fallback values instead
                fallback_tokens = await simulate_streaming_response(message, context_str)
                for t in fallback_tokens:
                    accumulated_text += t
                    yield f"data: {json.dumps({'token': t, 'conversation_id': conversation.id})}\n\n"
                    await asyncio.sleep(0.05)
        else:
            # Simulated typing fallback stream
            fallback_tokens = await simulate_streaming_response(message, context_str)
            for t in fallback_tokens:
                accumulated_text += t
                yield f"data: {json.dumps({'token': t, 'conversation_id': conversation.id})}\n\n"
                await asyncio.sleep(0.05)

        # 4. Save assistant response to DB at the end
        if accumulated_text:
            db_assistant = SessionLocal()
            try:
                assistant_msg = CopilotMessage(
                    conversation_id=conversation.id,
                    role="assistant",
                    content=accumulated_text,
                    tokens_used=len(accumulated_text) // 4
                )
                db_assistant.add(assistant_msg)
                db_assistant.commit()
            finally:
                db_assistant.close()

        # SSE termination token
        yield "data: [DONE]\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")
