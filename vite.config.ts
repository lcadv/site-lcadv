import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets, assets/, robots.txt, and sitemap.xml into dist/
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distSrcAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distSrcAssets, {recursive: true, force: true});
          }
          const staticAssets = path.resolve(__dirname, 'assets');
          const distStaticAssets = path.resolve(distDir, 'assets');
          if (fs.existsSync(distDir) && fs.existsSync(staticAssets)) {
            fs.cpSync(staticAssets, distStaticAssets, {recursive: true, force: true});
          }
          for (const rootFile of ['robots.txt', 'sitemap.xml']) {
            const srcFile = path.resolve(__dirname, rootFile);
            const destFile = path.resolve(distDir, rootFile);
            if (fs.existsSync(distDir) && fs.existsSync(srcFile)) {
              fs.copyFileSync(srcFile, destFile);
            }
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          automacao: path.resolve(__dirname, 'automacao.html'),
          politica_privacidade: path.resolve(__dirname, 'politica-de-privacidade.html'),
          blog: path.resolve(__dirname, 'blog/index.html'),
          blog_busca_apreensao: path.resolve(__dirname, 'blog/busca-e-apreensao-de-veiculo-financiado.html'),
          blog_revisional_veiculo: path.resolve(__dirname, 'blog/revisional-juros-financiamento-de-veiculo.html'),
          blog_suspensao_leilao: path.resolve(__dirname, 'blog/suspensao-leilao-extrajudicial-de-imovel.html'),
          blog_adjudicacao_compulsoria: path.resolve(__dirname, 'blog/adjudicacao-compulsoria-extrajudicial-e-judicial.html'),
          blog_regularizacao_imovel: path.resolve(__dirname, 'blog/regularizacao-de-imovel-e-analise-de-matricula.html'),
          blog_inventario: path.resolve(__dirname, 'blog/inventario-extrajudicial-em-cartorio-e-judicial.html'),
          blog_partilha_bens: path.resolve(__dirname, 'blog/partilha-de-bens-e-planejamento-sucessorio.html'),
          blog_voo_o_que_fazer: path.resolve(__dirname, 'blog/meu-voo-foi-cancelado-ou-atrasado-o-que-fazer.html'),
          blog_cancelamento_voo: path.resolve(__dirname, 'blog/cancelamento-de-voo-direitos-e-indenizacao.html'),
          blog_atraso_voo: path.resolve(__dirname, 'blog/atraso-de-voo-superior-a-4-horas-indenizacao.html'),
          blog_extravio_bagagem: path.resolve(__dirname, 'blog/extravio-de-bagagem-parcial-e-total.html'),
          blog_voo_nacional_intl: path.resolve(__dirname, 'blog/voo-nacional-e-internacional-direitos-e-prazos.html'),
          blog_transacao_tributaria: path.resolve(__dirname, 'blog/transacao-tributaria-como-reduzir-dividas-da-empresa.html'),
          blog_parcelamento_transacao: path.resolve(__dirname, 'blog/parcelamento-tributario-ou-transacao-qual-escolher.html'),
          blog_execucao_fiscal: path.resolve(__dirname, 'blog/execucao-fiscal-como-defender-o-patrimonio-da-empresa.html'),
          blog_prescricao_tributaria: path.resolve(__dirname, 'blog/prescricao-tributaria-e-nulidade-de-divida-ativa.html'),
          blog_regularizacao_cnd: path.resolve(__dirname, 'blog/regularizacao-fiscal-e-certidao-negativa-cnd-para-empresas.html'),
          blog_consumidor: path.resolve(__dirname, 'blog/guia-pratico-direitos-do-consumidor.html'),
          blog_contratos: path.resolve(__dirname, 'blog/como-funciona-analise-de-contratos.html'),
          blog_prazos: path.resolve(__dirname, 'blog/prazos-e-documentos-essenciais.html'),
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
