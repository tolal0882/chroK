import asyncio
import hmac
import json
import os
import re
import secrets
from typing import Literal
from urllib.error import URLError
from urllib.request import Request as TelegramRequest, urlopen

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from app.routes.auth import POLICY, create_user, digest, fail, guard, issue, limited, telegram_label

router = APIRouter(prefix="/auth/telegram", tags=["auth"])
COOKIE = "__Host-chrok-telegram"
SITE = "https://chrok.vercel.app"
TTL = 300
ID_PATTERN = r"[A-Za-z0-9_-]{24}"
VERIFIER_PATTERN = r"[A-Za-z0-9_-]{43}"


class Start(BaseModel):
    lang: Literal["en", "km"]


class Finish(BaseModel):
    verifier: str | None = Field(default=None, pattern=f"^{VERIFIER_PATTERN}$")


@router.post("/start", dependencies=[Depends(guard)])
async def start(request: Request, response: Response, payload: Start):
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


async def telegram_owner(conn, telegram_id):
    return await conn.fetchval("""
        SELECT user_id FROM auth_identities WHERE provider='telegram' AND subject=$1
    """, str(telegram_id))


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
    if not registered and await st.db.fetchval("SELECT id FROM users WHERE email=$1", f"{telegram_id}@telegram.chrok.local"):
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
                email = f"{telegram_id}@telegram.chrok.local"
                if action != "register" or await conn.fetchval("SELECT id FROM users WHERE email=$1", email):
                    return None
                username = "rider_" + secrets.token_hex(6)
                name = str(sender.get("first_name") or username)[:100]
                uid = await create_user(conn, name, username, email, "", "")
                await conn.execute("""
                    INSERT INTO auth_identities(provider,subject,user_id,account_label) VALUES('telegram',$1,$2,$3)
                """, str(telegram_id), uid, telegram_label(sender))
            else:
                label = telegram_label(sender)
                if label:
                    await conn.execute("""
                        UPDATE auth_identities SET account_label=$1
                        WHERE provider='telegram' AND subject=$2 AND account_label<>$1
                    """, label, str(telegram_id))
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

    callback = update.get("callback_query", {})
    sender = callback.get("from", {})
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
                "បានជោគជ័យ។ សូមត្រឡប់ទៅផ្ទាំង Chrok ដើម ដើម្បីបើកផែនទី។" if lang == "km"
                else "Success! Switch back to the original Chrok tab. It will open the map.",
            )
    return {"ok": True}
