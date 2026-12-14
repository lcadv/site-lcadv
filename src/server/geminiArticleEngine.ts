import { GoogleGenAI, Type } from '@google/genai';

export type PracticeArea =
  | 'Direito Bancário'
  | 'Direito Tributário'
  | 'Direito Aéreo'
  | 'Direito Imobiliário'
  | 'Direito Sucessório'
  | 'Direito do Consumidor';

export const PRACTICE_AREAS: PracticeArea[] = [
  'Direito Bancário',
  'Direito Tributário',
  'Direito Aéreo',
  'Direito Imobiliário',
  'Direito Sucessório',
  'Direito do Consumidor',
];

export interface MatchedNewsletterTopic {
  title: string;
  practiceArea: PracticeArea;
  rationale: string;
  angleSummary: string;
  sourceExcerpt: string;
}

export interface NewsletterAnalysisResult {
  isRelevant: boolean;
  newsletterSummary: string;
  matchedTopics: MatchedNewsletterTopic[];
}

export interface GeneratedArticleData {
  slug: string;
  title: string;
  subtitle: string;
  metaDescription: string;
  category: PracticeArea;
  readTime: string;
  figureCaption: string;
  introParagraphs: string[];
  sections: Array<{
    id: string;
    heading: string;
    paragraphs: string[];
    bullets?: string[];
  }>;
  callout: {
    title: string;
    text: string;
  };
  comparisonTable: {
    heading: string;
    columns: [string, string, string];
    rows: Array<[string, string, string]>;
  };
  quote: string;
  faqs: Array<{
    question: string;
    answer: string;
  }>;
  cta: {
    heading: string;
    text: string;
    whatsappMessage: string;
  };
  telegramSummary: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY não configurada nas Secrets do servidor.');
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

export async function analyzeNewsletterForOffice(params: {
  subject: string;
  sender: string;
  date: string;
  bodyText: string;
}): Promise<NewsletterAnalysisResult> {
  const ai = getGeminiClient();

  const prompt = `Analise a newsletter abaixo recebida por um escritório de advocacia brasileiro (Lucas Cavalcante Advocacia - João Pessoa/PB).

REMETENTE: ${params.sender}
DATA: ${params.date}
ASSUNTO: ${params.subject}

ÁREAS DE ATUAÇÃO DO ESCRITÓRIO (somente considere temas ligados diretamente a pelo menos uma destas áreas):
1. Direito Bancário: busca e apreensão de veículo financiado, revisão de juros abusivos, leilão extrajudicial de imóvel, bloqueios bancários, fraudes financeiras, superendividamento, decisões do STJ/BACEN/CMN.
2. Direito Tributário: transação tributária (PGFN/RFB), parcelamento, execução fiscal, CND, prescrição tributária, reforma tributária, carga tributária empresarial, teses do STF/STJ para empresas.
3. Direito Aéreo: cancelamento ou atraso de voo (+4h), extravio de bagagem, Resolução 400 da ANAC, Convenção de Montreal, direitos de passageiros.
4. Direito Imobiliário: adjudicação compulsória, regularização e análise de matrícula, distrato, usucapião, registro de imóveis, incorporação, leilões.
5. Direito Sucessório: inventário extrajudicial e judicial, partilha de bens, ITCMD, testamento, planejamento sucessório, holding familiar.
6. Direito do Consumidor: cobranças indevidas, negativação indevida, planos de saúde, contratos abusivos, CDC.

CONTEÚDO DO E-MAIL:
${params.bodyText.slice(0, 16000)}

Identifique se há notícias, julgamentos, novas normas ou fatos relevantes que permitam criar artigos jurídicos informativos de alto valor prático para clientes pessoas físicas ou empresários. Se não houver conexão clara com nenhuma das 6 áreas, retorne isRelevant: false e matchedTopics vazio.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'Você é um editor jurídico sênior especializado em seleção de pautas para blog de advocacia brasileira, com rigor técnico e observância ao Provimento nº 205/2021 da OAB.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isRelevant: { type: Type.BOOLEAN },
          newsletterSummary: {
            type: Type.STRING,
            description: 'Resumo curto em português (1-2 frases) do conteúdo principal do e-mail.',
          },
          matchedTopics: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: {
                  type: Type.STRING,
                  description: 'Título sugerido para o tema jurídico identificado.',
                },
                practiceArea: {
                  type: Type.STRING,
                  enum: PRACTICE_AREAS,
                },
                rationale: {
                  type: Type.STRING,
                  description: 'Por que esse tema interessa aos clientes do escritório.',
                },
                angleSummary: {
                  type: Type.STRING,
                  description: 'Enfoque jurídico prático para o artigo.',
                },
                sourceExcerpt: {
                  type: Type.STRING,
                  description: 'Trecho ou síntese fiel dos fatos extraídos da newsletter.',
                },
              },
              required: ['title', 'practiceArea', 'rationale', 'angleSummary', 'sourceExcerpt'],
            },
          },
        },
        required: ['isRelevant', 'newsletterSummary', 'matchedTopics'],
      },
    },
  });

  const raw = (response.text || '{}').trim();
  const parsed = JSON.parse(raw) as NewsletterAnalysisResult;
  return {
    isRelevant: Boolean(parsed.isRelevant && parsed.matchedTopics?.length),
    newsletterSummary: parsed.newsletterSummary || '',
    matchedTopics: Array.isArray(parsed.matchedTopics) ? parsed.matchedTopics.slice(0, 3) : [],
  };
}

export async function generateEditorialArticle(params: {
  sourceLabel: string;
  titleHint?: string;
  sourceText: string;
  sourceUrl?: string;
  preferredArea?: PracticeArea;
}): Promise<GeneratedArticleData> {
  const ai = getGeminiClient();

  const prompt = `Redija um artigo jurídico completo, detalhado e altamente otimizado para SEO (padrão editorial do blog Lucas Cavalcante Advocacia - OAB/PB 25.851) com base na pauta abaixo.

ORIGEM DA PAUTA: ${params.sourceLabel}
${params.titleHint ? `TEMA INDICADO: ${params.titleHint}` : ''}
${params.preferredArea ? `ÁREA PRIORITÁRIA: ${params.preferredArea}` : ''}
${params.sourceUrl ? `LINK DE REFERÊNCIA: ${params.sourceUrl}` : ''}

MATERIAL BASE:
${params.sourceText.slice(0, 18000)}

REGRAS OBRIGATÓRIAS DO PADRÃO EDITORIAL:
1. O título (title) deve ser limpo, sem dois-pontos (:) longos nem clickbait, correspondendo diretamente ao slug (URL limpa em minúsculas sem acentos, ex.: "regras-atuais-sobre-..." com no máximo 70 caracteres).
2. Subtítulo explicativo separado para complementar o H1 sem poluir a URL.
3. Escrita em Português do Brasil culto, claro, didático e juridicamente preciso (citando leis, súmulas ou resoluções reais aplicáveis apenas quando houver certeza técnica).
4. Respeite o Provimento nº 205/2021 da OAB: caráter estritamente informativo, sem promessa de resultado ou captação mercantilista.
5. Estruture exatamente 4 a 5 seções H2 detalhadas (com id em kebab-case para o Índice/TOC), mais:
   - 2 parágrafos iniciais de introdução;
   - 1 quadro destaque (callout) prático;
   - 1 tabela comparativa de 3 colunas com 3 a 5 linhas objetivas (resumo prático, prazos ou comparativo);
   - 1 citação editorial forte (quote);
   - 3 perguntas frequentes (faqs) com respostas completas;
   - 1 CTA final direcionando para análise documental via WhatsApp;
   - 1 telegramSummary conciso (2-3 linhas) explicando o novo artigo para enviar no Telegram.
6. Classifique "category" obrigatoriamente como uma destas opções exatas: ${PRACTICE_AREAS.join(', ')}.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      systemInstruction:
        'Você é o redator jurídico chefe do escritório Lucas Cavalcante Advocacia. Escreva artigos técnicos, aprofundados, estruturados com índice e tabela comparativa, em Português do Brasil impecável.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          slug: { type: Type.STRING },
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          metaDescription: { type: Type.STRING },
          category: { type: Type.STRING, enum: PRACTICE_AREAS },
          readTime: { type: Type.STRING },
          figureCaption: { type: Type.STRING },
          introParagraphs: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          sections: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                heading: { type: Type.STRING },
                paragraphs: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                bullets: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['id', 'heading', 'paragraphs'],
            },
          },
          callout: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              text: { type: Type.STRING },
            },
            required: ['title', 'text'],
          },
          comparisonTable: {
            type: Type.OBJECT,
            properties: {
              heading: { type: Type.STRING },
              columns: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              rows: {
                type: Type.ARRAY,
                items: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
            },
            required: ['heading', 'columns', 'rows'],
          },
          quote: { type: Type.STRING },
          faqs: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                answer: { type: Type.STRING },
              },
              required: ['question', 'answer'],
            },
          },
          cta: {
            type: Type.OBJECT,
            properties: {
              heading: { type: Type.STRING },
              text: { type: Type.STRING },
              whatsappMessage: { type: Type.STRING },
            },
            required: ['heading', 'text', 'whatsappMessage'],
          },
          telegramSummary: { type: Type.STRING },
        },
        required: [
          'slug',
          'title',
          'subtitle',
          'metaDescription',
          'category',
          'readTime',
          'figureCaption',
          'introParagraphs',
          'sections',
          'callout',
          'comparisonTable',
          'quote',
          'faqs',
          'cta',
          'telegramSummary',
        ],
      },
    },
  });

  const raw = (response.text || '{}').trim();
  const parsed = JSON.parse(raw) as GeneratedArticleData;
  if (!parsed.title || !parsed.sections?.length) {
    throw new Error('O modelo não retornou um artigo estruturado válido.');
  }
  return parsed;
}
