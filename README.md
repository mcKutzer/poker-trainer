# Poker Trainer

A professional coaching tool that analyzes PokerStars No-Limit Hold'em MTT hand histories using Claude AI. Every decision you make is rated on a Chess.com-style scale — from ✅ BRILLIANT to 💀 BLUNDER — with detailed coaching explanations.

## Features

- **Full hand history parsing** — Reads PokerStars `.txt` exports, extracting every hand, player, action, board card, and result
- **Position-aware analysis** — Calculates your exact table position (UTG, CO, BTN, etc.) on every hand
- **M-ratio & SPR tracking** — Flags when your plays don't match your stack depth zone
- **Decision-by-decision ratings** — Each preflop, flop, turn, and river decision is graded
- **Sizing critique** — Exact chip amounts for what you should have bet/raised
- **Range discussion** — What hands should you be playing from this position?
- **Session summary** — Top 3 leaks, top 3 strengths, and an overall grade
- **Rich terminal output** — Color-coded ratings in your terminal
- **Plain-text report** — Saved to a `.txt` file for later review

## Requirements

- Python 3.10+
- An Anthropic API key

## Setup

```bash
# Clone or download the project
cd poker_trainer

# Install dependencies
pip install -r requirements.txt

# Set your Anthropic API key
export ANTHROPIC_API_KEY="sk-ant-..."       # macOS / Linux
set ANTHROPIC_API_KEY=sk-ant-...            # Windows CMD
$env:ANTHROPIC_API_KEY = "sk-ant-..."       # Windows PowerShell
```
## Input folder
# C:\Users\mckut\AppData\Local\PokerStars\HandHistory\MCKutzer

## Usage

```bash
python main.py --file "path/to/handhistory.txt" --player "YourScreenName" --output report.txt
```

### Arguments

| Flag | Short | Description | Default |
|------|-------|-------------|---------|
| `--file` | `-f` | Path to PokerStars hand history `.txt` file | *(required)* |
| `--player` | `-p` | Your screen name (exactly as in the hand history) | *(required)* |
| `--output` | `-o` | Output report file path | `report.txt` |
| `--model` | `-m` | Anthropic model to use | `claude-sonnet-4-20250514` |
| `--delay` | `-d` | Seconds between API calls (rate limiting) | `1.0` |
| `--no-summary` | | Skip overall session summary | `false` |

### Example

```bash
python main.py -f "HH20260320 T3983004540.txt" -p "MC Kutzer" -o session_review.txt
```

## Rating Scale

| Rating | Meaning |
|--------|---------|
| ✅ BRILLIANT | Unexpected, creative, high-EV play most players would miss |
| 👍 GOOD | Solid, fundamentally correct decision |
| 😐 OKAY | Acceptable but not optimal; minor EV loss |
| ⚠️ INACCURACY | Suboptimal with meaningful EV implications |
| ❌ MISTAKE | Clearly wrong, loses significant EV |
| 💀 BLUNDER | Major error that severely damages your tournament life |

## Project Structure

```
poker_trainer/
├── main.py           # CLI entry point & orchestration
├── parser.py         # PokerStars hand history parser
├── analyzer.py       # Claude API integration & prompt construction
├── report.py         # Report formatting (Rich terminal + plain text)
├── requirements.txt  # Python dependencies
└── README.md         # This file
```

## How It Works

1. **Parse** — The parser splits your hand history file into individual hands and extracts structured data (players, stacks, positions, actions, board, results)
2. **Filter** — Hands where you just folded preflop get a quick "✅ Correct fold" note without using an API call. Only hands where you actively played are sent to Claude.
3. **Analyze** — Each active hand is sent to Claude with the full raw text plus parsed context. Claude rates every decision you made.
4. **Report** — Results are formatted into a coaching report printed to your terminal (with color) and saved as a text file.

## Notes

- API costs depend on how many hands are analyzed. Each hand uses ~500-2000 tokens input and up to 1500 tokens output.
- The `--delay` flag helps stay within rate limits. Increase it if you hit 429 errors.
- Works on Windows, macOS, and Linux.
