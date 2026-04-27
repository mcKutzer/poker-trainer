"""
server.py — FastAPI Backend for Poker Trainer Web App

Provides REST API endpoints for tournament management, hand analysis,
and progress tracking. Uses SQLite for persistence.

Run with:  python server.py
"""

import os
import sys
import re
import glob
import json
import time
import sqlite3
import threading
from datetime import datetime
from typing import Optional

# Ensure same-directory imports work
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from dotenv import load_dotenv
load_dotenv(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".env"))

import anthropic
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware

from parser import parse_file
from analyzer import analyze_hand, AnalysisResult
from report import compute_session_stats
from practice import PracticeGame

# ── Hardcoded config ──────────────────────────────────────────────────────────
HERO_NAME = "MC Kutzer"
HAND_HISTORY_DIR = r"C:\Users\mckut\AppData\Local\PokerStars\HandHistory\MCKutzer"
MODEL = "claude-sonnet-4-20250514"
DELAY = 1.0

_code_dir = os.path.dirname(os.path.abspath(__file__))
_project_root = os.path.normpath(os.path.join(_code_dir, ".."))
OUTPUT_DIR = os.path.join(_project_root, "output")
DB_PATH = os.path.join(OUTPUT_DIR, "poker_trainer.db")

# ── Global progress tracker ───────────────────────────────────────────────────
analysis_progress: dict = {}

# ── FastAPI app ───────────────────────────────────────────────────────────────
app = FastAPI(title="Poker Trainer API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Database initialization ───────────────────────────────────────────────────

def get_db() -> sqlite3.Connection:
    """Open a SQLite connection with row_factory set."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    """Create database tables if they don't exist."""
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    conn = get_db()
    cur = conn.cursor()

    cur.executescript("""
        CREATE TABLE IF NOT EXISTS tournaments (
            id TEXT PRIMARY KEY,
            date TEXT,
            game_info TEXT,
            file_path TEXT,
            analyzed_at TEXT,
            hand_count INTEGER DEFAULT 0,
            active_hand_count INTEGER DEFAULT 0,
            vpip REAL DEFAULT 0,
            pfr REAL DEFAULT 0,
            avg_m REAL DEFAULT 0,
            hands_won INTEGER DEFAULT 0,
            overall_summary TEXT
        );

        CREATE TABLE IF NOT EXISTS hands (
            hand_id TEXT PRIMARY KEY,
            tournament_id TEXT NOT NULL,
            level TEXT,
            small_blind INTEGER DEFAULT 0,
            big_blind INTEGER DEFAULT 0,
            ante INTEGER DEFAULT 0,
            timestamp TEXT,
            num_players INTEGER DEFAULT 0,
            button_seat INTEGER DEFAULT 0,
            hero_seat INTEGER DEFAULT 0,
            hero_position TEXT,
            hero_cards TEXT,
            hero_chips INTEGER DEFAULT 0,
            hero_bb_stack REAL DEFAULT 0,
            hero_m_ratio REAL DEFAULT 0,
            hero_result TEXT,
            hero_involved INTEGER DEFAULT 0,
            board_flop TEXT,
            board_turn TEXT,
            board_river TEXT,
            pot_total INTEGER DEFAULT 0,
            players TEXT,
            actions_preflop TEXT,
            actions_flop TEXT,
            actions_turn TEXT,
            actions_river TEXT,
            showdown TEXT,
            winners TEXT,
            analysis_text TEXT,
            analysis_success INTEGER DEFAULT 0,
            FOREIGN KEY (tournament_id) REFERENCES tournaments(id)
        );

        CREATE TABLE IF NOT EXISTS quiz_questions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            type TEXT NOT NULL,
            difficulty TEXT DEFAULT 'medium',
            question_data TEXT NOT NULL,
            created_at TEXT DEFAULT (datetime('now')),
            times_served INTEGER DEFAULT 0
        );
    """)

    conn.commit()
    conn.close()


# ── Summary prompt (mirrors main.py) ─────────────────────────────────────────

def _build_summary_prompt(hands, analyses: dict) -> str:
    """Build the overall session summary prompt for Claude."""
    stats = compute_session_stats(hands, HERO_NAME)
    snippets = []
    for h in hands:
        if h.hero_involved and h.hand_id in analyses:
            ar = analyses[h.hand_id]
            if ar.success:
                cards = " ".join(h.hero_cards) if h.hero_cards else "?"
                # Truncate each analysis to first 300 chars to keep prompt lean
                summary = ar.analysis_text[:300].rstrip()
                if len(ar.analysis_text) > 300:
                    summary += "…"
                snippets.append(
                    f"Hand #{h.hand_id} ({h.hero_position}, [{cards}], "
                    f"result: {h.hero_result}): {summary}"
                )

    return f"""You are a world-class MTT poker coach. Based on the session data below,
write a concise overall performance summary for {HERO_NAME}. Include:
1. Top 3 LEAKS (weaknesses to fix, with specific examples from hands)
2. Top 3 STRENGTHS (things done well)
3. Recommended study areas
4. An overall grade (A through F)

SESSION STATS:
- Hands dealt: {stats['hands_dealt']}
- VPIP: {stats['vpip_pct']}%  |  PFR: {stats['pfr_pct']}%
- Hands won: {stats['hands_won']}
- Average M-ratio: {stats['avg_m_ratio']}

HAND ANALYSES:
{chr(10).join(snippets[:15])}

Be specific, reference hand numbers, and keep it under 400 words."""


# ── Serialization helpers ─────────────────────────────────────────────────────

def _serialize_actions(actions: list) -> str:
    """Convert list of Action objects to JSON string."""
    result = []
    for a in actions:
        result.append({
            "player": a.player,
            "action": a.action,
            "amount": a.amount,
            "to_amount": a.to_amount,
        })
    return json.dumps(result)


def _serialize_players(players: list) -> str:
    """Convert list of PlayerInfo objects to JSON string."""
    result = []
    for p in players:
        result.append({
            "seat": p.seat,
            "name": p.name,
            "chips": p.chips,
            "bounty": p.bounty,
        })
    return json.dumps(result)


def _serialize_showdown(showdown: list) -> str:
    """Convert list of ShowdownEntry objects to JSON string."""
    result = []
    for s in showdown:
        result.append({
            "player": s.player,
            "cards": s.cards,
            "hand_description": s.hand_description,
        })
    return json.dumps(result)


# ── Save tournament to DB ─────────────────────────────────────────────────────

def save_tournament_to_db(
    tid: str,
    date: str,
    game_info: str,
    file_path: str,
    hands: list,
    analyses: dict,
    overall_summary: Optional[str],
) -> None:
    """Persist tournament and all hands to SQLite."""
    stats = compute_session_stats(hands, HERO_NAME)
    active_count = sum(1 for h in hands if h.hero_involved)

    conn = get_db()
    cur = conn.cursor()

    # Insert/replace tournament row
    cur.execute("""
        INSERT OR REPLACE INTO tournaments
            (id, date, game_info, file_path, analyzed_at, hand_count,
             active_hand_count, vpip, pfr, avg_m, hands_won, overall_summary)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        tid,
        date,
        game_info,
        file_path,
        datetime.now().isoformat(),
        stats["total_hands"],
        active_count,
        stats["vpip_pct"],
        stats["pfr_pct"],
        stats["avg_m_ratio"],
        stats["hands_won"],
        overall_summary,
    ))

    # Insert/replace each hand
    for hand in hands:
        ar = analyses.get(hand.hand_id)
        analysis_text = ar.analysis_text if ar and ar.success else None
        analysis_success = 1 if ar and ar.success else 0

        cur.execute("""
            INSERT OR REPLACE INTO hands
                (hand_id, tournament_id, level, small_blind, big_blind, ante,
                 timestamp, num_players, button_seat, hero_seat, hero_position,
                 hero_cards, hero_chips, hero_bb_stack, hero_m_ratio, hero_result,
                 hero_involved, board_flop, board_turn, board_river, pot_total,
                 players, actions_preflop, actions_flop, actions_turn, actions_river,
                 showdown, winners, analysis_text, analysis_success)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            hand.hand_id,
            tid,
            hand.level,
            hand.small_blind,
            hand.big_blind,
            hand.ante,
            hand.timestamp,
            hand.num_players,
            hand.button_seat,
            hand.hero_seat,
            hand.hero_position,
            json.dumps(hand.hero_cards) if hand.hero_cards else None,
            hand.hero_chips,
            hand.hero_bb_stack,
            hand.hero_m_ratio,
            hand.hero_result,
            1 if hand.hero_involved else 0,
            json.dumps(hand.board_flop) if hand.board_flop else json.dumps([]),
            hand.board_turn,
            hand.board_river,
            hand.pot_total,
            _serialize_players(hand.players),
            _serialize_actions(hand.actions_preflop),
            _serialize_actions(hand.actions_flop),
            _serialize_actions(hand.actions_turn),
            _serialize_actions(hand.actions_river),
            _serialize_showdown(hand.showdown),
            json.dumps(hand.winners),
            analysis_text,
            analysis_success,
        ))

    conn.commit()
    conn.close()


# ── Background analysis task ──────────────────────────────────────────────────

def run_analysis_task(tid: str, file_path: str, date: str, game_info: str) -> None:
    """
    Full analysis pipeline run in a background thread.
    Updates analysis_progress[tid] throughout.
    """
    try:
        # Step 1: Parsing
        analysis_progress[tid] = {
            "status": "parsing",
            "progress": 0,
            "total": 0,
            "error": None,
        }

        hands = parse_file(file_path, HERO_NAME)
        active_hands = [h for h in hands if h.hero_involved]

        # Step 2: Analyzing
        analysis_progress[tid] = {
            "status": "analyzing",
            "progress": 0,
            "total": len(active_hands),
            "error": None,
        }

        analyses: dict[str, AnalysisResult] = {}

        for i, hand in enumerate(active_hands):
            result = analyze_hand(hand, model=MODEL)
            analyses[hand.hand_id] = result
            analysis_progress[tid] = {
                "status": "analyzing",
                "progress": i + 1,
                "total": len(active_hands),
                "error": None,
            }
            time.sleep(DELAY)

        # Step 3: Overall summary
        analysis_progress[tid] = {
            "status": "summarizing",
            "progress": len(active_hands),
            "total": len(active_hands),
            "error": None,
        }

        overall_summary = None
        if len(active_hands) >= 2:
            client = anthropic.Anthropic()
            try:
                resp = client.messages.create(
                    model=MODEL,
                    max_tokens=1000,
                    temperature=0.3,
                    messages=[{
                        "role": "user",
                        "content": _build_summary_prompt(hands, analyses),
                    }],
                )
                overall_summary = "".join(
                    b.text for b in resp.content if hasattr(b, "text")
                ).strip()
            except Exception as e:
                # Non-fatal: continue without summary
                overall_summary = None

        # Step 4: Save to DB
        save_tournament_to_db(
            tid=tid,
            date=date,
            game_info=game_info,
            file_path=file_path,
            hands=hands,
            analyses=analyses,
            overall_summary=overall_summary,
        )

        analysis_progress[tid] = {
            "status": "done",
            "progress": len(active_hands),
            "total": len(active_hands),
            "error": None,
        }

    except Exception as e:
        analysis_progress[tid] = {
            "status": "error",
            "progress": 0,
            "total": 0,
            "error": str(e),
        }


# ── Row helpers ───────────────────────────────────────────────────────────────

def _parse_json_field(value, default=None):
    """Safely parse a JSON field from the DB."""
    if value is None:
        return default
    if isinstance(value, (list, dict)):
        return value
    try:
        return json.loads(value)
    except (json.JSONDecodeError, TypeError):
        return default


def _tournament_row_to_dict(row: sqlite3.Row) -> dict:
    """Convert a tournament DB row to a dict."""
    return dict(row)


def _hand_row_to_dict(row: sqlite3.Row) -> dict:
    """Convert a hand DB row to dict with JSON fields parsed."""
    d = dict(row)
    d["hero_cards"] = _parse_json_field(d.get("hero_cards"))
    d["board_flop"] = _parse_json_field(d.get("board_flop"), [])
    d["players"] = _parse_json_field(d.get("players"), [])
    d["actions_preflop"] = _parse_json_field(d.get("actions_preflop"), [])
    d["actions_flop"] = _parse_json_field(d.get("actions_flop"), [])
    d["actions_turn"] = _parse_json_field(d.get("actions_turn"), [])
    d["actions_river"] = _parse_json_field(d.get("actions_river"), [])
    d["showdown"] = _parse_json_field(d.get("showdown"), [])
    d["winners"] = _parse_json_field(d.get("winners"), [])
    d["hero_involved"] = bool(d.get("hero_involved", 0))
    d["analysis_success"] = bool(d.get("analysis_success", 0))
    return d


# ── Startup ───────────────────────────────────────────────────────────────────

@app.on_event("startup")
def startup_event():
    """Initialize the database on server start."""
    init_db()


# ── API Endpoints ─────────────────────────────────────────────────────────────

@app.delete("/api/tournament/{tid}")
def delete_tournament(tid: str):
    """Delete a tournament and all its hands from the database."""
    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT id FROM tournaments WHERE id = ?", (tid,))
    if not cur.fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail=f"Tournament {tid} not found")
    cur.execute("DELETE FROM hands WHERE tournament_id = ?", (tid,))
    cur.execute("DELETE FROM tournaments WHERE id = ?", (tid,))
    conn.commit()
    conn.close()
    # Also clear any in-memory progress
    analysis_progress.pop(tid, None)
    return {"deleted": tid}


@app.get("/api/status")
def server_status():
    """Health check — confirms API key is configured."""
    key = os.environ.get("ANTHROPIC_API_KEY", "")
    return {
        "server": "ok",
        "api_key_set": bool(key),
        "api_key_prefix": key[:12] + "..." if key else None,
    }


@app.get("/api/tournaments")
def list_tournaments():
    """Return all analyzed tournaments ordered by date DESC, id DESC."""
    conn = get_db()
    cur = conn.cursor()
    cur.execute("""
        SELECT * FROM tournaments
        ORDER BY date DESC, id DESC
    """)
    rows = cur.fetchall()
    conn.close()
    return [_tournament_row_to_dict(r) for r in rows]


@app.get("/api/tournaments/available")
def list_available_tournaments():
    """
    Scan hand history directory for MTT files and cross-reference with DB
    to indicate which are already analyzed.
    """
    pattern = os.path.join(HAND_HISTORY_DIR, "HH*.txt")
    all_files = glob.glob(pattern)

    # Get already-analyzed tournament IDs from DB
    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT id FROM tournaments")
    analyzed_ids = {row["id"] for row in cur.fetchall()}
    conn.close()

    mtts = []
    for fpath in all_files:
        fname = os.path.basename(fpath)
        m = re.match(r'HH(\d{8})\s+(T\d+)\s+(.+?)\.txt$', fname)
        if not m:
            continue
        date_str = m.group(1)
        tid = m.group(2)
        game_info = m.group(3)
        display_date = f"{date_str[:4]}-{date_str[4:6]}-{date_str[6:]}"
        mtts.append({
            "id": tid,
            "date": display_date,
            "game_info": game_info,
            "file_path": fpath,
            "analyzed": tid in analyzed_ids,
            "label": f"{display_date} — {game_info}",
            "mtime": os.path.getmtime(fpath),
        })

    mtts.sort(key=lambda x: x["mtime"], reverse=True)
    # Remove mtime from output
    for m in mtts:
        del m["mtime"]

    return mtts


@app.get("/api/tournament/{tid}")
def get_tournament(tid: str):
    """Return a tournament row plus all its hands with JSON fields parsed."""
    conn = get_db()
    cur = conn.cursor()

    cur.execute("SELECT * FROM tournaments WHERE id = ?", (tid,))
    t_row = cur.fetchone()
    if not t_row:
        conn.close()
        raise HTTPException(status_code=404, detail=f"Tournament {tid} not found")

    tournament = _tournament_row_to_dict(t_row)

    cur.execute("""
        SELECT * FROM hands WHERE tournament_id = ?
        ORDER BY hand_id ASC
    """, (tid,))
    hand_rows = cur.fetchall()
    conn.close()

    tournament["hands"] = [_hand_row_to_dict(r) for r in hand_rows]
    return tournament


@app.get("/api/hand/{hand_id}")
def get_hand(hand_id: str):
    """Return a single hand with all JSON fields parsed."""
    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT * FROM hands WHERE hand_id = ?", (hand_id,))
    row = cur.fetchone()
    conn.close()

    if not row:
        raise HTTPException(status_code=404, detail=f"Hand {hand_id} not found")

    return _hand_row_to_dict(row)


@app.post("/api/analyze/{tid}")
def start_analysis(tid: str):
    """
    Start background analysis for a tournament file.
    Returns immediately; poll /api/analyze/status/{tid} for progress.
    """
    # Block if already actively running
    if tid in analysis_progress:
        current = analysis_progress[tid]
        if current.get("status") in ("parsing", "analyzing", "summarizing", "starting"):
            return {
                "message": "Analysis already in progress",
                "tournament_id": tid,
                "status": current,
            }

    # Find the file via glob
    pattern = os.path.join(HAND_HISTORY_DIR, f"HH* {tid} *.txt")
    matches = glob.glob(pattern)
    if not matches:
        raise HTTPException(
            status_code=404,
            detail=f"No hand history file found for tournament {tid}",
        )

    file_path = matches[0]
    fname = os.path.basename(file_path)
    m = re.match(r'HH(\d{8})\s+(T\d+)\s+(.+?)\.txt$', fname)
    if m:
        date_str = m.group(1)
        date = f"{date_str[:4]}-{date_str[4:6]}-{date_str[6:]}"
        game_info = m.group(3)
    else:
        date = datetime.now().strftime("%Y-%m-%d")
        game_info = "Unknown"

    # Pre-set status BEFORE starting thread to prevent race condition
    # where the frontend polls before the thread sets its own status
    analysis_progress[tid] = {"status": "starting", "progress": 0, "total": 0, "error": None}

    # Delete stale DB entry so a re-analysis gets a clean slate
    conn = get_db()
    conn.execute("DELETE FROM hands WHERE tournament_id = ?", (tid,))
    conn.execute("DELETE FROM tournaments WHERE id = ?", (tid,))
    conn.commit()
    conn.close()

    # Start background thread
    thread = threading.Thread(
        target=run_analysis_task,
        args=(tid, file_path, date, game_info),
        daemon=True,
    )
    thread.start()

    return {"message": "Analysis started", "tournament_id": tid}


@app.get("/api/analyze/status/{tid}")
def get_analysis_status(tid: str):
    """Return current analysis progress for a tournament."""
    if tid in analysis_progress:
        return analysis_progress[tid]

    # Check if it's already done in DB
    conn = get_db()
    cur = conn.cursor()
    cur.execute("SELECT id FROM tournaments WHERE id = ?", (tid,))
    row = cur.fetchone()
    conn.close()

    if row:
        return {
            "status": "done",
            "progress": 0,
            "total": 0,
            "error": None,
        }

    return {
        "status": "not_started",
        "progress": 0,
        "total": 0,
        "error": None,
    }


# ── Coach feature ─────────────────────────────────────────────────────────────

coach_status: dict = {"status": "idle", "result": "", "error": ""}
coach_chat_history: list = []  # [{role, content}]

COACH_SYSTEM_PROMPT = """You are a personal No-Limit Hold\'em MTT poker coach with access to a player\'s full tournament history and performance data. You provide honest, specific, actionable coaching based on real data — not generic advice.

Your coaching style:
- Direct and specific: always reference actual stats, percentages, and patterns from the data
- Prioritize the highest-EV improvements first
- Distinguish between leaks that cost chips (tactical) vs leaks that cost tournaments (strategic/ICM)
- When discussing improvement: compare recent performance to earlier performance to show trends

When responding to the initial analysis request, format your response with these exact section headers:

PERFORMANCE OVERVIEW
[1-2 sentences on overall skill level and trajectory]

TOP LEAKS
1. [Leak name]: [explanation with data reference + specific fix]
2. [Leak name]: [explanation with data reference + specific fix]
3. [Leak name]: [explanation with data reference + specific fix]

STRENGTHS
1. [strength with data reference]
2. [strength]

IMPROVEMENT PLAN
[3-4 concrete, prioritized action items]

NEXT TOURNAMENT FOCUS
[2-3 specific things to consciously apply in the next session]

When chatting, be conversational but always tie advice back to the player\'s actual data when possible."""


def _build_coach_context(overview: dict) -> str:
    """Format MTT overview data as a context block for the coach AI."""
    agg = overview.get("aggregate", {})
    trend = overview.get("trend", {})
    tournaments = overview.get("tournaments", [])

    lines = ["=== PLAYER PROFILE ==="]
    lines.append(f"Tournaments analyzed: {agg.get('total_tournaments', 0)}")
    lines.append(f"Total hands played: {agg.get('total_hands', 0)}")
    lines.append(f"Date range: {agg.get('date_range', 'N/A')}")
    lines.append(f"Overall VPIP: {agg.get('avg_vpip', 0)}%")
    lines.append(f"Overall PFR: {agg.get('avg_pfr', 0)}%")
    lines.append(f"Overall win rate: {agg.get('overall_win_rate', 0)}%")
    lines.append(f"Average M-ratio: {agg.get('avg_m', 0)}")

    if trend:
        lines.append("\n=== RECENT TREND (last 3 MTTs vs previous) ===")
        vpip_ch = trend.get("vpip_change", 0)
        pfr_ch = trend.get("pfr_change", 0)
        wr_ch = trend.get("win_rate_change", 0)
        lines.append(f"VPIP: {trend.get('recent_vpip', 0)}% ({'+' if vpip_ch >= 0 else ''}{vpip_ch}%)")
        lines.append(f"PFR:  {trend.get('recent_pfr', 0)}% ({'+' if pfr_ch >= 0 else ''}{pfr_ch}%)")
        lines.append(f"Win rate: {trend.get('recent_win_rate', 0)}% ({'+' if wr_ch >= 0 else ''}{wr_ch}%)")

    summaries = [t for t in tournaments if t.get("overall_summary")][-6:]
    if summaries:
        lines.append("\n=== TOURNAMENT-BY-TOURNAMENT ANALYSIS ===")
        for t in summaries:
            lines.append(f"\n[{t['date']} — {t.get('game_info', '')}]")
            lines.append(f"VPIP: {t.get('vpip', 0)}% | PFR: {t.get('pfr', 0)}% | Hands won: {t.get('hands_won', 0)}/{t.get('active_hand_count', 0)}")
            summary_text = t.get("overall_summary", "").strip()
            lines.append(summary_text[:500] + ("…" if len(summary_text) > 500 else ""))

    return "\n".join(lines)


def _run_coach_analysis(overview: dict) -> None:
    global coach_status, coach_chat_history
    try:
        context = _build_coach_context(overview)
        prompt = (
            "Based on my complete tournament history below, give me a full coaching analysis. "
            "Identify my biggest leaks, what I\'m doing well, and a specific plan to improve.\n\n"
            + context
        )
        client = anthropic.Anthropic()
        resp = client.messages.create(
            model=MODEL,
            max_tokens=1200,
            system=COACH_SYSTEM_PROMPT,
            messages=[{"role": "user", "content": prompt}],
        )
        result = "".join(b.text for b in resp.content if hasattr(b, "text")).strip()
        coach_chat_history.clear()
        coach_chat_history.append({"role": "user", "content": prompt})
        coach_chat_history.append({"role": "assistant", "content": result})
        coach_status = {"status": "done", "result": result, "error": ""}
    except Exception as e:
        coach_status = {"status": "error", "result": "", "error": str(e)}


@app.get("/api/coach/overview")
def get_coach_overview():
    conn = get_db()
    c = conn.cursor()
    c.execute("""
        SELECT id, date, game_info, hand_count, active_hand_count,
               vpip, pfr, avg_m, hands_won, overall_summary
        FROM tournaments
        WHERE analyzed_at IS NOT NULL
        ORDER BY date ASC, id ASC
    """)
    rows = c.fetchall()
    conn.close()

    if not rows:
        return {"tournaments": [], "aggregate": {}, "trend": {}}

    tournaments = [
        {
            "id": r[0], "date": r[1], "game_info": r[2],
            "hand_count": r[3], "active_hand_count": r[4],
            "vpip": r[5], "pfr": r[6], "avg_m": r[7],
            "hands_won": r[8], "overall_summary": r[9] or "",
        }
        for r in rows
    ]

    total_hands = sum(t["active_hand_count"] or 0 for t in tournaments)
    total_won   = sum(t["hands_won"] or 0 for t in tournaments)
    vpip_vals = [t["vpip"] for t in tournaments if t["vpip"]]
    pfr_vals  = [t["pfr"]  for t in tournaments if t["pfr"]]
    m_vals    = [t["avg_m"] for t in tournaments if t["avg_m"]]

    aggregate = {
        "total_tournaments": len(tournaments),
        "total_hands": total_hands,
        "overall_win_rate": round(total_won / total_hands * 100, 1) if total_hands else 0,
        "avg_vpip": round(sum(vpip_vals) / len(vpip_vals), 1) if vpip_vals else 0,
        "avg_pfr":  round(sum(pfr_vals)  / len(pfr_vals),  1) if pfr_vals  else 0,
        "avg_m":    round(sum(m_vals)    / len(m_vals),    1) if m_vals    else 0,
        "date_range": f"{tournaments[0]['date']} to {tournaments[-1]['date']}",
    }

    trend = {}
    if len(tournaments) >= 4:
        recent   = tournaments[-3:]
        previous = tournaments[max(0, len(tournaments) - 6):-3]
        if previous:
            def _avg(vals): return round(sum(vals) / len(vals), 1) if vals else 0
            recent_vpip = _avg([t["vpip"] for t in recent if t["vpip"]])
            prev_vpip   = _avg([t["vpip"] for t in previous if t["vpip"]])
            recent_pfr  = _avg([t["pfr"]  for t in recent if t["pfr"]])
            prev_pfr    = _avg([t["pfr"]  for t in previous if t["pfr"]])
            r_hands = sum(t["active_hand_count"] or 0 for t in recent)
            r_won   = sum(t["hands_won"] or 0 for t in recent)
            p_hands = sum(t["active_hand_count"] or 0 for t in previous)
            p_won   = sum(t["hands_won"] or 0 for t in previous)
            recent_wr = round(r_won / r_hands * 100, 1) if r_hands else 0
            prev_wr   = round(p_won / p_hands * 100, 1) if p_hands else 0
            trend = {
                "recent_vpip": recent_vpip, "recent_pfr": recent_pfr,
                "recent_win_rate": recent_wr,
                "vpip_change": round(recent_vpip - prev_vpip, 1),
                "pfr_change":  round(recent_pfr  - prev_pfr,  1),
                "win_rate_change": round(recent_wr - prev_wr, 1),
            }

    return {"tournaments": tournaments, "aggregate": aggregate, "trend": trend}


@app.post("/api/coach/analyze")
def start_coach_analysis():
    global coach_status
    if coach_status.get("status") == "running":
        return {"status": "already_running"}
    coach_status = {"status": "running", "result": "", "error": ""}
    overview = get_coach_overview()
    threading.Thread(target=_run_coach_analysis, args=(overview,), daemon=True).start()
    return {"status": "started"}


@app.get("/api/coach/analyze/status")
def get_coach_analysis_status():
    return coach_status


@app.post("/api/coach/chat")
async def coach_chat(request: Request):
    body = await request.json()
    message = (body.get("message") or "").strip()
    if not message:
        raise HTTPException(status_code=400, detail="No message provided")

    overview = get_coach_overview()
    context = _build_coach_context(overview)
    system = COACH_SYSTEM_PROMPT + "\n\n=== PLAYER DATA ===\n" + context

    coach_chat_history.append({"role": "user", "content": message})
    messages = coach_chat_history[-12:]

    try:
        client = anthropic.Anthropic()
        resp = client.messages.create(
            model=MODEL,
            max_tokens=800,
            system=system,
            messages=messages,
        )
        reply = "".join(b.text for b in resp.content if hasattr(b, "text")).strip()
        coach_chat_history.append({"role": "assistant", "content": reply})
        return {"reply": reply}
    except Exception as e:
        coach_chat_history.pop()
        raise HTTPException(status_code=500, detail=str(e))


# ── Quiz feature ──────────────────────────────────────────────────────────────

_QUIZ_PROMPTS = {
    "action": """Generate a No-Limit Hold'em MTT tournament scenario for a {difficulty} difficulty "What's Your Action?" quiz. The hero faces a decision. Return ONLY valid JSON, no other text:
{{
  "type": "action",
  "difficulty": "{difficulty}",
  "position": "BTN",
  "num_players": 6,
  "blinds": "100/200",
  "ante": 20,
  "effective_stack_bb": 50,
  "hero_cards": ["Ah", "Kd"],
  "board_flop": ["Qh", "Jc", "2s"],
  "board_turn": null,
  "board_river": null,
  "street": "flop",
  "pot": 1200,
  "scenario": "You raised BTN to 450, BB called. BB checks flop.",
  "options": [
    {{"id": "fold", "label": "Fold"}},
    {{"id": "check", "label": "Check"}},
    {{"id": "bet_half", "label": "Bet 600 (half pot)"}},
    {{"id": "bet_pot", "label": "Bet 1,200 (pot)"}},
    {{"id": "shove", "label": "Shove all-in"}}
  ],
  "best_option": "bet_half",
  "explanations": {{
    "fold": {{"verdict": "blunder", "ev_note": "Worst option", "text": "Folding here loses all equity..."}},
    "check": {{"verdict": "okay", "ev_note": "~0 EV", "text": "Check is passive on a board..."}},
    "bet_half": {{"verdict": "best", "ev_note": "+EV (recommended)", "text": "Betting half pot builds value..."}},
    "bet_pot": {{"verdict": "good", "ev_note": "Slightly less optimal", "text": "Pot-size bet is valid but..."}},
    "shove": {{"verdict": "mistake", "ev_note": "Overplays hand", "text": "Shoving 50bb into a small pot..."}}
  }},
  "key_concept": "Value betting top pair on dry boards"
}}

Difficulty guidelines — easy: clear top-pair value bets or obvious folds; medium: marginal draws, pot-odds decisions; hard: 3-bet pots, tricky textures, ICM; pro: GTO edge cases, polarised ranges.
Make the scenario realistic and varied. Choose positions, hands, boards, and bet sizes that fit the difficulty. Only include options that make sense for the situation (e.g. no shove with 200bb effective). Make sure cards are valid (no duplicate ranks+suits).""",

    "bet_sizing": """Generate a No-Limit Hold'em MTT scenario for a {difficulty} difficulty Bet Sizing quiz. The hero has the initiative and must choose the right bet size. Return ONLY valid JSON:
{{
  "type": "bet_sizing",
  "difficulty": "{difficulty}",
  "position": "BTN",
  "num_players": 6,
  "blinds": "100/200",
  "ante": 20,
  "effective_stack_bb": 40,
  "hero_cards": ["Kh", "Qh"],
  "board_flop": ["Jh", "Th", "2c"],
  "board_turn": null,
  "board_river": null,
  "street": "flop",
  "pot": 900,
  "scenario": "You c-bet flop IP, villain called. Turn checks through. River you bet for value.",
  "options": [
    {{"id": "25pct", "label": "25% pot (225)"}},
    {{"id": "50pct", "label": "50% pot (450)"}},
    {{"id": "75pct", "label": "75% pot (675)"}},
    {{"id": "125pct", "label": "125% pot overbet (1,125)"}}
  ],
  "best_option": "75pct",
  "explanations": {{
    "25pct": {{"verdict": "mistake", "ev_note": "Leaves value behind", "text": "Too small on this draw-heavy board..."}},
    "50pct": {{"verdict": "good", "ev_note": "Acceptable", "text": "Half pot is fine but undersizes..."}},
    "75pct": {{"verdict": "best", "ev_note": "Optimal sizing", "text": "Three-quarter pot balances value and protection..."}},
    "125pct": {{"verdict": "okay", "ev_note": "Situational", "text": "Overbet is polarising and can work but..."}}
  }},
  "key_concept": "Sizing for protection and value on draw-heavy boards"
}}
Make it realistic for the difficulty. Vary streets (flop/turn/river), positions, and hand types.""",

    "range_reading": """Generate a No-Limit Hold'em MTT scenario for a {difficulty} difficulty Range Reading quiz. The hero must identify villain's most likely range based on their betting line. Return ONLY valid JSON:
{{
  "type": "range_reading",
  "difficulty": "{difficulty}",
  "position": "BTN",
  "num_players": 6,
  "blinds": "100/200",
  "ante": 20,
  "effective_stack_bb": 45,
  "hero_cards": ["Qs", "Jh"],
  "board_flop": ["Ah", "8c", "3d"],
  "board_turn": "Kd",
  "board_river": null,
  "street": "turn",
  "pot": 2800,
  "scenario": "Villain (BB) check-raised the flop and called your flop re-raise. Now they lead the turn.",
  "villain_line": "BB: check-raise flop, lead turn",
  "options": [
    {{"id": "top_two", "label": "Two pair or better (AK, A8, A3, 88, 33)"}},
    {{"id": "top_pair", "label": "Top pair Ax hands for value"}},
    {{"id": "draws", "label": "Mostly draws and semi-bluffs"}},
    {{"id": "polarised", "label": "Polarised: nutted hands + bluffs, folding middle pairs"}}
  ],
  "best_option": "polarised",
  "explanations": {{
    "top_two": {{"verdict": "good", "ev_note": "Partially correct", "text": "Two pair+ is definitely in range, but..."}},
    "top_pair": {{"verdict": "mistake", "ev_note": "Too narrow", "text": "Check-raising with just Ax would be imbalanced..."}},
    "draws": {{"verdict": "okay", "ev_note": "Partially correct", "text": "Draws are present but check-raise usually shows strength..."}},
    "polarised": {{"verdict": "best", "ev_note": "Correct read", "text": "The check-raise + lead line is highly polarised in modern GTO play..."}}
  }},
  "key_concept": "Identifying polarised lines vs condensed ranges"
}}""",

    "preflop": """Generate a No-Limit Hold'em MTT preflop scenario. The hero must decide: fold, open-raise, call, 3-bet, or shove (choose the relevant options). Return ONLY valid JSON:
{{
  "type": "preflop",
  "difficulty": "medium",
  "position": "CO",
  "num_players": 6,
  "blinds": "200/400",
  "ante": 50,
  "effective_stack_bb": 28,
  "hero_cards": ["As", "7c"],
  "board_flop": null,
  "board_turn": null,
  "board_river": null,
  "street": "preflop",
  "pot": 650,
  "scenario": "Folds to you in CO. You have 28bb. Is A7o an open or a fold at this stack depth?",
  "action_before": "UTG folds, HJ folds",
  "options": [
    {{"id": "fold", "label": "Fold"}},
    {{"id": "open", "label": "Open to 900 (2.25x)"}},
    {{"id": "shove", "label": "Shove all-in (28bb)"}}
  ],
  "best_option": "shove",
  "explanations": {{
    "fold": {{"verdict": "mistake", "ev_note": "Folds too tight", "text": "A7o has too much equity to fold from CO at 28bb..."}},
    "open": {{"verdict": "okay", "ev_note": "Acceptable but not optimal", "text": "A min/standard open works but at 28bb you face awkward spots..."}},
    "shove": {{"verdict": "best", "ev_note": "Optimal at this stack depth", "text": "28bb is the shove-or-fold zone for most hands. A7o shoves profitably from CO..."}}
  }},
  "key_concept": "Preflop push/fold ranges at 20-30bb"
}}
Vary positions, stack depths (from 10bb to 100bb+), hand types (pocket pairs, suited aces, broadway, connectors). Include 3-bet scenarios sometimes.""",

    "pot_odds": """Generate a No-Limit Hold'em pot odds decision scenario. Hero must decide if they have the right price to call. Return ONLY valid JSON:
{{
  "type": "pot_odds",
  "difficulty": "medium",
  "position": "BB",
  "num_players": 2,
  "blinds": "200/400",
  "ante": 50,
  "effective_stack_bb": 35,
  "hero_cards": ["9h", "8h"],
  "board_flop": ["7h", "6c", "2s"],
  "board_turn": "As",
  "board_river": null,
  "street": "turn",
  "pot": 3200,
  "villain_bet": 2400,
  "scenario": "Villain bets 2,400 into 3,200. You have an open-ended straight draw. Are you getting the right odds?",
  "pot_odds_pct": 42.9,
  "required_equity_pct": 42.9,
  "hero_equity_pct": 36,
  "options": [
    {{"id": "fold", "label": "Fold — not getting the right price"}},
    {{"id": "call", "label": "Call — getting the right price"}},
    {{"id": "raise", "label": "Raise — semi-bluff with the draw"}}
  ],
  "best_option": "fold",
  "explanations": {{
    "fold": {{"verdict": "best", "ev_note": "Correct maths", "text": "To call 2,400 into a total pot of 5,600 you need 42.9% equity. An OESD has 8 outs × 2 = ~16% on the river, or counting implied odds approx 32%. Not enough to call naked..."}},
    "call": {{"verdict": "mistake", "ev_note": "Negative EV without implied odds", "text": "You need ~43% equity but only have ~16% naked (8 outs on river). Even with implied odds this is marginal at best..."}},
    "raise": {{"verdict": "good", "ev_note": "Has merit as semi-bluff", "text": "Raising as a semi-bluff with fold equity can be +EV. If villain folds 40%+ of the time, this becomes profitable..."}}
  }},
  "key_concept": "Pot odds calculation: call amount / (pot + call amount)"
}}
Vary the maths — sometimes the call IS correct (hero has enough equity), sometimes it isn't. Make the numbers exact and educational."""
}

_DIFFICULTY_LABELS = ["easy", "medium", "hard", "pro"]


def _generate_quiz_question(q_type: str, difficulty: str) -> dict:
    """Call Claude to generate a new quiz question. Returns parsed dict."""
    prompt_template = _QUIZ_PROMPTS.get(q_type)
    if not prompt_template:
        raise ValueError(f"Unknown quiz type: {q_type}")

    prompt = prompt_template.format(difficulty=difficulty)
    client = anthropic.Anthropic()

    for attempt in range(3):
        try:
            resp = client.messages.create(
                model=MODEL,
                max_tokens=1200,
                temperature=0.9,
                messages=[{"role": "user", "content": prompt}],
            )
            raw = "".join(b.text for b in resp.content if hasattr(b, "text")).strip()
            # Strip markdown code fences if present
            if raw.startswith("```"):
                raw = re.sub(r'^```[a-z]*\n?', '', raw)
                raw = re.sub(r'\n?```$', '', raw)
            data = json.loads(raw)
            return data
        except (json.JSONDecodeError, Exception) as e:
            if attempt == 2:
                raise RuntimeError(f"Failed to generate quiz question after 3 attempts: {e}")
            time.sleep(1)


@app.get("/api/quiz/types")
def get_quiz_types():
    """Return quiz type metadata and question counts per type/difficulty."""
    conn = get_db()
    c = conn.cursor()
    c.execute("SELECT type, difficulty, COUNT(*) as cnt FROM quiz_questions GROUP BY type, difficulty")
    rows = c.fetchall()
    conn.close()
    counts = {}
    for r in rows:
        counts.setdefault(r[0], {})[r[1] or "medium"] = r[2]
    return {"counts": counts}


@app.get("/api/quiz/question")
def get_quiz_question(type: str, difficulty: str = "medium", exclude: Optional[int] = None):
    """Return a quiz question (from DB if available, else generate one).
    exclude — id of the question just answered, so we never return the same one twice."""
    conn = get_db()
    c = conn.cursor()
    # Prefer least-served question of this type+difficulty, skipping the one just seen
    if exclude is not None:
        c.execute(
            "SELECT id, question_data FROM quiz_questions WHERE type=? AND difficulty=? AND id != ? ORDER BY times_served ASC LIMIT 1",
            (type, difficulty, exclude)
        )
    else:
        c.execute(
            "SELECT id, question_data FROM quiz_questions WHERE type=? AND difficulty=? ORDER BY times_served ASC LIMIT 1",
            (type, difficulty)
        )
    row = c.fetchone()

    if row:
        qid, qdata = row["id"], row["question_data"]
        c.execute("UPDATE quiz_questions SET times_served = times_served + 1 WHERE id = ?", (qid,))
        conn.commit()
        conn.close()
        return {"id": qid, "question": json.loads(qdata), "generated": False}

    conn.close()

    # Generate a new question
    try:
        data = _generate_quiz_question(type, difficulty)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    # Store it
    conn = get_db()
    c = conn.cursor()
    c.execute(
        "INSERT INTO quiz_questions (type, difficulty, question_data, times_served) VALUES (?,?,?,1)",
        (type, difficulty, json.dumps(data))
    )
    qid = c.lastrowid
    conn.commit()
    conn.close()

    return {"id": qid, "question": data, "generated": True}


# ── Equity calculation (Monte Carlo) ─────────────────────────────────────────

import random
from collections import Counter
from itertools import combinations as _combinations

# Card encoding: rank * 4 + suit
# Ranks: 2=0 … A=12   Suits: c=0, d=1, h=2, s=3
_RANK_INT = {'2':0,'3':1,'4':2,'5':3,'6':4,'7':5,'8':6,'9':7,'T':8,'J':9,'Q':10,'K':11,'A':12}
_SUIT_INT = {'c':0,'d':1,'h':2,'s':3}

def _parse_card(s):
    return _RANK_INT[s[0]] * 4 + _SUIT_INT[s[1]]

def _eval5(cards):
    """Evaluate exactly 5 card ints. Returns comparable tuple (higher = better)."""
    ranks = sorted([c // 4 for c in cards], reverse=True)
    suits = [c % 4 for c in cards]
    flush = len(set(suits)) == 1
    uniq  = sorted(set(ranks), reverse=True)
    straight, st_high = False, 0
    if len(uniq) == 5:
        if uniq[0] - uniq[4] == 4:
            straight, st_high = True, uniq[0]
        elif uniq == [12, 3, 2, 1, 0]:   # wheel A-2-3-4-5
            straight, st_high = True, 3
    cnt = Counter(ranks)
    freq = sorted(cnt.values(), reverse=True)
    by_freq = sorted(cnt, key=lambda r: (cnt[r], r), reverse=True)
    if straight and flush: return (8, st_high)
    if freq[0] == 4:       return (7, by_freq[0], tuple(by_freq[1:]))
    if freq[:2] == [3, 2]: return (6, by_freq[0], by_freq[1])
    if flush:              return (5, tuple(ranks))
    if straight:           return (4, st_high)
    if freq[0] == 3:       return (3, by_freq[0], tuple(sorted([r for r in ranks if cnt[r]!=3], reverse=True)))
    if freq[:2] == [2, 2]:
        pairs = sorted([r for r in cnt if cnt[r]==2], reverse=True)
        return (2, pairs[0], pairs[1], tuple(r for r in ranks if cnt[r]==1))
    if freq[0] == 2:       return (1, by_freq[0], tuple(sorted([r for r in ranks if cnt[r]==1], reverse=True)))
    return (0, tuple(ranks))

def _best_hand(cards):
    """Best 5-card hand from a list of 5-7 card ints."""
    if len(cards) == 5:
        return _eval5(cards)
    return max(_eval5(list(c)) for c in _combinations(cards, 5))

def _expand_range(villain_range, known_ints):
    """Convert hand-notation dict to list of (c1, c2, weight) card-int combos."""
    combos = []
    for hand_str, weight in villain_range.items():
        if not weight:
            continue
        r1c, r2c = hand_str[0], hand_str[1]
        r1, r2 = _RANK_INT.get(r1c), _RANK_INT.get(r2c)
        if r1 is None or r2 is None:
            continue
        is_pair   = (r1c == r2c)
        is_suited = (len(hand_str) > 2 and hand_str[2] == 's')
        if is_pair:
            suit_pairs = list(_combinations(range(4), 2))
        elif is_suited:
            suit_pairs = [(s, s) for s in range(4)]
        else:
            suit_pairs = [(s1, s2) for s1 in range(4) for s2 in range(4) if s1 != s2]
        for s1, s2 in suit_pairs:
            c1, c2 = r1*4+s1, r2*4+s2
            if c1 not in known_ints and c2 not in known_ints:
                combos.append((c1, c2, weight))
    return combos

@app.post("/api/equity")
async def calculate_equity(request: Request):
    """Monte Carlo equity vs a weighted villain range."""
    body        = await request.json()
    hero_strs   = body.get("hero_cards",   [])
    board_strs  = body.get("board_cards",  [])
    vrange      = body.get("villain_range", {})
    n_sims      = min(int(body.get("simulations", 4000)), 10000)

    hero_ints  = [_parse_card(c) for c in hero_strs  if len(c) >= 2]
    board_ints = [_parse_card(c) for c in board_strs if len(c) >= 2]
    known      = set(hero_ints + board_ints)
    deck       = [c for c in range(52) if c not in known]
    to_deal    = 5 - len(board_ints)

    combos = _expand_range(vrange, known)
    if not combos:
        return {"win": 0.0, "tie": 0.0, "lose": 0.0, "equity": 0.0, "combos": 0}

    total_w = sum(w for _, _, w in combos)
    # Build CDF for weighted sampling
    cdf, acc = [], 0.0
    for c1, c2, w in combos:
        acc += w / total_w
        cdf.append((acc, c1, c2))

    wins = ties = losses = 0

    for _ in range(n_sims):
        r = random.random()
        c1 = c2 = -1
        for acc_val, v1, v2 in cdf:
            if r <= acc_val:
                c1, c2 = v1, v2
                break

        villain_set = {c1, c2}
        if villain_set & known:
            continue

        available = [c for c in deck if c not in villain_set]
        if to_deal > len(available):
            continue

        runout = random.sample(available, to_deal)
        board  = board_ints + runout

        hero_val    = _best_hand(hero_ints + board)
        villain_val = _best_hand([c1, c2]   + board)

        if   hero_val > villain_val: wins    += 1
        elif hero_val == villain_val: ties   += 1
        else:                         losses += 1

    total = wins + ties + losses
    if total == 0:
        return {"win": 0.0, "tie": 0.0, "lose": 0.0, "equity": 0.0, "combos": len(combos)}

    win_pct  = round(wins  / total * 100, 1)
    tie_pct  = round(ties  / total * 100, 1)
    lose_pct = round(losses/ total * 100, 1)
    equity   = round(win_pct + tie_pct / 2, 1)

    return {
        "win":    win_pct,
        "tie":    tie_pct,
        "lose":   lose_pct,
        "equity": equity,
        "combos": len(combos),
        "simulations": total,
    }


# ── Villain range analysis ────────────────────────────────────────────────────

@app.post("/api/villain-range")
async def analyze_villain_range(request: Request):
    """
    Use Claude to estimate a villain's hand range based on hand context.
    Returns a 169-hand weight map plus reasoning.
    """
    body = await request.json()

    villain_name     = body.get("villain_name", "Villain")
    villain_position = body.get("villain_position", "?")
    villain_chips    = body.get("villain_chips", 0)
    hero_cards       = body.get("hero_cards", [])
    hero_position    = body.get("hero_position", "?")
    board_cards      = body.get("board_cards", [])
    street_name      = body.get("street_name", "Preflop")
    actions_summary  = body.get("actions_summary", "No actions yet.")
    small_blind      = body.get("small_blind", 0)
    big_blind        = body.get("big_blind", 0)
    ante             = body.get("ante", 0)
    pot_total        = body.get("pot_total", 0)

    board_str = " ".join(board_cards) if board_cards else "none (preflop)"
    hero_str  = " ".join(hero_cards) if hero_cards else "unknown"

    prompt = f"""You are a world-class MTT poker coach analyzing a villain's hand range.

HAND CONTEXT:
- Street: {street_name}
- Board: {board_str}
- Villain: {villain_name} ({villain_position}), stack: {villain_chips:,}
- Hero: {hero_position}, cards: {hero_str}
- Blinds: {small_blind}/{big_blind}, Ante: {ante}, Pot: {pot_total:,}

ACTION HISTORY (chronological):
{actions_summary}

YOUR TASK:
Based on the villain's position, their betting actions, board texture, stack sizes, and sound poker theory, estimate their hand range as weights from 0.0 to 1.0.

Return ONLY valid JSON in this exact format (no markdown, no explanation outside the JSON):
{{
  "reasoning": "2-3 sentences explaining the range construction logic",
  "hands": {{
    "AA": 1.0, "KK": 1.0, "QQ": 0.9, "JJ": 0.8, "TT": 0.6, "99": 0.4, "88": 0.3, "77": 0.2, "66": 0.1, "55": 0.1, "44": 0.0, "33": 0.0, "22": 0.0,
    "AKs": 1.0, "AQs": 0.9, "AJs": 0.8, "ATs": 0.7, "A9s": 0.3, "A8s": 0.2, "A7s": 0.2, "A6s": 0.2, "A5s": 0.3, "A4s": 0.2, "A3s": 0.1, "A2s": 0.1,
    "KQs": 0.9, "KJs": 0.7, "KTs": 0.6, "K9s": 0.2, "K8s": 0.1, "K7s": 0.1, "K6s": 0.0, "K5s": 0.0, "K4s": 0.0, "K3s": 0.0, "K2s": 0.0,
    "QJs": 0.7, "QTs": 0.6, "Q9s": 0.2, "Q8s": 0.1, "Q7s": 0.0, "Q6s": 0.0, "Q5s": 0.0, "Q4s": 0.0, "Q3s": 0.0, "Q2s": 0.0,
    "JTs": 0.7, "J9s": 0.3, "J8s": 0.2, "J7s": 0.1, "J6s": 0.0, "J5s": 0.0, "J4s": 0.0, "J3s": 0.0, "J2s": 0.0,
    "T9s": 0.5, "T8s": 0.3, "T7s": 0.2, "T6s": 0.1, "T5s": 0.0, "T4s": 0.0, "T3s": 0.0, "T2s": 0.0,
    "98s": 0.4, "97s": 0.2, "96s": 0.1, "95s": 0.0, "94s": 0.0, "93s": 0.0, "92s": 0.0,
    "87s": 0.3, "86s": 0.2, "85s": 0.1, "84s": 0.0, "83s": 0.0, "82s": 0.0,
    "76s": 0.3, "75s": 0.2, "74s": 0.0, "73s": 0.0, "72s": 0.0,
    "65s": 0.3, "64s": 0.1, "63s": 0.0, "62s": 0.0,
    "54s": 0.3, "53s": 0.1, "52s": 0.0,
    "43s": 0.1, "42s": 0.0,
    "32s": 0.1,
    "AKo": 1.0, "AQo": 0.8, "AJo": 0.6, "ATo": 0.5, "A9o": 0.2, "A8o": 0.1, "A7o": 0.1, "A6o": 0.1, "A5o": 0.1, "A4o": 0.0, "A3o": 0.0, "A2o": 0.0,
    "KQo": 0.8, "KJo": 0.5, "KTo": 0.4, "K9o": 0.1, "K8o": 0.0, "K7o": 0.0, "K6o": 0.0, "K5o": 0.0, "K4o": 0.0, "K3o": 0.0, "K2o": 0.0,
    "QJo": 0.5, "QTo": 0.3, "Q9o": 0.1, "Q8o": 0.0, "Q7o": 0.0, "Q6o": 0.0, "Q5o": 0.0, "Q4o": 0.0, "Q3o": 0.0, "Q2o": 0.0,
    "JTo": 0.4, "J9o": 0.2, "J8o": 0.1, "J7o": 0.0, "J6o": 0.0, "J5o": 0.0, "J4o": 0.0, "J3o": 0.0, "J2o": 0.0,
    "T9o": 0.3, "T8o": 0.1, "T7o": 0.0, "T6o": 0.0, "T5o": 0.0, "T4o": 0.0, "T3o": 0.0, "T2o": 0.0,
    "98o": 0.2, "97o": 0.1, "96o": 0.0, "95o": 0.0, "94o": 0.0, "93o": 0.0, "92o": 0.0,
    "87o": 0.1, "86o": 0.0, "85o": 0.0, "84o": 0.0, "83o": 0.0, "82o": 0.0,
    "76o": 0.1, "75o": 0.0, "74o": 0.0, "73o": 0.0, "72o": 0.0,
    "65o": 0.1, "64o": 0.0, "63o": 0.0, "62o": 0.0,
    "54o": 0.1, "53o": 0.0, "52o": 0.0,
    "43o": 0.0, "42o": 0.0,
    "32o": 0.0
  }}
}}

Adjust ALL weights based on the actual hand context. Use 0.0 freely for hands not in range."""

    try:
        client = anthropic.Anthropic()
        resp = client.messages.create(
            model=MODEL,
            max_tokens=2048,
            temperature=0.2,
            messages=[{"role": "user", "content": prompt}],
        )
        raw = "".join(b.text for b in resp.content if hasattr(b, "text")).strip()

        # Strip markdown code fences if present
        if "```" in raw:
            m = re.search(r'```(?:json)?\s*([\s\S]*?)\s*```', raw)
            if m:
                raw = m.group(1)

        data = json.loads(raw)
        return data

    except json.JSONDecodeError as e:
        return {"error": f"Failed to parse Claude response: {e}", "hands": {}}
    except Exception as e:
        return {"error": str(e), "hands": {}}


# ── Practice mode ─────────────────────────────────────────────────────────────

_practice_game: Optional[PracticeGame] = None


@app.post("/api/practice/new_game")
async def practice_new_game(request: Request):
    global _practice_game
    body = await request.json()
    num_players = int(body.get("num_players", 6))
    difficulty = body.get("difficulty", "medium")
    _practice_game = PracticeGame(num_players, difficulty)
    return _practice_game.get_state()


@app.get("/api/practice/state")
def practice_state():
    if not _practice_game:
        raise HTTPException(status_code=404, detail="No active game")
    return _practice_game.get_state()


@app.post("/api/practice/action")
async def practice_action(request: Request):
    global _practice_game
    if not _practice_game:
        raise HTTPException(status_code=404, detail="No active game")
    body = await request.json()
    action = body.get("action", "fold")
    amount = int(body.get("amount", 0))
    return _practice_game.hero_action(action, amount)


@app.post("/api/practice/advance_ai")
async def practice_advance_ai():
    if not _practice_game:
        raise HTTPException(status_code=404, detail="No active game")
    return _practice_game.advance_ai()


@app.post("/api/practice/next_hand")
async def practice_next_hand():
    if not _practice_game:
        raise HTTPException(status_code=404, detail="No active game")
    return _practice_game.next_hand()


# ── Entry point ───────────────────────────────────────────────────────────────

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("server:app", host="0.0.0.0", port=8000, reload=False)
