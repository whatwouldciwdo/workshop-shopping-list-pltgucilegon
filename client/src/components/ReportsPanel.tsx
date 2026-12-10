import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch, formatDateTime, getAuthToken, statusBadgeClasses, statusLabel } from '../lib/api';
import type { ReportData } from '../types';

const DEPARTMENTS = [
  'Pemeliharaan Mekanik',
  'Pemeliharaan Listrik',
  'Pemeliharaan Kontrol & Instrumen',
  'Operasi Unit',
  'K3L & Lingkungan',
  'Engineering & Reliability',
  'Mitra / Kontraktor'
];

type PeriodMode = 'monthly' | 'weekly' | 'custom';

function toYMD(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMonthRange(ym: string): { from: string; to: string; label: string } {
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 0);
  const label = start.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  return { from: toYMD(start), to: toYMD(end), label: `Bulanan - ${label}` };
}

function getMondayOfDate(d: Date): Date {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return copy;
}

function getWeekRangeFromMonday(mondayStr: string): { from: string; to: string; label: string } {
  const start = new Date(`${mondayStr}T00:00:00`);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const fmt = (dt: Date) =>
    dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  return {
    from: toYMD(start),
    to: toYMD(end),
    label: `Mingguan (${fmt(start)} - ${fmt(end)})`
  };
}

interface ReportsPanelProps {
  showToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

export function ReportsPanel({ showToast }: ReportsPanelProps) {
  const now = new Date();
  const defaultMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const defaultMonday = toYMD(getMondayOfDate(now));

  const [periodMode, setPeriodMode] = useState<PeriodMode>('monthly');
  const [monthValue, setMonthValue] = useState(defaultMonth);
  const [weekMonday, setWeekMonday] = useState(defaultMonday);
  const [customFrom, setCustomFrom] = useState(toYMD(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [customTo, setCustomTo] = useState(toYMD(now));
  const [department, setDepartment] = useState('ALL');
  const [mode, setMode] = useState<'ALL' | 'REQUEST' | 'SELF_PICKUP'>('ALL');
  const [tableTab, setTableTab] = useState<'transactions' | 'loans'>('transactions');

  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<'xlsx' | 'docx' | 'pdf' | null>(null);

  const range = useMemo(() => {
    if (periodMode === 'monthly') return getMonthRange(monthValue);
    if (periodMode === 'weekly') return getWeekRangeFromMonday(weekMonday);
    return {
      from: customFrom,
      to: customTo,
      label: `Periode ${customFrom} s/d ${customTo}`
    };
  }, [periodMode, monthValue, weekMonday, customFrom, customTo]);

  const loadPreview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        from: range.from,
        to: range.to,
        department,
        mode,
        label: range.label
      });
      const res = await apiFetch<{ report: ReportData }>(`/api/reports/preview?${params.toString()}`);
      setReport(res.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat pratinjau laporan.');
    } finally {
      setLoading(false);
    }
  }, [range.from, range.to, range.label, department, mode]);

  useEffect(() => {
    loadPreview();
  }, [loadPreview]);

  async function handleExport(format: 'xlsx' | 'docx' | 'pdf') {
    setDownloading(format);
    try {
      const params = new URLSearchParams({
        format,
        from: range.from,
        to: range.to,
        department,
        mode,
        label: range.label
      });
      const res = await fetch(`/api/reports/export?${params.toString()}`, {
        headers: { Authorization: `Bearer ${getAuthToken()}` }
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        throw new Error(errBody?.error || `Gagal mengunduh laporan .${format}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Laporan-Workshop-PLTGU-Cilegon-${range.from}-${range.to}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast(`Laporan .${format.toUpperCase()} berhasil diunduh.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal mengunduh laporan.', 'error');
    } finally {
      setDownloading(null);
    }
  }

  function pickQuickMonth(offsetMonths: number) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + offsetMonths);
    setPeriodMode('monthly');
    setMonthValue(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }

  function pickQuickWeek(offsetWeeks: number) {
    const mon = getMondayOfDate(new Date());
    mon.setDate(mon.getDate() + offsetWeeks * 7);
    setPeriodMode('weekly');
    setWeekMonday(toYMD(mon));
  }

  const s = report?.summary;
  const maxDeptQty = Math.max(1, ...(report?.by_department.map((d) => d.total_qty) || [1]));

  return (
    <div className="flex flex-col gap-5">
      {/* Filter & Export Controls Card */}
      <div className="rounded-[22px] border border-line bg-white p-5 shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="m-0 text-xl font-bold text-ink">Generator Laporan Workshop</h2>
            <p className="mt-1 mb-0 text-[13px] text-ink-muted">
              Pilih periode mingguan, bulanan, atau rentang kustom, tinjau ringkasan secara interaktif, lalu unduh dalam format resmi.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => handleExport('xlsx')}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-[#BFE6CC] bg-[#E9F7EF] px-4 text-sm font-bold text-[#1D6E3E] transition-colors hover:bg-[#D5F0DF] disabled:opacity-50"
            >
              <span>{downloading === 'xlsx' ? 'Menyiapkan...' : 'Unduh Excel (.xlsx)'}</span>
            </button>

            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => handleExport('docx')}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#0B63CE] px-4 text-sm font-bold text-white transition-colors hover:bg-[#0952AC] disabled:opacity-50"
            >
              <span>{downloading === 'docx' ? 'Menyiapkan...' : 'Unduh Word (.docx)'}</span>
            </button>

            <button
              type="button"
              disabled={downloading !== null}
              onClick={() => handleExport('pdf')}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-ink px-4 text-sm font-bold text-white transition-colors hover:bg-[#35323C] disabled:opacity-50"
            >
              <span>{downloading === 'pdf' ? 'Menyiapkan...' : 'Unduh PDF (.pdf)'}</span>
            </button>
          </div>
        </div>

        {/* Period Switcher + Filters */}
        <div className="grid grid-cols-1 gap-3.5 rounded-2xl bg-canvas p-4 lg:grid-cols-[auto_1fr_auto_auto]">
          <div className="inline-flex self-start gap-1 rounded-xl bg-surface-muted p-1">
            {(
              [
                { key: 'monthly', label: 'Bulanan' },
                { key: 'weekly', label: 'Mingguan' },
                { key: 'custom', label: 'Kustom' }
              ] as const
            ).map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setPeriodMode(p.key)}
                className={`min-h-10 rounded-[9px] px-3.5 text-[13px] font-semibold transition-colors ${
                  periodMode === p.key ? 'bg-white text-ink shadow-xs' : 'bg-transparent text-ink-muted'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Dynamic Date Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {periodMode === 'monthly' && (
              <>
                <input
                  type="month"
                  value={monthValue}
                  onChange={(e) => setMonthValue(e.target.value)}
                  aria-label="Pilih bulan laporan"
                  className="min-h-[44px] rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink"
                />
                <button
                  type="button"
                  onClick={() => pickQuickMonth(0)}
                  className="min-h-10 rounded-lg border border-line bg-white px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  Bulan Ini
                </button>
                <button
                  type="button"
                  onClick={() => pickQuickMonth(-1)}
                  className="min-h-10 rounded-lg border border-line bg-white px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  Bulan Lalu
                </button>
              </>
            )}

            {periodMode === 'weekly' && (
              <>
                <input
                  type="date"
                  value={weekMonday}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const picked = new Date(`${e.target.value}T00:00:00`);
                    setWeekMonday(toYMD(getMondayOfDate(picked)));
                  }}
                  aria-label="Pilih tanggal dalam minggu"
                  className="min-h-[44px] rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink"
                />
                <button
                  type="button"
                  onClick={() => pickQuickWeek(0)}
                  className="min-h-10 rounded-lg border border-line bg-white px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  Minggu Ini
                </button>
                <button
                  type="button"
                  onClick={() => pickQuickWeek(-1)}
                  className="min-h-10 rounded-lg border border-line bg-white px-3 text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  Minggu Lalu
                </button>
              </>
            )}

            {periodMode === 'custom' && (
              <>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  aria-label="Tanggal mulai"
                  className="min-h-[44px] rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink"
                />
                <span className="text-xs font-semibold text-ink-muted">s/d</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  aria-label="Tanggal akhir"
                  className="min-h-[44px] rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink"
                />
              </>
            )}
          </div>

          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            aria-label="Filter bidang"
            className="min-h-[44px] rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink"
          >
            <option value="ALL">Semua Bidang</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as 'ALL' | 'REQUEST' | 'SELF_PICKUP')}
            aria-label="Filter mode transaksi"
            className="min-h-[44px] rounded-xl border border-line bg-white px-3 text-sm font-semibold text-ink"
          >
            <option value="ALL">Semua Mode</option>
            <option value="REQUEST">Kirim Request</option>
            <option value="SELF_PICKUP">Ambil Sendiri</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <span>
            Periode aktif: <strong className="text-ink">{range.label}</strong> ({range.from} s/d {range.to})
          </span>
          <button
            type="button"
            onClick={loadPreview}
            className="font-semibold text-[#0B63CE] hover:underline"
          >
            Segarkan Pratinjau
          </button>
        </div>
      </div>

      {/* Preview Body */}
      {loading && !report ? (
        <div className="rounded-[22px] border border-dashed border-line bg-white p-10 text-center text-sm text-ink-muted">
          Menghitung ringkasan laporan dari PostgreSQL...
        </div>
      ) : error ? (
        <div className="rounded-[22px] border border-dashed border-line bg-white p-10 text-center">
          <p className="m-0 text-sm font-semibold text-[#A9332F]">{error}</p>
          <button
            type="button"
            onClick={loadPreview}
            className="mt-3 min-h-11 rounded-xl bg-ink px-4 text-sm font-semibold text-white"
          >
            Muat Ulang
          </button>
        </div>
      ) : s && report ? (
        <>
          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            <div className="flex flex-col justify-between gap-1 rounded-[22px] bg-ink p-5 text-white shadow-[0_12px_32px_rgba(34,32,38,0.1)]">
              <div className="text-[13px] font-semibold text-[#D8D3F5]">Total Transaksi</div>
              <div className="tabular-nums text-[32px] font-bold">{s.total_transactions}</div>
              <div className="text-xs text-[#C7C5D3]">
                Request: {s.request_count} · Ambil Sendiri: {s.self_pickup_count}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-1 rounded-[22px] bg-[#0B63CE] p-5 text-white">
              <div className="text-[13px] font-semibold text-white/90">Total Unit Keluar</div>
              <div className="tabular-nums text-[32px] font-bold">{s.total_qty}</div>
              <div className="text-xs text-white/85">
                Tools: {s.tools_qty} · Material: {s.material_qty}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-1 rounded-[22px] border border-[#F0DFD0] bg-warm-tint p-5 text-ink">
              <div className="text-[13px] font-semibold opacity-85">Tools Dipinjam Aktif</div>
              <div className="tabular-nums text-[32px] font-bold">{s.loans_active}</div>
              <div className="text-xs text-ink-muted">
                Overdue: {s.loans_overdue} · Rusak/Hilang: {s.loans_damaged_or_lost}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-1 rounded-[22px] border border-line bg-white p-5 text-ink shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
              <div className="text-[13px] font-semibold text-ink-muted">Tools Dikembalikan</div>
              <div className="tabular-nums text-[32px] font-bold">{s.loans_returned}</div>
              <div className="text-xs text-ink-muted">
                Dari total {s.loans_total} pinjaman tools
              </div>
            </div>
          </div>

          {/* 2-Column Analytical Breakdown */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {/* By Department */}
            <div className="rounded-[22px] border border-line bg-white p-5 shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
              <h3 className="m-0 mb-3 text-base font-bold text-ink">Rekapitulasi per Bidang / Tim</h3>
              {report.by_department.length === 0 ? (
                <p className="m-0 py-6 text-center text-sm text-ink-muted">
                  Belum ada transaksi pada periode ini.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {report.by_department.map((d) => {
                    const toolsW = Math.round((d.tools_qty / maxDeptQty) * 100);
                    const matW = Math.round((d.material_qty / maxDeptQty) * 100);
                    return (
                      <div key={d.department}>
                        <div className="mb-1 flex items-center justify-between text-sm">
                          <span className="font-semibold text-ink">{d.department}</span>
                          <span className="tabular-nums text-xs text-ink-muted">
                            <strong>{d.transactions}</strong> trx · <strong>{d.total_qty}</strong> unit
                          </span>
                        </div>
                        <div className="flex h-3 overflow-hidden rounded-full bg-surface-muted">
                          <div style={{ width: `${toolsW}%` }} className="bg-[#0B63CE]" title={`Tools: ${d.tools_qty}`} />
                          <div style={{ width: `${matW}%` }} className="bg-[#F5B800]" title={`Material: ${d.material_qty}`} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Top 10 Items */}
            <div className="rounded-[22px] border border-line bg-white p-5 shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
              <h3 className="m-0 mb-3 text-base font-bold text-ink">Top 10 Tools & Material Terbanyak</h3>
              {report.top_items.length === 0 ? (
                <p className="m-0 py-6 text-center text-sm text-ink-muted">
                  Belum ada pemakaian barang pada periode ini.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {report.top_items.map((it, idx) => (
                    <div
                      key={`${it.item_code}-${idx}`}
                      className="flex items-center justify-between gap-3 rounded-xl bg-canvas px-3 py-2 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-ink">
                          {idx + 1}. {it.item_name}
                        </div>
                        <div className="tabular-nums text-xs text-ink-muted">
                          {it.item_code} · {it.rack_location} · {it.frequency}x dipakai
                        </div>
                      </div>
                      <span className="tabular-nums shrink-0 rounded-lg bg-white px-2.5 py-1 text-xs font-bold text-[#0B63CE] border border-line">
                        {it.total_qty} {it.unit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Interactive Detail Table Preview */}
          <div className="rounded-[22px] border border-line bg-white p-5 shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex gap-1 rounded-xl bg-surface-muted p-1">
                <button
                  type="button"
                  onClick={() => setTableTab('transactions')}
                  className={`min-h-10 rounded-[9px] px-4 text-sm font-semibold ${
                    tableTab === 'transactions' ? 'bg-white text-ink shadow-xs' : 'text-ink-muted'
                  }`}
                >
                  Rincian Transaksi ({report.transactions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTableTab('loans')}
                  className={`min-h-10 rounded-[9px] px-4 text-sm font-semibold ${
                    tableTab === 'loans' ? 'bg-white text-ink shadow-xs' : 'text-ink-muted'
                  }`}
                >
                  Peminjaman Tools ({report.loans.length})
                </button>
              </div>
            </div>

            {tableTab === 'transactions' ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs font-bold text-ink-muted">
                      <th className="px-3 py-2.5">Kode</th>
                      <th className="px-3 py-2.5">Waktu</th>
                      <th className="px-3 py-2.5">Pemohon</th>
                      <th className="px-3 py-2.5">No. WO</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Daftar Barang</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.transactions.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-8 text-center text-ink-muted">
                          Tidak ada transaksi pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      report.transactions.map((tx) => (
                        <tr key={tx.id} className="border-b border-line last:border-b-0">
                          <td className="tabular-nums px-3 py-2.5 font-bold">{tx.request_code}</td>
                          <td className="tabular-nums px-3 py-2.5">{formatDateTime(tx.created_at)}</td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold">{tx.requester_name}</div>
                            <div className="text-xs text-ink-muted">{tx.department}</div>
                          </td>
                          <td className="tabular-nums px-3 py-2.5">{tx.work_order || '-'}</td>
                          <td className="px-3 py-2.5">
                            <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${statusBadgeClasses(tx.status)}`}>
                              {statusLabel(tx.status)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-xs text-ink-muted">
                            {tx.items.map((it) => `${it.item_name} (${it.qty} ${it.unit})`).join(', ')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-line text-left text-xs font-bold text-ink-muted">
                      <th className="px-3 py-2.5">Kode Slip</th>
                      <th className="px-3 py-2.5">Tools & Rak</th>
                      <th className="px-3 py-2.5">Peminjam</th>
                      <th className="px-3 py-2.5">Pinjam / Kembali</th>
                      <th className="px-3 py-2.5">Target Kembali</th>
                      <th className="px-3 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.loans.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-8 text-center text-ink-muted">
                          Tidak ada data peminjaman tools pada periode ini.
                        </td>
                      </tr>
                    ) : (
                      report.loans.map((l) => (
                        <tr key={l.id} className="border-b border-line last:border-b-0">
                          <td className="tabular-nums px-3 py-2.5 font-bold">{l.request_code}</td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold">{l.item_name}</div>
                            <div className="text-xs text-ink-muted">
                              {l.item_code} · {l.rack_location}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold">{l.requester_name}</div>
                            <div className="text-xs text-ink-muted">{l.department}</div>
                          </td>
                          <td className="tabular-nums px-3 py-2.5 font-semibold">
                            {l.qty} / {l.returned_qty || 0} {l.unit}
                          </td>
                          <td className="tabular-nums px-3 py-2.5">{formatDateTime(l.return_due_at)}</td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                                l.is_overdue
                                  ? 'bg-[#FCECEA] text-[#A9332F]'
                                  : l.return_status === 'DIKEMBALIKAN'
                                    ? 'bg-[#E9F7EF] text-[#1D6E3E]'
                                    : 'bg-accent-soft text-ink'
                              }`}
                            >
                              {l.return_status}
                              {l.is_overdue ? ' (OVERDUE)' : ''}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
