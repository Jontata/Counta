from fastapi import APIRouter
from backend.database import get_db
from backend.models import LeaderboardEntry

router = APIRouter(tags=["leaderboard"])


@router.get("/leaderboard", response_model=list[LeaderboardEntry])
async def get_leaderboard():
    db = await get_db()
    try:
        # Get totals per person
        cursor = await db.execute("""
            SELECT p.id as person_id, p.name, p.image_path,
                   COALESCE(SUM(CASE WHEN r.action_type='add' THEN r.quantity ELSE -r.quantity END), 0) AS total
            FROM people p
            LEFT JOIN registrations r ON r.person_id = p.id
            WHERE p.active = 1 AND p.is_guest = 0
            GROUP BY p.id
            ORDER BY total DESC
        """)
        people_rows = await cursor.fetchall()

        # Get breakdown per person per item
        cursor = await db.execute("""
            SELECT r.person_id, i.name as item_name,
                   COALESCE(SUM(CASE WHEN r.action_type='add' THEN r.quantity ELSE -r.quantity END), 0) AS net
            FROM registrations r
            JOIN items i ON i.id = r.item_id
            GROUP BY r.person_id, i.id
            HAVING net > 0
        """)
        breakdown_rows = await cursor.fetchall()

        # Build breakdown map
        breakdowns: dict[int, dict[str, int]] = {}
        for row in breakdown_rows:
            pid = row["person_id"]
            if pid not in breakdowns:
                breakdowns[pid] = {}
            breakdowns[pid][row["item_name"]] = row["net"]

        result = []
        for row in people_rows[:6]:
            result.append(
                LeaderboardEntry(
                    person_id=row["person_id"],
                    name=row["name"],
                    image_path=row["image_path"],
                    total=row["total"],
                    breakdown=breakdowns.get(row["person_id"], {}),
                )
            )
        return result
    finally:
        await db.close()
