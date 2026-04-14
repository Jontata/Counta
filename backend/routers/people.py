import os
from fastapi import APIRouter, HTTPException, UploadFile, File, Depends
from backend.database import get_db
from backend.models import PersonOut, PersonCreate, PersonUpdate, GuestCreate
from backend.auth import require_admin
from PIL import Image
import io

router = APIRouter(tags=["people"])

_PERSON_COLS = "id, name, nickname, user_id, phone, image_path, sound_path, sort_order, active, is_guest, host_id"


@router.get("/people", response_model=list[PersonOut])
async def list_people():
    db = await get_db()
    try:
        cursor = await db.execute(
            f"SELECT {_PERSON_COLS} FROM people WHERE active=1 ORDER BY sort_order"
        )
        people = [dict(r) for r in await cursor.fetchall()]
        sounds: dict = {}
        if people:
            try:
                ids = tuple(p["id"] for p in people)
                placeholders = ",".join("?" * len(ids))
                cursor = await db.execute(
                    f"SELECT person_id, item_id, sound_path FROM person_item_sounds WHERE person_id IN ({placeholders})",
                    ids,
                )
                for row in await cursor.fetchall():
                    sounds.setdefault(row["person_id"], {})[str(row["item_id"])] = row["sound_path"]
            except Exception:
                pass  # Table may not exist yet; item_sounds defaults to {}
        for p in people:
            p["item_sounds"] = sounds.get(p["id"], {})
        return people
    finally:
        await db.close()


@router.get("/people/{person_id}", response_model=PersonOut)
async def get_person(person_id: int):
    db = await get_db()
    try:
        cursor = await db.execute(
            f"SELECT {_PERSON_COLS} FROM people WHERE id=?", (person_id,)
        )
        row = await cursor.fetchone()
        if not row:
            raise HTTPException(404, "Person not found")
        return dict(row)
    finally:
        await db.close()


@router.post("/people", response_model=PersonOut)
async def create_person(data: PersonCreate, _=Depends(require_admin)):
    db = await get_db()
    try:
        cursor = await db.execute("SELECT COALESCE(MAX(sort_order),0)+1 FROM people")
        next_order = (await cursor.fetchone())[0]
        image = data.image_path or ""
        cursor = await db.execute(
            "INSERT INTO people (name, image_path, sort_order) VALUES (?, ?, ?)",
            (data.name, image, next_order),
        )
        await db.commit()
        person_id = cursor.lastrowid
        cursor = await db.execute(
            f"SELECT {_PERSON_COLS} FROM people WHERE id=?", (person_id,)
        )
        return dict(await cursor.fetchone())
    finally:
        await db.close()


@router.post("/guests", response_model=PersonOut)
async def create_guest(data: GuestCreate):
    """Public endpoint - creates a guest profile (is_guest=1). Phone required. Host must be active non-guest."""
    if not data.name.strip():
        raise HTTPException(400, "Name is required")
    if not data.phone.strip():
        raise HTTPException(400, "Phone number is required")
    db = await get_db()
    try:
        if data.host_id is not None:
            cursor = await db.execute(
                "SELECT id FROM people WHERE id=? AND active=1 AND is_guest=0", (data.host_id,)
            )
            if not await cursor.fetchone():
                raise HTTPException(400, "Invalid host")
        cursor = await db.execute("SELECT COALESCE(MAX(sort_order),0)+1 FROM people")
        next_order = (await cursor.fetchone())[0]
        cursor = await db.execute(
            "INSERT INTO people (name, phone, host_id, is_guest, image_path, sort_order) VALUES (?, ?, ?, 1, '', ?)",
            (data.name.strip(), data.phone.strip(), data.host_id, next_order),
        )
        await db.commit()
        person_id = cursor.lastrowid
        cursor = await db.execute(
            f"SELECT {_PERSON_COLS} FROM people WHERE id=?", (person_id,)
        )
        return dict(await cursor.fetchone())
    finally:
        await db.close()


@router.put("/people/{person_id}", response_model=PersonOut)
async def update_person(person_id: int, data: PersonUpdate, _=Depends(require_admin)):
    db = await get_db()
    try:
        fields = []
        values = []
        for field, value in data.model_dump(exclude_none=True).items():
            fields.append(f"{field}=?")
            values.append(value)
        if not fields:
            raise HTTPException(400, "No fields to update")
        values.append(person_id)
        await db.execute(
            f"UPDATE people SET {', '.join(fields)} WHERE id=?", values
        )
        await db.commit()
        cursor = await db.execute(
            f"SELECT {_PERSON_COLS} FROM people WHERE id=?", (person_id,)
        )
        row = await cursor.fetchone()
        if not row:
            raise HTTPException(404, "Person not found")
        return dict(row)
    finally:
        await db.close()


@router.post("/people/{person_id}/image")
async def upload_image(
    person_id: int, file: UploadFile = File(...), _=Depends(require_admin)
):
    uploads = os.environ.get("UPLOADS_PATH", "data/uploads")
    db = await get_db()
    try:
        cursor = await db.execute("SELECT id FROM people WHERE id=?", (person_id,))
        if not await cursor.fetchone():
            raise HTTPException(404, "Person not found")

        contents = await file.read()
        img = Image.open(io.BytesIO(contents))
        img = img.convert("RGB")
        img.thumbnail((200, 200))
        filename = f"{person_id}.jpg"
        filepath = os.path.join(uploads, filename)
        img.save(filepath, "JPEG", quality=85)

        image_path = f"uploads/{filename}"
        await db.execute(
            "UPDATE people SET image_path=? WHERE id=?", (image_path, person_id)
        )
        await db.commit()
        return {"image_path": image_path}
    finally:
        await db.close()


@router.post("/people/{person_id}/sound")
async def upload_sound(
    person_id: int, file: UploadFile = File(...), _=Depends(require_admin)
):
    uploads = os.environ.get("UPLOADS_PATH", "data/uploads")
    db = await get_db()
    try:
        cursor = await db.execute("SELECT id FROM people WHERE id=?", (person_id,))
        if not await cursor.fetchone():
            raise HTTPException(404, "Person not found")

        contents = await file.read()
        ext = os.path.splitext(file.filename or "")[1].lower() or ".mp3"
        filename = f"person_{person_id}_sound{ext}"
        filepath = os.path.join(uploads, filename)
        with open(filepath, "wb") as f:
            f.write(contents)

        sound_path = f"uploads/{filename}"
        await db.execute(
            "UPDATE people SET sound_path=? WHERE id=?", (sound_path, person_id)
        )
        await db.commit()
        return {"sound_path": sound_path}
    finally:
        await db.close()


@router.delete("/people/{person_id}/sound")
async def delete_sound(person_id: int, _=Depends(require_admin)):
    db = await get_db()
    try:
        cursor = await db.execute("SELECT sound_path FROM people WHERE id=?", (person_id,))
        row = await cursor.fetchone()
        if not row:
            raise HTTPException(404, "Person not found")
        if row["sound_path"]:
            uploads = os.environ.get("UPLOADS_PATH", "data/uploads")
            filepath = os.path.join(uploads, os.path.basename(row["sound_path"]))
            try:
                os.remove(filepath)
            except FileNotFoundError:
                pass
        await db.execute("UPDATE people SET sound_path=NULL WHERE id=?", (person_id,))
        await db.commit()
        return {"ok": True}
    finally:
        await db.close()


@router.get("/people/{person_id}/item-sounds")
async def get_item_sounds(person_id: int, _=Depends(require_admin)):
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT item_id, sound_path FROM person_item_sounds WHERE person_id=?", (person_id,)
        )
        return {str(row["item_id"]): row["sound_path"] for row in await cursor.fetchall()}
    finally:
        await db.close()


@router.post("/people/{person_id}/item-sounds/{item_id}")
async def upload_item_sound(
    person_id: int, item_id: int, file: UploadFile = File(...), _=Depends(require_admin)
):
    uploads = os.environ.get("UPLOADS_PATH", "data/uploads")
    db = await get_db()
    try:
        cursor = await db.execute("SELECT id FROM people WHERE id=?", (person_id,))
        if not await cursor.fetchone():
            raise HTTPException(404, "Person not found")
        cursor = await db.execute("SELECT id FROM items WHERE id=?", (item_id,))
        if not await cursor.fetchone():
            raise HTTPException(404, "Item not found")

        contents = await file.read()
        ext = os.path.splitext(file.filename or "")[1].lower() or ".mp3"
        filename = f"person_{person_id}_item_{item_id}_sound{ext}"
        filepath = os.path.join(uploads, filename)
        with open(filepath, "wb") as f:
            f.write(contents)

        sound_path = f"uploads/{filename}"
        await db.execute(
            "INSERT OR REPLACE INTO person_item_sounds (person_id, item_id, sound_path) VALUES (?, ?, ?)",
            (person_id, item_id, sound_path),
        )
        await db.commit()
        return {"sound_path": sound_path}
    finally:
        await db.close()


@router.delete("/people/{person_id}/item-sounds/{item_id}")
async def delete_item_sound(person_id: int, item_id: int, _=Depends(require_admin)):
    db = await get_db()
    try:
        cursor = await db.execute(
            "SELECT sound_path FROM person_item_sounds WHERE person_id=? AND item_id=?",
            (person_id, item_id),
        )
        row = await cursor.fetchone()
        if row:
            uploads = os.environ.get("UPLOADS_PATH", "data/uploads")
            filepath = os.path.join(uploads, os.path.basename(row["sound_path"]))
            try:
                os.remove(filepath)
            except FileNotFoundError:
                pass
            await db.execute(
                "DELETE FROM person_item_sounds WHERE person_id=? AND item_id=?",
                (person_id, item_id),
            )
            await db.commit()
        return {"ok": True}
    finally:
        await db.close()


@router.delete("/people/{person_id}")
async def delete_person(person_id: int, _=Depends(require_admin)):
    db = await get_db()
    try:
        await db.execute("UPDATE people SET active=0 WHERE id=?", (person_id,))
        await db.commit()
        return {"ok": True}
    finally:
        await db.close()
