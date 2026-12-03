// Testes de integração (API HTTP) — RF03 Moderação, RF04 Status, RF05 Confirmação de resolução.

const { request, app, prisma, resetAll, seedAccounts, auth, postDenuncia } = require('../helpers/context');

let contas;
let denunciaId;

const notificacoesDe = userId => prisma.__db.notifications.filter(n => n.user_id === userId);

beforeEach(async () => {
  resetAll();
  contas = await seedAccounts();
  const res = await postDenuncia(contas.cidadao);
  denunciaId = res.body.denuncia.id;
});

describe('CT-009 [RF03/RN04] Moderação: validar e remover denúncia', () => {
  test('moderador valida → validated = true e autor é notificado', async () => {
    const res = await request(app).post(`/api/denuncias/${denunciaId}/validate`).set(auth(contas.moderador));
    expect(res.status).toBe(200);
    expect(res.body.denuncia.validated).toBe(true);
    expect(notificacoesDe(contas.cidadao.id).map(n => n.message))
      .toContain('Sua denúncia "Buraco grande na Av. das Palmeiras" foi validada pela moderação.');
  });

  test('moderador remove → some da listagem e o detalhe retorna 404 (remoção lógica)', async () => {
    const rem = await request(app).post(`/api/denuncias/${denunciaId}/remove`).set(auth(contas.moderador));
    expect(rem.status).toBe(200);
    expect(prisma.__db.denuncias.find(d => d.id === denunciaId).removido).toBe(true); // registro preservado

    const lista = await request(app).get('/api/denuncias');
    expect(lista.body.total).toBe(0);
    const det = await request(app).get(`/api/denuncias/${denunciaId}`);
    expect(det.status).toBe(404);
  });

  test.each(['cidadao', 'admin'])('papel %s não pode moderar → 403', async papel => {
    const res = await request(app).post(`/api/denuncias/${denunciaId}/validate`).set(auth(contas[papel]));
    expect(res.status).toBe(403);
    expect(prisma.__db.denuncias[0].validated).toBe(false);
  });

  test('validar denúncia inexistente → 404', async () => {
    const res = await request(app)
      .post('/api/denuncias/7d1b2c3e-4f50-4a6b-8c7d-9e0f1a2b3c4d/validate')
      .set(auth(contas.moderador));
    expect(res.status).toBe(404);
  });
});

describe('CT-010 [RF04/RN05] Administração altera status e o autor é notificado', () => {
  test('admin altera para EM_ANDAMENTO → 200 e notificação com o rótulo do status', async () => {
    const res = await request(app).patch(`/api/denuncias/${denunciaId}/status`)
      .set(auth(contas.admin)).send({ status: 'EM_ANDAMENTO' });
    expect(res.status).toBe(200);
    const det = await request(app).get(`/api/denuncias/${denunciaId}`);
    expect(String(det.body.denuncia.status).toUpperCase()).toBe('EM_ANDAMENTO');
    expect(notificacoesDe(contas.cidadao.id).map(n => n.message))
      .toContain('Sua denúncia "Buraco grande na Av. das Palmeiras" mudou para o status "Em andamento".');
  });

  test('status fora do domínio ("CONCLUIDO") → 400 e status inalterado', async () => {
    const res = await request(app).patch(`/api/denuncias/${denunciaId}/status`)
      .set(auth(contas.admin)).send({ status: 'CONCLUIDO' });
    expect(res.status).toBe(400);
    expect(String(prisma.__db.denuncias[0].status).toUpperCase()).toBe('ABERTO');
  });

  test('moderador não altera status → 403', async () => {
    const res = await request(app).patch(`/api/denuncias/${denunciaId}/status`)
      .set(auth(contas.moderador)).send({ status: 'RESOLVIDO' });
    expect(res.status).toBe(403);
  });

  test('superadmin que é autor da própria denúncia não recebe notificação de si mesmo', async () => {
    const propria = await postDenuncia(contas.superadmin);
    await request(app).patch(`/api/denuncias/${propria.body.denuncia.id}/status`)
      .set(auth(contas.superadmin)).send({ status: 'EM_ANALISE' });
    expect(notificacoesDe(contas.superadmin.id)).toHaveLength(0);
  });
});

describe('CT-011 [RF05/RN06] Somente o autor confirma a resolução, e só se status = RESOLVIDO', () => {
  const resolver = () => request(app).patch(`/api/denuncias/${denunciaId}/status`)
    .set(auth(contas.admin)).send({ status: 'RESOLVIDO' });
  const confirmar = conta => request(app).post(`/api/denuncias/${denunciaId}/confirm-resolved`).set(auth(conta));

  test('autor confirma denúncia RESOLVIDA → 200 e confirmed_resolved = true', async () => {
    await resolver();
    const res = await confirmar(contas.cidadao);
    expect(res.status).toBe(200);
    expect(res.body.denuncia.confirmed_resolved).toBe(true);
  });

  test('autor tenta confirmar denúncia ainda ABERTA → 400', async () => {
    const res = await confirmar(contas.cidadao);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('A denúncia ainda não foi marcada como resolvida pela administração.');
  });

  test('outro cidadão tenta confirmar → 403', async () => {
    await resolver();
    const res = await confirmar(contas.cidadao2);
    expect(res.status).toBe(403);
    expect(prisma.__db.denuncias[0].confirmed_resolved).toBe(false);
  });
});
