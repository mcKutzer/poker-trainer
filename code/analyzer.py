"""
analyzer.py — Claude API Integration for Poker Hand Analysis

Constructs rich prompts from parsed hand data and calls the Anthropic
Messages API to get coaching analysis for each hand.
"""

import os
import time
import anthropic
from dataclasses import dataclass
from typing import Optional

from parser import ParsedHand


# ---------------------------------------------------------------------------
# Deterministic hand-property calculators
# (Pre-compute facts so Claude cannot hallucinate them)
# ---------------------------------------------------------------------------

_RANK_MAP = {
    '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8,
    '9': 9, 'T': 10, 'J': 11, 'Q': 12, 'K': 13, 'A': 14,
}
_RANK_NAME = {v: k for k, v in _RANK_MAP.items()}
_SUIT_NAME = {'c': 'clubs', 'd': 'diamonds', 'h': 'hearts', 's': 'spades'}


def _rank(card: str) -> int:
    return _RANK_MAP.get(card[0].upper(), 0)


def _suit(card: str) -> str:
    return card[1].lower()


def _hero_hand_category(cards: list) -> str:
    """Pocket pair / suited connectors / one-gapper, etc."""
    if len(cards) != 2:
        return "unknown"
    r1, r2 = _rank(cards[0]), _rank(cards[1])
    s1, s2 = _suit(cards[0]), _suit(cards[1])
    gap = abs(r1 - r2)
    suited = s1 == s2
    hi, lo = max(r1, r2), min(r1, r2)
    tag = 's' if suited else 'o'
    hi_n, lo_n = _RANK_NAME[hi], _RANK_NAME[lo]
    if gap == 0:
        return f"Pocket pair ({hi_n}{lo_n})"
    if gap == 1:
        return f"{'Suited' if suited else 'Offsuit'} connectors ({hi_n}{lo_n}{tag})"
    if gap == 2:
        return f"{'Suited' if suited else 'Offsuit'} one-gapper ({hi_n}{lo_n}{tag})"
    if gap == 3:
        return f"{'Suited' if suited else 'Offsuit'} two-gapper ({hi_n}{lo_n}{tag})"
    return f"{'Suited' if suited else 'Offsuit'} broadways/others ({hi_n}{lo_n}{tag})"


def _straight_status(hero_cards: list, board: list) -> str:
    """
    Compute straight / OESD / gutshot status for the hero given the current board.
    Uses only the ranks present among hero cards + board cards.
    Hero must contribute at least one card to the draw/made hand.
    """
    all_cards = hero_cards + board
    # Build rank sets (ace = 14 and also 1 for low straights)
    ranks = set()
    for c in all_cards:
        r = _rank(c)
        ranks.add(r)
        if r == 14:
            ranks.add(1)

    hero_ranks = set()
    for c in hero_cards:
        r = _rank(c)
        hero_ranks.add(r)
        if r == 14:
            hero_ranks.add(1)

    def _rank_name(r: int) -> str:
        return 'A' if r in (1, 14) else _RANK_NAME.get(r, str(r))

    # 1. Made straight (5 consecutive)
    for high in range(14, 4, -1):
        window = set(range(high - 4, high + 1))
        if window.issubset(ranks) and (hero_ranks & window):
            low_r = high - 4
            return f"Made straight ({_rank_name(low_r)} to {_rank_name(high)})"

    # 2. OESD (4 consecutive, both ends open)
    for low in range(1, 11):
        window = set(range(low, low + 4))
        if window.issubset(ranks) and (hero_ranks & window):
            lo_out = low - 1
            hi_out = low + 4
            outs = []
            if lo_out >= 2:
                outs.append(_rank_name(lo_out))
            if hi_out <= 14:
                outs.append(_rank_name(hi_out))
            if len(outs) == 2:
                return f"OESD — needs {outs[0]} or {outs[1]} to complete"
            if len(outs) == 1:
                return f"One-sided straight draw — needs {outs[0]} to complete"

    # 3. Gutshot (4 of 5 consecutive ranks present, hero contributes ≥1)
    for low in range(1, 11):
        window = set(range(low, low + 5))
        present = window & ranks
        if len(present) == 4 and (hero_ranks & window):
            missing = list(window - present)[0]
            return f"Gutshot straight draw — needs {_rank_name(missing)} to complete"

    return "No straight draw"


def _flush_status(hero_cards: list, board: list) -> str:
    """Compute flush / flush-draw / backdoor status for the hero."""
    for suit in 'cdhs':
        h = sum(1 for c in hero_cards if _suit(c) == suit)
        b = sum(1 for c in board if _suit(c) == suit)
        total = h + b
        if h == 0:
            continue
        name = _SUIT_NAME[suit]
        if total >= 5:
            return f"Made flush ({name})"
        if total == 4:
            return f"Flush draw ({name}) — {total}/5 cards"
        if total == 3 and h == 2:
            return f"Backdoor flush draw ({name}) — needs both turn & river"
    return "No flush draw"


def _pair_status(hero_cards: list, board: list) -> str:
    """Describe hero's made-hand pairing on the current board."""
    if not board:
        return ""
    hr = [_rank(c) for c in hero_cards]
    br = [_rank(c) for c in board]
    results = []

    if hr[0] == hr[1]:
        cnt = br.count(hr[0])
        if cnt >= 2:
            results.append(f"Quads ({_RANK_NAME[hr[0]]}s)")
        elif cnt == 1:
            results.append(f"Set of {_RANK_NAME[hr[0]]}s")
        else:
            results.append(f"Overpair ({_RANK_NAME[hr[0]]}s — no set yet)")
    else:
        board_sorted = sorted(br, reverse=True)
        for rank in hr:
            cnt = br.count(rank)
            if cnt >= 2:
                results.append(f"Trips ({_RANK_NAME[rank]}s)")
            elif cnt == 1:
                if rank == board_sorted[0]:
                    results.append(f"Top pair ({_RANK_NAME[rank]})")
                elif rank == board_sorted[-1]:
                    results.append(f"Bottom pair ({_RANK_NAME[rank]})")
                else:
                    results.append(f"Middle pair ({_RANK_NAME[rank]})")

    if len(results) == 2:
        return "Two pair: " + " + ".join(results)
    return results[0] if results else "No pair / no set"


def _compute_hand_facts(hand: ParsedHand) -> str:
    """
    Return a block of pre-computed, authoritative hand facts to inject into
    the analysis prompt.  Claude must use these values exactly and not
    re-derive them from the raw card text.
    """
    cards = hand.hero_cards or []
    if len(cards) != 2:
        return ""

    r1, r2 = _rank(cards[0]), _rank(cards[1])
    s1, s2 = _suit(cards[0]), _suit(cards[1])
    gap = abs(r1 - r2)

    lines = [
        "═══ HAND FACTS — PRE-COMPUTED (treat these as ground truth) ═══",
        f"Hero cards: {cards[0]} {cards[1]}",
        f"  Suited:   {'YES — both ' + _SUIT_NAME[s1] if s1 == s2 else 'NO — ' + _SUIT_NAME[s1] + ' vs ' + _SUIT_NAME[s2]}",
        f"  Gap:      {gap} rank(s) apart  →  {_hero_hand_category(cards)}",
    ]

    board_so_far: list = []
    for street_label, new_cards in [
        ("FLOP",  hand.board_flop or []),
        ("TURN",  [hand.board_turn]  if hand.board_turn  else []),
        ("RIVER", [hand.board_river] if hand.board_river else []),
    ]:
        if not new_cards:
            break
        board_so_far = board_so_far + new_cards
        lines.append(f"\n  [{street_label}: {' '.join(board_so_far)}]")
        lines.append(f"    Straight: {_straight_status(cards, board_so_far)}")
        lines.append(f"    Flush:    {_flush_status(cards, board_so_far)}")
        ps = _pair_status(cards, board_so_far)
        if ps:
            lines.append(f"    Pair/Set: {ps}")

    lines.append(
        "\n⚠️  You MUST use the draw and hand descriptions above verbatim. "
        "Do NOT recalculate suitedness, connectedness, or draws from the raw cards."
    )
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# System prompt for the poker coach persona
# ---------------------------------------------------------------------------

SYSTEM_PROMPT = """You are an MTT poker coach. Rate each hero decision with an emoji + label, then explain concisely.

Rating scale:
✅ BRILLIANT | 👍 GOOD | 😐 OKAY | ⚠️ INACCURACY | ❌ MISTAKE | 💀 BLUNDER

For each decision: why that rating, correct play, exact sizing (e.g. "raise to 2.5x = 1500"), range/ICM notes. Be specific, use exact numbers, reference actual cards and board.

Format (omit streets hero didn't play):
PREFLOP
[decision]: [rating]
[explanation]

FLOP
[decision]: [rating]
[explanation]

TURN
[decision]: [rating]
[explanation]

RIVER
[decision]: [rating]
[explanation]

COACHING SUMMARY: [1-2 sentence takeaway]"""


# ---------------------------------------------------------------------------
# Prompt construction
# ---------------------------------------------------------------------------

def _m_zone(m: float) -> str:
    """Return the Harrington M-ratio zone label."""
    if m > 20:
        return "Green zone (full range of plays)"
    if m > 10:
        return "Yellow zone (tighten up, fewer speculative plays)"
    if m > 5:
        return "Orange zone (push/fold considerations)"
    return "Red zone (shove or fold only)"


def _street_total(actions: list) -> int:
    """Total chips committed by all players across an entire street.
    Used to accumulate pot size from one street to the next."""
    committed: dict = {}
    for a in actions:
        if a.action in ("raise", "all-in raise"):
            # to_amount = player's total this street; fall back to additive
            if a.to_amount:
                committed[a.player] = a.to_amount
            else:
                committed[a.player] = committed.get(a.player, 0) + (a.amount or 0)
        elif a.action in ("bet", "all-in bet", "call", "all-in call", "post"):
            committed[a.player] = committed.get(a.player, 0) + (a.amount or 0)
    return sum(committed.values())


def _format_actions(actions: list, street_label: str, pot_entering: int = 0) -> str:
    """Format actions with a running pot annotation on every bet/raise/call.

    pot_entering — chips already in the pot before this street starts.
    Every money action shows '[pot: X]' where X is the pot size at the
    moment that player acts, so the AI never has to calculate it.
    """
    if not actions:
        return f"  (no actions on {street_label})"

    lines = []
    committed: dict = {}   # chips each player has put in THIS street so far

    for a in actions:
        # Pot at the exact moment this player must act
        pot_now = pot_entering + sum(committed.values())
        tag = " [ALL-IN]" if a.action.startswith("all-in") else ""

        if a.action == "post":
            lines.append(f"  {a.player} posts {a.amount:,}")
            committed[a.player] = committed.get(a.player, 0) + (a.amount or 0)

        elif a.action in ("fold", "check"):
            lines.append(f"  {a.player} {a.action}s")

        elif a.action in ("call", "all-in call"):
            lines.append(
                f"  {a.player} calls {a.amount:,}{tag}  [pot: {pot_now:,}]"
            )
            committed[a.player] = committed.get(a.player, 0) + (a.amount or 0)

        elif a.action in ("bet", "all-in bet"):
            lines.append(
                f"  {a.player} bets {a.amount:,}{tag}  [pot: {pot_now:,}]"
            )
            committed[a.player] = committed.get(a.player, 0) + (a.amount or 0)

        elif a.action in ("raise", "all-in raise"):
            to_str = f" to {a.to_amount:,}" if a.to_amount else ""
            lines.append(
                f"  {a.player} raises {a.amount:,}{to_str}{tag}  [pot: {pot_now:,}]"
            )
            if a.to_amount:
                committed[a.player] = a.to_amount
            else:
                committed[a.player] = committed.get(a.player, 0) + (a.amount or 0)

        else:
            lines.append(f"  {a.player} {a.action} {a.amount or ''}")

    return "\n".join(lines)


def build_prompt(hand: ParsedHand) -> str:
    """
    Build a detailed analysis prompt from a parsed hand.

    Includes both the raw hand text and structured extracted data
    so the coach AI has maximum context.
    """
    board_str = " ".join(hand.board_flop)
    if hand.board_turn:
        board_str += f" [{hand.board_turn}]"
    if hand.board_river:
        board_str += f" [{hand.board_river}]"

    players_str = "\n".join(
        f"  Seat {p.seat}: {p.name} — {p.chips} chips ({round(p.chips / hand.big_blind, 1)}bb)"
        + (f" | Bounty: ${p.bounty}" if p.bounty else "")
        for p in hand.players
    )

    showdown_str = ""
    if hand.showdown:
        showdown_str = "\nSHOWDOWN:\n" + "\n".join(
            f"  {s.player}: [{' '.join(s.cards)}] — {s.hand_description}"
            for s in hand.showdown
        )

    hand_facts = _compute_hand_facts(hand)

    # Pre-compute pot sizes entering each street so the AI never has to add them up
    pot_preflop_start = 0
    pot_flop_start    = _street_total(hand.actions_preflop)
    pot_turn_start    = pot_flop_start  + _street_total(hand.actions_flop)
    pot_river_start   = pot_turn_start  + _street_total(hand.actions_turn)

    pot_sizes_str = f"  Pot entering PREFLOP: {pot_preflop_start:,} (antes/blinds posted during preflop)\n"
    if hand.board_flop:
        pot_sizes_str += f"  Pot entering FLOP:    {pot_flop_start:,}\n"
    if hand.board_turn:
        pot_sizes_str += f"  Pot entering TURN:    {pot_turn_start:,}\n"
    if hand.board_river:
        pot_sizes_str += f"  Pot entering RIVER:   {pot_river_start:,}\n"
    pot_sizes_str += "  (Each action below also shows [pot: X] = pot size when that player acts.)\n"
    pot_sizes_str += "  ⚠️  Use ONLY these pre-computed pot values. Do NOT recalculate pot sizes yourself."

    prompt = f"""Analyze this poker hand for the hero "{hand.hero_name}". Rate every decision the hero makes.

{hand_facts}

═══ POT SIZES (PRE-COMPUTED — USE THESE EXACTLY) ═══
{pot_sizes_str}

═══ HAND CONTEXT ═══
Hand #{hand.hand_id} | Tournament #{hand.tournament_id}
Level {hand.level} | Blinds {hand.small_blind}/{hand.big_blind} | Ante {hand.ante}
Table: {hand.num_players}-handed | Timestamp: {hand.timestamp}

═══ HERO INFO ═══
Name: {hand.hero_name}
Position: {hand.hero_position} (Seat {hand.hero_seat})
Stack: {hand.hero_chips} chips ({hand.hero_bb_stack}bb)
M-Ratio: {hand.hero_m_ratio} — {_m_zone(hand.hero_m_ratio)}
Cards: [{' '.join(hand.hero_cards) if hand.hero_cards else 'unknown'}]

═══ ALL PLAYERS ═══
{players_str}

═══ ACTION ═══
PREFLOP:
{_format_actions(hand.actions_preflop, 'preflop', pot_preflop_start)}

FLOP [{' '.join(hand.board_flop)}]:
{_format_actions(hand.actions_flop, 'flop', pot_flop_start) if hand.board_flop else '  (no flop)'}

TURN [{hand.board_turn or 'N/A'}]:
{_format_actions(hand.actions_turn, 'turn', pot_turn_start) if hand.board_turn else '  (no turn)'}

RIVER [{hand.board_river or 'N/A'}]:
{_format_actions(hand.actions_river, 'river', pot_river_start) if hand.board_river else '  (no river)'}
{showdown_str}

═══ RESULT ═══
Total Pot: {hand.pot_total}
Hero Result: {hand.hero_result}
Board: {board_str or 'N/A'}

Now analyze every decision the hero made. Be specific with numbers, sizing, and ranges."""

    return prompt


# ---------------------------------------------------------------------------
# API call with retry logic
# ---------------------------------------------------------------------------

@dataclass
class AnalysisResult:
    """The coaching analysis for one hand."""
    hand_id: str
    analysis_text: str
    success: bool
    error: Optional[str] = None


def analyze_hand(hand: ParsedHand, model: str = "claude-sonnet-4-20250514",
                 max_retries: int = 3) -> AnalysisResult:
    """
    Send a parsed hand to Claude for coaching analysis.

    Args:
        hand: A ParsedHand object with hero_involved == True.
        model: Anthropic model identifier.
        max_retries: Number of retries with exponential backoff.

    Returns:
        An AnalysisResult with the coaching text or error info.
    """
    client = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY from env
    prompt = build_prompt(hand)

    for attempt in range(max_retries):
        try:
            response = client.messages.create(
                model=model,
                max_tokens=1200,
                temperature=0.3,
                system=SYSTEM_PROMPT,
                messages=[{"role": "user", "content": prompt}],
            )
            text = ""
            for block in response.content:
                if hasattr(block, "text"):
                    text += block.text
            return AnalysisResult(
                hand_id=hand.hand_id,
                analysis_text=text.strip(),
                success=True,
            )
        except anthropic.RateLimitError:
            wait = 2 ** (attempt + 1)
            time.sleep(wait)
        except anthropic.APIError as e:
            if attempt == max_retries - 1:
                return AnalysisResult(
                    hand_id=hand.hand_id,
                    analysis_text="",
                    success=False,
                    error=f"API error after {max_retries} retries: {e}",
                )
            wait = 2 ** (attempt + 1)
            time.sleep(wait)
        except Exception as e:
            return AnalysisResult(
                hand_id=hand.hand_id,
                analysis_text="",
                success=False,
                error=f"Unexpected error: {e}",
            )

    return AnalysisResult(
        hand_id=hand.hand_id,
        analysis_text="",
        success=False,
        error="Max retries exceeded.",
    )
