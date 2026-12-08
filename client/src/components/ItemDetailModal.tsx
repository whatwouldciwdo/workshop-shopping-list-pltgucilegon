import { useEffect, useMemo, useState } from 'react';
import type { CatalogItem } from '../types';

interface ItemDetailModalProps {
  item: CatalogItem | null;
  allItems: CatalogItem[];
  initialQty: number;
  onClose: () => void;
  onConfirmAdd: (mainItem: CatalogItem, mainQty: number, extraItems: CatalogItem[]) => void;
}

function ItemGlyph({ type }: { type: CatalogItem['type'] }) {
  if (type === 'TOOLS') {
    return (
      <svg width="72" height="72" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-accent-soft">
        <path
          d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="72" height="72" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="text-[#E5C5B2]">
      <path
        d="M12 2L3 7L12 12L21 7L12 2Z"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path
        d="M3 12L12 17L21 12M3 17L12 22L21 17"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ItemDetailModal({
  item,
  allItems,
  initialQty,
  onClose,
  onConfirmAdd
}: ItemDetailModalProps) {
  const [slideIndex, setSlideIndex] = useState<0 | 1 | 2>(0);
  const [qty, setQty] = useState(1);
  const [selectedExtraIds, setSelectedExtraIds] = useState<number[]>([]);
  const [suggestionPage, setSuggestionPage] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    if (!item) return;
    setSlideIndex(0);
    setQty(item.stock > 0 ? Math.max(1, Math.min(item.stock, initialQty || 1)) : 0);
    setSelectedExtraIds([]);
    setSuggestionPage(0);
    setImgFailed(false);
  }, [item, initialQty]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  const companionPool = useMemo(() => {
    if (!item) return [];
    const oppositeType = item.type === 'TOOLS' ? 'MATERIAL' : 'TOOLS';
    const preferred = allItems.filter((x) => x.id !== item.id && x.stock > 0 && x.type === oppositeType);
    const sameType = allItems.filter((x) => x.id !== item.id && x.stock > 0 && x.type === item.type);
    return [...preferred, ...sameType];
  }, [item, allItems]);

  const visibleCompanions = useMemo(() => {
    if (companionPool.length === 0) return [];
    const pageSize = 4;
    const totalPages = Math.max(1, Math.ceil(companionPool.length / pageSize));
    const safePage = suggestionPage % totalPages;
    return companionPool.slice(safePage * pageSize, safePage * pageSize + pageSize);
  }, [companionPool, suggestionPage]);

  if (!item) return null;

  const words = item.name.trim().split(/\s+/);
  const lastWord = words.length > 1 ? words.pop() : '';
  const leadingTitle = words.join(' ');
  const outOfStock = item.stock <= 0;
  const hasPhoto = Boolean(item.image_url && item.image_url.trim()) && !imgFailed;

  function toggleExtra(id: number) {
    setSelectedExtraIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function handleSubmit() {
    if (!item || outOfStock || qty <= 0) return;
    const extras = companionPool.filter((c) => selectedExtraIds.includes(c.id));
    onConfirmAdd(item, qty, extras);
    onClose();
  }

  const totalSelectedCount = (qty > 0 ? 1 : 0) + selectedExtraIds.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#18161D]/55 p-4 md:p-6"
    >
      <div className="relative max-h-[92vh] w-full max-w-[920px] overflow-y-auto rounded-[28px] bg-white p-5 shadow-2xl md:p-8">
        <div className="grid grid-cols-1 items-stretch gap-7 md:grid-cols-[44%_minmax(0,1fr)]">
          {/* Left Column: Tall Visual Card with Layered Depth + 3 Slide Bars */}
          <div className="flex flex-col">
            <div className="relative flex-1 px-2.5">
              {/* Layered back cards matching reference */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-4 right-0 left-0 rounded-[24px] bg-surface-muted"
              />

              {/* Main Visual Slide Card */}
              <div className="relative flex min-h-[340px] flex-col justify-between overflow-hidden rounded-[24px] bg-ink text-white shadow-[0_12px_32px_rgba(34,32,38,0.16)] md:min-h-[430px]">
                {slideIndex === 0 && (
                  <>
                    {hasPhoto ? (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        onError={() => setImgFailed(true)}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 bg-[radial-gradient(circle_at_25%_20%,rgba(135,127,193,0.42),transparent_58%),linear-gradient(160deg,#2A2731_0%,#1D1B22_100%)]"
                      />
                    )}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#16141A]/90 via-[#16141A]/25 to-transparent"
                    />

                    <div className="relative z-10 flex items-center justify-between p-5">
                      <span
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold tracking-wide ${
                          item.type === 'TOOLS' ? 'bg-accent-soft text-ink' : 'bg-warm-tint text-[#6B4423]'
                        }`}
                      >
                        {item.type}
                      </span>
                      <span className="tabular-nums rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold backdrop-blur-xs">
                        {item.code}
                      </span>
                    </div>

                    {!hasPhoto && (
                      <div className="relative z-10 flex flex-1 items-center justify-center">
                        <div className="grid h-28 w-28 place-items-center rounded-3xl border border-white/15 bg-white/5">
                          <ItemGlyph type={item.type} />
                        </div>
                      </div>
                    )}

                    <div className="relative z-10 p-5">
                      <div className="text-[22px] leading-tight font-bold tracking-tight">{item.name}</div>
                      <div className="tabular-nums mt-2 text-sm font-medium text-white/85">
                        {item.rack_location} · {outOfStock ? 'Stok habis' : `${item.stock} ${item.unit} tersedia`}
                      </div>
                    </div>
                  </>
                )}

                {slideIndex === 1 && (
                  <div className="flex flex-1 flex-col justify-between bg-[linear-gradient(160deg,#27242E_0%,#1B1920_100%)] p-6">
                    <div>
                      <div className="text-xs font-semibold tracking-wider text-accent-soft uppercase">
                        Spesifikasi & Stok
                      </div>
                      <h3 className="mt-1 text-xl font-bold">{item.name}</h3>
                    </div>

                    <dl className="my-4 grid grid-cols-2 gap-3 text-sm">
                      <div className="rounded-xl bg-white/8 p-3">
                        <dt className="text-xs text-[#B4B1C0]">Kode Barang</dt>
                        <dd className="tabular-nums mt-0.5 font-bold">{item.code}</dd>
                      </div>
                      <div className="rounded-xl bg-white/8 p-3">
                        <dt className="text-xs text-[#B4B1C0]">Lokasi Rak</dt>
                        <dd className="tabular-nums mt-0.5 font-bold">{item.rack_location}</dd>
                      </div>
                      <div className="rounded-xl bg-white/8 p-3">
                        <dt className="text-xs text-[#B4B1C0]">Stok Saat Ini</dt>
                        <dd className="tabular-nums mt-0.5 font-bold">
                          {item.stock} {item.unit}
                        </dd>
                      </div>
                      <div className="rounded-xl bg-white/8 p-3">
                        <dt className="text-xs text-[#B4B1C0]">Stok Minimum</dt>
                        <dd className="tabular-nums mt-0.5 font-bold">
                          {item.min_stock} {item.unit}
                        </dd>
                      </div>
                    </dl>

                    <div className="text-xs text-[#C7C5D3]">Kategori: {item.category}</div>
                  </div>
                )}

                {slideIndex === 2 && (
                  <div className="flex flex-1 flex-col justify-between bg-[linear-gradient(155deg,#2B2834_0%,#1D1B22_100%)] p-6">
                    <div>
                      <div className="text-xs font-semibold tracking-wider text-[#E5C5B2] uppercase">
                        Panduan Pengambilan
                      </div>
                      <div className="tabular-nums mt-3 inline-block rounded-2xl bg-white px-4 py-2 text-2xl font-bold text-ink">
                        {item.rack_location}
                      </div>
                    </div>

                    <div className="space-y-3 text-sm text-[#DFDDE8]">
                      <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                        <strong className="block text-white">Ambil Sendiri</strong>
                        Cetak shopping list lalu ambil barang langsung di <strong>{item.rack_location}</strong>.
                      </div>
                      <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
                        <strong className="block text-white">Kirim Request</strong>
                        Penjaga standby di dalam workshop akan menyiapkan dari <strong>{item.rack_location}</strong>.
                      </div>
                    </div>

                    <div className="text-xs text-[#B4B1C0]">Workshop PLTGU Cilegon</div>
                  </div>
                )}
              </div>
            </div>

            {/* 3 Bottom Slide Bars matching reference */}
            <div className="mt-4 flex items-center gap-2 px-2.5" role="tablist" aria-label="Tampilan kartu barang">
              {(['Tampilan Barang', 'Spesifikasi & Stok', 'Lokasi Pengambilan'] as const).map((label, idx) => {
                const active = slideIndex === idx;
                return (
                  <button
                    key={label}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={label}
                    title={label}
                    onClick={() => setSlideIndex(idx as 0 | 1 | 2)}
                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                      active ? 'bg-ink' : 'bg-line hover:bg-ink-subtle'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Right Column: Title, Meta, Additions, Stepper, CTA */}
          <div className="flex flex-col justify-between gap-5">
            <div>
              <div className="flex items-start justify-between gap-3">
                <h2
                  id="item-detail-title"
                  className="m-0 text-[26px] leading-[1.18] font-bold tracking-[-0.02em] text-ink md:text-[31px]"
                >
                  {leadingTitle ? `${leadingTitle} ` : ''}
                  {lastWord ? (
                    <span className="relative inline-block whitespace-nowrap">
                      <span className="relative z-10">{lastWord}</span>
                      <svg
                        viewBox="0 0 180 48"
                        fill="none"
                        aria-hidden="true"
                        preserveAspectRatio="none"
                        className="pointer-events-none absolute -inset-x-2 -inset-y-1 h-[calc(100%+8px)] w-[calc(100%+16px)] text-accent"
                      >
                        <ellipse
                          cx="90"
                          cy="24"
                          rx="84"
                          ry="19"
                          transform="rotate(-2 90 24)"
                          stroke="currentColor"
                          strokeWidth="2.5"
                        />
                      </svg>
                    </span>
                  ) : null}
                </h2>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup detail barang"
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-muted text-ink transition-colors hover:bg-accent-soft"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                  </svg>
                </button>
              </div>

              <div className="tabular-nums mt-2 text-lg font-semibold text-ink">
                {item.rack_location} · {item.code}
              </div>

              <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                {item.description || 'Peralatan dan material operasional workshop PLTGU Cilegon.'}
              </p>

              <div className="tabular-nums mt-2 text-[13px] font-medium text-ink-subtle">
                {outOfStock ? 'Stok habis' : `Stok: ${item.stock} ${item.unit}`} · Min. Stok: {item.min_stock} ·{' '}
                {item.category}
              </div>

              {/* Companion Additions matching reference's square thumbnail row */}
              {visibleCompanions.length > 0 && (
                <div className="mt-5">
                  <div className="mb-2.5 text-sm font-semibold text-ink">Sering diambil bersama:</div>
                  <div className="flex flex-wrap items-start gap-2.5">
                    {visibleCompanions.map((comp) => {
                      const selected = selectedExtraIds.includes(comp.id);
                      const compHasPhoto = Boolean(comp.image_url && comp.image_url.trim());

                      return (
                        <button
                          key={comp.id}
                          type="button"
                          onClick={() => toggleExtra(comp.id)}
                          aria-pressed={selected}
                          className="group flex w-[74px] flex-col items-start text-left"
                        >
                          <div
                            className={`relative flex h-[74px] w-[74px] items-center justify-center overflow-hidden rounded-2xl border transition-colors ${
                              selected
                                ? 'border-ink bg-accent-soft/50'
                                : 'border-line bg-canvas group-hover:border-accent'
                            }`}
                          >
                            {compHasPhoto ? (
                              <img
                                src={comp.image_url}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="tabular-nums px-1.5 text-center text-[11px] font-bold text-ink">
                                {comp.code}
                              </span>
                            )}

                            <span
                              aria-hidden="true"
                              className={`absolute top-1.5 right-1.5 grid h-5 w-5 place-items-center rounded-full border transition-colors ${
                                selected
                                  ? 'border-ink bg-ink text-white'
                                  : 'border-ink/20 bg-white/75 text-transparent'
                              }`}
                            >
                              <svg width="11" height="11" viewBox="0 0 24 24" fill="none">
                                <path
                                  d="M5 13L9 17L19 7"
                                  stroke="currentColor"
                                  strokeWidth="3"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            </span>
                          </div>
                          <span className="mt-1.5 line-clamp-2 w-full text-xs leading-tight font-semibold text-ink">
                            {comp.name}
                          </span>
                          <span className="tabular-nums mt-0.5 text-[11px] text-ink-muted">
                            {comp.stock} {comp.unit}
                          </span>
                        </button>
                      );
                    })}

                    {companionPool.length > 4 && (
                      <button
                        type="button"
                        onClick={() => setSuggestionPage((p) => p + 1)}
                        aria-label="Lihat saran barang lainnya"
                        title="Lihat saran barang lainnya"
                        className="grid h-[74px] w-[74px] place-items-center rounded-2xl bg-surface-muted text-xl font-medium text-ink transition-colors hover:bg-accent-soft"
                      >
                        +
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Controls: Full-width Pill Quantity Stepper + Full-width Pill Dark CTA */}
            <div className="flex flex-col gap-3 pt-2">
              <div className="flex h-[54px] items-center justify-between rounded-full bg-surface-muted px-1.5">
                <button
                  type="button"
                  disabled={outOfStock || qty <= 1}
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label="Kurangi jumlah"
                  className="grid h-11 w-11 place-items-center rounded-full bg-white text-xl font-semibold text-ink shadow-xs transition-colors hover:bg-accent-soft disabled:opacity-45"
                >
                  -
                </button>
                <span className="tabular-nums text-base font-bold text-ink">{outOfStock ? 0 : qty}</span>
                <button
                  type="button"
                  disabled={outOfStock || qty >= item.stock}
                  onClick={() => setQty((q) => Math.min(item.stock, q + 1))}
                  aria-label="Tambah jumlah"
                  className="grid h-11 w-11 place-items-center rounded-full bg-white text-xl font-semibold text-ink shadow-xs transition-colors hover:bg-accent-soft disabled:opacity-45"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                disabled={outOfStock}
                onClick={handleSubmit}
                className="h-[54px] w-full rounded-full bg-ink px-6 text-[15px] font-semibold text-white transition-colors hover:bg-[#35323C] disabled:opacity-45"
              >
                {outOfStock
                  ? 'Stok Sedang Habis'
                  : selectedExtraIds.length > 0
                    ? `Tambahkan ke Shopping List (${totalSelectedCount} item)`
                    : 'Tambahkan ke Shopping List'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
