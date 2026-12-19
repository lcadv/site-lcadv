import fs from 'fs';
import path from 'path';
import type { GeneratedArticleData, PracticeArea } from './geminiArticleEngine.js';
import {
  commitFilesToGitHub,
  getGitHubConfig,
  getGitHubDefaultBranch,
  getGitHubFileText,
  githubFileExists,
} from './githubPublisher.js';
import { escapeHtml, resolveSafePathWithin, sanitizeSlug } from './security.js';

const ROOT_DIR = process.cwd();
const BLOG_DIR = path.join(ROOT_DIR, 'blog');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DIST_BLOG_DIR = path.join(DIST_DIR, 'blog');
const IS_SERVERLESS =
  process.env.VERCEL === '1' || Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

const AREA_IMAGE_MAP: Record<PracticeArea, { src: string; alt: string }> = {
  'Direito Bancário': {
    src: '/src/assets/images/busca_veiculo_ptbr_1797090946932.jpg',
    alt: 'Atendimento estratégico em Direito Bancário e defesa patrimonial em contratos financeiros',
  },
  'Direito Tributário': {
    src: '/src/assets/images/tributario_transacao_ptbr_1797111033999.jpg',
    alt: 'Planejamento tributário, redução de passivo fiscal e regularização empresarial',
  },
  'Direito Aéreo': {
    src: '/src/assets/images/voo_cancelamento_ptbr_1797090946736.jpg',
    alt: 'Painel aeroportuário e proteção dos direitos do passageiro aéreo',
  },
  'Direito Imobiliário': {
    src: '/src/assets/images/imobiliario_adjudicacao_ptbr_1797242485599.jpg',
    alt: 'Arquitetura contemporânea representando segurança registral e Direito Imobiliário',
  },
  'Direito Sucessório': {
    src: '/src/assets/images/sucessorio_inventario_ptbr_1797242485348.jpg',
    alt: 'Documentação sucessória, inventário e proteção patrimonial familiar',
  },
  'Direito do Consumidor': {
    src: '/src/assets/images/consumidor_direitos_ptbr_1797242484052.jpg',
    alt: 'Análise contratual e defesa técnica dos direitos do consumidor',
  },
};

const RELATED_MAP: Record<PracticeArea, Array<{ slug: string; category: string; title: string }>> = {
  'Direito Bancário': [
    {
      slug: 'busca-e-apreensao-de-veiculo-financiado',
      category: 'Direito Bancário',
      title: 'Busca e Apreensão de Veículo Financiado',
    },
    {
      slug: 'revisional-juros-financiamento-de-veiculo',
      category: 'Direito Bancário',
      title: 'Revisional de Juros em Financiamento de Veículo',
    },
  ],
  'Direito Tributário': [
    {
      slug: 'transacao-tributaria-como-reduzir-dividas-da-empresa',
      category: 'Direito Tributário',
      title: 'Transação Tributária: Como Reduzir Dívidas da Empresa',
    },
    {
      slug: 'execucao-fiscal-como-defender-o-patrimonio-da-empresa',
      category: 'Direito Tributário',
      title: 'Execução Fiscal: Como Defender o Patrimônio da Empresa',
    },
  ],
  'Direito Aéreo': [
    {
      slug: 'meu-voo-foi-cancelado-ou-atrasado-o-que-fazer',
      category: 'Direito Aéreo',
      title: 'Meu Voo Foi Cancelado ou Atrasado: O Que Fazer',
    },
    {
      slug: 'atraso-de-voo-superior-a-4-horas-indenizacao',
      category: 'Direito Aéreo',
      title: 'Atraso de Voo Superior a 4 Horas e Indenização',
    },
  ],
  'Direito Imobiliário': [
    {
      slug: 'adjudicacao-compulsoria-extrajudicial-e-judicial',
      category: 'Direito Imobiliário',
      title: 'Adjudicação Compulsória Extrajudicial e Judicial',
    },
    {
      slug: 'regularizacao-de-imovel-e-analise-de-matricula',
      category: 'Direito Imobiliário',
      title: 'Regularização de Imóvel e Análise de Matrícula',
    },
  ],
  'Direito Sucessório': [
    {
      slug: 'inventario-extrajudicial-em-cartorio-e-judicial',
      category: 'Direito Sucessório',
      title: 'Inventário Extrajudicial em Cartório e Judicial',
    },
    {
      slug: 'partilha-de-bens-e-planejamento-sucessorio',
      category: 'Direito Sucessório',
      title: 'Partilha de Bens e Planejamento Sucessório',
    },
  ],
  'Direito do Consumidor': [
    {
      slug: 'guia-pratico-direitos-do-consumidor',
      category: 'Direito do Consumidor',
      title: 'Guia Prático dos Direitos do Consumidor',
    },
    {
      slug: 'como-funciona-analise-de-contratos',
      category: 'Contratos e Bancário',
      title: 'Como Funciona a Análise de Contratos',
    },
  ],
};

function formatPtBrDate(date: Date): { iso: string; display: string } {
  const iso = date.toISOString().slice(0, 10);
  const months = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ];
  const day = String(date.getDate()).padStart(2, '0');
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  return { iso, display: `${day} de ${month} de ${year}` };
}

function renderArticleHtml(
  article: GeneratedArticleData,
  slug: string,
  dateInfo: { iso: string; display: string }
): string {
  const canonicalUrl = `https://lucascavalcante.adv.br/blog/${slug}`;
  const media = AREA_IMAGE_MAP[article.category] || AREA_IMAGE_MAP['Direito do Consumidor'];
  const ogImageUrl = `https://lucascavalcante.adv.br${media.src}`;
  const categoryEncoded = encodeURIComponent(article.category);
  const relatedList = (RELATED_MAP[article.category] || RELATED_MAP['Direito do Consumidor']).filter(
    (item) => item.slug !== slug
  );

  const safeSections = article.sections.map((sec, idx) => ({
    ...sec,
    safeId: sanitizeSlug(sec.id || `secao-${idx + 1}`),
  }));

  const tocItemsHtml = [
    ...safeSections.map((sec, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      return `              <li class="article-toc__item">
                <a href="#${sec.safeId}" class="article-toc__link">
                  <span class="article-toc__num">${num}.</span>
                  <span>${escapeHtml(sec.heading)}</span>
                </a>
              </li>`;
    }),
    `              <li class="article-toc__item">
                <a href="#comparativo" class="article-toc__link">
                  <span class="article-toc__num">${String(safeSections.length + 1).padStart(2, '0')}.</span>
                  <span>${escapeHtml(article.comparisonTable.heading)}</span>
                </a>
              </li>`,
    `              <li class="article-toc__item">
                <a href="#faq" class="article-toc__link">
                  <span class="article-toc__num">${String(safeSections.length + 2).padStart(2, '0')}.</span>
                  <span>Perguntas Frequentes</span>
                </a>
              </li>`,
  ].join('\n');

  const introHtml = article.introParagraphs
    .slice(0, 2)
    .map(
      (p, idx) =>
        `          <p${idx === 0 ? ' class="article-dropcap"' : ''}>${escapeHtml(p)}</p>`
    )
    .join('\n');

  const sectionsHtml = safeSections
    .map((sec, idx) => {
      const paras = sec.paragraphs.map((p) => `          <p>${escapeHtml(p)}</p>`).join('\n');
      const bullets =
        sec.bullets && sec.bullets.length
          ? `\n          <ul>\n${sec.bullets
              .map((b) => `            <li>${escapeHtml(b)}</li>`)
              .join('\n')}\n          </ul>`
          : '';
      const calloutInsert =
        idx === 0
          ? `\n\n          <div class="article-callout">
            <h3 class="article-callout__title">${escapeHtml(article.callout.title)}</h3>
            <p>${escapeHtml(article.callout.text)}</p>
          </div>`
          : '';
      return `          <h2 id="${sec.safeId}">${idx + 1}. ${escapeHtml(sec.heading)}</h2>\n${paras}${bullets}${calloutInsert}`;
    })
    .join('\n\n');

  const tableHeadersHtml = article.comparisonTable.columns
    .slice(0, 3)
    .map((col) => `                  <th>${escapeHtml(col)}</th>`)
    .join('\n');

  const tableRowsHtml = article.comparisonTable.rows
    .map(
      (row) => `                <tr>
                  <td><strong>${escapeHtml(row[0] ?? '')}</strong></td>
                  <td>${escapeHtml(row[1] ?? '')}</td>
                  <td>${escapeHtml(row[2] ?? '')}</td>
                </tr>`
    )
    .join('\n');

  const faqsHtml = article.faqs
    .map(
      (faq, idx) => `              <details class="faq-item"${idx === 0 ? ' open' : ''}>
                <summary class="faq-item__q">
                  ${escapeHtml(faq.question)}
                </summary>
                <p class="faq-item__a">
                  ${escapeHtml(faq.answer)}
                </p>
              </details>`
    )
    .join('\n');

  const jsonLd = JSON.stringify(
    {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'BlogPosting',
          headline: article.title,
          datePublished: dateInfo.iso,
          dateModified: dateInfo.iso,
          image: ogImageUrl,
          author: {
            '@type': 'Person',
            name: 'Lucas Cavalcante Vasconcelos',
          },
          publisher: {
            '@type': 'LegalService',
            name: 'Lucas Cavalcante Advocacia',
            url: 'https://lucascavalcante.adv.br/',
          },
          description: article.metaDescription,
          mainEntityOfPage: {
            '@type': 'WebPage',
            '@id': canonicalUrl,
          },
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            {
              '@type': 'ListItem',
              position: 1,
              name: 'Início',
              item: 'https://lucascavalcante.adv.br/',
            },
            {
              '@type': 'ListItem',
              position: 2,
              name: article.category,
              item: `https://lucascavalcante.adv.br/blog?categoria=${categoryEncoded}`,
            },
            {
              '@type': 'ListItem',
              position: 3,
              name: article.title,
              item: canonicalUrl,
            },
          ],
        },
        {
          '@type': 'FAQPage',
          mainEntity: article.faqs.map((faq) => ({
            '@type': 'Question',
            name: faq.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: faq.answer,
            },
          })),
        },
      ],
    },
    null,
    2
  );

  const waCtaEncoded = encodeURIComponent(article.cta.whatsappMessage);
  const waShareEncoded = encodeURIComponent(`${article.title} - ${canonicalUrl}`);

  const relatedHtml = relatedList
    .slice(0, 2)
    .map(
      (rel) => `              <a href="/blog/${escapeHtml(rel.slug)}" class="related-card">
                <span class="related-card__kicker">${escapeHtml(rel.category)}</span>
                <span class="related-card__title">${escapeHtml(rel.title)}</span>
              </a>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(article.title)} | Lucas Cavalcante</title>
    <meta name="description" content="${escapeHtml(article.metaDescription)}" />
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />

    <!-- Favicon -->
    <link rel="shortcut icon" href="/favicon.ico" />
    <link rel="icon" href="/favicon.ico" sizes="any" />
    <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png" />
    <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png" />
    <link rel="icon" type="image/png" sizes="144x144" href="/favicon-144x144.png" />
    <link rel="icon" type="image/png" sizes="192x192" href="/favicon-192x192.png" />
    <link rel="icon" type="image/png" sizes="32x32" href="/assets/favicon-32x32.png" />
    <link rel="icon" type="image/png" sizes="64x64" href="/assets/favicon-64x64.png" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/site.webmanifest" />
    <meta name="theme-color" content="#000000" />

    <!-- Open Graph -->
    <meta property="og:title" content="${escapeHtml(article.title)} | Lucas Cavalcante" />
    <meta property="og:description" content="${escapeHtml(article.metaDescription)}" />
    <meta property="og:type" content="article" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
    <meta property="og:locale" content="pt_BR" />
    <meta property="og:site_name" content="Lucas Cavalcante Advocacia" />
    <meta property="og:image" content="${escapeHtml(ogImageUrl)}" />

    <!-- Twitter Card -->
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(article.title)} | Lucas Cavalcante" />
    <meta name="twitter:description" content="${escapeHtml(article.metaDescription)}" />
    <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}" />

    <!-- Google Fonts: Cinzel & Montserrat -->
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Cinzel:wght@400;500;600;700&family=Montserrat:wght@400;500;600;700&display=swap"
      rel="stylesheet"
    />
    <link rel="stylesheet" href="/assets/css/styles.css" />

    <!-- Schema.org JSON-LD: BlogPosting + BreadcrumbList + FAQPage -->
    <script type="application/ld+json">
${jsonLd}
    </script>
  </head>
  <body>
    <div class="reading-progress" aria-hidden="true">
      <div id="reading-progress-bar" class="reading-progress__bar"></div>
    </div>

    <header class="site-header">
      <div class="container site-header__inner">
        <a href="/" class="site-brand">
          <img
            src="/assets/aistudio/Logo_nova_apenas_nome_branco_9f7b4712.png"
            alt="Lucas Cavalcante Advocacia"
            class="site-brand__logo"
            width="240"
            height="44"
          />
        </a>

        <nav class="site-nav" aria-label="Navegação Principal">
          <a href="/#inicio" class="site-nav__link">Início</a>
          <a href="/#escritorio" class="site-nav__link">Escritório</a>
          <a href="/#areas" class="site-nav__link">Áreas de Atuação</a>
          <a href="/blog" class="site-nav__link" aria-current="page">Blog</a>
          <a href="/#contato" class="site-nav__link">Contato</a>
        </nav>

        <div class="site-header__actions">
          <a
            href="https://wa.me/5583981468626?text=${waCtaEncoded}"
            target="_blank"
            rel="noopener noreferrer"
            class="site-header__cta"
          >
            <svg class="icon-line icon-line--gold" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-5.1A8.5 8.5 0 1 1 21 11.5z" />
              <path d="M9.5 8.8c.2-.3.5-.3.8-.2l1 .5c.3.2.4.5.3.8l-.4.9c-.1.2 0 .5.2.7.7.8 1.5 1.5 2.4 2 .2.1.5.1.7-.1l.8-.5c.3-.2.6-.1.8.1l.7.9c.2.3.2.6-.1.9-.6.5-1.5.8-2.3.6-2-.5-4.3-2.5-5.3-4.6-.3-.7-.1-1.6.4-2z" />
            </svg>
            WhatsApp
          </a>
          <button
            type="button"
            id="mobile-menu-toggle"
            class="mobile-menu-btn"
            aria-expanded="false"
            aria-controls="mobile-drawer"
            aria-label="Abrir menu de navegação"
          >
            <svg class="icon-line icon-line--gold" viewBox="0 0 24 24" aria-hidden="true">
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </svg>
          </button>
        </div>
      </div>

      <div id="mobile-drawer" class="mobile-drawer">
        <ul class="mobile-drawer__list">
          <li><a href="/#inicio" class="mobile-drawer__link">Início</a></li>
          <li><a href="/#escritorio" class="mobile-drawer__link">Escritório</a></li>
          <li><a href="/#areas" class="mobile-drawer__link">Áreas de Atuação</a></li>
          <li><a href="/blog" class="mobile-drawer__link">Blog por Área</a></li>
          <li><a href="/#contato" class="mobile-drawer__link">Contato</a></li>
          <li>
            <a
              href="https://wa.me/5583981468626?text=${waCtaEncoded}"
              target="_blank"
              rel="noopener noreferrer"
              class="mobile-drawer__link"
            >
              Falar no WhatsApp
            </a>
          </li>
        </ul>
      </div>
    </header>

    <main>
      <section class="article-hero">
        <div class="container">
          <nav class="breadcrumb" aria-label="Caminho de navegação">
            <a href="/">Início</a>
            <span aria-hidden="true">&gt;</span>
            <a href="/blog?categoria=${categoryEncoded}">${escapeHtml(article.category)}</a>
            <span aria-hidden="true">&gt;</span>
            <span>${escapeHtml(article.title)}</span>
          </nav>

          <div class="post-meta">
            <span>${escapeHtml(article.category)}</span>
            <span aria-hidden="true">·</span>
            <time datetime="${dateInfo.iso}" class="tabular-nums">${escapeHtml(dateInfo.display)}</time>
            <span aria-hidden="true">·</span>
            <span>Por Dr. Lucas Cavalcante · Leitura: ${escapeHtml(article.readTime)}</span>
          </div>

          <h1 class="mt-1">${escapeHtml(article.title)}</h1>
          <p class="article-subtitle">${escapeHtml(article.subtitle)}</p>
        </div>
      </section>

      <div class="container article-layout">
        <article class="article-prose">
${introHtml}

          <nav class="article-toc" aria-label="Índice do artigo">
            <h2 class="article-toc__title">Índice do Conteúdo</h2>
            <ol class="article-toc__list">
${tocItemsHtml}
            </ol>
          </nav>

          <figure class="article-figure">
            <img
              src="${escapeHtml(media.src)}"
              alt="${escapeHtml(media.alt)}"
              width="800"
              height="600"
              referrerpolicy="no-referrer"
            />
            <figcaption>${escapeHtml(article.figureCaption)}</figcaption>
          </figure>

${sectionsHtml}

          <h2 id="comparativo">${safeSections.length + 1}. ${escapeHtml(article.comparisonTable.heading)}</h2>
          <div class="article-table-wrap">
            <table class="article-table">
              <thead>
                <tr>
${tableHeadersHtml}
                </tr>
              </thead>
              <tbody>
${tableRowsHtml}
              </tbody>
            </table>
          </div>

          <blockquote class="article-quote">
            "${escapeHtml(article.quote)}"
          </blockquote>

          <section id="faq" class="article-faq" aria-labelledby="faq-heading">
            <h2 id="faq-heading">${safeSections.length + 2}. Perguntas Frequentes</h2>
            <div class="faq-list">
${faqsHtml}
            </div>
          </section>

          <div class="article-share" data-share-title="${escapeHtml(article.title)}">
            <span class="article-share__label">Compartilhar este guia jurídico:</span>
            <div class="article-share__actions">
              <a
                href="https://wa.me/?text=${waShareEncoded}"
                target="_blank"
                rel="noopener noreferrer"
                class="article-share__btn"
                data-share-whatsapp
              >
                <svg class="icon-line" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-5.1A8.5 8.5 0 1 1 21 11.5z" />
                </svg>
                Enviar no WhatsApp
              </a>
              <button type="button" class="article-share__btn" data-copy-link>
                <svg class="icon-line" viewBox="0 0 24 24" aria-hidden="true">
                  <rect x="9" y="9" width="13" height="13" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
                <span>Copiar link</span>
              </button>
            </div>
          </div>

          <section class="article-cta-box" aria-label="Atendimento via WhatsApp">
            <h2>${escapeHtml(article.cta.heading)}</h2>
            <p>${escapeHtml(article.cta.text)}</p>
            <div>
              <a
                href="https://wa.me/5583981468626?text=${waCtaEncoded}"
                target="_blank"
                rel="noopener noreferrer"
                class="btn btn--primary"
              >
                Falar pelo WhatsApp Agora
              </a>
            </div>
          </section>

          <section class="related-articles" aria-labelledby="related-heading">
            <h2 id="related-heading">Artigos Relacionados</h2>
            <div class="related-grid">
${relatedHtml}
            </div>
          </section>
        </article>

        <aside class="article-sidebar">
          <div class="sidebar-box">
            <h3>Autoria</h3>
            <p class="text-sm">
              <strong>Dr. Lucas Cavalcante</strong><br />
              Advogado (OAB/PB 25.851) · Lucas Cavalcante Advocacia. Atuação estratégica em João
              Pessoa/PB e todo o Brasil.
            </p>
          </div>
          <div class="sidebar-box">
            <h3>Orientação Jurídica</h3>
            <p class="text-sm mb-2">
              Tem dúvidas sobre como este tema se aplica ao seu caso ou à sua empresa? Fale
              diretamente pelo WhatsApp.
            </p>
            <a
              href="https://wa.me/5583981468626?text=${waCtaEncoded}"
              target="_blank"
              rel="noopener noreferrer"
              class="btn btn--primary btn--full"
            >
              Analisar pelo WhatsApp
            </a>
          </div>
        </aside>
      </div>
    </main>

    <footer class="site-footer">
      <div class="container">
        <div class="footer-grid">
          <div>
            <h2 class="footer-title">Lucas Cavalcante Advocacia</h2>
            <p class="footer-text">
              Excelência e Compromisso Jurídico. Atuação estratégica na proteção patrimonial,
              soluções financeiras e segurança jurídica para pessoas e empresas.
            </p>
            <p class="footer-text tabular-nums">Dr. Lucas Cavalcante Vasconcelos · OAB/PB 25.851</p>
          </div>

          <div>
            <h2 class="footer-title">Mapa do Site</h2>
            <ul class="footer-links">
              <li><a href="/#inicio">Início</a></li>
              <li><a href="/#escritorio">O Escritório</a></li>
              <li><a href="/#areas">Áreas de Atuação</a></li>
              <li><a href="/blog">Blog por Área</a></li>
              <li><a href="/#contato">Contato</a></li>
            </ul>
          </div>

          <div>
            <h2 class="footer-title">Guias em Destaque</h2>
            <ul class="footer-links">
              <li><a href="/blog/busca-e-apreensao-de-veiculo-financiado">Busca e Apreensão de Veículo</a></li>
              <li><a href="/blog/cancelamento-de-voo-direitos-e-indenizacao">Cancelamento de Voo e Indenização</a></li>
              <li><a href="/blog/parcelamento-tributario-ou-transacao-qual-escolher">Parcelamento ou Transação Tributária</a></li>
              <li><a href="/blog/inventario-extrajudicial-em-cartorio-e-judicial">Inventário em Cartório e Judicial</a></li>
              <li><a href="/blog/atraso-de-voo-superior-a-4-horas-indenizacao">Atraso de Voo e Indenização</a></li>
              <li><a href="/blog/suspensao-leilao-extrajudicial-de-imovel">Suspensão de Leilão de Imóvel</a></li>
              <li><a href="/blog/regularizacao-de-imovel-e-analise-de-matricula">Regularização de Imóvel</a></li>
              <li><a href="/blog/como-funciona-analise-de-contratos">Análise de Contratos</a></li>
            </ul>
          </div>

          <div>
            <h2 class="footer-title">Sede e WhatsApp</h2>
            <p class="footer-text">Av. Gov. Flávio Ribeiro Coutinho, 500, Sala 438</p>
            <p class="footer-text">Jardim Oceania · João Pessoa/PB · CEP 58037-005</p>
            <p class="footer-text">
              <a
                href="https://wa.me/5583981468626?text=Ol%C3%A1%2C%20Dr.%20Lucas%20Cavalcante.%20Gostaria%20de%20falar%20com%20o%20escrit%C3%B3rio."
                target="_blank"
                rel="noopener noreferrer"
              >
                WhatsApp: +55 (83) 98146-8626
              </a>
            </p>
            <p class="footer-text">adv.lucascavalcante@gmail.com</p>
          </div>
        </div>

        <div class="footer-bottom">
          <span>© 2026 Lucas Cavalcante Advocacia. Todos os direitos reservados.</span>
          <div class="footer-legal">
            <a href="/politica-de-privacidade">Política de Privacidade e LGPD</a>
            <span aria-hidden="true">·</span>
            <span>Conteúdo informativo conforme Provimento nº 205/2021 da OAB.</span>
          </div>
        </div>
      </div>
    </footer>

    <a
      href="https://wa.me/5583981468626?text=${waCtaEncoded}"
      target="_blank"
      rel="noopener noreferrer"
      class="whatsapp-float"
      aria-label="Fale comigo pelo WhatsApp"
    >
      <svg class="icon-line" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20l1.2-5.1A8.5 8.5 0 1 1 21 11.5z" />
        <path d="M9.5 8.8c.2-.3.5-.3.8-.2l1 .5c.3.2.4.5.3.8l-.4.9c-.1.2 0 .5.2.7.7.8 1.5 1.5 2.4 2 .2.1.5.1.7-.1l.8-.5c.3-.2.6-.1.8.1l.7.9c.2.3.2.6-.1.9-.6.5-1.5.8-2.3.6-2-.5-4.3-2.5-5.3-4.6-.3-.7-.1-1.6.4-2z" />
      </svg>
      <span class="whatsapp-float__label">Fale comigo</span>
    </a>

    <script src="/assets/js/main.js" defer></script>
  </body>
</html>
`;
}

function transformBlogArchiveHtml(
  currentHtml: string,
  article: GeneratedArticleData,
  slug: string,
  dateInfo: { iso: string; display: string }
): string {
  if (!currentHtml || currentHtml.includes(`/blog/${slug}"`)) return currentHtml;

  const media = AREA_IMAGE_MAP[article.category] || AREA_IMAGE_MAP['Direito do Consumidor'];
  const waEncoded = encodeURIComponent(article.cta.whatsappMessage);

  const archiveCard = `            <article class="archive-item" data-article-category="${escapeHtml(article.category)}">
              <div class="archive-item__aside">
                <a
                  href="/blog/${escapeHtml(slug)}"
                  class="archive-item__thumb img-fallback"
                  aria-label="Ler ${escapeHtml(article.title)}"
                >
                  <img
                    src="${escapeHtml(media.src)}"
                    alt="${escapeHtml(media.alt)}"
                    width="480"
                    height="360"
                    loading="lazy"
                    referrerpolicy="no-referrer"
                  />
                </a>
                <div class="archive-item__meta">
                  <span class="archive-item__cat">${escapeHtml(article.category)}</span>
                  <time datetime="${dateInfo.iso}" class="tabular-nums">${escapeHtml(dateInfo.display)}</time>
                  <span>Leitura: ${escapeHtml(article.readTime)}</span>
                </div>
              </div>
              <div>
                <h2>
                  <a href="/blog/${escapeHtml(slug)}">
                    ${escapeHtml(article.title)}
                  </a>
                </h2>
                <p class="mt-1">
                  ${escapeHtml(article.metaDescription)}
                </p>
              </div>
              <div class="archive-item__actions">
                <a href="/blog/${escapeHtml(slug)}" class="btn btn--primary">
                  Ler Artigo
                </a>
                <a
                  href="https://wa.me/5583981468626?text=${waEncoded}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn btn--secondary"
                >
                  Falar no WhatsApp
                </a>
              </div>
            </article>\n\n`;

  return currentHtml.replace('<div class="blog-archive">\n', `<div class="blog-archive">\n${archiveCard}`);
}

function transformSitemapXml(currentSitemap: string, slug: string, isoDate: string): string {
  const locUrl = `https://lucascavalcante.adv.br/blog/${slug}`;
  if (!currentSitemap || currentSitemap.includes(`<loc>${locUrl}</loc>`)) {
    return currentSitemap;
  }
  const entry = `  <url>
    <loc>${locUrl}</loc>
    <lastmod>${isoDate}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.85</priority>
  </url>
</urlset>`;
  return currentSitemap.replace('</urlset>', entry);
}

function transformVercelJson(currentVercel: string, slug: string): string {
  if (!currentVercel) return currentVercel;
  try {
    const vercelCfg = JSON.parse(currentVercel) as {
      redirects?: Array<{ source: string; destination: string; permanent: boolean }>;
    };
    if (Array.isArray(vercelCfg.redirects)) {
      const exists = vercelCfg.redirects.some((r) => r.source === `/${slug}`);
      if (!exists) {
        vercelCfg.redirects.push({
          source: `/${slug}`,
          destination: `/blog/${slug}`,
          permanent: true,
        });
        return JSON.stringify(vercelCfg, null, 2) + '\n';
      }
    }
  } catch {
    // Non-fatal config sync
  }
  return currentVercel;
}

function transformViteConfig(currentVite: string, slug: string): string {
  const relHtml = `blog/${slug}.html`;
  if (!currentVite || currentVite.includes(relHtml)) return currentVite;
  const key = `blog_${slug.replace(/-/g, '_').slice(0, 40)}`;
  return currentVite.replace(
    "blog_prazos: path.resolve(__dirname, 'blog/prazos-e-documentos-essenciais.html'),",
    `blog_prazos: path.resolve(__dirname, 'blog/prazos-e-documentos-essenciais.html'),\n          ${key}: path.resolve(__dirname, '${relHtml}'),`
  );
}

function readLocalFileOrEmpty(filePath: string): string {
  try {
    return fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
  } catch {
    return '';
  }
}

export function getPublicBaseUrl(): string {
  const publicUrl = (process.env.PUBLIC_SITE_URL || '').trim().replace(/\/+$/, '');
  if (publicUrl) {
    return publicUrl;
  }
  const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (appUrl && !appUrl.includes('MY_APP_URL')) {
    return appUrl;
  }
  const vercelProd = (process.env.VERCEL_PROJECT_PRODUCTION_URL || '').trim().replace(/\/+$/, '');
  if (vercelProd) {
    return vercelProd.startsWith('http') ? vercelProd : `https://${vercelProd}`;
  }
  return 'https://lucascavalcante.adv.br';
}

export async function publishArticleToBlog(article: GeneratedArticleData): Promise<{
  slug: string;
  liveUrl: string;
  canonicalUrl: string;
  title: string;
  category: PracticeArea;
  committedToGitHub: boolean;
}> {
  const githubCfg = getGitHubConfig();
  if (IS_SERVERLESS && !githubCfg) {
    throw new Error(
      'Configure GITHUB_TOKEN e GITHUB_REPO nas variáveis de ambiente da Vercel para publicar novos artigos automaticamente no repositório.'
    );
  }

  let githubBranch = 'main';
  if (githubCfg) {
    githubBranch = await getGitHubDefaultBranch(githubCfg);
  }

  const baseSlug = sanitizeSlug(article.slug || article.title);
  let slug = baseSlug;
  let counter = 2;
  while (true) {
    const localExists =
      !IS_SERVERLESS && fs.existsSync(resolveSafePathWithin(BLOG_DIR, `${slug}.html`));
    const remoteExists = githubCfg
      ? await githubFileExists(githubCfg, githubBranch, `blog/${slug}.html`)
      : false;
    if (!localExists && !remoteExists) break;
    slug = sanitizeSlug(`${baseSlug}-${counter}`);
    counter += 1;
    if (counter > 20) break;
  }

  const dateInfo = formatPtBrDate(new Date());
  const articleHtml = renderArticleHtml(article, slug, dateInfo);

  const blogIndexPath = path.join(BLOG_DIR, 'index.html');
  const sitemapPath = path.join(ROOT_DIR, 'sitemap.xml');
  const vercelPath = path.join(ROOT_DIR, 'vercel.json');
  const vitePath = path.join(ROOT_DIR, 'vite.config.ts');

  const currentBlogIndex =
    (githubCfg
      ? await getGitHubFileText(githubCfg, githubBranch, 'blog/index.html')
      : null) ?? readLocalFileOrEmpty(blogIndexPath);
  const currentSitemap =
    (githubCfg
      ? await getGitHubFileText(githubCfg, githubBranch, 'sitemap.xml')
      : null) ?? readLocalFileOrEmpty(sitemapPath);
  const currentVercel =
    (githubCfg
      ? await getGitHubFileText(githubCfg, githubBranch, 'vercel.json')
      : null) ?? readLocalFileOrEmpty(vercelPath);
  const currentVite =
    (githubCfg
      ? await getGitHubFileText(githubCfg, githubBranch, 'vite.config.ts')
      : null) ?? readLocalFileOrEmpty(vitePath);

  const nextBlogIndex = transformBlogArchiveHtml(currentBlogIndex, article, slug, dateInfo);
  const nextSitemap = transformSitemapXml(currentSitemap, slug, dateInfo.iso);
  const nextVercel = transformVercelJson(currentVercel, slug);
  const nextVite = transformViteConfig(currentVite, slug);

  let committedToGitHub = false;
  if (githubCfg) {
    const filesToCommit: Array<{ path: string; content: string }> = [
      { path: `blog/${slug}.html`, content: articleHtml },
    ];
    if (nextBlogIndex && nextBlogIndex !== currentBlogIndex) {
      filesToCommit.push({ path: 'blog/index.html', content: nextBlogIndex });
    }
    if (nextSitemap && nextSitemap !== currentSitemap) {
      filesToCommit.push({ path: 'sitemap.xml', content: nextSitemap });
    }
    if (nextVercel && nextVercel !== currentVercel) {
      filesToCommit.push({ path: 'vercel.json', content: nextVercel });
    }
    if (nextVite && nextVite !== currentVite) {
      filesToCommit.push({ path: 'vite.config.ts', content: nextVite });
    }

    await commitFilesToGitHub({
      cfg: githubCfg,
      branch: githubBranch,
      message: `chore(blog): publicar artigo ${slug}`,
      files: filesToCommit,
    });
    committedToGitHub = true;
  }

  if (!IS_SERVERLESS) {
    const targetHtmlPath = resolveSafePathWithin(BLOG_DIR, `${slug}.html`);
    fs.writeFileSync(targetHtmlPath, articleHtml, 'utf8');

    if (fs.existsSync(DIST_BLOG_DIR)) {
      const distTargetPath = resolveSafePathWithin(DIST_BLOG_DIR, `${slug}.html`);
      fs.writeFileSync(distTargetPath, articleHtml, 'utf8');
    }

    if (nextBlogIndex && fs.existsSync(blogIndexPath)) {
      fs.writeFileSync(blogIndexPath, nextBlogIndex, 'utf8');
      if (fs.existsSync(DIST_BLOG_DIR)) {
        fs.writeFileSync(path.join(DIST_BLOG_DIR, 'index.html'), nextBlogIndex, 'utf8');
      }
    }
    if (nextSitemap && fs.existsSync(sitemapPath)) {
      fs.writeFileSync(sitemapPath, nextSitemap, 'utf8');
      if (fs.existsSync(DIST_DIR)) {
        fs.writeFileSync(path.join(DIST_DIR, 'sitemap.xml'), nextSitemap, 'utf8');
      }
    }
    if (nextVercel && fs.existsSync(vercelPath)) {
      fs.writeFileSync(vercelPath, nextVercel, 'utf8');
    }
    if (nextVite && fs.existsSync(vitePath)) {
      fs.writeFileSync(vitePath, nextVite, 'utf8');
    }
  }

  const canonicalUrl = `https://lucascavalcante.adv.br/blog/${slug}`;
  const liveUrl = `${getPublicBaseUrl()}/blog/${slug}`;

  return {
    slug,
    liveUrl,
    canonicalUrl,
    title: article.title,
    category: article.category,
    committedToGitHub,
  };
}
