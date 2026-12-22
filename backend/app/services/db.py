import logging
import asyncpg
import redis.asyncio as aioredis

logger = logging.getLogger("chrok.db")


async def init_postgres(database_url: str | None) -> asyncpg.Pool | None:
    if not database_url:
        return None
    try:
        pool = await asyncpg.create_pool(dsn=database_url, min_size=1, max_size=5, timeout=6.0)
        async with pool.acquire() as conn:
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id SERIAL PRIMARY KEY,
                    full_name TEXT NOT NULL DEFAULT '',
                    username TEXT NOT NULL,
                    email TEXT UNIQUE NOT NULL,
                    phone TEXT NOT NULL DEFAULT '',
                    password TEXT NOT NULL,
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                )
                """
            )
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS rainfall_logs (
                    id SERIAL PRIMARY KEY,
                    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    mm_per_hr DOUBLE PRECISION NOT NULL,
                    next_hour_mm_hr DOUBLE PRECISION NOT NULL,
                    bias_mm_hr DOUBLE PRECISION NOT NULL,
                    source TEXT NOT NULL
                )
                """
            )
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS user_events (
                    id SERIAL PRIMARY KEY,
                    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    session_id TEXT NOT NULL,
                    action TEXT NOT NULL,
                    lat DOUBLE PRECISION,
                    lng DOUBLE PRECISION,
                    payload TEXT NOT NULL DEFAULT '{}'
                );
                CREATE INDEX IF NOT EXISTS user_events_flood_reports ON user_events(occurred_at) WHERE action = 'flood_report';
                """
            )
            await conn.execute(
                """
                CREATE TABLE IF NOT EXISTS auth_sessions (
                    digest TEXT PRIMARY KEY,
                    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                    created_at TIMESTAMPTZ DEFAULT now(),
                    expires_at TIMESTAMPTZ NOT NULL
                );
                CREATE TABLE IF NOT EXISTS auth_identities (
                    provider TEXT NOT NULL,
                    subject TEXT NOT NULL,
                    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                    PRIMARY KEY(provider, subject),
                    UNIQUE(user_id, provider)
                );
                ALTER TABLE auth_identities ADD COLUMN IF NOT EXISTS account_label TEXT NOT NULL DEFAULT '';
                CREATE TABLE IF NOT EXISTS user_consents (
                    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                    version TEXT NOT NULL,
                    accepted_at TIMESTAMPTZ DEFAULT now(),
                    PRIMARY KEY(user_id, version)
                );
                CREATE TABLE IF NOT EXISTS telegram_signins (
                    id TEXT PRIMARY KEY,
                    browser_digest TEXT UNIQUE NOT NULL,
                    code TEXT NOT NULL,
                    lang TEXT NOT NULL,
                    policy TEXT NOT NULL,
                    telegram_id BIGINT,
                    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
                    consumed_at TIMESTAMPTZ,
                    expires_at TIMESTAMPTZ NOT NULL
                );
                CREATE TABLE IF NOT EXISTS place_labels (
                    id BIGSERIAL PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    place_key TEXT NOT NULL,
                    label TEXT NOT NULL,
                    name TEXT NOT NULL,
                    type TEXT NOT NULL,
                    latitude DOUBLE PRECISION NOT NULL,
                    longitude DOUBLE PRECISION NOT NULL,
                    UNIQUE(user_id, place_key)
                );
                ALTER TABLE place_labels ADD COLUMN IF NOT EXISTS custom_type TEXT;
                CREATE TABLE IF NOT EXISTS departure_reminders (
                    id BIGSERIAL PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    destination TEXT NOT NULL,
                    telegram_subject TEXT NOT NULL,
                    leave_time TIME NOT NULL,
                    repeat TEXT NOT NULL,
                    lead INTEGER NOT NULL,
                    lang TEXT NOT NULL,
                    departure_at TIMESTAMPTZ NOT NULL,
                    next_send_at TIMESTAMPTZ NOT NULL,
                    claim_until TIMESTAMPTZ NOT NULL DEFAULT '-infinity',
                    attempts INTEGER NOT NULL DEFAULT 0
                );
                CREATE INDEX IF NOT EXISTS departure_reminders_due ON departure_reminders(next_send_at);
                CREATE INDEX IF NOT EXISTS departure_reminders_user ON departure_reminders(user_id);
                CREATE INDEX IF NOT EXISTS telegram_signins_expiry ON telegram_signins(expires_at);
                CREATE UNIQUE INDEX IF NOT EXISTS users_phone_unique ON users(phone) WHERE phone <> '';
                CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique ON users(lower(username));
                CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique ON users(lower(email));
                """
            )
        logger.info("Connected to PostgreSQL and verified schema")
        return pool
    except Exception as exc:
        logger.warning("PostgreSQL unavailable, using in-memory fallback: %s", exc)
        return None


async def init_redis(redis_url: str | None) -> aioredis.Redis | None:
    if not redis_url:
        return None
    try:
        client = aioredis.from_url(redis_url, decode_responses=True, socket_connect_timeout=5)
        await client.ping()
        logger.info("Connected to Redis cache")
        return client
    except Exception as exc:
        logger.warning("Redis unavailable, using in-memory fallback: %s", exc)
        return None
