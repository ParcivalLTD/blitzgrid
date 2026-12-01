"""
Unified zero-dependency Python 3 HTTP + RFC 6455 WebSocket + SQLite server for Drop-Chess.
Features:
  - Static PWA file serving + GET/HEAD/OPTIONS /health & /api/* with Capacitor-compatible CORS
  - Guest token auth, cloud profile save/load, account data deletion, and handle reporting
  - ELO-banded 1v1 matchmaking queue with 12s automatic bot fallback + Private room codes + Live Spectators
  - In-match rate-limited Emote relay + 20s WebSocket heartbeats + 15s mid-match reconnect grace
  - Hardened SQLite leaderboard (Daily Challenge fastest clears + global ELO) with profanity filter & handle ownership
"""

import asyncio
import base64
import hashlib
import json
import mimetypes
import os
import pathlib
import random
import re
import secrets
import sqlite3
import struct
import time
from urllib.parse import parse_qs, urlparse

PORT = int(os.environ.get("PORT") or os.environ.get("BLITZ_PORT") or "8765")
HOST = os.environ.get("BLITZ_HOST") or ("0.0.0.0" if os.environ.get("PORT") else "127.0.0.1")
ROOT = pathlib.Path(__file__).resolve().parent
DATA_DIR = pathlib.Path(os.environ.get("BLITZ_DATA_DIR") or (ROOT / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "dropchess.db"

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
MAX_ROOMS = 500
HEARTBEAT_SEC = 20
RECONNECT_GRACE_SEC = 15
EMOTE_COOLDOWN_SEC = 1.2
QUEUE_BOT_FALLBACK_SEC = 12.0
MAX_PROFILE_BYTES = 32 * 1024

TOKEN_RE = re.compile(r"^[a-f0-9]{16,64}$")
GENERIC_HANDLES = frozenset({"player", "you", "host", "guest"})

BOT_ROSTER = (
    ("doodle", 600),
    ("petra", 950),
    ("felix", 1250),
    ("tobi", 1550),
    ("gmink", 1900),
)

# Substring-matched severe profanity / slurs (checked against leet-normalized collapsed handle)
PROFANITY_SUBSTRINGS = (
    "fuck",
    "fuk",
    "fock",
    "fvck",
    "phuck",
    "shit",
    "bitch",
    "biatch",
    "cunt",
    "nigger",
    "nigga",
    "niga",
    "faggot",
    "fagot",
    "retard",
    "whore",
    "slut",
    "kike",
    "chink",
    "spic",
    "wetback",
    "gook",
    "tranny",
    "dyke",
    "nazi",
    "hitler",
    "asshole",
    "bastard",
    "motherfucker",
    "blowjob",
    "handjob",
    "dildo",
    "penis",
    "vagina",
    "pussy",
    "wanker",
    "twat",
    "porn",
    "pedo",
    "rapist",
    "jizz",
)

# Whole-word matched shorter terms (avoids false positives like Knight, Classic, Assault)
PROFANITY_WORDS = frozenset({
    "ass",
    "fag",
    "cock",
    "dick",
    "cum",
    "tit",
    "tits",
    "sex",
    "rape",
    "kkk",
    "coon",
    "hoe",
    "prick",
    "crap",
    "piss",
})

LEET_TABLE = str.maketrans({
    "0": "o",
    "1": "i",
    "3": "e",
    "4": "a",
    "5": "s",
    "7": "t",
    "8": "b",
    "@": "a",
    "$": "s",
})

MIME_OVERRIDES = {
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".svg": "image/svg+xml",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".png": "image/png",
    ".ico": "image/x-icon",
}

CORS_HEADERS = (
    "Access-Control-Allow-Origin: *\r\n"
    "Access-Control-Allow-Methods: GET, POST, OPTIONS, HEAD\r\n"
    "Access-Control-Allow-Headers: Content-Type, Authorization, X-Player-Token\r\n"
    "Access-Control-Max-Age: 86400\r\n"
)


# =============================================================================
# SQLite Persistence (Zero External Dependencies)
# =============================================================================

def _ensure_column(conn: sqlite3.Connection, table: str, column: str, col_def: str):
    cols = {r[1] for r in conn.execute(f"PRAGMA table_info({table})").fetchall()}
    if column not in cols:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_def}")


def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS daily_scores (
            date_key TEXT NOT NULL,
            handle TEXT NOT NULL,
            clear_sec REAL NOT NULL,
            brilliant INTEGER NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL,
            token TEXT,
            PRIMARY KEY (date_key, handle)
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS elo_board (
            handle TEXT PRIMARY KEY,
            elo INTEGER NOT NULL,
            wins INTEGER NOT NULL DEFAULT 0,
            games INTEGER NOT NULL DEFAULT 0,
            updated_at INTEGER NOT NULL,
            token TEXT
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS players (
            token TEXT PRIMARY KEY,
            handle TEXT NOT NULL,
            elo INTEGER NOT NULL DEFAULT 800,
            wins INTEGER NOT NULL DEFAULT 0,
            games INTEGER NOT NULL DEFAULT 0,
            profile_json TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            reporter_token TEXT,
            target_handle TEXT NOT NULL,
            reason TEXT,
            created_at INTEGER NOT NULL
        )
    """)
    _ensure_column(conn, "daily_scores", "token", "TEXT")
    _ensure_column(conn, "elo_board", "token", "TEXT")
    conn.commit()
    return conn


DB = init_db()


def is_valid_token(raw) -> bool:
    return isinstance(raw, str) and bool(TOKEN_RE.match(raw))


def token_exists(token: str) -> bool:
    if not is_valid_token(token):
        return False
    row = DB.execute("SELECT 1 FROM players WHERE token = ?", (token,)).fetchone()
    return row is not None


def _contains_profanity(text: str) -> bool:
    lowered = text.lower().translate(LEET_TABLE)
    tokens = [t for t in re.split(r"[^a-z]+", lowered) if t]
    for tok in tokens:
        if tok in PROFANITY_WORDS:
            return True
    collapsed = re.sub(r"[^a-z]", "", lowered)
    for bad in PROFANITY_SUBSTRINGS:
        if bad in collapsed:
            return True
    # Also catch repeated-letter evasion like "fuuuck" or "shiiit"
    squashed = re.sub(r"(.)\1{2,}", r"\1", collapsed)
    for bad in PROFANITY_SUBSTRINGS:
        if bad in squashed:
            return True
    return False


def sanitize_handle(raw: str) -> str:
    cleaned = re.sub(r"[^A-Za-z0-9 _\-]", "", str(raw or ""))
    cleaned = re.sub(r"\s+", " ", cleaned).strip()[:16]
    if not cleaned:
        return "Player"
    if _contains_profanity(cleaned):
        return "Player"
    return cleaned


def pick_closest_bot(elo: int) -> str:
    return min(BOT_ROSTER, key=lambda item: abs(item[1] - elo))[0]


def db_auth_guest(payload: dict):
    now_ts = int(time.time())
    supplied_token = payload.get("token")
    raw_handle = payload.get("handle")

    if is_valid_token(supplied_token):
        row = DB.execute("SELECT handle FROM players WHERE token = ?", (supplied_token,)).fetchone()
        if row:
            handle = sanitize_handle(raw_handle) if raw_handle else row[0]
            DB.execute(
                "UPDATE players SET handle = ?, updated_at = ? WHERE token = ?",
                (handle, now_ts, supplied_token),
            )
            DB.commit()
            return {"ok": True, "token": supplied_token, "handle": handle}

    token = secrets.token_hex(16)
    handle = sanitize_handle(raw_handle or "Player")
    DB.execute(
        """
        INSERT INTO players (token, handle, elo, wins, games, profile_json, created_at, updated_at)
        VALUES (?, ?, 800, 0, 0, NULL, ?, ?)
        """,
        (token, handle, now_ts, now_ts),
    )
    DB.commit()
    return {"ok": True, "token": token, "handle": handle}


def db_get_profile(token: str):
    if not is_valid_token(token):
        return None, "invalid_token"
    row = DB.execute(
        "SELECT handle, elo, wins, games, profile_json, updated_at FROM players WHERE token = ?",
        (token,),
    ).fetchone()
    if not row:
        return None, "not_found"
    parsed_profile = None
    if row[4]:
        try:
            parsed_profile = json.loads(row[4])
        except Exception:
            parsed_profile = None
    return {
        "ok": True,
        "token": token,
        "handle": row[0],
        "elo": row[1],
        "wins": row[2],
        "games": row[3],
        "profile": parsed_profile,
        "profile_json": row[4],
        "updatedAt": row[5],
    }, None


def db_save_profile(token: str, payload: dict):
    if not token_exists(token):
        return False, "invalid_token", "401 Unauthorized"

    profile_val = payload.get("profile")
    profile_str = payload.get("profile_json")
    if profile_str is None:
        profile_str = payload.get("profileJson")

    parsed_dict = None
    if profile_val is not None:
        if not isinstance(profile_val, dict):
            return False, "invalid_profile", "400 Bad Request"
        parsed_dict = profile_val
        serialized = json.dumps(profile_val, separators=(",", ":"))
    elif isinstance(profile_str, str):
        try:
            parsed_dict = json.loads(profile_str)
        except Exception:
            return False, "invalid_profile_json", "400 Bad Request"
        if not isinstance(parsed_dict, dict):
            return False, "invalid_profile_json", "400 Bad Request"
        serialized = json.dumps(parsed_dict, separators=(",", ":"))
    else:
        return False, "missing_profile", "400 Bad Request"

    if len(serialized.encode("utf-8")) > MAX_PROFILE_BYTES:
        return False, "profile_too_large", "413 Payload Too Large"

    now_ts = int(time.time())
    cur = DB.cursor()
    row = cur.execute("SELECT handle, elo, wins, games FROM players WHERE token = ?", (token,)).fetchone()
    cur_handle, cur_elo, cur_wins, cur_games = row if row else ("Player", 800, 0, 0)

    next_handle = sanitize_handle(parsed_dict.get("handle")) if parsed_dict.get("handle") else cur_handle
    try:
        next_elo = max(400, min(3200, int(parsed_dict.get("elo", cur_elo))))
    except Exception:
        next_elo = cur_elo
    try:
        next_wins = max(0, min(100000, int(parsed_dict.get("wins", cur_wins))))
    except Exception:
        next_wins = cur_wins
    try:
        next_games = max(next_wins, min(100000, int(parsed_dict.get("games", cur_games))))
    except Exception:
        next_games = cur_games

    cur.execute(
        """
        UPDATE players
        SET handle = ?, elo = ?, wins = ?, games = ?, profile_json = ?, updated_at = ?
        WHERE token = ?
        """,
        (next_handle, next_elo, next_wins, next_games, serialized, now_ts, token),
    )
    DB.commit()
    return True, now_ts, "200 OK"


def db_delete_account(token: str, handle_hint: str = None):
    if not is_valid_token(token):
        return False, "invalid_token"
    cur = DB.cursor()
    row = cur.execute("SELECT handle FROM players WHERE token = ?", (token,)).fetchone()
    handles_to_clean = set()
    if row and row[0]:
        handles_to_clean.add(row[0])
    if handle_hint:
        cleaned = sanitize_handle(handle_hint)
        if cleaned.lower() not in GENERIC_HANDLES:
            handles_to_clean.add(cleaned)

    cur.execute("DELETE FROM players WHERE token = ?", (token,))
    cur.execute("DELETE FROM elo_board WHERE token = ?", (token,))
    cur.execute("DELETE FROM daily_scores WHERE token = ?", (token,))

    for h in handles_to_clean:
        if h.lower() not in GENERIC_HANDLES:
            cur.execute("DELETE FROM elo_board WHERE handle = ? AND (token IS NULL OR token = ?)", (h, token))
            cur.execute("DELETE FROM daily_scores WHERE handle = ? AND (token IS NULL OR token = ?)", (h, token))

    DB.commit()
    return True, None


def db_log_report(payload: dict):
    reporter_token = payload.get("reporterToken") or payload.get("token")
    if reporter_token and not is_valid_token(reporter_token):
        reporter_token = None
    raw_target = payload.get("targetHandle") or payload.get("handle") or ""
    target_handle = re.sub(r"[\x00-\x1f\x7f]", "", str(raw_target)).strip()[:32]
    if not target_handle:
        return False, "missing_target"
    reason = re.sub(r"[\x00-\x1f\x7f]", "", str(payload.get("reason") or "inappropriate_handle")).strip()[:200]
    now_ts = int(time.time())
    DB.execute(
        "INSERT INTO reports (reporter_token, target_handle, reason, created_at) VALUES (?, ?, ?, ?)",
        (reporter_token, target_handle, reason, now_ts),
    )
    DB.commit()
    return True, None


def db_get_leaderboard(date_key: str):
    cur = DB.cursor()
    cur.execute(
        "SELECT handle, clear_sec, brilliant FROM daily_scores WHERE date_key = ? ORDER BY clear_sec ASC LIMIT 10",
        (date_key,),
    )
    daily_top = [{"handle": r[0], "clearSec": round(r[1], 1), "brilliant": r[2]} for r in cur.fetchall()]

    cur.execute(
        "SELECT handle, elo, wins, games FROM elo_board WHERE games > 0 ORDER BY elo DESC, wins DESC LIMIT 10"
    )
    elo_top = [{"handle": r[0], "elo": r[1], "wins": r[2], "games": r[3]} for r in cur.fetchall()]
    return {"dailyTop": daily_top, "eloTop": elo_top}


def db_record_score(payload: dict):
    handle = sanitize_handle(payload.get("handle"))
    is_generic = handle.lower() in GENERIC_HANDLES
    raw_token = payload.get("token") or payload.get("playerToken")
    token = None

    if raw_token is not None and str(raw_token).strip() != "":
        if not token_exists(str(raw_token)):
            return False, "invalid_token"
        token = str(raw_token)

    owner_token = token if (token and not is_generic) else None
    now_ts = int(time.time())
    kind = payload.get("kind")

    if kind == "daily":
        date_key = str(payload.get("dateKey") or "")[:10]
        if not re.match(r"^\d{4}-\d{2}-\d{2}$", date_key):
            return False, "invalid_date"
        try:
            clear_sec = float(payload.get("clearSec") or 24.0)
        except Exception:
            return False, "invalid_clear_sec"
        clear_sec = max(1.5, min(60.0, clear_sec))
        brilliant = max(0, min(50, int(payload.get("brilliant") or 0)))

        cur = DB.cursor()
        cur.execute(
            "SELECT clear_sec, token FROM daily_scores WHERE date_key = ? AND handle = ?",
            (date_key, handle),
        )
        row = cur.fetchone()
        if row:
            existing_sec, existing_token = row
            if existing_token and existing_token != token:
                return False, "handle_taken"
            next_token = existing_token or owner_token
            if clear_sec < existing_sec or (next_token and not existing_token):
                best_sec = min(clear_sec, existing_sec)
                cur.execute(
                    """
                    UPDATE daily_scores
                    SET clear_sec = ?, brilliant = ?, updated_at = ?, token = ?
                    WHERE date_key = ? AND handle = ?
                    """,
                    (best_sec, brilliant, now_ts, next_token, date_key, handle),
                )
                DB.commit()
        else:
            # Also ensure handle isn't owned on elo_board by a different token
            if not is_generic:
                eb = cur.execute("SELECT token FROM elo_board WHERE handle = ?", (handle,)).fetchone()
                if eb and eb[0] and eb[0] != token:
                    return False, "handle_taken"
            cur.execute(
                """
                INSERT INTO daily_scores (date_key, handle, clear_sec, brilliant, updated_at, token)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (date_key, handle, clear_sec, brilliant, now_ts, owner_token),
            )
            DB.commit()
        return True, None

    if kind == "elo":
        try:
            raw_elo = int(payload.get("elo") or 800)
            wins = max(0, min(100000, int(payload.get("wins") or 0)))
            games = max(wins, min(100000, int(payload.get("games") or 0)))
        except Exception:
            return False, "invalid_elo"
        elo = max(400, min(3200, raw_elo))

        cur = DB.cursor()
        row = cur.execute(
            "SELECT elo, wins, games, token FROM elo_board WHERE handle = ?",
            (handle,),
        ).fetchone()

        if row:
            prev_elo, prev_wins, prev_games, existing_token = row
            if existing_token and existing_token != token:
                return False, "handle_taken"
            games_delta = max(1, games - prev_games)
            max_allowed_jump = max(180, 120 * games_delta)
            if abs(elo - prev_elo) > max_allowed_jump:
                return False, "elo_delta_invalid"
            max_step = max(80, 65 * games_delta)
            elo = max(400, min(3200, max(prev_elo - max_step, min(prev_elo + max_step, elo))))
            next_token = existing_token or owner_token
            cur.execute(
                """
                UPDATE elo_board
                SET elo = ?, wins = ?, games = ?, updated_at = ?, token = ?
                WHERE handle = ?
                """,
                (elo, wins, games, now_ts, next_token, handle),
            )
        else:
            # Sanity-check initial rating relative to 800 baseline and games played
            games_for_bound = max(1, games)
            max_initial_jump = max(180, 120 * games_for_bound)
            if abs(elo - 800) > max_initial_jump:
                return False, "elo_delta_invalid"
            max_step = max(100, 65 * games_for_bound)
            elo = max(400, min(3200, max(800 - max_step, min(800 + max_step, elo))))
            cur.execute(
                """
                INSERT INTO elo_board (handle, elo, wins, games, updated_at, token)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (handle, elo, wins, games, now_ts, owner_token),
            )

        if token:
            cur.execute(
                "UPDATE players SET handle = ?, elo = ?, wins = ?, games = ?, updated_at = ? WHERE token = ?",
                (handle, elo, wins, games, now_ts, token),
            )
        DB.commit()
        return True, None

    return False, "invalid_kind"


# =============================================================================
# Live Multiplayer State: Rooms, ELO-Banded Queue, Spectators, Rate Limits
# =============================================================================

connected_clients = set()
rooms = {}  # code -> room dict
match_queues = {"blitz": [], "overtime": []}  # mode -> list of {client, mode, elo, joined_at}
ip_rate_buckets = {}  # bucket_key -> [timestamps]


def allow_rate(key: str, limit: int = 20, window: int = 60) -> bool:
    now = time.time()
    hist = [t for t in ip_rate_buckets.get(key, []) if now - t < window]
    if len(hist) >= limit:
        ip_rate_buckets[key] = hist
        return False
    hist.append(now)
    ip_rate_buckets[key] = hist
    return True


class WsClient:
    def __init__(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter, ip: str):
        self.reader = reader
        self.writer = writer
        self.ip = ip
        self.room_code = None
        self.side = None  # 'white' | 'black' | 'spectator'
        self.token = None  # room reconnect token
        self.player_token = None  # persistent guest auth token
        self.name = "Player"
        self.elo = 800
        self.deck = None
        self.closed = False
        self.last_seen = time.time()
        self.last_emote_at = 0.0

    async def send_json(self, obj: dict):
        if self.closed:
            return
        try:
            payload = json.dumps(obj, separators=(",", ":")).encode("utf-8")
            self.writer.write(encode_ws_frame(payload, opcode=0x1))
            await self.writer.drain()
        except Exception:
            self.closed = True

    async def send_pong(self, payload: bytes):
        if self.closed:
            return
        try:
            self.writer.write(encode_ws_frame(payload, opcode=0xA))
            await self.writer.drain()
        except Exception:
            self.closed = True

    async def close(self):
        if self.closed:
            return
        self.closed = True
        try:
            self.writer.write(encode_ws_frame(b"", opcode=0x8))
            await self.writer.drain()
        except Exception:
            pass
        try:
            self.writer.close()
            await self.writer.wait_closed()
        except Exception:
            pass


def encode_ws_frame(payload: bytes, opcode: int = 0x1) -> bytes:
    header = bytearray()
    header.append(0x80 | (opcode & 0x0F))
    length = len(payload)
    if length < 126:
        header.append(length)
    elif length < 65536:
        header.append(126)
        header.extend(struct.pack("!H", length))
    else:
        header.append(127)
        header.extend(struct.pack("!Q", length))
    return bytes(header) + payload


async def read_ws_frame(reader: asyncio.StreamReader):
    first_two = await reader.readexactly(2)
    b1, b2 = first_two[0], first_two[1]
    opcode = b1 & 0x0F
    masked = (b2 & 0x80) != 0
    length = b2 & 0x7F

    if length == 126:
        length = struct.unpack("!H", await reader.readexactly(2))[0]
    elif length == 127:
        length = struct.unpack("!Q", await reader.readexactly(8))[0]

    if length > 512 * 1024:
        raise ValueError("Frame too large")

    mask_key = await reader.readexactly(4) if masked else None
    payload = await reader.readexactly(length) if length > 0 else b""
    if masked and mask_key:
        payload = bytes(b ^ mask_key[i & 3] for i, b in enumerate(payload))
    return opcode, payload


def generate_room_code() -> str:
    for _ in range(60):
        code = "".join(random.choice(CODE_CHARS) for _ in range(4))
        if code not in rooms:
            return code
    return "".join(random.choice(CODE_CHARS) for _ in range(6))


def remove_from_queues(client: WsClient):
    for q in match_queues.values():
        q[:] = [entry for entry in q if entry["client"] is not client and not entry["client"].closed]


def compute_queue_band(wait_sec: float) -> int:
    return 150 + 75 * int(max(0.0, wait_sec) // 4)


async def broadcast_presence():
    total_q = sum(len(q) for q in match_queues.values())
    msg = {"type": "PRESENCE", "online": len(connected_clients), "inQueue": total_q}
    for c in list(connected_clients):
        if not c.closed:
            await c.send_json(msg)


async def expire_disconnected_seat(code: str, side: str, expected_token: str):
    await asyncio.sleep(RECONNECT_GRACE_SEC)
    room = rooms.get(code)
    if not room:
        return
    if room.get(side) is not None:
        return  # Reconnected!
    if room["tokens"].get(side) != expected_token:
        return

    other_side = "black" if side == "white" else "white"
    other = room.get(other_side)
    if other and not other.closed:
        await other.send_json({"type": "OPPONENT_LEFT"})
    for sp in list(room["spectators"]):
        if not sp.closed:
            await sp.send_json({"type": "OPPONENT_LEFT"})
    rooms.pop(code, None)


async def leave_room(client: WsClient, allow_grace: bool = False):
    remove_from_queues(client)
    code = client.room_code
    if not code:
        return
    side = client.side
    token = client.token
    client.room_code = None
    client.side = None
    client.token = None

    room = rooms.get(code)
    if not room:
        return

    if side == "spectator":
        room["spectators"].discard(client)
        return

    other_side = "black" if side == "white" else "white"
    other = room.get(other_side)
    room[side] = None

    # Allow 15s reconnect grace if match is live and opponent is still connected
    if allow_grace and other and not other.closed and token:
        await other.send_json({"type": "OPPONENT_RECONNECTING", "seconds": RECONNECT_GRACE_SEC})
        task = asyncio.create_task(expire_disconnected_seat(code, side, token))
        room["grace_tasks"][side] = task
        return

    if other and not other.closed:
        await other.send_json({"type": "OPPONENT_LEFT"})
    for sp in list(room["spectators"]):
        if not sp.closed:
            await sp.send_json({"type": "OPPONENT_LEFT"})

    if not room.get("white") and not room.get("black"):
        rooms.pop(code, None)


async def pair_players(host: WsClient, guest: WsClient, mode: str, code: str = None):
    code = code or generate_room_code()
    w_tok = secrets.token_hex(8)
    b_tok = secrets.token_hex(8)
    rooms[code] = {
        "white": host,
        "black": guest,
        "mode": mode,
        "rematch": set(),
        "spectators": set(),
        "tokens": {"white": w_tok, "black": b_tok},
        "grace_tasks": {},
        "last_state": None,
        "names": {"white": host.name, "black": guest.name},
        "elos": {"white": host.elo, "black": guest.elo},
    }
    host.room_code = code
    host.side = "white"
    host.token = w_tok
    guest.room_code = code
    guest.side = "black"
    guest.token = b_tok

    await host.send_json({
        "type": "MATCH_READY",
        "code": code,
        "side": "white",
        "mode": mode,
        "token": w_tok,
        "opponent": {"name": guest.name, "elo": guest.elo},
        "guestDeck": guest.deck,
    })
    await guest.send_json({
        "type": "MATCH_READY",
        "code": code,
        "side": "black",
        "mode": mode,
        "token": b_tok,
        "opponent": {"name": host.name, "elo": host.elo},
    })


def _safe_int(val, default: int, lo: int, hi: int) -> int:
    try:
        return max(lo, min(hi, int(val)))
    except Exception:
        return default


async def handle_ws_message(client: WsClient, raw: str):
    client.last_seen = time.time()
    try:
        msg = json.loads(raw)
    except Exception:
        return
    if not isinstance(msg, dict):
        return

    mtype = msg.get("type")

    if mtype == "PONG":
        return

    if mtype == "QUEUE_JOIN":
        await leave_room(client, allow_grace=False)
        mode = msg.get("mode") if msg.get("mode") in ("blitz", "overtime") else "blitz"
        client.name = sanitize_handle(msg.get("name") or "Player")
        client.elo = _safe_int(msg.get("elo"), 800, 400, 3200)
        client.deck = msg.get("deck")
        ptok = msg.get("playerToken")
        client.player_token = ptok if is_valid_token(ptok) else None

        q = match_queues[mode]
        now = time.time()
        q[:] = [e for e in q if not e["client"].closed and e["client"] is not client]

        # Try immediate ELO-banded pairing against existing waiting clients
        best_idx = None
        best_diff = None
        for idx, entry in enumerate(q):
            wait_sec = max(0.0, now - entry["joined_at"])
            band = compute_queue_band(wait_sec)
            diff = abs(entry["elo"] - client.elo)
            if diff <= band and (best_diff is None or diff < best_diff):
                best_diff = diff
                best_idx = idx

        if best_idx is not None:
            partner_entry = q.pop(best_idx)
            await pair_players(partner_entry["client"], client, mode)
        else:
            q.append({
                "client": client,
                "mode": mode,
                "elo": client.elo,
                "joined_at": now,
            })
            await client.send_json({"type": "QUEUE_WAITING", "mode": mode, "waitSec": 0, "band": 150})
        await broadcast_presence()
        return

    if mtype == "QUEUE_LEAVE":
        remove_from_queues(client)
        await client.send_json({"type": "QUEUE_LEFT"})
        await broadcast_presence()
        return

    if mtype == "CREATE_ROOM":
        if len(rooms) >= MAX_ROOMS:
            await client.send_json({"type": "ROOM_ERROR", "message": "Server at room capacity."})
            return
        if not allow_rate(client.ip, limit=18, window=60):
            await client.send_json({"type": "ROOM_ERROR", "message": "Too many rooms created. Wait a moment."})
            return
        await leave_room(client, allow_grace=False)
        code = generate_room_code()
        tok = secrets.token_hex(8)
        client.room_code = code
        client.side = "white"
        client.token = tok
        client.name = sanitize_handle(msg.get("name") or "Host")
        client.elo = _safe_int(msg.get("elo"), 800, 400, 3200)
        client.deck = msg.get("deck")
        ptok = msg.get("playerToken")
        client.player_token = ptok if is_valid_token(ptok) else None
        mode = msg.get("mode") if msg.get("mode") in ("blitz", "overtime") else "blitz"
        rooms[code] = {
            "white": client,
            "black": None,
            "mode": mode,
            "rematch": set(),
            "spectators": set(),
            "tokens": {"white": tok, "black": None},
            "grace_tasks": {},
            "last_state": None,
            "names": {"white": client.name, "black": "Guest"},
            "elos": {"white": client.elo, "black": 800},
        }
        await client.send_json({"type": "ROOM_CREATED", "code": code, "side": "white", "mode": mode, "token": tok})
        return

    if mtype == "JOIN_ROOM":
        code = str(msg.get("code") or "").strip().upper()
        room = rooms.get(code)
        if not room:
            await client.send_json({"type": "ROOM_ERROR", "message": "Room not found."})
            return
        if room.get("black") is not None:
            await client.send_json({"type": "ROOM_ERROR", "message": "Room is full."})
            return
        if room.get("white") is client:
            return

        await leave_room(client, allow_grace=False)
        tok = secrets.token_hex(8)
        client.room_code = code
        client.side = "black"
        client.token = tok
        client.name = sanitize_handle(msg.get("name") or "Guest")
        client.elo = _safe_int(msg.get("elo"), 800, 400, 3200)
        client.deck = msg.get("deck")
        ptok = msg.get("playerToken")
        client.player_token = ptok if is_valid_token(ptok) else None
        room["black"] = client
        room["tokens"]["black"] = tok
        room["names"]["black"] = client.name
        room["elos"]["black"] = client.elo
        room["rematch"] = set()

        host = room["white"]
        await host.send_json({
            "type": "MATCH_READY",
            "code": code,
            "side": "white",
            "mode": room["mode"],
            "token": room["tokens"]["white"],
            "opponent": {"name": client.name, "elo": client.elo},
            "guestDeck": client.deck,
        })
        await client.send_json({
            "type": "MATCH_READY",
            "code": code,
            "side": "black",
            "mode": room["mode"],
            "token": tok,
            "opponent": {"name": host.name, "elo": host.elo},
        })
        return

    if mtype == "WATCH_ROOM":
        code = str(msg.get("code") or "").strip().upper()
        room = rooms.get(code)
        if not room:
            await client.send_json({"type": "ROOM_ERROR", "message": "Room not found to spectate."})
            return
        await leave_room(client, allow_grace=False)
        client.room_code = code
        client.side = "spectator"
        room["spectators"].add(client)
        await client.send_json({
            "type": "WATCH_JOINED",
            "code": code,
            "mode": room["mode"],
            "white": {"name": room["names"]["white"], "elo": room["elos"]["white"]},
            "black": {"name": room["names"]["black"], "elo": room["elos"]["black"]},
            "state": room.get("last_state"),
        })
        return

    if mtype == "RECONNECT":
        code = str(msg.get("code") or "").strip().upper()
        tok = str(msg.get("token") or "")
        room = rooms.get(code)
        if not room or not tok:
            await client.send_json({"type": "ROOM_ERROR", "message": "Session expired."})
            return
        matched_side = None
        for s in ("white", "black"):
            if room["tokens"].get(s) == tok and room.get(s) is None:
                matched_side = s
                break
        if not matched_side:
            await client.send_json({"type": "ROOM_ERROR", "message": "Seat no longer available."})
            return

        # Cancel grace expiry task and reseat player
        gt = room["grace_tasks"].pop(matched_side, None)
        if gt:
            gt.cancel()
        client.room_code = code
        client.side = matched_side
        client.token = tok
        room[matched_side] = client
        other_side = "black" if matched_side == "white" else "white"
        other = room.get(other_side)
        if other and not other.closed:
            await other.send_json({"type": "OPPONENT_RECONNECTED"})
        await client.send_json({
            "type": "RECONNECTED",
            "code": code,
            "side": matched_side,
            "mode": room["mode"],
            "opponent": {"name": room["names"][other_side], "elo": room["elos"][other_side]},
            "state": room.get("last_state"),
        })
        return

    if mtype == "LEAVE_ROOM":
        await leave_room(client, allow_grace=False)
        await broadcast_presence()
        return

    # Room relay messages
    code = client.room_code
    if not code or code not in rooms:
        return
    room = rooms[code]
    if client.side == "spectator":
        return

    other_side = "black" if client.side == "white" else "white"
    other = room.get(other_side)

    if mtype == "REMATCH_REQ":
        room["rematch"].add(client.side)
        if other and not other.closed:
            await other.send_json({"type": "REMATCH_OFFERED"})
        if "white" in room["rematch"] and "black" in room["rematch"]:
            room["rematch"] = set()
            if room["white"]:
                await room["white"].send_json({"type": "REMATCH_START"})
            if room["black"]:
                await room["black"].send_json({"type": "REMATCH_START"})
        return

    if mtype == "EMOTE":
        now = time.time()
        if now - client.last_emote_at < EMOTE_COOLDOWN_SEC:
            return
        emote_id = re.sub(r"[^A-Za-z0-9_\-]", "", str(msg.get("emoteId") or ""))[:24]
        if not emote_id:
            return
        client.last_emote_at = now
        out = {"type": "EMOTE", "emoteId": emote_id, "side": client.side}
        if other and not other.closed:
            await other.send_json(out)
        for sp in list(room["spectators"]):
            if not sp.closed:
                await sp.send_json(out)
        return

    if mtype == "STATE":
        room["last_state"] = msg.get("state")

    if other and not other.closed:
        await other.send_json(msg)

    # Relay live STATE & EVENT packets to all spectators!
    if mtype in ("STATE", "EVENT") and room["spectators"]:
        for sp in list(room["spectators"]):
            if not sp.closed:
                await sp.send_json(msg)


async def matchmaking_loop():
    while True:
        await asyncio.sleep(1.0)
        try:
            now = time.time()
            changed = False
            for mode, q in match_queues.items():
                before = len(q)
                q[:] = [e for e in q if not e["client"].closed]
                if len(q) != before:
                    changed = True

                # Attempt ELO-banded human pairings
                i = 0
                while i < len(q):
                    a = q[i]
                    best_j = None
                    best_diff = None
                    for j in range(i + 1, len(q)):
                        b = q[j]
                        wait_sec = max(0.0, now - min(a["joined_at"], b["joined_at"]))
                        band = compute_queue_band(wait_sec)
                        diff = abs(a["elo"] - b["elo"])
                        if diff <= band and (best_diff is None or diff < best_diff):
                            best_diff = diff
                            best_j = j
                    if best_j is not None:
                        b = q.pop(best_j)
                        q.pop(i)
                        await pair_players(a["client"], b["client"], mode)
                        changed = True
                    else:
                        i += 1

                # Apply 12s bot fallback or send QUEUE_TICK updates
                remaining = []
                for entry in q:
                    client = entry["client"]
                    if client.closed:
                        changed = True
                        continue
                    wait_sec = max(0.0, now - entry["joined_at"])
                    band = compute_queue_band(wait_sec)
                    if wait_sec >= QUEUE_BOT_FALLBACK_SEC:
                        bot_id = pick_closest_bot(entry["elo"])
                        await client.send_json({
                            "type": "QUEUE_BOT_FALLBACK",
                            "mode": mode,
                            "botId": bot_id,
                            "elo": entry["elo"],
                        })
                        changed = True
                    else:
                        remaining.append(entry)
                        await client.send_json({
                            "type": "QUEUE_TICK",
                            "mode": mode,
                            "waitSec": int(wait_sec),
                            "band": band,
                        })
                q[:] = remaining

            if changed:
                await broadcast_presence()
        except Exception:
            pass


async def heartbeat_loop():
    while True:
        await asyncio.sleep(HEARTBEAT_SEC)
        try:
            for c in list(connected_clients):
                if c.closed:
                    connected_clients.discard(c)
                    continue
                await c.send_json({"type": "PING"})
        except Exception:
            pass


async def handle_websocket(reader: asyncio.StreamReader, writer: asyncio.StreamWriter, ws_key: str, ip: str):
    accept_src = (ws_key.strip() + WS_GUID).encode("utf-8")
    accept_val = base64.b64encode(hashlib.sha1(accept_src).digest()).decode("ascii")
    response = (
        "HTTP/1.1 101 Switching Protocols\r\n"
        "Upgrade: websocket\r\n"
        "Connection: Upgrade\r\n"
        f"Sec-WebSocket-Accept: {accept_val}\r\n"
        "\r\n"
    )
    writer.write(response.encode("ascii"))
    await writer.drain()

    client = WsClient(reader, writer, ip)
    connected_clients.add(client)
    await broadcast_presence()
    try:
        while not client.closed:
            opcode, payload = await read_ws_frame(reader)
            if opcode == 0x8:
                break
            elif opcode == 0x9:
                await client.send_pong(payload)
            elif opcode == 0xA:
                client.last_seen = time.time()
            elif opcode == 0x1:
                await handle_ws_message(client, payload.decode("utf-8", errors="ignore"))
    except (asyncio.IncompleteReadError, ConnectionResetError, BrokenPipeError, ValueError):
        pass
    finally:
        connected_clients.discard(client)
        await leave_room(client, allow_grace=True)
        await client.close()
        await broadcast_presence()


async def send_json_http(writer: asyncio.StreamWriter, obj: dict, status: str = "200 OK", head_only: bool = False):
    body = json.dumps(obj, separators=(",", ":")).encode("utf-8")
    header = (
        f"HTTP/1.1 {status}\r\n"
        "Content-Type: application/json; charset=utf-8\r\n"
        f"Content-Length: {len(body)}\r\n"
        "Cache-Control: no-store\r\n"
        f"{CORS_HEADERS}"
        "Connection: close\r\n"
        "\r\n"
    ).encode("ascii")
    writer.write(header if head_only else header + body)
    await writer.drain()


async def send_cors_preflight(writer: asyncio.StreamWriter):
    header = (
        "HTTP/1.1 204 No Content\r\n"
        f"{CORS_HEADERS}"
        "Content-Length: 0\r\n"
        "Connection: close\r\n"
        "\r\n"
    ).encode("ascii")
    writer.write(header)
    await writer.drain()


async def read_json_body(reader: asyncio.StreamReader, headers: dict, max_bytes: int = 8192):
    try:
        clen = int(headers.get("content-length") or 0)
    except Exception:
        return None, "400 Bad Request", "invalid_content_length"
    if clen < 0:
        return None, "400 Bad Request", "invalid_content_length"
    if clen > max_bytes:
        return None, "413 Payload Too Large", "payload_too_large"
    body = await reader.readexactly(clen) if clen > 0 else b"{}"
    try:
        payload = json.loads(body.decode("utf-8", errors="ignore"))
    except Exception:
        return None, "400 Bad Request", "invalid_json"
    if not isinstance(payload, dict):
        return None, "400 Bad Request", "invalid_json"
    return payload, None, None


async def serve_static(writer: asyncio.StreamWriter, raw_path: str, head_only: bool = False, headers: dict = None):
    parsed = urlparse(raw_path)

    if parsed.path == "/health":
        await send_json_http(
            writer,
            {
                "status": "ok",
                "rooms": len(rooms),
                "online": len(connected_clients),
                "queue": sum(len(q) for q in match_queues.values()),
            },
            head_only=head_only,
        )
        return

    if parsed.path == "/api/leaderboard":
        qs = parse_qs(parsed.query)
        date_key = (qs.get("date") or [time.strftime("%Y-%m-%d")])[0][:10]
        board = db_get_leaderboard(date_key)
        board["online"] = len(connected_clients)
        board["inQueue"] = sum(len(q) for q in match_queues.values())
        await send_json_http(writer, board, head_only=head_only)
        return

    if parsed.path == "/api/profile":
        qs = parse_qs(parsed.query)
        tok = (qs.get("token") or [None])[0]
        if not tok and headers:
            tok = headers.get("x-player-token")
        data, err = db_get_profile(tok or "")
        if err == "invalid_token":
            await send_json_http(writer, {"ok": False, "error": err}, status="400 Bad Request", head_only=head_only)
            return
        if err == "not_found":
            await send_json_http(writer, {"ok": False, "error": err}, status="404 Not Found", head_only=head_only)
            return
        await send_json_http(writer, data, head_only=head_only)
        return

    rel = parsed.path.lstrip("/") or "index.html"
    target = (ROOT / rel).resolve()

    try:
        target.relative_to(ROOT)
    except ValueError:
        writer.write(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 9\r\nConnection: close\r\n\r\nForbidden")
        await writer.drain()
        return

    if target.is_dir():
        target = target / "index.html"

    if not target.is_file():
        writer.write(b"HTTP/1.1 404 Not Found\r\nContent-Length: 9\r\nConnection: close\r\n\r\nNot Found")
        await writer.drain()
        return

    data = target.read_bytes()
    ext = target.suffix.lower()
    ctype = MIME_OVERRIDES.get(ext) or mimetypes.guess_type(str(target))[0] or "application/octet-stream"

    header = (
        "HTTP/1.1 200 OK\r\n"
        f"Content-Type: {ctype}\r\n"
        f"Content-Length: {len(data)}\r\n"
        "Cache-Control: no-cache\r\n"
        "Connection: close\r\n"
        "\r\n"
    ).encode("ascii")
    writer.write(header if head_only else header + data)
    await writer.drain()


async def handle_api_post(reader: asyncio.StreamReader, writer: asyncio.StreamWriter, path_only: str, headers: dict, ip: str):
    if path_only == "/api/auth/guest":
        if not allow_rate(f"auth:{ip}", limit=30, window=60):
            await send_json_http(writer, {"ok": False, "error": "rate_limited"}, status="429 Too Many Requests")
            return
        payload, status, err = await read_json_body(reader, headers, max_bytes=4096)
        if err:
            await send_json_http(writer, {"ok": False, "error": err}, status=status)
            return
        res = db_auth_guest(payload)
        await send_json_http(writer, res)
        return

    if path_only == "/api/profile":
        if not allow_rate(f"profile:{ip}", limit=40, window=60):
            await send_json_http(writer, {"ok": False, "error": "rate_limited"}, status="429 Too Many Requests")
            return
        payload, status, err = await read_json_body(reader, headers, max_bytes=MAX_PROFILE_BYTES + 8192)
        if err:
            await send_json_http(writer, {"ok": False, "error": err}, status=status)
            return
        tok = payload.get("token") or headers.get("x-player-token") or ""
        ok, info, st = db_save_profile(str(tok), payload)
        if not ok:
            await send_json_http(writer, {"ok": False, "error": info}, status=st)
            return
        await send_json_http(writer, {"ok": True, "updatedAt": info})
        return

    if path_only == "/api/account/delete":
        if not allow_rate(f"delete:{ip}", limit=15, window=60):
            await send_json_http(writer, {"ok": False, "error": "rate_limited"}, status="429 Too Many Requests")
            return
        payload, status, err = await read_json_body(reader, headers, max_bytes=4096)
        if err:
            await send_json_http(writer, {"ok": False, "error": err}, status=status)
            return
        tok = payload.get("token") or headers.get("x-player-token") or ""
        ok, del_err = db_delete_account(str(tok), payload.get("handle"))
        if not ok:
            await send_json_http(writer, {"ok": False, "error": del_err}, status="400 Bad Request")
            return
        await send_json_http(writer, {"ok": True, "deleted": True})
        return

    if path_only == "/api/report":
        if not allow_rate(f"report:{ip}", limit=8, window=300):
            await send_json_http(writer, {"ok": False, "error": "rate_limited"}, status="429 Too Many Requests")
            return
        payload, status, err = await read_json_body(reader, headers, max_bytes=4096)
        if err:
            await send_json_http(writer, {"ok": False, "error": err}, status=status)
            return
        if not payload.get("reporterToken") and headers.get("x-player-token"):
            payload["reporterToken"] = headers.get("x-player-token")
        ok, rep_err = db_log_report(payload)
        if not ok:
            await send_json_http(writer, {"ok": False, "error": rep_err}, status="400 Bad Request")
            return
        await send_json_http(writer, {"ok": True, "reported": True})
        return

    if path_only == "/api/score":
        if not allow_rate(ip, limit=30, window=60):
            await send_json_http(writer, {"ok": False, "error": "rate_limited"}, status="429 Too Many Requests")
            return
        payload, status, err = await read_json_body(reader, headers, max_bytes=8192)
        if err:
            await send_json_http(writer, {"ok": False, "error": err}, status=status)
            return
        if not payload.get("token") and not payload.get("playerToken") and headers.get("x-player-token"):
            payload["token"] = headers.get("x-player-token")
        ok, score_err = db_record_score(payload)
        if not ok:
            st = "403 Forbidden" if score_err in ("invalid_token", "handle_taken") else "400 Bad Request"
            await send_json_http(writer, {"ok": False, "error": score_err}, status=st)
            return
        await send_json_http(writer, {"ok": True})
        return

    await send_json_http(writer, {"ok": False, "error": "not_found"}, status="404 Not Found")


async def handle_connection(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
    peer = writer.get_extra_info("peername")
    ip = peer[0] if peer else "unknown"
    try:
        raw_head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=10.0)
    except Exception:
        writer.close()
        return

    lines = raw_head.decode("iso-8859-1", errors="ignore").split("\r\n")
    if not lines or not lines[0]:
        writer.close()
        return

    parts = lines[0].split(" ")
    if len(parts) < 2:
        writer.close()
        return
    method, path = parts[0], parts[1]
    path_only = urlparse(path).path

    headers = {}
    for line in lines[1:]:
        if ":" in line:
            k, v = line.split(":", 1)
            headers[k.strip().lower()] = v.strip()

    if headers.get("upgrade", "").lower() == "websocket" and "sec-websocket-key" in headers:
        await handle_websocket(reader, writer, headers["sec-websocket-key"], ip)
        return

    if method == "OPTIONS" and (path_only.startswith("/api/") or path_only == "/health"):
        await send_cors_preflight(writer)
    elif method == "GET":
        await serve_static(writer, path, head_only=False, headers=headers)
    elif method == "HEAD":
        await serve_static(writer, path, head_only=True, headers=headers)
    elif method == "POST" and path_only.startswith("/api/"):
        await handle_api_post(reader, writer, path_only, headers, ip)
    else:
        writer.write(b"HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
        await writer.drain()

    try:
        writer.close()
        await writer.wait_closed()
    except Exception:
        pass


async def main():
    asyncio.create_task(heartbeat_loop())
    asyncio.create_task(matchmaking_loop())
    server = await asyncio.start_server(handle_connection, HOST, PORT)
    print(f"Drop-Chess server running at http://{HOST}:{PORT} (WebSocket at ws://{HOST}:{PORT}/ws, DB at {DB_PATH})")
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(main())
