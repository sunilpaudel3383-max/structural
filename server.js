import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Path confinement for file stores
const DATA_DIR = path.resolve(__dirname, 'data');
const FOOTING_FILE = path.resolve(DATA_DIR, 'footing-projects.json');
const FOOTING_TMP = path.resolve(DATA_DIR, 'footing-projects.tmp.json');
const VAULT_FILE = path.resolve(DATA_DIR, 'building-vault.json');
const VAULT_TMP = path.resolve(DATA_DIR, 'building-vault.tmp.json');

for (const p of [FOOTING_FILE, FOOTING_TMP, VAULT_FILE, VAULT_TMP]) {
  if (!p.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid storage path configuration');
  }
}

const MAX_BUILDINGS_PER_USER = 3;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const SESSION_SECRET = process.env.AUTH_TOKEN_SECRET && process.env.AUTH_TOKEN_SECRET.trim()
  ? process.env.AUTH_TOKEN_SECRET.trim()
  : crypto.randomBytes(32).toString('hex');

const VALID_TYPES = new Set(['roof', 'deck', 'pergola']);
const VALID_SHAPES = new Set(['circular', 'square']);
const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const clampStr = (val, maxLen) => (typeof val === 'string' ? val.trim().slice(0, maxLen) : '');
const safeNum = (val, fallback, min = 0, max = 1e7) => {
  const n = Number(val);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/* ---------- Password Hashing & Token Helpers ---------- */
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyScryptHash(password, stored) {
  if (typeof stored !== 'string' || !stored.startsWith('scrypt$')) return false;
  const parts = stored.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function timingSafeTextEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function b64urlEncode(input) {
  return Buffer.from(input).toString('base64url');
}

function b64urlDecode(input) {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function signToken(payload) {
  const body = b64urlEncode(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest();
  let actualSig;
  try {
    actualSig = Buffer.from(sig, 'base64url');
  } catch {
    return null;
  }
  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    return null;
  }
  try {
    const parsed = JSON.parse(b64urlDecode(body));
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return null;
    if (typeof parsed.sub !== 'string' || typeof parsed.role !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

/* ---------- Vault Storage (Users + Buildings) ---------- */
function emptyVault() {
  return {
    adminClaim: null,
    users: [],
    buildings: []
  };
}

let vaultWriteLock = Promise.resolve();
function withVaultLock(fn) {
  const run = vaultWriteLock.then(fn, fn);
  vaultWriteLock = run.catch(() => {});
  return run;
}

async function readVault() {
  try {
    const raw = await fs.readFile(VAULT_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return emptyVault();
    return {
      adminClaim: parsed.adminClaim && typeof parsed.adminClaim === 'object' ? parsed.adminClaim : null,
      users: Array.isArray(parsed.users) ? parsed.users : [],
      buildings: Array.isArray(parsed.buildings) ? parsed.buildings : []
    };
  } catch (err) {
    if (err && err.code === 'ENOENT') return emptyVault();
    throw err;
  }
}

async function writeVault(vault) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(VAULT_TMP, JSON.stringify(vault, null, 2), 'utf8');
  await fs.rename(VAULT_TMP, VAULT_FILE);
}

function getEnvAdminConfig() {
  const username = (process.env.ADMIN_USERNAME || 'admin').trim();
  const passcode = (process.env.ADMIN_PASSCODE || '').trim();
  return {
    username: USERNAME_RE.test(username) ? username : 'admin',
    hasEnvPasscode: passcode.length > 0,
    passcode
  };
}

function sanitizeJsonValue(val, depth = 0) {
  if (depth > 8) return null;
  if (val === null || typeof val === 'boolean') return val;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string') return val.slice(0, 4000);
  if (Array.isArray(val)) {
    return val.slice(0, 200).map(item => sanitizeJsonValue(item, depth + 1));
  }
  if (typeof val === 'object') {
    const out = {};
    const keys = Object.keys(val).slice(0, 120);
    for (const k of keys) {
      if (UNSAFE_KEYS.has(k)) continue;
      out[String(k).slice(0, 80)] = sanitizeJsonValue(val[k], depth + 1);
    }
    return out;
  }
  return null;
}

function sanitizeBuildingData(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const out = {};
  for (const mod of ['seismic', 'column', 'foundation', 'wind']) {
    if (raw[mod] && typeof raw[mod] === 'object') {
      out[mod] = sanitizeJsonValue(raw[mod], 0);
    }
  }
  const serialized = JSON.stringify(out);
  if (serialized.length > 260000) return null;
  return out;
}

/* ---------- Auth Middleware ---------- */
async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(authHeader);
    if (!match) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const claims = verifyToken(match[1].trim());
    if (!claims) {
      return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    }

    const vault = await readVault();
    const envAdmin = getEnvAdminConfig();

    if (claims.sub === 'admin' && claims.role === 'admin') {
      if (!envAdmin.hasEnvPasscode && !vault.adminClaim) {
        return res.status(401).json({ error: 'Admin account not configured' });
      }
      const adminVer = vault.adminClaim?.tokenVersion || 1;
      if (!envAdmin.hasEnvPasscode && claims.v !== adminVer) {
        return res.status(401).json({ error: 'Session invalidated. Please sign in again.' });
      }
      req.user = {
        id: 'admin',
        username: envAdmin.hasEnvPasscode ? envAdmin.username : vault.adminClaim.username,
        displayName: 'Administrator',
        role: 'admin'
      };
      req.vault = vault;
      return next();
    }

    const user = vault.users.find(u => u.id === claims.sub);
    if (!user || user.active === false) {
      return res.status(401).json({ error: 'Account inactive or not found' });
    }
    if ((user.tokenVersion || 1) !== claims.v) {
      return res.status(401).json({ error: 'Session expired after credential update. Please sign in again.' });
    }
    req.user = {
      id: user.id,
      username: user.username,
      displayName: user.displayName || user.username,
      role: 'user'
    };
    req.vault = vault;
    return next();
  } catch {
    return res.status(500).json({ error: 'Authentication verification failed' });
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator access required' });
  }
  return next();
}

/* ---------- Footing Calculator API (Standalone Non-Building Tool) ---------- */
function sanitizeRow(r, idx) {
  if (!r || typeof r !== 'object') return null;
  const shape = VALID_SHAPES.has(r.shape) ? r.shape : 'circular';
  return {
    id: safeNum(r.id, idx + 1, 0, Number.MAX_SAFE_INTEGER),
    name: clampStr(r.name, 40) || `F${idx + 1}`,
    gridId: clampStr(r.gridId, 40) || `A-${idx + 1}`,
    tribAreaExpr: clampStr(r.tribAreaExpr, 80) || String(safeNum(r.tribArea, 100)),
    tribArea: safeNum(r.tribArea, 100),
    dl: safeNum(r.dl, 0),
    ll: safeNum(r.ll, 0),
    sl: safeNum(r.sl, 0),
    extraP: safeNum(r.extraP, 0),
    shape,
    sizeIn: safeNum(r.sizeIn, 24, 1, 240)
  };
}

function sanitizeProject(p, idx) {
  if (!p || typeof p !== 'object') return null;
  const id = clampStr(p.id, 80);
  if (!id) return null;
  const structureType = VALID_TYPES.has(p.structureType) ? p.structureType : 'roof';
  const rawRows = Array.isArray(p.rows) ? p.rows.slice(0, 100) : [];
  const rows = rawRows.map((r, i) => sanitizeRow(r, i)).filter(Boolean);
  return {
    id,
    jobNo: clampStr(p.jobNo, 60),
    projectTitle: clampStr(p.projectTitle, 200) || `Project ${idx + 1}`,
    structureType,
    qAllow: safeNum(p.qAllow, 1500, 100, 100000),
    frostIn: safeNum(p.frostIn, 36, 0, 240),
    fcPsi: safeNum(p.fcPsi, 3000, 2000, 20000),
    savedAt: clampStr(p.savedAt, 30),
    updatedAt: safeNum(p.updatedAt, Date.now(), 0, Number.MAX_SAFE_INTEGER),
    rows
  };
}

async function readFootingStore() {
  try {
    const raw = await fs.readFile(FOOTING_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.projects)) return null;
    return {
      projects: parsed.projects,
      activeId: typeof parsed.activeId === 'string' ? clampStr(parsed.activeId, 80) : null
    };
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

async function writeFootingStore(payload) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(FOOTING_TMP, JSON.stringify(payload, null, 2), 'utf8');
  await fs.rename(FOOTING_TMP, FOOTING_FILE);
}

app.use('/api', express.json({ limit: '512kb' }));

/* ---------- Auth Routes (Modular Credentials Provider) ---------- */
app.get('/api/auth/providers', (_req, res) => {
  res.json({
    activeProvider: 'credentials',
    providers: [
      { id: 'credentials', label: 'Username & Password', enabled: true },
      { id: 'oauth_future', label: 'External Sign-In Platforms (Extensible)', enabled: false }
    ]
  });
});

app.get('/api/auth/status', async (_req, res) => {
  try {
    const vault = await readVault();
    const envAdmin = getEnvAdminConfig();
    const needsAdminSetup = !envAdmin.hasEnvPasscode && !vault.adminClaim;
    res.json({
      needsAdminSetup,
      envAdminConfigured: envAdmin.hasEnvPasscode,
      defaultAdminUsername: envAdmin.username,
      activeProvider: 'credentials',
      maxBuildings: MAX_BUILDINGS_PER_USER
    });
  } catch {
    res.status(500).json({ error: 'Unable to check authentication status' });
  }
});

app.post('/api/auth/setup-admin', async (req, res) => {
  try {
    const envAdmin = getEnvAdminConfig();
    if (envAdmin.hasEnvPasscode) {
      return res.status(409).json({ error: 'Administrator credentials are already configured via environment secrets.' });
    }
    const rawUsername = clampStr(req.body?.username || 'admin', 32);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!USERNAME_RE.test(rawUsername)) {
      return res.status(400).json({ error: 'Username must be 3–32 characters (letters, numbers, _, ., -).' });
    }
    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
    }

    const result = await withVaultLock(async () => {
      const vault = await readVault();
      if (vault.adminClaim) {
        return { conflict: true };
      }
      vault.adminClaim = {
        username: rawUsername.toLowerCase(),
        displayName: 'Administrator',
        passwordHash: hashPassword(password),
        tokenVersion: 1,
        claimedAt: new Date().toISOString()
      };
      await writeVault(vault);
      return { conflict: false, adminClaim: vault.adminClaim };
    });

    if (result.conflict) {
      return res.status(409).json({ error: 'Administrator account has already been claimed. Please sign in.' });
    }

    const token = signToken({
      sub: 'admin',
      username: result.adminClaim.username,
      role: 'admin',
      v: 1,
      exp: Date.now() + TOKEN_TTL_MS
    });

    return res.status(201).json({
      token,
      user: {
        id: 'admin',
        username: result.adminClaim.username,
        displayName: 'Administrator',
        role: 'admin'
      },
      maxBuildings: MAX_BUILDINGS_PER_USER
    });
  } catch {
    return res.status(500).json({ error: 'Unable to complete administrator setup' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const rawUsername = clampStr(req.body?.username, 64);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!rawUsername || !password) {
      return res.status(400).json({ error: 'Enter both username and password.' });
    }

    const vault = await readVault();
    const envAdmin = getEnvAdminConfig();
    const unameLower = rawUsername.toLowerCase();

    // 1. Check Admin login (env passcode overrides claimed hash)
    if (envAdmin.hasEnvPasscode && unameLower === envAdmin.username.toLowerCase()) {
      if (!timingSafeTextEqual(password, envAdmin.passcode)) {
        return res.status(401).json({ error: 'Invalid username or password.' });
      }
      const token = signToken({
        sub: 'admin',
        username: envAdmin.username,
        role: 'admin',
        v: 1,
        exp: Date.now() + TOKEN_TTL_MS
      });
      return res.json({
        token,
        user: {
          id: 'admin',
          username: envAdmin.username,
          displayName: 'Administrator',
          role: 'admin'
        },
        maxBuildings: MAX_BUILDINGS_PER_USER
      });
    }

    if (!envAdmin.hasEnvPasscode && vault.adminClaim && unameLower === vault.adminClaim.username.toLowerCase()) {
      if (!verifyScryptHash(password, vault.adminClaim.passwordHash)) {
        return res.status(401).json({ error: 'Invalid username or password.' });
      }
      const token = signToken({
        sub: 'admin',
        username: vault.adminClaim.username,
        role: 'admin',
        v: vault.adminClaim.tokenVersion || 1,
        exp: Date.now() + TOKEN_TTL_MS
      });
      return res.json({
        token,
        user: {
          id: 'admin',
          username: vault.adminClaim.username,
          displayName: 'Administrator',
          role: 'admin'
        },
        maxBuildings: MAX_BUILDINGS_PER_USER
      });
    }

    // 2. Check Provisioned User login
    const user = vault.users.find(u => u.username.toLowerCase() === unameLower);
    if (!user || !verifyScryptHash(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    if (user.active === false) {
      return res.status(403).json({ error: 'This user account has been disabled by the administrator.' });
    }

    const token = signToken({
      sub: user.id,
      username: user.username,
      role: 'user',
      v: user.tokenVersion || 1,
      exp: Date.now() + TOKEN_TTL_MS
    });

    return res.json({
      token,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        role: 'user'
      },
      maxBuildings: MAX_BUILDINGS_PER_USER
    });
  } catch {
    return res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const count = req.vault.buildings.filter(b => b.ownerId === req.user.id).length;
  res.json({
    user: req.user,
    buildingCount: count,
    maxBuildings: MAX_BUILDINGS_PER_USER
  });
});

app.post('/api/auth/change-password', requireAuth, async (req, res) => {
  try {
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!currentPassword || newPassword.length < 6 || newPassword.length > 128) {
      return res.status(400).json({ error: 'Current password and a new password (6–128 chars) are required.' });
    }

    const envAdmin = getEnvAdminConfig();
    if (req.user.id === 'admin' && envAdmin.hasEnvPasscode) {
      return res.status(400).json({ error: 'Admin password is managed by server environment configuration.' });
    }

    const outcome = await withVaultLock(async () => {
      const vault = await readVault();
      if (req.user.id === 'admin') {
        if (!vault.adminClaim || !verifyScryptHash(currentPassword, vault.adminClaim.passwordHash)) {
          return { ok: false, status: 401, error: 'Current password is incorrect.' };
        }
        vault.adminClaim.passwordHash = hashPassword(newPassword);
        vault.adminClaim.tokenVersion = (vault.adminClaim.tokenVersion || 1) + 1;
        await writeVault(vault);
        const token = signToken({
          sub: 'admin',
          username: vault.adminClaim.username,
          role: 'admin',
          v: vault.adminClaim.tokenVersion,
          exp: Date.now() + TOKEN_TTL_MS
        });
        return { ok: true, token };
      }

      const idx = vault.users.findIndex(u => u.id === req.user.id);
      if (idx === -1) return { ok: false, status: 404, error: 'User not found.' };
      const u = vault.users[idx];
      if (!verifyScryptHash(currentPassword, u.passwordHash)) {
        return { ok: false, status: 401, error: 'Current password is incorrect.' };
      }
      u.passwordHash = hashPassword(newPassword);
      u.tokenVersion = (u.tokenVersion || 1) + 1;
      u.updatedAt = new Date().toISOString();
      await writeVault(vault);
      const token = signToken({
        sub: u.id,
        username: u.username,
        role: 'user',
        v: u.tokenVersion,
        exp: Date.now() + TOKEN_TTL_MS
      });
      return { ok: true, token };
    });

    if (!outcome.ok) {
      return res.status(outcome.status).json({ error: outcome.error });
    }
    return res.json({ ok: true, token: outcome.token });
  } catch {
    return res.status(500).json({ error: 'Unable to update password' });
  }
});

/* ---------- Admin User Provisioning (No access to other users' building data) ---------- */
app.get('/api/admin/users', requireAuth, requireAdmin, (req, res) => {
  const countsByOwner = new Map();
  for (const b of req.vault.buildings) {
    countsByOwner.set(b.ownerId, (countsByOwner.get(b.ownerId) || 0) + 1);
  }
  const users = req.vault.users.map(u => ({
    id: u.id,
    username: u.username,
    displayName: u.displayName || u.username,
    active: u.active !== false,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
    buildingCount: countsByOwner.get(u.id) || 0,
    maxBuildings: MAX_BUILDINGS_PER_USER
  }));
  res.json({ users, maxBuildings: MAX_BUILDINGS_PER_USER });
});

app.post('/api/admin/users', requireAuth, requireAdmin, async (req, res) => {
  try {
    const rawUsername = clampStr(req.body?.username, 32);
    const displayName = clampStr(req.body?.displayName, 60) || rawUsername;
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!USERNAME_RE.test(rawUsername)) {
      return res.status(400).json({ error: 'Username must be 3–32 characters (letters, numbers, _, ., -).' });
    }
    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'Initial password must be 6–128 characters.' });
    }

    const envAdmin = getEnvAdminConfig();
    const outcome = await withVaultLock(async () => {
      const vault = await readVault();
      const unameLower = rawUsername.toLowerCase();
      if (
        unameLower === envAdmin.username.toLowerCase() ||
        (vault.adminClaim && unameLower === vault.adminClaim.username.toLowerCase()) ||
        vault.users.some(u => u.username.toLowerCase() === unameLower)
      ) {
        return { conflict: true };
      }
      const now = new Date().toISOString();
      const newUser = {
        id: `usr_${crypto.randomBytes(8).toString('hex')}`,
        username: rawUsername,
        displayName,
        role: 'user',
        active: true,
        passwordHash: hashPassword(password),
        tokenVersion: 1,
        createdAt: now,
        updatedAt: now
      };
      vault.users.push(newUser);
      await writeVault(vault);
      return { conflict: false, user: newUser };
    });

    if (outcome.conflict) {
      return res.status(409).json({ error: 'A user with that username already exists.' });
    }

    const u = outcome.user;
    return res.status(201).json({
      user: {
        id: u.id,
        username: u.username,
        displayName: u.displayName,
        active: u.active,
        createdAt: u.createdAt,
        buildingCount: 0,
        maxBuildings: MAX_BUILDINGS_PER_USER
      }
    });
  } catch {
    return res.status(500).json({ error: 'Unable to create user' });
  }
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const userId = clampStr(req.params.id, 40);
    if (!userId || userId === 'admin') {
      return res.status(400).json({ error: 'Invalid user target.' });
    }

    const outcome = await withVaultLock(async () => {
      const vault = await readVault();
      const user = vault.users.find(u => u.id === userId);
      if (!user) return { notFound: true };

      if (typeof req.body?.displayName === 'string') {
        const dn = clampStr(req.body.displayName, 60);
        if (dn) user.displayName = dn;
      }
      if (typeof req.body?.active === 'boolean') {
        user.active = req.body.active;
        if (!user.active) user.tokenVersion = (user.tokenVersion || 1) + 1;
      }
      if (typeof req.body?.password === 'string' && req.body.password.length > 0) {
        if (req.body.password.length < 6 || req.body.password.length > 128) {
          return { badRequest: 'Password must be 6–128 characters.' };
        }
        user.passwordHash = hashPassword(req.body.password);
        user.tokenVersion = (user.tokenVersion || 1) + 1;
      }
      user.updatedAt = new Date().toISOString();
      await writeVault(vault);
      const count = vault.buildings.filter(b => b.ownerId === user.id).length;
      return {
        user: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          active: user.active !== false,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
          buildingCount: count,
          maxBuildings: MAX_BUILDINGS_PER_USER
        }
      };
    });

    if (outcome.notFound) return res.status(404).json({ error: 'User not found.' });
    if (outcome.badRequest) return res.status(400).json({ error: outcome.badRequest });
    return res.json({ user: outcome.user });
  } catch {
    return res.status(500).json({ error: 'Unable to update user' });
  }
});

app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const userId = clampStr(req.params.id, 40);
    if (!userId || userId === 'admin') {
      return res.status(400).json({ error: 'Invalid user target.' });
    }
    const outcome = await withVaultLock(async () => {
      const vault = await readVault();
      const idx = vault.users.findIndex(u => u.id === userId);
      if (idx === -1) return { notFound: true };
      vault.users.splice(idx, 1);
      vault.buildings = vault.buildings.filter(b => b.ownerId !== userId);
      await writeVault(vault);
      return { ok: true };
    });
    if (outcome.notFound) return res.status(404).json({ error: 'User not found.' });
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Unable to delete user' });
  }
});

/* ---------- Private Per-User Building Vault (Max 3 Buildings Per User) ---------- */
app.get('/api/buildings', requireAuth, (req, res) => {
  const mine = req.vault.buildings
    .filter(b => b.ownerId === req.user.id)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  res.json({
    maxBuildings: MAX_BUILDINGS_PER_USER,
    count: mine.length,
    buildings: mine.map(b => ({
      id: b.id,
      name: b.name,
      location: b.location || '',
      notes: b.notes || '',
      createdAt: b.createdAt,
      updatedAt: b.updatedAt,
      data: b.data
    }))
  });
});

app.post('/api/buildings', requireAuth, async (req, res) => {
  try {
    const name = clampStr(req.body?.name, 100);
    if (!name) {
      return res.status(400).json({ error: 'Please enter a building name before saving.' });
    }
    const location = clampStr(req.body?.location, 100);
    const notes = clampStr(req.body?.notes, 240);
    const data = sanitizeBuildingData(req.body?.data);
    if (!data) {
      return res.status(400).json({ error: 'Invalid or oversized building data.' });
    }

    const outcome = await withVaultLock(async () => {
      const vault = await readVault();
      const owned = vault.buildings.filter(b => b.ownerId === req.user.id);
      if (owned.length >= MAX_BUILDINGS_PER_USER) {
        return { limitReached: true };
      }
      const now = new Date().toISOString();
      const record = {
        id: `bld_${crypto.randomBytes(8).toString('hex')}`,
        ownerId: req.user.id,
        name,
        location,
        notes,
        createdAt: now,
        updatedAt: now,
        data
      };
      vault.buildings.push(record);
      await writeVault(vault);
      return { limitReached: false, building: record };
    });

    if (outcome.limitReached) {
      return res.status(403).json({
        error: `Maximum ${MAX_BUILDINGS_PER_USER} buildings allowed per user. Update or delete an existing building.`
      });
    }

    const b = outcome.building;
    return res.status(201).json({
      building: {
        id: b.id,
        name: b.name,
        location: b.location,
        notes: b.notes,
        createdAt: b.createdAt,
        updatedAt: b.updatedAt,
        data: b.data
      }
    });
  } catch {
    return res.status(500).json({ error: 'Unable to save building' });
  }
});

app.put('/api/buildings/:id', requireAuth, async (req, res) => {
  try {
    const buildingId = clampStr(req.params.id, 60);
    const name = clampStr(req.body?.name, 100);
    if (!name) {
      return res.status(400).json({ error: 'Building name cannot be empty.' });
    }
    const location = clampStr(req.body?.location, 100);
    const notes = clampStr(req.body?.notes, 240);
    const data = sanitizeBuildingData(req.body?.data);
    if (!data) {
      return res.status(400).json({ error: 'Invalid or oversized building data.' });
    }

    const outcome = await withVaultLock(async () => {
      const vault = await readVault();
      const record = vault.buildings.find(b => b.id === buildingId);
      if (!record) return { status: 404, error: 'Building not found.' };
      if (record.ownerId !== req.user.id) {
        return { status: 403, error: 'Access denied: this building belongs to another user.' };
      }
      record.name = name;
      record.location = location;
      record.notes = notes;
      record.updatedAt = new Date().toISOString();
      record.data = data;
      await writeVault(vault);
      return { status: 200, building: record };
    });

    if (outcome.status !== 200) {
      return res.status(outcome.status).json({ error: outcome.error });
    }
    const b = outcome.building;
    return res.json({
      building: {
        id: b.id,
        name: b.name,
        location: b.location,
        notes: b.notes,
        createdAt: b.createdAt,
        updatedAt: b.updatedAt,
        data: b.data
      }
    });
  } catch {
    return res.status(500).json({ error: 'Unable to update building' });
  }
});

app.delete('/api/buildings/:id', requireAuth, async (req, res) => {
  try {
    const buildingId = clampStr(req.params.id, 60);
    const outcome = await withVaultLock(async () => {
      const vault = await readVault();
      const idx = vault.buildings.findIndex(b => b.id === buildingId);
      if (idx === -1) return { status: 404, error: 'Building not found.' };
      if (vault.buildings[idx].ownerId !== req.user.id) {
        return { status: 403, error: 'Access denied: this building belongs to another user.' };
      }
      vault.buildings.splice(idx, 1);
      await writeVault(vault);
      return { status: 200 };
    });

    if (outcome.status !== 200) {
      return res.status(outcome.status).json({ error: outcome.error });
    }
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ error: 'Unable to delete building' });
  }
});

/* ---------- Standalone Non-Building Footing Endpoints ---------- */
app.get('/api/footing-projects', async (_req, res) => {
  try {
    const store = await readFootingStore();
    if (!store) {
      return res.json({ initialized: false, projects: [], activeId: null });
    }
    return res.json({ initialized: true, projects: store.projects, activeId: store.activeId });
  } catch {
    return res.status(500).json({ error: 'Unable to read saved projects' });
  }
});

app.put('/api/footing-projects', async (req, res) => {
  try {
    const body = req.body;
    if (!body || typeof body !== 'object' || !Array.isArray(body.projects) || body.projects.length > 200) {
      return res.status(400).json({ error: 'Invalid projects payload' });
    }
    const projects = body.projects.map((p, i) => sanitizeProject(p, i)).filter(Boolean);
    const activeId = typeof body.activeId === 'string' && body.activeId.trim() ? clampStr(body.activeId, 80) : null;
    await writeFootingStore({ projects, activeId });
    return res.json({ ok: true, count: projects.length });
  } catch {
    return res.status(500).json({ error: 'Unable to save projects' });
  }
});

// Serve only the site's own files, never the data folder, server source or .env
for (const dir of ['css', 'js', 'assets', 'public', 'src/assets']) {
  app.use(`/${dir}`, express.static(path.join(__dirname, dir)));
}
app.get('/photo-credits.html', (_req, res) => {
  res.sendFile(path.join(__dirname, 'photo-credits.html'));
});

app.get('/footing.html', (_req, res) => {
  res.sendFile(path.join(__dirname, 'footing.html'));
});

app.get('/footing', (_req, res) => {
  res.sendFile(path.join(__dirname, 'footing.html'));
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// `npm run local` keeps the site on this computer only; `npm start` listens on all interfaces
const HOST = process.argv.includes('--local') ? '127.0.0.1' : '0.0.0.0';
app.listen(PORT, HOST, () => {
  console.log(`Structural Tools is running at http://localhost:${PORT}`);
});
