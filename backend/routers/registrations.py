from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from backend.database import get_db
from backend.models import RegistrationCreate, RegistrationOut, DrinkEvent

router = APIRouter(tags=["registrations"])


@router.post("/registrations", response_model=RegistrationOut)
async def add_registration(data: RegistrationCreate):
    """Legacy endpoint: add a registration without event_id."""
    db = await get_db()
    try:
        cursor = await db.execute("SELECT id FROM people WHERE id=? AND active=1", (data.person_id,))
        if not await cursor.fetchone():
            raise HTTPException(404, "Person not found")
        cursor = await db.execute("SELECT id FROM items WHERE id=? AND active=1", (data.item_id,))
        if not await cursor.fetchone():
            raise HTTPException(404, "Item not found")

        cursor = await db.execute(
            "INSERT INTO registrations (person_id, item_id, quantity, action_type) VALUES (?, ?, 1, 'add')",
            (data.person_id, data.item_id),
        )
        await db.commit()
        reg_id = cursor.lastrowid

        cursor = await db.execute(
            """SELECT r.id, r.person_id, r.item_id, i.name as item_name, i.icon as item_icon,
                      r.quantity, r.action_type, r.created_at, r.event_id
               FROM registrations r JOIN items i ON i.id = r.item_id
               WHERE r.id = ?""",
            (reg_id,),
        )
        return dict(await cursor.fetchone())
    finally:
        await db.close()


@router.post("/drink-events")
async def ingest_drink_event(data: DrinkEvent):
    """Idempotent event ingestion. Duplicate event_ids return 200 (not error)."""
    db = await get_db()
    try:
        # Check for duplicate
        cursor = await db.execute(
            "SELECT id FROM registrations WHERE event_id=?", (data.event_id,)
        )
        if await cursor.fetchone():
            return JSONResponse({"ok": True, "status": "duplicate"}, status_code=200)

        # Validate references
        cursor = await db.execute("SELECT id FROM people WHERE id=?", (data.person_id,))
        if not await cursor.fetchone():
            raise HTTPException(404, "Person not found")
        cursor = await db.execute("SELECT id FROM items WHERE id=?", (data.item_id,))
        if not await cursor.fetchone():
            raise HTTPException(404, "Item not found")

        await db.execute(
            """INSERT INTO registrations
               (event_id, person_id, item_id, quantity, action_type, original_event_id, client_timestamp)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (data.event_id, data.person_id, data.item_id, data.quantity,
             data.action_type, data.original_event_id, data.taken_at_client),
        )
        await db.commit()
        return {"ok": True, "status": "created"}
    finally:
        await db.close()


@router.get("/people/{person_id}/counts")
async def person_item_counts(person_id: int):
    """Return net item counts for a person in the current billing period."""
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT value FROM app_settings WHERE key='last_reset_at'"
        )
        row = await cursor.fetchone()
        last_reset = row["value"] if row else None

        period_clause = "AND r.created_at > ?" if last_reset else ""
        params = [person_id, last_reset] if last_reset else [person_id]

        cursor = await db.execute(
            f"""SELECT r.item_id,
                       SUM(CASE WHEN r.action_type='add' THEN r.quantity ELSE -r.quantity END) AS net
                FROM registrations r
                WHERE r.person_id = ? {period_clause}
                GROUP BY r.item_id
                HAVING net > 0""",
            params,
        )
        rows = await cursor.fetchall()
        return {str(row["item_id"]): row["net"] for row in rows}
    finally:
        await db.close()


@router.get("/people/{person_id}/recent", response_model=list[RegistrationOut])
async def recent_registrations(person_id: int):
    db = await get_db()
    try:
        cursor = await db.execute(
            """SELECT r.id, r.person_id, r.item_id, i.name as item_name, i.icon as item_icon,
                      r.quantity, r.action_type, r.created_at, r.event_id
               FROM registrations r JOIN items i ON i.id = r.item_id
               WHERE r.person_id = ? AND r.action_type = 'add'
               ORDER BY r.created_at DESC LIMIT 20""",
            (person_id,),
        )
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]
    finally:
        await db.close()


@router.delete("/registrations/{reg_id}")
async def remove_registration(reg_id: int):
    """Create a counter-registration to 'remove' a drink."""
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT person_id, item_id, event_id FROM registrations WHERE id=? AND action_type='add'",
            (reg_id,),
        )
        row = await cursor.fetchone()
        if not row:
            raise HTTPException(404, "Registration not found")

        await db.execute(
            """INSERT INTO registrations (person_id, item_id, quantity, action_type, original_event_id)
               VALUES (?, ?, 1, 'remove', ?)""",
            (row["person_id"], row["item_id"], row["event_id"]),
        )
        await db.commit()
        return {"ok": True}
    finally:
        await db.close()
