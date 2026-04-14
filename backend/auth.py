import hmac
import hashlib
import time

from fastapi import HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from backend.database import get_db

security = HTTPBearer(auto_error=False)


async def get_admin_password() -> str:
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT value FROM app_settings WHERE key='admin_password'"
        )
        row = await cursor.fetchone()
        return (row["value"] if row else "") or ""
    finally:
        await db.close()


def make_token(password: str) -> str:
    ts = str(int(time.time()))
    sig = hmac.new(password.encode(), ts.encode(), hashlib.sha256).hexdigest()
    return f"{ts}.{sig}"


def verify_token(password: str, token: str) -> bool:
    try:
        ts, sig = token.split(".", 1)
        expected = hmac.new(password.encode(), ts.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return False
        if int(time.time()) - int(ts) > 8 * 3600:
            return False
        return True
    except Exception:
        return False


async def require_admin(
    credentials: HTTPAuthorizationCredentials = Depends(security),
):
    if not credentials:
        raise HTTPException(401, "Unauthorized")
    password = await get_admin_password()
    if not password:
        raise HTTPException(503, "Admin password not configured")
    if not verify_token(password, credentials.credentials):
        raise HTTPException(401, "Invalid or expired token")
    return True
