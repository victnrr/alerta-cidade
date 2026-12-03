// Utilitários compartilhados pelos testes de integração.
const request = require('supertest');
const app = require('../../src/app');
const prisma = require('./fakePrisma');
const supabase = require('./fakeSupabase');

function resetAll() {
  prisma.__reset();
  supabase.reset();
}

/** Cria uma conta de cada papel e devolve { cidadao, cidadao2, moderador, admin, superadmin }. */
async function seedAccounts() {
  return {
    cidadao: await supabase.createAccount('Ana Souza', 'ana@mail.com', 'cidadao'),
    cidadao2: await supabase.createAccount('Pedro Rocha', 'pedro@mail.com', 'cidadao'),
    moderador: await supabase.createAccount('Fernanda Lima', 'moderadora@urbano.com', 'moderador'),
    admin: await supabase.createAccount('Carlos Mendes', 'admin@urbano.com', 'admin'),
    superadmin: await supabase.createAccount('Super Admin', 'super@urbano.com', 'superadmin'),
  };
}

const auth = account => ({ Authorization: `Bearer ${account.token}` });

const DENUNCIA_VALIDA = {
  title: 'Buraco grande na Av. das Palmeiras',
  description: 'Buraco profundo próximo ao ponto de ônibus.',
  location: 'Av. das Palmeiras, 450 - Centro',
  category: 'BURACO',
};

/** Cria uma denúncia pela API (multipart, como faz o front-end). */
function postDenuncia(account, fields = DENUNCIA_VALIDA) {
  const req = request(app).post('/api/denuncias').set(auth(account));
  Object.entries(fields).forEach(([k, v]) => req.field(k, String(v)));
  return req;
}

module.exports = { request, app, prisma, supabase, resetAll, seedAccounts, auth, postDenuncia, DENUNCIA_VALIDA };
