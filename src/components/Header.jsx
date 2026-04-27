export default function Header({ heroName, onHome }) {
  return (
    <div style={{
      height: '56px',
      background: 'linear-gradient(135deg, #0d1f38 0%, #112240 50%, #0d1f38 100%)',
      borderBottom: '1px solid #1e3a5f',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '0 20px',
      flexShrink: 0,
      boxShadow: '0 2px 12px rgba(0,0,0,0.4)',
      zIndex: 10,
    }}>
      {/* Logo — clickable as home button */}
      <div
        onClick={onHome}
        style={{
          display: 'flex', alignItems: 'center', gap: '10px',
          cursor: onHome ? 'pointer' : 'default',
        }}
        onMouseEnter={e => { if (onHome) e.currentTarget.style.opacity = '0.8' }}
        onMouseLeave={e => { e.currentTarget.style.opacity = '1' }}
      >
        <span style={{
          fontSize: '1.4rem',
          color: '#3b82f6',
          filter: 'drop-shadow(0 0 8px rgba(59, 130, 246, 0.6))',
        }}>
          ♠
        </span>
        <span style={{
          fontWeight: '800',
          fontSize: '1.1rem',
          letterSpacing: '0.08em',
          color: '#ffffff',
          textTransform: 'uppercase',
        }}>
          Poker Trainer
        </span>
        <span style={{
          fontSize: '0.65rem',
          color: '#4a7fb5',
          fontWeight: '500',
          letterSpacing: '0.05em',
          marginLeft: '4px',
          padding: '2px 6px',
          border: '1px solid #1e3a5f',
          borderRadius: '4px',
          textTransform: 'uppercase',
        }}>
          MTT Coach
        </span>
      </div>

      {/* Right side: home icon + player badge */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        {onHome && (
          <button
            onClick={onHome}
            title="Home"
            style={{
              background: 'none',
              border: '1px solid #1e3a5f',
              borderRadius: '8px',
              width: '34px',
              height: '34px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#4a7fb5',
              cursor: 'pointer',
              fontSize: '1rem',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={e => {
              e.currentTarget.style.borderColor = '#3b82f6'
              e.currentTarget.style.color = '#3b82f6'
            }}
            onMouseLeave={e => {
              e.currentTarget.style.borderColor = '#1e3a5f'
              e.currentTarget.style.color = '#4a7fb5'
            }}
          >
            🏠
          </button>
        )}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          background: '#112240',
          border: '1px solid #1e3a5f',
          borderRadius: '20px',
          padding: '4px 14px 4px 10px',
        }}>
          <div style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            background: '#22c55e',
            boxShadow: '0 0 6px #22c55e',
          }} />
          <span style={{
            fontSize: '0.85rem',
            fontWeight: '600',
            color: '#e2e8f0',
          }}>
            {heroName}
          </span>
        </div>
      </div>
    </div>
  )
}
