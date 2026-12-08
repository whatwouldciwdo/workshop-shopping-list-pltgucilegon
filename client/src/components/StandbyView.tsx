import { useCallback, useEffect, useState } from 'react';
import { apiFetch, formatDateTime, formatTime, statusBadgeClasses, statusLabel } from '../lib/api';
import type { RequestStatus, ReturnCondition, ToolLoan, WorkshopRequest, WorkshopStats } from '../types';

interface StandbyViewProps {
  refreshSignal: number;
  loansRefreshSignal: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onOpenPrint: (req: WorkshopRequest) => void;
  onStatsUpdated: (stats: WorkshopStats) => void;
  onCatalogChanged: () => void;
  showToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

const EMPTY_STATS: WorkshopStats = {
  menunggu: 0,
  disiapkan: 0,
  siap_diambil: 0,
  selesai_hari_ini: 0,
  ambil_sendiri_hari_ini: 0,
  pending_total: 0,
  tools_dipinjam: 0,
  tools_menunggu_verifikasi: 0,
  tools_overdue: 0
};

export function StandbyView({
  refreshSignal,
  loansRefreshSignal,
  soundEnabled,
  onToggleSound,
  onOpenPrint,
  onStatsUpdated,
  onCatalogChanged,
  showToast
}: StandbyViewProps) {
  const [standbyMode, setStandbyMode] = useState<'QUEUE' | 'LOANS'>('QUEUE');
  const [requests, setRequests] = useState<WorkshopRequest[]>([]);
  const [loans, setLoans] = useState<ToolLoan[]>([]);
  const [loansLoading, setLoansLoading] = useState(false);
  const [loansError, setLoansError] = useState<string | null>(null);
  const [loanFilter, setLoanFilter] = useState<'ACTIVE' | 'PENDING_VERIFY' | 'RETURNED'>('ACTIVE');
  const [loanQuery, setLoanQuery] = useState('');
  const [verifyTarget, setVerifyTarget] = useState<ToolLoan | null>(null);
  const [verifyQty, setVerifyQty] = useState(1);
  const [verifyCondition, setVerifyCondition] = useState<ReturnCondition>('BAIK');
  const [verifyNotes, setVerifyNotes] = useState('');
  const [verifying, setVerifying] = useState(false);

  const [stats, setStats] = useState<WorkshopStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'ACTIVE_QUEUE' | 'SELESAI' | 'ALL'>('ACTIVE_QUEUE');

  const loadRequests = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams({
        mode: 'REQUEST',
        status: statusFilter
      });
      const data = await apiFetch<{ requests: WorkshopRequest[]; stats: WorkshopStats }>(
        `/api/requests?${params.toString()}`
      );
      setRequests(data.requests || []);
      if (data.stats) {
        setStats(data.stats);
        onStatsUpdated(data.stats);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat antrean.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, onStatsUpdated]);

  const loadLoans = useCallback(async () => {
    setLoansLoading(true);
    setLoansError(null);
    try {
      const params = new URLSearchParams({ status: loanFilter });
      if (loanQuery.trim()) params.set('q', loanQuery.trim());
      const data = await apiFetch<{ loans: ToolLoan[]; stats: WorkshopStats }>(
        `/api/loans?${params.toString()}`
      );
      setLoans(data.loans || []);
      if (data.stats) {
        setStats(data.stats);
        onStatsUpdated(data.stats);
      }
    } catch (err) {
      setLoansError(err instanceof Error ? err.message : 'Gagal memuat daftar pinjaman tools.');
    } finally {
      setLoansLoading(false);
    }
  }, [loanFilter, loanQuery, onStatsUpdated]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests, refreshSignal]);

  useEffect(() => {
    loadLoans();
  }, [loadLoans, loansRefreshSignal]);

  useEffect(() => {
    if (!verifyTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVerifyTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [verifyTarget]);

  function openVerifyModal(loan: ToolLoan) {
    setVerifyTarget(loan);
    setVerifyQty(loan.remaining_qty);
    setVerifyCondition('BAIK');
    setVerifyNotes(loan.return_notes || '');
  }

  async function handleConfirmVerify(e: React.FormEvent) {
    e.preventDefault();
    if (!verifyTarget) return;
    setVerifying(true);
    try {
      const data = await apiFetch<{ loan: ToolLoan; stats: WorkshopStats }>(
        `/api/loans/${verifyTarget.id}/verify-return`,
        {
          method: 'POST',
          body: {
            qty: verifyCondition === 'BAIK' ? verifyQty : verifyTarget.remaining_qty,
            condition: verifyCondition,
            notes: verifyNotes.trim()
          }
        }
      );
      if (data.stats) {
        setStats(data.stats);
        onStatsUpdated(data.stats);
      }
      showToast(
        verifyCondition === 'BAIK'
          ? `Pengembalian ${verifyTarget.item_name} diverifikasi. Stok kembali ke katalog.`
          : `Status ${verifyTarget.item_name} dicatat sebagai ${verifyCondition}.`,
        verifyCondition === 'BAIK' ? 'success' : 'info'
      );
      setVerifyTarget(null);
      await loadLoans();
      if (verifyCondition === 'BAIK') onCatalogChanged();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memverifikasi pengembalian.', 'error');
    } finally {
      setVerifying(false);
    }
  }

  async function toggleCheck(requestId: number, itemId: number, checked: boolean) {
    try {
      const data = await apiFetch<{ request: WorkshopRequest; stats: WorkshopStats }>(
        `/api/requests/${requestId}/items/${itemId}/check`,
        {
          method: 'PATCH',
          body: { checked }
        }
      );
      setRequests((prev) => prev.map((r) => (r.id === data.request.id ? data.request : r)));
      if (data.stats) {
        setStats(data.stats);
        onStatsUpdated(data.stats);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal memperbarui checklist.', 'error');
      loadRequests();
    }
  }

  async function changeStatus(requestId: number, nextStatus: RequestStatus) {
    if (nextStatus === 'DIBATALKAN') {
      if (!window.confirm('Batalkan request ini? Stok barang akan dikembalikan ke katalog.')) return;
    }
    try {
      const data = await apiFetch<{ request: WorkshopRequest; stats: WorkshopStats }>(
        `/api/requests/${requestId}/status`,
        {
          method: 'PATCH',
          body: { status: nextStatus }
        }
      );
      showToast(`Status ${data.request.request_code} diubah ke ${statusLabel(nextStatus)}.`, 'success');
      await loadRequests();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengubah status.', 'error');
    }
  }

  return (
    <div>
      {/* 4 Summary Cards matching Zona Pro hierarchy */}
      <div className="mb-[18px] grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex flex-col justify-between gap-1.5 rounded-[22px] bg-ink px-5 py-[18px] text-white shadow-[0_12px_32px_rgba(34,32,38,0.1)]">
          <div className="text-[13px] font-semibold opacity-85">Request Menunggu</div>
          <div className="tabular-nums text-[32px] leading-tight font-bold">{stats.menunggu}</div>
          <div className="text-xs opacity-75">Perlu segera disiapkan</div>
        </div>

        <div className="card-gradient-warm flex flex-col justify-between gap-1.5 rounded-[22px] px-5 py-[18px] text-white">
          <div className="text-[13px] font-semibold opacity-90">Sedang Disiapkan</div>
          <div className="tabular-nums text-[32px] leading-tight font-bold">{stats.disiapkan}</div>
          <div className="text-xs opacity-85">Dalam proses picking rak</div>
        </div>

        <div className="flex flex-col justify-between gap-1.5 rounded-[22px] border border-[#F0DFD0] bg-warm-tint px-5 py-[18px] text-ink">
          <div className="text-[13px] font-semibold opacity-85">Siap Diambil</div>
          <div className="tabular-nums text-[32px] leading-tight font-bold">{stats.siap_diambil}</div>
          <div className="text-xs opacity-75">Menunggu diambil pemohon</div>
        </div>

        <div className="flex flex-col justify-between gap-1.5 rounded-[22px] border border-line bg-white px-5 py-[18px] text-ink shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
          <div className="text-[13px] font-semibold opacity-85">Tools Dipinjam</div>
          <div className="tabular-nums text-[32px] leading-tight font-bold">{stats.tools_dipinjam ?? 0}</div>
          <div className="text-xs text-ink-muted">
            Verifikasi: {stats.tools_menunggu_verifikasi ?? 0} | Overdue: {stats.tools_overdue ?? 0}
          </div>
        </div>
      </div>

      {/* Primary Mode Switcher: Antrean Request vs Tools Dipinjam */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex gap-1 rounded-[14px] bg-ink p-1 text-white" role="tablist" aria-label="Mode layar standby">
          <button
            type="button"
            role="tab"
            aria-selected={standbyMode === 'QUEUE'}
            onClick={() => setStandbyMode('QUEUE')}
            className={`min-h-[44px] rounded-[10px] px-4 text-sm font-semibold transition-colors ${
              standbyMode === 'QUEUE' ? 'bg-white text-ink' : 'bg-transparent text-[#D0CED9] hover:text-white'
            }`}
          >
            Antrean Request ({stats.pending_total})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={standbyMode === 'LOANS'}
            onClick={() => setStandbyMode('LOANS')}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-[10px] px-4 text-sm font-semibold transition-colors ${
              standbyMode === 'LOANS' ? 'bg-white text-ink' : 'bg-transparent text-[#D0CED9] hover:text-white'
            }`}
          >
            <span>Tools Dipinjam ({stats.tools_dipinjam ?? 0})</span>
            {(stats.tools_menunggu_verifikasi ?? 0) > 0 && (
              <span className="tabular-nums rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-white">
                {stats.tools_menunggu_verifikasi} baru
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onToggleSound}
            className="min-h-[46px] rounded-xl border border-line bg-white px-[18px] text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            {soundEnabled ? 'Notifikasi Suara: Aktif' : 'Notifikasi Suara: Nonaktif'}
          </button>
          <button
            type="button"
            onClick={standbyMode === 'QUEUE' ? loadRequests : loadLoans}
            className="min-h-[46px] rounded-xl border border-line bg-white px-[18px] text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            Segarkan
          </button>
        </div>
      </div>

      {standbyMode === 'QUEUE' ? (
        <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex gap-1 rounded-[14px] bg-surface-muted p-1" role="tablist" aria-label="Filter status antrean">
              {(
                [
                  { key: 'ACTIVE_QUEUE', label: `Antrean Aktif (${stats.pending_total})` },
                  { key: 'SELESAI', label: 'Selesai' },
                  { key: 'ALL', label: 'Semua Request' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === tab.key}
                  onClick={() => setStatusFilter(tab.key)}
                  className={`min-h-[44px] rounded-[10px] px-4 text-sm font-semibold transition-colors ${
                    statusFilter === tab.key
                      ? 'bg-white text-ink shadow-[0_2px_6px_rgba(34,32,38,0.08)]'
                      : 'bg-transparent text-ink-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

      {/* Queue Area */}
      {loading && requests.length === 0 ? (
        <div className="flex flex-col items-center gap-2.5 rounded-[22px] border border-dashed border-line bg-white px-6 py-10 text-center">
          <h3 className="m-0 text-[17px] font-bold">Memuat antrean request workshop...</h3>
          <p className="m-0 max-w-[440px] text-sm text-ink-muted">
            Menyinkronkan daftar shopping list dari layar kiosk.
          </p>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-3 rounded-[22px] border border-dashed border-line bg-white px-6 py-10 text-center">
          <h3 className="m-0 text-[17px] font-bold">Gagal memuat antrean</h3>
          <p className="m-0 max-w-[440px] text-sm text-ink-muted">{error}</p>
          <button
            type="button"
            onClick={loadRequests}
            className="min-h-[46px] rounded-xl bg-ink px-[18px] text-sm font-semibold text-white hover:bg-[#35323C]"
          >
            Muat Ulang
          </button>
        </div>
      ) : requests.length === 0 ? (
        <div className="flex flex-col items-center gap-2.5 rounded-[22px] border border-dashed border-line bg-white px-6 py-10 text-center">
          <h3 className="m-0 text-[17px] font-bold">Antrean Bersih</h3>
          <p className="m-0 max-w-[460px] text-sm text-ink-muted">
            {statusFilter === 'ACTIVE_QUEUE'
              ? 'Belum ada request aktif dari kiosk depan pintu. Pesanan baru akan muncul otomatis secara real-time di sini.'
              : 'Tidak ada data request untuk filter status ini.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(350px,1fr))] gap-4">
          {requests.map((req) => {
            const totalItems = req.items.length;
            const checkedCount = req.items.filter((i) => i.checked).length;
            const isActive = ['MENUNGGU', 'DISIAPKAN', 'SIAP_DIAMBIL'].includes(req.status);

            return (
              <article
                key={req.id}
                className={`flex flex-col gap-3.5 rounded-[22px] border-[1.5px] bg-white p-5 shadow-[0_2px_10px_rgba(34,32,38,0.03)] ${
                  req.status === 'MENUNGGU' ? 'border-accent' : 'border-line'
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div>
                    <div className="tabular-nums text-base font-bold">{req.request_code}</div>
                    <div className="mt-0.5 text-xs text-ink-muted">
                      Masuk pukul {formatTime(req.created_at)} | {checkedCount}/{totalItems} siap
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap ${statusBadgeClasses(
                      req.status
                    )}`}
                  >
                    {statusLabel(req.status)}
                  </span>
                </div>

                <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 rounded-xl bg-canvas px-3.5 py-3">
                  <div>
                    <div className="text-[15px] font-bold">{req.requester_name}</div>
                    <div className="text-[13px] text-ink-muted">{req.department}</div>
                  </div>
                  {req.work_order && (
                    <span className="tabular-nums self-center rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold">
                      {req.work_order}
                    </span>
                  )}
                </div>

                {req.notes && (
                  <div className="rounded-[10px] border border-[#F0DFD0] bg-warm-tint px-3 py-2 text-[13px] text-ink">
                    <strong>Catatan:</strong> {req.notes}
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  {req.items.map((item) => {
                    const checked = Boolean(item.checked);
                    return (
                      <label
                        key={item.id}
                        className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 ${
                          checked ? 'border-[#BFE6CC] bg-[#F4FBF6]' : 'border-line bg-white'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!isActive}
                          onChange={(e) => toggleCheck(req.id, item.id, e.target.checked)}
                          className="h-[22px] w-[22px] shrink-0 accent-[#2E9E5B]"
                        />
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-sm font-semibold ${
                              checked ? 'text-ink-muted line-through' : 'text-ink'
                            }`}
                          >
                            {item.item_name}
                          </div>
                          <div className="flex flex-wrap gap-2 text-xs text-ink-muted">
                            <span>{item.item_code}</span>
                            <span>{item.item_type}</span>
                            <strong className="text-ink">{item.rack_location}</strong>
                          </div>
                        </div>
                        <span className="tabular-nums text-sm font-bold whitespace-nowrap">
                          {item.qty} {item.unit}
                        </span>
                      </label>
                    );
                  })}
                </div>

                <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-2.5">
                  {req.status === 'MENUNGGU' && (
                    <>
                      <button
                        type="button"
                        onClick={() => changeStatus(req.id, 'DISIAPKAN')}
                        className="min-h-[46px] min-w-[120px] flex-1 rounded-xl bg-accent px-4 text-sm font-semibold text-white hover:bg-accent-hover"
                      >
                        Siapkan Barang
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPrint(req)}
                        className="min-h-[46px] min-w-[100px] flex-1 rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
                      >
                        Cetak Slip
                      </button>
                      <button
                        type="button"
                        onClick={() => changeStatus(req.id, 'DIBATALKAN')}
                        className="min-h-[46px] min-w-[100px] flex-1 rounded-xl border border-[#F3C2BF] bg-[#FCECEA] px-4 text-sm font-semibold text-[#A9332F] hover:bg-[#F9D8D6]"
                      >
                        Batalkan
                      </button>
                    </>
                  )}
                  {req.status === 'DISIAPKAN' && (
                    <>
                      <button
                        type="button"
                        onClick={() => changeStatus(req.id, 'SIAP_DIAMBIL')}
                        className="min-h-[46px] min-w-[140px] flex-1 rounded-xl bg-ink px-4 text-sm font-semibold text-white hover:bg-[#35323C]"
                      >
                        Tandai Siap Diambil
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPrint(req)}
                        className="min-h-[46px] min-w-[100px] flex-1 rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
                      >
                        Cetak Slip
                      </button>
                    </>
                  )}
                  {req.status === 'SIAP_DIAMBIL' && (
                    <>
                      <button
                        type="button"
                        onClick={() => changeStatus(req.id, 'SELESAI')}
                        className="min-h-[46px] min-w-[140px] flex-1 rounded-xl bg-ink px-4 text-sm font-semibold text-white hover:bg-[#35323C]"
                      >
                        Selesai / Diserahkan
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPrint(req)}
                        className="min-h-[46px] min-w-[100px] flex-1 rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
                      >
                        Cetak Slip
                      </button>
                    </>
                  )}
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => onOpenPrint(req)}
                      className="min-h-[46px] flex-1 rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
                    >
                      Cetak Ulang Slip
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
        </>
      ) : (
        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex gap-1 rounded-[14px] bg-surface-muted p-1" role="tablist" aria-label="Filter pinjaman tools">
              {(
                [
                  { key: 'ACTIVE', label: `Aktif Dipinjam (${stats.tools_dipinjam ?? 0})` },
                  { key: 'PENDING_VERIFY', label: `Menunggu Verifikasi (${stats.tools_menunggu_verifikasi ?? 0})` },
                  { key: 'RETURNED', label: 'Sudah Kembali' }
                ] as const
              ).map((ltab) => (
                <button
                  key={ltab.key}
                  type="button"
                  role="tab"
                  aria-selected={loanFilter === ltab.key}
                  onClick={() => setLoanFilter(ltab.key)}
                  className={`min-h-[44px] rounded-[10px] px-4 text-sm font-semibold transition-colors ${
                    loanFilter === ltab.key
                      ? 'bg-white text-ink shadow-[0_2px_6px_rgba(34,32,38,0.08)]'
                      : 'bg-transparent text-ink-muted hover:text-ink'
                  }`}
                >
                  {ltab.label}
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
                value={loanQuery}
                onChange={(e) => setLoanQuery(e.target.value)}
                placeholder="Cari peminjam, alat, atau kode slip..."
                aria-label="Cari daftar tools dipinjam"
                className="h-[46px] w-full rounded-xl border border-line bg-white pr-3.5 pl-10 text-ink focus:border-accent"
              />
            </div>
          </div>

          {loansLoading && loans.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 rounded-[22px] border border-dashed border-line bg-white px-6 py-10 text-center">
              <h3 className="m-0 text-[17px] font-bold">Memuat daftar tools dipinjam...</h3>
            </div>
          ) : loansError ? (
            <div className="flex flex-col items-center gap-3 rounded-[22px] border border-dashed border-line bg-white px-6 py-10 text-center">
              <h3 className="m-0 text-[17px] font-bold">Gagal memuat data pinjaman</h3>
              <p className="m-0 text-sm text-ink-muted">{loansError}</p>
              <button
                type="button"
                onClick={loadLoans}
                className="min-h-[46px] rounded-xl bg-ink px-[18px] text-sm font-semibold text-white"
              >
                Muat Ulang
              </button>
            </div>
          ) : loans.length === 0 ? (
            <div className="flex flex-col items-center gap-2.5 rounded-[22px] border border-dashed border-line bg-white px-6 py-10 text-center">
              <h3 className="m-0 text-[17px] font-bold">Tidak ada data tools</h3>
              <p className="m-0 max-w-[460px] text-sm text-ink-muted">
                {loanFilter === 'PENDING_VERIFY'
                  ? 'Belum ada laporan pengembalian mandiri dari Kiosk.'
                  : loanFilter === 'ACTIVE'
                    ? 'Semua tools saat ini tersedia di workshop.'
                    : 'Belum ada riwayat pengembalian tools.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] gap-4">
              {loans.map((loan) => {
                const isWaiting = loan.return_status === 'MENUNGGU_VERIFIKASI';
                const isClosed = ['DIKEMBALIKAN', 'RUSAK', 'HILANG'].includes(loan.return_status || '');

                return (
                  <article
                    key={loan.id}
                    className={`flex flex-col gap-3 rounded-[22px] border-[1.5px] bg-white p-5 shadow-[0_2px_10px_rgba(34,32,38,0.03)] ${
                      isWaiting ? 'border-accent' : loan.is_overdue ? 'border-[#D9534F]' : 'border-line'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-base font-bold text-ink">{loan.item_name}</div>
                        <div className="tabular-nums text-xs text-ink-muted">
                          {loan.item_code} · <strong>{loan.rack_location}</strong> · Slip {loan.request_code}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {loan.is_overdue && (
                          <span className="rounded-full bg-[#FCECEA] px-2.5 py-0.5 text-[11px] font-bold text-[#A9332F]">
                            OVERDUE
                          </span>
                        )}
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            isWaiting
                              ? 'bg-accent text-white'
                              : loan.return_status === 'DIKEMBALIKAN'
                                ? 'bg-[#E9F7EF] text-[#1D6E3E]'
                                : loan.return_status === 'RUSAK' || loan.return_status === 'HILANG'
                                  ? 'bg-[#FCECEA] text-[#A9332F]'
                                  : 'bg-accent-soft text-ink'
                          }`}
                        >
                          {isWaiting
                            ? 'Menunggu Verifikasi'
                            : loan.return_status === 'DIPINJAM'
                              ? 'Sedang Dipinjam'
                              : loan.return_status}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-[1fr_auto] gap-2 rounded-xl bg-canvas px-3.5 py-2.5 text-sm">
                      <div>
                        <div className="font-bold">{loan.requester_name}</div>
                        <div className="text-xs text-ink-muted">{loan.department}</div>
                      </div>
                      <div className="tabular-nums self-center text-right font-bold">
                        {isClosed ? `${loan.returned_qty || loan.qty}/${loan.qty}` : `${loan.remaining_qty}`}{' '}
                        {loan.unit}
                      </div>
                    </div>

                    <div className="tabular-nums text-xs text-ink-muted">
                      <div>Pinjam: {formatDateTime(loan.borrowed_at)}</div>
                      {loan.return_due_at && (
                        <div>
                          Target Kembali:{' '}
                          <strong className={loan.is_overdue ? 'text-[#D9534F]' : 'text-ink'}>
                            {formatDateTime(loan.return_due_at)}
                          </strong>
                        </div>
                      )}
                      {loan.return_notes && (
                        <div className="mt-1 rounded-lg bg-warm-tint px-2.5 py-1.5 text-ink">
                          <strong>Catatan:</strong> {loan.return_notes}
                        </div>
                      )}
                    </div>

                    {!isClosed && (
                      <button
                        type="button"
                        onClick={() => openVerifyModal(loan)}
                        className={`mt-auto min-h-[46px] w-full rounded-xl px-4 text-sm font-semibold text-white transition-colors ${
                          isWaiting ? 'bg-accent hover:bg-accent-hover' : 'bg-ink hover:bg-[#35323C]'
                        }`}
                      >
                        {isWaiting ? 'Verifikasi Pengembalian Kiosk' : 'Terima & Verifikasi Pengembalian'}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Modal: Verifikasi Pengembalian Tools */}
      {verifyTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-verify-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setVerifyTarget(null);
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#18161D]/55 p-5"
        >
          <div className="flex w-full max-w-[480px] flex-col gap-4 rounded-[22px] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="modal-verify-title" className="m-0 text-xl font-bold">
                  Verifikasi Pengembalian Tools
                </h2>
                <p className="mt-1 text-[13px] text-ink-muted">
                  {verifyTarget.item_name} ({verifyTarget.requester_name})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVerifyTarget(null)}
                aria-label="Tutup modal verifikasi"
                className="grid h-10 w-10 place-items-center rounded-full bg-surface-muted text-ink hover:bg-accent-soft"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleConfirmVerify} className="flex flex-col gap-3">
              <div>
                <label className="mb-1.5 block text-[13px] font-semibold">Kondisi Fisik Alat</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['BAIK', 'RUSAK', 'HILANG'] as const).map((cond) => (
                    <button
                      key={cond}
                      type="button"
                      onClick={() => setVerifyCondition(cond)}
                      className={`min-h-11 rounded-xl border text-sm font-semibold transition-colors ${
                        verifyCondition === cond
                          ? cond === 'BAIK'
                            ? 'border-[#2E9E5B] bg-[#E9F7EF] text-[#1D6E3E]'
                            : 'border-[#D9534F] bg-[#FCECEA] text-[#A9332F]'
                          : 'border-line bg-white text-ink-muted'
                      }`}
                    >
                      {cond}
                    </button>
                  ))}
                </div>
              </div>

              {verifyCondition === 'BAIK' && (
                <div>
                  <label htmlFor="verify-qty" className="mb-1 block text-[13px] font-semibold">
                    Jumlah Dikembalikan (maks. {verifyTarget.remaining_qty} {verifyTarget.unit})
                  </label>
                  <input
                    id="verify-qty"
                    type="number"
                    min={1}
                    max={verifyTarget.remaining_qty}
                    required
                    value={verifyQty}
                    onChange={(e) => setVerifyQty(Number(e.target.value))}
                    className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                  />
                </div>
              )}

              <div>
                <label htmlFor="verify-notes" className="mb-1 block text-[13px] font-semibold">
                  Catatan Pemeriksaan (Opsional)
                </label>
                <textarea
                  id="verify-notes"
                  rows={2}
                  value={verifyNotes}
                  onChange={(e) => setVerifyNotes(e.target.value)}
                  placeholder="Mis. lengkap, bersih, atau keterangan kerusakan"
                  className="w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setVerifyTarget(null)}
                  className="min-h-[46px] rounded-xl border border-line bg-white px-[18px] text-sm font-semibold text-ink hover:bg-surface-muted"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={verifying}
                  className="min-h-[46px] rounded-xl bg-ink px-[18px] text-sm font-semibold text-white hover:bg-[#35323C] disabled:opacity-50"
                >
                  {verifying ? 'Menyimpan...' : 'Simpan Verifikasi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
