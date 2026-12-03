// Testes de integração (API HTTP) — RF02 Registro de denúncia e RNF02 Integridade de mídia.

const fs = require('fs');
const path = require('path');
const { request, app, prisma, supabase, resetAll, seedAccounts, auth, postDenuncia, DENUNCIA_VALIDA } = require('../helpers/context');
const media = require('../helpers/media');

let contas;
const pastaUploads = () => path.join(process.env.UPLOAD_DIR, 'denuncias');
const arquivosRestantes = () => (fs.existsSync(pastaUploads()) ? fs.readdirSync(pastaUploads()) : []);

beforeEach(async () => {
  resetAll();
  contas = await seedAccounts();
});

describe('CT-003 [RF02] Cidadão registra denúncia válida', () => {
  test('retorna 201, autor correto, status inicial "Aberto" e não validada', async () => {
    const res = await postDenuncia(contas.cidadao);
    expect(res.status).toBe(201);
    expect(res.body.denuncia).toMatchObject({
      title: DENUNCIA_VALIDA.title,
      category: 'buraco',
      validated: false,
      removed: false,
      media: null,
      author: { id: contas.cidadao.id, name: 'Ana Souza' },
    });
    expect(String(res.body.denuncia.status).toUpperCase()).toBe('ABERTO');
    expect(prisma.__db.denuncias).toHaveLength(1);
  });

  test('coordenadas válidas são persistidas como números', async () => {
    const res = await postDenuncia(contas.cidadao, { ...DENUNCIA_VALIDA, latitude: '-1.4558', longitude: '-48.4902' });
    expect(res.status).toBe(201);
    expect(res.body.denuncia.latitude).toBeCloseTo(-1.4558);
    expect(res.body.denuncia.longitude).toBeCloseTo(-48.4902);
  });
});

describe('CT-004 [RF02] Título — valor-limite pela API', () => {
  test.each([[2, 400], [3, 201], [90, 201], [91, 400]])('título com %i caracteres → HTTP %i', async (len, status) => {
    const res = await postDenuncia(contas.cidadao, { ...DENUNCIA_VALIDA, title: 'T'.repeat(len) });
    expect(res.status).toBe(status);
  });
});

describe('CT-005 [RF02] Categoria — particionamento de equivalência pela API', () => {
  test.each([['SEMAFORO', 201], ['ENCHENTE', 400], ['', 400]])('categoria "%s" → HTTP %i', async (category, status) => {
    const res = await postDenuncia(contas.cidadao, { ...DENUNCIA_VALIDA, category });
    expect(res.status).toBe(status);
  });
});

describe('CT-006 [RF02/RN02] Somente CIDADÃO e SUPERADMIN registram denúncias', () => {
  test.each([
    ['cidadao', 201], ['superadmin', 201], ['moderador', 403], ['admin', 403],
  ])('papel %s → HTTP %i', async (papel, status) => {
    const res = await postDenuncia(contas[papel]);
    expect(res.status).toBe(status);
  });

  test('sem autenticação → 401 e nada é gravado', async () => {
    const res = await request(app).post('/api/denuncias').field('title', 'Sem login');
    expect(res.status).toBe(401);
    expect(prisma.__db.denuncias).toHaveLength(0);
  });
});

describe('CT-007 [RF02/RN03] Mídia — valor-limite de tamanho da imagem (8 MB) e duração do vídeo (180 s)', () => {
  test('imagem com exatamente 8 MB é aceita', async () => {
    const arquivo = media.pngComTamanho(8 * media.MB, 'img-8mb.png');
    expect(fs.statSync(arquivo).size).toBe(8388608);
    const res = await postDenuncia(contas.cidadao).attach('media', arquivo, { contentType: 'image/png' });
    expect(res.status).toBe(201);
    expect(res.body.denuncia.media).toMatchObject({ type: 'image' });
    expect(res.body.denuncia.media.url).toMatch(/^https:\/\/storage\.test\/media\/denuncias\/.+\.png$/);
  });

  test('imagem com 8 MB + 1 byte é rejeitada', async () => {
    const arquivo = media.pngComTamanho(8 * media.MB + 1, 'img-8mb-mais-1.png');
    const res = await postDenuncia(contas.cidadao).attach('media', arquivo, { contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Imagem excede o limite de 8MB.');
    expect(prisma.__db.denuncias).toHaveLength(0);
  });

  test('vídeo com 180 s (limite) é aceito', async () => {
    const arquivo = media.videoComDuracao(180);
    const res = await postDenuncia(contas.cidadao).attach('media', arquivo, { contentType: 'video/mp4' });
    expect(res.status).toBe(201);
    expect(res.body.denuncia.media.type).toBe('video');
  });

  test('vídeo com 181 s (limite + 1) é rejeitado', async () => {
    const arquivo = media.videoComDuracao(181);
    const res = await postDenuncia(contas.cidadao).attach('media', arquivo, { contentType: 'video/mp4' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Vídeo excede o limite de 3 minutos.');
    expect(prisma.__db.denuncias).toHaveLength(0);
  });
});

describe('CT-008 [RNF02] Arquivo com conteúdo falso é rejeitado sem deixar resíduos', () => {
  test('texto enviado como image/jpeg → 400, nada no Storage, nada em uploads/', async () => {
    const res = await postDenuncia(contas.cidadao).attach('media', media.textoDisfarcado(), { contentType: 'image/jpeg' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('O conteúdo do arquivo não corresponde a uma imagem ou vídeo válido.');
    expect(prisma.__db.denuncias).toHaveLength(0);
    expect(supabase.state.storedObjects).toHaveLength(0);
    expect(arquivosRestantes()).toEqual([]);
  });

  test('vídeo declarado como imagem (tipo declarado ≠ tipo real) → 400', async () => {
    const res = await postDenuncia(contas.cidadao).attach('media', media.videoComDuracao(5), { contentType: 'image/png' });
    expect(res.status).toBe(400);
    expect(arquivosRestantes()).toEqual([]);
  });

  test('após upload aceito, o arquivo temporário local também é removido', async () => {
    const res = await postDenuncia(contas.cidadao).attach('media', media.videoComDuracao(5), { contentType: 'video/mp4' });
    expect(res.status).toBe(201);
    expect(supabase.state.storedObjects).toHaveLength(1);
    expect(arquivosRestantes()).toEqual([]);
  });

  test('falha de validação de texto após upload remove o arquivo salvo', async () => {
    const res = await postDenuncia(contas.cidadao, { ...DENUNCIA_VALIDA, title: 'x' })
      .attach('media', media.videoComDuracao(5), { contentType: 'video/mp4' });
    expect(res.status).toBe(400);
    expect(arquivosRestantes()).toEqual([]);
  });
});

describe('CT-014 [RF02/RN07] Coordenadas pela API', () => {
  test.each([
    [{ latitude: '90', longitude: '180' }, 201],
    [{ latitude: '90.0001', longitude: '0' }, 400],
    [{ latitude: '-1.45' }, 400],
  ])('%j → HTTP %i', async (coords, status) => {
    const res = await postDenuncia(contas.cidadao, { ...DENUNCIA_VALIDA, ...coords });
    expect(res.status).toBe(status);
  });
});
