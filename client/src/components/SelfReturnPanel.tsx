import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch, formatDateTime } from '../lib/api';
import type { ToolLoan, WorkshopStats } from '../types';

interface SelfReturnPanelProps {
  refreshSignal: number;
  onBackHome: () => void;
  onGoShopping: () => void;
  onStatsUpdated: (stats: WorkshopStats) => void;
  showToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

export function SelfReturnPanel({
  refreshSignal,
  onBackHome,
  onGoShopping,
  onStatsUpdated,
  showToast
}: SelfReturnPanelProps) {
  const [loans, setLoans] = useState<ToolLoan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [notesById, setNotesById] = useState<Record<number, string>>({});
  const [submittingId, setSubmittingId] = useState<number | null>(null);

  const loadLoans = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetch<{ loans: ToolLoan[]; stats: WorkshopStats }>('/api/loans?status=ACTIVE');
      setLoans(res.loans || []);
      if (res.stats) onStatsUpdated(res.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar pinjaman tools.');
    } finally {
      setLoading(false);
    }
  }, [onStatsUpdated]);

  useEffect(() => {
    loadLoans();
  }, [refreshSignal, loadLoans]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return loans;
    return loans.filter(
      (l) =>
        l.requester_name.toLowerCase().includes(q) ||
        l.request_code.toLowerCase().includes(q) ||
        l.item_name.toLowerCase().includes(q) ||
        l.item_code.toLowerCase().includes(q) ||
        (l.work_order || '').toLowerCase().includes(q)
    );
  }, [loans, query]);

  async function handleReportReturn(loan: ToolLoan) {
    setSubmittingId(loan.id);
    try {
      const res = await apiFetch<{ loan: ToolLoan; stats: WorkshopStats }>(
        `/api/loans/${loan.id}/self-return`,
        {
          method: 'POST',
          body: { notes: (notesById[loan.id] || '').trim() }
        }
      );
      setLoans((prev) => prev.map((x) => (x.id === res.loan.id ? res.loan : x)));
      if (res.stats) onStatsUpdated(res.stats);
      showToast(
        `Pengembalian ${loan.item_name} dilaporkan. Penjaga workshop akan memverifikasi alat.`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal melaporkan pengembalian.', 'error');
    } finally {
      setSubmittingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onBackHome}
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

          <button
            type="button"
            onClick={onGoShopping}
            className="min-h-[46px] rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-accent-soft"
          >
            Ke Shopping List
          </button>
        </div>

        <button
          type="button"
          onClick={loadLoans}
          className="min-h-[46px] rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
        >
          Segarkan Daftar
        </button>
      </div>

      {/* Main White Card */}
      <div className="rounded-[22px] border border-line bg-white p-6 shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="m-0 text-xl font-bold text-ink">Pengembalian Tools (Self-Return)</h2>
            <p className="mt-1 mb-0 text-sm text-ink-muted">
              Cari nama Anda atau kode slip, laporkan pengembalian, lalu letakkan alat di meja loket untuk verifikasi penjaga.
            </p>
          </div>

          <div className="relative min-w-[260px] max-w-[380px] flex-1">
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
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama, kode slip (SL/REQ), atau nama tools..."
              aria-label="Cari pinjaman tools"
              className="h-[46px] w-full rounded-xl border border-line bg-surface-muted pr-3.5 pl-10 text-ink focus:border-accent focus:bg-white"
            />
          </div>
        </div>

        {loading && loans.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line p-10 text-center text-sm text-ink-muted">
            Memuat daftar tools yang sedang dipinjam...
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-dashed border-line p-10 text-center">
            <p className="m-0 text-sm text-[#A9332F]">{error}</p>
            <button
              type="button"
              onClick={loadLoans}
              className="mt-3 min-h-11 rounded-xl bg-ink px-4 text-sm font-semibold text-white"
            >
              Coba Lagi
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line p-10 text-center">
            <h3 className="m-0 text-base font-bold">Tidak ada tools yang sedang dipinjam</h3>
            <p className="mt-1 text-sm text-ink-muted">
              {query.trim()
                ? 'Tidak ditemukan pinjaman tools yang cocok dengan kata kunci tersebut.'
                : 'Semua tools saat ini berada di workshop.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            {filtered.map((loan) => {
              const isWaiting = loan.return_status === 'MENUNGGU_VERIFIKASI';
              return (
                <div
                  key={loan.id}
                  className={`flex flex-col justify-between gap-3 rounded-2xl border-[1.5px] p-4 ${
                    isWaiting ? 'border-accent bg-[#FAF9FE]' : 'border-line bg-canvas'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[15px] font-bold text-ink">{loan.item_name}</span>
                        <span className="tabular-nums rounded-md border border-line bg-white px-2 py-0.5 text-xs font-semibold text-ink-muted">
                          {loan.item_code} · {loan.rack_location}
                        </span>
                      </div>
                      <div className="mt-1 text-[13px] text-ink-muted">
                        <strong>{loan.requester_name}</strong> ({loan.department}) · Slip:{' '}
                        <span className="tabular-nums font-semibold text-ink">{loan.request_code}</span>
                        {loan.work_order ? ` · WO: ${loan.work_order}` : ''}
                      </div>
                      <div className="tabular-nums mt-1 text-xs text-ink-muted">
                        Dipinjam: {loan.remaining_qty} {loan.unit} · Target kembali:{' '}
                        <strong className={loan.is_overdue ? 'text-[#D9534F]' : 'text-ink'}>
                          {loan.return_due_at ? formatDateTime(loan.return_due_at) : '-'}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {loan.is_overdue && (
                        <span className="rounded-full bg-[#FCECEA] px-2.5 py-1 text-[11px] font-bold text-[#A9332F]">
                          Melewati Jadwal
                        </span>
                      )}
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-bold ${
                          isWaiting ? 'bg-accent text-white' : 'bg-accent-soft text-ink'
                        }`}
                      >
                        {isWaiting ? 'Menunggu Verifikasi Penjaga' : 'Sedang Dipinjam'}
                      </span>
                    </div>
                  </div>

                  {!isWaiting ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        value={notesById[loan.id] || ''}
                        onChange={(e) => setNotesById((prev) => ({ ...prev, [loan.id]: e.target.value }))}
                        placeholder="Catatan (opsional, mis. ditaruh di loket)"
                        aria-label={`Catatan pengembalian ${loan.item_name}`}
                        className="min-h-[44px] min-w-[180px] flex-1 rounded-xl border border-line bg-white px-3 text-sm text-ink"
                      />
                      <button
                        type="button"
                        disabled={submittingId === loan.id}
                        onClick={() => handleReportReturn(loan)}
                        className="min-h-[44px] rounded-xl bg-ink px-4 text-sm font-semibold text-white hover:bg-[#35323C] disabled:opacity-50"
                      >
                        {submittingId === loan.id ? 'Mengirim...' : 'Lapor Pengembalian'}
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs font-medium text-ink-muted">
                      Sudah dilaporkan dari Kiosk{loan.return_notes ? `: "${loan.return_notes}"` : ''}. Menunggu penjaga workshop memverifikasi fisik alat.
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
