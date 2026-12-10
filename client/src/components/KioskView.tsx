import { useMemo, useRef, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { CatalogItem, ItemType, KioskUser, RequestMode, WorkshopRequest, WorkshopStats } from '../types';
import { ItemDetailModal } from './ItemDetailModal';
import { KioskLoginModal } from './KioskLoginModal';
import { SelfReturnPanel } from './SelfReturnPanel';

const KIOSK_USER_STORAGE_KEY = 'pltgu_kiosk_user';

function loadStoredUser(): KioskUser | null {
  try {
    const raw = sessionStorage.getItem(KIOSK_USER_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as KioskUser) : null;
  } catch {
    return null;
  }
}

const DEPARTMENTS = [
  'Pemeliharaan Mekanik',
  'Pemeliharaan Listrik',
  'Pemeliharaan Kontrol & Instrumen',
  'Operasi Unit',
  'K3L & Lingkungan',
  'Engineering & Reliability',
  'Mitra / Kontraktor'
];

interface KioskViewProps {
  items: CatalogItem[];
  loading: boolean;
  error: string | null;
  preferredFormat: 'THERMAL_80' | 'A4';
  loansRefreshSignal: number;
  activeLoansCount: number;
  onReloadCatalog: () => Promise<void>;
  onOpenPrint: (req: WorkshopRequest) => void;
  onStatsUpdated: (stats: WorkshopStats) => void;
  showToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

type ReturnPreset = 'TODAY_17' | 'TOMORROW_17' | 'THREE_DAYS' | 'CUSTOM';

function computePresetIso(preset: ReturnPreset, customLocalValue: string): string {
  const now = new Date();
  if (preset === 'CUSTOM' && customLocalValue) {
    const parsed = new Date(customLocalValue);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  const target = new Date(now);
  if (preset === 'TODAY_17') {
    target.setHours(17, 0, 0, 0);
    if (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1);
    }
  } else if (preset === 'TOMORROW_17') {
    target.setDate(target.getDate() + 1);
    target.setHours(17, 0, 0, 0);
  } else {
    target.setDate(target.getDate() + 3);
    target.setHours(17, 0, 0, 0);
  }
  return target.toISOString();
}

export function KioskView({
  items,
  loading,
  error,
  preferredFormat,
  loansRefreshSignal,
  activeLoansCount,
  onReloadCatalog,
  onOpenPrint,
  onStatsUpdated,
  showToast
}: KioskViewProps) {
  const [kioskUser, setKioskUser] = useState<KioskUser | null>(loadStoredUser);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [kioskScreen, setKioskScreen] = useState<'HOME' | 'SHOPPING' | 'RETURN'>('HOME');
  const [typeFilter, setTypeFilter] = useState<'ALL' | ItemType>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [cart, setCart] = useState<Record<number, number>>({});
  const [requesterName, setRequesterName] = useState(() => loadStoredUser()?.name || '');
  const [department, setDepartment] = useState(() => loadStoredUser()?.department || DEPARTMENTS[0]);
  const [workOrder, setWorkOrder] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sentRequest, setSentRequest] = useState<WorkshopRequest | null>(null);
  const [detailItem, setDetailItem] = useState<CatalogItem | null>(null);
  const [returnPreset, setReturnPreset] = useState<ReturnPreset>('TODAY_17');
  const [customReturnDate, setCustomReturnDate] = useState('');
  const nameInputRef = useRef<HTMLInputElement>(null);

  function openShoppingWithGate() {
    if (!kioskUser) {
      setLoginModalOpen(true);
      return;
    }
    setRequesterName(kioskUser.name);
    setDepartment(kioskUser.department || DEPARTMENTS[0]);
    setKioskScreen('SHOPPING');
  }

  function handleLoginSuccess(user: KioskUser) {
    setKioskUser(user);
    try {
      sessionStorage.setItem(KIOSK_USER_STORAGE_KEY, JSON.stringify(user));
    } catch {
      // Ignore storage error
    }
    setRequesterName(user.name);
    setDepartment(user.department || DEPARTMENTS[0]);
    setLoginModalOpen(false);
    setKioskScreen('SHOPPING');
    showToast(`Login berhasil. Selamat datang, ${user.name}.`, 'success');
  }

  function handleLogout() {
    setKioskUser(null);
    try {
      sessionStorage.removeItem(KIOSK_USER_STORAGE_KEY);
    } catch {
      // Ignore storage error
    }
    setCart({});
    setRequesterName('');
    setWorkOrder('');
    setNotes('');
    setSentRequest(null);
    setKioskScreen('HOME');
    showToast('Anda telah keluar dari sesi Kiosk.', 'info');
  }

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((it) => {
      if (typeFilter === 'ALL' || it.type === typeFilter) {
        set.add(it.category);
      }
    });
    return ['ALL', ...Array.from(set).sort()];
  }, [items, typeFilter]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== 'ALL' && item.type !== typeFilter) return false;
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (q) {
        const match =
          item.name.toLowerCase().includes(q) ||
          item.code.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.rack_location.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [items, typeFilter, categoryFilter, searchQuery]);

  const cartLines = useMemo(() => {
    return Object.entries(cart)
      .map(([idStr, qty]) => {
        const item = items.find((i) => i.id === Number(idStr));
        if (!item || qty <= 0 || item.stock <= 0) return null;
        return { item, qty: Math.min(qty, item.stock) };
      })
      .filter((x): x is { item: CatalogItem; qty: number } => x !== null);
  }, [cart, items]);

  const totalQty = cartLines.reduce((sum, l) => sum + l.qty, 0);
  const toolsQty = cartLines.filter((l) => l.item.type === 'TOOLS').reduce((sum, l) => sum + l.qty, 0);
  const materialQty = cartLines.filter((l) => l.item.type === 'MATERIAL').reduce((sum, l) => sum + l.qty, 0);
  const toolsPct = totalQty > 0 ? Math.round((toolsQty / totalQty) * 100) : 50;
  const matPct = totalQty > 0 ? 100 - toolsPct : 50;

  function adjustQty(item: CatalogItem, delta: number) {
    setCart((prev) => {
      const current = prev[item.id] || 0;
      const next = Math.max(0, Math.min(item.stock, current + delta));
      const copy = { ...prev };
      if (next === 0) {
        delete copy[item.id];
      } else {
        copy[item.id] = next;
      }
      return copy;
    });
  }

  function handleDetailConfirm(mainItem: CatalogItem, mainQty: number, extraItems: CatalogItem[]) {
    setCart((prev) => {
      const next = { ...prev };
      next[mainItem.id] = Math.max(1, Math.min(mainItem.stock, mainQty));
      for (const extra of extraItems) {
        const currentExtra = next[extra.id] || 0;
        next[extra.id] = Math.min(extra.stock, currentExtra + 1);
      }
      return next;
    });
    const extraSuffix = extraItems.length > 0 ? ` + ${extraItems.length} item tambahan` : '';
    showToast(`${mainItem.name} (${mainQty} ${mainItem.unit})${extraSuffix} ditambahkan ke Shopping List.`, 'success');
  }

  async function submitShoppingList(mode: RequestMode) {
    if (cartLines.length === 0) {
      showToast('Pilih minimal 1 tools atau material terlebih dahulu.', 'error');
      return;
    }
    if (!requesterName.trim()) {
      showToast('Isi nama pemohon sebelum melanjutkan.', 'error');
      nameInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ request: WorkshopRequest; stats: WorkshopStats }>('/api/requests', {
        method: 'POST',
        body: {
          mode,
          requester_name: requesterName.trim(),
          department,
          work_order: workOrder.trim(),
          notes: notes.trim(),
          print_format: preferredFormat,
          return_due_at: toolsQty > 0 ? computePresetIso(returnPreset, customReturnDate) : '',
          items: cartLines.map((l) => ({ item_id: l.item.id, qty: l.qty }))
        }
      });

      setCart({});
      setRequesterName(kioskUser?.name || '');
      setWorkOrder('');
      setNotes('');
      onStatsUpdated(res.stats);
      await onReloadCatalog();

      if (mode === 'SELF_PICKUP') {
        showToast(`Shopping list ${res.request.request_code} siap dicetak.`, 'success');
        onOpenPrint(res.request);
      } else {
        showToast(`Request ${res.request.request_code} dikirim ke layar penjaga workshop.`, 'success');
        setSentRequest(res.request);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengirim shopping list.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  if (kioskScreen === 'HOME') {
    const toolsCount = items.filter((i) => i.type === 'TOOLS').length;
    const matCount = items.filter((i) => i.type === 'MATERIAL').length;

    return (
      <div className="mx-auto flex min-h-[calc(100vh-140px)] max-w-[980px] flex-col justify-center gap-6 py-4">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Card 1: Shopping List */}
          <div className="flex min-h-[340px] flex-col justify-between gap-6 rounded-[26px] bg-ink p-7 text-white shadow-[0_16px_36px_rgba(34,32,38,0.14)]">
            <div>
              <div className="mb-5 flex items-center justify-between">
                <div className="grid h-14 w-14 place-items-center rounded-2xl bg-rail-item text-white">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M9 6H20M9 12H20M9 18H20M4 6H4.01M4 12H4.01M4 18H4.01"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
                <span className="tabular-nums rounded-full bg-white/12 px-3.5 py-1.5 text-xs font-semibold text-[#E5E3EE]">
                  {toolsCount} Tools · {matCount} Material
                </span>
              </div>

              <h2 className="m-0 text-[26px] leading-tight font-bold tracking-[-0.02em]">Shopping List</h2>
              <p className="mt-2.5 text-sm leading-relaxed text-[#C7C5D3]">
                Pilih daftar tools dan material yang dibutuhkan, lalu pilih Ambil Sendiri (cetak slip) atau Kirim Request ke penjaga workshop.
              </p>
            </div>

            <button
              type="button"
              onClick={openShoppingWithGate}
              className="min-h-[54px] w-full rounded-full bg-white px-6 text-[15px] font-bold text-ink transition-colors hover:bg-accent-soft"
            >
              {kioskUser ? `Lanjut Shopping List (${kioskUser.name})` : 'Mulai Shopping List'}
            </button>
          </div>

          {/* Card 2: Pengembalian */}
          <div className="flex min-h-[340px] flex-col justify-between gap-6 rounded-[26px] border border-line bg-white p-7 text-ink shadow-[0_6px_24px_rgba(34,32,38,0.05)]">
            <div>
              <div className="mb-5 flex items-center justify-between">
                <div className="grid h-14 w-14 place-items-center rounded-2xl bg-accent-soft text-ink">
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path
                      d="M9 14L4 9L9 4M4 9H15C18.3137 9 21 11.6863 21 15C21 18.3137 18.3137 21 15 21H11"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
                <span className="tabular-nums rounded-full bg-surface-muted px-3.5 py-1.5 text-xs font-semibold text-ink">
                  {activeLoansCount} Tools Dipinjam
                </span>
              </div>

              <h2 className="m-0 text-[26px] leading-tight font-bold tracking-[-0.02em]">Pengembalian</h2>
              <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
                Kembalikan tools yang sudah selesai digunakan, laporkan pengembalian mandiri, dan serahkan ke loket untuk verifikasi penjaga.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setKioskScreen('RETURN')}
              className="min-h-[54px] w-full rounded-full bg-ink px-6 text-[15px] font-bold text-white transition-colors hover:bg-[#35323C]"
            >
              Buka Pengembalian
            </button>
          </div>
        </div>

        <KioskLoginModal
          open={loginModalOpen}
          onClose={() => setLoginModalOpen(false)}
          onLoginSuccess={handleLoginSuccess}
        />
      </div>
    );
  }

  if (kioskScreen === 'RETURN') {
    return (
      <>
        <SelfReturnPanel
          refreshSignal={loansRefreshSignal}
          onBackHome={() => setKioskScreen('HOME')}
          onGoShopping={openShoppingWithGate}
          onStatsUpdated={onStatsUpdated}
          showToast={showToast}
        />
        <KioskLoginModal
          open={loginModalOpen}
          onClose={() => setLoginModalOpen(false)}
          onLoginSuccess={handleLoginSuccess}
        />
      </>
    );
  }

  const departmentOptions = DEPARTMENTS.includes(department)
    ? DEPARTMENTS
    : [department, ...DEPARTMENTS];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setKioskScreen('HOME')}
          className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M15 18L9 12L15 6"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Menu Awal</span>
        </button>

        {kioskUser && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-line bg-white px-3.5 text-sm">
              <span className="font-bold text-ink">{kioskUser.name}</span>
              <span className="tabular-nums text-xs text-ink-muted">({kioskUser.nip})</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="min-h-[46px] rounded-xl border border-[#F3C2BF] bg-[#FCECEA] px-3.5 text-sm font-semibold text-[#A9332F] hover:bg-[#F9D8D6]"
            >
              Keluar
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_390px]">
        {/* Left Catalog Panel */}
        <div className="rounded-[22px] border border-line bg-surface p-5 shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex gap-1 rounded-[14px] bg-surface-muted p-1" role="tablist" aria-label="Filter jenis barang">
              {(
                [
                  { key: 'ALL', label: `Semua (${items.length})` },
                  { key: 'TOOLS', label: `Tools (${items.filter((i) => i.type === 'TOOLS').length})` },
                  { key: 'MATERIAL', label: `Material (${items.filter((i) => i.type === 'MATERIAL').length})` }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={typeFilter === tab.key}
                  onClick={() => {
                    setTypeFilter(tab.key);
                    setCategoryFilter('ALL');
                  }}
                  className={`min-h-[44px] rounded-[10px] px-4 text-sm font-semibold transition-colors ${
                    typeFilter === tab.key
                      ? 'bg-white text-ink shadow-[0_2px_6px_rgba(34,32,38,0.08)]'
                      : 'bg-transparent text-ink-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative min-w-[220px] max-w-[340px] flex-1">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-muted"
              >
                <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
                <path d="M20 20L16.5 16.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, kode, atau rak..."
                aria-label="Cari barang workshop"
                className="h-[46px] w-full rounded-xl border border-line bg-surface-muted pr-3.5 pl-10 text-ink focus:border-accent focus:bg-white"
              />
            </div>
          </div>

          <div className="mb-4 flex flex-wrap gap-2" aria-label="Filter kategori">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-10 rounded-[10px] border px-3.5 text-[13px] font-semibold transition-colors ${
                  categoryFilter === cat
                    ? 'border-accent bg-accent-soft text-ink'
                    : 'border-line bg-white text-ink-muted hover:bg-surface-muted'
                }`}
              >
                {cat === 'ALL' ? 'Semua Kategori' : cat}
              </button>
            ))}
          </div>

          {loading && items.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 rounded-[22px] border border-dashed border-line bg-white px-6 py-10 text-center">
              <h3 className="m-0 text-[17px] font-bold">Memuat katalog Tools & Material...</h3>
              <p className="m-0 max-w-[440px] text-sm text-ink-muted">
                Mengambil data stok terbaru dari server lokal workshop.
              </p>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-3 rounded-[22px] border border-dashed border-line bg-white px-6 py-10 text-center">
              <h3 className="m-0 text-[17px] font-bold">Gagal memuat katalog</h3>
              <p className="m-0 max-w-[440px] text-sm text-ink-muted">{error}</p>
              <button
                type="button"
                onClick={onReloadCatalog}
                className="min-h-[46px] rounded-xl bg-ink px-[18px] text-sm font-semibold text-white hover:bg-[#35323C]"
              >
                Muat Ulang Katalog
              </button>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-[22px] border border-dashed border-line bg-white px-6 py-10 text-center">
              <h3 className="m-0 text-[17px] font-bold">Barang tidak ditemukan</h3>
              <p className="m-0 max-w-[440px] text-sm text-ink-muted">
                Tidak ada tools atau material yang cocok dengan pencarian atau filter kategori saat ini.
              </p>
              <button
                type="button"
                onClick={() => {
                  setTypeFilter('ALL');
                  setCategoryFilter('ALL');
                  setSearchQuery('');
                }}
                className="min-h-[46px] rounded-xl border border-line bg-white px-[18px] text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                Reset Pencarian & Filter
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(235px,1fr))] gap-3.5">
              {filteredItems.map((item) => {
                const qty = cart[item.id] || 0;
                const outOfStock = item.stock <= 0;
                const lowStock = item.stock > 0 && item.stock <= item.min_stock;

                return (
                  <article
                    key={item.id}
                    className={`flex flex-col justify-between gap-3 rounded-[18px] border-[1.5px] p-4 transition-colors ${
                      qty > 0 ? 'border-accent bg-[#FAF9FE]' : 'border-line bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setDetailItem(item)}
                      aria-label={`Lihat detail ${item.name}`}
                      className="group w-full rounded-xl text-left transition-opacity hover:opacity-90"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center rounded-lg px-2.5 py-1 text-[11px] font-bold tracking-wide ${
                            item.type === 'TOOLS'
                              ? 'bg-accent-soft text-ink'
                              : 'border border-[#ECD6C2] bg-warm-tint text-[#6B4423]'
                          }`}
                        >
                          {item.type}
                        </span>
                        <span className="tabular-nums text-xs font-semibold text-ink-muted">{item.rack_location}</span>
                      </div>

                      <p className="tabular-nums mt-2.5 mb-1 text-xs font-semibold text-ink-muted">
                        {item.code} | {item.category}
                      </p>
                      <h3 className="m-0 mb-1.5 text-[15px] leading-snug font-bold group-hover:text-accent">
                        {item.name}
                      </h3>
                      <p className="m-0 line-clamp-2 text-[13px] text-ink-muted">
                        {item.description || 'Tersedia di rak workshop'}
                      </p>
                    </button>

                    <div className="flex items-center justify-between gap-2 border-t border-line pt-2.5">
                      <span
                        className={`tabular-nums text-[13px] font-semibold ${
                          outOfStock ? 'text-[#D9534F]' : lowStock ? 'text-[#D9822B]' : 'text-ink-muted'
                        }`}
                      >
                        {outOfStock ? 'Stok habis' : `Stok: ${item.stock} ${item.unit}`}
                      </span>

                      <div className="inline-flex items-center gap-1.5">
                        {qty === 0 ? (
                          <button
                            type="button"
                            disabled={outOfStock}
                            onClick={() => adjustQty(item, 1)}
                            className="grid h-11 place-items-center rounded-[10px] border border-ink bg-ink px-3.5 text-[13px] font-semibold text-white transition-colors hover:border-accent hover:bg-accent disabled:opacity-45"
                          >
                            + Pilih
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              aria-label={`Kurangi ${item.name}`}
                              onClick={() => adjustQty(item, -1)}
                              className="grid h-11 w-11 place-items-center rounded-[10px] border border-line bg-surface-muted text-lg font-bold text-ink hover:border-accent hover:bg-accent-soft"
                            >
                              -
                            </button>
                            <span className="tabular-nums min-w-7 text-center font-bold">{qty}</span>
                            <button
                              type="button"
                              disabled={qty >= item.stock}
                              aria-label={`Tambah ${item.name}`}
                              onClick={() => adjustQty(item, 1)}
                              className="grid h-11 w-11 place-items-center rounded-[10px] border border-line bg-surface-muted text-lg font-bold text-ink hover:border-accent hover:bg-accent-soft disabled:opacity-45"
                            >
                              +
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Right High-Contrast Dark Shopping List Panel */}
        <aside
          aria-label="Shopping List Terpilih"
          className="flex flex-col gap-4 rounded-[22px] bg-ink p-[22px] text-white shadow-[0_12px_32px_rgba(34,32,38,0.12)] xl:sticky xl:top-[18px]"
        >
          <div className="flex items-start justify-between gap-2.5">
            <div>
              <h2 className="m-0 text-lg font-bold">Shopping List</h2>
              <p className="tabular-nums mt-0.5 text-[13px] text-[#B4B1C0]">
                {cartLines.length} jenis barang ({totalQty} total unit)
              </p>
            </div>
            <button
              type="button"
              disabled={cartLines.length === 0}
              onClick={() => setCart({})}
              className="min-h-[38px] rounded-lg border border-[#36333D] bg-transparent px-2.5 text-xs font-semibold text-[#D0CED9] hover:bg-rail-item hover:text-white disabled:opacity-45"
            >
              Kosongkan
            </button>
          </div>

          {/* Diagonal Hatched Split Meter */}
          <div>
            <div
              className="flex h-11 overflow-hidden rounded-xl border border-[#36333D] bg-[#2C2932]"
              aria-label="Proporsi Tools dan Material"
            >
              <div
                className="hatched-bar flex items-center overflow-hidden px-3 text-xs font-bold whitespace-nowrap text-white transition-all duration-200"
                style={{ width: `${toolsPct}%` }}
              >
                {totalQty > 0 ? `${toolsPct}%` : 'Tools'}
              </div>
              <div
                className="flex items-center justify-end overflow-hidden bg-white px-3 text-xs font-bold whitespace-nowrap text-ink transition-all duration-200"
                style={{ width: `${matPct}%` }}
              >
                {totalQty > 0 ? `${matPct}%` : 'Material'}
              </div>
            </div>
            <div className="mt-1.5 flex justify-between text-xs text-[#C7C5D3]">
              <span>
                Tools: <strong className="tabular-nums">{toolsQty}</strong>
              </span>
              <span>
                Material: <strong className="tabular-nums">{materialQty}</strong>
              </span>
            </div>
          </div>

          {/* Cart Items */}
          <div className="flex max-h-[250px] flex-col gap-2 overflow-y-auto pr-1">
            {cartLines.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#484452] px-3 py-5 text-center text-[13px] text-[#B4B1C0]">
                Belum ada barang dipilih. Ketuk "+ Pilih" pada daftar di sebelah kiri.
              </div>
            ) : (
              cartLines.map(({ item, qty }) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-[#36333D] bg-[#2C2A31] px-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-semibold text-white">{item.name}</div>
                    <div className="mt-0.5 text-[11px] text-[#B4B1C0]">
                      {item.code} | {item.rack_location} | {qty} {item.unit}
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Kurangi ${item.name}`}
                      onClick={() => adjustQty(item, -1)}
                      className="h-[34px] w-[34px] rounded-lg border border-[#484452] bg-[#36333D] font-bold text-white hover:border-accent hover:bg-accent"
                    >
                      -
                    </button>
                    <button
                      type="button"
                      disabled={qty >= item.stock}
                      aria-label={`Tambah ${item.name}`}
                      onClick={() => adjustQty(item, 1)}
                      className="h-[34px] w-[34px] rounded-lg border border-[#484452] bg-[#36333D] font-bold text-white hover:border-accent hover:bg-accent disabled:opacity-45"
                    >
                      +
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Requester Form */}
          <form
            className="flex flex-col gap-2.5 border-t border-[#36333D] pt-3"
            onSubmit={(e) => e.preventDefault()}
            noValidate
          >
            <div>
              <label htmlFor="kiosk-name" className="mb-1 block text-xs font-semibold text-[#D8D6E2]">
                Nama Pemohon *
              </label>
              <input
                ref={nameInputRef}
                id="kiosk-name"
                type="text"
                required
                value={requesterName}
                onChange={(e) => setRequesterName(e.target.value)}
                placeholder="Nama Anda"
                className="min-h-[44px] w-full rounded-[10px] border border-[#45414F] bg-[#2D2B33] px-3 py-2 text-sm text-white placeholder:text-[#918E9E] focus:border-accent-soft"
              />
            </div>

            <div>
              <label htmlFor="kiosk-dept" className="mb-1 block text-xs font-semibold text-[#D8D6E2]">
                Bidang / Tim *
              </label>
              <select
                id="kiosk-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="min-h-[44px] w-full rounded-[10px] border border-[#45414F] bg-[#2D2B33] px-3 py-2 text-sm text-white focus:border-accent-soft"
              >
                {departmentOptions.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div>
                <label htmlFor="kiosk-wo" className="mb-1 block text-xs font-semibold text-[#D8D6E2]">
                  No. WO (Opsional)
                </label>
                <input
                  id="kiosk-wo"
                  type="text"
                  value={workOrder}
                  onChange={(e) => setWorkOrder(e.target.value)}
                  placeholder="WO-2026-..."
                  className="min-h-[44px] w-full rounded-[10px] border border-[#45414F] bg-[#2D2B33] px-3 py-2 text-sm text-white placeholder:text-[#918E9E] focus:border-accent-soft"
                />
              </div>
              <div>
                <label htmlFor="kiosk-notes" className="mb-1 block text-xs font-semibold text-[#D8D6E2]">
                  Catatan (Opsional)
                </label>
                <input
                  id="kiosk-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Keterangan singkat"
                  className="min-h-[44px] w-full rounded-[10px] border border-[#45414F] bg-[#2D2B33] px-3 py-2 text-sm text-white placeholder:text-[#918E9E] focus:border-accent-soft"
                />
              </div>
            </div>

            {toolsQty > 0 && (
              <div className="rounded-xl border border-[#45414F] bg-[#2B2832] p-2.5">
                <div className="mb-1.5 text-xs font-semibold text-[#D8D6E2]">
                  Estimasi Kembali Tools (Wajib Kembali)
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {(
                    [
                      { key: 'TODAY_17', label: 'Hari Ini 17:00' },
                      { key: 'TOMORROW_17', label: 'Besok 17:00' },
                      { key: 'THREE_DAYS', label: '3 Hari' },
                      { key: 'CUSTOM', label: 'Pilih Tgl' }
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setReturnPreset(opt.key)}
                      className={`min-h-9 rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                        returnPreset === opt.key
                          ? 'bg-accent text-white'
                          : 'bg-[#36333D] text-[#D0CED9] hover:bg-[#464250]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {returnPreset === 'CUSTOM' && (
                  <input
                    type="datetime-local"
                    value={customReturnDate}
                    onChange={(e) => setCustomReturnDate(e.target.value)}
                    aria-label="Pilih tanggal dan jam pengembalian tools"
                    className="mt-2 min-h-10 w-full rounded-lg border border-[#45414F] bg-[#222026] px-2.5 text-xs text-white"
                  />
                )}
              </div>
            )}

            <div className="mt-1.5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled
                title="Fitur Ambil Sendiri sementara dinonaktifkan"
                aria-disabled="true"
                className="flex min-h-[52px] flex-col items-center justify-center rounded-xl border border-white/40 bg-white/60 px-3 py-2 text-[13px] leading-tight font-bold text-ink opacity-45"
              >
                <span>Ambil Sendiri</span>
                <small className="text-[11px] font-medium opacity-85">Sementara Nonaktif</small>
              </button>

              <button
                type="button"
                disabled={submitting || cartLines.length === 0}
                onClick={() => submitShoppingList('REQUEST')}
                className="flex min-h-[52px] flex-col items-center justify-center rounded-xl bg-accent px-3 py-2 text-[13px] leading-tight font-bold text-white transition-colors hover:bg-accent-hover disabled:opacity-45"
              >
                <span>Kirim Request</span>
                <small className="text-[11px] font-medium opacity-90">Tampil di Layar Dalam</small>
              </button>
            </div>
          </form>
        </aside>
      </div>

      {/* Request Sent Confirmation Modal */}
      {sentRequest && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-sent-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSentRequest(null);
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#18161D]/55 p-5"
        >
          <div className="flex w-full max-w-[480px] flex-col gap-4 rounded-[22px] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="modal-sent-title" className="m-0 text-xl font-bold text-ink">
                  Request Berhasil Dikirim
                </h2>
                <p className="mt-1 text-[13px] text-ink-muted">
                  Data pesanan langsung tampil di layar penjaga standby workshop.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSentRequest(null)}
                aria-label="Tutup konfirmasi"
                className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[10px] border border-line bg-white text-ink hover:bg-surface-muted"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div className="flex flex-col gap-2 rounded-xl border border-line bg-canvas p-4 text-sm">
              <div>
                <strong>Kode Request:</strong> <span className="tabular-nums">{sentRequest.request_code}</span>
              </div>
              <div>
                <strong>Pemohon:</strong> {sentRequest.requester_name} ({sentRequest.department})
              </div>
              {sentRequest.work_order && (
                <div>
                  <strong>No. WO:</strong> {sentRequest.work_order}
                </div>
              )}
              <div>
                <strong>Total Barang:</strong> {sentRequest.items.length} jenis barang
              </div>
              <div className="mt-1 text-[13px] text-ink-muted">
                Penjaga standby di dalam workshop telah menerima daftar ini dan akan menyiapkan barang Anda.
              </div>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  const target = sentRequest;
                  setSentRequest(null);
                  onOpenPrint(target);
                }}
                className="min-h-[46px] rounded-xl border border-line bg-white px-[18px] text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                Cetak Salinan Slip
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="min-h-[46px] rounded-xl border border-[#F3C2BF] bg-[#FCECEA] px-[18px] text-sm font-semibold text-[#A9332F] hover:bg-[#F9D8D6]"
              >
                Selesai & Keluar
              </button>
              <button
                type="button"
                onClick={() => setSentRequest(null)}
                className="min-h-[46px] rounded-xl bg-ink px-[18px] text-sm font-semibold text-white hover:bg-[#35323C]"
              >
                Buat Request Baru
              </button>
            </div>
          </div>
        </div>
      )}
      <ItemDetailModal
        item={detailItem}
        allItems={items}
        initialQty={detailItem ? cart[detailItem.id] || 1 : 1}
        onClose={() => setDetailItem(null)}
        onConfirmAdd={handleDetailConfirm}
      />
    </>
  );
}
