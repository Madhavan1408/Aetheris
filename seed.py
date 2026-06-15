import random
from datetime import datetime, timedelta
from sqlalchemy.orm import Session

from backend.core.database import SessionLocal, Base, engine
from backend.auth.models import User, UserRole
from backend.auth.schemas import UserCreate
from backend.auth import service as auth_service
from backend.patients.models import Patient, VitalReading, ConditionStatus
from backend.patients import service as patient_service

def seed_database():
    print("[Seed] Initializing database schema...")
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    
    db = SessionLocal()
    try:
        print("[Seed] Creating users (Admin + 3 Nurses)...")
        # 1. Admin
        admin_in = UserCreate(
            username="admin",
            password="Admin@123",
            email="admin@nexuscare.ai",
            role=UserRole.admin,
            department="Administration"
        )
        admin_user = auth_service.create_user(db, admin_in)
        
        # 2. Nurses
        nurses = []
        for i in range(1, 4):
            nurse_in = UserCreate(
                username=f"nurse{i}",
                password="Nurse@123",
                email=f"nurse{i}@nexuscare.ai",
                role=UserRole.nurse,
                department=random.choice(["ICU A", "Emergency", "Cardiac Ward"])
            )
            nurses.append(auth_service.create_user(db, nurse_in))
            
        print("[Seed] Creating 10 sample patients across 3 wards...")
        wards = ["ICU A", "Emergency", "Cardiac Ward"]
        diagnoses = [
            "Acute Respiratory Distress Syndrome",
            "Myocardial Infarction",
            "Sepsis secondary to Pneumonia",
            "Post-op Coronary Artery Bypass",
            "Diabetic Ketoacidosis",
            "Congestive Heart Failure",
            "Severe Pulmonary Embolism",
            "Traumatic Brain Injury",
            "Acute Pancreatitis",
            "Renal Failure Stage 4"
        ]
        
        allergies_list = [
            ["Penicillin"],
            ["Sulfa Drugs", "Aspirin"],
            ["Latex"],
            [],
            ["Contrast Dye"],
            ["Morphine"],
            [],
            ["Peanuts", "Codeine"],
            [],
            ["Amlodipine"]
        ]
        
        medications_list = [
            ["Albuterol", "Methylprednisolone"],
            ["Aspirin", "Metoprolol", "Lisinopril"],
            ["Piperacillin/Tazobactam", "Norepinephrine"],
            ["Heparin", "Amiodarone"],
            ["Insulin Infusion", "Normal Saline"],
            ["Furosemide", "Carvedilol", "Spironolactone"],
            ["Enoxaparin", "Warfarin"],
            ["Mannitol", "Levetiracetam"],
            ["Fentanyl", "Pantoprazole"],
            ["Epoetin Alfa", "Sevelamer"]
        ]
        
        first_names = ["James", "Mary", "John", "Patricia", "Robert", "Jennifer", "Michael", "Linda", "William", "Elizabeth"]
        last_names = ["Smith", "Johnson", "Williams", "Brown", "Jones", "Garcia", "Miller", "Davis", "Rodriguez", "Martinez"]
        genders = ["Male", "Female", "Male", "Female", "Male", "Female", "Male", "Female", "Male", "Female"]
        blood_types = ["O+", "A+", "B+", "AB+", "O-", "A-", "B-", "O+", "A+", "B-"]

        patients = []
        for i in range(10):
            nurse = nurses[i % 3]
            patient = Patient(
                patient_code=f"PAT-{i+1:04d}",
                name=f"{first_names[i]} {last_names[i]}",
                age=random.randint(45, 85),
                gender=genders[i],
                ward=wards[i % 3],
                bed_number=f"Bed-{10 + i}",
                diagnosis=diagnoses[i],
                doctor_name=f"Dr. {random.choice(['Adams', 'Baker', 'Carter', 'Davidson'])}",
                assigned_nurse_id=nurse.id,
                condition_status=ConditionStatus.stable,
                blood_type=blood_types[i],
                allergies=allergies_list[i],
                medications=medications_list[i],
                emergency_contact_name=f"Relative {first_names[i]}",
                emergency_contact_phone=f"+1-555-{random.randint(100, 999)}-{random.randint(1000, 9999)}",
                is_active=True
            )
            db.add(patient)
            patients.append(patient)
        db.commit()

        print("[Seed] Simulating 48 hours of vital histories (every 30 mins) for each patient...")
        now = datetime.utcnow()
        steps = 48 * 2 # 96 steps total

        # Base vital states for each patient to allow realistic drift
        base_states = []
        for i in range(10):
            # Seed base vital configurations
            if "Sepsis" in diagnoses[i] or "Pneumonia" in diagnoses[i]:
                base_states.append({
                    "spo2": 95.0, "hr": 88.0, "bp_sys": 115.0, "bp_dia": 75.0, "temp": 37.8, "rr": 18.0, "avpu": "A", "o2": False
                })
            elif "Respiratory" in diagnoses[i] or "Embolism" in diagnoses[i]:
                base_states.append({
                    "spo2": 93.0, "hr": 92.0, "bp_sys": 122.0, "bp_dia": 82.0, "temp": 36.7, "rr": 20.0, "avpu": "A", "o2": True
                })
            elif "Myocardial" in diagnoses[i] or "Heart" in diagnoses[i]:
                base_states.append({
                    "spo2": 97.0, "hr": 82.0, "bp_sys": 135.0, "bp_dia": 88.0, "temp": 36.5, "rr": 16.0, "avpu": "A", "o2": False
                })
            else:
                base_states.append({
                    "spo2": 98.0, "hr": 74.0, "bp_sys": 120.0, "bp_dia": 80.0, "temp": 36.8, "rr": 14.0, "avpu": "A", "o2": False
                })

        for step in range(steps):
            # Step backward from now to 48 hours ago
            time_offset = now - timedelta(minutes=30 * (steps - step))
            
            for idx, patient in enumerate(patients):
                base = base_states[idx]
                
                # Apply small random walk
                base["spo2"] = min(max(base["spo2"] + random.gauss(0, 0.2), 85.0), 100.0)
                base["hr"] = min(max(base["hr"] + random.gauss(0, 1.0), 45.0), 140.0)
                base["bp_sys"] = min(max(base["bp_sys"] + random.gauss(0, 1.5), 85.0), 180.0)
                base["bp_dia"] = min(max(base["bp_dia"] + random.gauss(0, 1.0), 50.0), 110.0)
                base["temp"] = min(max(base["temp"] + random.gauss(0, 0.05), 35.0), 40.0)
                base["rr"] = min(max(base["rr"] + random.gauss(0, 0.4), 10.0), 28.0)
                
                # Calculate NEWS2
                score, urgency, risk_level = patient_service.calculate_news2(
                    respiratory_rate=base["rr"],
                    spo2=base["spo2"],
                    oxygen_delivery=base["o2"],
                    bp_systolic=base["bp_sys"],
                    heart_rate=base["hr"],
                    consciousness_level=base["avpu"],
                    temperature=base["temp"]
                )
                
                reading = VitalReading(
                    patient_id=patient.id,
                    recorded_by=patient.assigned_nurse_id,
                    timestamp=time_offset,
                    spo2=round(base["spo2"], 1),
                    heart_rate=round(base["hr"], 1),
                    bp_systolic=round(base["bp_sys"], 1),
                    bp_diastolic=round(base["bp_dia"], 1),
                    temperature=round(base["temp"], 1),
                    respiratory_rate=round(base["rr"], 1),
                    consciousness_level=base["avpu"],
                    oxygen_delivery=base["o2"],
                    news2_score=score,
                    manually_entered=False,
                    notes="Historical seed record"
                )
                db.add(reading)
                
                # Update final patient status based on last reading
                if step == steps - 1:
                    if score >= 7:
                        patient.condition_status = ConditionStatus.critical
                    elif score >= 5:
                        patient.condition_status = ConditionStatus.warning
                    else:
                        patient.condition_status = ConditionStatus.stable
                        
        db.commit()
        print("[Seed] Seed data successfully generated!")

    finally:
        db.close()

if __name__ == "__main__":
    seed_database()
