import io
import os

from fastapi import APIRouter, HTTPException, UploadFile, File, Depends
from PIL import Image

from backend.database import get_db
from backend.models import ItemOut, ItemCreate, ItemUpdate
from backend.auth import require_admin

router = APIRouter(tags=["items"])

_ITEM_COLS = "id, name, price, icon, icon_path, sound_path, sort_order, active"


@router.get("/items", response_model=list[ItemOut])
async def list_items():
    db = await get_db()
    try:
        cursor = await db.execute(
            f"SELECT {_ITEM_COLS} FROM items WHERE active=1 ORDER BY sort_order"
        )
        rows = await cursor.fetchall()
        return [dict(r) for r in rows]
    finally:
        await db.close()


@router.post("/items", response_model=ItemOut)
async def create_item(data: ItemCreate, _=Depends(require_admin)):
    db = await get_db()
    try:
        cursor = await db.execute("SELECT COALESCE(MAX(sort_order),0)+1 FROM items")
        next_order = (await cursor.fetchone())[0]
        cursor = await db.execute(
            "INSERT INTO items (name, price, icon, sort_order) VALUES (?, ?, ?, ?)",
            (data.name, data.price, data.icon, next_order),
        )
        await db.commit()
        item_id = cursor.lastrowid
        cursor = await db.execute(
            f"SELECT {_ITEM_COLS} FROM items WHERE id=?", (item_id,)
        )
        return dict(await cursor.fetchone())
    finally:
        await db.close()


@router.put("/items/{item_id}", response_model=ItemOut)
async def update_item(item_id: int, data: ItemUpdate, _=Depends(require_admin)):
    db = await get_db()
    try:
        fields = []
        values = []
        for field, value in data.model_dump(exclude_none=True).items():
            fields.append(f"{field}=?")
            values.append(value)
        if not fields:
            raise HTTPException(400, "No fields to update")
        values.append(item_id)
        await db.execute(
            f"UPDATE items SET {', '.join(fields)} WHERE id=?", values
        )
        await db.commit()
        cursor = await db.execute(
            f"SELECT {_ITEM_COLS} FROM items WHERE id=?", (item_id,)
        )
        row = await cursor.fetchone()
        if not row:
            raise HTTPException(404, "Item not found")
        return dict(row)
    finally:
        await db.close()


@router.delete("/items/{item_id}")
async def delete_item(item_id: int, _=Depends(require_admin)):
    db = await get_db()
    try:
        await db.execute("UPDATE items SET active=0 WHERE id=?", (item_id,))
        await db.commit()
        return {"ok": True}
    finally:
        await db.close()


@router.post("/items/{item_id}/icon")
async def upload_item_icon(item_id: int, file: UploadFile = File(...), _=Depends(require_admin)):
    uploads_path = os.environ.get("UPLOADS_PATH", "data/uploads")
    icons_dir = os.path.join(uploads_path, "item-icons")
    os.makedirs(icons_dir, exist_ok=True)

    contents = await file.read()
    img = Image.open(io.BytesIO(contents)).convert("RGB")
    img.thumbnail((200, 200))

    filepath = os.path.join(icons_dir, f"{item_id}.jpg")
    img.save(filepath, "JPEG", quality=85)

    icon_path = f"uploads/item-icons/{item_id}.jpg"
    db = await get_db()
    try:
        await db.execute("UPDATE items SET icon_path=? WHERE id=?", (icon_path, item_id))
        await db.commit()
        return {"icon_path": icon_path}
    finally:
        await db.close()


@router.post("/items/{item_id}/sound")
async def upload_item_sound(item_id: int, file: UploadFile = File(...), _=Depends(require_admin)):
    uploads_path = os.environ.get("UPLOADS_PATH", "data/uploads")
    sounds_dir = os.path.join(uploads_path, "item-sounds")
    os.makedirs(sounds_dir, exist_ok=True)

    ext = os.path.splitext(file.filename or "")[1].lower() or ".mp3"
    filename = f"{item_id}{ext}"
    filepath = os.path.join(sounds_dir, filename)

    contents = await file.read()
    with open(filepath, "wb") as f:
        f.write(contents)

    sound_path = f"uploads/item-sounds/{filename}"
    db = await get_db()
    try:
        await db.execute("UPDATE items SET sound_path=? WHERE id=?", (sound_path, item_id))
        await db.commit()
        return {"sound_path": sound_path}
    finally:
        await db.close()
