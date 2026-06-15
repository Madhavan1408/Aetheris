from pydantic_settings import BaseSettings
from typing import Optional

class Settings(BaseSettings):
    DATABASE_URL: str = "sqlite:///./nexuscare.db"
    REDIS_URL: str = "redis://localhost:6379/0"
    JWT_SECRET: str = "supersecretjwtkeychangeinprod12345"
    JWT_REFRESH_SECRET: str = "anothersecretjwtkeychangeinprod54321"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    
    GROQ_API_KEY: Optional[str] = None
    GROQ_MODEL: str = "llama-3.1-8b-instant"
    GROQ_MAX_TOKENS: int = 300
    GROQ_TEMPERATURE: float = 0.85
    GROQ_STREAM: bool = True

    class Config:
        env_file = ".env"
        extra = "ignore"

settings = Settings()
