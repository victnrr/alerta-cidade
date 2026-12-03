// Configuração do Jest para os testes do backend AlertaCidade.
// Os módulos de infraestrutura (Prisma e Supabase) são substituídos por dublês
// em memória; todo o restante (rotas, middlewares, validadores, controllers e
// services) é o código original do projeto.
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  setupFiles: ['<rootDir>/tests/setup-env.js'],
  moduleNameMapper: {
    '^\\.\\./config/prisma$': '<rootDir>/tests/helpers/fakePrisma.js',
    '^\\.\\./config/supabase$': '<rootDir>/tests/helpers/supabaseClientStub.js',
    '^\\.\\./config/supabaseAdmin$': '<rootDir>/tests/helpers/supabaseAdminStub.js',
  },
  testTimeout: 30000,
};
