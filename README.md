# Counta - Track Usage & Split Costs Easily

An offline-first Progressive Web App designed to track shared item usage and automatically split costs. Optimized for a 1270×720 touchscreen, it's ideal for shared offices, kitchens, or any environment where groups manage communal items like soda, water, beer, or draft beverages.

## Features

* **Tap-based interface** - users tap their tile to register items
* **Offline-first** - works without internet; syncs in the background when back online
* **Admin panel** - manage people, items, prices, and billing periods at `/admin`
* **Guest profiles** - create temporary guest accounts linked to a host
* **Leaderboard & Spin the wheel** - fun social layers

## Screenshot

![Homepage screenshot](docs/homepage_screenshot.png)

## Getting started

### Docker (recommended)

```bash
cp .env.example .env        # configure as needed
docker compose up --build
```

### Configuration

Copy `.env.example` to `.env` and adjust:

| Variable              | Default            | Description                                                         |
| --------------------- | ------------------ | ------------------------------------------------------------------- |
| `DATABASE_PATH`     | `data/counta.db` | Path to the SQLite database file                                    |
| `UPLOADS_PATH`      | `data/uploads`   | Path for uploaded photos, sounds, and icons                         |
| `CURRENCY`          | `€`             | Currency symbol shown in prices                                     |
| `CURRENCY_POSITION` | `left`           | Position of currency symbol:`left` (€1.50) or `right` (1.50€) |

Deploy to a server or directly on a local machine.

### Setting an admin password

On first visit to `/admin` you will be prompted to create an admin password. It can be changed later in the admin panel under **Settings**.

## License

MIT
