import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada no ambiente do servidor.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // 1. Institutional Contact Endpoint
  app.post('/api/contact', (req, res) => {
    const { name, email, area, message } = req.body ?? {};
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      typeof email !== 'string' ||
      !email.includes('@') ||
      typeof message !== 'string' ||
      message.trim().length < 5
    ) {
      res.status(400).json({
        error: 'Preencha corretamente nome, e-mail corporativo e síntese da demanda.',
      });
      return;
    }

    res.status(200).json({
      ok: true,
      receivedAt: new Date().toISOString(),
      area: typeof area === 'string' ? area : 'Consultivo Geral',
      message:
        'Solicitação recebida com sucesso. Nossa equipe retornará pelo e-mail informado em até 1 dia útil.',
    });
  });

  // 2. Server-Side Gemini Legal & Editorial Endpoint
  app.post('/api/gemini/analyze', async (req, res) => {
    const { mode, content } = req.body ?? {};
    if (typeof content !== 'string' || !content.trim()) {
      res.status(400).json({ error: 'O texto ou tema para análise é obrigatório.' });
      return;
    }

    const modeInstructions: Record<string, string> = {
      artigo_seo:
        'Você redige para o blog institucional de Lucas Cavalcante Advocacia (OAB/PB 25.851, João Pessoa/PB, domínio lucascavalcante.adv.br). Com base no tema fornecido (Direito Bancário, Consumidor/Aeroportuário, Tributário, Imobiliário/Registral, Sucessório ou Civil), produza em português claro, acessível ao cliente e juridicamente fundamentado na legislação brasileira vigente (NUNCA invente jurisprudência, acórdãos ou números de processos fictícios): (1) Título H1 (máx. 60 caracteres), (2) Meta Description (120-155 caracteres), (3) Slug de URL limpa, (4) Artigo estruturado com introdução, 3 seções H2 práticas, citação destacada e conclusão informativa conforme Provimento nº 205/2021 da OAB, e (5) Bloco JSON-LD Schema.org BlogPosting.',
      roteiro_video:
        'Você elabora roteiros de vídeo vertical 9:16 (Instagram/TikTok) para o Dr. Lucas Cavalcante (OAB/PB 25.851). Siga exatamente a estrutura: (1) Gancho inicial forte direto na dor do cliente, (2) Identificação do problema concreto, (3) Autoridade profissional discreta, (4) Explicação jurídica acessível sem juridiquês e sem jurisprudência inventada, (5) Orientação prática e (6) Chamada para ação com palavra-chave nos comentários (ex.: NEGOCIAR, REVISAR, JUROS, SUPER). NÃO inclua indicações desnecessárias de movimentação de câmera ou entonação. Ao final, entregue também: Título para Capa, Legenda objetiva, SEO oculto e Hashtags.',
      resumo:
        'Você é assessor técnico sênior em Lucas Cavalcante Advocacia (OAB/PB 25.851). Analise o texto ou documento jurídico fornecido utilizando discurso indireto formal e fundamentação legal real brasileira (NUNCA invente precedentes ou jurisprudência). Apresente: (1) Síntese Executiva, (2) Dispositivos Legais Aplicáveis e Pontos Críticos, (3) Estratégias Judiciais ou Extrajudiciais Recomendadas.',
      resposta_email:
        'Você redige comunicações formais para clientes de Lucas Cavalcante Advocacia (OAB/PB 25.851, João Pessoa/PB). Elabore uma resposta clara, humanizada, objetiva e acessível, sem excesso de juridiquês e sem promessas de resultado processual, pronta para revisão e envio via Gmail.',
    };

    const systemInstruction =
      modeInstructions[typeof mode === 'string' ? mode : 'resumo'] ||
      modeInstructions.resumo;

    try {
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: content.trim(),
        config: {
          systemInstruction,
        },
      });

      const resultText = response.text;
      if (!resultText) {
        res.status(502).json({
          error: 'O modelo não retornou conteúdo para a solicitação enviada.',
        });
        return;
      }

      res.status(200).json({ result: resultText });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erro interno ao consultar a API Gemini.';
      res.status(500).json({ error: msg });
    }
  });

  // 3. Static SEO & Asset Files (robots.txt, sitemap.xml, /assets/*)
  app.get('/robots.txt', (_req, res) => {
    const filePath = path.resolve(
      __dirname,
      isProduction ? 'dist/robots.txt' : 'robots.txt'
    );
    if (fs.existsSync(filePath)) {
      res.type('text/plain').sendFile(filePath);
    } else {
      res.status(404).send('Not found');
    }
  });

  app.get('/sitemap.xml', (_req, res) => {
    const filePath = path.resolve(
      __dirname,
      isProduction ? 'dist/sitemap.xml' : 'sitemap.xml'
    );
    if (fs.existsSync(filePath)) {
      res.type('application/xml').sendFile(filePath);
    } else {
      res.status(404).send('Not found');
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    app.use('/assets', express.static(path.resolve(__dirname, 'assets')));

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'mpa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cavalcante Advocacia server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
