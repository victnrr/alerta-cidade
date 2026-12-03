# Testes automatizados — AlertaCidade (backend)

Testes escritos com **Jest 29** e **Supertest 7** para a API Express do projeto.

## O que é testado

| Arquivo | Tipo | Requisitos |
|---|---|---|
| `unit/validators.test.js` | Unitário (esquemas Zod originais) | RF01, RF02, RF04 |
| `unit/regras.test.js` | Unitário (middleware `authorize`, `notificationService`) | RNF01, RF04 |
| `integration/cadastro-seguranca.test.js` | Integração HTTP | RF01, RNF01 |
| `integration/denuncia-criacao.test.js` | Integração HTTP (inclui upload real de imagem e vídeo) | RF02, RNF02 |
| `integration/gestao-denuncia.test.js` | Integração HTTP | RF03, RF04, RF05 |
| `integration/listagem.test.js` | Integração HTTP | RF06 |

Os testes de integração sobem o `src/app.js` original e percorrem rotas,
middlewares, validadores, controllers e services do projeto.

## Dublês de teste (importante)

- **Banco de dados**: `helpers/fakePrisma.js` substitui `src/config/prisma.js`
  por uma implementação em memória com os mesmos valores padrão de
  `prisma/schema.prisma`. Os testes **não** comprovam o comportamento do
  PostgreSQL/Supabase real.
- **Supabase Auth e Storage**: `helpers/fakeSupabase.js` substitui
  `src/config/supabase.js` e `src/config/supabaseAdmin.js`.

A substituição é feita por `moduleNameMapper` em `jest.config.js`; nenhum
arquivo de `src/` é alterado para os testes.

## Pré-requisitos

- Node.js 20 ou superior
- `ffmpeg` e `ffprobe` no PATH (os testes geram imagem e vídeos reais de 180 s e 181 s)

## Como executar

```bash
cd backend
npm install
npm test
```

Para executar só um caso de teste: `npm test -- -t "CT-012"`.

Para o relatório de cobertura:

```bash
npm test -- --coverage --collectCoverageFrom='src/**/*.js'
```
