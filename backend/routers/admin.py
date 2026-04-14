import csv
import io
import json
import os
import time

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from PIL import Image
from pydantic import BaseModel

from backend.auth import get_admin_password, make_token, require_admin
from backend.database import get_db

router = APIRouter(prefix="/admin", tags=["admin"])


# --- Models ---

class LoginRequest(BaseModel):
    password: str


class SetPasswordRequest(BaseModel):
    password: str


class ResetRequest(BaseModel):
    note: str = ""


class AdjustRequest(BaseModel):
    person_id: int
    item_id: int
    new_total: int


# --- Auth endpoints ---

@router.get("/status")
async def admin_status():
    password = await get_admin_password()
    return {"configured": bool(password)}


@router.post("/setup")
async def admin_setup(data: SetPasswordRequest):
    """First-time setup - only works if no admin password is configured yet."""
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT value FROM app_settings WHERE key='admin_password'"
        )
        row = await cursor.fetchone()
        if row and row["value"]:
            raise HTTPException(400, "Admin already configured")
        await db.execute(
            "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('admin_password', ?)",
            (data.password,),
        )
        await db.commit()
        return {"ok": True}
    finally:
        await db.close()


@router.post("/login")
async def admin_login(data: LoginRequest):
    password = await get_admin_password()
    if not password:
        raise HTTPException(400, "Admin not configured yet")
    if data.password != password:
        raise HTTPException(401, "Wrong password")
    return {"token": make_token(password)}


@router.put("/password")
async def change_password(data: SetPasswordRequest, _=Depends(require_admin)):
    db = await get_db()
    try:
        await db.execute(
            "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('admin_password', ?)",
            (data.password,),
        )
        await db.commit()
        return {"ok": True}
    finally:
        await db.close()


# --- People (admin-only full view) ---

@router.get("/people")
async def admin_list_people(_=Depends(require_admin)):
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT id, name, nickname, user_id, phone, image_path, sound_path, sort_order, active, is_guest, host_id FROM people ORDER BY sort_order"
        )
        return [dict(r) for r in await cursor.fetchall()]
    finally:
        await db.close()


# --- Export ---

def _period_filter(last_reset: str | None) -> tuple[str, list]:
    """Return a WHERE clause fragment and params for the current billing period."""
    if last_reset:
        return "AND r.created_at > ?", [last_reset]
    return "", []


@router.get("/export")
async def export_csv(_=Depends(require_admin)):
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT value FROM app_settings WHERE key='last_reset_at'"
        )
        row = await cursor.fetchone()
        last_reset = row["value"] if row else None

        cursor = await db.execute(
            "SELECT id, name, nickname, phone, active, host_id FROM people ORDER BY sort_order"
        )
        people = [dict(r) for r in await cursor.fetchall()]
        people_by_id = {p["id"]: p["name"] for p in people}

        cursor = await db.execute(
            "SELECT id, name, price FROM items WHERE active=1 ORDER BY sort_order"
        )
        items = [dict(r) for r in await cursor.fetchall()]

        period_clause, period_params = _period_filter(last_reset)
        cursor = await db.execute(
            f"""SELECT r.person_id, r.item_id,
                       SUM(CASE WHEN r.action_type='add' THEN r.quantity ELSE -r.quantity END) AS net
                FROM registrations r
                WHERE 1=1 {period_clause}
                GROUP BY r.person_id, r.item_id
                HAVING net > 0""",
            period_params,
        )
        counts: dict[tuple, int] = {
            (row["person_id"], row["item_id"]): row["net"]
            for row in await cursor.fetchall()
        }

        output = io.StringIO()
        writer = csv.writer(output)
        currency = os.environ.get("CURRENCY", "€")
        writer.writerow(
            ["Name", "Nickname", "Phone", "Host"] + [i["name"] for i in items] + ["Total", f"Value ({currency})"]
        )

        for p in people:
            total_count = 0
            total_value = 0.0
            item_vals: list = []
            for item in items:
                c = counts.get((p["id"], item["id"]), 0)
                item_vals.append(c)
                total_count += c
                total_value += c * item["price"]
            # Skip inactive people with no balance
            if not p["active"] and total_count == 0:
                continue
            host_name = people_by_id.get(p["host_id"], "") if p["host_id"] else ""
            row_vals = [p["name"], p["nickname"] or "", p["phone"] or "", host_name]
            row_vals += item_vals + [total_count, f"{total_value:.2f}"]
            writer.writerow(row_vals)

        output.seek(0)
        date_str = time.strftime("%Y-%m-%d")
        period_str = f"fra-{last_reset[:10]}-" if last_reset else ""
        filename = f"counta-{period_str}{date_str}.csv"

        return StreamingResponse(
            iter(["\ufeff" + output.getvalue()]),  # BOM for Excel UTF-8
            media_type="text/csv; charset=utf-8-sig",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )
    finally:
        await db.close()


@router.get("/current-counts")
async def current_counts(_=Depends(require_admin)):
    """JSON version of current counts - used for the admin dashboard preview."""
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT value FROM app_settings WHERE key='last_reset_at'"
        )
        row = await cursor.fetchone()
        last_reset = row["value"] if row else None

        cursor = await db.execute(
            "SELECT id, name, nickname, image_path, active FROM people ORDER BY sort_order"
        )
        people = [dict(r) for r in await cursor.fetchall()]

        cursor = await db.execute(
            "SELECT id, name, icon, price FROM items WHERE active=1 ORDER BY sort_order"
        )
        items = [dict(r) for r in await cursor.fetchall()]

        period_clause, period_params = _period_filter(last_reset)
        cursor = await db.execute(
            f"""SELECT r.person_id, r.item_id,
                       SUM(CASE WHEN r.action_type='add' THEN r.quantity ELSE -r.quantity END) AS net
                FROM registrations r
                WHERE 1=1 {period_clause}
                GROUP BY r.person_id, r.item_id
                HAVING net > 0""",
            period_params,
        )
        counts: dict[tuple, int] = {
            (row["person_id"], row["item_id"]): row["net"]
            for row in await cursor.fetchall()
        }

        rows = []
        for p in people:
            breakdown = {}
            total_count = 0
            total_value = 0.0
            for item in items:
                c = counts.get((p["id"], item["id"]), 0)
                if c:
                    breakdown[item["name"]] = {"count": c, "icon": item["icon"]}
                total_count += c
                total_value += c * item["price"]
            # Include active people always; include inactive only if they have a balance
            if p["active"] or total_count > 0:
                rows.append({
                    **p,
                    "breakdown": breakdown,
                    "total": total_count,
                    "total_value": round(total_value, 2),
                })

        return {
            "period_start": last_reset,
            "items": items,
            "people": rows,
        }
    finally:
        await db.close()


# --- Billing resets ---

@router.post("/reset")
async def reset_counts(data: ResetRequest, _=Depends(require_admin)):
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT value FROM app_settings WHERE key='last_reset_at'"
        )
        row = await cursor.fetchone()
        last_reset = row["value"] if row else None

        period_clause, period_params = _period_filter(last_reset)
        cursor = await db.execute(
            f"""SELECT p.name, p.nickname, i.name AS item_name, i.price,
                       SUM(CASE WHEN r.action_type='add' THEN r.quantity ELSE -r.quantity END) AS net
                FROM people p
                JOIN registrations r ON r.person_id = p.id
                JOIN items i ON i.id = r.item_id
                WHERE 1=1 {period_clause}
                GROUP BY p.id, i.id
                HAVING net > 0""",
            period_params,
        )
        snapshot = [dict(r) for r in await cursor.fetchall()]

        now = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        await db.execute(
            "INSERT INTO billing_resets (reset_at, snapshot_json, note) VALUES (?, ?, ?)",
            (now, json.dumps(snapshot, ensure_ascii=False), data.note),
        )
        await db.execute(
            "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('last_reset_at', ?)",
            (now,),
        )
        await db.commit()
        return {"ok": True, "reset_at": now, "snapshot_rows": len(snapshot)}
    finally:
        await db.close()


@router.get("/billing-history")
async def billing_history(_=Depends(require_admin)):
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT id, reset_at, note FROM billing_resets ORDER BY reset_at DESC"
        )
        return [dict(r) for r in await cursor.fetchall()]
    finally:
        await db.close()


@router.get("/billing-history/{reset_id}/export")
async def export_snapshot(reset_id: int, _=Depends(require_admin)):
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT reset_at, snapshot_json FROM billing_resets WHERE id=?", (reset_id,)
        )
        row = await cursor.fetchone()
        if not row:
            raise HTTPException(404, "Snapshot not found")

        snapshot = json.loads(row["snapshot_json"])

        output = io.StringIO()
        writer = csv.writer(output)
        currency = os.environ.get("CURRENCY", "€")
        writer.writerow(["Name", "Nickname", "Item", f"Price ({currency})", "Count", f"Total ({currency})"])
        for entry in snapshot:
            total = entry["net"] * entry.get("price", 0)
            writer.writerow([
                entry["name"],
                entry.get("nickname") or "",
                entry["item_name"],
                f"{entry.get('price', 0):.2f}",
                entry["net"],
                f"{total:.2f}",
            ])

        output.seek(0)
        return StreamingResponse(
            iter(["\ufeff" + output.getvalue()]),
            media_type="text/csv; charset=utf-8-sig",
            headers={
                "Content-Disposition": f'attachment; filename="billing-{row["reset_at"][:10]}.csv"'
            },
        )
    finally:
        await db.close()


# --- Manual count adjustment ---

@router.post("/adjust")
async def manual_adjust(data: AdjustRequest, _=Depends(require_admin)):
    """Set a person's net count for an item to a specific value.
    Inserts an add or remove registration to make up the delta.
    """
    db = await get_db()
    try:
        # Verify person and item exist
        cursor = await db.execute("SELECT id FROM people WHERE id=?", (data.person_id,))
        if not await cursor.fetchone():
            raise HTTPException(404, "Person not found")
        cursor = await db.execute("SELECT id FROM items WHERE id=?", (data.item_id,))
        if not await cursor.fetchone():
            raise HTTPException(404, "Item not found")

        if data.new_total < 0:
            raise HTTPException(400, "Total cannot be negative")

        # Get current net for this period
        cursor = await db.execute(
            "SELECT value FROM app_settings WHERE key='last_reset_at'"
        )
        row = await cursor.fetchone()
        last_reset = row["value"] if row else None

        period_clause, period_params = _period_filter(last_reset)
        cursor = await db.execute(
            f"""SELECT COALESCE(SUM(CASE WHEN action_type='add' THEN quantity ELSE -quantity END), 0) AS net
                FROM registrations
                WHERE person_id=? AND item_id=? {period_clause}""",
            [data.person_id, data.item_id] + period_params,
        )
        row = await cursor.fetchone()
        current = row["net"] if row else 0

        delta = data.new_total - current
        if delta == 0:
            return {"ok": True, "delta": 0, "note": "no change"}

        action = "add" if delta > 0 else "remove"
        await db.execute(
            """INSERT INTO registrations (person_id, item_id, quantity, action_type)
               VALUES (?, ?, ?, ?)""",
            (data.person_id, data.item_id, abs(delta), action),
        )
        await db.commit()
        return {"ok": True, "delta": delta, "action": action, "new_total": data.new_total}
    finally:
        await db.close()


# --- Items management (admin-only full list including inactive) ---

@router.get("/items")
async def admin_list_items(_=Depends(require_admin)):
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT id, name, price, icon, icon_path, sound_path, sort_order, active FROM items ORDER BY sort_order"
        )
        return [dict(r) for r in await cursor.fetchall()]
    finally:
        await db.close()


# --- Default sound ---

@router.post("/settings/default-sound")
async def upload_default_sound(file: UploadFile = File(...), _=Depends(require_admin)):
    uploads = os.environ.get("UPLOADS_PATH", "data/uploads")
    ext = os.path.splitext(file.filename or "")[1].lower() or ".mp3"
    filename = f"default_sound{ext}"
    filepath = os.path.join(uploads, filename)
    contents = await file.read()
    with open(filepath, "wb") as f:
        f.write(contents)
    sound_path = f"uploads/{filename}"
    db = await get_db()
    try:
        await db.execute(
            "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('default_sound_path', ?)",
            (sound_path,),
        )
        await db.commit()
        return {"sound_path": sound_path}
    finally:
        await db.close()


@router.delete("/settings/default-sound")
async def delete_default_sound(_=Depends(require_admin)):
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT value FROM app_settings WHERE key='default_sound_path'"
        )
        row = await cursor.fetchone()
        if row and row["value"]:
            uploads = os.environ.get("UPLOADS_PATH", "data/uploads")
            filepath = os.path.join(uploads, os.path.basename(row["value"]))
            try:
                os.remove(filepath)
            except FileNotFoundError:
                pass
        await db.execute(
            "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('default_sound_path', '')"
        )
        await db.commit()
        return {"ok": True}
    finally:
        await db.close()


# --- Default avatar ---

@router.post("/settings/default-avatar")
async def upload_default_avatar(file: UploadFile = File(...), _=Depends(require_admin)):
    uploads = os.environ.get("UPLOADS_PATH", "data/uploads")
    contents = await file.read()
    img = Image.open(io.BytesIO(contents))
    img = img.convert("RGB")
    img.thumbnail((200, 200))
    filename = "default_avatar.jpg"
    filepath = os.path.join(uploads, filename)
    img.save(filepath, "JPEG", quality=85)
    avatar_path = f"uploads/{filename}"
    db = await get_db()
    try:
        await db.execute(
            "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('default_avatar_path', ?)",
            (avatar_path,),
        )
        await db.commit()
        return {"avatar_path": avatar_path}
    finally:
        await db.close()


@router.delete("/settings/default-avatar")
async def delete_default_avatar(_=Depends(require_admin)):
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT value FROM app_settings WHERE key='default_avatar_path'"
        )
        row = await cursor.fetchone()
        if row and row["value"]:
            uploads = os.environ.get("UPLOADS_PATH", "data/uploads")
            filepath = os.path.join(uploads, os.path.basename(row["value"]))
            try:
                os.remove(filepath)
            except FileNotFoundError:
                pass
        await db.execute(
            "INSERT OR REPLACE INTO app_settings (key, value) VALUES ('default_avatar_path', '')"
        )
        await db.commit()
        return {"ok": True}
    finally:
        await db.close()
