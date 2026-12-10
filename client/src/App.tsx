import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminView } from './components/AdminView';
import { KioskView } from './components/KioskView';
import { PrintModal } from './components/PrintModal';
import { SideRail } from './components/SideRail';
import { StandbyView } from './components/StandbyView';
import {
  apiFetch,
  clearStoredAuth,
  createWorkshopSocket,
  getPreferredPrintFormat,
  getStoredAuth,
  setPreferredPrintFormat,
  setStoredAuth
} from './lib/api';
import type {
  CatalogItem,
  KioskUser,
  PrintFormat,
  RouteKey,
  ServerInfo,
  ToastItem,
  WorkshopRequest,
  WorkshopStats
} from './types';

const VIEW_META: Record<RouteKey, { title: string; subtitle: string }> = {
  kiosk: {
    title: 'Workshop Kiosk',
    subtitle: 'Pilih daftar tools & material, lalu cetak sendiri atau kirim request ke penjaga workshop.'
  },
  standby: {
    title: 'Layar Penjaga Standby',
    subtitle: 'Daftar shopping list yang dikirim dari kiosk depan pintu tampil otomatis secara real-time.'
  },
  admin: {
    title: 'Admin & Riwayat Workshop',
    subtitle: 'Kelola katalog tools & material, pantau riwayat transaksi, dan konfigurasi jaringan LAN.'
  }
};

function readRouteFromHash(): RouteKey {
  const raw = window.location.hash.replace('#', '').toLowerCase();
  if (raw === 'standby' || raw === 'admin' || raw === 'kiosk') return raw;
  return 'kiosk';
}

function playAlertTone() {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(660, now);
    gain1.gain.setValueAtTime(0.12, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.19);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now + 0.16);
    gain2.gain.setValueAtTime(0.14, now + 0.16);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.16);
    osc2.stop(now + 0.42);
  } catch {
    // Ignore audio context autoplay restriction
  }
}

export function App() {
  const [route, setRoute] = useState<RouteKey>(readRouteFromHash);
  const [authUser, setAuthUser] = useState<KioskUser | null>(() => getStoredAuth()?.user || null);
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [activeLoansCount, setActiveLoansCount] = useState(0);
  const [clockText, setClockText] = useState('--:--:--');
  const [preferredFormat, setFormatState] = useState<PrintFormat>(getPreferredPrintFormat);
  const [printRequest, setPrintRequest] = useState<WorkshopRequest | null>(null);
  const [printModalFormat, setPrintModalFormat] = useState<PrintFormat>(getPreferredPrintFormat);
  const [soundEnabled, setSoundEnabled] = useState(() => localStorage.getItem('pltgu_standby_sound') !== '0');
  const [standbyRefreshSignal, setStandbyRefreshSignal] = useState(0);
  const [loansRefreshSignal, setLoansRefreshSignal] = useState(0);
  const [adminRefreshSignal, setAdminRefreshSignal] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const routeRef = useRef(route);
  const soundRef = useRef(soundEnabled);
  routeRef.current = route;
  soundRef.current = soundEnabled;

  const showToast = useCallback((message: string, type: ToastItem['type'] = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const loadCatalog = useCallback(async () => {
    setCatalogError(null);
    try {
      const res = await apiFetch<{ items: CatalogItem[] }>('/api/items');
      setItems(res.items || []);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Gagal memuat katalog.');
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const syncStats = useCallback((s?: WorkshopStats) => {
    if (!s) return;
    setPendingCount((s.pending_total || 0) + (s.tools_menunggu_verifikasi || 0));
    setActiveLoansCount(s.tools_dipinjam || 0);
  }, []);

  const refreshStats = useCallback(async () => {
    try {
      const info = await apiFetch<ServerInfo>('/api/info');
      syncStats(info.stats);
    } catch {
      // Ignore background stats error
    }
  }, [syncStats]);

  useEffect(() => {
    loadCatalog();
    refreshStats();
    if (getStoredAuth()) {
      apiFetch<{ user: KioskUser }>('/api/auth/me')
        .then((res) => setAuthUser(res.user))
        .catch(() => {
          clearStoredAuth();
          setAuthUser(null);
        });
    }
  }, [loadCatalog, refreshStats]);

  const handleAuthLogin = useCallback((user: KioskUser, token: string) => {
    setStoredAuth(user, token);
    setAuthUser(user);
  }, []);

  const handleAuthLogout = useCallback(() => {
    clearStoredAuth();
    setAuthUser(null);
  }, []);

  useEffect(() => {
    const onHashChange = () => setRoute(readRouteFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const updateClock = () => {
      const formatted = new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      });
      setClockText(`${formatted} WIB`);
    };
    updateClock();
    const timer = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const socket = createWorkshopSocket();

    socket.on('catalog_updated', () => {
      loadCatalog();
      setAdminRefreshSignal((n) => n + 1);
    });

    socket.on('request_created', (payload: { request?: WorkshopRequest; stats?: WorkshopStats }) => {
      syncStats(payload?.stats);
      if (payload?.request?.mode === 'REQUEST') {
        if (routeRef.current === 'standby') {
          if (soundRef.current) playAlertTone();
          showToast(
            `Request baru masuk: ${payload.request.request_code} (${payload.request.requester_name})`,
            'success'
          );
        } else {
          showToast(`Request baru di Standby: ${payload.request.request_code}`, 'info');
        }
      }
      setStandbyRefreshSignal((n) => n + 1);
      setLoansRefreshSignal((n) => n + 1);
      setAdminRefreshSignal((n) => n + 1);
    });

    socket.on('request_updated', (payload: { stats?: WorkshopStats }) => {
      syncStats(payload?.stats);
      setStandbyRefreshSignal((n) => n + 1);
      setAdminRefreshSignal((n) => n + 1);
    });

    socket.on('loans_updated', (payload: { action?: string; loan?: { item_name?: string; requester_name?: string }; stats?: WorkshopStats }) => {
      syncStats(payload?.stats);
      if (payload?.action === 'self_return' && routeRef.current === 'standby') {
        if (soundRef.current) playAlertTone();
        showToast(
          `Pengembalian Kiosk: ${payload.loan?.item_name || 'Tools'} (${payload.loan?.requester_name || ''})`,
          'info'
        );
      }
      setLoansRefreshSignal((n) => n + 1);
      setStandbyRefreshSignal((n) => n + 1);
    });

    return () => {
      socket.disconnect();
    };
  }, [loadCatalog, showToast, syncStats]);

  function handleNavigate(nextRoute: RouteKey) {
    window.location.hash = `#${nextRoute}`;
    setRoute(nextRoute);
  }

  async function handleToggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      showToast('Mode layar penuh tidak didukung pada browser ini.', 'error');
    }
  }

  function handleOpenPrint(req: WorkshopRequest) {
    setPrintModalFormat(preferredFormat);
    setPrintRequest(req);
  }

  function handleChangePreferredFormat(fmt: PrintFormat) {
    const saved = setPreferredPrintFormat(fmt);
    setFormatState(saved);
  }

  function handleToggleSound() {
    const next = !soundEnabled;
    setSoundEnabled(next);
    localStorage.setItem('pltgu_standby_sound', next ? '1' : '0');
    if (next) playAlertTone();
  }

  const meta = VIEW_META[route];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <div className="no-print flex min-h-screen flex-col gap-5 p-3 pb-24 md:flex-row md:p-[18px]">
        <SideRail
          activeRoute={route}
          pendingCount={pendingCount}
          onNavigate={handleNavigate}
          onToggleFullscreen={handleToggleFullscreen}
        />

        <div className="flex min-w-0 flex-1 flex-col gap-[18px]">
          <header className="flex flex-col items-start justify-between gap-4 px-1 pt-1 sm:flex-row sm:items-center">
            <div>
              <h1 className="m-0 text-[28px] leading-tight font-bold tracking-[-0.02em]">{meta.title}</h1>
              <p className="mt-1 mb-0 text-sm text-ink-muted">{meta.subtitle}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="tabular-nums inline-flex h-[42px] items-center rounded-xl border border-line bg-white px-3.5 text-[13px] font-semibold shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
                {clockText}
              </div>
            </div>
          </header>

          <main className="flex-1">
            {route === 'kiosk' && (
              <KioskView
                items={items}
                loading={catalogLoading}
                error={catalogError}
                preferredFormat={preferredFormat}
                loansRefreshSignal={loansRefreshSignal}
                activeLoansCount={activeLoansCount}
                currentUser={authUser}
                onAuthLogin={handleAuthLogin}
                onAuthLogout={handleAuthLogout}
                onReloadCatalog={loadCatalog}
                onOpenPrint={handleOpenPrint}
                onStatsUpdated={syncStats}
                showToast={showToast}
              />
            )}

            {route === 'standby' && (
              <StandbyView
                refreshSignal={standbyRefreshSignal}
                loansRefreshSignal={loansRefreshSignal}
                soundEnabled={soundEnabled}
                onToggleSound={handleToggleSound}
                onOpenPrint={handleOpenPrint}
                onStatsUpdated={syncStats}
                onCatalogChanged={loadCatalog}
                showToast={showToast}
              />
            )}

            {route === 'admin' && (
              <AdminView
                refreshSignal={adminRefreshSignal}
                preferredFormat={preferredFormat}
                currentUser={authUser}
                onAuthLogin={handleAuthLogin}
                onAuthLogout={handleAuthLogout}
                onGoKiosk={() => handleNavigate('kiosk')}
                onChangePreferredFormat={handleChangePreferredFormat}
                onOpenPrint={handleOpenPrint}
                onCatalogMutated={loadCatalog}
                showToast={showToast}
              />
            )}
          </main>
        </div>
      </div>

      <PrintModal
        request={printRequest}
        format={printModalFormat}
        onChangeFormat={(fmt) => {
          setPrintModalFormat(fmt);
          handleChangePreferredFormat(fmt);
        }}
        onClose={() => setPrintRequest(null)}
      />

      {/* Toast Notifications */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="no-print fixed right-5 bottom-20 z-50 flex max-w-[360px] flex-col gap-2 md:bottom-5"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`rounded-xl px-4 py-3 text-[13px] font-semibold text-white shadow-[0_10px_24px_rgba(0,0,0,0.22)] ${
              toast.type === 'error'
                ? 'bg-[#A9332F]'
                : toast.type === 'success'
                  ? 'bg-[#1F7A44]'
                  : 'bg-ink'
            }`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  );
}
export default App;
