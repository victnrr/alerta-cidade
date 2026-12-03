// Dublê (fake) em memória do PrismaClient usado pela API.
//
// Motivo: no ambiente em que os testes foram executados não foi possível baixar
// os binários do motor do Prisma (binaries.prisma.sh bloqueado), portanto o
// PrismaClient real não pôde ser gerado. Este fake implementa apenas as
// operações que os controllers, middlewares e services do projeto utilizam,
// reproduzindo os valores padrão declarados em prisma/schema.prisma
// (ex.: Denuncia.status @default("aberto"), validated/removido = false) e os
// códigos de erro do Prisma tratados pelo errorHandler (P2025 e P2002).
//
// Limitação: o fake NÃO comprova o comportamento do banco PostgreSQL real
// (constraints, tipos uuid, collation). Ele permite exercitar, de ponta a
// ponta, rotas → middlewares → validadores → controllers → services.

const crypto = require('crypto');

const db = {
  authUsers: [],   // auth.users (Supabase) — apenas id e e-mail
  users: [],       // public.profiles
  denuncias: [],
  media: [],
  likes: [],
  comments: [],
  notifications: [],
};

let clock = Date.parse('2026-11-28T12:00:00.000Z');
function now() {
  clock += 1000; // garante timestamps distintos e crescentes
  return new Date(clock);
}

function prismaError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function matchValue(actual, cond) {
  if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
    if ('in' in cond) return cond.in.includes(actual);
    if ('contains' in cond) {
      const a = String(actual ?? '');
      return cond.mode === 'insensitive'
        ? a.toLowerCase().includes(String(cond.contains).toLowerCase())
        : a.includes(cond.contains);
    }
    if ('equals' in cond) return actual === cond.equals;
  }
  return actual === cond;
}

function matchWhere(record, where = {}) {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'OR') return cond.some(sub => matchWhere(record, sub));
    if (key === 'AND') return cond.every(sub => matchWhere(record, sub));
    return matchValue(record[key], cond);
  });
}

function sortBy(rows, orderBy, extra) {
  if (!orderBy) return rows;
  const [[field, dir]] = Object.entries(orderBy);
  const sign = (typeof dir === 'object' ? dir._count : dir) === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = extra ? extra(a, field) : a[field];
    const vb = extra ? extra(b, field) : b[field];
    if (va < vb) return -1 * sign;
    if (va > vb) return 1 * sign;
    return 0;
  });
}

const clone = obj => (obj ? { ...obj } : obj);

// ---------- profiles (User) ----------
function withAuthUser(user) {
  if (!user) return null;
  const auth = db.authUsers.find(a => a.id === user.id);
  return { ...user, authUser: auth ? { email: auth.email } : null };
}

const user = {
  async findUnique({ where }) {
    return clone(db.users.find(u => u.id === where.id)) || null;
  },
  async findMany({ where = {} } = {}) {
    return db.users.filter(u => matchWhere(u, where)).map(withAuthUser);
  },
  async create({ data }) {
    const row = { role: 'cidadao', photo_url: null, created_at: now(), updated_at: now(), ...data };
    db.users.push(row);
    return clone(row);
  },
  async update({ where, data, include }) {
    const row = db.users.find(u => u.id === where.id);
    if (!row) throw prismaError('P2025', 'Record to update not found.');
    Object.assign(row, data, { updated_at: now() });
    return include?.authUser ? withAuthUser(row) : clone(row);
  },
  async upsert({ where, update, create }) {
    const row = db.users.find(u => u.id === where.id);
    if (row) return this.update({ where, data: update });
    return this.create({ data: create });
  },
};

// ---------- denuncias ----------
function enrichDenuncia(d) {
  if (!d) return null;
  const author = db.users.find(u => u.id === d.user_id);
  const responder = db.users.find(u => u.id === d.official_response_by);
  return {
    ...d,
    profiles_denuncias_user_idToprofiles: author
      ? { id: author.id, name: author.name, photo_url: author.photo_url }
      : null,
    profiles_denuncias_official_response_byToprofiles: responder ? { name: responder.name } : null,
    denuncia_media: db.media.filter(m => m.denuncia_id === d.id).map(clone),
    _count: {
      comments: db.comments.filter(c => c.denuncia_id === d.id).length,
      likes: db.likes.filter(l => l.denuncia_id === d.id).length,
    },
  };
}

const denuncia = {
  async findUnique({ where, select }) {
    const row = db.denuncias.find(d => d.id === where.id);
    if (!row) return null;
    return select ? enrichDenuncia(row) : clone(row);
  },
  async findMany({ where = {}, orderBy, skip = 0, take, select } = {}) {
    let rows = db.denuncias.filter(d => matchWhere(d, where));
    rows = sortBy(rows, orderBy, (r, field) => (field === 'likes'
      ? db.likes.filter(l => l.denuncia_id === r.id).length
      : r[field]));
    rows = rows.slice(skip, take === undefined ? undefined : skip + take);
    return rows.map(r => (select ? enrichDenuncia(r) : clone(r)));
  },
  async count({ where = {} } = {}) {
    return db.denuncias.filter(d => matchWhere(d, where)).length;
  },
  async create({ data }) {
    const { profiles_denuncias_user_idToprofiles: rel, ...rest } = data;
    const userId = rest.user_id || rel?.connect?.id;
    if (!db.users.some(u => u.id === userId)) {
      throw prismaError('P2025', 'Related profile not found.');
    }
    // valores padrão conforme prisma/schema.prisma (model Denuncia)
    const row = {
      id: crypto.randomUUID(),
      status: 'aberto',
      validated: false,
      confirmed_resolved: false,
      removido: false,
      official_response: null,
      official_response_at: null,
      official_response_by: null,
      official_response_author: null,
      official_response_date: null,
      latitude: null,
      longitude: null,
      media_url: null,
      media_type: null,
      created_at: now(),
      updated_at: now(),
      ...rest,
      user_id: userId,
    };
    if (row.latitude === undefined) row.latitude = null;
    if (row.longitude === undefined) row.longitude = null;
    db.denuncias.push(row);
    return clone(row);
  },
  async update({ where, data }) {
    const row = db.denuncias.find(d => d.id === where.id);
    if (!row) throw prismaError('P2025', 'Record to update not found.');
    Object.assign(row, data, { updated_at: now() });
    return clone(row);
  },
};

const denuncia_media = {
  async create({ data }) {
    const row = { id: crypto.randomUUID(), created_at: now(), ...data };
    db.media.push(row);
    return clone(row);
  },
};

// ---------- likes ----------
const like = {
  async findUnique({ where }) {
    const key = where.denuncia_id_user_id;
    return clone(db.likes.find(l => l.denuncia_id === key.denuncia_id && l.user_id === key.user_id)) || null;
  },
  async findMany({ where = {} } = {}) {
    return db.likes.filter(l => matchWhere(l, where)).map(clone);
  },
  async create({ data }) {
    if (db.likes.some(l => l.denuncia_id === data.denuncia_id && l.user_id === data.user_id)) {
      throw prismaError('P2002', 'Unique constraint failed.');
    }
    const row = { id: crypto.randomUUID(), created_at: now(), ...data };
    db.likes.push(row);
    return clone(row);
  },
  async delete({ where }) {
    const idx = db.likes.findIndex(l => l.id === where.id);
    if (idx < 0) throw prismaError('P2025', 'Record to delete does not exist.');
    return db.likes.splice(idx, 1)[0];
  },
  async count({ where = {} } = {}) {
    return db.likes.filter(l => matchWhere(l, where)).length;
  },
};

// ---------- comments ----------
const comment = {
  async findUnique({ where }) {
    return clone(db.comments.find(c => c.id === where.id)) || null;
  },
  async findMany({ where = {}, orderBy } = {}) {
    const rows = sortBy(db.comments.filter(c => matchWhere(c, where)), orderBy);
    return rows.map(c => {
      const author = db.users.find(u => u.id === c.user_id);
      return { ...c, profiles: author ? { id: author.id, name: author.name, photo_url: author.photo_url } : null };
    });
  },
  async create({ data }) {
    const row = { id: crypto.randomUUID(), created_at: now(), updated_at: now(), ...data };
    db.comments.push(row);
    return clone(row);
  },
  async delete({ where }) {
    const target = db.comments.find(c => c.id === where.id);
    if (!target) throw prismaError('P2025', 'Record to delete does not exist.');
    // onDelete: Cascade em Comment.parent
    const toRemove = new Set([target.id]);
    let changed = true;
    while (changed) {
      changed = false;
      db.comments.forEach(c => {
        if (c.parent_id && toRemove.has(c.parent_id) && !toRemove.has(c.id)) {
          toRemove.add(c.id);
          changed = true;
        }
      });
    }
    db.comments = db.comments.filter(c => !toRemove.has(c.id));
    return target;
  },
};

// ---------- notifications ----------
const notification = {
  async create({ data }) {
    const row = { id: crypto.randomUUID(), read: false, type: null, title: null, created_at: now(), ...data };
    db.notifications.push(row);
    return clone(row);
  },
  async findMany({ where = {}, orderBy, take } = {}) {
    const rows = sortBy(db.notifications.filter(n => matchWhere(n, where)), orderBy);
    return rows.slice(0, take).map(clone);
  },
  async count({ where = {} } = {}) {
    return db.notifications.filter(n => matchWhere(n, where)).length;
  },
  async updateMany({ where = {}, data }) {
    const rows = db.notifications.filter(n => matchWhere(n, where));
    rows.forEach(n => Object.assign(n, data));
    return { count: rows.length };
  },
};

const prisma = {
  user,
  denuncia,
  denuncia_media,
  like,
  comment,
  notification,
  async $transaction(fn) {
    return fn(prisma);
  },
  async $disconnect() {},
};

function reset() {
  Object.keys(db).forEach(key => { db[key] = []; });
}

module.exports = prisma;
module.exports.__db = db;
module.exports.__reset = reset;
