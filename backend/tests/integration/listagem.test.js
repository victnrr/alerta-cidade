// Testes de integração (API HTTP) — RF06 Consulta e filtro de denúncias.

const { request, app, resetAll, seedAccounts, auth, postDenuncia, DENUNCIA_VALIDA } = require('../helpers/context');

let contas;

beforeEach(async () => {
  resetAll();
  contas = await seedAccounts();
});

const listar = query => request(app).get('/api/denuncias').query(query);

describe('CT-012 [RF06] Filtro de denúncias por status', () => {
  test('denúncia recém-criada aparece no filtro status=ABERTO', async () => {
    const criada = await postDenuncia(contas.cidadao);
    expect(criada.status).toBe(201);

    const res = await listar({ status: 'ABERTO' });
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.denuncias.map(d => d.id)).toEqual([criada.body.denuncia.id]);
  });

  test('após o admin alterar para RESOLVIDO, aparece em status=RESOLVIDO e sai de status=ABERTO', async () => {
    const criada = await postDenuncia(contas.cidadao);
    await request(app).patch(`/api/denuncias/${criada.body.denuncia.id}/status`)
      .set(auth(contas.admin)).send({ status: 'RESOLVIDO' });

    expect((await listar({ status: 'RESOLVIDO' })).body.total).toBe(1);
    expect((await listar({ status: 'ABERTO' })).body.total).toBe(0);
  });

  test('denúncia que voltou para ABERTO e denúncia nova aparecem juntas em status=ABERTO', async () => {
    const a = await postDenuncia(contas.cidadao);
    await postDenuncia(contas.cidadao2, { ...DENUNCIA_VALIDA, title: 'Lixo na esquina', category: 'LIXO' });
    const url = `/api/denuncias/${a.body.denuncia.id}/status`;
    await request(app).patch(url).set(auth(contas.admin)).send({ status: 'EM_ANALISE' });
    await request(app).patch(url).set(auth(contas.admin)).send({ status: 'ABERTO' });

    expect((await listar({ status: 'ABERTO' })).body.total).toBe(2);
  });
});

describe('AT-08 [RF06] Filtros de categoria, busca textual e paginação', () => {
  beforeEach(async () => {
    await postDenuncia(contas.cidadao);
    await postDenuncia(contas.cidadao2, { ...DENUNCIA_VALIDA, title: 'Poste apagado', category: 'ILUMINACAO', location: 'Rua das Acácias' });
    await postDenuncia(contas.cidadao2, { ...DENUNCIA_VALIDA, title: 'Semáforo quebrado', category: 'SEMAFORO', location: 'Av. Nazaré' });
  });

  test('filtro por categoria retorna apenas a categoria pedida', async () => {
    const res = await listar({ category: 'ILUMINACAO' });
    expect(res.body.total).toBe(1);
    expect(res.body.denuncias[0].title).toBe('Poste apagado');
  });

  test('busca é case-insensitive e considera o campo local', async () => {
    const res = await listar({ search: 'acácias' });
    expect(res.body.denuncias.map(d => d.title)).toEqual(['Poste apagado']);
  });

  test.each([[0, 400], [1, 200], [100, 200], [101, 400]])('pageSize=%i → HTTP %i (valor-limite)', async (pageSize, status) => {
    expect((await listar({ pageSize })).status).toBe(status);
  });

  test('ordenação padrão é da mais recente para a mais antiga', async () => {
    const res = await listar({});
    expect(res.body.denuncias.map(d => d.title)).toEqual(['Semáforo quebrado', 'Poste apagado', 'Buraco grande na Av. das Palmeiras']);
  });

  test('status inválido na query → 400', async () => {
    expect((await listar({ status: 'QUALQUER' })).status).toBe(400);
  });
});

describe('CT-012b [RF06/RF05] Testes acrescentados após a correção do status', () => {
  const { prisma } = require('../helpers/context');

  test('API devolve o status sempre no formato do enum documentado (maiúsculas)', async () => {
    const criada = await postDenuncia(contas.cidadao);
    expect(criada.body.denuncia.status).toBe('ABERTO');
    const res = await listar({});
    expect(res.body.denuncias[0].status).toBe('ABERTO');
  });

  test('registro legado gravado em maiúsculas continua aparecendo no filtro', async () => {
    const criada = await postDenuncia(contas.cidadao);
    prisma.__db.denuncias.find(d => d.id === criada.body.denuncia.id).status = 'EM_ANALISE';
    expect((await listar({ status: 'EM_ANALISE' })).body.total).toBe(1);
  });

  test.each(['RESOLVIDO', 'resolvido'])('autor confirma resolução com status gravado como "%s"', async gravado => {
    const criada = await postDenuncia(contas.cidadao);
    prisma.__db.denuncias.find(d => d.id === criada.body.denuncia.id).status = gravado;
    const res = await request(app).post(`/api/denuncias/${criada.body.denuncia.id}/confirm-resolved`).set(auth(contas.cidadao));
    expect(res.status).toBe(200);
  });
});
