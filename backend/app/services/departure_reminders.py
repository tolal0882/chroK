import asyncio
import logging
import os
import re
from datetime import date as CalendarDate
from datetime import datetime, time, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel, Field, ValidationError

ZONE = ZoneInfo("Asia/Phnom_Penh")
logger = logging.getLogger("chrok.reminders")


class ReminderInput(BaseModel):
    destination: str = Field(min_length=1, max_length=120)
    time: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")
    date: CalendarDate | None = None
    repeat: Literal["once", "daily", "weekdays"] = "once"
    lead: Literal[0, 15, 30, 60] = 30
    lang: Literal["en", "km"] = "en"


def next_departure(now, leave_time, repeat, selected_date=None):
    now = now.astimezone(ZONE)
    current = selected_date or now.date()
    proposed = datetime.combine(current, leave_time, ZONE)
    if selected_date:
        if proposed <= now:
            raise ValueError("reminder_past")
        return proposed
    while proposed <= now or (repeat == "weekdays" and proposed.weekday() >= 5):
        proposed += timedelta(days=1)
    return proposed


async def list_reminders(db, uid):
    rows = await db.fetch("""
        SELECT id, destination, to_char(leave_time, 'HH24:MI') AS time, repeat, lead,
               departure_at, next_send_at
        FROM departure_reminders WHERE user_id=$1 ORDER BY next_send_at, id
    """, uid)
    return [dict(row) for row in rows]


async def create_reminder(db, uid, item):
    destination = " ".join(item.destination.split())
    if not destination or (item.date and item.repeat != "once"):
        raise ValueError("reminder_invalid")
    now = datetime.now(ZONE)
    leave_time = time.fromisoformat(item.time)
    departure = next_departure(now, leave_time, item.repeat, item.date)
    due = max(now, departure - timedelta(minutes=item.lead))
    async with db.acquire() as conn, conn.transaction():
        await conn.fetchval("SELECT id FROM users WHERE id=$1 FOR UPDATE", uid)
        subject = await conn.fetchval("""
            SELECT subject FROM auth_identities WHERE user_id=$1 AND provider='telegram'
        """, uid)
        if not subject:
            raise ValueError("telegram_not_linked")
        if await conn.fetchval("""
            SELECT EXISTS(SELECT 1 FROM departure_reminders
                WHERE user_id=$1 AND destination=$2 AND leave_time=$3 AND repeat=$4 AND lead=$5
                  AND ($4 <> 'once' OR departure_at=$6))
        """, uid, destination, leave_time, item.repeat, item.lead, departure):
            raise ValueError("reminder_duplicate")
        if await conn.fetchval("SELECT count(*) FROM departure_reminders WHERE user_id=$1", uid) >= 20:
            raise ValueError("reminder_limit")
        return await conn.fetchval("""
            INSERT INTO departure_reminders(user_id,destination,leave_time,repeat,lead,lang,departure_at,next_send_at,telegram_subject)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id
        """, uid, destination, leave_time, item.repeat, item.lead, item.lang, departure, due, subject)


async def cancel_reminder(db, uid, reminder_id):
    return await db.fetchval(
        "DELETE FROM departure_reminders WHERE id=$1 AND user_id=$2 RETURNING id", reminder_id, uid,
    ) is not None


def message_for(row):
    clock = row["departure_at"].astimezone(ZONE).strftime("%H:%M")
    place = row["destination"]
    if row["lang"] == "km":
        return f"Chrok · រំលឹកម៉ោងចេញ\nគម្រោងចេញទៅ {place} នៅម៉ោង {clock} (ម៉ោងកម្ពុជា)។\nhttps://chrok.vercel.app/"
    return f"Chrok departure reminder\nYour planned departure for {place} is at {clock} (Cambodia time).\nhttps://chrok.vercel.app/"


async def deliver_due(db, token, bot_call):
    rows = await db.fetch("""
        WITH due AS (
            SELECT id FROM departure_reminders
            WHERE next_send_at <= now() AND claim_until <= now()
            ORDER BY next_send_at LIMIT 12 FOR UPDATE SKIP LOCKED
        )
        UPDATE departure_reminders r
        SET claim_until=now()+interval '1 minute', attempts=attempts+1
        FROM due WHERE r.id=due.id RETURNING r.*
    """)

    async def deliver(row):
        now = datetime.now(ZONE)
        recipient = await db.fetchval("""
            SELECT i.subject FROM auth_identities i
            JOIN departure_reminders r ON r.user_id=i.user_id
            WHERE i.provider='telegram' AND i.subject=r.telegram_subject AND r.id=$1 AND r.claim_until=$2
        """, row["id"], row["claim_until"])
        fresh = now - row["next_send_at"] < timedelta(minutes=15)
        valid = recipient and re.fullmatch(r"[1-9][0-9]{0,15}", recipient)
        if valid and fresh:
            sent = await bot_call(token, "sendMessage", chat_id=int(recipient), text=message_for(row))
            if not sent and row["attempts"] < 3:
                return
        # Match the lease so a stale worker cannot overwrite a newer claim.
        if row["repeat"] == "once" or not valid:
            await db.execute("DELETE FROM departure_reminders WHERE id=$1 AND claim_until=$2",
                             row["id"], row["claim_until"])
        else:
            departure = next_departure(max(now, row["departure_at"]), row["leave_time"], row["repeat"])
            await db.execute("""
                UPDATE departure_reminders SET departure_at=$3,next_send_at=$4,
                    claim_until='-infinity',attempts=0 WHERE id=$1 AND claim_until=$2
            """, row["id"], row["claim_until"], departure, departure - timedelta(minutes=row["lead"]))

    await asyncio.gather(*(deliver(row) for row in rows))


async def reminder_loop(db, bot_call):
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    if db is None or not token:
        return
    while True:
        try:
            await deliver_due(db, token, bot_call)
        except Exception:
            logger.exception("Departure reminder delivery failed")
        await asyncio.sleep(10)


BOT_USAGE = (
    "Set a departure reminder (Cambodia time):\n"
    "/remind 07:30 | School | weekdays | 30\n"
    "Use once, daily or weekdays. The last number is minutes before departure (0, 15, 30 or 60). "
    "Use a date before the time for a specific day.\n"
    "/reminders shows your schedule. /cancelreminder ID cancels one."
)


async def bot_reminder_reply(db, uid, command, argument):
    if uid is None:
        return "Sign in to Chrok and link this Telegram account in Settings first. https://chrok.vercel.app/"
    if command == "/reminders":
        schedule = await list_reminders(db, uid)
        if not schedule:
            return "You have no departure reminders.\n" + BOT_USAGE
        lines = ["Your departure reminders (Cambodia time):"]
        for item in schedule:
            departure = item["departure_at"].astimezone(ZONE).strftime("%d %b %H:%M")
            lines.append(f"#{item['id']} · {item['destination']} · {departure} · {item['repeat']} · {item['lead']} min before")
        return "\n".join(lines) + "\n\n" + BOT_USAGE
    if command == "/cancelreminder":
        if not re.fullmatch(r"[1-9][0-9]{0,17}", argument):
            return "Use /reminders to find the ID, then /cancelreminder ID."
        removed = await cancel_reminder(db, uid, int(argument))
        return "Departure reminder cancelled." if removed else "No matching reminder. Use /reminders to see your schedule."
    if not argument:
        return BOT_USAGE

    pieces = [piece.strip() for piece in argument.split("|")]
    if not 2 <= len(pieces) <= 4:
        return BOT_USAGE
    when, destination, repeat, lead = (pieces + [""] * (4 - len(pieces)))
    date_text, separator, clock = when.rpartition(" ")
    try:
        reminder = ReminderInput(destination=destination, time=clock, date=date_text if separator else None,
                                 repeat=repeat or "once", lead=int(lead) if lead else 30)
        reminder_id = await create_reminder(db, uid, reminder)
    except ValidationError:
        return BOT_USAGE
    except ValueError as exc:
        return {
            "reminder_past": "Choose a departure time in the future.",
            "reminder_duplicate": "That reminder is already scheduled. Use /reminders to see it.",
            "reminder_limit": "You have 20 reminders. Cancel one before adding another.",
        }.get(str(exc), BOT_USAGE)
    return f"Departure reminder #{reminder_id} saved for {reminder.destination}. Use /reminders to see your schedule."
