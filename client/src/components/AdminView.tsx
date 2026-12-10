import { useCallback, useEffect, useState } from 'react';
import { apiFetch, formatDateTime, getAuthToken, statusBadgeClasses, statusLabel } from '../lib/api';
import type { CatalogItem, ItemType, KioskUser, PrintFormat, RequestMode, ServerInfo, WorkshopRequest } from '../types';
import { ReportsPanel } from './ReportsPanel';

interface AdminViewProps {
  refreshSignal: number;
  preferredFormat: PrintFormat;
  currentUser: KioskUser | null;
  onAuthLogin: (user: KioskUser, token: string) => void;
  onAuthLogout: () => void;
  onGoKiosk: () => void;
  onChangePreferredFormat: (fmt: PrintFormat) => void;
  onOpenPrint: (req: WorkshopRequest) => void;
  onCatalogMutated: () => Promise<void>;
  showToast: (message: string, type?: 'info' | 'success' | 'error') => void;
}

interface ItemFormState {
  id: number | null;
  code: string;
  type: ItemType;
  name: string;
  category: string;
  rack_location: string;
  stock: number;
  min_stock: number;
  unit: string;
  description: string;
  image_url: string;
  active: boolean;
}

const EMPTY_FORM: ItemFormState = {
  id: null,
  code: '',
  type: 'TOOLS',
  name: '',
  category: '',
  rack_location: '',
  stock: 1,
  min_stock: 1,
  unit: 'Unit',
  description: '',
  image_url: '',
  active: true
};

interface UserFormState {
  id: number | null;
  nip: string;
  name: string;
  department: string;
  role: 'USER' | 'ADMIN';
  password: string;
  active: boolean;
}

const EMPTY_USER_FORM: UserFormState = {
  id: null,
  nip: '',
  name: '',
  department: 'Pemeliharaan Mekanik',
  role: 'USER',
  password: '',
  active: true
};

const USER_DEPARTMENTS = [
  'Pemeliharaan Mekanik',
  'Pemeliharaan Listrik',
  'Pemeliharaan Kontrol & Instrumen',
  'Operasi Unit',
  'K3L & Lingkungan',
  'Engineering & Reliability',
  'Mitra / Kontraktor'
];

export function AdminView({
  refreshSignal,
  preferredFormat,
  currentUser,
  onAuthLogin,
  onAuthLogout,
  onGoKiosk,
  onChangePreferredFormat,
  onOpenPrint,
  onCatalogMutated,
  showToast
}: AdminViewProps) {
  const isAdmin = currentUser?.role === 'ADMIN';
  const [adminLoginNip, setAdminLoginNip] = useState('');
  const [adminLoginPass, setAdminLoginPass] = useState('');
  const [adminLoginError, setAdminLoginError] = useState<string | null>(null);
  const [adminLoggingIn, setAdminLoggingIn] = useState(false);

  const [tab, setTab] = useState<'catalog' | 'history' | 'reports' | 'users' | 'network'>('catalog');
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [requests, setRequests] = useState<WorkshopRequest[]>([]);
  const [users, setUsers] = useState<KioskUser[]>([]);
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [catalogType, setCatalogType] = useState<'ALL' | ItemType>('ALL');
  const [catalogQuery, setCatalogQuery] = useState('');
  const [historyMode, setHistoryMode] = useState<'ALL' | RequestMode>('ALL');
  const [historyQuery, setHistoryQuery] = useState('');
  const [userQuery, setUserQuery] = useState('');

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [formState, setFormState] = useState<ItemFormState>(EMPTY_FORM);
  const [savingItem, setSavingItem] = useState(false);
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [userForm, setUserForm] = useState<UserFormState>(EMPTY_USER_FORM);
  const [savingUser, setSavingUser] = useState(false);
  const [detailRequest, setDetailRequest] = useState<WorkshopRequest | null>(null);

  const loadData = useCallback(async () => {
    if (!isAdmin) return;
    setError(null);
    setLoading(true);
    try {
      const [itemsRes, reqRes, usersRes, infoRes] = await Promise.all([
        apiFetch<{ items: CatalogItem[] }>('/api/items?includeInactive=1'),
        apiFetch<{ requests: WorkshopRequest[] }>('/api/requests'),
        apiFetch<{ users: KioskUser[] }>('/api/users'),
        apiFetch<ServerInfo>('/api/info')
      ]);
      setItems(itemsRes.items || []);
      setRequests(reqRes.requests || []);
      setUsers(usersRes.users || []);
      setInfo(infoRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data admin.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      loadData();
    }
  }, [isAdmin, loadData, refreshSignal]);

  async function handleAdminLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!adminLoginNip.trim() || !adminLoginPass.trim()) {
      setAdminLoginError('NIP / Username dan PIN / Password wajib diisi.');
      return;
    }
    setAdminLoggingIn(true);
    setAdminLoginError(null);
    try {
      const res = await apiFetch<{ user: KioskUser; token: string }>('/api/auth/login', {
        method: 'POST',
        body: { nip: adminLoginNip.trim(), password: adminLoginPass.trim() }
      });
      if (res.user.role !== 'ADMIN') {
        setAdminLoginError(
          `Akses ditolak. Akun "${res.user.name}" memiliki role ${res.user.role}, bukan ADMIN.`
        );
        return;
      }
      setAdminLoginNip('');
      setAdminLoginPass('');
      onAuthLogin(res.user, res.token);
      showToast(`Login Admin berhasil. Selamat datang, ${res.user.name}.`, 'success');
    } catch (err) {
      setAdminLoginError(err instanceof Error ? err.message : 'Login Admin gagal.');
    } finally {
      setAdminLoggingIn(false);
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setItemModalOpen(false);
        setUserModalOpen(false);
        setDetailRequest(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  function openAddUserModal() {
    setUserForm(EMPTY_USER_FORM);
    setUserModalOpen(true);
  }

  function openEditUserModal(u: KioskUser) {
    setUserForm({
      id: u.id,
      nip: u.nip,
      name: u.name,
      department: u.department,
      role: u.role,
      password: '',
      active: Boolean(u.active)
    });
    setUserModalOpen(true);
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    setSavingUser(true);
    try {
      const payload: Record<string, unknown> = {
        nip: userForm.nip.trim(),
        name: userForm.name.trim(),
        department: userForm.department.trim(),
        role: userForm.role,
        active: userForm.active ? 1 : 0
      };
      if (userForm.password.trim()) {
        payload.password = userForm.password.trim();
      }
      if (userForm.id) {
        await apiFetch(`/api/users/${userForm.id}`, { method: 'PUT', body: payload });
        showToast('Data pengguna berhasil diperbarui.', 'success');
      } else {
        await apiFetch('/api/users', { method: 'POST', body: payload });
        showToast('Pengguna baru berhasil ditambahkan.', 'success');
      }
      setUserModalOpen(false);
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan pengguna.', 'error');
    } finally {
      setSavingUser(false);
    }
  }

  async function handleDeleteUser(u: KioskUser) {
    if (!window.confirm(`Hapus pengguna "${u.name}" (${u.nip})?`)) return;
    try {
      await apiFetch(`/api/users/${u.id}`, { method: 'DELETE' });
      showToast(`Pengguna ${u.nip} dihapus.`, 'success');
      await loadData();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus pengguna.', 'error');
    }
  }

  function openAddModal() {
    setFormState(EMPTY_FORM);
    setItemModalOpen(true);
  }

  function openEditModal(item: CatalogItem) {
    setFormState({
      id: item.id,
      code: item.code,
      type: item.type,
      name: item.name,
      category: item.category,
      rack_location: item.rack_location,
      stock: item.stock,
      min_stock: item.min_stock,
      unit: item.unit,
      description: item.description || '',
      image_url: item.image_url || '',
      active: Boolean(item.active)
    });
    setItemModalOpen(true);
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    setSavingItem(true);
    try {
      const payload = {
        code: formState.code.trim(),
        type: formState.type,
        name: formState.name.trim(),
        category: formState.category.trim(),
        rack_location: formState.rack_location.trim(),
        stock: Number(formState.stock),
        min_stock: Number(formState.min_stock),
        unit: formState.unit.trim(),
        description: formState.description.trim(),
        image_url: formState.image_url.trim(),
        active: formState.active ? 1 : 0
      };

      if (formState.id) {
        await apiFetch(`/api/items/${formState.id}`, { method: 'PUT', body: payload });
        showToast('Data barang berhasil diperbarui.', 'success');
      } else {
        await apiFetch('/api/items', { method: 'POST', body: payload });
        showToast('Barang baru berhasil ditambahkan ke katalog.', 'success');
      }
      setItemModalOpen(false);
      await loadData();
      await onCatalogMutated();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan barang.', 'error');
    } finally {
      setSavingItem(false);
    }
  }

  async function handleDeleteItem(item: CatalogItem) {
    if (!window.confirm(`Hapus permanen "${item.name}" (${item.code}) dari katalog?`)) return;
    try {
      await apiFetch(`/api/items/${item.id}`, { method: 'DELETE' });
      showToast(`Barang ${item.code} dihapus.`, 'success');
      await loadData();
      await onCatalogMutated();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus barang.', 'error');
    }
  }

  const filteredItems = items.filter((it) => {
    if (catalogType !== 'ALL' && it.type !== catalogType) return false;
    if (catalogQuery.trim()) {
      const q = catalogQuery.trim().toLowerCase();
      return (
        it.code.toLowerCase().includes(q) ||
        it.name.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q) ||
        it.rack_location.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredRequests = requests.filter((r) => {
    if (historyMode !== 'ALL' && r.mode !== historyMode) return false;
    if (historyQuery.trim()) {
      const q = historyQuery.trim().toLowerCase();
      return (
        r.request_code.toLowerCase().includes(q) ||
        r.requester_name.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        (r.work_order || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const urls = info?.urls || {
    kiosk: `${window.location.origin}/#kiosk`,
    standby: `${window.location.origin}/#standby`,
    admin: `${window.location.origin}/#admin`
  };

  if (!currentUser) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-160px)] max-w-[440px] flex-col justify-center py-4">
        <div className="rounded-[26px] border border-line bg-white p-7 shadow-[0_12px_32px_rgba(34,32,38,0.08)]">
          <div className="mb-5">
            <h2 className="m-0 text-2xl font-bold tracking-[-0.02em] text-ink">Login Admin Workshop</h2>
            <p className="mt-1.5 mb-0 text-[13px] text-ink-muted">
              Halaman Admin hanya dapat diakses oleh akun dengan role <strong>ADMIN</strong>.
            </p>
          </div>

          <form onSubmit={handleAdminLoginSubmit} className="flex flex-col gap-3.5" noValidate>
            {adminLoginError && (
              <div
                role="alert"
                className="rounded-xl border border-[#F3C2BF] bg-[#FCECEA] px-3.5 py-2.5 text-[13px] font-semibold text-[#A9332F]"
              >
                {adminLoginError}
              </div>
            )}

            <div>
              <label htmlFor="admin-login-nip" className="mb-1.5 block text-[13px] font-semibold text-ink">
                NIP / Username Admin *
              </label>
              <input
                id="admin-login-nip"
                type="text"
                autoComplete="username"
                required
                value={adminLoginNip}
                onChange={(e) => setAdminLoginNip(e.target.value)}
                placeholder="Masukkan username admin"
                className="min-h-[48px] w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-[15px] text-ink focus:border-accent focus:bg-white"
              />
            </div>

            <div>
              <label htmlFor="admin-login-pass" className="mb-1.5 block text-[13px] font-semibold text-ink">
                PIN / Password *
              </label>
              <input
                id="admin-login-pass"
                type="password"
                autoComplete="current-password"
                required
                value={adminLoginPass}
                onChange={(e) => setAdminLoginPass(e.target.value)}
                placeholder="Masukkan PIN atau Password"
                className="min-h-[48px] w-full rounded-xl border border-line bg-canvas px-3.5 py-2.5 text-[15px] text-ink focus:border-accent focus:bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={adminLoggingIn}
              className="mt-1 min-h-[52px] w-full rounded-full bg-ink px-6 text-[15px] font-bold text-white transition-colors hover:bg-[#35323C] disabled:opacity-50"
            >
              {adminLoggingIn ? 'Memverifikasi...' : 'Masuk ke Admin'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (currentUser.role !== 'ADMIN') {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-160px)] max-w-[480px] flex-col justify-center py-4">
        <div className="rounded-[26px] border border-line bg-white p-7 text-center shadow-[0_12px_32px_rgba(34,32,38,0.08)]">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-[#FCECEA] text-[#A9332F]">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="4" y="11" width="16" height="10" rx="2" stroke="currentColor" strokeWidth="2.2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </div>
          <h2 className="m-0 text-xl font-bold text-ink">Akses Ditolak (Khusus Admin)</h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">
            Anda sedang masuk sebagai <strong>{currentUser.name}</strong> ({currentUser.nip}) dengan role{' '}
            <strong>{currentUser.role}</strong>. Halaman ini hanya dapat dibuka oleh akun ber-role <strong>ADMIN</strong>.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={onGoKiosk}
              className="min-h-[46px] rounded-xl border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-surface-muted"
            >
              Kembali ke Kiosk
            </button>
            <button
              type="button"
              onClick={() => {
                onAuthLogout();
                showToast('Sesi ditutup. Silakan login menggunakan akun Admin.', 'info');
              }}
              className="min-h-[46px] rounded-xl bg-ink px-4 text-sm font-semibold text-white hover:bg-[#35323C]"
            >
              Keluar & Login sebagai Admin
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex gap-1 rounded-[14px] bg-surface-muted p-1" role="tablist" aria-label="Menu Admin Workshop">
          {(
            [
              { key: 'catalog', label: 'Katalog Tools & Material' },
              { key: 'history', label: 'Riwayat Transaksi' },
              { key: 'reports', label: 'Laporan' },
              { key: 'users', label: `Kelola Pengguna (${users.length})` },
              { key: 'network', label: 'Jaringan LAN & Cetak' }
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`min-h-[44px] rounded-[10px] px-4 text-sm font-semibold transition-colors ${
                tab === t.key
                  ? 'bg-white text-ink shadow-[0_2px_6px_rgba(34,32,38,0.08)]'
                  : 'bg-transparent text-ink-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-line bg-white px-3.5 text-sm">
            <span className="font-bold text-ink">{currentUser.name}</span>
            <span className="rounded-md bg-ink px-2 py-0.5 text-[11px] font-bold text-white">ADMIN</span>
          </div>
          <button
            type="button"
            onClick={() => {
              onAuthLogout();
              showToast('Anda telah keluar dari sesi Admin.', 'info');
            }}
            className="min-h-[44px] rounded-xl border border-[#F3C2BF] bg-[#FCECEA] px-3.5 text-sm font-semibold text-[#A9332F] hover:bg-[#F9D8D6]"
          >
            Keluar
          </button>
        </div>
      </div>

      {loading && items.length === 0 ? (
        <div className="flex flex-col items-center gap-2.5 rounded-[22px] border border-dashed border-line bg-white px-6 py-10 text-center">
          <h3 className="m-0 text-[17px] font-bold">Memuat data Admin...</h3>
          <p className="m-0 max-w-[440px] text-sm text-ink-muted">
            Mengambil katalog barang, riwayat transaksi, dan info jaringan.
          </p>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center gap-3 rounded-[22px] border border-dashed border-line bg-white px-6 py-10 text-center">
          <h3 className="m-0 text-[17px] font-bold">Gagal memuat data Admin</h3>
          <p className="m-0 max-w-[440px] text-sm text-ink-muted">{error}</p>
          <button
            type="button"
            onClick={loadData}
            className="min-h-[46px] rounded-xl bg-ink px-[18px] text-sm font-semibold text-white hover:bg-[#35323C]"
          >
            Coba Lagi
          </button>
        </div>
      ) : tab === 'catalog' ? (
        <div className="rounded-[22px] border border-line bg-white p-5 shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex gap-1 rounded-[14px] bg-surface-muted p-1">
              {(['ALL', 'TOOLS', 'MATERIAL'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCatalogType(t)}
                  className={`min-h-[44px] rounded-[10px] px-4 text-sm font-semibold transition-colors ${
                    catalogType === t
                      ? 'bg-white text-ink shadow-[0_2px_6px_rgba(34,32,38,0.08)]'
                      : 'bg-transparent text-ink-muted'
                  }`}
                >
                  {t === 'ALL' ? `Semua (${items.length})` : t === 'TOOLS' ? 'Tools' : 'Material'}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[220px]">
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
                  value={catalogQuery}
                  onChange={(e) => setCatalogQuery(e.target.value)}
                  placeholder="Cari kode, nama, atau rak..."
                  aria-label="Cari katalog barang"
                  className="h-[46px] w-full rounded-xl border border-line bg-surface-muted pr-3.5 pl-10 text-ink focus:border-accent focus:bg-white"
                />
              </div>

              <button
                type="button"
                onClick={openAddModal}
                className="min-h-[46px] rounded-xl bg-ink px-[18px] text-sm font-semibold text-white hover:bg-[#35323C]"
              >
                + Tambah Barang
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs font-bold text-ink-muted">
                  <th className="px-3 py-3">Kode</th>
                  <th className="px-3 py-3">Nama Barang</th>
                  <th className="px-3 py-3">Jenis</th>
                  <th className="px-3 py-3">Kategori</th>
                  <th className="px-3 py-3">Rak</th>
                  <th className="px-3 py-3">Stok</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-7 text-center text-ink-muted">
                      Belum ada barang yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((it) => (
                    <tr key={it.id} className="border-b border-line last:border-b-0">
                      <td className="tabular-nums px-3 py-3 font-bold">{it.code}</td>
                      <td className="px-3 py-3">
                        <div className="font-bold">{it.name}</div>
                        <div className="text-xs text-ink-muted">{it.description}</div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                            it.type === 'TOOLS'
                              ? 'bg-accent-soft text-ink'
                              : 'border border-[#ECD6C2] bg-warm-tint text-[#6B4423]'
                          }`}
                        >
                          {it.type}
                        </span>
                      </td>
                      <td className="px-3 py-3">{it.category}</td>
                      <td className="tabular-nums px-3 py-3">{it.rack_location}</td>
                      <td className="tabular-nums px-3 py-3">
                        <strong>{it.stock}</strong> {it.unit}
                      </td>
                      <td className="px-3 py-3">{it.active ? 'Aktif' : 'Nonaktif'}</td>
                      <td className="px-3 py-3">
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(it)}
                            className="min-h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteItem(it)}
                            className="min-h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'history' ? (
        <div className="rounded-[22px] border border-line bg-white p-5 shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex gap-1 rounded-[14px] bg-surface-muted p-1">
              {(
                [
                  { key: 'ALL', label: `Semua (${requests.length})` },
                  { key: 'SELF_PICKUP', label: 'Ambil Sendiri' },
                  { key: 'REQUEST', label: 'Kirim Request' }
                ] as const
              ).map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setHistoryMode(m.key)}
                  className={`min-h-[44px] rounded-[10px] px-4 text-sm font-semibold transition-colors ${
                    historyMode === m.key
                      ? 'bg-white text-ink shadow-[0_2px_6px_rgba(34,32,38,0.08)]'
                      : 'bg-transparent text-ink-muted'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[220px]">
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
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  placeholder="Cari kode, nama, atau WO..."
                  aria-label="Cari riwayat transaksi"
                  className="h-[46px] w-full rounded-xl border border-line bg-surface-muted pr-3.5 pl-10 text-ink focus:border-accent focus:bg-white"
                />
              </div>

              <a
                href={`/api/requests/export.csv?token=${encodeURIComponent(getAuthToken())}`}
                download
                className="inline-flex min-h-[46px] items-center rounded-xl border border-line bg-white px-[18px] text-sm font-semibold text-ink no-underline hover:bg-surface-muted"
              >
                Ekspor CSV
              </a>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs font-bold text-ink-muted">
                  <th className="px-3 py-3">Kode</th>
                  <th className="px-3 py-3">Waktu</th>
                  <th className="px-3 py-3">Pemohon</th>
                  <th className="px-3 py-3">Mode</th>
                  <th className="px-3 py-3">No. WO</th>
                  <th className="px-3 py-3">Item</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredRequests.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-3 py-7 text-center text-ink-muted">
                      Belum ada riwayat transaksi yang sesuai.
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map((r) => (
                    <tr key={r.id} className="border-b border-line last:border-b-0">
                      <td className="tabular-nums px-3 py-3 font-bold">{r.request_code}</td>
                      <td className="tabular-nums px-3 py-3">{formatDateTime(r.created_at)}</td>
                      <td className="px-3 py-3">
                        <div className="font-bold">{r.requester_name}</div>
                        <div className="text-xs text-ink-muted">{r.department}</div>
                      </td>
                      <td className="px-3 py-3">
                        {r.mode === 'SELF_PICKUP' ? 'Ambil Sendiri' : 'Kirim Request'}
                      </td>
                      <td className="tabular-nums px-3 py-3">{r.work_order || '-'}</td>
                      <td className="tabular-nums px-3 py-3">{r.items.length} jenis</td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${statusBadgeClasses(
                            r.status
                          )}`}
                        >
                          {statusLabel(r.status)}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailRequest(r)}
                            className="min-h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                          >
                            Detail
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenPrint(r)}
                            className="min-h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                          >
                            Cetak
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : tab === 'reports' ? (
        <ReportsPanel showToast={showToast} />
      ) : tab === 'users' ? (
        <div className="rounded-[22px] border border-line bg-white p-5 shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="m-0 text-lg font-bold">Daftar Akun Login Kiosk</h2>
              <p className="mt-0.5 mb-0 text-[13px] text-ink-muted">
                Kelola NIP / Username dan PIN untuk pemohon yang dapat mengakses Shopping List di layar Kiosk.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative min-w-[220px]">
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
                  value={userQuery}
                  onChange={(e) => setUserQuery(e.target.value)}
                  placeholder="Cari NIP, nama, atau bidang..."
                  aria-label="Cari pengguna"
                  className="h-[46px] w-full rounded-xl border border-line bg-surface-muted pr-3.5 pl-10 text-ink focus:border-accent focus:bg-white"
                />
              </div>

              <button
                type="button"
                onClick={openAddUserModal}
                className="min-h-[46px] rounded-xl bg-ink px-[18px] text-sm font-semibold text-white hover:bg-[#35323C]"
              >
                + Tambah Pengguna
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs font-bold text-ink-muted">
                  <th className="px-3 py-3">NIP / Username</th>
                  <th className="px-3 py-3">Nama Lengkap</th>
                  <th className="px-3 py-3">Bidang / Tim</th>
                  <th className="px-3 py-3">Role</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {users
                  .filter((u) => {
                    if (!userQuery.trim()) return true;
                    const q = userQuery.trim().toLowerCase();
                    return (
                      u.nip.toLowerCase().includes(q) ||
                      u.name.toLowerCase().includes(q) ||
                      u.department.toLowerCase().includes(q)
                    );
                  })
                  .map((u) => (
                    <tr key={u.id} className="border-b border-line last:border-b-0">
                      <td className="tabular-nums px-3 py-3 font-bold">{u.nip}</td>
                      <td className="px-3 py-3 font-semibold">{u.name}</td>
                      <td className="px-3 py-3">{u.department}</td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                            u.role === 'ADMIN' ? 'bg-ink text-white' : 'bg-accent-soft text-ink'
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>
                      <td className="px-3 py-3">{u.active ? 'Aktif' : 'Nonaktif'}</td>
                      <td className="px-3 py-3">
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditUserModal(u)}
                            className="min-h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u)}
                            className="min-h-9 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-[22px] border border-line bg-white p-5 shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
            <h2 className="m-0 mb-1.5 text-lg font-bold">Alamat Layar di Jaringan Lokal (LAN)</h2>
            <p className="m-0 mb-3 text-[13px] text-ink-muted">
              Buka alamat berikut pada perangkat tablet/PC di depan pintu (Kiosk) dan di dalam ruangan penjaga workshop (Standby).
            </p>

            {(
              [
                { label: 'Layar Kiosk (Depan Pintu Workshop)', url: urls.kiosk },
                { label: 'Layar Penjaga Standby (Dalam Workshop)', url: urls.standby },
                { label: 'Layar Admin & Riwayat', url: urls.admin }
              ] as const
            ).map((entry) => (
              <div key={entry.label} className="mt-3">
                <strong className="text-sm">{entry.label}</strong>
                <div className="mt-1.5 flex items-center justify-between gap-2.5 rounded-xl border border-line bg-canvas px-3.5 py-2.5">
                  <code className="break-all font-mono text-[13px]">{entry.url}</code>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(entry.url);
                        showToast('Alamat URL disalin ke clipboard.', 'success');
                      } catch {
                        showToast('Salin manual dari kotak alamat.', 'error');
                      }
                    }}
                    className="min-h-9 shrink-0 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink hover:bg-surface-muted"
                  >
                    Salin
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-[22px] border border-line bg-white p-5 shadow-[0_2px_10px_rgba(34,32,38,0.03)]">
            <h2 className="m-0 mb-1.5 text-lg font-bold">Pengaturan Default Cetak Kiosk</h2>
            <p className="m-0 mb-3.5 text-[13px] text-ink-muted">
              Pilih ukuran kertas bawaan saat pemohon memilih "Ambil Sendiri" di perangkat ini.
            </p>

            <div className="mb-4 inline-flex gap-1 rounded-xl bg-surface-muted p-1">
              <button
                type="button"
                onClick={() => {
                  onChangePreferredFormat('THERMAL_80');
                  showToast('Format cetak default diperbarui ke Thermal 80mm.', 'success');
                }}
                className={`min-h-10 rounded-[9px] px-3.5 text-[13px] font-semibold ${
                  preferredFormat === 'THERMAL_80' ? 'bg-white text-ink shadow-xs' : 'bg-transparent text-ink-muted'
                }`}
              >
                Struk Thermal 80mm
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangePreferredFormat('A4');
                  showToast('Format cetak default diperbarui ke Kertas A4 / A5.', 'success');
                }}
                className={`min-h-10 rounded-[9px] px-3.5 text-[13px] font-semibold ${
                  preferredFormat === 'A4' ? 'bg-white text-ink shadow-xs' : 'bg-transparent text-ink-muted'
                }`}
              >
                Kertas A4 / A5
              </button>
            </div>

            <div className="rounded-xl bg-canvas p-3.5 text-[13px]">
              <div>
                <strong>Port Server:</strong> <span className="tabular-nums">{info?.port ?? 3000}</span>
              </div>
              <div className="mt-1">
                <strong>Layar Terhubung (Socket.IO):</strong>{' '}
                <span className="tabular-nums">{info?.connected_clients ?? '-'} perangkat</span>
              </div>
              <div className="mt-1">
                <strong>Interface LAN Terdeteksi:</strong>{' '}
                {info?.lan_addresses?.length
                  ? info.lan_addresses.map((a) => `${a.interface} (${a.address})`).join(', ')
                  : 'Hanya localhost'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create / Edit Catalog Item */}
      {itemModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-item-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setItemModalOpen(false);
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#18161D]/55 p-5"
        >
          <div className="flex max-h-[92vh] w-full max-w-[580px] flex-col gap-4 overflow-y-auto rounded-[22px] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="modal-item-title" className="m-0 text-xl font-bold">
                  {formState.id ? `Edit Barang (${formState.code})` : 'Tambah Barang Katalog'}
                </h2>
                <p className="mt-1 text-[13px] text-ink-muted">
                  Lengkapi detail tools atau material workshop.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                aria-label="Tutup form barang"
                className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[10px] border border-line bg-white text-ink hover:bg-surface-muted"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="item-code" className="mb-1 block text-[13px] font-semibold">
                    Kode Barang *
                  </label>
                  <input
                    id="item-code"
                    type="text"
                    required
                    value={formState.code}
                    onChange={(e) => setFormState({ ...formState, code: e.target.value })}
                    placeholder="Mis. TL-009"
                    className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="item-type" className="mb-1 block text-[13px] font-semibold">
                    Jenis *
                  </label>
                  <select
                    id="item-type"
                    value={formState.type}
                    onChange={(e) => setFormState({ ...formState, type: e.target.value as ItemType })}
                    className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                  >
                    <option value="TOOLS">TOOLS</option>
                    <option value="MATERIAL">MATERIAL</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="item-name" className="mb-1 block text-[13px] font-semibold">
                  Nama Barang *
                </label>
                <input
                  id="item-name"
                  type="text"
                  required
                  value={formState.name}
                  onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                  placeholder="Nama tools atau material"
                  className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="item-category" className="mb-1 block text-[13px] font-semibold">
                    Kategori *
                  </label>
                  <input
                    id="item-category"
                    type="text"
                    required
                    value={formState.category}
                    onChange={(e) => setFormState({ ...formState, category: e.target.value })}
                    placeholder="Mis. Hand Tools, Sealing"
                    className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="item-rack" className="mb-1 block text-[13px] font-semibold">
                    Lokasi Rak *
                  </label>
                  <input
                    id="item-rack"
                    type="text"
                    required
                    value={formState.rack_location}
                    onChange={(e) => setFormState({ ...formState, rack_location: e.target.value })}
                    placeholder="Mis. Rak A-03"
                    className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="item-stock" className="mb-1 block text-[13px] font-semibold">
                    Stok Saat Ini *
                  </label>
                  <input
                    id="item-stock"
                    type="number"
                    min={0}
                    required
                    value={formState.stock}
                    onChange={(e) => setFormState({ ...formState, stock: Number(e.target.value) })}
                    className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="item-min-stock" className="mb-1 block text-[13px] font-semibold">
                    Min. Stok
                  </label>
                  <input
                    id="item-min-stock"
                    type="number"
                    min={0}
                    value={formState.min_stock}
                    onChange={(e) => setFormState({ ...formState, min_stock: Number(e.target.value) })}
                    className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="item-unit" className="mb-1 block text-[13px] font-semibold">
                    Satuan *
                  </label>
                  <input
                    id="item-unit"
                    type="text"
                    required
                    value={formState.unit}
                    onChange={(e) => setFormState({ ...formState, unit: e.target.value })}
                    placeholder="Unit / Pcs / Set"
                    className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="item-desc" className="mb-1 block text-[13px] font-semibold">
                  Keterangan Singkat
                </label>
                <textarea
                  id="item-desc"
                  rows={2}
                  value={formState.description}
                  onChange={(e) => setFormState({ ...formState, description: e.target.value })}
                  placeholder="Spesifikasi atau catatan penggunaan"
                  className="w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                />
              </div>

              <div>
                <label htmlFor="item-image-url" className="mb-1 block text-[13px] font-semibold">
                  URL Foto Barang (Opsional)
                </label>
                <input
                  id="item-image-url"
                  type="text"
                  value={formState.image_url}
                  onChange={(e) => setFormState({ ...formState, image_url: e.target.value })}
                  placeholder="https://... atau /images/kunci.jpg"
                  className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                />
              </div>

              <label className="inline-flex items-center gap-2.5 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={formState.active}
                  onChange={(e) => setFormState({ ...formState, active: e.target.checked })}
                  className="h-5 w-5 accent-accent"
                />
                <span>Tampilkan barang di layar Kiosk (Aktif)</span>
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  className="min-h-[46px] rounded-xl border border-line bg-white px-[18px] text-sm font-semibold text-ink hover:bg-surface-muted"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="min-h-[46px] rounded-xl bg-ink px-[18px] text-sm font-semibold text-white hover:bg-[#35323C] disabled:opacity-50"
                >
                  {savingItem ? 'Menyimpan...' : 'Simpan Barang'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Transaction Detail */}
      {detailRequest && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-detail-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailRequest(null);
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#18161D]/55 p-5"
        >
          <div className="flex max-h-[92vh] w-full max-w-[580px] flex-col gap-4 overflow-y-auto rounded-[22px] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="modal-detail-title" className="m-0 text-xl font-bold">
                  Detail Shopping List
                </h2>
                <p className="mt-1 text-[13px] text-ink-muted">
                  {detailRequest.request_code} | {formatDateTime(detailRequest.created_at)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailRequest(null)}
                aria-label="Tutup detail"
                className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[10px] border border-line bg-white text-ink hover:bg-surface-muted"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-canvas p-4 text-sm">
              <div>
                <strong>Pemohon:</strong> {detailRequest.requester_name} ({detailRequest.department})
              </div>
              <div>
                <strong>Mode:</strong>{' '}
                {detailRequest.mode === 'SELF_PICKUP' ? 'Ambil Sendiri (Cetak)' : 'Kirim Request ke Standby'}
              </div>
              <div>
                <strong>Status:</strong> {statusLabel(detailRequest.status)}
              </div>
              <div>
                <strong>No. WO:</strong> {detailRequest.work_order || '-'}
              </div>
              {detailRequest.notes && (
                <div>
                  <strong>Catatan:</strong> {detailRequest.notes}
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs font-bold text-ink-muted">
                    <th className="px-2.5 py-2">Kode</th>
                    <th className="px-2.5 py-2">Nama Barang</th>
                    <th className="px-2.5 py-2">Lokasi Rak</th>
                    <th className="px-2.5 py-2">Jumlah</th>
                  </tr>
                </thead>
                <tbody>
                  {detailRequest.items.map((it) => (
                    <tr key={it.id} className="border-b border-line last:border-b-0">
                      <td className="tabular-nums px-2.5 py-2 font-bold">{it.item_code}</td>
                      <td className="px-2.5 py-2">{it.item_name}</td>
                      <td className="px-2.5 py-2">{it.rack_location}</td>
                      <td className="tabular-nums px-2.5 py-2 font-bold">
                        {it.qty} {it.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => {
                  const req = detailRequest;
                  setDetailRequest(null);
                  onOpenPrint(req);
                }}
                className="min-h-[46px] rounded-xl border border-line bg-white px-[18px] text-sm font-semibold text-ink hover:bg-surface-muted"
              >
                Cetak Ulang
              </button>
              <button
                type="button"
                onClick={() => setDetailRequest(null)}
                className="min-h-[46px] rounded-xl bg-ink px-[18px] text-sm font-semibold text-white hover:bg-[#35323C]"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create / Edit User */}
      {userModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-user-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setUserModalOpen(false);
          }}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#18161D]/55 p-5"
        >
          <div className="flex max-h-[92vh] w-full max-w-[520px] flex-col gap-4 overflow-y-auto rounded-[22px] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="modal-user-title" className="m-0 text-xl font-bold">
                  {userForm.id ? `Edit Pengguna (${userForm.nip})` : 'Tambah Pengguna Kiosk'}
                </h2>
                <p className="mt-1 text-[13px] text-ink-muted">
                  Akun ini digunakan untuk login sebelum memulai Shopping List.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                aria-label="Tutup form pengguna"
                className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-[10px] border border-line bg-white text-ink hover:bg-surface-muted"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="user-nip" className="mb-1 block text-[13px] font-semibold">
                    NIP / Username *
                  </label>
                  <input
                    id="user-nip"
                    type="text"
                    required
                    value={userForm.nip}
                    onChange={(e) => setUserForm({ ...userForm, nip: e.target.value })}
                    placeholder="Mis. 891234 atau budi"
                    className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="user-role" className="mb-1 block text-[13px] font-semibold">
                    Role *
                  </label>
                  <select
                    id="user-role"
                    value={userForm.role}
                    onChange={(e) => setUserForm({ ...userForm, role: e.target.value as 'USER' | 'ADMIN' })}
                    className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                  >
                    <option value="USER">USER</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="user-name" className="mb-1 block text-[13px] font-semibold">
                  Nama Lengkap *
                </label>
                <input
                  id="user-name"
                  type="text"
                  required
                  value={userForm.name}
                  onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                  placeholder="Nama pegawai"
                  className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                />
              </div>

              <div>
                <label htmlFor="user-dept" className="mb-1 block text-[13px] font-semibold">
                  Bidang / Tim *
                </label>
                <select
                  id="user-dept"
                  value={userForm.department}
                  onChange={(e) => setUserForm({ ...userForm, department: e.target.value })}
                  className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                >
                  {USER_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="user-password" className="mb-1 block text-[13px] font-semibold">
                  {userForm.id ? 'PIN / Password Baru (kosongkan jika tidak diubah)' : 'PIN / Password *'}
                </label>
                <input
                  id="user-password"
                  type="password"
                  required={!userForm.id}
                  minLength={4}
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  placeholder="Minimal 4 karakter"
                  className="min-h-[44px] w-full rounded-[10px] border border-line bg-canvas px-3 py-2 text-ink"
                />
              </div>

              <label className="inline-flex items-center gap-2.5 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={userForm.active}
                  onChange={(e) => setUserForm({ ...userForm, active: e.target.checked })}
                  className="h-5 w-5 accent-accent"
                />
                <span>Akun Aktif (bisa login di Kiosk)</span>
              </label>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setUserModalOpen(false)}
                  className="min-h-[46px] rounded-xl border border-line bg-white px-[18px] text-sm font-semibold text-ink hover:bg-surface-muted"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="min-h-[46px] rounded-xl bg-ink px-[18px] text-sm font-semibold text-white hover:bg-[#35323C] disabled:opacity-50"
                >
                  {savingUser ? 'Menyimpan...' : 'Simpan Pengguna'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
