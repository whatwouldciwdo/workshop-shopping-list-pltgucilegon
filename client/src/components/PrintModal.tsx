import { useEffect } from 'react';
import { formatDateTime, statusLabel } from '../lib/api';
import type { PrintFormat, WorkshopRequest } from '../types';

interface PrintModalProps {
  request: WorkshopRequest | null;
  format: PrintFormat;
  onChangeFormat: (fmt: PrintFormat) => void;
  onClose: () => void;
}

function SlipDocument({ req, format }: { req: WorkshopRequest; format: PrintFormat }) {
  const modeLabel = req.mode === 'SELF_PICKUP' ? 'Ambil Sendiri' : 'Request Penjaga Workshop';
  const toolItems = req.items.filter((i) => i.item_type === 'TOOLS');
  const materialItems = req.items.filter((i) => i.item_type === 'MATERIAL');

  const renderA4Group = (title: string, list: typeof req.items) => {
    if (list.length === 0) return null;
    return (
      <div className="mt-3">
        <div className="mb-1 text-xs font-bold uppercase tracking-wide text-[#333333]">{title}</div>
        <table className="slip-table" style={{ marginTop: '4px' }}>
          <thead>
            <tr>
              <th className="w-9 text-center">No</th>
              <th className="w-[86px]">Kode</th>
              <th>Nama Barang</th>
              <th className="w-[95px]">Lokasi Rak</th>
              <th className="w-[90px] text-right">Jumlah</th>
              <th className="w-[55px] text-center">Cek</th>
            </tr>
          </thead>
          <tbody>
            {list.map((it, idx) => (
              <tr key={it.id}>
                <td className="text-center">{idx + 1}</td>
                <td>
                  <strong>{it.item_code}</strong>
                </td>
                <td>{it.item_name}</td>
                <td>
                  <strong>{it.rack_location}</strong>
                </td>
                <td className="text-right tabular-nums">
                  <strong>
                    {it.qty} {it.unit}
                  </strong>
                </td>
                <td className="text-center">[ &nbsp; ]</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  if (format === 'A4') {
    return (
      <div className="slip-a4">
        <div className="mb-3 flex items-start justify-between border-b-2 border-ink pb-2.5">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png"
              alt="Logo Workshop PLTGU Cilegon"
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-lg object-cover"
            />
            <div>
              <p className="m-0 text-[15px] font-bold">PLTGU CILEGON - WORKSHOP SHOPPING LIST</p>
              <div className="text-xs text-[#555555]">Dokumen Pengambilan Tools & Material Workshop</div>
            </div>
          </div>
          <div className="text-right">
            <div className="tabular-nums text-[15px] font-bold">{req.request_code}</div>
            <div className="text-xs">
              {modeLabel} ({statusLabel(req.status)})
            </div>
          </div>
        </div>

        <div className="mb-2.5 grid grid-cols-2 gap-2 text-xs">
          <div>
            <strong>Pemohon:</strong> {req.requester_name}
          </div>
          <div>
            <strong>Tanggal/Jam:</strong> {formatDateTime(req.created_at)}
          </div>
          <div>
            <strong>Bidang / Tim:</strong> {req.department}
          </div>
          <div>
            <strong>No. Work Order:</strong> {req.work_order || '-'}
          </div>
          {toolItems.length > 0 && req.return_due_at && (
            <div className="col-span-2">
              <strong>Target Pengembalian Tools:</strong> {formatDateTime(req.return_due_at)}
            </div>
          )}
        </div>

        {req.notes && (
          <div className="mb-2.5 text-xs">
            <strong>Catatan:</strong> {req.notes}
          </div>
        )}

        {renderA4Group('TOOLS (PINJAM - WAJIB KEMBALI)', toolItems)}
        {renderA4Group('MATERIAL (HABIS PAKAI)', materialItems)}

        <div className="slip-signatures">
          <div>
            <div>Pemohon,</div>
            <div className="slip-sign-line">{req.requester_name}</div>
          </div>
          <div>
            <div>Penjaga Workshop,</div>
            <div className="slip-sign-line">(....................................)</div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="slip-thermal">
      <div className="flex flex-col items-center text-center">
        <img
          src="/logo.png"
          alt="Logo Workshop PLTGU Cilegon"
          width={36}
          height={36}
          className="mb-1.5 h-9 w-9 rounded-lg object-cover"
        />
        <div className="text-[13px] font-bold">WORKSHOP PLTGU CILEGON</div>
        <div className="text-[11px]">SHOPPING LIST TOOLS & MATERIAL</div>
      </div>
      <hr className="slip-divider" />
      <div>
        <strong>Kode:</strong> {req.request_code}
      </div>
      <div>
        <strong>Mode:</strong> {modeLabel}
      </div>
      <div>
        <strong>Waktu:</strong> {formatDateTime(req.created_at)}
      </div>
      <div>
        <strong>Pemohon:</strong> {req.requester_name}
      </div>
      <div>
        <strong>Bidang:</strong> {req.department}
      </div>
      {req.work_order && (
        <div>
          <strong>No. WO:</strong> {req.work_order}
        </div>
      )}
      {toolItems.length > 0 && req.return_due_at && (
        <div>
          <strong>Kembali Tools:</strong> {formatDateTime(req.return_due_at)}
        </div>
      )}
      {req.notes && (
        <div>
          <strong>Catatan:</strong> {req.notes}
        </div>
      )}

      {toolItems.length > 0 && (
        <>
          <hr className="slip-divider" />
          <div className="mb-1 text-[11px] font-bold">TOOLS (WAJIB KEMBALI)</div>
          {toolItems.map((it) => (
            <div key={it.id} className="mb-1.5">
              <div className="font-bold">{it.item_name}</div>
              <div className="flex justify-between text-[11px]">
                <span>
                  {it.item_code} | {it.rack_location}
                </span>
                <strong>
                  {it.qty} {it.unit}
                </strong>
              </div>
            </div>
          ))}
        </>
      )}

      {materialItems.length > 0 && (
        <>
          <hr className="slip-divider" />
          <div className="mb-1 text-[11px] font-bold">MATERIAL (HABIS PAKAI)</div>
          {materialItems.map((it) => (
            <div key={it.id} className="mb-1.5">
              <div className="font-bold">{it.item_name}</div>
              <div className="flex justify-between text-[11px]">
                <span>
                  {it.item_code} | {it.rack_location}
                </span>
                <strong>
                  {it.qty} {it.unit}
                </strong>
              </div>
            </div>
          ))}
        </>
      )}

      <hr className="slip-divider" />
      <div className="flex justify-between font-bold">
        <span>Total Item</span>
        <span>{req.items.length} baris</span>
      </div>
      <div className="mt-2.5 text-center text-[11px]">
        Silakan ambil barang sesuai lokasi rak. Kembalikan Tools sesuai jadwal.
      </div>
    </div>
  );
}

export function PrintModal({ request, format, onChangeFormat, onClose }: PrintModalProps) {
  useEffect(() => {
    if (!request) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [request, onClose]);

  if (!request) return null;

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-print-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#18161D]/55 p-5"
      >
        <div className="flex max-h-[92vh] w-full max-w-[820px] flex-col gap-4 overflow-y-auto rounded-[22px] bg-white p-6 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="modal-print-title" className="m-0 text-xl font-bold text-ink">
                Pratinjau Cetak Shopping List
              </h2>
              <p className="mt-1 text-[13px] text-ink-muted">
                Periksa daftar barang dan pilih ukuran kertas sebelum mencetak.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup jendela cetak"
              className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[10px] border border-line bg-white text-ink hover:bg-surface-muted"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex gap-1 rounded-xl bg-surface-muted p-1" role="group" aria-label="Format kertas cetak">
              <button
                type="button"
                onClick={() => onChangeFormat('THERMAL_80')}
                className={`min-h-10 rounded-[9px] px-3.5 text-[13px] font-semibold transition-colors ${
                  format === 'THERMAL_80' ? 'bg-white text-ink shadow-xs' : 'bg-transparent text-ink-muted'
                }`}
              >
                Struk Thermal 80mm
              </button>
              <button
                type="button"
                onClick={() => onChangeFormat('A4')}
                className={`min-h-10 rounded-[9px] px-3.5 text-[13px] font-semibold transition-colors ${
                  format === 'A4' ? 'bg-white text-ink shadow-xs' : 'bg-transparent text-ink-muted'
                }`}
              >
                Kertas A4 / A5
              </button>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-ink px-[18px] text-sm font-semibold text-white transition-colors hover:bg-[#35323C]"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path
                  d="M6 9V4H18V9M6 18H4V11H20V18H18M6 14H18V20H6V14Z"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              </svg>
              <span>Cetak Sekarang</span>
            </button>
          </div>

          <div className="flex max-h-[55vh] justify-center overflow-auto rounded-[18px] border border-line bg-canvas p-5">
            <SlipDocument req={request} format={format} />
          </div>
        </div>
      </div>

      {/* Print-only area */}
      <div id="print-area" aria-hidden="true">
        <SlipDocument req={request} format={format} />
      </div>
    </>
  );
}
