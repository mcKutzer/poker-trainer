#!/usr/bin/env python3
"""
main.py — Poker Trainer Interactive Terminal

Run with:  python main.py

Commands available at the prompt:
  analyse   Browse your last 10 MTTs and pick one to analyze
  list      Show your last 10 MTTs
  help      Show available commands
  exit      Quit
"""

import os
import re
import sys
import time
import glob

import anthropic
import questionary
from rich.console import Console
from rich.panel import Panel
from rich.rule import Rule
from tqdm import tqdm

from parser import parse_file
from analyzer import analyze_hand, AnalysisResult
from report import (
    generate_plain_report,
    print_rich_report,
    compute_session_stats,
)

# ── Hardcoded config ─────────────────────────────────────────────────────────
HERO_NAME = "MC Kutzer"
HAND_HISTORY_DIR = r"C:\Users\mckut\AppData\Local\PokerStars\HandHistory\MCKutzer"
MODEL = "claude-sonnet-4-20250514"
DELAY = 1.0
REPORTS_DIR = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "output"))

console = Console()


# ── Tournament file discovery ─────────────────────────────────────────────────

def find_mtt_files(limit: int = 10) -> list[dict]:
    """
    Scan HAND_HISTORY_DIR for MTT files (those with a T{id} in the filename).
    Returns up to `limit` most recent entries, newest first.
    """
    pattern = os.path.join(HAND_HISTORY_DIR, "HH*.txt")
    all_files = glob.glob(pattern)

    mtts = []
    for fpath in all_files:
        fname = os.path.basename(fpath)
        m = re.match(r'HH(\d{8})\s+(T\d+)\s+(.+?)\.txt$', fname)
        if not m:
            continue  # skip cash-game / non-MTT files
        date_str = m.group(1)
        tid = m.group(2)
        game_info = m.group(3)
        display_date = f"{date_str[:4]}-{date_str[4:6]}-{date_str[6:]}"
        mtts.append({
            "path": fpath,
            "date": date_str,
            "tid": tid,
            "game": game_info,
            "label": f"{display_date}  {tid}  {game_info}",
            "mtime": os.path.getmtime(fpath),
        })

    mtts.sort(key=lambda x: x["mtime"], reverse=True)
    return mtts[:limit]


# ── Overall summary prompt ────────────────────────────────────────────────────

def _build_summary_prompt(hands, analyses: dict[str, AnalysisResult]) -> str:
    stats = compute_session_stats(hands, HERO_NAME)
    snippets = []
    for h in hands:
        if h.hero_involved and h.hand_id in analyses:
            ar = analyses[h.hand_id]
            if ar.success:
                cards = " ".join(h.hero_cards) if h.hero_cards else "?"
                snippets.append(
                    f"Hand #{h.hand_id} ({h.hero_position}, [{cards}], "
                    f"result: {h.hero_result}):\n{ar.analysis_text}"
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


# ── Core analysis flow ────────────────────────────────────────────────────────

def run_analysis(tournament: dict) -> None:
    """Parse and analyze the selected MTT file."""
    filepath = tournament["path"]
    tid = tournament["tid"]

    if not os.environ.get("ANTHROPIC_API_KEY"):
        console.print("[red]Error:[/] ANTHROPIC_API_KEY is not set.")
        console.print("  Windows CMD:        set ANTHROPIC_API_KEY=sk-ant-...")
        console.print("  PowerShell:         $env:ANTHROPIC_API_KEY = 'sk-ant-...'")
        return

    console.print(f"\n[cyan]Parsing:[/] {os.path.basename(filepath)}")
    hands = parse_file(filepath, HERO_NAME)

    if not hands:
        console.print("[red]No hands found in file.[/]")
        return

    active_hands = [h for h in hands if h.hero_involved]
    fold_hands   = [h for h in hands if h.hero_result == "folded_preflop"]

    console.print(f"   Total hands: [bold]{len(hands)}[/]")
    console.print(f"   Active (will analyze): [bold green]{len(active_hands)}[/]")
    console.print(f"   Preflop folds (skipped): [dim]{len(fold_hands)}[/]")

    if not active_hands:
        console.print("[yellow]No actively played hands — nothing to analyze.[/]")
        return

    console.print(f"\n[bold]Analyzing {len(active_hands)} hands with Claude ({MODEL})...[/]\n")
    analyses: dict[str, AnalysisResult] = {}

    for hand in tqdm(active_hands, desc="Analyzing", unit="hand"):
        result = analyze_hand(hand, model=MODEL)
        analyses[hand.hand_id] = result
        if not result.success:
            tqdm.write(f"  ⚠  Hand #{hand.hand_id}: {result.error}")
        time.sleep(DELAY)

    # Overall session summary
    overall_summary = None
    if len(active_hands) >= 2:
        console.print("\n[cyan]Generating session summary...[/]")
        client = anthropic.Anthropic()
        try:
            resp = client.messages.create(
                model=MODEL,
                max_tokens=1000,
                temperature=0.3,
                messages=[{"role": "user", "content": _build_summary_prompt(hands, analyses)}],
            )
            overall_summary = "".join(
                b.text for b in resp.content if hasattr(b, "text")
            ).strip()
        except Exception as e:
            console.print(f"  [yellow]Summary failed: {e}[/]")

    # Print to terminal
    print_rich_report(hands, analyses, HERO_NAME, overall_summary)

    # Save plain-text report
    report_path = os.path.join(REPORTS_DIR, f"report_{tid}.txt")
    with open(report_path, "w", encoding="utf-8") as f:
        f.write(generate_plain_report(hands, analyses, HERO_NAME, overall_summary))

    ok_count   = sum(1 for a in analyses.values() if a.success)
    fail_count = sum(1 for a in analyses.values() if not a.success)
    console.print(f"\n[green]Report saved:[/] {report_path}")
    console.print(f"  Analyzed: {ok_count} hands | Failed: {fail_count} hands\n")


# ── Commands ──────────────────────────────────────────────────────────────────

def cmd_analyse() -> None:
    """Show the last 10 MTTs and let the user pick one with arrow keys."""
    mtts = find_mtt_files(limit=10)
    if not mtts:
        console.print(f"[yellow]No MTT files found in:[/] {HAND_HISTORY_DIR}")
        return

    choices = [t["label"] for t in mtts] + ["Cancel"]

    answer = questionary.select(
        "Select a tournament to analyze  (↑↓ to move, Enter to confirm):",
        choices=choices,
        use_shortcuts=False,
    ).ask()

    if answer is None or answer == "Cancel":
        console.print("[dim]Cancelled.[/]")
        return

    selected = next(t for t in mtts if t["label"] == answer)
    run_analysis(selected)


def cmd_list() -> None:
    """Print the 10 most recent MTTs."""
    mtts = find_mtt_files(limit=10)
    if not mtts:
        console.print(f"[yellow]No MTT files found in:[/] {HAND_HISTORY_DIR}")
        return
    console.print()
    console.print(Rule("Recent MTTs (newest first)", style="cyan"))
    for i, t in enumerate(mtts, 1):
        console.print(f"  [dim]{i:2}.[/]  {t['label']}")
    console.print()


def cmd_help() -> None:
    console.print()
    console.print("[bold]Commands:[/]")
    console.print("  [cyan]analyse[/]   Pick a recent MTT and run AI coaching analysis")
    console.print("  [cyan]list[/]      Show your 10 most recent MTTs")
    console.print("  [cyan]help[/]      Show this help")
    console.print("  [cyan]exit[/]      Quit")
    console.print()


# ── Main REPL ─────────────────────────────────────────────────────────────────

def main() -> None:
    console.print()
    console.print(
        Panel(
            f"[bold white]POKER TRAINER[/]\n"
            f"Player: [cyan]{HERO_NAME}[/]   "
            f"Model: [dim]{MODEL}[/]\n"
            f"Type [green]help[/] to see available commands.",
            style="bold blue",
            expand=False,
        )
    )
    console.print()

    while True:
        try:
            raw = input("> ").strip()
        except (KeyboardInterrupt, EOFError):
            console.print("\n[dim]Goodbye.[/]")
            sys.exit(0)

        cmd = raw.lower()

        if cmd in ("exit", "quit", "q"):
            console.print("[dim]Goodbye.[/]")
            sys.exit(0)
        elif cmd in ("analyse", "analyze", "a"):
            cmd_analyse()
        elif cmd in ("list", "ls", "l"):
            cmd_list()
        elif cmd in ("help", "h", "?"):
            cmd_help()
        elif cmd == "":
            continue
        else:
            console.print(
                f"[red]Unknown command:[/] {raw!r}   "
                "Type [green]help[/] for available commands."
            )


if __name__ == "__main__":
    main()
