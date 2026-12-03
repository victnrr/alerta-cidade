// Popula o banco com contas de teste (uma de cada papel) e algumas
// denúncias de exemplo — só para facilitar testar a API.
// Rodar com: npm run seed
//
// As contas são criadas no Supabase Auth (que guarda e-mail e senha) e o
// perfil correspondente é criado na tabela public.profiles. Por isso o seed
// precisa de SUPABASE_URL e SUPABASE_SECRET_KEY no .env, além de DATABASE_URL.
//
// É seguro rodar mais de uma vez: contas e denúncias já existentes são ignoradas.

require('dotenv').config();

const { createClient } = require('@supabase/supabase-js');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SECRET_KEY) {
  console.error('Defina SUPABASE_URL e SUPABASE_SECRET_KEY no .env para rodar o seed.');
  process.exit(1);
}

const supabaseAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function findAuthUserByEmail(email) {
  // a listagem é paginada; para um seed de teste, as primeiras páginas bastam
  for (let page = 1; page <= 10; page += 1) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const found = data.users.find((u) => u.email === email);
    if (found) return found;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function createUserIfNotExists(name, email, password, role) {
  let authUser = await findAuthUserByEmail(email);

  if (authUser) {
    console.log(`Usuário ${email} já existe no Supabase Auth — reaproveitado.`);
  } else {
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name },
    });
    if (error) throw error;
    authUser = data.user;
  }

  return prisma.user.upsert({
    where: { id: authUser.id },
    update: {},
    create: { id: authUser.id, name, role },
  });
}

async function createDenunciaIfNotExists(data) {
  const existing = await prisma.denuncia.findFirst({ where: { title: data.title } });
  if (existing) return existing;
  return prisma.denuncia.create({ data });
}

async function main() {
  await createUserIfNotExists('Super Admin', 'super@urbano.com', 'super123', 'superadmin');
  const admin = await createUserIfNotExists('Carlos Mendes', 'admin@urbano.com', 'admin123', 'admin');
  await createUserIfNotExists('Fernanda Lima', 'moderadora@urbano.com', 'mod123', 'moderador');
  const ana = await createUserIfNotExists('Ana Souza', 'ana@mail.com', '123456', 'cidadao');
  const pedro = await createUserIfNotExists('Pedro Rocha', 'pedro@mail.com', '123456', 'cidadao');

  const d1 = await createDenunciaIfNotExists({
    title: 'Buraco grande na Av. das Palmeiras',
    description: 'Buraco profundo próximo ao ponto de ônibus, já causou dano em dois carros essa semana.',
    category: 'buraco',
    location: 'Av. das Palmeiras, 450 — Centro',
    status: 'em_andamento',
    validated: true,
    user_id: ana.id,
    official_response: 'Equipe de manutenção acionada, previsão de reparo em 3 dias úteis.',
    official_response_by: admin.id,
    official_response_author: admin.name,
    official_response_at: new Date(),
    official_response_date: new Date(),
  });

  await prisma.like.upsert({
    where: { denuncia_id_user_id: { denuncia_id: d1.id, user_id: pedro.id } },
    update: {},
    create: { denuncia_id: d1.id, user_id: pedro.id },
  });

  const hasComment = await prisma.comment.findFirst({ where: { denuncia_id: d1.id, user_id: pedro.id } });
  if (!hasComment) {
    await prisma.comment.create({
      data: { content: 'Também passei por aí, é bem perigoso à noite.', denuncia_id: d1.id, user_id: pedro.id },
    });
  }

  await createDenunciaIfNotExists({
    title: 'Poste de luz apagado há 2 semanas',
    description: 'A rua fica totalmente escura à noite, moradores relatam insegurança.',
    category: 'iluminacao',
    location: 'Rua das Acácias, esquina com Rua Bela Vista',
    status: 'aberto',
    user_id: pedro.id,
  });

  await createDenunciaIfNotExists({
    title: 'Lixo acumulado em terreno baldio',
    description: 'Moradores estão descartando entulho irregularmente, atraindo insetos e roedores.',
    category: 'lixo',
    location: 'Rua Tiradentes, 120',
    status: 'resolvido',
    validated: true,
    confirmed_resolved: true,
    user_id: ana.id,
    official_response: 'Terreno limpo pela equipe de zeladoria urbana em mutirão.',
    official_response_by: admin.id,
    official_response_author: admin.name,
    official_response_at: new Date(),
    official_response_date: new Date(),
  });

  console.log('Seed concluído. Contas de teste:');
  console.log('  super@urbano.com      / super123    (superadmin)');
  console.log('  admin@urbano.com      / admin123    (admin)');
  console.log('  moderadora@urbano.com / mod123      (moderador)');
  console.log('  ana@mail.com          / 123456      (cidadao)');
  console.log('  pedro@mail.com        / 123456      (cidadao)');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
