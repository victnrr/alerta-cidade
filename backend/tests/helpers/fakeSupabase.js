// Dublê do cliente Supabase (Auth e Storage) usado pela API.
// O backend delega autenticação ao Supabase Auth e o armazenamento de mídia ao
// Supabase Storage — serviços externos que não fazem parte do código testado.
// Aqui cada conta recebe um token opaco; supabase.auth.getUser(token) devolve
// o usuário correspondente, como faria o serviço real.

const crypto = require('crypto');
const prisma = require('./fakePrisma');

const state = {
  accounts: [], // { id, email, password, token }
  storedObjects: [], // caminhos enviados ao Storage
};

function issueToken() {
  return `test-token-${crypto.randomUUID()}`;
}

const client = {
  auth: {
    async getUser(token) {
      const acc = state.accounts.find(a => a.token === token);
      if (!acc) return { data: { user: null }, error: { message: 'invalid JWT' } };
      return { data: { user: { id: acc.id, email: acc.email } }, error: null };
    },
    async signUp({ email, password }) {
      if (state.accounts.some(a => a.email === email)) {
        return { data: { user: null, session: null }, error: { message: 'User already registered' } };
      }
      const acc = { id: crypto.randomUUID(), email, password, token: issueToken() };
      state.accounts.push(acc);
      prisma.__db.authUsers.push({ id: acc.id, email });
      return { data: { user: { id: acc.id, email }, session: { access_token: acc.token } }, error: null };
    },
    async signInWithPassword({ email, password }) {
      const acc = state.accounts.find(a => a.email === email && a.password === password);
      if (!acc) return { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } };
      return { data: { user: { id: acc.id, email }, session: { access_token: acc.token } }, error: null };
    },
  },
};

const adminClient = {
  storage: {
    from() {
      return {
        async upload(objectPath) {
          state.storedObjects.push(objectPath);
          return { data: { path: objectPath }, error: null };
        },
        getPublicUrl(objectPath) {
          return { data: { publicUrl: `https://storage.test/media/${objectPath}` } };
        },
        async remove(paths) {
          state.storedObjects = state.storedObjects.filter(p => !paths.includes(p));
          return { error: null };
        },
      };
    },
  },
  auth: {
    admin: {
      async createUser({ email, password }) {
        if (state.accounts.some(a => a.email === email)) {
          return { data: { user: null }, error: { code: 'user_already_exists', message: 'exists' } };
        }
        const acc = { id: crypto.randomUUID(), email, password, token: issueToken() };
        state.accounts.push(acc);
        prisma.__db.authUsers.push({ id: acc.id, email });
        return { data: { user: { id: acc.id, email } }, error: null };
      },
      async updateUserById(id, { password }) {
        const acc = state.accounts.find(a => a.id === id);
        if (acc) acc.password = password;
        return { error: null };
      },
      async deleteUser() { return { error: null }; },
    },
  },
};

/** Cria uma conta já com perfil e papel definidos; devolve { id, token, name }. */
async function createAccount(name, email, role) {
  const acc = { id: crypto.randomUUID(), email, password: 'senha-teste', token: issueToken() };
  state.accounts.push(acc);
  prisma.__db.authUsers.push({ id: acc.id, email });
  await prisma.user.create({ data: { id: acc.id, name, role } });
  return { id: acc.id, token: acc.token, name };
}

function reset() {
  state.accounts = [];
  state.storedObjects = [];
}

module.exports = {
  client,
  adminModule: { getSupabaseAdmin: () => adminClient },
  createAccount,
  state,
  reset,
};
