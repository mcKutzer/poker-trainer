"""
parser.py — PokerStars Hand History Parser

Robust regex-based parser that extracts structured data from PokerStars
MTT hand history .txt files. Handles 2-8 player tables, bounty tournaments,
antes, all-in situations, split pots, and disconnected players.
"""

import re
from dataclasses import dataclass, field
from typing import Optional


@dataclass
class PlayerInfo:
    """A player seated at the table."""
    seat: int
    name: str
    chips: int
    bounty: Optional[float] = None


@dataclass
class Action:
    """A single player action on any street."""
    player: str
    action: str          # fold, check, call, raise, bet, all-in, post
    amount: Optional[int] = None
    to_amount: Optional[int] = None  # for raises: "raises X to Y"


@dataclass
class ShowdownEntry:
    """A hand revealed at showdown."""
    player: str
    cards: list[str]
    hand_description: str = ""


@dataclass
class ParsedHand:
    """Complete parsed representation of a single hand."""
    raw_text: str
    hand_id: str = ""
    tournament_id: str = ""
    level: str = ""
    small_blind: int = 0
    big_blind: int = 0
    ante: int = 0
    timestamp: str = ""
    table_name: str = ""
    max_seats: int = 8
    button_seat: int = 0
    players: list[PlayerInfo] = field(default_factory=list)
    hero_name: str = ""
    hero_cards: Optional[list[str]] = None
    hero_seat: int = 0
    hero_position: str = ""
    hero_chips: int = 0
    hero_m_ratio: float = 0.0
    hero_bb_stack: float = 0.0
    actions_preflop: list[Action] = field(default_factory=list)
    actions_flop: list[Action] = field(default_factory=list)
    actions_turn: list[Action] = field(default_factory=list)
    actions_river: list[Action] = field(default_factory=list)
    board_flop: list[str] = field(default_factory=list)
    board_turn: Optional[str] = None
    board_river: Optional[str] = None
    showdown: list[ShowdownEntry] = field(default_factory=list)
    pot_total: int = 0
    winners: list[dict] = field(default_factory=list)
    hero_involved: bool = False
    hero_folded_street: Optional[str] = None
    hero_result: str = ""  # 'won', 'lost', 'folded_preflop', 'folded_flop', etc.
    num_players: int = 0


# ---------------------------------------------------------------------------
# Position names
# ---------------------------------------------------------------------------

def _position_names(num_players: int) -> list[str]:
    """
    Return positional labels from the button clockwise (BTN first, then SB, BB,
    then early to late position) for the given number of active players.
    """
    if num_players == 2:
        return ["BTN/SB", "BB"]
    if num_players == 3:
        return ["BTN", "SB", "BB"]
    if num_players == 4:
        return ["BTN", "SB", "BB", "UTG"]
    if num_players == 5:
        return ["BTN", "SB", "BB", "UTG", "CO"]
    if num_players == 6:
        return ["BTN", "SB", "BB", "UTG", "HJ", "CO"]
    if num_players == 7:
        return ["BTN", "SB", "BB", "UTG", "UTG+1", "HJ", "CO"]
    if num_players == 8:
        return ["BTN", "SB", "BB", "UTG", "UTG+1", "UTG+2", "HJ", "CO"]
    if num_players == 9:
        return ["BTN", "SB", "BB", "UTG", "UTG+1", "UTG+2", "LJ", "HJ", "CO"]
    # fallback
    names = ["BTN", "SB", "BB"] + [f"EP{i}" for i in range(1, num_players - 2)]
    return names[:num_players]


def calculate_position(button_seat: int, hero_seat: int,
                       seats: list[int]) -> str:
    """
    Calculate hero's positional name given the button seat, hero's seat,
    and all occupied seats (sorted ascending).
    """
    seats_sorted = sorted(seats)
    n = len(seats_sorted)
    if n < 2:
        return "BTN"

    # Build ordered list starting from the button seat going clockwise
    btn_idx = None
    for i, s in enumerate(seats_sorted):
        if s == button_seat:
            btn_idx = i
            break
    if btn_idx is None:
        # Button not found among active seats — fallback: closest seat after btn
        btn_idx = 0
        for i, s in enumerate(seats_sorted):
            if s >= button_seat:
                btn_idx = i
                break

    ordered = seats_sorted[btn_idx:] + seats_sorted[:btn_idx]
    names = _position_names(n)

    for i, seat in enumerate(ordered):
        if seat == hero_seat:
            return names[i]
    return "?"


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

_CARD_PATTERN = r'[2-9TJQKA][cdhs]'


def _parse_cards(text: str) -> list[str]:
    """Extract card tokens from a string like '[Ah Kd]' or 'Ah Kd'."""
    return re.findall(_CARD_PATTERN, text)


def _parse_amount(s: str) -> int:
    """Parse a chip amount string to int, handling decimals."""
    s = s.replace(",", "").strip()
    try:
        return int(float(s))
    except (ValueError, TypeError):
        return 0


def _parse_actions(block: str) -> list[Action]:
    """
    Parse a block of action lines into Action objects.
    Handles: folds, checks, calls, bets, raises, all-in, posts.
    """
    actions = []
    for line in block.strip().splitlines():
        line = line.strip()
        if not line or line.startswith("***") or line.startswith("Uncalled"):
            continue

        # Player name: everything before the colon
        m = re.match(r'^(.+?):\s+(.+)$', line)
        if not m:
            continue
        player = m.group(1).strip()
        rest = m.group(2).strip()

        # Detect all-in flag
        is_allin = "and is all-in" in rest
        rest_clean = rest.replace("and is all-in", "").strip()

        if rest_clean.startswith("folds"):
            actions.append(Action(player=player, action="fold"))
        elif rest_clean.startswith("checks"):
            actions.append(Action(player=player, action="check"))
        elif rest_clean.startswith("calls"):
            amt = re.search(r'calls\s+(\d[\d,]*\.?\d*)', rest_clean)
            a = Action(player=player,
                       action="all-in call" if is_allin else "call",
                       amount=_parse_amount(amt.group(1)) if amt else 0)
            actions.append(a)
        elif rest_clean.startswith("bets"):
            amt = re.search(r'bets\s+(\d[\d,]*\.?\d*)', rest_clean)
            a = Action(player=player,
                       action="all-in bet" if is_allin else "bet",
                       amount=_parse_amount(amt.group(1)) if amt else 0)
            actions.append(a)
        elif rest_clean.startswith("raises"):
            m2 = re.search(r'raises\s+(\d[\d,]*\.?\d*)\s+to\s+(\d[\d,]*\.?\d*)',
                           rest_clean)
            if m2:
                a = Action(player=player,
                           action="all-in raise" if is_allin else "raise",
                           amount=_parse_amount(m2.group(1)),
                           to_amount=_parse_amount(m2.group(2)))
            else:
                amt = re.search(r'raises\s+(\d[\d,]*\.?\d*)', rest_clean)
                a = Action(player=player,
                           action="all-in raise" if is_allin else "raise",
                           amount=_parse_amount(amt.group(1)) if amt else 0)
            actions.append(a)
        elif "posts" in rest_clean:
            amt = re.search(r'(\d[\d,]*\.?\d*)', rest_clean)
            actions.append(Action(player=player, action="post",
                                  amount=_parse_amount(amt.group(1)) if amt else 0))
        # skip unknown lines
    return actions


# ---------------------------------------------------------------------------
# Main parse function
# ---------------------------------------------------------------------------

def split_hands(file_text: str) -> list[str]:
    """Split a hand history file into individual hand text blocks."""
    blocks = re.split(r'(?=PokerStars Hand #)', file_text.strip())
    return [b.strip() for b in blocks if b.strip() and b.strip().startswith("PokerStars")]


def parse_hand(raw: str, hero_name: str) -> ParsedHand:
    """
    Parse a single hand block into a ParsedHand dataclass.

    Args:
        raw: The raw text of one hand.
        hero_name: The target player's screen name.

    Returns:
        A fully populated ParsedHand object.
    """
    hand = ParsedHand(raw_text=raw, hero_name=hero_name)

    # --- Header line ---
    hdr = re.search(
        r'PokerStars Hand #(\d+):\s+Tournament #(\d+),.*?'
        r'Level\s+([IVXLCDM]+)\s+\((\d+)/(\d+)\)',
        raw
    )
    if hdr:
        hand.hand_id = hdr.group(1)
        hand.tournament_id = hdr.group(2)
        hand.level = hdr.group(3)
        hand.small_blind = int(hdr.group(4))
        hand.big_blind = int(hdr.group(5))

    # Ante from header — sometimes shown as ante value
    ante_m = re.search(r'- Level\s+[IVXLCDM]+\s+\(\d+/\d+/(\d+)\)', raw)
    if ante_m:
        hand.ante = int(ante_m.group(1))

    # Timestamp
    ts_m = re.search(r'(\d{4}/\d{2}/\d{2}\s+\d{2}:\d{2}:\d{2})', raw)
    if ts_m:
        hand.timestamp = ts_m.group(1)

    # --- Table line ---
    tbl = re.search(r"Table '([^']+)'\s+(\d+)-max\s+Seat #(\d+) is the button", raw)
    if tbl:
        hand.table_name = tbl.group(1)
        hand.max_seats = int(tbl.group(2))
        hand.button_seat = int(tbl.group(3))

    # --- Seats ---
    for sm in re.finditer(
        r'Seat (\d+): (.+?) \((\d[\d,]*) in chips(?:,\s*\$?([\d.]+) bounty)?\)', raw
    ):
        seat = int(sm.group(1))
        name = sm.group(2).strip()
        chips = _parse_amount(sm.group(3))
        bounty = float(sm.group(4)) if sm.group(4) else None
        hand.players.append(PlayerInfo(seat=seat, name=name, chips=chips, bounty=bounty))
        if name == hero_name:
            hand.hero_seat = seat
            hand.hero_chips = chips

    hand.num_players = len(hand.players)

    # Detect ante from posted actions if not found in header
    if hand.ante == 0:
        ante_post = re.search(r'posts the ante (\d+)', raw)
        if ante_post:
            hand.ante = int(ante_post.group(1))

    # --- Hero position ---
    all_seats = [p.seat for p in hand.players]
    if hand.hero_seat and all_seats:
        hand.hero_position = calculate_position(
            hand.button_seat, hand.hero_seat, all_seats
        )

    # --- M-ratio and BB stack ---
    if hand.big_blind > 0:
        orbit_cost = hand.big_blind + hand.small_blind + hand.ante * hand.num_players
        hand.hero_m_ratio = round(hand.hero_chips / orbit_cost, 1) if orbit_cost else 0
        hand.hero_bb_stack = round(hand.hero_chips / hand.big_blind, 1)

    # --- Hero cards ---
    hc = re.search(rf'Dealt to {re.escape(hero_name)} \[([^\]]+)\]', raw)
    if hc:
        hand.hero_cards = _parse_cards(hc.group(1))

    # --- Street splitting ---
    # Build sections between street markers
    streets = {}
    street_markers = [
        ("preflop", r'\*\*\* HOLE CARDS \*\*\*'),
        ("flop",    r'\*\*\* FLOP \*\*\*'),
        ("turn",    r'\*\*\* TURN \*\*\*'),
        ("river",   r'\*\*\* RIVER \*\*\*'),
        ("showdown", r'\*\*\* SHOW DOWN \*\*\*'),
        ("summary", r'\*\*\* SUMMARY \*\*\*'),
    ]

    # Find positions of each marker
    positions = []
    for name, pattern in street_markers:
        m = re.search(pattern, raw)
        if m:
            positions.append((name, m.start(), m.end()))
    positions.sort(key=lambda x: x[1])

    for i, (name, start, end) in enumerate(positions):
        next_start = positions[i + 1][1] if i + 1 < len(positions) else len(raw)
        streets[name] = raw[end:next_start]

    # --- Board cards ---
    flop_m = re.search(r'\*\*\* FLOP \*\*\* \[([^\]]+)\]', raw)
    if flop_m:
        hand.board_flop = _parse_cards(flop_m.group(1))

    turn_m = re.search(r'\*\*\* TURN \*\*\* \[[^\]]+\] \[([^\]]+)\]', raw)
    if turn_m:
        cards = _parse_cards(turn_m.group(1))
        hand.board_turn = cards[0] if cards else None

    river_m = re.search(r'\*\*\* RIVER \*\*\* \[[^\]]+\] \[([^\]]+)\]', raw)
    if river_m:
        cards = _parse_cards(river_m.group(1))
        hand.board_river = cards[0] if cards else None

    # --- Actions per street ---
    # Parse blind/ante posts from the section BEFORE *** HOLE CARDS ***
    # (PokerStars records posts before the street marker, not after)
    post_actions = []
    if positions:
        first_marker_pos = positions[0][1]
        pre_section = raw[:first_marker_pos]
        post_actions = [a for a in _parse_actions(pre_section) if a.action == "post"]

    if "preflop" in streets:
        hand.actions_preflop = post_actions + _parse_actions(streets["preflop"])
    elif post_actions:
        hand.actions_preflop = post_actions
    if "flop" in streets:
        hand.actions_flop = _parse_actions(streets["flop"])
    if "turn" in streets:
        hand.actions_turn = _parse_actions(streets["turn"])
    if "river" in streets:
        hand.actions_river = _parse_actions(streets["river"])

    # --- Showdown ---
    if "showdown" in streets:
        for sm in re.finditer(
            r'(.+?):\s+shows\s+\[([^\]]+)\]\s*(?:\((.+?)\))?',
            streets["showdown"]
        ):
            hand.showdown.append(ShowdownEntry(
                player=sm.group(1).strip(),
                cards=_parse_cards(sm.group(2)),
                hand_description=sm.group(3).strip() if sm.group(3) else ""
            ))

    # --- Summary: pot and winners ---
    if "summary" in streets:
        pot_m = re.search(r'Total pot\s+(\d[\d,]*)', streets["summary"])
        if pot_m:
            hand.pot_total = _parse_amount(pot_m.group(1))

        for wm in re.finditer(
            r'Seat \d+: .+? collected \((\d[\d,]*)\)', streets["summary"]
        ):
            hand.winners.append({"amount": _parse_amount(wm.group(1))})

        # More robust winner detection
        for wm in re.finditer(
            r'(.+?) collected (\d[\d,]*) from (?:main |side )?pot', raw
        ):
            hand.winners.append({
                "player": wm.group(1).strip(),
                "amount": _parse_amount(wm.group(2))
            })

        # Capture mucked hands from summary (losers who don't show)
        already_shown = {s.player for s in hand.showdown}
        for line in streets["summary"].splitlines():
            # "Seat X: PlayerName (position) mucked [cards]"
            mm = re.match(r'Seat \d+: (.+?)\s+mucked\s+\[([^\]]+)\]', line)
            if mm:
                player_name = re.sub(r'\s*\([^)]+\)\s*$', '', mm.group(1)).strip()
                if player_name not in already_shown:
                    hand.showdown.append(ShowdownEntry(
                        player=player_name,
                        cards=_parse_cards(mm.group(2)),
                        hand_description="mucked",
                    ))
                    already_shown.add(player_name)
            # Also capture "showed" lines from summary that weren't in showdown section
            sm = re.match(r'Seat \d+: (.+?)\s+showed\s+\[([^\]]+)\]', line)
            if sm:
                player_name = re.sub(r'\s*\([^)]+\)\s*$', '', sm.group(1)).strip()
                if player_name not in already_shown:
                    hand.showdown.append(ShowdownEntry(
                        player=player_name,
                        cards=_parse_cards(sm.group(2)),
                        hand_description="",
                    ))
                    already_shown.add(player_name)

    # --- Hero involvement and result ---
    _determine_hero_involvement(hand, hero_name)

    return hand


def _determine_hero_involvement(hand: ParsedHand, hero_name: str) -> None:
    """Determine if and how the hero was involved in the hand."""
    if not hand.hero_cards:
        hand.hero_involved = False
        hand.hero_result = "not_dealt"
        return

    # Check if hero made any active decision (beyond posting blinds)
    hero_actions_preflop = [
        a for a in hand.actions_preflop
        if a.player == hero_name and a.action != "post"
    ]
    hero_actions_flop = [a for a in hand.actions_flop if a.player == hero_name]
    hero_actions_turn = [a for a in hand.actions_turn if a.player == hero_name]
    hero_actions_river = [a for a in hand.actions_river if a.player == hero_name]

    all_hero_actions = (hero_actions_preflop + hero_actions_flop +
                        hero_actions_turn + hero_actions_river)

    # Hero folded preflop without any non-fold action
    preflop_folds = [a for a in hero_actions_preflop if a.action == "fold"]
    preflop_active = [a for a in hero_actions_preflop if a.action != "fold"]

    if preflop_folds and not preflop_active and not hero_actions_flop:
        hand.hero_involved = False  # Just folded preflop — skip API call
        hand.hero_folded_street = "preflop"
        hand.hero_result = "folded_preflop"
        return

    if not all_hero_actions:
        # Posted blinds but no actions recorded (walked, etc.)
        hand.hero_involved = False
        hand.hero_result = "not_dealt"
        return

    hand.hero_involved = True

    # Determine which street hero folded on
    for street_name, actions in [
        ("preflop", hero_actions_preflop),
        ("flop", hero_actions_flop),
        ("turn", hero_actions_turn),
        ("river", hero_actions_river),
    ]:
        if any(a.action == "fold" for a in actions):
            hand.hero_folded_street = street_name
            hand.hero_result = f"folded_{street_name}"
            return

    # Hero went to showdown — check if won
    won = any(
        w.get("player", "") == hero_name
        for w in hand.winners
    )
    # Also check raw text for collected
    if not won:
        won = bool(re.search(
            rf'{re.escape(hero_name)} collected \d+', hand.raw_text
        ))

    hand.hero_result = "won" if won else "lost"


def parse_file(filepath: str, hero_name: str) -> list[ParsedHand]:
    """
    Parse an entire hand history file.

    Args:
        filepath: Path to the .txt hand history file.
        hero_name: The target player's screen name.

    Returns:
        List of ParsedHand objects, one per hand in the file.
    """
    with open(filepath, "r", encoding="utf-8", errors="replace") as f:
        text = f.read()

    blocks = split_hands(text)
    return [parse_hand(block, hero_name) for block in blocks]
