import type { RouteKey } from '../types';

interface SideRailProps {
  activeRoute: RouteKey;
  pendingCount: number;
  onNavigate: (route: RouteKey) => void;
  onToggleFullscreen: () => void;
}

export function SideRail({ activeRoute, pendingCount, onNavigate, onToggleFullscreen }: SideRailProps) {
  const navItems: Array<{ key: RouteKey; label: string; title: string }> = [
    { key: 'kiosk', label: 'Kiosk', title: 'Layar Kiosk Depan Pintu' },
    { key: 'standby', label: 'Standby', title: 'Layar Penjaga Standby Workshop' },
    { key: 'admin', label: 'Admin', title: 'Admin Katalog & Riwayat' }
  ];

  function renderIcon(key: RouteKey) {
    if (key === 'kiosk') {
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="3" y="4" width="18" height="12" rx="2.5" stroke="currentColor" strokeWidth="2" />
          <path d="M8 20H16M12 16V20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    }
    if (key === 'standby') {
      return (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M4 7.5L12 3L20 7.5V16.5L12 21L4 16.5V7.5Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M4 7.5L12 12M12 12L20 7.5M12 12V21"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      );
    }
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4 6H20M4 12H20M4 18H13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="17.5" cy="18" r="2.5" stroke="currentColor" strokeWidth="2" />
      </svg>
    );
  }

  return (
    <aside
      aria-label="Navigasi Layar Workshop"
      className="no-print fixed bottom-3 left-3 right-3 z-40 flex h-[68px] flex-row items-center justify-between rounded-[22px] bg-rail px-3.5 py-2 text-white shadow-[0_12px_32px_rgba(34,32,38,0.14)] md:sticky md:top-[18px] md:bottom-auto md:left-auto md:right-auto md:h-[calc(100vh-36px)] md:w-[78px] md:flex-col md:px-3 md:py-[18px]"
    >
      <div className="hidden h-12 w-12 place-items-center text-white md:grid" title="Workshop PLTGU Cilegon">
        <svg width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
          <path
            d="M14 3V25M3 14H25M6.2 6.2L21.8 21.8M21.8 6.2L6.2 21.8"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>
      </div>

      <nav className="flex w-full flex-row items-center justify-around gap-2 md:flex-col md:gap-3.5">
        {navItems.map((item) => {
          const isActive = activeRoute === item.key;
          return (
            <a
              key={item.key}
              href={`#${item.key}`}
              title={item.title}
              aria-label={item.title}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(item.key);
              }}
              className={`relative inline-flex h-[50px] min-w-[78px] items-center justify-center gap-1.5 rounded-[14px] px-3 no-underline transition-colors md:grid md:w-[50px] md:min-w-0 md:place-items-center md:px-0 ${
                isActive
                  ? 'bg-white text-ink shadow-[0_6px_16px_rgba(0,0,0,0.25)]'
                  : 'bg-rail-item text-[#D0CED9] hover:bg-[#3F3B47] hover:text-white'
              }`}
            >
              {renderIcon(item.key)}
              <span className="text-xs font-semibold md:sr-only">{item.label}</span>
              {item.key === 'standby' && pendingCount > 0 && (
                <span className="tabular-nums absolute -top-1.5 -right-1.5 inline-flex h-[22px] min-w-[22px] items-center justify-center rounded-full border-2 border-rail bg-accent px-1.5 text-[11px] font-bold text-white">
                  {pendingCount}
                </span>
              )}
            </a>
          );
        })}
      </nav>

      <div className="hidden flex-col gap-2.5 md:flex">
        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label="Mode Layar Penuh"
          title="Mode Layar Penuh"
          className="grid h-[46px] w-[46px] place-items-center rounded-[14px] border border-[#36333D] bg-transparent text-[#D0CED9] transition-colors hover:bg-rail-item hover:text-white"
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M4 9V5H8M16 5H20V9M20 15V19H16M8 19H4V15"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
    </aside>
  );
}
