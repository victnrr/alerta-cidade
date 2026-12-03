# AlertaCidade

Sistema de denúncias urbanas colaborativas. Cidadãos registram problemas
(buraco, iluminação, semáforo, lixo, segurança) com foto ou vídeo e
localização no mapa. Moderadores validam ou removem conteúdo,
administradores atualizam o status e publicam respostas oficiais, e um
super administrador gerencia as contas da equipe. Curtidas, comentários em
thread e notificações permitem acompanhar cada denúncia até a resolução.

- **Sistema em operação:** https://alerta-cidade.onrender.com/
- **API:** https://alerta-cidade-api.onrender.com/api

## Arquitetura

Cliente-servidor com arquitetura em camadas:

- **Cliente:** aplicação de página única instalável (PWA), em HTML, CSS e
  JavaScript puros, com Leaflet/OpenStreetMap para o mapa. Também é
  empacotada para Android com Capacitor.
- **Servidor:** API REST monolítica modular em Node.js + Express, organizada
  em `routes → middlewares → controllers → services → acesso a dados`.
- **Serviços gerenciados (Supabase):** Auth (cadastro, login e tokens),
  PostgreSQL (acessado pela API via Prisma) e Storage (bucket `media` para
  fotos, vídeos e avatares).
- **Hospedagem:** Render (site estático e API).

## Estrutura do projeto

```
.
├── frontend/             # interface web (HTML/CSS/JS puros, sem build) + PWA
│   └── js/               # api.js · data.js · ui.js · camera.js · map.js
├── backend/              # API REST (Node.js + Express + Prisma)
│   ├── prisma/           # schema.prisma e seed de dados de teste
│   ├── tests/            # testes Jest + Supertest
│   └── src/              # routes · middlewares · controllers · services ·
│                         # validators · utils · config
├── android/              # projeto Android gerado pelo Capacitor
├── capacitor.config.json
├── evidencias/           # evidências de execução dos testes
└── docker-compose.yml    # sobe API + front estático localmente
```

Cada parte tem seu próprio README: [`frontend/README.md`](./frontend/README.md)
e [`backend/README.md`](./backend/README.md).

## Como rodar com Docker

Pré-requisito: um projeto no Supabase com as tabelas do `schema.prisma` e o
bucket `media`.

```bash
cp .env.example .env      # preencha com os dados do seu projeto Supabase
docker compose up --build
```

Isso sobe:

- a API em `http://localhost:3333` (com `ffprobe` para validar vídeos);
- o front-end em `http://localhost:8080`.

O front-end chama por padrão a API publicada no Render. Para usar a API
local, veja a seção "Como rodar" de [`frontend/README.md`](./frontend/README.md).

Para criar contas e denúncias de teste:

```bash
docker compose exec backend npm run seed
```

## Como rodar sem Docker

**Back-end** (Node.js 20+ e `ffmpeg` instalado):

```bash
cd backend
cp .env.example .env      # preencha DATABASE_URL e as chaves do Supabase
npm install
npm run prisma:generate
npm run seed              # opcional
npm run dev
```

**Front-end** (não precisa de instalação):

```bash
npx serve frontend
```

## Testes automatizados

O backend tem uma suíte com **Jest** e **Supertest** (126 casos: unitários e
de integração HTTP sobre o `app.js` original, com Prisma e Supabase
substituídos por dublês em memória). Requer `ffmpeg`/`ffprobe` no PATH.

```bash
cd backend
npm install
npm test
```

Detalhes em [`backend/tests/README.md`](./backend/tests/README.md). As
evidências de execução (antes e depois da correção do filtro de status,
regressão e cobertura) estão em [`evidencias/`](./evidencias).

## Padrões seguidos

- **Separação em camadas.** No front, comunicação com a API (`api.js`),
  adaptação de dados (`data.js`), interface (`ui.js`), câmera (`camera.js`)
  e mapa (`map.js`) não se misturam. No back, cada requisição passa por
  rota → middlewares (autenticação, autorização por papel, validação,
  upload) → controller → acesso a dados.
- **PostgreSQL com Prisma ORM**, sem SQL solto espalhado pelos controllers.
- **Autenticação delegada ao Supabase Auth.** A API não armazena senhas;
  ela valida o token Bearer no Supabase e autoriza pelo papel atual do
  perfil no banco (`cidadao`, `moderador`, `admin`, `superadmin`).
- **Validação de entrada com Zod** e verificação do tipo real dos arquivos
  enviados pela assinatura (file-type), além do limite de duração de vídeo
  com `ffprobe`.
- **Segredos só em variáveis de ambiente.** A chave privilegiada do
  Supabase existe apenas no backend.
- **Containerização** com `Dockerfile` e `docker-compose.yml` para
  reproduzir o ambiente em qualquer máquina.

## Limitações conhecidas

Não há limitação de taxa no login; a lógica de denúncias está concentrada
no controller; o upload passa pela API antes de chegar ao Storage; e os
testes usam dublês, sem integração contínua nem testes contra o
PostgreSQL/Supabase real. Essas limitações e as melhorias propostas estão
documentadas no relatório de arquitetura do projeto.
