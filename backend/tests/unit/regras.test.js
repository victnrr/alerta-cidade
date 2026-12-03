// Testes unitários de regras de negócio isoladas: autorização por papel
// (middleware authorize) e regra "não notificar a si mesmo" (notificationService).

const { authorize } = require('../../src/middlewares/auth');
const { notifyUnlessSelf } = require('../../src/services/notificationService');
const prisma = require('../helpers/fakePrisma');

function runAuthorize(allowed, user) {
  const next = jest.fn();
  let erro = null;
  try {
    authorize(...allowed)({ user }, {}, next);
  } catch (e) {
    erro = e;
  }
  return { next, erro };
}

describe('AT-06 [RNF01/RN02] Autorização por papel — particionamento de equivalência', () => {
  const PODEM_CRIAR = ['cidadao', 'superadmin'];

  test.each(['cidadao', 'superadmin', 'CIDADAO', 'SuperAdmin'])(
    'papel permitido "%s" segue para o próximo middleware', role => {
      const { next, erro } = runAuthorize(PODEM_CRIAR, { id: 'u1', role });
      expect(erro).toBeNull();
      expect(next).toHaveBeenCalledTimes(1);
    }
  );

  test.each(['moderador', 'admin', '', undefined])('papel não permitido "%s" gera 403', role => {
    const { next, erro } = runAuthorize(PODEM_CRIAR, { id: 'u1', role });
    expect(next).not.toHaveBeenCalled();
    expect(erro.statusCode).toBe(403);
  });

  test('requisição sem usuário autenticado gera 401', () => {
    const { next, erro } = runAuthorize(PODEM_CRIAR, undefined);
    expect(next).not.toHaveBeenCalled();
    expect(erro.statusCode).toBe(401);
  });
});

describe('AT-07 [RF04/RN05] Notificação ao autor, exceto quando ele mesmo executa a ação', () => {
  beforeEach(() => prisma.__reset());

  test('ação de outra pessoa gera exatamente uma notificação para o autor', async () => {
    await notifyUnlessSelf('autor', 'admin', 'Status alterado', 'den-1');
    expect(prisma.__db.notifications).toHaveLength(1);
    expect(prisma.__db.notifications[0]).toMatchObject({ user_id: 'autor', message: 'Status alterado', read: false });
  });

  test('ação do próprio autor não gera notificação', async () => {
    await notifyUnlessSelf('autor', 'autor', 'Status alterado', 'den-1');
    expect(prisma.__db.notifications).toHaveLength(0);
  });

  test('destinatário ausente não gera notificação', async () => {
    await notifyUnlessSelf(null, 'admin', 'Status alterado', 'den-1');
    expect(prisma.__db.notifications).toHaveLength(0);
  });
});
