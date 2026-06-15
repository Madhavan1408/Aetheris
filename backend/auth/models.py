import enum
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Enum
from datetime import datetime
from backend.core.database import Base

class UserRole(str, enum.Enum):
    admin = "admin"
    nurse = "nurse"

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    email = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    role = Column(Enum(UserRole), default=UserRole.nurse, nullable=False)
    department = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    is_active = Column(Boolean, default=True)
