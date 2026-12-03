// Variáveis de ambiente exigidas por src/config/env.js. Os valores abaixo são
// apenas para teste; nenhum serviço externo é contatado.
const os = require('os');
const path = require('path');

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://teste:teste@localhost:5432/teste';
process.env.SUPABASE_URL = 'https://teste.supabase.co';
process.env.SUPABASE_PUBLISHABLE_KEY = 'chave-publica-de-teste';
process.env.MAX_IMAGE_SIZE_MB = '8';
process.env.MAX_VIDEO_SIZE_MB = '120';
process.env.MAX_VIDEO_DURATION_SECONDS = '180';
process.env.UPLOAD_DIR = path.join(os.tmpdir(), `alertacidade-uploads-${process.pid}`);
