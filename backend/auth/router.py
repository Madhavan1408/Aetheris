import redis
import secrets
from fastapi import APIRouter, Depends, HTTPException, status, Response, Request
from sqlalchemy.orm import Session
from datetime import timedelta
from typing import List

from backend.core.database import get_db
from backend.core.config import settings
from backend.core.dependencies import get_current_user, require_role
from backend.core.security import create_access_token, create_refresh_token, decode_refresh_token
from backend.auth.models import User, UserRole
from backend.auth.schemas import (
    UserCreate, UserResponse, LoginRequest, TokenResponse,
    TokenRefreshRequest, PasswordResetRequest, UserStatusUpdate
)
from backend.auth import service as auth_service

router = APIRouter()

# Redis Client with quick connection check
try:
    redis_client = redis.Redis.from_url(settings.REDIS_URL, decode_responses=True, socket_timeout=0.5)
    redis_client.ping()
except Exception:
    redis_client = None

def check_rate_limit(ip: str):
    if not redis_client:
        return
    try:
        key = f"login_attempts:{ip}"
        attempts = redis_client.get(key)
        if attempts and int(attempts) >= 5:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many failed login attempts. Please try again after 10 minutes."
            )
    except redis.RedisError:
        pass

def record_failed_attempt(ip: str):
    if not redis_client:
        return
    try:
        key = f"login_attempts:{ip}"
        redis_client.incr(key)
        # Set expire only on first fail
        if int(redis_client.get(key)) == 1:
            redis_client.expire(key, 600)  # 10 minutes
    except redis.RedisError:
        pass

def clear_attempts(ip: str):
    if not redis_client:
        return
    try:
        key = f"login_attempts:{ip}"
        redis_client.delete(key)
    except redis.RedisError:
        pass

# CSRF helper function
def verify_csrf(request: Request):
    # If authenticated via cookies, verify CSRF header
    token_cookie = request.cookies.get("access_token")
    if token_cookie:
        csrf_cookie = request.cookies.get("csrf_token")
        csrf_header = request.headers.get("X-CSRF-Token")
        if not csrf_cookie or not csrf_header or csrf_cookie != csrf_header:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="CSRF token validation failed"
            )

@router.post("/register", response_model=UserResponse)
def register(
    user_in: UserCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin"))
):
    verify_csrf(request)
    existing_username = auth_service.get_user_by_username(db, user_in.username)
    if existing_username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username already registered"
        )
    existing_email = auth_service.get_user_by_email(db, user_in.email)
    if existing_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered"
        )
    return auth_service.create_user(db, user_in)

@router.post("/login", response_model=TokenResponse)
def login(
    login_in: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db)
):
    ip = request.client.host if request.client else "unknown"
    check_rate_limit(ip)

    user = auth_service.authenticate_user(db, login_in.username, login_in.password)
    if not user:
        record_failed_attempt(ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password"
        )
    
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled. Please contact administrator."
        )

    clear_attempts(ip)

    access_token = create_access_token(subject=user.username)
    refresh_token = create_refresh_token(subject=user.username)
    csrf_token = secrets.token_hex(32)

    # Set access token in HttpOnly cookie
    response.set_cookie(
        key="access_token",
        value=access_token,
        httponly=True,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        samesite="lax",
        secure=False  # Set to True in production with HTTPS
    )

    # Set refresh token in HttpOnly cookie
    response.set_cookie(
        key="refresh_token",
        value=refresh_token,
        httponly=True,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60,
        samesite="lax",
        secure=False
    )

    # Set CSRF token in a non-httpOnly cookie so frontend JS can read and send it
    response.set_cookie(
        key="csrf_token",
        value=csrf_token,
        httponly=False,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        samesite="lax",
        secure=False
    )

    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": user
    }

@router.post("/refresh", response_model=TokenResponse)
def refresh_token_route(
    response: Response,
    request: Request,
    db: Session = Depends(get_db)
):
    # Look for refresh token in cookies first, then in JSON body
    refresh_token = request.cookies.get("refresh_token")
    if not refresh_token:
        # Fallback to try reading from JSON body (optional)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token missing"
        )
    
    payload = decode_refresh_token(refresh_token)
    if not payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token"
        )
    
    username = payload.get("sub")
    user = auth_service.get_user_by_username(db, username)
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found or deactivated"
        )

    new_access_token = create_access_token(subject=user.username)
    
    response.set_cookie(
        key="access_token",
        value=new_access_token,
        httponly=True,
        max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        samesite="lax",
        secure=False
    )

    return {
        "access_token": new_access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": user
    }

@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user

@router.post("/logout")
def logout(response: Response, request: Request):
    verify_csrf(request)
    response.delete_cookie(key="access_token")
    response.delete_cookie(key="refresh_token")
    response.delete_cookie(key="csrf_token")
    return {"detail": "Successfully logged out"}

# --- Admin Panel Support Routes ---

@router.get("/nurses", response_model=List[UserResponse])
def get_nurses(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin"))
):
    return auth_service.list_nurses(db)

patch_user_status_url = "/users/{id}/status"
@router.patch(patch_user_status_url, response_model=UserResponse)
def update_status(
    id: int,
    status_in: UserStatusUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin"))
):
    verify_csrf(request)
    user = auth_service.get_user_by_id(db, id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.role == UserRole.admin:
        raise HTTPException(status_code=400, detail="Cannot change status of Admin user")
    return auth_service.update_user_status(db, user, status_in.is_active)

patch_user_password_url = "/users/{id}/reset-password"
@router.patch(patch_user_password_url, response_model=UserResponse)
def reset_password(
    id: int,
    reset_in: PasswordResetRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_role("admin"))
):
    verify_csrf(request)
    user = auth_service.get_user_by_id(db, id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return auth_service.reset_user_password(db, user, reset_in.new_password)
