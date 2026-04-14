import aiosqlite

DEFAULT_PEOPLE = [
    {"name": "Person 1", "user_id": "101"},
    {"name": "Person 2", "user_id": "102"},
    {"name": "Person 3", "user_id": "103"},
    {"name": "Person 4", "user_id": "104"},
    {"name": "Person 5", "user_id": "105"},
    {"name": "Person 6", "user_id": "106"},
    {"name": "Person 7", "user_id": "107"},
    {"name": "Person 8", "user_id": "108"},
    {"name": "Person 9", "user_id": "109"},
    {"name": "Person 10", "user_id": "110"},
    {"name": "Person 11", "user_id": "111"},
    {"name": "Person 12", "user_id": "112"},
    {"name": "Person 13", "user_id": "113"},
    {"name": "Person 14", "user_id": "114"},
    {"name": "Person 15", "user_id": "115"},
    {"name": "Person 16", "user_id": "116"},
]

DEFAULT_ITEMS = [
    {"name": "Soda", "price": 1.0, "icon": "🥤"},
    {"name": "Water", "price": 0.5, "icon": "💧"},
    {"name": "Beer", "price": 1.5, "icon": "🍺"},
    {"name": "Craft Beer", "price": 2.0, "icon": "🍻"},
]


async def seed_defaults(db: aiosqlite.Connection):
    for i, person in enumerate(DEFAULT_PEOPLE):
        await db.execute(
            "INSERT INTO people (name, image_path, sort_order, user_id) VALUES (?, ?, ?, ?)",
            (person["name"], "", i, person["user_id"]),
        )

    for i, item in enumerate(DEFAULT_ITEMS):
        await db.execute(
            "INSERT INTO items (name, price, icon, sort_order) VALUES (?, ?, ?, ?)",
            (item["name"], item["price"], item["icon"], i),
        )

    await db.commit()
