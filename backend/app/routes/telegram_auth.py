import asyncio
import hmac
import json
import os
import re
import secrets
import time
from typing import Literal
from urllib.error import URLError
from urllib.parse import parse_qsl
from urllib.request import Request as TelegramRequest, urlopen

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from app.routes.auth import (
    POLICY, account_profile, create_user, digest, fail, guard, issue, limited,
    session_key, telegram_label, verify_bearer_token,
)

from app.services.departure_reminders import (
    ReminderInput, bot_reminder_reply, cancel_reminder, create_reminder, list_reminders,
)

from app.services.place_bot import (
    button as menu_button, draft_key, looks_like_schedule, map_button,
    place_menu, reminders_menu, schedule_from_reply, start_menu, wizard_key, wizard_screen, wizard_step,
)
from app.services.place_labels import PickedPoint

router = APIRouter(prefix="/auth/telegram", tags=["auth"])
COOKIE = "__Host-chrok-telegram"
SITE = "https://chrok.vercel.app"
TTL = 300
ID_PATTERN = r"[A-Za-z0-9_-]{24}"
VERIFIER_PATTERN = r"[A-Za-z0-9_-]{43}"
MINI_APP_CLOCK_SKEW = 30


class TelegramLanguage(BaseModel):
    lang: Literal["en", "km"]


class Finish(BaseModel):
    verifier: str | None = Field(default=None, pattern=f"^{VERIFIER_PATTERN}$")


class MiniAppSignIn(BaseModel):
    init_data: str = Field(min_length=1, max_length=8192)
    intent: Literal["login", "register", "resume"] = "login"
    consent: str = Field(default="", max_length=32)


def mini_app_identity(init_data, token):
    pairs = parse_qsl(init_data, keep_blank_values=True, strict_parsing=True, errors="strict", max_num_fields=32)
    fields = dict(pairs)
    if len(fields) != len(pairs):
        raise ValueError
    proof = fields.pop("hash", "")
    if not re.fullmatch(r"[a-f0-9]{64}", proof):
        raise ValueError
    # Telegram's Mini Apps validation format differs from the legacy login widget.
    secret = hmac.digest(b"WebAppData", token.encode(), "sha256")
    signed = "\n".join(f"{name}={fields[name]}" for name in sorted(fields))
    expected = hmac.digest(secret, signed.encode(), "sha256").hex()
    if not hmac.compare_digest(expected, proof):
        raise ValueError
    auth_date = int(fields["auth_date"])
    if not -MINI_APP_CLOCK_SKEW <= time.time() - auth_date <= TTL:
        raise TimeoutError
    sender = json.loads(fields["user"])
    if not isinstance(sender, dict) or type(sender.get("id")) is not int or not 0 < sender["id"] < 2**52:
        raise ValueError
    return sender, proof


@router.post("/mini-app", dependencies=[Depends(guard)])
async def mini_app_sign_in(request: Request, response: Response, payload: MiniAppSignIn):
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    if not token:
        return fail("telegram_unavailable")
    try:
        sender, proof = mini_app_identity(payload.init_data, token)
    except TimeoutError:
        return fail("telegram_init_expired")
    except (ValueError, KeyError):
        return fail("invalid_identity")

    st = request.app.state.chrok
    telegram_id = sender["id"]
    if payload.intent == "resume":
        # Restore only an existing session for the Telegram account that opened the app.
        uid = await st.db.fetchval("""
            SELECT s.user_id
            FROM auth_sessions s
            JOIN auth_identities i ON i.user_id=s.user_id
            WHERE s.digest=$1 AND s.expires_at>now()
              AND i.provider='telegram' AND i.subject=$2
        """, session_key(request), str(telegram_id))
        account = await account_profile(st.db, uid) if uid is not None else None
        return {"ok": True, "account": account} if account else fail("not_signed_in")

    async with st.db.acquire() as conn, conn.transaction():
        await conn.execute("SELECT pg_advisory_xact_lock($1::bigint)", telegram_id)
        uid = await telegram_owner(conn, telegram_id)
        if uid is not None and payload.intent == "register":
            return fail("already_exists")
        if uid is None:
            email = telegram_email(telegram_id)
            if await conn.fetchval("SELECT id FROM users WHERE email=$1", email):
                return fail("link_required")
            if payload.intent != "register" or payload.consent != POLICY:
                return fail("consent_required")

        unused = await st.redis.set("auth:tg-mini:" + proof, "1", ex=TTL + MINI_APP_CLOCK_SKEW, nx=True)
        if uid is not None and await verify_bearer_token(request, conn) == uid:
            return {"ok": True}
        if not unused:
            return fail("used_identity")
        if uid is None:
            uid = await create_telegram_user(conn, sender)
        else:
            await refresh_telegram_label(conn, sender)
        return await issue(conn, request, response, uid)


@router.post("/start", dependencies=[Depends(guard)])
async def start(request: Request, response: Response, payload: TelegramLanguage):
    bot = os.getenv("TELEGRAM_BOT_USERNAME", "").lstrip("@")
    if not (re.fullmatch(r"[A-Za-z0-9_]{5,32}", bot) and os.getenv("TELEGRAM_BOT_TOKEN")
            and os.getenv("TELEGRAM_AUTH_WEBHOOK_SECRET")):
        return fail("telegram_unavailable")
    st = request.app.state.chrok
    if await limited(st.redis, "telegram-start:" + request.client.host, 12, 60):
        return fail("telegram_rate_limit")

    public_id = secrets.token_urlsafe(18)
    verifier = secrets.token_urlsafe(32)
    code = f"{secrets.randbelow(1_000_000):06d}"
    async with st.db.acquire() as conn, conn.transaction():
        await conn.execute("DELETE FROM telegram_signins WHERE expires_at <= now()")
        await conn.execute("""
            INSERT INTO telegram_signins(id,browser_digest,code,lang,policy,expires_at)
            VALUES($1,$2,$3,$4,$5,now()+$6*interval '1 second')
        """, public_id, digest(verifier), code, payload.lang, POLICY, TTL)

    if request.headers.get("x-chrok-session") == "cookie":
        response.set_cookie(COOKIE, verifier, max_age=TTL, secure=True, httponly=True, samesite="lax")
    return {"ok": True, "telegram": {
        "url": f"https://t.me/{bot}?start=chrok_{public_id}",
        "app_url": f"tg://resolve?domain={bot}&start=chrok_{public_id}",
        "verifier": verifier, "code": code, "expires_in": TTL,
    }}


@router.post("/finish", dependencies=[Depends(guard)])
async def finish(request: Request, response: Response, payload: Finish):
    cookie = request.cookies.get(COOKIE, "")
    verifier = payload.verifier or cookie
    if not re.fullmatch(VERIFIER_PATTERN, verifier):
        return fail("telegram_expired")

    st = request.app.state.chrok
    async with st.db.acquire() as conn, conn.transaction():
        row = await conn.fetchrow("""
            SELECT id,user_id,telegram_id FROM telegram_signins
            WHERE browser_digest=$1 AND expires_at>now() AND consumed_at IS NULL FOR UPDATE
        """, digest(verifier))
        if row is None:
            return fail("telegram_expired")
        if row["user_id"] is None:
            return fail("telegram_pending")
        if await telegram_owner(conn, row["telegram_id"]) != row["user_id"]:
            return fail("telegram_expired")
        await conn.execute("UPDATE telegram_signins SET consumed_at=now() WHERE id=$1", row["id"])
        if cookie == verifier:
            response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="lax")
        return await issue(conn, request, response, row["user_id"])


async def bot_call(token, method, **payload):
    def send():
        # Keep the bot token out of HTTP client logs and error responses.
        req = TelegramRequest(f"https://api.telegram.org/bot{token}/{method}",
                              data=json.dumps(payload).encode(),
                              headers={"Content-Type": "application/json"})
        try:
            with urlopen(req, timeout=5) as result:
                return json.load(result).get("ok", False)
        except (URLError, TimeoutError, ValueError):
            return False

    return await asyncio.to_thread(send)


def button(text, **action):
    return {"text": text, **action}


def signin_buttons(lang, public_id):
    label = "ចូលគណនី" if lang == "km" else "Sign in"
    return [[button(label, callback_data=f"chrok:login:{public_id}")]]


def already_registered(lang):
    return ("គណនី Telegram នេះបានចុះឈ្មោះរួចហើយ។ សូមចូលគណនី។" if lang == "km"
            else "This Telegram account is already registered with Chrok. Choose Sign in.")


async def send_message(token, chat_id, text, rows=()):
    markup = {"reply_markup": {"inline_keyboard": rows}} if rows else {}
    if not await bot_call(token, "sendMessage", chat_id=chat_id, text=text, **markup):
        raise HTTPException(502, "telegram_unavailable")


@router.post("/test-alert", dependencies=[Depends(guard)])
async def test_alert(request: Request, payload: TelegramLanguage):
    st = request.app.state.chrok
    uid = await verify_bearer_token(request, st.db)
    if uid is None:
        return fail("not_signed_in")
    recipient = await st.db.fetchval(
        "SELECT subject FROM auth_identities WHERE user_id=$1 AND provider='telegram'", uid,
    )
    if not recipient or not re.fullmatch(r"[1-9][0-9]{0,15}", recipient):
        return fail("telegram_not_linked")
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    if not token:
        return fail("telegram_unavailable")
    if await limited(st.redis, f"telegram-test-alert:{uid}", 1, 30):
        return fail("telegram_rate_limit")

    text = (
        "សារសាកល្បងពី Chrok។ ការផ្ញើសារទៅ Telegram ដំណើរការហើយ។ នេះជាសារសាកល្បងប៉ុណ្ណោះ។"
        if payload.lang == "km"
        else "Chrok test alert. Telegram delivery is working. This is only a test."
    )
    sent = await bot_call(token, "sendMessage", chat_id=int(recipient), text=text)
    return {"ok": True} if sent else fail("telegram_test_failed")


@router.get("/reminders", dependencies=[Depends(guard)])
async def reminders(request: Request):
    db = request.app.state.chrok.db
    uid = await verify_bearer_token(request, db)
    if uid is None:
        return fail("not_signed_in")
    return {"ok": True, "reminders": await list_reminders(db, uid)}


@router.post("/reminders", dependencies=[Depends(guard)])
async def add_reminder(request: Request, payload: ReminderInput):
    db = request.app.state.chrok.db
    uid = await verify_bearer_token(request, db)
    if uid is None:
        return fail("not_signed_in")
    try:
        await create_reminder(db, uid, payload)
    except ValueError as exc:
        return fail(str(exc))
    return {"ok": True, "reminders": await list_reminders(db, uid)}


@router.post("/reminders/{reminder_id}/cancel", dependencies=[Depends(guard)])
async def remove_reminder(request: Request, reminder_id: int):
    db = request.app.state.chrok.db
    uid = await verify_bearer_token(request, db)
    if uid is None:
        return fail("not_signed_in")
    if not 0 < reminder_id < 2**63 or not await cancel_reminder(db, uid, reminder_id):
        return fail("reminder_missing")
    return {"ok": True, "reminders": await list_reminders(db, uid)}


class ReminderMapPick(PickedPoint):
    ticket: str = Field(pattern=f"^{ID_PATTERN}$")
    init_data: str = Field(min_length=1, max_length=8192)
    name: str = Field(min_length=1, max_length=120)


@router.post("/reminders/pick", dependencies=[Depends(guard)])
async def pick_reminder_point(request: Request, payload: ReminderMapPick):
    st = request.app.state.chrok
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    if not token:
        return fail("telegram_unavailable")
    try:
        sender, _ = mini_app_identity(payload.init_data, token)
    except (ValueError, KeyError, TimeoutError):
        return fail("invalid_identity")
    telegram_id = sender["id"]
    uid = await telegram_owner(st.db, telegram_id)
    if uid is None:
        return fail("telegram_not_linked")
    coordinates = f"{payload.point[0]:.5f}, {payload.point[1]:.5f}"
    destination = " ".join(payload.name.split()) or coordinates
    menu = await wizard_screen(st.redis, telegram_id, uid, destination, pick=payload.ticket)
    if menu is None:
        return fail("reminder_pick_expired")
    text, rows = menu
    prompted = await bot_call(token, "sendMessage", chat_id=telegram_id, text=text, reply_markup={"inline_keyboard": rows})
    return {"ok": True, "botPrompted": prompted}


class SavedRoutePlace(BaseModel):
    init_data: str = Field(min_length=1, max_length=8192)
    place_id: str = Field(pattern=r"^[1-9][0-9]{0,17}$")


@router.post("/saved-route-place", dependencies=[Depends(guard)])
async def saved_route_place(request: Request, payload: SavedRoutePlace):
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    if not token:
        return fail("telegram_unavailable")
    try:
        sender, _ = mini_app_identity(payload.init_data, token)
    except (ValueError, KeyError, TimeoutError):
        return fail("invalid_identity")
    db = request.app.state.chrok.db
    row = await db.fetchrow("""
        SELECT label, name, type, latitude, longitude
        FROM place_labels JOIN auth_identities USING (user_id)
        WHERE provider='telegram' AND subject=$1 AND place_labels.id=$2
    """, str(sender["id"]), int(payload.place_id))
    if row is None:
        return fail("place_missing")
    return {"ok": True, "placeLabels": [{
        "label": row["label"], "name": row["name"], "type": row["type"],
        "point": [row["latitude"], row["longitude"]],
    }]}


async def telegram_owner(conn, telegram_id):
    return await conn.fetchval("""
        SELECT user_id FROM auth_identities WHERE provider='telegram' AND subject=$1
    """, str(telegram_id))


def telegram_email(telegram_id):
    return f"{telegram_id}@telegram.chrok.local"


async def create_telegram_user(conn, sender):
    telegram_id = sender["id"]
    username = "rider_" + secrets.token_hex(6)
    names = (part for key in ("first_name", "last_name") if isinstance(part := sender.get(key), str))
    name = " ".join(names).strip()[:100] or username
    uid = await create_user(conn, name, username, telegram_email(telegram_id), "", "")
    await conn.execute("""
        INSERT INTO auth_identities(provider,subject,user_id,account_label) VALUES('telegram',$1,$2,$3)
    """, str(telegram_id), uid, telegram_label(sender))
    return uid


async def refresh_telegram_label(conn, sender):
    label = telegram_label(sender)
    if label:
        await conn.execute("""
            UPDATE auth_identities SET account_label=$1
            WHERE provider='telegram' AND subject=$2 AND account_label<>$1
        """, label, str(sender["id"]))

async def prompt(st, token, sender, public_id):
    telegram_id = sender["id"]
    row = await st.db.fetchrow("""
        UPDATE telegram_signins SET telegram_id=$2
        WHERE id=$1 AND expires_at>now() AND user_id IS NULL
          AND (telegram_id IS NULL OR telegram_id=$2)
        RETURNING code,lang
    """, public_id, telegram_id)
    if row is None:
        return await send_message(token, telegram_id, "Open Chrok again to start a new Telegram sign-in.")

    registered = await telegram_owner(st.db, telegram_id) is not None
    km = row["lang"] == "km"
    if not registered and await st.db.fetchval("SELECT id FROM users WHERE email=$1", telegram_email(telegram_id)):
        text = ("គណនី Telegram នេះត្រូវបានផ្ដាច់។ សូមចូល Chrok តាមវិធីមួយទៀត ហើយភ្ជាប់ Telegram ក្នុងការកំណត់។"
                if km else "This Telegram account was disconnected. Sign in another way, then reconnect Telegram in Settings.")
        return await send_message(token, telegram_id, text)
    text = (f"លេខកូដ Chrok៖ {row['code']}។ បន្ត ប្រសិនបើលេខកូដត្រូវគ្នានឹងលេខនៅលើគេហទំព័រ Chrok។"
            if km else f"Chrok code: {row['code']}. Continue only if it matches the code on your Chrok page.")
    if registered:
        text += "\n\n" + already_registered(row["lang"])
        rows = signin_buttons(row["lang"], public_id)
    else:
        text += ("\n\nសូមអានលក្ខខណ្ឌ និងគោលការណ៍ឯកជនភាពមុនបង្កើតគណនី។" if km
                 else "\n\nRead the Terms and Privacy Policy before creating a Chrok account.")
        rows = [
            [button("លក្ខខណ្ឌ" if km else "Terms", url=f"{SITE}/?document=terms&lang={row['lang']}"),
             button("ឯកជនភាព" if km else "Privacy Policy", url=f"{SITE}/?document=privacy&lang={row['lang']}")],
            [button("យល់ព្រម និងបង្កើតគណនី" if km else "Agree and register", callback_data=f"chrok:register:{public_id}")],
        ]
    await send_message(token, telegram_id, text, rows)


async def approve(st, sender, public_id, action):
    telegram_id = sender["id"]
    async with st.db.acquire() as conn, conn.transaction():
        row = await conn.fetchrow("""
            SELECT lang,policy,user_id FROM telegram_signins
            WHERE id=$1 AND telegram_id=$2 AND expires_at>now() FOR UPDATE
        """, public_id, telegram_id)
        if row is None or row["policy"] != POLICY:
            return None
        if row["user_id"] is None:
            # Serialize concurrent registrations for this Telegram account.
            await conn.execute("SELECT pg_advisory_xact_lock($1::bigint)", telegram_id)
            uid = await telegram_owner(conn, telegram_id)
            if uid is not None and action == "register":
                return row["lang"], True
            if uid is None:
                if action != "register" or await conn.fetchval("SELECT id FROM users WHERE email=$1", telegram_email(telegram_id)):
                    return None
                uid = await create_telegram_user(conn, sender)
            else:
                await refresh_telegram_label(conn, sender)
            await conn.execute("UPDATE telegram_signins SET user_id=$2 WHERE id=$1", public_id, uid)
        return row["lang"], False


def private_sender(message, sender):
    chat = message.get("chat", {})
    return chat.get("type") == "private" and type(sender.get("id")) is int and chat.get("id") == sender["id"]


@router.post("/webhook")
async def webhook(request: Request):
    secret = os.getenv("TELEGRAM_AUTH_WEBHOOK_SECRET", "")
    token = os.getenv("TELEGRAM_BOT_TOKEN", "")
    received = request.headers.get("x-telegram-bot-api-secret-token", "")
    if not secret or not token or not hmac.compare_digest(secret.encode(), received.encode()):
        raise HTTPException(403, "invalid_webhook")
    st = request.app.state.chrok
    if st.db is None:
        raise HTTPException(503, "unavailable")

    update = await request.json()
    message = update.get("message", {})
    sender = message.get("from", {})
    match = re.fullmatch(rf"/start chrok_({ID_PATTERN})", message.get("text", ""))
    if match and private_sender(message, sender):
        await prompt(st, token, sender, match[1])

    text = message.get("text", "")
    command, _, argument = text.partition(" ")
    command = command.split("@", 1)[0]
    if command == "/start" and not argument.strip() and private_sender(message, sender) and st.redis is not None:
        telegram_id = sender["id"]
        if not await limited(st.redis, f"place-bot:{telegram_id}", 30, 60):
            await st.redis.delete(draft_key(telegram_id), wizard_key(telegram_id))
            menu_text, rows = start_menu(SITE)
            await send_message(token, telegram_id, menu_text, rows)

    if looks_like_schedule(text) and private_sender(message, sender) and st.redis is not None:
        telegram_id = sender["id"]
        if not await limited(st.redis, f"place-bot:{telegram_id}", 30, 60):
            uid = await telegram_owner(st.db, telegram_id)
            if uid is not None:
                reply = await schedule_from_reply(st.db, st.redis, uid, telegram_id, text.strip())
                if reply:
                    await send_message(token, telegram_id, reply)

    if command in {"/remind", "/reminders", "/cancelreminder"} and private_sender(message, sender):
        uid = await telegram_owner(st.db, sender["id"])
        if st.redis is not None and await limited(st.redis, f"reminder-bot:{sender['id']}", 10, 60):
            return {"ok": True}
        reply = await bot_reminder_reply(st.db, uid, command, argument.strip())
        await send_message(token, sender["id"], reply)

    callback = update.get("callback_query", {})
    sender = callback.get("from", {})
    action = re.fullmatch(r"chrok:(saved|labels|label|menu|schedule|step|cancel|remove):([a-z0-9]{1,18})", callback.get("data", ""))
    if action and private_sender(callback.get("message", {}), sender) and st.redis is not None:
        telegram_id = sender["id"]
        await bot_call(token, "answerCallbackQuery", callback_query_id=callback["id"])
        if await limited(st.redis, f"place-bot:{telegram_id}", 30, 60):
            return {"ok": True}
        uid = await telegram_owner(st.db, telegram_id)
        kind, value = action.groups()
        if kind == "menu":
            await st.redis.delete(wizard_key(telegram_id))
            reply, rows = start_menu(SITE)
        elif uid is None:
            reply = "Sign in inside Chrok to sync saved places and schedule reminders."
            rows = [[map_button("Open map", SITE)], [menu_button("Back to menu", "menu:open")]]
        elif kind in {"saved", "labels"} and value.isdigit() and int(value) < 25:
            reply, rows = await place_menu(st.db, st.redis, telegram_id, SITE, uid, kind, int(value))
        elif kind == "label" and value.isdigit():
            label = await st.db.fetchval("SELECT label FROM place_labels WHERE user_id=$1 AND id=$2", uid, int(value))
            if label:
                reply, rows = await wizard_screen(st.redis, telegram_id, uid, label)
            else:
                reply, rows = await place_menu(st.db, st.redis, telegram_id, SITE, uid, "labels", 0)
                reply = f"That label is no longer saved.\n\n{reply}"
        elif kind == "schedule":
            await st.redis.delete(wizard_key(telegram_id))
            reply, rows = await reminders_menu(st.db, uid)
        elif kind == "step":
            reply, rows = await wizard_step(st.db, st.redis, telegram_id, uid, value)
        elif kind == "cancel" and value.isdigit():
            item = next((r for r in await list_reminders(st.db, uid) if r["id"] == int(value)), None)
            if item:
                reply, rows = f"Cancel the reminder for {item['destination']}?", [
                    [menu_button("Confirm cancellation", f"remove:{value}")], [menu_button("Keep reminder", "schedule:list")],
                ]
            else:
                reply, rows = await reminders_menu(st.db, uid, "That reminder is no longer scheduled.")
        elif kind == "remove" and value.isdigit():
            removed = await cancel_reminder(st.db, uid, int(value))
            reply, rows = await reminders_menu(st.db, uid, "Reminder cancelled." if removed else "That reminder is no longer scheduled.")
        else:
            return {"ok": True}
        await send_message(token, telegram_id, reply, rows)
        return {"ok": True}

    match = re.fullmatch(rf"chrok:(login|register):({ID_PATTERN})", callback.get("data", ""))
    if match and private_sender(callback.get("message", {}), sender):
        result = await approve(st, sender, match[2], match[1])
        await bot_call(token, "answerCallbackQuery", callback_query_id=callback["id"])
        if result is None:
            await send_message(token, sender["id"], "Open Chrok again to start a new Telegram sign-in.")
        else:
            lang, duplicate = result
            if duplicate:
                await send_message(token, sender["id"], already_registered(lang), signin_buttons(lang, match[2]))
                return {"ok": True}
            await send_message(
                token, sender["id"],
                "បានបញ្ជាក់។ ផ្ទាំង Chrok ដើមរបស់អ្នកនឹងបញ្ចប់ការចូលគណនីដោយស្វ័យប្រវត្តិ។" if lang == "km"
                else "Approved. Your original Chrok tab will finish signing you in automatically.",
            )
    return {"ok": True}
