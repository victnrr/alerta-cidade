// Testes unitários dos esquemas de validação (Zod) originais do projeto.
// Técnicas: particionamento de equivalência (PE) e análise de valor-limite (AVL).

const { registerSchema } = require('../../src/validators/authValidators');
const { createDenunciaSchema, updateStatusSchema } = require('../../src/validators/denunciaValidators');

const ok = (schema, body, params = {}) => schema.safeParse({ body, params, query: {} }).success;
const UUID = '7d1b2c3e-4f50-4a6b-8c7d-9e0f1a2b3c4d';

const BASE_REGISTRO = { name: 'Ana Souza', email: 'ana@mail.com' };
const BASE_DENUNCIA = {
  title: 'Poste apagado',
  description: 'Rua escura à noite.',
  location: 'Rua das Acácias, 10',
  category: 'ILUMINACAO',
};

describe('AT-01 [RF01/CT-002] Senha do cadastro — análise de valor-limite (6 a 72 caracteres)', () => {
  test.each([
    [5, false],   // limite inferior - 1
    [6, true],    // limite inferior
    [7, true],    // limite inferior + 1
    [71, true],   // limite superior - 1
    [72, true],   // limite superior
    [73, false],  // limite superior + 1
  ])('senha com %i caracteres → aceita = %s', (len, esperado) => {
    expect(ok(registerSchema, { ...BASE_REGISTRO, password: 'a'.repeat(len) })).toBe(esperado);
  });

  test('nome com 1 caractere (após trim) é rejeitado; com 2 é aceito', () => {
    expect(ok(registerSchema, { ...BASE_REGISTRO, name: '  A  ', password: '123456' })).toBe(false);
    expect(ok(registerSchema, { ...BASE_REGISTRO, name: 'Al', password: '123456' })).toBe(true);
  });

  test('e-mail sem domínio é rejeitado (classe inválida)', () => {
    expect(ok(registerSchema, { ...BASE_REGISTRO, email: 'ana@', password: '123456' })).toBe(false);
  });
});

describe('AT-02 [RF02/CT-004] Título e descrição da denúncia — análise de valor-limite', () => {
  test.each([
    [2, false], [3, true], [4, true], [89, true], [90, true], [91, false],
  ])('título com %i caracteres → aceito = %s', (len, esperado) => {
    expect(ok(createDenunciaSchema, { ...BASE_DENUNCIA, title: 'x'.repeat(len) })).toBe(esperado);
  });

  test.each([
    [2, false], [3, true], [600, true], [601, false],
  ])('descrição com %i caracteres → aceita = %s', (len, esperado) => {
    expect(ok(createDenunciaSchema, { ...BASE_DENUNCIA, description: 'd'.repeat(len) })).toBe(esperado);
  });

  test('título composto apenas por espaços é rejeitado (trim antes do limite)', () => {
    expect(ok(createDenunciaSchema, { ...BASE_DENUNCIA, title: '      ' })).toBe(false);
  });
});

describe('AT-03 [RF02/CT-005] Categoria — particionamento de equivalência', () => {
  test.each(['BURACO', 'ILUMINACAO', 'SEMAFORO', 'LIXO', 'SEGURANCA'])(
    'classe válida: %s é aceita', categoria => {
      expect(ok(createDenunciaSchema, { ...BASE_DENUNCIA, category: categoria })).toBe(true);
    }
  );

  test.each([
    ['fora do domínio', 'ENCHENTE'],
    ['vazia', ''],
    ['minúsculas', 'buraco'],
  ])('classe inválida (%s): "%s" é rejeitada', (_classe, categoria) => {
    const result = createDenunciaSchema.safeParse({ body: { ...BASE_DENUNCIA, category: categoria }, params: {}, query: {} });
    expect(result.success).toBe(false);
    expect(result.error.issues.some(i => i.path.join('.') === 'body.category')).toBe(true);
  });

  test('categoria ausente é rejeitada', () => {
    const { category, ...semCategoria } = BASE_DENUNCIA;
    expect(category).toBeDefined();
    expect(ok(createDenunciaSchema, semCategoria)).toBe(false);
  });
});

describe('AT-04 [RF02/CT-014] Coordenadas — valor-limite e regra "informadas juntas"', () => {
  test.each([
    [-90, 0, true], [90, 0, true], [-90.0001, 0, false], [90.0001, 0, false],
    [0, -180, true], [0, 180, true], [0, -180.0001, false], [0, 180.0001, false],
  ])('latitude %p e longitude %p → aceito = %s', (lat, lng, esperado) => {
    expect(ok(createDenunciaSchema, { ...BASE_DENUNCIA, latitude: String(lat), longitude: String(lng) })).toBe(esperado);
  });

  test('latitude sem longitude é rejeitada com mensagem específica', () => {
    const r = createDenunciaSchema.safeParse({ body: { ...BASE_DENUNCIA, latitude: '-1.45' }, params: {}, query: {} });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r.error.issues)).toContain('Latitude e longitude devem ser informadas juntas.');
  });

  test('coordenadas vazias ("") equivalem a ausentes e são aceitas', () => {
    expect(ok(createDenunciaSchema, { ...BASE_DENUNCIA, latitude: '', longitude: '' })).toBe(true);
  });

  test('coordenada não numérica é rejeitada', () => {
    expect(ok(createDenunciaSchema, { ...BASE_DENUNCIA, latitude: 'abc', longitude: '10' })).toBe(false);
  });
});

describe('AT-05 [RF04/CT-010] Status — particionamento de equivalência', () => {
  test.each(['ABERTO', 'EM_ANALISE', 'EM_ANDAMENTO', 'RESOLVIDO', 'REJEITADO'])(
    'status válido %s é aceito', status => {
      expect(ok(updateStatusSchema, { status }, { id: UUID })).toBe(true);
    }
  );

  test.each(['CONCLUIDO', '', 'resolvido'])('status inválido "%s" é rejeitado', status => {
    expect(ok(updateStatusSchema, { status }, { id: UUID })).toBe(false);
  });

  test('identificador que não é UUID é rejeitado', () => {
    expect(ok(updateStatusSchema, { status: 'ABERTO' }, { id: '123' })).toBe(false);
  });
});
