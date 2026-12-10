require('dotenv').config();
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');
const db = require('./db');
const reports = require('./reports');

const AUTH_SECRET =
  process.env.AUTH_SECRET ||
  crypto.createHash('sha256').update(process.env.DATABASE_URL || 'pltgu-workshop-secret').digest('hex');
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;

function signToken(user) {
  const payload = {
    id: user.id,
    nip: user.nip,
    role: user.role,
    exp: Date.now() + TOKEN_TTL_MS
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [body, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function extractToken(req) {
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  if (typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return '';
}

async function requireAdmin(req, res, next) {
  const token = extractToken(req);
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Sesi login Admin diperlukan. Silakan login terlebih dahulu.' });
  }
  try {
    const user = await db.getUserById(payload.id);
    if (!user || !user.active) {
      return res.status(401).json({ error: 'Akun tidak ditemukan atau sudah dinonaktifkan.' });
    }
    if (user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Akses ditolak. Hanya akun dengan role ADMIN yang diizinkan.' });
    }
    req.authUser = user;
    next();
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
}

const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']
  }
});

const PORT = Number.parseInt(process.env.PORT, 10) || 3000;
const DIST_DIR = path.join(__dirname, '..', 'dist');

app.use(express.json({ limit: '1mb' }));

if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
}

io.on('connection', (socket) => {
  socket.emit('connected', { ok: true, time: new Date().toISOString() });
});

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const addresses = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        addresses.push({ interface: name, address: net.address });
      }
    }
  }
  return addresses;
}

app.get('/api/info', async (req, res) => {
  try {
    const ips = getLanAddresses();
    const primaryIp = ips.length > 0 ? ips[0].address : 'localhost';
    res.json({
      port: PORT,
      lan_addresses: ips,
      urls: {
        kiosk: `http://${primaryIp}:${PORT}/#kiosk`,
        standby: `http://${primaryIp}:${PORT}/#standby`,
        admin: `http://${primaryIp}:${PORT}/#admin`
      },
      connected_clients: io.engine.clientsCount,
      stats: await db.getStats()
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Auth & Users endpoints
app.post('/api/auth/login', async (req, res) => {
  const { nip, password } = req.body || {};
  if (!nip || !String(nip).trim() || !password || !String(password).trim()) {
    return res.status(400).json({ error: 'NIP / Username dan PIN / Password wajib diisi.' });
  }
  try {
    const user = await db.authenticateUser(nip, password);
    if (!user) {
      return res.status(401).json({ error: 'NIP / Username atau PIN / Password salah, atau akun tidak aktif.' });
    }
    const token = signToken(user);
    res.json({ user, token });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/auth/me', async (req, res) => {
  const payload = verifyToken(extractToken(req));
  if (!payload) {
    return res.status(401).json({ error: 'Sesi tidak valid atau sudah berakhir.' });
  }
  try {
    const user = await db.getUserById(payload.id);
    if (!user || !user.active) {
      return res.status(401).json({ error: 'Akun tidak aktif.' });
    }
    res.json({ user });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/users', requireAdmin, async (req, res) => {
  try {
    const users = await db.listUsers({ q: req.query.q });
    res.json({ users });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/users', requireAdmin, async (req, res) => {
  const { nip, name, department, password } = req.body || {};
  if (!nip || !name || !department || !password) {
    return res.status(400).json({ error: 'NIP / Username, nama, bidang/tim, dan PIN / Password wajib diisi.' });
  }
  if (String(password).trim().length < 4) {
    return res.status(400).json({ error: 'PIN / Password minimal 4 karakter.' });
  }
  try {
    const created = await db.createUser(req.body);
    res.status(201).json({ user: created });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: `NIP / Username "${String(nip).trim()}" sudah terdaftar.` });
    }
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/users/:id', requireAdmin, async (req, res) => {
  try {
    if (req.body?.password && String(req.body.password).trim().length < 4) {
      return res.status(400).json({ error: 'PIN / Password minimal 4 karakter.' });
    }
    const updated = await db.updateUser(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    }
    res.json({ user: updated });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'NIP / Username sudah digunakan pengguna lain.' });
    }
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/users/:id', requireAdmin, async (req, res) => {
  try {
    const deleted = await db.deleteUser(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Catalog endpoints
app.get('/api/items', async (req, res) => {
  try {
    const items = await db.listItems({
      type: req.query.type,
      q: req.query.q,
      includeInactive: req.query.includeInactive === '1'
    });
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/items', requireAdmin, async (req, res) => {
  const { code, name, type, category, rack_location, unit } = req.body || {};
  if (!code || !name || !type || !category || !rack_location || !unit) {
    return res.status(400).json({ error: 'Kode, nama, tipe, kategori, lokasi rak, dan satuan wajib diisi.' });
  }
  if (type !== 'TOOLS' && type !== 'MATERIAL') {
    return res.status(400).json({ error: 'Tipe harus TOOLS atau MATERIAL.' });
  }
  try {
    const created = await db.createItem(req.body);
    io.emit('catalog_updated', { action: 'created', item: created });
    res.status(201).json({ item: created });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: `Kode barang "${String(code).toUpperCase()}" sudah digunakan.` });
    }
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/items/:id', requireAdmin, async (req, res) => {
  try {
    if (req.body.type && req.body.type !== 'TOOLS' && req.body.type !== 'MATERIAL') {
      return res.status(400).json({ error: 'Tipe harus TOOLS atau MATERIAL.' });
    }
    const updated = await db.updateItem(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Barang tidak ditemukan.' });
    }
    io.emit('catalog_updated', { action: 'updated', item: updated });
    res.json({ item: updated });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Kode barang sudah digunakan oleh item lain.' });
    }
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/items/:id', requireAdmin, async (req, res) => {
  try {
    const deleted = await db.deleteItem(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Barang tidak ditemukan.' });
    }
    io.emit('catalog_updated', { action: 'deleted', id: Number(req.params.id) });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Requests / Shopping List endpoints
app.get('/api/requests', async (req, res) => {
  try {
    const [requests, stats] = await Promise.all([
      db.listRequests({
        mode: req.query.mode,
        status: req.query.status,
        q: req.query.q,
        today: req.query.today
      }),
      db.getStats()
    ]);
    res.json({ requests, stats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/requests', async (req, res) => {
  const { mode, requester_name, department, items } = req.body || {};
  if (mode !== 'SELF_PICKUP' && mode !== 'REQUEST') {
    return res.status(400).json({ error: 'Mode transaksi harus SELF_PICKUP atau REQUEST.' });
  }
  if (!requester_name || !String(requester_name).trim()) {
    return res.status(400).json({ error: 'Nama pemohon wajib diisi.' });
  }
  if (!department || !String(department).trim()) {
    return res.status(400).json({ error: 'Bidang / Tim wajib dipilih atau diisi.' });
  }
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'Pilih minimal 1 tools atau material ke dalam shopping list.' });
  }

  try {
    const created = await db.createRequest(req.body);
    const stats = await db.getStats();
    io.emit('request_created', { request: created, stats });
    io.emit('catalog_updated', { action: 'stock_adjusted' });
    if (created.items.some((i) => i.item_type === 'TOOLS')) {
      io.emit('loans_updated', { action: 'borrowed', stats });
    }
    res.status(201).json({ request: created, stats });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/requests/:id/status', async (req, res) => {
  const { status } = req.body || {};
  const validStatuses = ['DICETAK', 'MENUNGGU', 'DISIAPKAN', 'SIAP_DIAMBIL', 'SELESAI', 'DIBATALKAN'];
  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Status tidak valid.' });
  }

  try {
    const result = await db.updateRequestStatus(req.params.id, status);
    if (result.error === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Transaksi tidak ditemukan.' });
    }
    if (result.error === 'INVALID_TRANSITION') {
      return res.status(400).json({
        error: `Status tidak dapat diubah dari ${result.current} ke ${status}.`
      });
    }
    const stats = await db.getStats();
    io.emit('request_updated', { request: result.data, stats });
    if (status === 'DIBATALKAN') {
      io.emit('catalog_updated', { action: 'stock_restored' });
      io.emit('loans_updated', { action: 'cancelled', stats });
    }
    res.json({ request: result.data, stats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/requests/:id/items/:itemId/check', async (req, res) => {
  try {
    const updated = await db.toggleRequestItemCheck(req.params.id, req.params.itemId, Boolean(req.body?.checked));
    if (!updated) {
      return res.status(404).json({ error: 'Item request tidak ditemukan.' });
    }
    const stats = await db.getStats();
    io.emit('request_updated', { request: updated, stats });
    res.json({ request: updated, stats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Tool Loan & Return endpoints
app.get('/api/loans', async (req, res) => {
  try {
    const [loans, stats] = await Promise.all([
      db.listToolLoans({
        status: req.query.status || 'ACTIVE',
        q: req.query.q
      }),
      db.getStats()
    ]);
    res.json({ loans, stats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/loans/:requestItemId/self-return', async (req, res) => {
  try {
    const result = await db.requestSelfReturn(req.params.requestItemId, req.body?.notes);
    if (result.error === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Data peminjaman tools tidak ditemukan.' });
    }
    if (result.error === 'INVALID_LOAN') {
      return res.status(400).json({ error: 'Item ini bukan pinjaman tools aktif.' });
    }
    if (result.error === 'ALREADY_REPORTED') {
      return res.status(400).json({ error: 'Pengembalian tools ini sudah dilaporkan atau sudah selesai.' });
    }

    const stats = await db.getStats();
    io.emit('loans_updated', { action: 'self_return', loan: result.data, stats });
    res.json({ loan: result.data, stats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/loans/:requestItemId/verify-return', async (req, res) => {
  try {
    const { qty, condition, notes } = req.body || {};
    const result = await db.verifyToolReturn(req.params.requestItemId, { qty, condition, notes });
    if (result.error === 'NOT_FOUND') {
      return res.status(404).json({ error: 'Data peminjaman tools tidak ditemukan.' });
    }
    if (result.error === 'INVALID_LOAN' || result.error === 'ALREADY_CLOSED') {
      return res.status(400).json({ error: 'Pinjaman tools ini sudah selesai atau dibatalkan.' });
    }
    if (result.error === 'INVALID_CONDITION') {
      return res.status(400).json({ error: 'Kondisi pengembalian harus BAIK, RUSAK, atau HILANG.' });
    }
    if (result.error === 'INVALID_QTY') {
      return res.status(400).json({ error: `Jumlah pengembalian harus antara 1 dan ${result.remaining}.` });
    }

    const stats = await db.getStats();
    io.emit('loans_updated', { action: 'verified_return', loan: result.data, stats });
    io.emit('request_updated', { stats });
    if (result.restored_stock) {
      io.emit('catalog_updated', { action: 'stock_restored' });
    }
    res.json({ loan: result.data, stats });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/requests/export.csv', requireAdmin, async (req, res) => {
  try {
    const rows = await db.listRequests({
      mode: req.query.mode,
      status: req.query.status,
      q: req.query.q,
      today: req.query.today
    });

    const escapeCsv = (v) => {
      const s = String(v ?? '');
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`;
      }
      return s;
    };

    const header = [
      'Kode Transaksi',
      'Waktu',
      'Mode',
      'Status',
      'Nama Pemohon',
      'Bidang / Tim',
      'No. WO',
      'Catatan',
      'Daftar Barang'
    ].join(',');

    const lines = rows.map((r) => {
      const itemsText = r.items
        .map((it) => `${it.item_code} ${it.item_name} (${it.qty} ${it.unit} - ${it.rack_location})`)
        .join('; ');
      return [
        escapeCsv(r.request_code),
        escapeCsv(new Date(r.created_at).toLocaleString('id-ID')),
        escapeCsv(r.mode === 'SELF_PICKUP' ? 'Ambil Sendiri' : 'Kirim Request'),
        escapeCsv(r.status),
        escapeCsv(r.requester_name),
        escapeCsv(r.department),
        escapeCsv(r.work_order),
        escapeCsv(r.notes),
        escapeCsv(itemsText)
      ].join(',');
    });

    const csv = '\uFEFF' + [header, ...lines].join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="workshop-shopping-list-${new Date().toISOString().slice(0, 10)}.csv"`
    );
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Admin Reports endpoints (Preview + XLSX / DOCX / PDF export)
function parseReportQuery(query, authUser) {
  const fromRaw = String(query.from || '').trim();
  const toRaw = String(query.to || '').trim();
  let fromIso = '';
  let toIso = '';

  if (fromRaw) {
    const d = fromRaw.length === 10 ? new Date(`${fromRaw}T00:00:00`) : new Date(fromRaw);
    if (!Number.isNaN(d.getTime())) fromIso = d.toISOString();
  }
  if (toRaw) {
    const d = toRaw.length === 10 ? new Date(`${toRaw}T23:59:59.999`) : new Date(toRaw);
    if (!Number.isNaN(d.getTime())) toIso = d.toISOString();
  }

  const department = String(query.department || 'ALL').trim();
  const mode = String(query.mode || 'ALL').trim();
  const periodLabel =
    String(query.label || '').trim() ||
    (fromRaw && toRaw ? `${fromRaw} s/d ${toRaw}` : 'Semua Periode');

  return {
    filter: {
      from: fromIso,
      to: toIso,
      department,
      mode
    },
    meta: {
      periodLabel,
      departmentLabel: department === 'ALL' ? 'Semua Bidang' : department,
      generatedAt: new Date().toISOString(),
      generatedBy: authUser?.name || 'Admin Workshop'
    },
    slug: `${fromRaw || 'all'}-${toRaw || 'all'}`.replace(/[^a-zA-Z0-9_-]/g, '')
  };
}

app.get('/api/reports/preview', requireAdmin, async (req, res) => {
  try {
    const { filter, meta } = parseReportQuery(req.query, req.authUser);
    const report = await db.getReportData(filter);
    res.json({ report, meta });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/reports/export', requireAdmin, async (req, res) => {
  const format = String(req.query.format || 'xlsx').toLowerCase();
  if (!['xlsx', 'docx', 'pdf'].includes(format)) {
    return res.status(400).json({ error: 'Format laporan harus xlsx, docx, atau pdf.' });
  }

  try {
    const { filter, meta, slug } = parseReportQuery(req.query, req.authUser);
    const report = await db.getReportData(filter);
    const baseName = `Laporan-Workshop-PLTGU-Cilegon-${slug}`;

    if (format === 'xlsx') {
      const buf = await reports.buildExcelBuffer(report, meta);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}.xlsx"`);
      return res.send(buf);
    }

    if (format === 'docx') {
      const buf = await reports.buildDocxBuffer(report, meta);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}.docx"`);
      return res.send(buf);
    }

    const buf = await reports.buildPdfBuffer(report, meta);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.pdf"`);
    return res.send(buf);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// SPA fallback for built React app
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
    return next();
  }
  const indexHtml = path.join(DIST_DIR, 'index.html');
  if (fs.existsSync(indexHtml)) {
    return res.sendFile(indexHtml);
  }
  return res.status(503).send('Frontend belum di-build. Jalankan "npm run build" atau "npm run dev:client".');
});

async function start() {
  await db.initDb();
  httpServer.listen(PORT, '0.0.0.0', () => {
    const ips = getLanAddresses();
    console.log(`PLTGU Cilegon Workshop Shopping List (PostgreSQL + Socket.IO) berjalan di http://localhost:${PORT}`);
    for (const ip of ips) {
      console.log(`  LAN (${ip.interface}): http://${ip.address}:${PORT}`);
    }
  });
}

start().catch((err) => {
  console.error('Gagal inisialisasi PostgreSQL atau server:', err);
  process.exit(1);
});
