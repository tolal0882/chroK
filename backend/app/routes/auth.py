import asyncio
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from typing import Literal

import asyncpg
import httpx
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, InvalidHashError
from email_validator import validate_email, EmailNotValidError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2 import id_token
from pydantic import BaseModel, Field

POLICY = "2026-12-20"
COOKIE = "__Host-chrok"
hasher = PasswordHasher(memory_cost=19456, time_cost=2, parallelism=1)
hash_slots = asyncio.Semaphore(4)


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def fail(code):
    return {"ok": False, "code": code}


async def limited(cache, key, maximum, seconds):
    count = await cache.eval("""
        local n = redis.call('INCR', KEYS[1])
        if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
        return n
    """, 1, "auth:limit:" + digest(key), seconds)
    return count > maximum


async def guard(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    state = request.app.state.chrok
    if state.db is None or state.redis is None:
        raise HTTPException(503, "unavailable")
    if request.method == "POST":
        if request.headers.get("x-chrok-auth") != "1":
            raise HTTPException(403, "invalid_request")
        if await limited(state.redis, "ip:" + request.client.host, 60, 60):
            raise HTTPException(429, "rate_limit")


router = APIRouter(prefix="/auth", tags=["auth"], dependencies=[Depends(guard)])


class Credentials(BaseModel):
    method: Literal["email", "phone"]
    identifier: str = Field(max_length=254)
    secret: str = Field(max_length=512)


class Registration(BaseModel):
    full_name: str = Field(max_length=100)
    username: str = Field(pattern=r"^[a-zA-Z0-9_]{3,24}$")
    email: str = ""
    phone: str = ""
    password: str = Field(max_length=512)
    consent: str


class Recovery(BaseModel):
    method: Literal["email", "phone"]
    target: str = Field(max_length=254)


class Challenge(BaseModel):
    challenge: str = Field(pattern=r"^[a-f0-9]{64}$")


class Verification(Challenge):
    code: str = Field(pattern=r"^[0-9]{6}$")


class Reset(BaseModel):
    secret: str = Field(max_length=512)
    reset_token: str = Field(pattern=r"^[a-f0-9]{64}$")


def destination(method, raw):
    if method == "phone":
        digits = re.sub(r"[ ()-]", "", raw)
        match = re.fullmatch(r"(?:\+?855|0)?([1-9][0-9]{7,8})", digits)
        return match[1] if match else ""
    try:
        return validate_email(raw.strip(), check_deliverability=False).normalized.lower()
    except EmailNotValidError:
        return ""


def strong(value):
    return len(value) >= 15 and all(re.search(rule, value) for rule in
                                    ("[A-Z]", "[a-z]", "[0-9]", "[!@#$%^&*]"))


async def hash_password(value):
    async with hash_slots:
        return await asyncio.to_thread(hasher.hash, value)


def matches(stored, value):
    try:
        if stored.startswith("scrypt$"):
            _, salt, expected = stored.split("$")
            result = hashlib.scrypt(value.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1, dklen=32)
            return hmac.compare_digest(result.hex(), expected)
        return hasher.verify(stored, value)
    except (VerificationError, InvalidHashError, ValueError):
        return False


def session_key(request):
    token = request.cookies.get(COOKIE) or request.headers.get("authorization", "").removeprefix("Bearer ")
    return digest(token)


async def verify_bearer_token(request, db=None):
    if db is None:
        db = request.app.state.chrok.db
    if db is not None:
        return await db.fetchval("SELECT user_id FROM auth_sessions WHERE digest=$1 AND expires_at>now()",
                                 session_key(request))


async def account_profile(db, uid):
    row = await db.fetchrow("""
        SELECT coalesce(nullif(trim(full_name), ''), username) AS display_name,
               coalesce(jsonb_object_agg(provider, account_label)
                        FILTER (WHERE provider IS NOT NULL), '{}'::jsonb) AS connections
        FROM users LEFT JOIN auth_identities ON user_id=id
        WHERE id=$1 GROUP BY id
    """, uid)
    if row is None:
        return None
    return {"displayName": row["display_name"], "connections": json.loads(row["connections"])}


async def recent_account(conn, request):
    uid = await conn.fetchval("""
        SELECT user_id FROM auth_sessions WHERE digest=$1 AND expires_at>now()
          AND created_at>now()-interval '10 minutes' FOR UPDATE
    """, session_key(request))
    if uid is None:
        return None
    # Serialize provider changes for the user so two requests cannot remove the last providers together.
    return await conn.fetchrow("SELECT id,password FROM users WHERE id=$1 FOR NO KEY UPDATE", uid)


async def issue(conn, request, response, uid):
    ttl = request.app.state.chrok.cfg.jwt_ttl_seconds
    token = secrets.token_urlsafe(32)
    await conn.execute("DELETE FROM auth_sessions WHERE expires_at <= now() OR digest=$1", session_key(request))
    await conn.execute("INSERT INTO auth_sessions(digest,user_id,expires_at) VALUES($1,$2,now()+$3*interval '1 second')",
                       digest(token), uid, ttl)
    if request.headers.get("x-chrok-session") == "cookie":
        response.set_cookie(COOKIE, token, max_age=ttl, secure=True, httponly=True, samesite="lax")
        return {"ok": True}
    return {"ok": True, "access_token": token}


@router.post("/logout")
async def logout(request: Request, response: Response):
    await request.app.state.chrok.db.execute("DELETE FROM auth_sessions WHERE digest=$1", session_key(request))
    response.delete_cookie(COOKIE, secure=True, httponly=True, samesite="lax")
    return {"ok": True}


@router.get("/session")
async def session(request: Request):
    uid = await verify_bearer_token(request)
    if uid is None:
        return fail("not_signed_in")
    account = await account_profile(request.app.state.chrok.db, uid)
    return {"ok": True, "account": account} if account else fail("not_signed_in")


class DisconnectProvider(BaseModel):
    provider: Literal["google", "telegram"]


@router.post("/disconnect")
async def disconnect(request: Request, payload: DisconnectProvider):
    st = request.app.state.chrok
    async with st.db.acquire() as conn, conn.transaction():
        user = await recent_account(conn, request)
        if user is None:
            return fail("reauth_required")
        uid = user["id"]
        providers = await conn.fetch("SELECT provider FROM auth_identities WHERE user_id=$1", uid)
        connected = {row["provider"] for row in providers}
        if payload.provider in connected:
            if not user["password"] and len(connected) == 1:
                return fail("last_sign_in_method")
            await conn.execute("DELETE FROM auth_identities WHERE user_id=$1 AND provider=$2", uid, payload.provider)
            if payload.provider == "telegram":
                await conn.execute("DELETE FROM departure_reminders WHERE user_id=$1", uid)
        return {"ok": True, "account": await account_profile(conn, uid)}


async def find_user(db, method, target):
    if method == "phone":
        return await db.fetchrow("SELECT id,password FROM users WHERE phone=$1 AND phone<>''", target)
    return await db.fetchrow("SELECT id,password FROM users WHERE lower(email)=$1", target)


@router.post("/login")
async def login(request: Request, response: Response, payload: Credentials):
    st = request.app.state.chrok
    target = destination(payload.method, payload.identifier)
    if not target or await limited(st.redis, "login:" + target, 10, 300):
        return fail("invalid_credentials")
    row = await find_user(st.db, payload.method, target)
    async with hash_slots:
        if not row or not await asyncio.to_thread(matches, row["password"], payload.secret):
            return fail("invalid_credentials")
    async with st.db.acquire() as conn, conn.transaction():
        if not await conn.fetchval("SELECT id FROM users WHERE id=$1 AND password=$2 FOR UPDATE", *row.values()):
            return fail("invalid_credentials")
        if row["password"].startswith("scrypt$"):
            await conn.execute("UPDATE users SET password=$1 WHERE id=$2", await hash_password(payload.secret), row["id"])
        return await issue(conn, request, response, row["id"])


def sms_enabled():
    return os.getenv("BREVO_ENABLE_SMS") == "true" and bool(os.getenv("BREVO_SMS_SENDER"))


@router.get("/providers")
async def providers():
    return {"sms": sms_enabled(), "google": os.getenv("GOOGLE_CLIENT_ID"),
            "telegram": os.getenv("TELEGRAM_BOT_USERNAME") if os.getenv("TELEGRAM_BOT_TOKEN") else None,
            "contact": os.getenv("PRIVACY_CONTACT")}


async def deliver(st, record, code):
    target = record["target"]
    purpose = "password reset" if record.get("uid") else "registration"
    message = f"CHROK {purpose} code: {code}. Expires in 60 seconds. Never share this code."
    if record["method"] == "phone":
        path = "transactionalSMS/sms"
        body = {"sender": os.environ["BREVO_SMS_SENDER"], "recipient": "855" + target,
                "content": message, "type": "transactional"}
    else:
        path = "smtp/email"
        body = {"sender": {"email": os.environ["BREVO_SENDER"], "name": "CHROK"},
                "to": [{"email": target}], "subject": "CHROK verification", "textContent": message}
    result = await st.http.post("https://api.brevo.com/v3/" + path, json=body,
                                headers={"api-key": os.environ["BREVO_API_KEY"]}, timeout=8)
    result.raise_for_status()


async def send(st, record, challenge):
    cache = st.redis
    target = record["target"]
    if record["method"] == "phone" and not sms_enabled():
        return fail("sms_disabled")
    if await limited(cache, "send:" + target, 5, 3600):
        return fail("rate_limit")
    if not await cache.set("auth:cool:" + digest(target), "1", ex=60, nx=True):
        return fail("rate_limit")
    code = f"{secrets.randbelow(1000000):06d}"
    if not record.get("unknown"):
        try:
            await deliver(st, record, code)
        except (KeyError, httpx.HTTPError):
            return fail("delivery_failed")
    key = "auth:" + challenge
    async with cache.pipeline() as pipe:
        if not record.get("unknown"):
            pipe.set(key + ":otp", digest(challenge + code), ex=60)
        pipe.set(key, json.dumps(record), ex=900)
        pipe.delete(key + ":tries")
        await pipe.execute()
    return {"ok": True, "challenge": challenge}


@router.post("/register")
async def register(request: Request, payload: Registration):
    st = request.app.state.chrok
    if payload.consent != POLICY or len(payload.full_name.strip()) < 2 or bool(payload.email) == bool(payload.phone):
        return fail("invalid_registration")
    if not strong(payload.password):
        return fail("weak_password")
    method = "email" if payload.email else "phone"
    target = destination(method, payload.email or payload.phone)
    if not target:
        return fail("invalid_target")
    if await find_user(st.db, method, target) or await st.db.fetchval(
            "SELECT id FROM users WHERE lower(username)=lower($1)", payload.username):
        return fail("already_exists")
    record = dict(method=method, target=target, name=payload.full_name.strip(), username=payload.username,
                  password=await hash_password(payload.password), consent=payload.consent)
    return await send(st, record, secrets.token_hex(32))


@router.post("/recover")
async def recover(request: Request, payload: Recovery):
    st = request.app.state.chrok
    target = destination(payload.method, payload.target)
    if not target:
        return fail("invalid_target")
    row = await find_user(st.db, payload.method, target)
    record = dict(method=payload.method, target=target, uid=row["id"] if row else None, unknown=not row)
    return await send(st, record, secrets.token_hex(32))


@router.post("/resend")
async def resend(request: Request, payload: Challenge):
    st = request.app.state.chrok
    key = "auth:" + payload.challenge
    raw = await st.redis.get(key)
    if not raw or await st.redis.exists(key + ":otp"):
        return fail("expired_or_active")
    return await send(st, json.loads(raw), payload.challenge)


# Compare, count and consume together across workers. A fifth miss retires this code.
CONSUME = """
local expected = redis.call('GET', KEYS[2])
if not expected then return nil end
if expected ~= ARGV[1] then
    local tries = redis.call('INCR', KEYS[3])
    redis.call('EXPIRE', KEYS[3], 60)
    if tries >= 5 then redis.call('DEL', KEYS[2]) end
    return nil
end
local pending = redis.call('GET', KEYS[1])
redis.call('DEL', KEYS[1], KEYS[2], KEYS[3])
return pending
"""


async def create_user(conn, name, username, email, phone, password):
    uid = await conn.fetchval("""
        INSERT INTO users(full_name,username,email,phone,password)
        VALUES($1,$2,$3,$4,$5) RETURNING id
    """, name, username, email, phone, password)
    await conn.execute("INSERT INTO user_consents(user_id,version) VALUES($1,$2)", uid, POLICY)
    return uid


@router.post("/verify")
async def verify(request: Request, response: Response, payload: Verification):
    st = request.app.state.chrok
    key = "auth:" + payload.challenge
    raw = await st.redis.eval(CONSUME, 3, key, key + ":otp", key + ":tries",
                              digest(payload.challenge + payload.code))
    if not raw:
        return fail("invalid_code")
    record = json.loads(raw)
    if record.get("uid"):
        token = secrets.token_hex(32)
        await st.redis.set("auth:reset:" + digest(token), record["uid"], ex=600)
        return {"ok": True, "reset_token": token}
    if record["consent"] != POLICY:
        return fail("expired")
    phone = record["target"] if record["method"] == "phone" else ""
    email = f"{phone}@phone.chrok.local" if phone else record["target"]
    try:
        async with st.db.acquire() as conn, conn.transaction():
            uid = await create_user(conn, record["name"], record["username"], email, phone, record["password"])
            return await issue(conn, request, response, uid)
    except asyncpg.UniqueViolationError:
        return fail("already_exists")


@router.post("/reset")
async def reset(request: Request, payload: Reset):
    st = request.app.state.chrok
    if not strong(payload.secret):
        return fail("weak_password")
    uid = await st.redis.getdel("auth:reset:" + digest(payload.reset_token))
    if not uid:
        return fail("invalid_reset_token")
    password = await hash_password(payload.secret)
    async with st.db.acquire() as conn, conn.transaction():
        await conn.execute("UPDATE users SET password=$1 WHERE id=$2", password, int(uid))
        await conn.execute("DELETE FROM auth_sessions WHERE user_id=$1", int(uid))
    return {"ok": True}


class Social(BaseModel):
    provider: Literal["google", "telegram"]
    credential: str | dict[str, str | int]
    consent: str = ""
    link: bool = False


def telegram_label(user):
    username = user.get("username")
    return ("@" + str(username) if username else str(user.get("first_name") or ""))[:100]


def social_identity(payload):
    if payload.provider == "google":
        audience = os.environ["GOOGLE_CLIENT_ID"]
        if not audience or not isinstance(payload.credential, str):
            raise ValueError
        claims = id_token.verify_oauth2_token(payload.credential, GoogleRequest(), audience)
        if not claims.get("email_verified"):
            raise ValueError
        email = claims["email"].lower()
        return claims["sub"], claims.get("name"), email, digest(payload.credential), email

    token = os.environ["TELEGRAM_BOT_TOKEN"]
    if not token or not isinstance(payload.credential, dict):
        raise ValueError
    data = payload.credential.copy()
    signature = data.pop("hash")
    check = "\n".join(f"{k}={data[k]}" for k in sorted(data))
    key = hashlib.sha256(token.encode()).digest()
    expected = hmac.new(key, check.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, str(signature)) or not 0 <= time.time() - int(data["auth_date"]) <= 300:
        raise ValueError
    subject = str(int(data["id"]))
    return subject, data.get("first_name"), f"{subject}@telegram.chrok.local", expected, telegram_label(data)


@router.post("/social")
async def social(request: Request, response: Response, payload: Social):
    st = request.app.state.chrok
    try:
        subject, name, email, proof, label = await asyncio.to_thread(social_identity, payload)
    except (ValueError, KeyError, TypeError):
        return fail("invalid_identity")
    if not await st.redis.set("auth:proof:" + proof, "1", ex=3700, nx=True):
        return fail("used_identity")
    try:
        async with st.db.acquire() as conn, conn.transaction():
            if payload.link:
                user = await recent_account(conn, request)
                if user is None:
                    return fail("reauth_required")
                uid = user["id"]
            owner = await conn.fetchval("SELECT user_id FROM auth_identities WHERE provider=$1 AND subject=$2",
                                        payload.provider, subject)
            if payload.link:
                if owner and owner != uid:
                    return fail("link_denied")
            elif owner:
                if payload.consent == POLICY:
                    return fail("already_exists")
                uid = owner
            else:
                if payload.provider == "google" and await find_user(conn, "email", email):
                    return fail("already_exists" if payload.consent == POLICY else "link_required")
                if payload.consent != POLICY:
                    return fail("consent_required")
                username = "rider_" + secrets.token_hex(6)
                uid = await create_user(conn, str(name or username)[:100], username, email, "", "")
            if not owner:
                await conn.execute("""
                    INSERT INTO auth_identities(provider,subject,user_id,account_label) VALUES($1,$2,$3,$4)
                """, payload.provider, subject, uid, label)
            elif label:
                await conn.execute("""
                    UPDATE auth_identities SET account_label=$1
                    WHERE provider=$2 AND subject=$3 AND account_label<>$1
                """, label, payload.provider, subject)
            if payload.link:
                return {"ok": True, "account": await account_profile(conn, uid)}
            return await issue(conn, request, response, uid)
    except asyncpg.UniqueViolationError:
        return fail("already_exists")
