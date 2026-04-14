import os
from fastapi import APIRouter, HTTPException
from backend.database import get_db
from backend.models import PinVerify, PinSet

router = APIRouter(tags=["settings"])


@router.get("/settings")
async def get_settings():
    db = await get_db()
    try:
        cursor = await db.execute("SELECT key, value FROM app_settings")
        rows = await cursor.fetchall()
        settings = {row["key"]: row["value"] for row in rows}
        return {
            "has_pin": bool(settings.get("pin", "")),
            "default_sound_path": settings.get("default_sound_path") or None,
            "default_avatar_path": settings.get("default_avatar_path") or None,
            "last_reset_at": settings.get("last_reset_at") or None,
            "currency": os.environ.get("CURRENCY", "€"),
            "currency_position": os.environ.get("CURRENCY_POSITION", "left"),
        }
    finally:
        await db.close()


@router.post("/settings/verify-pin")
async def verify_pin(data: PinVerify):
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT value FROM app_settings WHERE key='pin'"
        )
        row = await cursor.fetchone()
        stored = row["value"] if row else ""
        if not stored:
            return {"valid": True}
        return {"valid": data.pin == stored}
    finally:
        await db.close()


@router.put("/settings/pin")
async def set_pin(data: PinSet):
    db = await get_db()
    try:
        await db.execute(
            "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('pin', ?)",
            (data.pin,),
        )
        await db.commit()
        return {"ok": True}
    finally:
        await db.close()
