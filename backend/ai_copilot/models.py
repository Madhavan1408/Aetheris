import enum
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Enum, ForeignKey, JSON
from sqlalchemy.orm import relationship
from datetime import datetime
from backend.core.database import Base

class AlertType(str, enum.Enum):
    auto = "auto"
    manual = "manual"
    copilot = "copilot"

class Alert(Base):
    __tablename__ = "alerts"

    id = Column(Integer, primary_key=True, index=True)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=False)
    generated_text = Column(String, nullable=False)
    risk_score_at_generation = Column(Integer, nullable=False)
    vitals_snapshot = Column(JSON, nullable=False)
    alert_type = Column(Enum(AlertType), default=AlertType.auto, nullable=False)
    acknowledged = Column(Boolean, default=False)
    acknowledged_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    acknowledged_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    patient = relationship("Patient")
    nurse = relationship("User", foreign_keys=[acknowledged_by])

class CopilotConversation(Base):
    __tablename__ = "copilot_conversations"

    id = Column(Integer, primary_key=True, index=True)
    nurse_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    patient_id = Column(Integer, ForeignKey("patients.id"), nullable=True)
    started_at = Column(DateTime, default=datetime.utcnow)

    nurse = relationship("User")
    patient = relationship("Patient")
    messages = relationship("CopilotMessage", back_populates="conversation", cascade="all, delete-orphan")

class CopilotMessage(Base):
    __tablename__ = "copilot_messages"

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(Integer, ForeignKey("copilot_conversations.id"), nullable=False)
    role = Column(String, nullable=False) # user or assistant
    content = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    tokens_used = Column(Integer, default=0)

    conversation = relationship("CopilotConversation", back_populates="messages")
