// HomeMenu — App navigation hub

const NAV_CARDS = [
  {
    id: 'coach',
    icon: '🤖',
    title: 'AI Coach',
    description: 'Get personalized coaching based on your MTT history. Identify leaks and improve your game.',
    status: 'active',
    accent: '#22c55e',
  },
  {
    id: 'mtt',
    icon: '📊',
    title: 'MTT Analysis',
    description: 'Review analyzed tournaments, replay hands action-by-action, and read detailed AI coaching.',
    status: 'active',
    accent: '#3b82f6',
  },
  {
    id: 'practice',
    icon: '🎯',
    title: 'Practice',
    description: 'Play hands against AI opponents. Set table size and difficulty. Improve your decision-making in real time.',
    status: 'active',
    accent: '#f59e0b',
  },
  {
    id: 'quiz',
    icon: '🧠',
    title: 'Quiz',
    description: 'Test your poker knowledge with scenario-based quizzes and hand reading challenges.',
    status: 'active',
    accent: '#a78bfa',
  },
]

export default function HomeMenu({ onNavigate }) {
  return (
    <div style={{
      minHeight: '100vh',
      background: '#0a1628',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '40px 20px',
    }}>
      {/* Logo */}
      <div style={{ textAlign: 'center', marginBottom: '56px' }}>
        <div style={{ fontSize: '3rem', marginBottom: '12px' }}>♠</div>
        <h1 style={{
          margin: 0,
          fontSize: '2.4rem',
          fontWeight: '800',
          color: '#e2e8f0',
          letterSpacing: '-0.02em',
        }}>
          PokerTrainer
        </h1>
        <p style={{ margin: '10px 0 0', color: '#4a7fb5', fontSize: '1rem' }}>
          Your AI-powered MTT coaching platform
        </p>
      </div>

      {/* Nav grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(2, 340px)',
        gap: '20px',
        maxWidth: '720px',
        width: '100%',
      }}>
        {NAV_CARDS.map(card => (
          <NavCard key={card.id} card={card} onNavigate={onNavigate} />
        ))}
      </div>

      <p style={{ marginTop: '48px', color: '#1e3a5f', fontSize: '0.75rem' }}>
        MC Kutzer · PokerStars MTT Trainer
      </p>
    </div>
  )
}

function NavCard({ card, onNavigate }) {
  const active = card.status === 'active'
  return (
    <div
      onClick={() => active && onNavigate(card.id)}
      style={{
        background: '#0d1f38',
        border: `1px solid ${active ? card.accent + '40' : '#1e3a5f'}`,
        borderRadius: '16px',
        padding: '28px',
        cursor: active ? 'pointer' : 'default',
        opacity: active ? 1 : 0.5,
        transition: 'all 0.2s ease',
        position: 'relative',
        overflow: 'hidden',
      }}
      onMouseEnter={e => {
        if (active) {
          e.currentTarget.style.borderColor = card.accent
          e.currentTarget.style.background = '#0f2444'
          e.currentTarget.style.transform = 'translateY(-2px)'
        }
      }}
      onMouseLeave={e => {
        if (active) {
          e.currentTarget.style.borderColor = card.accent + '40'
          e.currentTarget.style.background = '#0d1f38'
          e.currentTarget.style.transform = 'translateY(0)'
        }
      }}
    >
      {/* Glow accent */}
      {active && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: '2px',
          background: `linear-gradient(90deg, transparent, ${card.accent}, transparent)`,
        }} />
      )}

      <div style={{ fontSize: '2rem', marginBottom: '14px' }}>{card.icon}</div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
        <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '700', color: '#e2e8f0' }}>
          {card.title}
        </h2>
      </div>

      <p style={{ margin: 0, fontSize: '0.82rem', color: '#4a7fb5', lineHeight: '1.5' }}>
        {card.description}
      </p>
    </div>
  )
}
