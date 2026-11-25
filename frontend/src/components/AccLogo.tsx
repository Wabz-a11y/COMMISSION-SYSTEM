import React from 'react';

interface AccLogoProps {
  collapsed?: boolean;
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
  onClick?: () => void;
}

export const AccLogo: React.FC<AccLogoProps> = ({
  collapsed = false,
  size = 'md',
  showSubtitle = true,
  onClick
}) => {
  const emblemHeight = size === 'lg' ? 48 : size === 'sm' ? 32 : 38;
  const dividerHeight = size === 'lg' ? 48 : size === 'sm' ? 32 : 40;

  return (
    <div
      className="brand-logo"
      onClick={onClick}
      style={{
        cursor: onClick ? 'pointer' : 'default',
        display: 'flex',
        alignItems: 'center',
        gap: collapsed ? '0px' : size === 'lg' ? '12px' : '9px',
        minWidth: 0
      }}
    >
      {/* Republic of Kenya Coat of Arms */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          padding: '2px 3px',
          borderRadius: '8px',
          background: 'var(--coat-badge-bg, transparent)'
        }}
      >
        <img
          src="/acc-coat-of-arms.png"
          alt="Republic of Kenya Coat of Arms — Advocates Complaints Commission"
          style={{
            height: `${emblemHeight}px`,
            width: 'auto',
            objectFit: 'contain',
            display: 'block',
            filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.18))'
          }}
        />
        {!collapsed && (
          <span
            style={{
              fontSize: size === 'lg' ? '0.43rem' : '0.38rem',
              fontWeight: 800,
              letterSpacing: '0.03em',
              color: 'var(--coat-caption-color, var(--text-main))',
              lineHeight: 1.1,
              marginTop: '2px',
              whiteSpace: 'nowrap',
              fontFamily: 'var(--font-headline)'
            }}
          >
            REPUBLIC OF KENYA
          </span>
        )}
      </div>

      {!collapsed && (
        <>
          {/* Official Vertical Kenyan Flag Tricolor Divider (Black / Red / Green) */}
          <div
            aria-hidden="true"
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              height: `${dividerHeight}px`,
              width: '3px',
              flexShrink: 0
            }}
          >
            <span style={{ flex: 1, background: '#111111', borderRadius: '1px' }} />
            <span style={{ height: '3px' }} />
            <span style={{ flex: 1, background: '#cc0000', borderRadius: '1px' }} />
            <span style={{ height: '3px' }} />
            <span style={{ flex: 1, background: '#007a33', borderRadius: '1px' }} />
          </div>

          {/* Official ACC Title + Dejury Portal Subtitle */}
          <div className="brand-title" style={{ minWidth: 0, overflow: 'hidden' }}>
            <span
              className="brand-name"
              style={{
                fontSize: size === 'lg' ? '0.96rem' : '0.73rem',
                fontWeight: 800,
                lineHeight: 1.18,
                letterSpacing: '0.03em',
                color: 'var(--acc-brand-heading)',
                display: 'block'
              }}
            >
              ADVOCATES COMPLAINTS COMMISSION
            </span>
            {showSubtitle && (
              <span
                className="brand-tagline"
                style={{
                  marginTop: '2px',
                  display: 'block',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis'
                }}
              >
                DEJURY • CITIZEN PORTAL
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
};
