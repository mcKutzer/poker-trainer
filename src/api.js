const BASE = '/api';

export const api = {
  getTournaments: () =>
    fetch(`${BASE}/tournaments`).then(r => r.json()),

  getAvailable: () =>
    fetch(`${BASE}/tournaments/available`).then(r => r.json()),

  getTournament: (tid) =>
    fetch(`${BASE}/tournament/${tid}`).then(r => r.json()),

  getHand: (handId) =>
    fetch(`${BASE}/hand/${handId}`).then(r => r.json()),

  triggerAnalysis: (tid) =>
    fetch(`${BASE}/analyze/${tid}`, { method: 'POST' }).then(r => r.json()),

  getStatus: (tid) =>
    fetch(`${BASE}/analyze/status/${tid}`).then(r => r.json()),

  deleteTournament: (tid) =>
    fetch(`${BASE}/tournament/${tid}`, { method: 'DELETE' }).then(r => r.json()),

  calculateEquity: (payload) =>
    fetch(`${BASE}/equity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(r => r.json()),

  analyzeVillainRange: (payload) =>
    fetch(`${BASE}/villain-range`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).then(r => r.json()),

  getCoachOverview: () =>
    fetch(`${BASE}/coach/overview`).then(r => r.json()),

  startCoachAnalysis: () =>
    fetch(`${BASE}/coach/analyze`, { method: 'POST' }).then(r => r.json()),

  getCoachStatus: () =>
    fetch(`${BASE}/coach/analyze/status`).then(r => r.json()),

  coachChat: (message) =>
    fetch(`${BASE}/coach/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    }).then(r => r.json()),

  getQuizTypes: () =>
    fetch(`${BASE}/quiz/types`).then(r => r.json()),

  getQuizQuestion: (type, difficulty = 'medium', excludeId = null) =>
    fetch(`${BASE}/quiz/question?type=${type}&difficulty=${difficulty}${excludeId ? `&exclude=${excludeId}` : ''}`).then(r => r.json()),

  newPracticeGame: (numPlayers, difficulty) =>
    fetch(`${BASE}/practice/new_game`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ num_players: numPlayers, difficulty }),
    }).then(r => r.json()),

  practiceAction: (action, amount = 0) =>
    fetch(`${BASE}/practice/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, amount }),
    }).then(r => r.json()),

  practiceAdvanceAI: () =>
    fetch(`${BASE}/practice/advance_ai`, { method: 'POST' }).then(r => r.json()),

  practiceNextHand: () =>
    fetch(`${BASE}/practice/next_hand`, { method: 'POST' }).then(r => r.json()),
};
