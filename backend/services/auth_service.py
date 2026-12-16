"""SQLite-backed Username & Password Authentication, Sessions, Recovery Codes, and Preferences."""

from __future__ import annotations

import hashlib
import hmac
import json
import re
import secrets
import sqlite3
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

AUTH_DB_PATH = Path(__file__).resolve().parent.parent / "data" / "agripulse_auth.db"
SESSION_COOKIE_NAME = "agripulse_session"
PBKDF2_ITERATIONS = 260_000

_RATE_LOCK = threading.Lock()
_FAILED_LOGINS: dict[str, list[float]] = {}
MAX_LOGIN_FAILURES = 5
RATE_WINDOW_SEC = 300.0


class AuthError(Exception):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.status_code = status_code


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _init_auth_db() -> sqlite3.Connection:
    AUTH_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(AUTH_DB_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS users (
            user_id TEXT PRIMARY KEY,
            full_name TEXT NOT NULL,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )
    # Preserve existing DB records if an earlier schema exists
    cols = {r[1] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
    if "username" not in cols:
        conn.execute("ALTER TABLE users ADD COLUMN username TEXT")
    if "roles_json" not in cols:
        conn.execute("ALTER TABLE users ADD COLUMN roles_json TEXT NOT NULL DEFAULT '[\"farmer\"]'")
    if "active_role" not in cols:
        conn.execute("ALTER TABLE users ADD COLUMN active_role TEXT NOT NULL DEFAULT 'farmer'")
    if "onboarding_completed" not in cols:
        conn.execute("ALTER TABLE users ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0")
    if "verification_status" not in cols:
        conn.execute("ALTER TABLE users ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'unverified'")
    if "account_status" not in cols:
        conn.execute("ALTER TABLE users ADD COLUMN account_status TEXT NOT NULL DEFAULT 'active'")
    if "admin_role" not in cols:
        conn.execute("ALTER TABLE users ADD COLUMN admin_role TEXT NOT NULL DEFAULT 'none'")
    if "restriction_reason" not in cols:
        conn.execute("ALTER TABLE users ADD COLUMN restriction_reason TEXT NOT NULL DEFAULT ''")
    if "is_adult_confirmed" not in cols:
        conn.execute("ALTER TABLE users ADD COLUMN is_adult_confirmed INTEGER NOT NULL DEFAULT 1")
    conn.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username)")

    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS farmer_profiles (
            user_id TEXT PRIMARY KEY,
            farm_name TEXT NOT NULL DEFAULT '',
            district TEXT NOT NULL DEFAULT '',
            taluk_or_village TEXT NOT NULL DEFAULT '',
            primary_crops TEXT NOT NULL DEFAULT '[]',
            typical_quantity_quintals REAL,
            storage_available INTEGER NOT NULL DEFAULT 0,
            preferred_mandi TEXT NOT NULL DEFAULT 'Davangere',
            phone_contact TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS buyer_profiles (
            user_id TEXT PRIMARY KEY,
            business_name TEXT NOT NULL DEFAULT '',
            buyer_type TEXT NOT NULL DEFAULT 'wholesaler',
            district TEXT NOT NULL DEFAULT '',
            service_radius_km REAL NOT NULL DEFAULT 50.0,
            preferred_commodities TEXT NOT NULL DEFAULT '[]',
            typical_order_quintals REAL,
            delivery_preference TEXT NOT NULL DEFAULT 'pickup_or_delivery',
            phone_contact TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        )
        """
    )

    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS user_sessions (
            session_id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            token_hash TEXT UNIQUE NOT NULL,
            remember_me INTEGER NOT NULL DEFAULT 0,
            expires_at TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS password_recovery (
            recovery_id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            code_hash TEXT NOT NULL,
            expires_at TEXT NOT NULL,
            used INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS user_preferences (
            user_id TEXT PRIMARY KEY,
            preferred_language TEXT NOT NULL DEFAULT 'en',
            preferred_commodity TEXT NOT NULL DEFAULT 'Tomato',
            preferred_market TEXT NOT NULL DEFAULT 'Davangere',
            updated_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
        )
        """
    )
    conn.commit()
    return conn


def normalize_username(raw_username: str) -> str:
    clean = str(raw_username or "").strip().lower()
    if not re.fullmatch(r"[a-z0-9_.-]{3,30}", clean):
        raise AuthError(
            "Username must be 3–30 characters using letters, numbers, '.', '_' or '-'.",
            422,
        )
    return clean


def _hash_password(password: str) -> str:
    if len(password) < 6:
        raise AuthError("Password must be at least 6 characters long.", 422)
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${dk.hex()}"


def _verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, iters_str, salt_hex, hash_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iters = int(iters_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        candidate = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iters)
        return hmac.compare_digest(candidate, expected)
    except Exception:
        return False


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def _check_login_rate_limit(rate_key: str) -> None:
    now = time.monotonic()
    with _RATE_LOCK:
        attempts = [t for t in _FAILED_LOGINS.get(rate_key, []) if now - t < RATE_WINDOW_SEC]
        _FAILED_LOGINS[rate_key] = attempts
        if len(attempts) >= MAX_LOGIN_FAILURES:
            raise AuthError(
                "Too many failed login attempts. Please wait 5 minutes and try again.",
                429,
            )


def _record_login_failure(rate_key: str) -> None:
    now = time.monotonic()
    with _RATE_LOCK:
        attempts = [t for t in _FAILED_LOGINS.get(rate_key, []) if now - t < RATE_WINDOW_SEC]
        attempts.append(now)
        _FAILED_LOGINS[rate_key] = attempts


def _clear_login_failures(rate_key: str) -> None:
    with _RATE_LOCK:
        _FAILED_LOGINS.pop(rate_key, None)


VALID_ROLES = ("farmer", "buyer")


def normalize_roles(raw_roles: list[str] | None, preferred_active: str | None = None) -> tuple[list[str], str]:
    cleaned: list[str] = []
    for item in (raw_roles or ["farmer"]):
        r = str(item or "").strip().lower()
        if r in VALID_ROLES and r not in cleaned:
            cleaned.append(r)
    if not cleaned:
        raise AuthError("At least one valid role ('farmer' or 'buyer') must be selected.", 422)
    if preferred_active is not None:
        act = str(preferred_active).strip().lower()
        if act not in cleaned:
            raise AuthError(f"Active role '{act}' must be one of your assigned roles ({', '.join(cleaned)}).", 422)
    else:
        act = cleaned[0]
    return cleaned, act


def _parse_json_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        val = json.loads(raw)
        if isinstance(val, list):
            return [str(x) for x in val if str(x).strip()]
    except Exception:
        pass
    return []


def _farmer_profile_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if not row:
        return None
    return {
        "farm_name": row["farm_name"],
        "district": row["district"],
        "taluk_or_village": row["taluk_or_village"],
        "primary_crops": _parse_json_list(row["primary_crops"]),
        "typical_quantity_quintals": row["typical_quantity_quintals"],
        "storage_available": bool(row["storage_available"]),
        "preferred_mandi": row["preferred_mandi"],
        "phone_contact": row["phone_contact"],
        "updated_at": row["updated_at"],
    }


def _buyer_profile_dict(row: sqlite3.Row | None) -> dict[str, Any] | None:
    if not row:
        return None
    return {
        "business_name": row["business_name"],
        "buyer_type": row["buyer_type"],
        "district": row["district"],
        "service_radius_km": row["service_radius_km"],
        "preferred_commodities": _parse_json_list(row["preferred_commodities"]),
        "typical_order_quintals": row["typical_order_quintals"],
        "delivery_preference": row["delivery_preference"],
        "phone_contact": row["phone_contact"],
        "updated_at": row["updated_at"],
    }


def _fetch_full_user(conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    uid = row["user_id"]
    pref_row = conn.execute("SELECT * FROM user_preferences WHERE user_id = ?", (uid,)).fetchone()
    farmer_row = conn.execute("SELECT * FROM farmer_profiles WHERE user_id = ?", (uid,)).fetchone()
    buyer_row = conn.execute("SELECT * FROM buyer_profiles WHERE user_id = ?", (uid,)).fetchone()
    return _user_dict(row, pref_row, farmer_row, buyer_row)


def _user_dict(
    row: sqlite3.Row,
    pref_row: sqlite3.Row | None = None,
    farmer_row: sqlite3.Row | None = None,
    buyer_row: sqlite3.Row | None = None,
) -> dict[str, Any]:
    row_keys = set(row.keys())
    raw_roles = _parse_json_list(row["roles_json"]) if "roles_json" in row_keys else ["farmer"]
    roles = [r for r in raw_roles if r in VALID_ROLES] or ["farmer"]
    raw_active = str(row["active_role"]).lower() if "active_role" in row_keys and row["active_role"] else roles[0]
    active_role = raw_active if raw_active in roles else roles[0]
    onboarding_completed = bool(row["onboarding_completed"]) if "onboarding_completed" in row_keys else False
    verification_status = str(row["verification_status"]) if "verification_status" in row_keys and row["verification_status"] else "unverified"
    account_status = str(row["account_status"]) if "account_status" in row_keys and row["account_status"] else "active"
    admin_role = str(row["admin_role"]) if "admin_role" in row_keys and row["admin_role"] else "none"
    restriction_reason = str(row["restriction_reason"]) if "restriction_reason" in row_keys and row["restriction_reason"] else ""
    is_adult_confirmed = bool(row["is_adult_confirmed"]) if "is_adult_confirmed" in row_keys else True
    return {
        "user_id": row["user_id"],
        "full_name": row["full_name"],
        "username": row["username"],
        "roles": roles,
        "active_role": active_role,
        "onboarding_completed": onboarding_completed,
        "verification_status": verification_status,
        "account_status": account_status,
        "admin_role": admin_role,
        "restriction_reason": restriction_reason,
        "is_adult_confirmed": is_adult_confirmed,
        "farmer_profile": _farmer_profile_dict(farmer_row),
        "buyer_profile": _buyer_profile_dict(buyer_row),
        "created_at": row["created_at"],
        "preferences": {
            "preferred_language": pref_row["preferred_language"] if pref_row else "en",
            "preferred_commodity": pref_row["preferred_commodity"] if pref_row else "Tomato",
            "preferred_market": pref_row["preferred_market"] if pref_row else "Davangere",
        },
    }


def _create_session(conn: sqlite3.Connection, user_id: str, remember_me: bool) -> tuple[str, int]:
    raw_token = secrets.token_urlsafe(32)
    token_hash = _hash_token(raw_token)
    max_age_sec = 30 * 86400 if remember_me else 86400
    now = _utc_now()
    expires = now + timedelta(seconds=max_age_sec)
    conn.execute(
        """
        INSERT INTO user_sessions (session_id, user_id, token_hash, remember_me, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (
            str(uuid.uuid4()),
            user_id,
            token_hash,
            1 if remember_me else 0,
            expires.isoformat(),
            now.isoformat(),
        ),
    )
    return raw_token, max_age_sec


def _issue_recovery_code(conn: sqlite3.Connection, user_id: str) -> str:
    """Create a one-time 8-character recovery code (valid 365 days until used)."""
    code = f"AGP-{secrets.token_hex(3).upper()}"
    salt = secrets.token_hex(8)
    code_hash = f"{salt}${_hash_token(salt + code)}"
    now = _utc_now()
    expires = now + timedelta(days=365)
    conn.execute("UPDATE password_recovery SET used = 1 WHERE user_id = ? AND used = 0", (user_id,))
    rec_cols = {r[1] for r in conn.execute("PRAGMA table_info(password_recovery)").fetchall()}
    if "mobile" in rec_cols:
        conn.execute(
            """
            INSERT INTO password_recovery (recovery_id, user_id, mobile, code_hash, expires_at, used, created_at)
            VALUES (?, ?, '', ?, ?, 0, ?)
            """,
            (str(uuid.uuid4()), user_id, code_hash, expires.isoformat(), now.isoformat()),
        )
    else:
        conn.execute(
            """
            INSERT INTO password_recovery (recovery_id, user_id, code_hash, expires_at, used, created_at)
            VALUES (?, ?, ?, ?, 0, ?)
            """,
            (str(uuid.uuid4()), user_id, code_hash, expires.isoformat(), now.isoformat()),
        )
    return code


def register_user(
    full_name: str,
    username: str,
    password: str,
    roles: list[str] | None = None,
    active_role: str | None = None,
) -> tuple[dict[str, Any], str, int, str]:
    clean_name = full_name.strip()
    if len(clean_name) < 2:
        raise AuthError("Full name must be at least 2 characters.", 422)
    norm_user = normalize_username(username)
    norm_roles, resolved_active = normalize_roles(roles, active_role)
    pw_hash = _hash_password(password)
    user_id = str(uuid.uuid4())
    now_iso = _utc_now().isoformat()
    roles_json = json.dumps(norm_roles)

    conn = _init_auth_db()
    try:
        existing = conn.execute("SELECT user_id FROM users WHERE username = ?", (norm_user,)).fetchone()
        if existing:
            raise AuthError("This username is already taken. Please choose another.", 409)

        cols = {r[1] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
        if "mobile" in cols:
            # Compatibility if migrating from earlier table that had NOT NULL columns
            conn.execute(
                """
                INSERT INTO users (user_id, full_name, username, account_type, mobile, district, preferred_market, password_hash, roles_json, active_role, onboarding_completed, verification_status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, 'Karnataka', 'Davangere', ?, ?, ?, 0, 'unverified', ?, ?)
                """,
                (user_id, clean_name, norm_user, resolved_active.capitalize(), f"u_{user_id[:12]}", pw_hash, roles_json, resolved_active, now_iso, now_iso),
            )
        else:
            conn.execute(
                """
                INSERT INTO users (user_id, full_name, username, password_hash, roles_json, active_role, onboarding_completed, verification_status, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, 0, 'unverified', ?, ?)
                """,
                (user_id, clean_name, norm_user, pw_hash, roles_json, resolved_active, now_iso, now_iso),
            )

        conn.execute(
            """
            INSERT INTO user_preferences (user_id, preferred_language, preferred_commodity, preferred_market, updated_at)
            VALUES (?, 'en', 'Tomato', 'Davangere', ?)
            """,
            (user_id, now_iso),
        )
        recovery_code = _issue_recovery_code(conn, user_id)
        raw_token, max_age = _create_session(conn, user_id, remember_me=True)
        conn.commit()
        user_row = conn.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
        return _fetch_full_user(conn, user_row), raw_token, max_age, recovery_code
    finally:
        conn.close()


def login_user(
    username: str,
    password: str,
    remember_me: bool = False,
    client_ip: str = "local",
    desired_role: str | None = None,
) -> tuple[dict[str, Any], str, int]:
    norm_user = normalize_username(username)
    rate_key = f"{client_ip}|{norm_user}"
    _check_login_rate_limit(rate_key)

    conn = _init_auth_db()
    try:
        row = conn.execute("SELECT * FROM users WHERE username = ?", (norm_user,)).fetchone()
        if not row or not _verify_password(password, row["password_hash"]):
            _record_login_failure(rate_key)
            raise AuthError("Invalid username or password.", 401)

        _clear_login_failures(rate_key)
        row_keys = set(row.keys())
        acc_status = str(row["account_status"]) if "account_status" in row_keys and row["account_status"] else "active"
        if acc_status == "suspended":
            reason = str(row["restriction_reason"]) if "restriction_reason" in row_keys and row["restriction_reason"] else "Policy violation"
            raise AuthError(f"This account is suspended ({reason}). Contact support for review.", 403)
        user_roles = _parse_json_list(row["roles_json"]) if "roles_json" in row_keys else ["farmer"]
        user_roles = [r for r in user_roles if r in VALID_ROLES] or ["farmer"]
        if desired_role:
            req_role = str(desired_role).strip().lower()
            if req_role not in VALID_ROLES:
                raise AuthError("Selected role must be 'farmer' or 'buyer'.", 422)
            if req_role not in user_roles:
                raise AuthError(
                    f"This account is registered as {', '.join(user_roles)}. Please sign in with your registered role or add the {req_role} role in Profile Settings.",
                    403,
                )
            conn.execute(
                "UPDATE users SET active_role = ?, updated_at = ? WHERE user_id = ?",
                (req_role, _utc_now().isoformat(), row["user_id"]),
            )

        raw_token, max_age = _create_session(conn, row["user_id"], remember_me=remember_me)
        conn.commit()
        refreshed = conn.execute("SELECT * FROM users WHERE user_id = ?", (row["user_id"],)).fetchone()
        return _fetch_full_user(conn, refreshed), raw_token, max_age
    finally:
        conn.close()


def get_session_user(raw_token: str | None) -> dict[str, Any] | None:
    if not raw_token:
        return None
    token_hash = _hash_token(raw_token)
    conn = _init_auth_db()
    try:
        sess = conn.execute(
            "SELECT user_id, expires_at FROM user_sessions WHERE token_hash = ?",
            (token_hash,),
        ).fetchone()
        if not sess:
            return None
        if datetime.fromisoformat(sess["expires_at"]) <= _utc_now():
            conn.execute("DELETE FROM user_sessions WHERE token_hash = ?", (token_hash,))
            conn.commit()
            return None
        user_row = conn.execute("SELECT * FROM users WHERE user_id = ?", (sess["user_id"],)).fetchone()
        if not user_row:
            return None
        if "account_status" in set(user_row.keys()) and user_row["account_status"] == "suspended":
            conn.execute("DELETE FROM user_sessions WHERE user_id = ?", (sess["user_id"],))
            conn.commit()
            return None
        return _fetch_full_user(conn, user_row)
    finally:
        conn.close()


def logout_session(raw_token: str | None) -> None:
    if not raw_token:
        return
    token_hash = _hash_token(raw_token)
    conn = _init_auth_db()
    try:
        conn.execute("DELETE FROM user_sessions WHERE token_hash = ?", (token_hash,))
        conn.commit()
    finally:
        conn.close()


def confirm_password_recovery(username: str, recovery_code: str, new_password: str) -> dict[str, Any]:
    norm_user = normalize_username(username)
    pw_hash = _hash_password(new_password)
    clean_code = recovery_code.strip().upper()

    conn = _init_auth_db()
    try:
        user_row = conn.execute("SELECT user_id FROM users WHERE username = ?", (norm_user,)).fetchone()
        if not user_row:
            raise AuthError("No account found for this username.", 404)

        rec_row = conn.execute(
            """
            SELECT recovery_id, code_hash, expires_at
            FROM password_recovery
            WHERE user_id = ? AND used = 0
            ORDER BY created_at DESC
            LIMIT 1
            """,
            (user_row["user_id"],),
        ).fetchone()
        if not rec_row:
            raise AuthError("No unused recovery code found for this account.", 400)
        if datetime.fromisoformat(rec_row["expires_at"]) <= _utc_now():
            raise AuthError("Recovery code has expired.", 400)

        salt, expected_hash = rec_row["code_hash"].split("$", 1)
        if not hmac.compare_digest(_hash_token(salt + clean_code), expected_hash):
            raise AuthError("Invalid one-time recovery code.", 400)

        now_iso = _utc_now().isoformat()
        conn.execute(
            "UPDATE users SET password_hash = ?, updated_at = ? WHERE user_id = ?",
            (pw_hash, now_iso, user_row["user_id"]),
        )
        conn.execute("UPDATE password_recovery SET used = 1 WHERE recovery_id = ?", (rec_row["recovery_id"],))
        # Issue a fresh one-time recovery code for future use & revoke old sessions
        next_code = _issue_recovery_code(conn, user_row["user_id"])
        conn.execute("DELETE FROM user_sessions WHERE user_id = ?", (user_row["user_id"],))
        conn.commit()
        return {
            "ok": True,
            "new_recovery_code": next_code,
            "message": "Password reset successfully. Save your new one-time recovery code and log in.",
        }
    finally:
        conn.close()


def _upsert_role_profiles(
    conn: sqlite3.Connection,
    user_id: str,
    now_iso: str,
    farmer_profile: dict[str, Any] | None = None,
    buyer_profile: dict[str, Any] | None = None,
) -> None:
    if farmer_profile is not None:
        crops_json = json.dumps([str(c).strip() for c in farmer_profile.get("primary_crops", []) if str(c).strip()])
        qty = farmer_profile.get("typical_quantity_quintals")
        qty_val = float(qty) if qty not in (None, "") else None
        conn.execute(
            """
            INSERT INTO farmer_profiles (
                user_id, farm_name, district, taluk_or_village, primary_crops,
                typical_quantity_quintals, storage_available, preferred_mandi, phone_contact, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                farm_name = excluded.farm_name,
                district = excluded.district,
                taluk_or_village = excluded.taluk_or_village,
                primary_crops = excluded.primary_crops,
                typical_quantity_quintals = excluded.typical_quantity_quintals,
                storage_available = excluded.storage_available,
                preferred_mandi = excluded.preferred_mandi,
                phone_contact = excluded.phone_contact,
                updated_at = excluded.updated_at
            """,
            (
                user_id,
                str(farmer_profile.get("farm_name") or "").strip(),
                str(farmer_profile.get("district") or "").strip(),
                str(farmer_profile.get("taluk_or_village") or "").strip(),
                crops_json,
                qty_val,
                1 if farmer_profile.get("storage_available") else 0,
                str(farmer_profile.get("preferred_mandi") or "Davangere").strip(),
                str(farmer_profile.get("phone_contact") or "").strip(),
                now_iso,
            ),
        )
    if buyer_profile is not None:
        comm_json = json.dumps([str(c).strip() for c in buyer_profile.get("preferred_commodities", []) if str(c).strip()])
        qty = buyer_profile.get("typical_order_quintals")
        qty_val = float(qty) if qty not in (None, "") else None
        radius = buyer_profile.get("service_radius_km")
        radius_val = float(radius) if radius not in (None, "") else 50.0
        conn.execute(
            """
            INSERT INTO buyer_profiles (
                user_id, business_name, buyer_type, district, service_radius_km,
                preferred_commodities, typical_order_quintals, delivery_preference, phone_contact, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                business_name = excluded.business_name,
                buyer_type = excluded.buyer_type,
                district = excluded.district,
                service_radius_km = excluded.service_radius_km,
                preferred_commodities = excluded.preferred_commodities,
                typical_order_quintals = excluded.typical_order_quintals,
                delivery_preference = excluded.delivery_preference,
                phone_contact = excluded.phone_contact,
                updated_at = excluded.updated_at
            """,
            (
                user_id,
                str(buyer_profile.get("business_name") or "").strip(),
                str(buyer_profile.get("buyer_type") or "wholesaler").strip(),
                str(buyer_profile.get("district") or "").strip(),
                radius_val,
                comm_json,
                qty_val,
                str(buyer_profile.get("delivery_preference") or "pickup_or_delivery").strip(),
                str(buyer_profile.get("phone_contact") or "").strip(),
                now_iso,
            ),
        )


def switch_user_role(user_id: str, active_role: str) -> dict[str, Any]:
    req_role = str(active_role or "").strip().lower()
    if req_role not in VALID_ROLES:
        raise AuthError("Role must be 'farmer' or 'buyer'.", 422)
    conn = _init_auth_db()
    try:
        row = conn.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
        if not row:
            raise AuthError("User not found.", 404)
        user_roles = _parse_json_list(row["roles_json"]) if "roles_json" in set(row.keys()) else ["farmer"]
        if req_role not in user_roles:
            raise AuthError(
                f"Role '{req_role}' is not enabled on this account.",
                403,
            )
        conn.execute(
            "UPDATE users SET active_role = ?, updated_at = ? WHERE user_id = ?",
            (req_role, _utc_now().isoformat(), user_id),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
        return _fetch_full_user(conn, updated)
    finally:
        conn.close()


def save_onboarding_profile(
    user_id: str,
    roles: list[str] | None = None,
    active_role: str | None = None,
    farmer_profile: dict[str, Any] | None = None,
    buyer_profile: dict[str, Any] | None = None,
    onboarding_completed: bool = True,
) -> dict[str, Any]:
    conn = _init_auth_db()
    try:
        row = conn.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
        if not row:
            raise AuthError("User not found.", 404)
        now_iso = _utc_now().isoformat()
        existing_roles = _parse_json_list(row["roles_json"]) if "roles_json" in set(row.keys()) else ["farmer"]
        norm_roles, resolved_active = normalize_roles(
            roles if roles is not None else existing_roles,
            active_role if active_role is not None else row["active_role"],
        )
        conn.execute(
            """
            UPDATE users
            SET roles_json = ?, active_role = ?, onboarding_completed = ?, updated_at = ?
            WHERE user_id = ?
            """,
            (json.dumps(norm_roles), resolved_active, 1 if onboarding_completed else 0, now_iso, user_id),
        )
        _upsert_role_profiles(conn, user_id, now_iso, farmer_profile=farmer_profile, buyer_profile=buyer_profile)
        conn.commit()
        updated = conn.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
        return _fetch_full_user(conn, updated)
    finally:
        conn.close()


def update_user_profile(
    user_id: str,
    full_name: str | None = None,
    preferred_language: str | None = None,
    preferred_commodity: str | None = None,
    preferred_market: str | None = None,
    roles: list[str] | None = None,
    active_role: str | None = None,
    farmer_profile: dict[str, Any] | None = None,
    buyer_profile: dict[str, Any] | None = None,
) -> dict[str, Any]:
    conn = _init_auth_db()
    try:
        row = conn.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
        if not row:
            raise AuthError("User not found.", 404)
        now_iso = _utc_now().isoformat()
        new_name = full_name.strip() if full_name and len(full_name.strip()) >= 2 else row["full_name"]

        existing_roles = _parse_json_list(row["roles_json"]) if "roles_json" in set(row.keys()) else ["farmer"]
        norm_roles, resolved_active = normalize_roles(
            roles if roles is not None else existing_roles,
            active_role if active_role is not None else (row["active_role"] if row["active_role"] in (roles or existing_roles) else None),
        )

        conn.execute(
            "UPDATE users SET full_name = ?, roles_json = ?, active_role = ?, updated_at = ? WHERE user_id = ?",
            (new_name, json.dumps(norm_roles), resolved_active, now_iso, user_id),
        )
        _upsert_role_profiles(conn, user_id, now_iso, farmer_profile=farmer_profile, buyer_profile=buyer_profile)
        pref_row = conn.execute("SELECT * FROM user_preferences WHERE user_id = ?", (user_id,)).fetchone()
        lang = preferred_language if preferred_language in ("en", "kn", "hi") else (pref_row["preferred_language"] if pref_row else "en")
        comm = preferred_commodity if preferred_commodity in ("Tomato", "Onion") else (pref_row["preferred_commodity"] if pref_row else "Tomato")
        mkt = preferred_market.strip() if preferred_market and preferred_market.strip() else (pref_row["preferred_market"] if pref_row else "Davangere")
        conn.execute(
            """
            INSERT INTO user_preferences (user_id, preferred_language, preferred_commodity, preferred_market, updated_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                preferred_language = excluded.preferred_language,
                preferred_commodity = excluded.preferred_commodity,
                preferred_market = excluded.preferred_market,
                updated_at = excluded.updated_at
            """,
            (user_id, lang, comm, mkt, now_iso),
        )
        conn.commit()
        updated_user = conn.execute("SELECT * FROM users WHERE user_id = ?", (user_id,)).fetchone()
        return _fetch_full_user(conn, updated_user)
    finally:
        conn.close()


VALID_ADMIN_ROLES = ("admin", "moderator", "dispute_reviewer")


def provision_admin_user(
    full_name: str,
    username: str,
    password: str,
    admin_role: str = "admin",
) -> dict[str, Any]:
    """Provision or promote an administrative account via secure local CLI / env setup (never public registration)."""
    role_clean = str(admin_role or "admin").strip().lower()
    if role_clean not in VALID_ADMIN_ROLES:
        raise AuthError(f"admin_role must be one of {VALID_ADMIN_ROLES}.", 422)
    clean_name = full_name.strip()
    if len(clean_name) < 2:
        raise AuthError("Full name must be at least 2 characters.", 422)
    norm_user = normalize_username(username)
    pw_hash = _hash_password(password)
    now_iso = _utc_now().isoformat()

    conn = _init_auth_db()
    try:
        existing = conn.execute("SELECT user_id FROM users WHERE username = ?", (norm_user,)).fetchone()
        if existing:
            conn.execute(
                "UPDATE users SET admin_role = ?, account_status = 'active', password_hash = ?, updated_at = ? WHERE user_id = ?",
                (role_clean, pw_hash, now_iso, existing["user_id"]),
            )
            uid = str(existing["user_id"])
        else:
            uid = str(uuid.uuid4())
            cols = {r[1] for r in conn.execute("PRAGMA table_info(users)").fetchall()}
            if "mobile" in cols:
                conn.execute(
                    """
                    INSERT INTO users (
                        user_id, full_name, username, account_type, mobile, district, preferred_market,
                        password_hash, roles_json, active_role, onboarding_completed, verification_status,
                        account_status, admin_role, created_at, updated_at
                    )
                    VALUES (?, ?, ?, 'Admin', ?, 'Karnataka', 'Davangere', ?, '["farmer"]', 'farmer', 1, 'verified', 'active', ?, ?, ?)
                    """,
                    (uid, clean_name, norm_user, f"adm_{uid[:12]}", pw_hash, role_clean, now_iso, now_iso),
                )
            else:
                conn.execute(
                    """
                    INSERT INTO users (
                        user_id, full_name, username, password_hash, roles_json, active_role,
                        onboarding_completed, verification_status, account_status, admin_role,
                        created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, '["farmer"]', 'farmer', 1, 'verified', 'active', ?, ?, ?)
                    """,
                    (uid, clean_name, norm_user, pw_hash, role_clean, now_iso, now_iso),
                )
        conn.commit()
        row = conn.execute("SELECT * FROM users WHERE user_id = ?", (uid,)).fetchone()
        return _fetch_full_user(conn, row)
    finally:
        conn.close()


def revoke_user_sessions(user_id: str) -> int:
    conn = _init_auth_db()
    try:
        cur = conn.execute("DELETE FROM user_sessions WHERE user_id = ?", (user_id,))
        conn.commit()
        return int(cur.rowcount or 0)
    finally:
        conn.close()


def set_user_account_status(user_id: str, account_status: str, reason: str = "") -> str:
    if account_status not in ("active", "restricted", "suspended"):
        raise AuthError("account_status must be active, restricted, or suspended.", 422)
    conn = _init_auth_db()
    try:
        row = conn.execute("SELECT account_status FROM users WHERE user_id = ?", (user_id,)).fetchone()
        if not row:
            raise AuthError("User not found.", 404)
        prev = str(row["account_status"] or "active")
        conn.execute(
            "UPDATE users SET account_status = ?, restriction_reason = ?, updated_at = ? WHERE user_id = ?",
            (account_status, reason[:240], _utc_now().isoformat(), user_id),
        )
        if account_status == "suspended":
            conn.execute("DELETE FROM user_sessions WHERE user_id = ?", (user_id,))
        conn.commit()
        return prev
    finally:
        conn.close()


def set_user_verification_status(user_id: str, verification_status: str) -> str:
    if verification_status not in ("unverified", "verification_requested", "under_review", "verified", "rejected", "verification_revoked"):
        raise AuthError("Invalid verification status.", 422)
    conn = _init_auth_db()
    try:
        row = conn.execute("SELECT verification_status FROM users WHERE user_id = ?", (user_id,)).fetchone()
        if not row:
            raise AuthError("User not found.", 404)
        prev = str(row["verification_status"] or "unverified")
        conn.execute(
            "UPDATE users SET verification_status = ?, updated_at = ? WHERE user_id = ?",
            (verification_status, _utc_now().isoformat(), user_id),
        )
        conn.commit()
        return prev
    finally:
        conn.close()
