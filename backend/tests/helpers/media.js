// Gera arquivos de mídia reais para os testes de upload (requer ffmpeg/ffprobe,
// os mesmos binários que a imagem Docker do projeto instala).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'alertacidade-fixtures-'));
const MB = 1024 * 1024;

/** PNG válido com preenchimento até exatamente `bytes` bytes. */
function pngComTamanho(bytes, nome) {
  const base = path.join(DIR, 'base.png');
  if (!fs.existsSync(base)) {
    execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=red:s=8x8', '-frames:v', '1', base]);
  }
  const png = fs.readFileSync(base);
  const arquivo = path.join(DIR, nome);
  fs.writeFileSync(arquivo, Buffer.concat([png, Buffer.alloc(bytes - png.length)]));
  return arquivo;
}

/** Vídeo MP4 real com a duração indicada (em segundos). */
function videoComDuracao(segundos) {
  const arquivo = path.join(DIR, `video-${segundos}s.mp4`);
  if (!fs.existsSync(arquivo)) {
    execFileSync('ffmpeg', [
      '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=16x16:r=1',
      '-t', String(segundos), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', arquivo,
    ]);
  }
  return arquivo;
}

/** Arquivo de texto que será enviado declarando-se imagem. */
function textoDisfarcado() {
  const arquivo = path.join(DIR, 'foto.jpg');
  fs.writeFileSync(arquivo, 'isto não é uma imagem');
  return arquivo;
}

function duracaoReal(arquivo) {
  return execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration',
    '-of', 'default=noprint_wrappers=1:nokey=1', arquivo]).toString().trim();
}

module.exports = { pngComTamanho, videoComDuracao, textoDisfarcado, duracaoReal, MB };
