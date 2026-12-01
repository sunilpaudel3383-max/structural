import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const DATA_DIR = path.resolve(__dirname, 'data');
const DATA_FILE = path.resolve(DATA_DIR, 'footing-projects.json');
const TMP_FILE = path.resolve(DATA_DIR, 'footing-projects.tmp.json');

if (!DATA_FILE.startsWith(DATA_DIR + path.sep) || !TMP_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid storage path configuration');
}

const VALID_TYPES = new Set(['roof', 'deck', 'pergola']);
const VALID_SHAPES = new Set(['circular', 'square']);

const clampStr = (val, maxLen) => (typeof val === 'string' ? val.trim().slice(0, maxLen) : '');
const safeNum = (val, fallback, min = 0, max = 1e7) => {
  const n = Number(val);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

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

async function readStore() {
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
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

async function writeStore(payload) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(TMP_FILE, JSON.stringify(payload, null, 2), 'utf8');
  await fs.rename(TMP_FILE, DATA_FILE);
}

app.use('/api', express.json({ limit: '256kb' }));

app.get('/api/footing-projects', async (_req, res) => {
  try {
    const store = await readStore();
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
    await writeStore({ projects, activeId });
    return res.json({ ok: true, count: projects.length });
  } catch {
    return res.status(500).json({ error: 'Unable to save projects' });
  }
});

app.use(express.static(__dirname));

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running at http://0.0.0.0:${PORT}`);
});
