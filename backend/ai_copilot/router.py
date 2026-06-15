from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import Optional, List
from pydantic import BaseModel
from datetime import datetime

from backend.core.database import get_db
from backend.core.dependencies import get_current_user
from backend.auth.models import User
from backend.ai_copilot import copilot_chat
from backend.ai_copilot.alert_narrator import generate_patient_alert
from backend.ai_copilot.models import CopilotConversation, CopilotMessage, AlertType, Alert

router = APIRouter()

class ChatRequest(BaseModel):
    message: str
    patient_id: Optional[int] = None
    conversation_id: Optional[int] = None

class MessageResponse(BaseModel):
    role: str
    content: str
    created_at: datetime

    class Config:
        from_attributes = True

class HistoryResponse(BaseModel):
    conversation_id: Optional[int]
    messages: List[MessageResponse]

@router.post("/alert/{patient_id}")
async def trigger_manual_alert(
    patient_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Manual trigger bypasses standard auto-cooldowns to provide instant summaries
    alert = await generate_patient_alert(patient_id, db, trigger_type=AlertType.manual)
    if not alert:
        # If alert was still blocked or returned None, retrieve the latest alert from DB
        alert = db.query(Alert).filter(Alert.patient_id == patient_id).order_by(Alert.created_at.desc()).first()
        if not alert:
            raise HTTPException(status_code=400, detail="Unable to generate clinical summary at this time")
            
    return {
        "id": alert.id,
        "patient_id": alert.patient_id,
        "generated_text": alert.generated_text,
        "risk_score_at_generation": alert.risk_score_at_generation,
        "vitals_snapshot": alert.vitals_snapshot,
        "created_at": alert.created_at.isoformat()
    }

@router.post("/chat")
async def copilot_chat_endpoint(
    payload: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return await copilot_chat.stream_copilot_chat(
        db=db,
        nurse=current_user,
        message=payload.message,
        patient_id=payload.patient_id,
        conversation_id=payload.conversation_id
    )

@router.get("/chat/history", response_model=HistoryResponse)
def get_chat_history(
    patient_id: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Fetch prior conversation for this patient + nurse pair
    query = db.query(CopilotConversation).filter(
        CopilotConversation.nurse_user_id == current_user.id
    )
    if patient_id:
        query = query.filter(CopilotConversation.patient_id == patient_id)
    else:
        query = query.filter(CopilotConversation.patient_id == None)
        
    conversation = query.order_by(CopilotConversation.started_at.desc()).first()
    
    if not conversation:
        return {"conversation_id": None, "messages": []}
        
    # Retrieve messages sorted chronologically
    messages = db.query(CopilotMessage).filter(
        CopilotMessage.conversation_id == conversation.id
    ).order_by(CopilotMessage.created_at.asc()).all()
    
    return {
        "conversation_id": conversation.id,
        "messages": messages
    }
