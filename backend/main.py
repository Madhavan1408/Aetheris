from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
import uvicorn

from backend.core.database import Base, engine
from backend.core.config import settings
from backend.auth.router import router as auth_router
from backend.patients.router import router as patients_router
from backend.monitor.router import router as monitor_router
from backend.monitor.websocket import router as ws_router, start_redis_listener, stop_redis_listener
from backend.monitor.vital_simulator import start_simulation, stop_simulation
from backend.ai_copilot.batch_processor import start_batch_processor, stop_batch_processor
from backend.ai_copilot.router import router as ai_router

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup Sequence
    # 1. Create SQL database tables (automatically initialize schema)
    Base.metadata.create_all(bind=engine)
    print("[Lifespan] SQLite database tables initialized.")
    
    # 2. Start Redis pub/sub WebSocket broadcast loop
    start_redis_listener()
    
    # 3. Start real-time vital generator loop
    start_simulation()
    
    # 4. Start AI Copilot alert batch processor loop
    start_batch_processor()
    
    yield
    
    # Shutdown Sequence
    # 1. Stop background loops
    stop_simulation()
    stop_redis_listener()
    stop_batch_processor()
    print("[Lifespan] Background loops stopped successfully.")

app = FastAPI(
    title="NexusCare AI Backend",
    description="Unified API Engine for real-time patient telemetry and AI clinical monitoring",
    version="1.0.0",
    lifespan=lifespan
)

# Setup CORS for React Vite frontend (running on http://localhost:5173)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API module routers
app.include_router(auth_router, prefix="/auth", tags=["Auth"])
app.include_router(patients_router, prefix="/patients", tags=["Patients"])
app.include_router(monitor_router, prefix="/monitor", tags=["Monitor"])
app.include_router(ai_router, prefix="/ai", tags=["AI Copilot"])
app.include_router(ws_router, prefix="/ws", tags=["WebSockets"])

@app.get("/")
def health_check():
    return {"status": "healthy", "service": "NexusCare AI API Backend"}

if __name__ == "__main__":
    uvicorn.run("backend.main:app", host="0.0.0.0", port=8000, reload=True)
