import json
import re
import secrets
from datetime import datetime, time

from pydantic import ValidationError

from app.services.departure_reminders import (
    ZONE, ReminderInput, cancel_reminder, create_reminder, list_reminders, next_departure,
)

PAGE_SIZE = 8
PICK_TTL = 900
DRAFT_TTL = 900
ICONS = {"home": "🏠", "school": "🏫", "university": "🎓", "work": "💼", "shop": "🛍"}
SCHEDULE_PROMPT = ("Reply with a departure time in Cambodia time, for example 07:30. "
                   "For a recurring reminder, use 07:30 | weekdays | 30. The last number is minutes before departure.")


def draft_key(telegram_id):
    return f"reminder-draft:{telegram_id}"


def button(text, callback):
    return {"text": text, "callback_data": f"chrok:{callback}"}


def map_button(text, url):
    return {"text": text, "web_app": {"url": url}}


def start_menu(site):
    return "What would you like to do in Chrok?", [
        [map_button("Open map", site)],
        [button("Saved places", "saved:0")],
        [button("Reminders", "schedule:list")],
    ]


async def place_menu(db, cache, telegram_id, site, uid, mode, page):
    rows = await db.fetch("""
        SELECT id, label, type FROM place_labels WHERE user_id=$1
        ORDER BY id DESC OFFSET $2 LIMIT $3
    """, uid, page * PAGE_SIZE, PAGE_SIZE + 1)
    keys = []
    for row in rows[:PAGE_SIZE]:
        icon = ICONS.get(row["type"])
        label = row["label"][:56]
        text = f"{icon} {label}" if icon else label
        key = (map_button(text, f"{site}/?routePlace={row['id']}")
               if mode == "saved" else button(text, f"label:{row['id']}"))
        keys.append([key])

    navigation = []
    if page > 0:
        navigation.append(button("Previous", f"{mode}:{page - 1}"))
    if len(rows) > PAGE_SIZE:
        navigation.append(button("Next", f"{mode}:{page + 1}"))
    if navigation:
        keys.append(navigation)
    if mode == "labels":
        pick = secrets.token_urlsafe(18)
        await cache.set(f"reminder-pick:{pick}", str(telegram_id), ex=PICK_TTL)
        keys.append([map_button("Pick a point on the map", f"{site}/?pickReminder={pick}")])
        keys.append([button("Back to reminders", "schedule:list")])
        return "Choose a destination for your reminder.", keys

    if not rows and page == 0:
        keys.append([map_button("Open map to save a place", site)])
    keys.append([button("Back to menu", "menu:open")])
    return ("Choose a saved place to open Directions." if rows else "No saved places on this page."), keys


async def reminders_menu(db, uid, notice=""):
    schedule = await list_reminders(db, uid)
    lines = [notice, "Your departure reminders (Cambodia time):"] if notice else ["Your departure reminders (Cambodia time):"]
    keys = [[button("New reminder", "labels:0")]]
    for i, item in enumerate(schedule, 1):
        departure = item["departure_at"].astimezone(ZONE).strftime("%d %b %H:%M")
        lines.append(f"{i}. {item['destination']} · {departure} · {item['repeat']}")
        keys.append([button(f"Cancel {i}. {item['destination'][:42]}", f"cancel:{item['id']}")])
    if not schedule:
        lines.append("No reminders scheduled.")
    keys.append([button("Back to menu", "menu:open")])
    return "\n".join(lines), keys


def wizard_key(telegram_id):
    return f"reminder-wizard:{telegram_id}"


async def wizard_screen(cache, telegram_id, uid, destination, *, pick=None, **choices):
    nonce = secrets.token_hex(6)
    key = wizard_key(telegram_id)
    value = json.dumps({"nonce": nonce, "uid": uid, "destination": destination, **choices})
    if pick is None:
        await cache.set(key, value, ex=DRAFT_TTL)
    else:
        # Bind the picker to its Telegram chat and consume it while saving the wizard.
        claimed = await cache.eval("""
            if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
            redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[3])
            redis.call('DEL', KEYS[1])
            return 1
        """, 2, f"reminder-pick:{pick}", key, str(telegram_id), value, DRAFT_TTL)
        if not claimed:
            return None
    def choice(text, code):
        return button(text, f"step:{nonce}{code}")

    if "hour" not in choices:
        text = f"{destination}\nChoose the hour of departure (Cambodia time)."
        keys = [[choice(f"{hour:02}:00", f"h{hour:02}") for hour in range(start, start + 4)] for start in range(0, 24, 4)]
    elif "minute" not in choices:
        hour = choices["hour"]
        text = f"{destination}\nChoose the minutes for {hour}:00."
        keys = [[choice(f"{hour}:{minute}", f"m{minute}") for minute in ("00", "15", "30", "45")]]
    elif "repeat" not in choices:
        text = f"{destination} · {choices['hour']}:{choices['minute']}\nHow often?"
        keys = [[choice("Once", "once"), choice("Daily", "daily"), choice("Weekdays", "week")]]
    else:
        clock = time.fromisoformat(f"{choices['hour']}:{choices['minute']}")
        when = next_departure(datetime.now(ZONE), clock, choices["repeat"]).strftime("%d %b %H:%M")
        text = f"Confirm reminder for {destination}\nNext departure: {when} (Cambodia time) · {choices['repeat']}\nNotify 30 minutes before departure."
        keys = [[choice("Save reminder", "save")]]
    keys.append([button("Back to reminders", "schedule:list")])
    return text, keys


async def wizard_step(db, cache, telegram_id, uid, value):
    key = wizard_key(telegram_id)
    raw = await cache.get(key)
    state = json.loads(raw) if raw else {}
    if state.get("uid") != uid or state.get("nonce") != value[:12]:
        return await reminders_menu(db, uid, "That menu has expired. Start a new reminder.")
    code = value[12:]
    choices = {k: state[k] for k in ("hour", "minute", "repeat") if k in state}
    if "hour" not in choices and re.fullmatch(r"h(?:[01][0-9]|2[0-3])", code):
        choices["hour"] = code[1:]
    elif "hour" in choices and "minute" not in choices and code in {"m00", "m15", "m30", "m45"}:
        choices["minute"] = code[1:]
    elif "minute" in choices and "repeat" not in choices and code in {"once", "daily", "week"}:
        choices["repeat"] = "weekdays" if code == "week" else code
    elif not (code == "save" and "repeat" in choices):
        return await reminders_menu(db, uid, "That button is no longer available.")

    consumed = await cache.eval("""
        if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
        redis.call('DEL', KEYS[1])
        return 1
    """, 1, key, raw)
    if not consumed:
        return await reminders_menu(db, uid, "That button has already been used.")
    destination = state["destination"]
    if code != "save":
        return await wizard_screen(cache, telegram_id, uid, destination, **choices)

    try:
        await create_reminder(db, uid, ReminderInput(
            destination=destination, time=f"{choices['hour']}:{choices['minute']}", repeat=choices["repeat"],
        ))
    except ValueError as exc:
        notice = {
            "reminder_duplicate": "That reminder is already scheduled.",
            "reminder_limit": "Cancel a reminder before adding more than 20.",
        }.get(str(exc), "The reminder could not be saved.")
    else:
        notice = f"Reminder saved for {destination}."
    return await reminders_menu(db, uid, notice)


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
