import numpy as np
from sqlalchemy.orm import Session
from datetime import datetime
from typing import List, Tuple, Dict, Any

from backend.patients.models import VitalReading

# Define critical thresholds for predictive horizon
# Vitals: spo2, heart_rate, bp_systolic, temperature, respiratory_rate
THRESHOLDS = {
    "spo2": {"low": 92.0, "high": None},
    "heart_rate": {"low": 50.0, "high": 120.0},
    "bp_systolic": {"low": 90.0, "high": 200.0},
    "temperature": {"low": 35.5, "high": 39.0},
    "respiratory_rate": {"low": 9.0, "high": 24.0}
}

def calculate_slope_per_minute(readings: List[Tuple[datetime, float]]) -> float:
    if len(readings) < 2:
        return 0.0
    # Sort by time ascending
    readings = sorted(readings, key=lambda x: x[0])
    t0 = readings[0][0]
    x = []
    y = []
    for dt, val in readings:
        minutes = (dt - t0).total_seconds() / 60.0
        x.append(minutes)
        y.append(val)
    
    # Avoid division by zero if all timestamps are identical
    if max(x) - min(x) < 0.01:
        return 0.0
        
    try:
        slope, _ = np.polyfit(x, y, 1)
        return float(slope)
    except Exception:
        return 0.0

def calculate_z_score(current: float, baseline_values: List[float]) -> float:
    if len(baseline_values) < 2:
        return 0.0
    mean = float(np.mean(baseline_values))
    std = float(np.std(baseline_values))
    if std < 0.001:
        return 0.0
    return abs(current - mean) / std

def get_correlation_matrix_and_flags(readings: List[VitalReading]) -> Tuple[List[List[float]], List[str]]:
    # 5 vitals in order: spo2, heart_rate, bp_systolic, temperature, respiratory_rate
    num_readings = len(readings)
    if num_readings < 3:
        # Return identity matrix if not enough data
        return np.eye(5).tolist(), []
    
    # Chronological sort
    readings = sorted(readings, key=lambda x: x.timestamp)
    
    # Build data vectors
    spo2_arr = [r.spo2 for r in readings]
    hr_arr = [r.heart_rate for r in readings]
    bp_arr = [r.bp_systolic for r in readings]
    temp_arr = [r.temperature for r in readings]
    rr_arr = [r.respiratory_rate for r in readings]

    data = np.array([spo2_arr, hr_arr, bp_arr, temp_arr, rr_arr])
    
    # Calculate correlation matrix
    # Add a tiny noise to avoid constant arrays producing NaNs
    for i in range(5):
        if np.std(data[i]) < 0.01:
            data[i] = data[i] + np.random.normal(0, 0.01, num_readings)
            
    corr_matrix = np.corrcoef(data)
    
    # Replace NaNs with 0
    corr_matrix = np.nan_to_num(corr_matrix)
    
    # Correlation flags
    flags = []
    
    # indices: spo2=0, hr=1, bp=2, temp=3, rr=4
    # sepsis: spo2 goes down (negative) correlated with hr going up and temp going up
    # If spo2 is negatively correlated with hr (corr < -0.3)
    # and spo2 is negatively correlated with temp (corr < -0.3)
    # and hr is positively correlated with temp (corr > 0.3)
    r_spo2_hr = corr_matrix[0, 1]
    r_spo2_temp = corr_matrix[0, 3]
    r_hr_temp = corr_matrix[1, 3]
    
    if r_spo2_hr < -0.3 and r_spo2_temp < -0.3 and r_hr_temp > 0.3:
        flags.append("sepsis_pattern")
        
    return corr_matrix.tolist(), flags

def compute_composite_risk(db: Session, patient_id: int, current: VitalReading) -> float:
    # 1. Fetch last 20 readings for trends & correlations
    all_readings = db.query(VitalReading).filter(
        VitalReading.patient_id == patient_id
    ).order_by(VitalReading.timestamp.desc()).limit(20).all()
    
    if not all_readings:
        return 0.0
        
    # Chronological sort
    chrono_readings = sorted(all_readings, key=lambda x: x.timestamp)
    
    # 2. NEWS2 normalized (40% weight)
    news2_val = current.news2_score
    news2_norm = (news2_val / 20.0) * 100.0 # NEWS2 score max is 20
    
    # 3. Anomaly Z-Score (35% weight)
    # Baseline is first 10 readings of the patient
    baseline_readings = db.query(VitalReading).filter(
        VitalReading.patient_id == patient_id
    ).order_by(VitalReading.timestamp.asc()).limit(10).all()
    
    z_scores = []
    if len(baseline_readings) >= 3:
        z_scores.append(calculate_z_score(current.spo2, [r.spo2 for r in baseline_readings]))
        z_scores.append(calculate_z_score(current.heart_rate, [r.heart_rate for r in baseline_readings]))
        z_scores.append(calculate_z_score(current.bp_systolic, [r.bp_systolic for r in baseline_readings]))
        z_scores.append(calculate_z_score(current.temperature, [r.temperature for r in baseline_readings]))
        z_scores.append(calculate_z_score(current.respiratory_rate, [r.respiratory_rate for r in baseline_readings]))
        avg_z = np.mean(z_scores)
    else:
        avg_z = 0.0
        
    # Map Z-Score to 0-100 (where Z=3.0 is 100%)
    anomaly_score = min((avg_z / 3.0) * 100.0, 100.0)
    
    # 4. Trend Urgency / Predictive Horizon (25% weight)
    # Fit slope over last 10 readings
    last_10 = chrono_readings[-10:]
    minutes_to_critical_list = []
    
    vitals_data = {
        "spo2": [(r.timestamp, r.spo2) for r in last_10],
        "heart_rate": [(r.timestamp, r.heart_rate) for r in last_10],
        "bp_systolic": [(r.timestamp, r.bp_systolic) for r in last_10],
        "temperature": [(r.timestamp, r.temperature) for r in last_10],
        "respiratory_rate": [(r.timestamp, r.respiratory_rate) for r in last_10]
    }
    
    for vital_name, points in vitals_data.items():
        slope = calculate_slope_per_minute(points)
        thresholds = THRESHOLDS[vital_name]
        curr_val = getattr(current, vital_name)
        
        # Check if trending towards critical thresholds
        # Low threshold breach
        if thresholds["low"] is not None and slope < -0.001:
            minutes = (thresholds["low"] - curr_val) / slope
            if minutes > 0:
                minutes_to_critical_list.append(minutes)
                
        # High threshold breach
        if thresholds["high"] is not None and slope > 0.001:
            minutes = (thresholds["high"] - curr_val) / slope
            if minutes > 0:
                minutes_to_critical_list.append(minutes)
                
    min_minutes = min(minutes_to_critical_list) if minutes_to_critical_list else float('inf')
    
    # Trend urgency score: 0 to 100.
    # Urgency = 250 / minutes, capped at 100. If min_minutes is < 2.5 minutes, it's 100.
    if min_minutes == float('inf') or min_minutes <= 0:
        trend_urgency = 0.0
    else:
        trend_urgency = min(250.0 / min_minutes, 100.0)
        
    # 5. Composite Risk calculation
    composite_score = (0.40 * news2_norm) + (0.35 * anomaly_score) + (0.25 * trend_urgency)
    return float(np.clip(composite_score, 0.0, 100.0))

def get_predictive_horizon(db: Session, patient_id: int, current_reading: VitalReading) -> str:
    # Compute the minimum minutes to breach
    last_10 = db.query(VitalReading).filter(
        VitalReading.patient_id == patient_id
    ).order_by(VitalReading.timestamp.desc()).limit(10).all()
    
    if len(last_10) < 3:
        return "STABLE"
        
    chrono_10 = sorted(last_10, key=lambda x: x.timestamp)
    minutes_to_critical_list = []
    
    vitals_data = {
        "spo2": [(r.timestamp, r.spo2) for r in chrono_10],
        "heart_rate": [(r.timestamp, r.heart_rate) for r in chrono_10],
        "bp_systolic": [(r.timestamp, r.bp_systolic) for r in chrono_10],
        "temperature": [(r.timestamp, r.temperature) for r in chrono_10],
        "respiratory_rate": [(r.timestamp, r.respiratory_rate) for r in chrono_10]
    }
    
    for vital_name, points in vitals_data.items():
        slope = calculate_slope_per_minute(points)
        thresholds = THRESHOLDS[vital_name]
        curr_val = getattr(current_reading, vital_name)
        
        if thresholds["low"] is not None and slope < -0.001:
            minutes = (thresholds["low"] - curr_val) / slope
            if minutes > 0:
                minutes_to_critical_list.append(minutes)
                
        if thresholds["high"] is not None and slope > 0.001:
            minutes = (thresholds["high"] - curr_val) / slope
            if minutes > 0:
                minutes_to_critical_list.append(minutes)
                
    if not minutes_to_critical_list:
        return "STABLE"
        
    min_minutes = min(minutes_to_critical_list)
    if min_minutes > 180: # If more than 3 hours, call it stable
        return "STABLE"
    return f"{int(min_minutes)}"
