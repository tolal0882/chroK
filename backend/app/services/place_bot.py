import re
import secrets

from pydantic import ValidationError

from app.services.departure_reminders import ReminderInput, create_reminder

PAGE_SIZE = 8
PICK_TTL = 900
DRAFT_TTL = 900
ICONS = {"home": "🏠", "school": "🏫", "university": "🎓", "work": "💼", "shop": "🛍"}
SCHEDULE_PROMPT = ("Reply with a departure time in Cambodia time, for example 07:30. "
                   "For a recurring reminder, use 07:30 | weekdays | 30. The last number is minutes before departure.")


def draft_key(telegram_id):
    return f"reminder-draft:{telegram_id}"


async def start_menu(db, cache, telegram_id, site, uid, page=0):
    if uid is None:
        return "Sign in to Chrok with this Telegram account to sync your labels and schedule reminders.", [
            [{"text": "Open Chrok", "web_app": {"url": site}}],
        ]

    rows = await db.fetch("""
        SELECT id, label, type FROM place_labels WHERE user_id=$1
        ORDER BY id DESC OFFSET $2 LIMIT $3
    """, uid, page * PAGE_SIZE, PAGE_SIZE + 1)
    keys = []
    for row in rows[:PAGE_SIZE]:
        icon = ICONS.get(row["type"])
        label = row["label"][:56]
        keys.append([{"text": f"{icon} {label}" if icon else label,
                      "callback_data": f"chrok:label:{row['id']}"}])

    navigation = []
    if page > 0:
        navigation.append({"text": "Previous", "callback_data": f"chrok:labels:{page - 1}"})
    if len(rows) > PAGE_SIZE:
        navigation.append({"text": "Next", "callback_data": f"chrok:labels:{page + 1}"})
    if navigation:
        keys.append(navigation)

    pick = secrets.token_urlsafe(18)
    await cache.set(f"reminder-pick:{pick}", str(telegram_id), ex=PICK_TTL)
    keys.extend([
        [{"text": "Pick a point on the map", "web_app": {"url": f"{site}/?pickReminder={pick}"}}],
        [{"text": "View my reminders", "callback_data": "chrok:schedule:list"}],
    ])
    if rows:
        return "Choose a saved label or pick a point on the map for your departure reminder.", keys
    if page > 0:
        return "There are no saved labels on this page.", keys
    return "Save a label in Chrok to use it here, or pick a point on the map.", keys


async def accept_map_pick(cache, pick, telegram_id, destination):
    # Validate the private chat binding and consume the picker ticket atomically.
    return bool(await cache.eval("""
        if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
        redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[3])
        redis.call('DEL', KEYS[1])
        return 1
    """, 2, f"reminder-pick:{pick}", draft_key(telegram_id), str(telegram_id), destination, DRAFT_TTL))


def scheduling_prompt(destination):
    return f"Destination: {destination}\n\n{SCHEDULE_PROMPT}"


async def schedule_from_reply(db, cache, uid, telegram_id, message):
    key = draft_key(telegram_id)
    selected = await cache.get(key)
    if not selected:
        return None
    parts = [part.strip() for part in message.split("|")]
    if not 1 <= len(parts) <= 3:
        return SCHEDULE_PROMPT
    when, repeat, lead = parts + [""] * (3 - len(parts))
    day, space, clock = when.rpartition(" ")
    try:
        item = ReminderInput(destination=selected, time=clock.zfill(5), date=day if space else None,
                             repeat=repeat or "once", lead=int(lead) if lead else 30)
    except (ValidationError, ValueError):
        return SCHEDULE_PROMPT

    reserved = await cache.eval("""
        if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
        redis.call('DEL', KEYS[1])
        return 1
    """, 1, key, selected)
    if not reserved:
        return "Choose the destination again from /start."
    try:
        reminder_id = await create_reminder(db, uid, item)
    except ValueError as exc:
        await cache.set(key, selected, ex=DRAFT_TTL, nx=True)
        return {
            "reminder_past": "Choose a departure time in the future.",
            "reminder_duplicate": "That reminder is already scheduled.",
            "reminder_limit": "Cancel a reminder before adding more than 20.",
        }.get(str(exc), SCHEDULE_PROMPT)
    return f"Departure reminder #{reminder_id} saved for {selected}. Use /reminders to view it."


def looks_like_schedule(message):
    return bool(re.match(r"^(?:\d{4}-\d{2}-\d{2} )?\d{1,2}:\d", message.strip()))
