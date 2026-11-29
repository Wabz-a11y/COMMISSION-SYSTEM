import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Menu, X } from 'lucide-react';
import { AccLogo } from './AccLogo';
import type { PublicAuthView } from '../pages/HomePage';
import '../styles/AuthAndHome.css';

interface PublicLayoutProps {
  activeView: PublicAuthView;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigate: (view: PublicAuthView) => void;
  children: React.ReactNode;
}

const PUBLIC_NAV_ITEMS: { view: PublicAuthView; label: string }[] = [
  { view: 'home', label: 'Home' },
  { view: 'about', label: 'About ACC' },
  { view: 'service-charter', label: 'Service Charter' },
  { view: 'mandate', label: 'Mandate & Limits' },
  { view: 'faqs', label: 'FAQs' },
  { view: 'contact', label: 'Contact' }
];

export const PublicLayout: React.FC<PublicLayoutProps> = ({
  activeView,
  theme,
  onToggleTheme,
  onNavigate,
  children
}) => {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const handleNav = (view: PublicAuthView) => {
    setIsMenuOpen(false);
    onNavigate(view);
  };

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 960) setIsMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMenuOpen(false);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    setIsMenuOpen(false);
    if (shellRef.current) {
      shellRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [activeView]);

  return (
    <div ref={shellRef} className="acc-public-shell">
      {/* Top Utility Bar */}
      <div className="acc-utility-bar">
        <div className="acc-utility-group">
          <span className="acc-utility-item">
            <i className="fa-solid fa-building-columns"></i>
            <span>Office of the Attorney General • Advocates Complaints Commission</span>
          </span>
          <a href="mailto:acc@ag.go.ke" className="acc-utility-item">
            <i className="fa-solid fa-envelope"></i>
            <span>acc@ag.go.ke</span>
          </a>
          <span className="acc-utility-item acc-utility-hide-mobile">
            <i className="fa-solid fa-phone"></i>
            <span>+254-20-2224029 / 251915</span>
          </span>
        </div>
        <div className="acc-utility-group acc-utility-hide-mobile">
          <span className="acc-utility-item">
            <i className="fa-regular fa-clock"></i>
            <span>Mon–Fri 8:00 AM – 5:00 PM</span>
          </span>
          <span className="acc-utility-item">
            <i className="fa-solid fa-location-dot"></i>
            <span>Co-op Bank Hse, 20th Flr, Nairobi</span>
          </span>
        </div>
      </div>

      {/* Public Navbar */}
      <header className="acc-public-nav">
        <div className="acc-public-nav-inner">
          <AccLogo size="md" onClick={() => onNavigate('home')} />

          <nav className="acc-public-nav-links" aria-label="Public portal pages">
            {PUBLIC_NAV_ITEMS.map((item) => {
              const isActive = activeView === item.view;
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => onNavigate(item.view)}
                  className={`acc-public-nav-link ${isActive ? 'active' : ''}`}
                  aria-current={isActive ? 'page' : undefined}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="acc-public-nav-actions">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle light/dark theme"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: 'var(--header-btn-bg)',
                border: '1px solid var(--header-btn-border)',
                color: 'var(--text-main)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
            >
              <i
                className={`fa-solid ${theme === 'dark' ? 'fa-sun' : 'fa-moon'}`}
                style={{ color: 'var(--acc-accent)' }}
              ></i>
            </button>
            <button
              type="button"
              className="action-btn-primary acc-nav-cta"
              onClick={() => onNavigate('register')}
              style={{ height: '38px', padding: '0 16px', fontSize: '0.82rem' }}
            >
              <span>Create Account</span>
              <ArrowRight size={15} />
            </button>
            <button
              type="button"
              className="acc-mobile-menu-btn"
              onClick={() => setIsMenuOpen((prev) => !prev)}
              aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={isMenuOpen}
              aria-controls="acc-mobile-menu"
            >
              {isMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu */}
        {isMenuOpen && (
          <nav id="acc-mobile-menu" className="acc-mobile-menu" aria-label="Mobile navigation">
            {PUBLIC_NAV_ITEMS.map((item) => (
              <button
                key={item.view}
                type="button"
                className={`acc-mobile-menu-link ${activeView === item.view ? 'active' : ''}`}
                onClick={() => handleNav(item.view)}
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              className="action-btn-secondary acc-mobile-menu-cta"
              onClick={() => handleNav('login')}
            >
              Sign In
            </button>
            <button
              type="button"
              className="action-btn-primary acc-mobile-menu-cta"
              style={{ marginTop: '8px' }}
              onClick={() => handleNav('register')}
            >
              <span>Create Account</span>
              <ArrowRight size={15} />
            </button>
          </nav>
        )}
      </header>

      {/* Main Content */}
      <main style={{ flex: 1 }}>{children}</main>

      {/* Clean Minimal Footer with Official ACC Contacts */}
      <footer className="acc-public-footer">
        <div className="acc-home-container acc-public-footer-inner">
          <div style={{ maxWidth: '420px' }}>
            <AccLogo size="md" onClick={() => onNavigate('home')} />
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '10px', lineHeight: 1.6 }}>
              Advocates Complaints Commission (ACC), Office of the Attorney General &amp; Department of Justice,
              Co-operative Bank House, 20th Floor, Haile Selassie Avenue, Nairobi.
            </p>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            <strong style={{ color: 'var(--acc-brand-heading)', fontSize: '0.86rem' }}>Official Secretariat Contacts</strong>
            <span>Postal Address: P.O. Box 48048 – 00100, Nairobi</span>
            <span>Telephone: +254-20-2224029 / 251915</span>
            <span>Email: acc@ag.go.ke</span>
            <span>Hours: Monday – Friday, 8:00 AM – 5:00 PM EAT • Service Fee: Free of Charge</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
