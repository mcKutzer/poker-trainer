"""
report.py — Coaching Report Generator

Formats parsed hand data and Claude analysis into a polished coaching
report, both as a plain-text file and as rich terminal output.
"""

from rich.console import Console
from rich.panel import Panel
from rich.text import Text
from rich.rule import Rule
from typing import Optional

from parser import ParsedHand
from analyzer import AnalysisResult


# ---------------------------------------------------------------------------
# Session statistics
# ---------------------------------------------------------------------------

def compute_session_stats(hands: list[ParsedHand], hero_name: str) -> dict:
    """
    Compute aggregate session statistics.

    Returns a dict with: total_hands, hands_played, hands_won,
    folded_preflop, vpip_pct, pfr_pct, avg_m_ratio.
    """
    total = len(hands)
    dealt = [h for h in hands if h.hero_cards]
    folded_pf = [h for h in hands if h.hero_result == "folded_preflop"]
    won = [h for h in hands if h.hero_result == "won"]

    # VPIP: Voluntarily Put $ In Pot (called, raised, or bet preflop — excludes
    # posting blinds and folding to a raise without further action)
    vpip_count = 0
    pfr_count = 0
    for h in dealt:
        hero_pf = [
            a for a in h.actions_preflop
            if a.player == hero_name and a.action != "post"
        ]
        voluntarily_in = any(
            a.action in ("call", "raise", "bet", "all-in call",
                         "all-in raise", "all-in bet")
            for a in hero_pf
        )
        raised = any(
            a.action in ("raise", "all-in raise", "bet", "all-in bet")
            for a in hero_pf
        )
        if voluntarily_in:
            vpip_count += 1
        if raised:
            pfr_count += 1

    dealt_count = max(len(dealt), 1)
    m_values = [h.hero_m_ratio for h in dealt if h.hero_m_ratio > 0]

    return {
        "total_hands": total,
        "hands_dealt": len(dealt),
        "hands_played": vpip_count,
        "hands_won": len(won),
        "folded_preflop": len(folded_pf),
        "vpip_pct": round(vpip_count / dealt_count * 100, 1),
        "pfr_pct": round(pfr_count / dealt_count * 100, 1),
        "avg_m_ratio": round(sum(m_values) / len(m_values), 1) if m_values else 0,
    }


# ---------------------------------------------------------------------------
# Plain-text report
# ---------------------------------------------------------------------------

def _hand_header_text(hand: ParsedHand) -> str:
    """Build the plain-text header block for one hand."""
    board = " ".join(hand.board_flop)
    if hand.board_turn:
        board += f" [{hand.board_turn}]"
    if hand.board_river:
        board += f" [{hand.board_river}]"

    lines = [
        "═" * 55,
        f"HAND #{hand.hand_id} | Level {hand.level} | "
        f"Blinds {hand.small_blind}/{hand.big_blind} | Ante {hand.ante}",
        f"Position: {hand.hero_position} | "
        f"Stack: {hand.hero_bb_stack}bb | {hand.hero_chips} chips | "
        f"M-ratio: {hand.hero_m_ratio}",
        f"Hero Cards: [{' '.join(hand.hero_cards) if hand.hero_cards else '?'}] | "
        f"Board: {board or 'N/A'}",
        "═" * 55,
    ]
    return "\n".join(lines)


def _quick_fold_text(hand: ParsedHand) -> str:
    """One-line entry for a preflop fold (no API call needed)."""
    cards = " ".join(hand.hero_cards) if hand.hero_cards else "??"
    return (
        f"  Hand #{hand.hand_id} | {hand.hero_position} | "
        f"[{cards}] → ✅ Correct fold"
    )


def generate_plain_report(
    hands: list[ParsedHand],
    analyses: dict[str, AnalysisResult],
    hero_name: str,
    overall_summary: Optional[str] = None,
) -> str:
    """
    Generate the full coaching report as plain text.

    Args:
        hands: All parsed hands from the session.
        analyses: Dict mapping hand_id → AnalysisResult for analyzed hands.
        hero_name: The hero's screen name.
        overall_summary: Optional AI-generated overall session summary.

    Returns:
        Complete report as a string.
    """
    stats = compute_session_stats(hands, hero_name)

    lines = []
    lines.append("╔" + "═" * 53 + "╗")
    lines.append("║" + "  POKER TRAINER — COACHING REPORT".center(53) + "║")
    lines.append("╚" + "═" * 53 + "╝")
    lines.append("")
    lines.append(f"Player: {hero_name}")
    lines.append(f"Total Hands: {stats['total_hands']}")
    lines.append(f"Hands Dealt: {stats['hands_dealt']}")
    lines.append(f"Hands Voluntarily Played: {stats['hands_played']}")
    lines.append(f"Hands Won: {stats['hands_won']}")
    lines.append(f"Folded Preflop: {stats['folded_preflop']}")
    lines.append(f"VPIP: {stats['vpip_pct']}%")
    lines.append(f"PFR: {stats['pfr_pct']}%")
    lines.append(f"Average M-Ratio: {stats['avg_m_ratio']}")
    lines.append("")
    lines.append("─" * 55)
    lines.append("PREFLOP FOLDS (correct folds — not analyzed)")
    lines.append("─" * 55)

    for h in hands:
        if h.hero_result == "folded_preflop":
            lines.append(_quick_fold_text(h))

    lines.append("")
    lines.append("─" * 55)
    lines.append("DETAILED HAND ANALYSES")
    lines.append("─" * 55)
    lines.append("")

    for h in hands:
        if not h.hero_involved:
            continue
        lines.append(_hand_header_text(h))
        ar = analyses.get(h.hand_id)
        if ar and ar.success:
            lines.append(ar.analysis_text)
        elif ar and ar.error:
            lines.append(f"  [Analysis failed: {ar.error}]")
        else:
            lines.append("  [No analysis available]")
        lines.append(f"\nRESULT: {h.hero_result.upper().replace('_', ' ')}")
        lines.append("")

    if overall_summary:
        lines.append("═" * 55)
        lines.append("SESSION SUMMARY")
        lines.append("═" * 55)
        lines.append(overall_summary)
        lines.append("")

    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Rich terminal output
# ---------------------------------------------------------------------------

_RATING_COLORS = {
    "BRILLIANT": "bold green",
    "GOOD": "green",
    "OKAY": "yellow",
    "INACCURACY": "dark_orange",
    "MISTAKE": "red",
    "BLUNDER": "bold red",
}


def _colorize_analysis(text: str) -> Text:
    """Apply Rich styling to analysis text based on rating keywords."""
    rich_text = Text()
    for line in text.split("\n"):
        styled = False
        for keyword, style in _RATING_COLORS.items():
            if keyword in line.upper():
                rich_text.append(line + "\n", style=style)
                styled = True
                break
        if not styled:
            rich_text.append(line + "\n")
    return rich_text


def print_rich_report(
    hands: list[ParsedHand],
    analyses: dict[str, AnalysisResult],
    hero_name: str,
    overall_summary: Optional[str] = None,
) -> None:
    """
    Print the coaching report to the terminal with Rich formatting.
    """
    console = Console()
    stats = compute_session_stats(hands, hero_name)

    console.print()
    console.print(
        Panel(
            f"[bold white]POKER TRAINER — COACHING REPORT[/]\n"
            f"Player: [cyan]{hero_name}[/]",
            style="bold blue",
            expand=False,
        )
    )

    stats_text = (
        f"Total Hands: [white]{stats['total_hands']}[/]  |  "
        f"Dealt: [white]{stats['hands_dealt']}[/]  |  "
        f"Played: [white]{stats['hands_played']}[/]  |  "
        f"Won: [green]{stats['hands_won']}[/]\n"
        f"Folded Preflop: [white]{stats['folded_preflop']}[/]  |  "
        f"VPIP: [yellow]{stats['vpip_pct']}%[/]  |  "
        f"PFR: [yellow]{stats['pfr_pct']}%[/]  |  "
        f"Avg M: [yellow]{stats['avg_m_ratio']}[/]"
    )
    console.print(Panel(stats_text, title="Session Stats", style="dim"))

    # Quick folds
    console.print(Rule("Preflop Folds", style="dim"))
    fold_count = 0
    for h in hands:
        if h.hero_result == "folded_preflop":
            cards = " ".join(h.hero_cards) if h.hero_cards else "??"
            console.print(
                f"  [dim]Hand #{h.hand_id}[/] | {h.hero_position} | "
                f"[white][{cards}][/] → [green]✅ Correct fold[/]"
            )
            fold_count += 1
    if fold_count == 0:
        console.print("  [dim](none)[/]")

    # Analyzed hands
    console.print()
    console.print(Rule("Detailed Analyses", style="bold"))

    for h in hands:
        if not h.hero_involved:
            continue

        board = " ".join(h.board_flop)
        if h.board_turn:
            board += f" [{h.board_turn}]"
        if h.board_river:
            board += f" [{h.board_river}]"
        cards_str = " ".join(h.hero_cards) if h.hero_cards else "?"

        header = (
            f"[bold]HAND #{h.hand_id}[/] | Level {h.level} | "
            f"Blinds {h.small_blind}/{h.big_blind} | Ante {h.ante}\n"
            f"Position: [cyan]{h.hero_position}[/] | "
            f"Stack: [yellow]{h.hero_bb_stack}bb[/] | "
            f"M: [yellow]{h.hero_m_ratio}[/]\n"
            f"Cards: [bold white][{cards_str}][/] | Board: {board or 'N/A'}"
        )
        console.print(Panel(header, style="blue"))

        ar = analyses.get(h.hand_id)
        if ar and ar.success:
            console.print(_colorize_analysis(ar.analysis_text))
        elif ar and ar.error:
            console.print(f"  [red]Analysis failed: {ar.error}[/]")
        else:
            console.print("  [dim]No analysis available[/]")

        result_color = "green" if h.hero_result == "won" else "red"
        console.print(
            f"  RESULT: [{result_color}]"
            f"{h.hero_result.upper().replace('_', ' ')}[/]"
        )
        console.print()

    if overall_summary:
        console.print(Rule("Session Summary", style="bold green"))
        console.print(Panel(overall_summary, style="green"))
