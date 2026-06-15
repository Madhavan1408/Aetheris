import asyncio
import random
from datetime import datetime
from sqlalchemy.orm import Session

from backend.core.database import SessionLocal
from backend.patients.models import Patient, VitalReading, ConditionStatus
from backend.patients.schemas import VitalReadingCreate
from backend.patients import service as patient_service
from backend.monitor import redis_state

# Active simulation task handle
simulation_task = None

# Deterioration scenarios list
SCENARIOS = ["stable_recovery", "sepsis", "cardiac", "respiratory"]

async def simulate_patient_step(db: Session, patient: Patient):
    # Get latest vital reading from SQLite (automatically handles nurse manual entries as new baselines)
    latest = db.query(VitalReading).filter(
        VitalReading.patient_id == patient.id
    ).order_by(VitalReading.timestamp.desc()).first()
    
    if not latest:
        # Default healthy baseline
        base_spo2 = 98.0
        base_hr = 75.0
        base_bp_sys = 120.0
        base_bp_dia = 80.0
        base_temp = 36.8
        base_rr = 15.0
        base_avpu = "A"
        base_o2 = False
    else:
        base_spo2 = latest.spo2
        base_hr = latest.heart_rate
        base_bp_sys = latest.bp_systolic
        base_bp_dia = latest.bp_diastolic
        base_temp = latest.temperature
        base_rr = latest.respiratory_rate
        base_avpu = latest.consciousness_level
        base_o2 = latest.oxygen_delivery

    # Get scenario from Redis
    scenario = await redis_state.get_scenario_state(patient.id)
    
    # 1. Base Gaussian Noise
    spo2 = base_spo2 + random.gauss(0, 0.4)
    hr = base_hr + random.gauss(0, 1.2)
    bp_sys = base_bp_sys + random.gauss(0, 2.0)
    bp_dia = base_bp_dia + random.gauss(0, 1.2)
    temp = base_temp + random.gauss(0, 0.04)
    rr = base_rr + random.gauss(0, 0.4)
    avpu = base_avpu
    o2 = base_o2

    # 2. Scenario Detour Arcs
    if scenario == "sepsis":
        spo2 -= 0.6
        hr += 2.5
        bp_sys -= 2.0
        bp_dia -= 1.0
        temp += 0.08
        rr += 0.8
        if temp > 38.5:
            avpu = random.choice(["A", "V"])
    elif scenario == "cardiac":
        # Sudden heart rate spikes then drops, blood pressure crash
        if base_hr < 135:
            hr += 6.0
            bp_sys -= 1.0
        else:
            # Cardiac arrest crash scenario
            hr = max(base_hr - 20.0, 42.0)
            bp_sys = max(base_bp_sys - 15.0, 72.0)
            bp_dia = max(base_bp_dia - 10.0, 48.0)
            avpu = random.choice(["V", "P", "U"])
    elif scenario == "respiratory":
        spo2 -= 1.2
        rr += 1.5
        hr += 1.0 # compensatory heart rate rise
        o2 = True # Put patient on oxygen automatically
    elif scenario == "stable_recovery":
        # Slowly normalize values towards standard clinical targets
        spo2 = base_spo2 + (98.0 - base_spo2) * 0.1
        hr = base_hr + (75.0 - base_hr) * 0.1
        bp_sys = base_bp_sys + (120.0 - base_bp_sys) * 0.1
        bp_dia = base_bp_dia + (80.0 - base_bp_dia) * 0.1
        temp = base_temp + (36.8 - base_temp) * 0.1
        rr = base_rr + (14.0 - base_rr) * 0.1
        avpu = "A"
        o2 = False

    # Standard clamping/boundaries
    spo2 = min(max(spo2, 70.0), 100.0)
    hr = min(max(hr, 30.0), 220.0)
    bp_sys = min(max(bp_sys, 60.0), 240.0)
    bp_dia = min(max(bp_dia, 40.0), 140.0)
    temp = min(max(temp, 34.0), 42.0)
    rr = min(max(rr, 6.0), 50.0)

    # Round values for clean database metrics
    vital_in = VitalReadingCreate(
        spo2=round(spo2, 1),
        heart_rate=round(hr, 1),
        bp_systolic=round(bp_sys, 1),
        bp_diastolic=round(bp_dia, 1),
        temperature=round(temp, 1),
        respiratory_rate=round(rr, 1),
        consciousness_level=avpu,
        oxygen_delivery=o2,
        notes=f"Auto-generated simulation ({scenario})",
        manually_entered=False
    )

    # Write simulated vital reading to SQLite and trigger Redis hooks
    class DummyBackgroundTasks:
        def add_task(self, func, *args, **kwargs):
            # Synchronous execution for simulator task
            asyncio.create_task(func(*args, **kwargs))

    bg = DummyBackgroundTasks()
    await patient_service.create_vital_reading(db, patient.id, vital_in, None, bg)

    # Publish vitals update to WebSocket channel via Redis pub/sub
    from backend.patients.router import publish_event
    publish_event("patient_update", {
        "patient_id": patient.id,
        "vitals": {
            "spo2": vital_in.spo2,
            "heart_rate": vital_in.heart_rate,
            "bp_systolic": vital_in.bp_systolic,
            "bp_diastolic": vital_in.bp_diastolic,
            "temperature": vital_in.temperature,
            "respiratory_rate": vital_in.respiratory_rate,
            "consciousness_level": vital_in.consciousness_level,
            "oxygen_delivery": vital_in.oxygen_delivery,
            "news2_score": latest.news2_score if latest else 0
        }
    })

async def simulation_loop():
    while True:
        try:
            db = SessionLocal()
            try:
                # Select active, non-discharged patients
                active_patients = db.query(Patient).filter(
                    Patient.is_active == True,
                    Patient.condition_status != ConditionStatus.discharged
                ).all()
                
                # Randomly inject deterioration scenarios to mock events
                for patient in active_patients:
                    current_scenario = await redis_state.get_scenario_state(patient.id)
                    # 5% chance of changing scenario if patient is stable
                    if current_scenario == "stable_recovery" and random.random() < 0.05:
                        new_scenario = random.choice(["sepsis", "cardiac", "respiratory"])
                        await redis_state.set_scenario_state(patient.id, new_scenario)
                        print(f"[Simulator] Triggered deterioration '{new_scenario}' for patient {patient.name}")
                    
                    # 10% chance of recovery if in deterioration scenario
                    elif current_scenario != "stable_recovery" and random.random() < 0.10:
                        await redis_state.set_scenario_state(patient.id, "stable_recovery")
                        print(f"[Simulator] Patient {patient.name} is recovering.")
                    
                    await simulate_patient_step(db, patient)
            finally:
                db.close()
        except Exception as e:
            print(f"[Simulator Loop Error] {e}")
        
        await asyncio.sleep(5)

def start_simulation():
    global simulation_task
    if simulation_task is None:
        simulation_task = asyncio.create_task(simulation_loop())
        print("[Simulator] Vital simulator background task started.")

def stop_simulation():
    global simulation_task
    if simulation_task is not None:
        simulation_task.cancel()
        simulation_task = None
        print("[Simulator] Vital simulator background task stopped.")
