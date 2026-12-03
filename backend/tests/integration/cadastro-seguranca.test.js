// Testes de integração (API HTTP) — RF01 Cadastro e RNF01 Segurança/controle de acesso.

const { request, app, prisma, resetAll, seedAccounts, auth } = require('../helpers/context');

beforeEach(resetAll);

describe('CT-001 [RF01/RN01] Cadastro válido cria conta sempre como CIDADÃO', () => {
  test('cadastro com dados válidos retorna 201, token e papel "cidadao"', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Maria Oliveira', email: 'maria@mail.com', password: '123456',
    });
    expect(res.status).toBe(201);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ name: 'Maria Oliveira', email: 'maria@mail.com', role: 'cidadao' });
    expect(res.body.user).not.toHaveProperty('password');
  });

  test('campo "role" enviado no corpo é ignorado (não há elevação de privilégio)', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Invasor', email: 'invasor@mail.com', password: '123456', role: 'SUPERADMIN',
    });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('cidadao');
    expect(prisma.__db.users.find(u => u.name === 'Invasor').role).toBe('cidadao');
  });

  test('e-mail já cadastrado retorna 409', async () => {
    const dados = { name: 'Maria', email: 'maria@mail.com', password: '123456' };
    await request(app).post('/api/auth/register').send(dados);
    const res = await request(app).post('/api/auth/register').send(dados);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Já existe uma conta com esse e-mail.');
  });
});

describe('CT-002 [RF01] Cadastro — valor-limite da senha pela API', () => {
  test.each([
    [5, 400], [6, 201], [72, 201], [73, 400],
  ])('senha com %i caracteres → HTTP %i', async (len, status) => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Teste Limite', email: `limite${len}@mail.com`, password: 'p'.repeat(len),
    });
    expect(res.status).toBe(status);
    if (status === 400) {
      expect(res.body.error).toBe('Dados inválidos.');
      expect(prisma.__db.users).toHaveLength(0);
    }
  });
});

describe('CT-013 [RNF01] Rotas protegidas exigem token válido e papel atual do banco', () => {
  test('sem cabeçalho Authorization → 401', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Token de autenticação ausente.');
  });

  test('token inválido → 401', async () => {
    const res = await request(app).get('/api/auth/me').set('Authorization', 'Bearer token-falso');
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('Token inválido ou expirado.');
  });

  test('esquema diferente de Bearer → 401', async () => {
    const { cidadao } = await seedAccounts();
    const res = await request(app).get('/api/auth/me').set('Authorization', `Basic ${cidadao.token}`);
    expect(res.status).toBe(401);
  });

  test('/auth/me com token válido devolve perfil sem dados sensíveis', async () => {
    const { cidadao } = await seedAccounts();
    const res = await request(app).get('/api/auth/me').set(auth(cidadao));
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ id: cidadao.id, role: 'cidadao' });
    expect(Object.keys(res.body.user)).not.toEqual(expect.arrayContaining(['password']));
  });

  test('rota de SUPERADMIN acessada por ADMIN → 403', async () => {
    const { admin } = await seedAccounts();
    const res = await request(app).get('/api/users').set(auth(admin));
    expect(res.status).toBe(403);
  });

  test('promoção de papel passa a valer na requisição seguinte (papel lido do banco)', async () => {
    const { cidadao, superadmin } = await seedAccounts();
    const antes = await request(app).get('/api/users').set(auth(cidadao));
    expect(antes.status).toBe(403);

    const promo = await request(app).patch(`/api/users/${cidadao.id}/role`).set(auth(superadmin)).send({ role: 'SUPERADMIN' });
    expect(promo.status).toBe(200);

    const depois = await request(app).get('/api/users').set(auth(cidadao));
    expect(depois.status).toBe(200);
    expect(depois.body.users.every(u => !('password' in u))).toBe(true);
  });

  test('SUPERADMIN não pode alterar o próprio papel → 400', async () => {
    const { superadmin } = await seedAccounts();
    const res = await request(app).patch(`/api/users/${superadmin.id}/role`).set(auth(superadmin)).send({ role: 'CIDADAO' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Não é possível alterar o próprio papel.');
  });
});
