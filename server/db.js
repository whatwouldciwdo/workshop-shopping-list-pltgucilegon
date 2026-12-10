require('dotenv').config();
const crypto = require('crypto');
const { Client, Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error('DATABASE_URL belum diatur. Salin .env.example menjadi .env lalu isi DATABASE_URL PostgreSQL.');
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  max: 15,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000
});

function nowISO() {
  return new Date().toISOString();
}

function formatDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function defaultTodayReturnDueISO() {
  const d = new Date();
  d.setHours(17, 0, 0, 0);
  if (d.getTime() <= Date.now()) {
    d.setDate(d.getDate() + 1);
  }
  return d.toISOString();
}

async function ensureDatabaseExists() {
  const parsed = new URL(DATABASE_URL);
  const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, '')) || 'workshop_shopping_list';

  const adminUrl = new URL(DATABASE_URL);
  adminUrl.pathname = '/postgres';

  const client = new Client({
    connectionString: adminUrl.toString(),
    connectionTimeoutMillis: 5000
  });

  await client.connect();
  try {
    const check = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (check.rowCount === 0) {
      const safeIdent = `"${dbName.replace(/"/g, '""')}"`;
      await client.query(`CREATE DATABASE ${safeIdent}`);
      console.log(`Database PostgreSQL "${dbName}" berhasil dibuat.`);
    }
  } finally {
    await client.end();
  }
}

async function initSchema() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS items (
      id SERIAL PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('TOOLS', 'MATERIAL')),
      category TEXT NOT NULL,
      rack_location TEXT NOT NULL,
      unit TEXT NOT NULL,
      stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
      min_stock INTEGER NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
      description TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS requests (
      id SERIAL PRIMARY KEY,
      request_code TEXT NOT NULL UNIQUE,
      mode TEXT NOT NULL CHECK (mode IN ('SELF_PICKUP', 'REQUEST')),
      requester_name TEXT NOT NULL,
      department TEXT NOT NULL,
      work_order TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      status TEXT NOT NULL CHECK (status IN ('DICETAK', 'MENUNGGU', 'DISIAPKAN', 'SIAP_DIAMBIL', 'SELESAI', 'DIBATALKAN')),
      print_format TEXT NOT NULL DEFAULT 'THERMAL_80',
      return_due_at TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS request_items (
      id SERIAL PRIMARY KEY,
      request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
      item_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
      item_code TEXT NOT NULL,
      item_name TEXT NOT NULL,
      item_type TEXT NOT NULL CHECK (item_type IN ('TOOLS', 'MATERIAL')),
      rack_location TEXT NOT NULL,
      unit TEXT NOT NULL,
      qty INTEGER NOT NULL CHECK (qty > 0),
      checked INTEGER NOT NULL DEFAULT 0,
      returned_qty INTEGER NOT NULL DEFAULT 0,
      return_status TEXT NOT NULL DEFAULT 'NONE',
      return_condition TEXT DEFAULT '',
      return_notes TEXT DEFAULT '',
      returned_at TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      nip TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      department TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'ADMIN')),
      password_hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_items_type_active ON items(type, active);
    CREATE INDEX IF NOT EXISTS idx_requests_status_created ON requests(status, created_at);
    CREATE INDEX IF NOT EXISTS idx_request_items_req ON request_items(request_id);
    CREATE INDEX IF NOT EXISTS idx_users_nip ON users(nip);
  `);

  // Idempotent migration guards
  await pool.query(`
    ALTER TABLE items ADD COLUMN IF NOT EXISTS image_url TEXT DEFAULT '';
    ALTER TABLE requests ADD COLUMN IF NOT EXISTS return_due_at TEXT DEFAULT '';
    ALTER TABLE request_items ADD COLUMN IF NOT EXISTS returned_qty INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE request_items ADD COLUMN IF NOT EXISTS return_status TEXT NOT NULL DEFAULT 'NONE';
    ALTER TABLE request_items ADD COLUMN IF NOT EXISTS return_condition TEXT DEFAULT '';
    ALTER TABLE request_items ADD COLUMN IF NOT EXISTS return_notes TEXT DEFAULT '';
    ALTER TABLE request_items ADD COLUMN IF NOT EXISTS returned_at TEXT DEFAULT '';
  `);
}

async function seedIfEmpty() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM items');
  if (rows[0].count > 0) return;

  const ts = nowISO();
  const initialItems = [
    // 8 TOOLS
    {
      code: 'TL-001',
      name: 'Kunci Ring Pas Set 8-24mm',
      type: 'TOOLS',
      category: 'Hand Tools',
      rack_location: 'Rak A-01',
      unit: 'Set',
      stock: 6,
      min_stock: 2,
      description: 'Chrome vanadium 14 pcs untuk pekerjaan mekanikal turbin & pompa'
    },
    {
      code: 'TL-002',
      name: 'Torque Wrench 1/2" (40-200 Nm)',
      type: 'TOOLS',
      category: 'Precision Tools',
      rack_location: 'Rak A-02',
      unit: 'Unit',
      stock: 4,
      min_stock: 1,
      description: 'Kunci torsi kalibrasi untuk pengencangan flange dan bearing housing'
    },
    {
      code: 'TL-003',
      name: 'Digital Multimeter Fluke',
      type: 'TOOLS',
      category: 'Electrical & Instrument',
      rack_location: 'Rak B-01',
      unit: 'Unit',
      stock: 5,
      min_stock: 2,
      description: 'True-RMS AC/DC multimeter untuk troubleshooting panel kontrol'
    },
    {
      code: 'TL-004',
      name: 'Tang Ampere / Clamp Meter',
      type: 'TOOLS',
      category: 'Electrical & Instrument',
      rack_location: 'Rak B-02',
      unit: 'Unit',
      stock: 4,
      min_stock: 1,
      description: 'Pengukur arus motor pompa dan panel MCC hingga 600A'
    },
    {
      code: 'TL-005',
      name: 'Obeng Insulated Set 1000V',
      type: 'TOOLS',
      category: 'Electrical & Instrument',
      rack_location: 'Rak B-03',
      unit: 'Set',
      stock: 8,
      min_stock: 2,
      description: 'Set obeng plus minus berisolasi standar keselamatan kerja listrik'
    },
    {
      code: 'TL-006',
      name: 'Vernier Caliper Digital 150mm',
      type: 'TOOLS',
      category: 'Precision Tools',
      rack_location: 'Rak A-04',
      unit: 'Unit',
      stock: 5,
      min_stock: 2,
      description: 'Jangka sorong ketelitian 0.01mm untuk pengukuran shaft & bushing'
    },
    {
      code: 'TL-007',
      name: 'Heat Gun Industrial 2000W',
      type: 'TOOLS',
      category: 'Power Tools',
      rack_location: 'Rak C-01',
      unit: 'Unit',
      stock: 3,
      min_stock: 1,
      description: 'Pemanas heat-shrink tube terminasi kabel dan pelepasan bearing'
    },
    {
      code: 'TL-008',
      name: 'Dongkrak Hidrolik Botol 10 Ton',
      type: 'TOOLS',
      category: 'Lifting & Rigging',
      rack_location: 'Rak C-03',
      unit: 'Unit',
      stock: 3,
      min_stock: 1,
      description: 'Alat angkat beban berat untuk alignment motor & valve besar'
    },
    // 8 MATERIAL
    {
      code: 'MT-001',
      name: 'Gasket Spiral Wound DN100 PN40',
      type: 'MATERIAL',
      category: 'Sealing & Gasket',
      rack_location: 'Rak D-01',
      unit: 'Pcs',
      stock: 24,
      min_stock: 6,
      description: 'Gasket SS316L/Graphite untuk sambungan flange pipa steam & air'
    },
    {
      code: 'MT-002',
      name: 'Baut & Mur M12 x 50mm SS304',
      type: 'MATERIAL',
      category: 'Fasteners',
      rack_location: 'Rak D-02',
      unit: 'Set',
      stock: 85,
      min_stock: 20,
      description: 'Hex bolt + nut + washer stainless steel tahan korosi'
    },
    {
      code: 'MT-003',
      name: 'Penetrating Oil WD-40 (412ml)',
      type: 'MATERIAL',
      category: 'Chemical & Lubricant',
      rack_location: 'Rak E-01',
      unit: 'Kaleng',
      stock: 18,
      min_stock: 5,
      description: 'Pelumas anti karat dan pelepas baut macet'
    },
    {
      code: 'MT-004',
      name: 'Kain Majun Katun Putih',
      type: 'MATERIAL',
      category: 'Consumables',
      rack_location: 'Rak E-02',
      unit: 'Kg',
      stock: 32,
      min_stock: 10,
      description: 'Kain lap bersih untuk pembersihan komponen mekanikal & oli'
    },
    {
      code: 'MT-005',
      name: 'Seal Tape PTFE High Density',
      type: 'MATERIAL',
      category: 'Sealing & Gasket',
      rack_location: 'Rak D-03',
      unit: 'Roll',
      stock: 40,
      min_stock: 10,
      description: 'Seal tape drat pipa instrumen, pneumatik, dan jalur air'
    },
    {
      code: 'MT-006',
      name: 'Isolasi Listrik 3M Super 33+',
      type: 'MATERIAL',
      category: 'Electrical Supplies',
      rack_location: 'Rak F-01',
      unit: 'Roll',
      stock: 30,
      min_stock: 8,
      description: 'Vinyl electrical tape tahan panas dan lembab untuk sambungan kabel'
    },
    {
      code: 'MT-007',
      name: 'Sarung Tangan Safety Nitril',
      type: 'MATERIAL',
      category: 'PPE / Safety',
      rack_location: 'Rak E-04',
      unit: 'Pasang',
      stock: 50,
      min_stock: 15,
      description: 'Sarung tangan kerja anti-slip tahan oli dan abrasi ringan'
    },
    {
      code: 'MT-008',
      name: 'Kabel NYAF 2.5mm Hitam',
      type: 'MATERIAL',
      category: 'Electrical Supplies',
      rack_location: 'Rak F-02',
      unit: 'Meter',
      stock: 120,
      min_stock: 30,
      description: 'Kabel serabut fleksibel untuk wiring panel kontrol 450/750V'
    }
  ];

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const item of initialItems) {
      await client.query(
        `
        INSERT INTO items (code, name, type, category, rack_location, unit, stock, min_stock, description, image_url, active, created_at, updated_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, '', 1, $10, $10)
      `,
        [
          item.code,
          item.name,
          item.type,
          item.category,
          item.rack_location,
          item.unit,
          item.stock,
          item.min_stock,
          item.description,
          ts
        ]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(plain, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const derived = crypto.scryptSync(String(plain), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

async function seedUsersIfEmpty() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS count FROM users');
  if (rows[0].count > 0) return;

  const ts = nowISO();
  const starterUsers = [
    {
      nip: 'admin',
      name: 'Admin Workshop',
      department: 'Pemeliharaan Mekanik',
      role: 'ADMIN',
      password: '123456'
    },
    {
      nip: 'teknisi1',
      name: 'Teknisi Mekanik',
      department: 'Pemeliharaan Mekanik',
      role: 'USER',
      password: '123456'
    },
    {
      nip: 'teknisi2',
      name: 'Teknisi Listrik',
      department: 'Pemeliharaan Listrik',
      role: 'USER',
      password: '123456'
    }
  ];

  for (const u of starterUsers) {
    await pool.query(
      `
      INSERT INTO users (nip, name, department, role, password_hash, active, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, 1, $6, $6)
      ON CONFLICT (nip) DO NOTHING
    `,
      [u.nip, u.name, u.department, u.role, hashPassword(u.password), ts]
    );
  }
}

async function initDb() {
  await ensureDatabaseExists();
  await initSchema();
  await seedIfEmpty();
  await seedUsersIfEmpty();
}

async function closePool() {
  await pool.end();
}

async function listItems({ type, q, includeInactive = false } = {}) {
  const conditions = [];
  const params = [];

  if (!includeInactive) {
    conditions.push('active = 1');
  }
  if (type && (type === 'TOOLS' || type === 'MATERIAL')) {
    params.push(type);
    conditions.push(`type = $${params.length}`);
  }
  if (q && q.trim()) {
    params.push(`%${q.trim().toLowerCase()}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(LOWER(name) LIKE ${p} OR LOWER(code) LIKE ${p} OR LOWER(category) LIKE ${p} OR LOWER(rack_location) LIKE ${p})`
    );
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows } = await pool.query(`SELECT * FROM items ${where} ORDER BY type ASC, code ASC, id ASC`, params);
  return rows;
}

async function getItemById(id) {
  const { rows } = await pool.query('SELECT * FROM items WHERE id = $1', [Number(id)]);
  return rows[0] || null;
}

async function createItem(payload) {
  const ts = nowISO();
  const { rows } = await pool.query(
    `
    INSERT INTO items (code, name, type, category, rack_location, unit, stock, min_stock, description, image_url, active, created_at, updated_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)
    RETURNING *
  `,
    [
      String(payload.code).trim().toUpperCase(),
      String(payload.name).trim(),
      payload.type,
      String(payload.category).trim(),
      String(payload.rack_location).trim(),
      String(payload.unit).trim(),
      Math.max(0, Number.parseInt(payload.stock, 10) || 0),
      Math.max(0, Number.parseInt(payload.min_stock, 10) || 0),
      String(payload.description || '').trim(),
      String(payload.image_url || '').trim(),
      payload.active === 0 || payload.active === false ? 0 : 1,
      ts
    ]
  );
  return rows[0];
}

async function updateItem(id, payload) {
  const existing = await getItemById(id);
  if (!existing) return null;

  const ts = nowISO();
  const { rows } = await pool.query(
    `
    UPDATE items
    SET code = $2,
        name = $3,
        type = $4,
        category = $5,
        rack_location = $6,
        unit = $7,
        stock = $8,
        min_stock = $9,
        description = $10,
        image_url = $11,
        active = $12,
        updated_at = $13
    WHERE id = $1
    RETURNING *
  `,
    [
      Number(id),
      payload.code !== undefined ? String(payload.code).trim().toUpperCase() : existing.code,
      payload.name !== undefined ? String(payload.name).trim() : existing.name,
      payload.type !== undefined ? payload.type : existing.type,
      payload.category !== undefined ? String(payload.category).trim() : existing.category,
      payload.rack_location !== undefined ? String(payload.rack_location).trim() : existing.rack_location,
      payload.unit !== undefined ? String(payload.unit).trim() : existing.unit,
      payload.stock !== undefined ? Math.max(0, Number.parseInt(payload.stock, 10) || 0) : existing.stock,
      payload.min_stock !== undefined ? Math.max(0, Number.parseInt(payload.min_stock, 10) || 0) : existing.min_stock,
      payload.description !== undefined ? String(payload.description).trim() : existing.description,
      payload.image_url !== undefined ? String(payload.image_url || '').trim() : existing.image_url || '',
      payload.active !== undefined ? (payload.active === 0 || payload.active === false ? 0 : 1) : existing.active,
      ts
    ]
  );
  return rows[0] || null;
}

async function deleteItem(id) {
  const { rowCount } = await pool.query('DELETE FROM items WHERE id = $1', [Number(id)]);
  return rowCount > 0;
}

async function generateRequestCode(client, mode) {
  const prefix = mode === 'SELF_PICKUP' ? 'SL' : 'REQ';
  const dateKey = formatDateKey(new Date());
  const pattern = `${prefix}-${dateKey}-%`;
  const { rows } = await client.query(
    'SELECT request_code FROM requests WHERE request_code LIKE $1 ORDER BY id DESC LIMIT 1',
    [pattern]
  );

  let nextSeq = 1;
  if (rows[0] && rows[0].request_code) {
    const parts = rows[0].request_code.split('-');
    const lastNum = Number.parseInt(parts[parts.length - 1], 10);
    if (!Number.isNaN(lastNum)) {
      nextSeq = lastNum + 1;
    }
  }
  return `${prefix}-${dateKey}-${String(nextSeq).padStart(3, '0')}`;
}

async function getRequestById(id, client = pool) {
  const { rows } = await client.query('SELECT * FROM requests WHERE id = $1', [Number(id)]);
  const reqRow = rows[0];
  if (!reqRow) return null;
  const itemsRes = await client.query(
    'SELECT * FROM request_items WHERE request_id = $1 ORDER BY item_type ASC, rack_location ASC, id ASC',
    [Number(id)]
  );
  return { ...reqRow, items: itemsRes.rows };
}

async function createRequest(payload) {
  const mode = payload.mode;
  const status = mode === 'SELF_PICKUP' ? 'DICETAK' : 'MENUNGGU';
  const printFormat = payload.print_format === 'A4' ? 'A4' : 'THERMAL_80';
  const ts = nowISO();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const resolvedLines = [];
    for (const line of payload.items) {
      const qty = Number.parseInt(line.qty, 10);
      if (!qty || qty <= 0) {
        throw new Error('Jumlah item harus lebih dari 0.');
      }
      const itemRes = await client.query('SELECT * FROM items WHERE id = $1 AND active = 1 FOR UPDATE', [
        Number(line.item_id)
      ]);
      const catalogItem = itemRes.rows[0];
      if (!catalogItem) {
        throw new Error(`Item katalog dengan ID ${line.item_id} tidak ditemukan atau nonaktif.`);
      }
      if (catalogItem.stock < qty) {
        throw new Error(
          `Stok "${catalogItem.name}" tidak mencukupi (tersedia ${catalogItem.stock} ${catalogItem.unit}).`
        );
      }
      resolvedLines.push({ catalogItem, qty });
    }

    const hasTools = resolvedLines.some((l) => l.catalogItem.type === 'TOOLS');
    const returnDueAt = hasTools
      ? (payload.return_due_at && String(payload.return_due_at).trim()) || defaultTodayReturnDueISO()
      : '';

    const requestCode = await generateRequestCode(client, mode);
    const reqRes = await client.query(
      `
      INSERT INTO requests (request_code, mode, requester_name, department, work_order, notes, status, print_format, return_due_at, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)
      RETURNING id
    `,
      [
        requestCode,
        mode,
        String(payload.requester_name).trim(),
        String(payload.department).trim(),
        String(payload.work_order || '').trim(),
        String(payload.notes || '').trim(),
        status,
        printFormat,
        returnDueAt,
        ts
      ]
    );

    const requestId = reqRes.rows[0].id;

    for (const { catalogItem, qty } of resolvedLines) {
      await client.query(
        `
        INSERT INTO request_items (request_id, item_id, item_code, item_name, item_type, rack_location, unit, qty, checked, returned_qty, return_status)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, 0, $9)
      `,
        [
          requestId,
          catalogItem.id,
          catalogItem.code,
          catalogItem.name,
          catalogItem.type,
          catalogItem.rack_location,
          catalogItem.unit,
          qty,
          catalogItem.type === 'TOOLS' ? 'DIPINJAM' : 'NONE'
        ]
      );

      await client.query('UPDATE items SET stock = GREATEST(0, stock - $1), updated_at = $2 WHERE id = $3', [
        qty,
        ts,
        catalogItem.id
      ]);
    }

    await client.query('COMMIT');
    return getRequestById(requestId);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function listRequests({ mode, status, q, today } = {}) {
  const conditions = [];
  const params = [];

  if (mode && (mode === 'SELF_PICKUP' || mode === 'REQUEST')) {
    params.push(mode);
    conditions.push(`mode = $${params.length}`);
  }

  if (status && status !== 'ALL') {
    if (status === 'ACTIVE_QUEUE') {
      conditions.push("status IN ('MENUNGGU', 'DISIAPKAN', 'SIAP_DIAMBIL')");
    } else {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }
  }

  if (today === '1' || today === true) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    params.push(start.toISOString());
    conditions.push(`created_at >= $${params.length}`);
  }

  if (q && q.trim()) {
    params.push(`%${q.trim().toLowerCase()}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(LOWER(request_code) LIKE ${p} OR LOWER(requester_name) LIKE ${p} OR LOWER(department) LIKE ${p} OR LOWER(work_order) LIKE ${p})`
    );
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows } = await pool.query(`SELECT * FROM requests ${where} ORDER BY id DESC LIMIT 200`, params);
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const allItemsRes = await pool.query(
    'SELECT * FROM request_items WHERE request_id = ANY($1::int[]) ORDER BY item_type ASC, rack_location ASC, id ASC',
    [ids]
  );

  const itemsByReq = new Map();
  for (const item of allItemsRes.rows) {
    if (!itemsByReq.has(item.request_id)) {
      itemsByReq.set(item.request_id, []);
    }
    itemsByReq.get(item.request_id).push(item);
  }

  return rows.map((r) => ({
    ...r,
    items: itemsByReq.get(r.id) || []
  }));
}

const ALLOWED_STATUS_TRANSITIONS = {
  MENUNGGU: ['DISIAPKAN', 'SIAP_DIAMBIL', 'SELESAI', 'DIBATALKAN'],
  DISIAPKAN: ['SIAP_DIAMBIL', 'SELESAI', 'DIBATALKAN'],
  SIAP_DIAMBIL: ['SELESAI', 'DIBATALKAN'],
  DICETAK: ['SELESAI', 'DIBATALKAN'],
  SELESAI: [],
  DIBATALKAN: []
};

async function updateRequestStatus(id, nextStatus) {
  const existing = await getRequestById(id);
  if (!existing) return { error: 'NOT_FOUND' };

  const allowed = ALLOWED_STATUS_TRANSITIONS[existing.status] || [];
  if (!allowed.includes(nextStatus)) {
    return { error: 'INVALID_TRANSITION', current: existing.status, allowed };
  }

  const ts = nowISO();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE requests SET status = $1, updated_at = $2 WHERE id = $3', [
      nextStatus,
      ts,
      Number(id)
    ]);

    if (nextStatus === 'DIBATALKAN') {
      for (const line of existing.items) {
        const unreturned = Math.max(0, line.qty - (line.returned_qty || 0));
        if (line.item_id && unreturned > 0) {
          await client.query('UPDATE items SET stock = stock + $1, updated_at = $2 WHERE id = $3', [
            unreturned,
            ts,
            line.item_id
          ]);
        }
      }
      await client.query("UPDATE request_items SET return_status = 'NONE' WHERE request_id = $1", [Number(id)]);
    }

    await client.query('COMMIT');
    return { data: await getRequestById(id) };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function toggleRequestItemCheck(requestId, requestItemId, checked) {
  const { rowCount } = await pool.query(
    'UPDATE request_items SET checked = $1 WHERE id = $2 AND request_id = $3',
    [checked ? 1 : 0, Number(requestItemId), Number(requestId)]
  );
  if (rowCount === 0) return null;

  await pool.query('UPDATE requests SET updated_at = $1 WHERE id = $2', [nowISO(), Number(requestId)]);
  return getRequestById(requestId);
}

function enrichLoanRow(row, nowMs = Date.now()) {
  const remaining = Math.max(0, row.qty - (row.returned_qty || 0));
  const activeLoan = row.return_status === 'DIPINJAM' || row.return_status === 'MENUNGGU_VERIFIKASI';
  const dueMs = row.return_due_at ? new Date(row.return_due_at).getTime() : NaN;
  const isOverdue = activeLoan && !Number.isNaN(dueMs) && dueMs < nowMs;
  return {
    ...row,
    remaining_qty: remaining,
    is_overdue: isOverdue
  };
}

async function listToolLoans({ status = 'ACTIVE', q } = {}) {
  const conditions = ["ri.item_type = 'TOOLS'", "r.status != 'DIBATALKAN'"];
  const params = [];

  if (status === 'ACTIVE') {
    conditions.push("ri.return_status IN ('DIPINJAM', 'MENUNGGU_VERIFIKASI')");
  } else if (status === 'PENDING_VERIFY') {
    conditions.push("ri.return_status = 'MENUNGGU_VERIFIKASI'");
  } else if (status === 'RETURNED') {
    conditions.push("ri.return_status IN ('DIKEMBALIKAN', 'RUSAK', 'HILANG')");
  }

  if (q && q.trim()) {
    params.push(`%${q.trim().toLowerCase()}%`);
    const p = `$${params.length}`;
    conditions.push(
      `(LOWER(r.request_code) LIKE ${p} OR LOWER(r.requester_name) LIKE ${p} OR LOWER(r.department) LIKE ${p} OR LOWER(r.work_order) LIKE ${p} OR LOWER(ri.item_name) LIKE ${p} OR LOWER(ri.item_code) LIKE ${p})`
    );
  }

  const sql = `
    SELECT
      ri.*,
      r.request_code,
      r.mode,
      r.requester_name,
      r.department,
      r.work_order,
      r.status AS request_status,
      r.return_due_at,
      r.created_at AS borrowed_at
    FROM request_items ri
    JOIN requests r ON r.id = ri.request_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY
      CASE WHEN ri.return_status = 'MENUNGGU_VERIFIKASI' THEN 0 ELSE 1 END ASC,
      ri.id DESC
    LIMIT 200
  `;

  const { rows } = await pool.query(sql, params);
  const nowMs = Date.now();
  return rows.map((row) => enrichLoanRow(row, nowMs));
}

async function getToolLoanById(requestItemId, client = pool) {
  const { rows } = await client.query(
    `
    SELECT
      ri.*,
      r.request_code,
      r.mode,
      r.requester_name,
      r.department,
      r.work_order,
      r.status AS request_status,
      r.return_due_at,
      r.created_at AS borrowed_at
    FROM request_items ri
    JOIN requests r ON r.id = ri.request_id
    WHERE ri.id = $1
  `,
    [Number(requestItemId)]
  );
  if (!rows[0]) return null;
  return enrichLoanRow(rows[0]);
}

async function requestSelfReturn(requestItemId, notes = '') {
  const loan = await getToolLoanById(requestItemId);
  if (!loan) return { error: 'NOT_FOUND' };
  if (loan.item_type !== 'TOOLS' || loan.request_status === 'DIBATALKAN') {
    return { error: 'INVALID_LOAN' };
  }
  if (loan.return_status !== 'DIPINJAM') {
    return { error: 'ALREADY_REPORTED', current: loan.return_status };
  }

  const ts = nowISO();
  const cleanNotes = String(notes || '').trim();
  await pool.query(
    `
    UPDATE request_items
    SET return_status = 'MENUNGGU_VERIFIKASI',
        return_notes = $1
    WHERE id = $2
  `,
    [cleanNotes || loan.return_notes || '', Number(requestItemId)]
  );
  await pool.query('UPDATE requests SET updated_at = $1 WHERE id = $2', [ts, loan.request_id]);

  return { data: await getToolLoanById(requestItemId) };
}

async function verifyToolReturn(requestItemId, { qty, condition = 'BAIK', notes = '' } = {}) {
  const loan = await getToolLoanById(requestItemId);
  if (!loan) return { error: 'NOT_FOUND' };
  if (loan.item_type !== 'TOOLS' || loan.request_status === 'DIBATALKAN') {
    return { error: 'INVALID_LOAN' };
  }
  if (loan.return_status !== 'DIPINJAM' && loan.return_status !== 'MENUNGGU_VERIFIKASI') {
    return { error: 'ALREADY_CLOSED', current: loan.return_status };
  }
  if (!['BAIK', 'RUSAK', 'HILANG'].includes(condition)) {
    return { error: 'INVALID_CONDITION' };
  }

  const remaining = Math.max(0, loan.qty - (loan.returned_qty || 0));
  if (remaining <= 0) {
    return { error: 'ALREADY_CLOSED' };
  }

  const requestedQty = qty !== undefined ? Number.parseInt(qty, 10) : remaining;
  if (!requestedQty || requestedQty <= 0 || requestedQty > remaining) {
    return { error: 'INVALID_QTY', remaining };
  }

  const ts = nowISO();
  const cleanNotes = String(notes || '').trim();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    if (condition === 'BAIK') {
      const nextReturned = (loan.returned_qty || 0) + requestedQty;
      const nextStatus = nextReturned >= loan.qty ? 'DIKEMBALIKAN' : 'DIPINJAM';

      if (loan.item_id) {
        await client.query('UPDATE items SET stock = stock + $1, updated_at = $2 WHERE id = $3', [
          requestedQty,
          ts,
          loan.item_id
        ]);
      }

      await client.query(
        `
        UPDATE request_items
        SET returned_qty = $1,
            return_status = $2,
            return_condition = 'BAIK',
            return_notes = $3,
            returned_at = $4
        WHERE id = $5
      `,
        [
          nextReturned,
          nextStatus,
          cleanNotes || loan.return_notes || '',
          nextStatus === 'DIKEMBALIKAN' ? ts : loan.returned_at || '',
          Number(requestItemId)
        ]
      );
    } else {
      await client.query(
        `
        UPDATE request_items
        SET return_status = $1,
            return_condition = $1,
            return_notes = $2,
            returned_at = $3
        WHERE id = $4
      `,
        [condition, cleanNotes || loan.return_notes || '', ts, Number(requestItemId)]
      );
    }

    await client.query('UPDATE requests SET updated_at = $1 WHERE id = $2', [ts, loan.request_id]);
    await client.query('COMMIT');
    return { data: await getToolLoanById(requestItemId), restored_stock: condition === 'BAIK' };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function getStats() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const todayStart = start.toISOString();
  const nowStr = nowISO();

  const queueRes = await pool.query(
    `
    SELECT
      COALESCE(SUM(CASE WHEN mode = 'REQUEST' AND status = 'MENUNGGU' THEN 1 ELSE 0 END), 0)::int AS menunggu,
      COALESCE(SUM(CASE WHEN mode = 'REQUEST' AND status = 'DISIAPKAN' THEN 1 ELSE 0 END), 0)::int AS disiapkan,
      COALESCE(SUM(CASE WHEN mode = 'REQUEST' AND status = 'SIAP_DIAMBIL' THEN 1 ELSE 0 END), 0)::int AS siap_diambil,
      COALESCE(SUM(CASE WHEN status = 'SELESAI' AND created_at >= $1 THEN 1 ELSE 0 END), 0)::int AS selesai_hari_ini,
      COALESCE(SUM(CASE WHEN mode = 'SELF_PICKUP' AND created_at >= $1 THEN 1 ELSE 0 END), 0)::int AS ambil_sendiri_hari_ini
    FROM requests
  `,
    [todayStart]
  );

  const loanRes = await pool.query(
    `
    SELECT
      COALESCE(SUM(CASE WHEN ri.return_status IN ('DIPINJAM', 'MENUNGGU_VERIFIKASI') THEN 1 ELSE 0 END), 0)::int AS tools_dipinjam,
      COALESCE(SUM(CASE WHEN ri.return_status = 'MENUNGGU_VERIFIKASI' THEN 1 ELSE 0 END), 0)::int AS tools_menunggu_verifikasi,
      COALESCE(SUM(CASE WHEN ri.return_status IN ('DIPINJAM', 'MENUNGGU_VERIFIKASI') AND r.return_due_at != '' AND r.return_due_at < $1 THEN 1 ELSE 0 END), 0)::int AS tools_overdue
    FROM request_items ri
    JOIN requests r ON r.id = ri.request_id
    WHERE ri.item_type = 'TOOLS' AND r.status != 'DIBATALKAN'
  `,
    [nowStr]
  );

  const q = queueRes.rows[0];
  const l = loanRes.rows[0];

  return {
    menunggu: q.menunggu || 0,
    disiapkan: q.disiapkan || 0,
    siap_diambil: q.siap_diambil || 0,
    selesai_hari_ini: q.selesai_hari_ini || 0,
    ambil_sendiri_hari_ini: q.ambil_sendiri_hari_ini || 0,
    pending_total: (q.menunggu || 0) + (q.disiapkan || 0) + (q.siap_diambil || 0),
    tools_dipinjam: l.tools_dipinjam || 0,
    tools_menunggu_verifikasi: l.tools_menunggu_verifikasi || 0,
    tools_overdue: l.tools_overdue || 0
  };
}

function sanitizeUser(row) {
  if (!row) return null;
  const { password_hash, ...safe } = row;
  return safe;
}

async function authenticateUser(nip, password) {
  const cleanNip = String(nip || '').trim().toLowerCase();
  if (!cleanNip || !password) return null;

  const { rows } = await pool.query(
    'SELECT * FROM users WHERE LOWER(nip) = $1 AND active = 1 LIMIT 1',
    [cleanNip]
  );
  const user = rows[0];
  if (!user) return null;
  if (!verifyPassword(password, user.password_hash)) return null;
  return sanitizeUser(user);
}

async function listUsers({ q } = {}) {
  const params = [];
  let where = '';
  if (q && q.trim()) {
    params.push(`%${q.trim().toLowerCase()}%`);
    where = 'WHERE LOWER(nip) LIKE $1 OR LOWER(name) LIKE $1 OR LOWER(department) LIKE $1';
  }
  const { rows } = await pool.query(
    `SELECT id, nip, name, department, role, active, created_at, updated_at FROM users ${where} ORDER BY role ASC, name ASC, id ASC`,
    params
  );
  return rows;
}

async function getUserById(id) {
  const { rows } = await pool.query(
    'SELECT id, nip, name, department, role, active, created_at, updated_at FROM users WHERE id = $1',
    [Number(id)]
  );
  return rows[0] || null;
}

async function createUser(payload) {
  const ts = nowISO();
  const { rows } = await pool.query(
    `
    INSERT INTO users (nip, name, department, role, password_hash, active, created_at, updated_at)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
    RETURNING id, nip, name, department, role, active, created_at, updated_at
  `,
    [
      String(payload.nip).trim(),
      String(payload.name).trim(),
      String(payload.department).trim(),
      payload.role === 'ADMIN' ? 'ADMIN' : 'USER',
      hashPassword(payload.password),
      payload.active === 0 || payload.active === false ? 0 : 1,
      ts
    ]
  );
  return rows[0];
}

async function updateUser(id, payload) {
  const { rows: existingRows } = await pool.query('SELECT * FROM users WHERE id = $1', [Number(id)]);
  const existing = existingRows[0];
  if (!existing) return null;

  const ts = nowISO();
  const nextPasswordHash =
    payload.password && String(payload.password).trim()
      ? hashPassword(String(payload.password).trim())
      : existing.password_hash;

  const { rows } = await pool.query(
    `
    UPDATE users
    SET nip = $2,
        name = $3,
        department = $4,
        role = $5,
        password_hash = $6,
        active = $7,
        updated_at = $8
    WHERE id = $1
    RETURNING id, nip, name, department, role, active, created_at, updated_at
  `,
    [
      Number(id),
      payload.nip !== undefined ? String(payload.nip).trim() : existing.nip,
      payload.name !== undefined ? String(payload.name).trim() : existing.name,
      payload.department !== undefined ? String(payload.department).trim() : existing.department,
      payload.role !== undefined ? (payload.role === 'ADMIN' ? 'ADMIN' : 'USER') : existing.role,
      nextPasswordHash,
      payload.active !== undefined ? (payload.active === 0 || payload.active === false ? 0 : 1) : existing.active,
      ts
    ]
  );
  return rows[0] || null;
}

async function deleteUser(id) {
  const { rowCount } = await pool.query('DELETE FROM users WHERE id = $1', [Number(id)]);
  return rowCount > 0;
}

async function getReportData({ from, to, department, mode } = {}) {
  const conditions = [];
  const params = [];

  if (from) {
    params.push(from);
    conditions.push(`created_at >= $${params.length}`);
  }
  if (to) {
    params.push(to);
    conditions.push(`created_at <= $${params.length}`);
  }
  if (department && department !== 'ALL') {
    params.push(department);
    conditions.push(`department = $${params.length}`);
  }
  if (mode && (mode === 'REQUEST' || mode === 'SELF_PICKUP')) {
    params.push(mode);
    conditions.push(`mode = $${params.length}`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows: reqRows } = await pool.query(
    `SELECT * FROM requests ${where} ORDER BY created_at DESC, id DESC`,
    params
  );

  let allItems = [];
  if (reqRows.length > 0) {
    const ids = reqRows.map((r) => r.id);
    const itemsRes = await pool.query(
      'SELECT * FROM request_items WHERE request_id = ANY($1::int[]) ORDER BY item_type ASC, rack_location ASC, id ASC',
      [ids]
    );
    allItems = itemsRes.rows;
  }

  const itemsByReq = new Map();
  for (const item of allItems) {
    if (!itemsByReq.has(item.request_id)) itemsByReq.set(item.request_id, []);
    itemsByReq.get(item.request_id).push(item);
  }

  const transactions = reqRows.map((r) => ({
    ...r,
    items: itemsByReq.get(r.id) || []
  }));

  const nowMs = Date.now();
  const deptMap = new Map();
  const topMap = new Map();
  const loans = [];

  let requestCount = 0;
  let selfPickupCount = 0;
  let completedCount = 0;
  let cancelledCount = 0;
  let totalQty = 0;
  let toolsQty = 0;
  let materialQty = 0;
  let loansReturned = 0;
  let loansActive = 0;
  let loansOverdue = 0;
  let loansDamagedOrLost = 0;

  for (const r of transactions) {
    if (r.mode === 'REQUEST') requestCount++;
    else selfPickupCount++;

    if (r.status === 'SELESAI' || r.status === 'DICETAK') completedCount++;
    if (r.status === 'DIBATALKAN') cancelledCount++;

    const isCancelled = r.status === 'DIBATALKAN';
    if (!deptMap.has(r.department)) {
      deptMap.set(r.department, {
        department: r.department,
        transactions: 0,
        total_qty: 0,
        tools_qty: 0,
        material_qty: 0
      });
    }
    const dEntry = deptMap.get(r.department);
    dEntry.transactions += 1;

    for (const it of r.items) {
      if (!isCancelled) {
        totalQty += it.qty;
        dEntry.total_qty += it.qty;
        if (it.item_type === 'TOOLS') {
          toolsQty += it.qty;
          dEntry.tools_qty += it.qty;
        } else {
          materialQty += it.qty;
          dEntry.material_qty += it.qty;
        }

        const key = `${it.item_code}|${it.item_name}`;
        if (!topMap.has(key)) {
          topMap.set(key, {
            item_code: it.item_code,
            item_name: it.item_name,
            item_type: it.item_type,
            rack_location: it.rack_location,
            unit: it.unit,
            frequency: 0,
            total_qty: 0
          });
        }
        const tEntry = topMap.get(key);
        tEntry.frequency += 1;
        tEntry.total_qty += it.qty;

        if (it.item_type === 'TOOLS') {
          const enriched = enrichLoanRow(
            {
              ...it,
              request_code: r.request_code,
              mode: r.mode,
              requester_name: r.requester_name,
              department: r.department,
              work_order: r.work_order,
              request_status: r.status,
              return_due_at: r.return_due_at || '',
              borrowed_at: r.created_at
            },
            nowMs
          );
          loans.push(enriched);

          if (enriched.return_status === 'DIKEMBALIKAN') loansReturned++;
          else if (enriched.return_status === 'RUSAK' || enriched.return_status === 'HILANG') loansDamagedOrLost++;
          else if (enriched.return_status === 'DIPINJAM' || enriched.return_status === 'MENUNGGU_VERIFIKASI') {
            loansActive++;
            if (enriched.is_overdue) loansOverdue++;
          }
        }
      }
    }
  }

  const byDepartment = Array.from(deptMap.values()).sort((a, b) => b.transactions - a.transactions);
  const topItems = Array.from(topMap.values())
    .sort((a, b) => b.total_qty - a.total_qty || b.frequency - a.frequency)
    .slice(0, 10);

  return {
    summary: {
      total_transactions: transactions.length,
      request_count: requestCount,
      self_pickup_count: selfPickupCount,
      completed_count: completedCount,
      cancelled_count: cancelledCount,
      total_items_lines: allItems.length,
      total_qty: totalQty,
      tools_qty: toolsQty,
      material_qty: materialQty,
      loans_total: loans.length,
      loans_returned: loansReturned,
      loans_active: loansActive,
      loans_overdue: loansOverdue,
      loans_damaged_or_lost: loansDamagedOrLost
    },
    by_department: byDepartment,
    top_items: topItems,
    transactions,
    loans
  };
}

module.exports = {
  pool,
  initDb,
  closePool,
  authenticateUser,
  listUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  listItems,
  getItemById,
  createItem,
  updateItem,
  deleteItem,
  createRequest,
  getRequestById,
  listRequests,
  updateRequestStatus,
  toggleRequestItemCheck,
  listToolLoans,
  getToolLoanById,
  requestSelfReturn,
  verifyToolReturn,
  getStats,
  getReportData
};
