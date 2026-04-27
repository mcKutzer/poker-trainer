"""
practice.py — Rule-based poker game engine for Practice mode.
No external API calls. All AI decisions are computed locally.
"""
import random
from collections import Counter
from itertools import combinations
from typing import Optional, List, Dict, Any

# ---------------------------------------------------------------------------
# Card / deck helpers
# ---------------------------------------------------------------------------

RANKS = '23456789TJQKA'
SUITS = 'cdhs'
RANK_VAL = {r: i for i, r in enumerate(RANKS)}   # '2'=0 … 'A'=12

def card_rank(c: str) -> int:
    return RANK_VAL[c[0]]

def card_suit(c: str) -> str:
    return c[1]

def make_deck() -> List[str]:
    return [r + s for r in RANKS for s in SUITS]

# ---------------------------------------------------------------------------
# 5-card hand evaluator
# ---------------------------------------------------------------------------

def eval_5(cards: List[str]):
    """Return a comparable tuple (category, tiebreakers) for a 5-card hand."""
    ranks = sorted([card_rank(c) for c in cards], reverse=True)
    suits = [card_suit(c) for c in cards]
    is_flush = len(set(suits)) == 1
    # Check for straight (including A-2-3-4-5 wheel)
    is_straight = (ranks[0] - ranks[4] == 4 and len(set(ranks)) == 5)
    wheel = sorted(ranks) == [0, 1, 2, 3, 12]   # A-2-3-4-5
    if wheel:
        is_straight = True
        ranks = [3, 2, 1, 0, -1]   # treat ace as low

    cnt = Counter(ranks)
    groups = sorted(cnt.items(), key=lambda x: (x[1], x[0]), reverse=True)
    freq = [v for _, v in groups]

    if is_flush and is_straight:
        return (8, ranks)
    if freq[0] == 4:
        return (7, [groups[0][0], groups[1][0]])
    if freq[0] == 3 and freq[1] == 2:
        return (6, [groups[0][0], groups[1][0]])
    if is_flush:
        return (5, ranks)
    if is_straight:
        return (4, ranks)
    if freq[0] == 3:
        kickers = sorted([groups[1][0], groups[2][0]], reverse=True)
        return (3, [groups[0][0]] + kickers)
    if freq[0] == 2 and freq[1] == 2:
        pairs = sorted([groups[0][0], groups[1][0]], reverse=True)
        return (2, pairs + [groups[2][0]])
    if freq[0] == 2:
        kickers = sorted([groups[1][0], groups[2][0], groups[3][0]], reverse=True)
        return (1, [groups[0][0]] + kickers)
    return (0, ranks)


def best_hand_7(cards: List[str]):
    """Best 5-card hand from up to 7 cards."""
    if len(cards) <= 5:
        return eval_5(cards)
    return max(eval_5(list(combo)) for combo in combinations(cards, 5))


HAND_NAMES = [
    'High Card', 'One Pair', 'Two Pair', 'Three of a Kind',
    'Straight', 'Flush', 'Full House', 'Four of a Kind', 'Straight Flush',
]

def hand_description(hole: List[str], board: List[str]) -> str:
    cat, _ = best_hand_7(hole + board)
    return HAND_NAMES[cat]

# ---------------------------------------------------------------------------
# Hand-strength estimators for AI
# ---------------------------------------------------------------------------

def preflop_strength(hole: List[str]) -> float:
    """0.0-1.0 score for hole cards, higher = stronger."""
    r1, r2 = card_rank(hole[0]), card_rank(hole[1])
    if r1 < r2:
        r1, r2 = r2, r1        # ensure r1 >= r2
    suited = card_suit(hole[0]) == card_suit(hole[1])
    pair = (r1 == r2)
    gap = r1 - r2

    if pair:
        base = 0.42 + r1 * 0.043          # 22=0.42 … AA=0.98
        return min(base, 1.0)

    if r1 == 12:                           # Ace-x
        base = 0.38 + r2 * 0.032
        if suited: base += 0.06
        return min(base, 0.88)

    if r1 >= 10 and r2 >= 8:              # Broadway / near-broadway
        base = 0.26 + (r1 + r2) * 0.014
        if suited: base += 0.07
        if gap <= 1: base += 0.04
        return min(base, 0.72)

    if suited and gap <= 2 and r2 >= 5:   # Suited connectors / 1-gappers
        return min(0.30 + r2 * 0.018, 0.50)

    if r1 == 11:                           # King-x
        base = 0.20 + r2 * 0.02
        if suited: base += 0.05
        return min(base, 0.52)

    base = (r1 + r2) * 0.008 + (0.05 if suited else 0) + (0.03 if gap <= 1 else 0)
    return min(base, 0.32)


def postflop_strength(hole: List[str], board: List[str]) -> float:
    """0.0-1.0 score for current made-hand strength + draw equity."""
    if not board:
        return preflop_strength(hole)

    cat, _ = best_hand_7(hole + board)
    made = (cat / 8.0) * 0.88 + 0.06       # map 0-8 → ~0.06-0.94

    # Bonus for flush draw (4 to a flush with hole cards contributing)
    hole_suits = [card_suit(c) for c in hole]
    board_suits = [card_suit(c) for c in board]
    for s in SUITS:
        if hole_suits.count(s) >= 1 and hole_suits.count(s) + board_suits.count(s) == 4:
            made = max(made, 0.42)

    # Bonus for open-ended straight draw
    all_ranks = sorted({card_rank(c) for c in hole + board})
    for i in range(len(all_ranks) - 3):
        if all_ranks[i + 3] - all_ranks[i] == 3:
            made = max(made, 0.38)

    return min(made, 1.0)

# ---------------------------------------------------------------------------
# Position tables
# ---------------------------------------------------------------------------

POSITIONS: Dict[int, List[str]] = {
    2: ['BTN/SB', 'BB'],
    3: ['BTN', 'SB', 'BB'],
    4: ['BTN', 'SB', 'BB', 'UTG'],
    5: ['BTN', 'SB', 'BB', 'UTG', 'CO'],
    6: ['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO'],
    7: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'HJ', 'CO'],
    8: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'HJ', 'CO'],
    9: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'UTG+2', 'LJ', 'HJ', 'CO'],
}

# ---------------------------------------------------------------------------
# Rule-based AI
# ---------------------------------------------------------------------------

_DIFFICULTY_PARAMS = {
    'easy':   dict(vpip=0.18, pfr_ratio=0.30, cbet=0.40, aggr=0.30, bluff=0.04, threebet=0.88),
    'medium': dict(vpip=0.26, pfr_ratio=0.52, cbet=0.56, aggr=0.50, bluff=0.12, threebet=0.82),
    'hard':   dict(vpip=0.22, pfr_ratio=0.72, cbet=0.66, aggr=0.70, bluff=0.20, threebet=0.76),
    'pro':    dict(vpip=0.30, pfr_ratio=0.76, cbet=0.72, aggr=0.80, bluff=0.28, threebet=0.70),
}


def ai_decide(
    hole: List[str],
    board: List[str],
    pot: int,
    call_amount: int,
    stack: int,
    position: str,
    big_blind: int,
    difficulty: str,
    facing_raise: bool = False,
    street: str = 'preflop',
) -> Dict[str, Any]:
    """Return {'action': 'fold'|'check'|'call'|'raise', 'amount': int}."""
    p = _DIFFICULTY_PARAMS.get(difficulty, _DIFFICULTY_PARAMS['medium'])
    is_preflop = (street == 'preflop')
    btn_pos = position in ('BTN', 'CO', 'BTN/SB')
    blind_pos = position in ('SB', 'BB')

    # ── Preflop ─────────────────────────────────────────────────────────────
    if is_preflop:
        strength = preflop_strength(hole)
        vpip_thresh = 1.0 - p['vpip'] - (0.06 if btn_pos else 0.03 if blind_pos else 0)

        # Fold range
        if strength < vpip_thresh:
            if call_amount == 0:
                return {'action': 'check', 'amount': 0}
            return {'action': 'fold', 'amount': 0}

        if facing_raise:
            # 3-bet or call
            if strength >= p['threebet']:
                amount = min(int(call_amount * random.uniform(2.8, 3.5)), stack)
                return {'action': 'raise', 'amount': max(amount, call_amount + big_blind)}
            if strength >= vpip_thresh:
                return {'action': 'call', 'amount': call_amount}
            if call_amount == 0:
                return {'action': 'check', 'amount': 0}
            return {'action': 'fold', 'amount': 0}

        # Open raise vs limp
        pfr_thresh = vpip_thresh + p['vpip'] * (1 - p['pfr_ratio'])
        if strength >= pfr_thresh:
            mult = random.uniform(2.2, 3.0)
            amount = max(int(mult * big_blind), call_amount + big_blind)
            return {'action': 'raise', 'amount': min(amount, stack)}

        if call_amount == 0:
            # Limp only in easy/medium from late position
            if difficulty in ('easy', 'medium') and btn_pos:
                return {'action': 'call', 'amount': big_blind}
            return {'action': 'check', 'amount': 0}

        return {'action': 'call', 'amount': call_amount}

    # ── Postflop ─────────────────────────────────────────────────────────────
    strength = postflop_strength(hole, board)

    if call_amount == 0:
        # Act as aggressor / check
        bet_thresh = 0.52 - (0.08 if difficulty in ('hard', 'pro') else 0)
        on_flop = len(board) == 3
        should_cbet = on_flop and random.random() < p['cbet']
        should_bluff = strength < bet_thresh and random.random() < p['bluff']

        if (strength >= bet_thresh or should_cbet or should_bluff):
            pct = random.uniform(0.45, 0.75) if difficulty in ('hard', 'pro') else random.uniform(0.50, 0.70)
            amount = max(int(pot * pct), big_blind)
            return {'action': 'raise', 'amount': min(amount, stack)}
        return {'action': 'check', 'amount': 0}

    else:
        # Facing a bet
        pot_odds = call_amount / (pot + call_amount)
        fold_thresh = {'easy': 0.46, 'medium': 0.40, 'hard': 0.34, 'pro': 0.28}.get(difficulty, 0.40)

        if strength < max(pot_odds + 0.04, fold_thresh):
            return {'action': 'fold', 'amount': 0}

        raise_thresh = {'easy': 0.72, 'medium': 0.65, 'hard': 0.58, 'pro': 0.52}.get(difficulty, 0.65)
        if strength >= raise_thresh and random.random() < p['aggr']:
            mult = random.uniform(2.2, 3.2)
            amount = min(int(call_amount * mult), stack)
            amount = max(amount, call_amount + big_blind)
            return {'action': 'raise', 'amount': amount}

        return {'action': 'call', 'amount': call_amount}

# ---------------------------------------------------------------------------
# Game engine
# ---------------------------------------------------------------------------

STARTING_CHIPS = 1500
SMALL_BLIND = 10
BIG_BLIND = 20


class PracticeGame:
    def __init__(self, num_players: int, difficulty: str, hero_name: str = 'MC Kutzer'):
        self.num_players = max(2, min(9, num_players))
        self.difficulty = difficulty
        self.hero_name = hero_name
        self.hero_idx = 0

        names = [hero_name] + [f'Bot {i}' for i in range(1, self.num_players)]
        self.players = [
            {'name': n, 'chips': STARTING_CHIPS, 'hand': [], 'bet': 0,
             'status': 'active', 'is_hero': (i == 0), 'position': ''}
            for i, n in enumerate(names)
        ]

        self.dealer_idx = 0
        self.community: List[str] = []
        self.pot = 0
        self.current_bet = 0
        self.street = 'preflop'
        self.to_act = -1
        self._actions_done: Dict[int, bool] = {}
        self.action_log: List[Dict] = []
        self.hand_result = None
        self.deck: List[str] = []
        self.last_aggressor = -1
        self.status = 'waiting'
        self.hand_num = 0

        self._start_hand()

    # ── helpers ──────────────────────────────────────────────────────────────

    def _active(self):
        return [i for i, p in enumerate(self.players) if p['status'] == 'active']

    def _in_hand(self):
        return [i for i, p in enumerate(self.players) if p['status'] in ('active', 'all_in')]

    def _next_active_after(self, idx: int) -> int:
        n = self.num_players
        for i in range(1, n + 1):
            nxt = (idx + i) % n
            if self.players[nxt]['status'] == 'active':
                return nxt
        return -1

    def _post(self, idx: int, amount: int):
        p = self.players[idx]
        actual = min(amount, p['chips'])
        p['chips'] -= actual
        p['bet'] += actual
        self.pot += actual
        if p['chips'] == 0:
            p['status'] = 'all_in'

    def _assign_positions(self):
        pos_names = POSITIONS.get(self.num_players, [f'Seat{i}' for i in range(self.num_players)])
        for i, p in enumerate(self.players):
            offset = (i - self.dealer_idx) % self.num_players
            p['position'] = pos_names[offset] if offset < len(pos_names) else f'P{offset}'

    # ── start hand ───────────────────────────────────────────────────────────

    def _start_hand(self):
        self.hand_num += 1
        for p in self.players:
            if p['chips'] <= 0:
                p['chips'] = STARTING_CHIPS   # auto-rebuy for practice
            p['hand'] = []
            p['bet'] = 0
            p['status'] = 'active'

        self.community = []
        self.pot = 0
        self.current_bet = 0
        self.street = 'preflop'
        self.action_log = []
        self.hand_result = None
        self.last_aggressor = -1
        self._actions_done = {i: False for i in range(self.num_players)}

        self.deck = make_deck()
        random.shuffle(self.deck)
        for p in self.players:
            p['hand'] = [self.deck.pop(), self.deck.pop()]

        n = self.num_players
        if n == 2:
            sb_idx = self.dealer_idx
            bb_idx = (self.dealer_idx + 1) % n
        else:
            sb_idx = (self.dealer_idx + 1) % n
            bb_idx = (self.dealer_idx + 2) % n

        self._post(sb_idx, SMALL_BLIND)
        self._post(bb_idx, BIG_BLIND)
        self.current_bet = BIG_BLIND
        self.last_aggressor = bb_idx
        self._actions_done[sb_idx] = False
        self._actions_done[bb_idx] = False

        if n == 2:
            self.to_act = self.dealer_idx   # SB acts first preflop in HU
        else:
            self.to_act = (self.dealer_idx + 3) % n

        self._assign_positions()
        self._set_status()

    def _set_status(self):
        if self.to_act == self.hero_idx:
            self.status = 'hero_turn'
        else:
            self.status = 'ai_thinking'

    # ── public API ───────────────────────────────────────────────────────────

    def hero_action(self, action: str, amount: int = 0) -> dict:
        if self.status != 'hero_turn' or self.to_act != self.hero_idx:
            return self.get_state()
        self._apply(self.hero_idx, action, amount)
        self._advance()
        return self.get_state()

    def advance_ai(self) -> dict:
        if self.status != 'ai_thinking':
            return self.get_state()
        idx = self.to_act
        p = self.players[idx]
        call_amount = max(0, self.current_bet - p['bet'])
        decision = ai_decide(
            hole=p['hand'],
            board=self.community,
            pot=self.pot,
            call_amount=call_amount,
            stack=p['chips'],
            position=p['position'],
            big_blind=BIG_BLIND,
            difficulty=self.difficulty,
            facing_raise=(call_amount > 0 and self.last_aggressor != idx),
            street=self.street,
        )
        self._apply(idx, decision['action'], decision.get('amount', 0))
        self._advance()
        return self.get_state()

    def next_hand(self) -> dict:
        self.dealer_idx = (self.dealer_idx + 1) % self.num_players
        self._start_hand()
        return self.get_state()

    # ── action application ───────────────────────────────────────────────────

    def _apply(self, idx: int, action: str, amount: int = 0):
        p = self.players[idx]
        name = p['name']
        self._actions_done[idx] = True

        if action == 'fold':
            p['status'] = 'folded'
            self.action_log.append({'player': name, 'action': 'fold', 'amount': 0})

        elif action in ('check',):
            self.action_log.append({'player': name, 'action': 'check', 'amount': 0})

        elif action == 'call':
            add = min(self.current_bet - p['bet'], p['chips'])
            add = max(add, 0)
            p['chips'] -= add
            p['bet'] += add
            self.pot += add
            if p['chips'] == 0:
                p['status'] = 'all_in'
            self.action_log.append({'player': name, 'action': 'call', 'amount': add})

        elif action == 'raise':
            total = max(amount, self.current_bet + BIG_BLIND)
            total = min(total, p['chips'] + p['bet'])
            add = min(total - p['bet'], p['chips'])
            p['chips'] -= add
            p['bet'] += add
            self.pot += add
            self.current_bet = p['bet']
            self.last_aggressor = idx
            if p['chips'] == 0:
                p['status'] = 'all_in'
            label = 'bet' if self.current_bet == amount else 'raise'
            self.action_log.append({'player': name, 'action': label, 'amount': p['bet']})
            # Others must re-act
            for i in range(self.num_players):
                if i != idx and self.players[i]['status'] == 'active':
                    self._actions_done[i] = False

    # ── round / street logic ─────────────────────────────────────────────────

    def _round_complete(self) -> bool:
        active = self._active()
        if len(active) <= 1:
            return True
        for i in active:
            if not self._actions_done.get(i, False):
                return False
            if self.players[i]['bet'] < self.current_bet and self.players[i]['chips'] > 0:
                return False
        return True

    def _advance(self):
        active = self._active()
        in_hand = self._in_hand()

        if len(in_hand) <= 1:
            self._end_hand()
            return

        if self._round_complete():
            self._next_street()
            return

        nxt = self._next_active_after(self.to_act)
        if nxt == -1:
            self._next_street()
            return

        self.to_act = nxt
        self._set_status()

    def _next_street(self):
        for p in self.players:
            p['bet'] = 0
        self.current_bet = 0
        self.last_aggressor = -1
        self._actions_done = {i: False for i in range(self.num_players)}

        if self.street == 'preflop':
            self.street = 'flop'
            self.community = [self.deck.pop(), self.deck.pop(), self.deck.pop()]
        elif self.street == 'flop':
            self.street = 'turn'
            self.community.append(self.deck.pop())
        elif self.street == 'turn':
            self.street = 'river'
            self.community.append(self.deck.pop())
        elif self.street == 'river':
            self._showdown()
            return

        # First to act: earliest active player left of dealer
        n = self.num_players
        for i in range(1, n + 1):
            idx = (self.dealer_idx + i) % n
            if self.players[idx]['status'] == 'active':
                self.to_act = idx
                break

        self._set_status()

    def _showdown(self):
        self.street = 'showdown'
        in_hand = self._in_hand()
        scores = {}
        descs = {}
        for i in in_hand:
            p = self.players[i]
            if p['hand']:
                scores[i] = best_hand_7(p['hand'] + self.community)
                descs[i] = hand_description(p['hand'], self.community)

        best = max(scores.values()) if scores else None
        winners = [i for i, s in scores.items() if s == best] if best else in_hand[:1]

        share = self.pot // len(winners)
        remainder = self.pot - share * len(winners)
        for i in winners:
            self.players[i]['chips'] += share
        if remainder and winners:
            self.players[winners[0]]['chips'] += remainder

        self.hand_result = {
            'winners': [self.players[i]['name'] for i in winners],
            'pot': self.pot,
            'hands': {self.players[i]['name']: descs.get(i, '') for i in in_hand},
        }
        self.pot = 0
        self.status = 'hand_over'

    def _end_hand(self):
        """Everyone else folded."""
        in_hand = self._in_hand()
        if not in_hand:
            in_hand = [i for i, p in enumerate(self.players) if p['status'] != 'folded']
        winner = in_hand[0] if in_hand else 0
        self.players[winner]['chips'] += self.pot
        self.hand_result = {
            'winners': [self.players[winner]['name']],
            'pot': self.pot,
            'hands': {},
        }
        self.pot = 0
        self.status = 'hand_over'

    # ── serialisation ────────────────────────────────────────────────────────

    def get_state(self) -> dict:
        hero = self.players[self.hero_idx]
        call_amount = 0
        min_raise = BIG_BLIND * 2
        max_raise = hero['chips']
        available: List[str] = []

        if self.status == 'hero_turn' and self.to_act == self.hero_idx:
            call_amount = max(0, self.current_bet - hero['bet'])
            min_raise = max(self.current_bet * 2, BIG_BLIND * 2)
            if call_amount == 0:
                available = ['check', 'raise']
            elif call_amount >= hero['chips']:
                available = ['fold', 'call']
            else:
                available = ['fold', 'call', 'raise']
            min_raise = min(min_raise, hero['chips'] + hero['bet'])

        players_out = []
        for i, p in enumerate(self.players):
            reveal = p['is_hero'] or self.status in ('hand_over',)
            pd = {
                'index': i,
                'name': p['name'],
                'is_hero': p['is_hero'],
                'position': p['position'],
                'chips': p['chips'],
                'bet': p['bet'],
                'status': p['status'],
                'is_dealer': (i == self.dealer_idx),
                'hand': p['hand'] if reveal else (['??', '??'] if p['status'] != 'folded' else []),
                'is_to_act': (i == self.to_act and self.status in ('hero_turn', 'ai_thinking')),
            }
            players_out.append(pd)

        return {
            'status': self.status,
            'street': self.street,
            'community': self.community,
            'pot': self.pot,
            'current_bet': self.current_bet,
            'call_amount': call_amount,
            'min_raise': min_raise,
            'max_raise': max_raise,
            'to_act': self.to_act,
            'players': players_out,
            'available_actions': available,
            'action_log': self.action_log[-12:],
            'hand_result': self.hand_result,
            'big_blind': BIG_BLIND,
            'small_blind': SMALL_BLIND,
            'hand_num': self.hand_num,
            'difficulty': self.difficulty,
        }
