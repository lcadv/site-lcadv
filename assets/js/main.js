/* Lucas Cavalcante Advocacia — Lightweight Progressive JavaScript */

(function () {
  'use strict';

  var WHATSAPP_NUMBER = '5583981468626';

  // Analytics & Conversion Tracking Helper (GA4 / GTM compatible)
  function trackEvent(eventName, params) {
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('event', eventName, params || {});
      }
      if (Array.isArray(window.dataLayer)) {
        var payload = { event: eventName };
        if (params) {
          Object.keys(params).forEach(function (k) {
            payload[k] = params[k];
          });
        }
        window.dataLayer.push(payload);
      }
    } catch (_err) {
      // Non-blocking telemetry guard
    }
  }

  function normalizeText(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();
  }

  // 1. Mobile Navigation Drawer
  var menuBtn = document.getElementById('mobile-menu-toggle');
  var drawer = document.getElementById('mobile-drawer');

  if (menuBtn && drawer) {
    menuBtn.addEventListener('click', function () {
      var isOpen = drawer.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    drawer.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () {
        drawer.classList.remove('is-open');
        menuBtn.setAttribute('aria-expanded', 'false');
      });
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && drawer.classList.contains('is-open')) {
        drawer.classList.remove('is-open');
        menuBtn.setAttribute('aria-expanded', 'false');
        menuBtn.focus();
      }
    });
  }

  // 2. Area-based Article Filter + Keyword Search (Home #blog and /blog)
  var filterButtons = document.querySelectorAll('[data-filter-category]');
  var articleItems = document.querySelectorAll('[data-article-category]');
  var searchInput = document.getElementById('blog-search-input');
  var searchClearBtn = document.getElementById('blog-search-clear');
  var resultsCountEl = document.getElementById('blog-results-count');
  var emptyStateEl = document.getElementById('blog-empty-state');
  var resetFiltersBtn = document.getElementById('blog-reset-filters');
  var activeCategory = '';

  function filterArticles() {
    if (!articleItems.length) return;

    var query = searchInput ? normalizeText(searchInput.value) : '';
    var visibleCount = 0;

    articleItems.forEach(function (item) {
      var itemCat = item.getAttribute('data-article-category');
      var matchesCategory = !activeCategory || activeCategory === 'Todas' || itemCat === activeCategory;
      var matchesQuery = true;

      if (query) {
        var searchable = normalizeText(item.textContent);
        matchesQuery = searchable.indexOf(query) !== -1;
      }

      var shouldShow = matchesCategory && matchesQuery;
      item.classList.toggle('is-hidden', !shouldShow);
      if (shouldShow) {
        visibleCount += 1;
      }
    });

    if (searchClearBtn) {
      searchClearBtn.hidden = !query;
    }

    if (resultsCountEl) {
      var labelCat = !activeCategory || activeCategory === 'Todas' ? 'todas as áreas' : activeCategory;
      var suffix = visibleCount === 1 ? 'artigo encontrado' : 'artigos encontrados';
      resultsCountEl.textContent = visibleCount + ' ' + suffix + ' em ' + labelCat + '.';
    }

    if (emptyStateEl) {
      emptyStateEl.hidden = visibleCount > 0;
    }
  }

  function applyCategoryFilter(selected) {
    if (!filterButtons.length || !articleItems.length) return;

    activeCategory = selected;

    filterButtons.forEach(function (btn) {
      var isMatch = btn.getAttribute('data-filter-category') === selected;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    });

    filterArticles();
  }

  if (filterButtons.length > 0 && articleItems.length > 0) {
    var params = new URLSearchParams(window.location.search);
    var queryCategory = params.get('categoria');
    var initialButton = filterButtons[0];

    if (queryCategory) {
      filterButtons.forEach(function (btn) {
        if (btn.getAttribute('data-filter-category') === queryCategory) {
          initialButton = btn;
        }
      });
    }

    if (initialButton) {
      applyCategoryFilter(initialButton.getAttribute('data-filter-category'));
    }

    filterButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        var selected = button.getAttribute('data-filter-category');
        applyCategoryFilter(selected);
      });
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', filterArticles);
  }

  if (searchClearBtn && searchInput) {
    searchClearBtn.addEventListener('click', function () {
      searchInput.value = '';
      filterArticles();
      searchInput.focus();
    });
  }

  if (resetFiltersBtn) {
    resetFiltersBtn.addEventListener('click', function () {
      if (searchInput) {
        searchInput.value = '';
      }
      var allBtn = document.querySelector('[data-filter-category="Todas"]');
      if (allBtn) {
        applyCategoryFilter('Todas');
      } else if (filterButtons.length > 0) {
        applyCategoryFilter(filterButtons[0].getAttribute('data-filter-category'));
      }
    });
  }

  // 3. Reading Progress Bar (Article Pages)
  var progressBar = document.getElementById('reading-progress-bar');
  if (progressBar) {
    var updateProgress = function () {
      var scrollTop = window.scrollY || document.documentElement.scrollTop;
      var docHeight = document.documentElement.scrollHeight - document.documentElement.clientHeight;
      var percent = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;
      progressBar.style.width = percent.toFixed(1) + '%';
    };
    window.addEventListener('scroll', updateProgress, { passive: true });
    updateProgress();
  }

  // 4. WhatsApp Direct Message Composer (/index.html#contato)
  var contactForm = document.getElementById('institutional-contact-form');
  var contactFeedback = document.getElementById('contact-form-feedback');
  var whatsappDirectLink = document.getElementById('whatsapp-generated-link');

  if (contactForm && contactFeedback) {
    contactForm.addEventListener('submit', function (event) {
      event.preventDefault();

      var formData = new FormData(contactForm);
      var name = String(formData.get('name') || '').trim();
      var area = String(formData.get('area') || '').trim();
      var message = String(formData.get('message') || '').trim();

      var composedText =
        'Olá, Dr. Lucas Cavalcante. Meu nome é ' +
        name +
        '.\nÁrea de interesse: ' +
        area +
        '.\nResumo da situação: ' +
        message;

      var waUrl = 'https://wa.me/' + WHATSAPP_NUMBER + '?text=' + encodeURIComponent(composedText);

      if (whatsappDirectLink) {
        whatsappDirectLink.setAttribute('href', waUrl);
      }

      contactFeedback.classList.add('is-visible');
      if (whatsappDirectLink) {
        whatsappDirectLink.style.display = 'inline-flex';
      }

      trackEvent('whatsapp_form_submit', {
        practice_area: area,
        page_path: window.location.pathname,
      });

      var tempLink = document.createElement('a');
      tempLink.href = waUrl;
      tempLink.target = '_blank';
      tempLink.rel = 'noopener noreferrer';
      document.body.appendChild(tempLink);
      tempLink.click();
      document.body.removeChild(tempLink);
    });
  }

  // 5. Floating WhatsApp Button (Appear after scroll, contextual label in #areas, never overlap footer)
  var whatsappFloat = document.querySelector('.whatsapp-float');
  var whatsappFloatLabel = whatsappFloat ? whatsappFloat.querySelector('.whatsapp-float__label') : null;
  var siteFooter = document.querySelector('.site-footer');
  var areasSection = document.getElementById('areas');
  var areaCards = areasSection ? areasSection.querySelectorAll('[data-area-card]') : [];

  if (whatsappFloat) {
    var defaultFloatHref = whatsappFloat.getAttribute('href') || '';
    var defaultFloatLabel = whatsappFloatLabel ? whatsappFloatLabel.textContent : 'Fale comigo';
    var defaultFloatAria = whatsappFloat.getAttribute('aria-label') || 'Fale comigo pelo WhatsApp';

    var updateWhatsappPosition = function () {
      var scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      if (scrollTop > 180) {
        whatsappFloat.classList.add('is-visible');
      } else {
        whatsappFloat.classList.remove('is-visible');
      }

      var viewportHeight = window.innerHeight || document.documentElement.clientHeight;

      if (areasSection && whatsappFloatLabel) {
        var areasRect = areasSection.getBoundingClientRect();
        var inAreas = areasRect.top <= viewportHeight * 0.62 && areasRect.bottom >= viewportHeight * 0.25;

        if (inAreas) {
          if (whatsappFloatLabel.textContent !== 'Quero ajuda nessa área') {
            whatsappFloatLabel.textContent = 'Quero ajuda nessa área';
          }

          var focalY = viewportHeight * 0.48;
          var activeCard = null;
          var bestDist = Infinity;

          areaCards.forEach(function (card) {
            var rect = card.getBoundingClientRect();
            if (rect.bottom < 0 || rect.top > viewportHeight) return;
            var centerY = (rect.top + rect.bottom) / 2;
            var dist = Math.abs(centerY - focalY);
            if (dist < bestDist) {
              bestDist = dist;
              activeCard = card;
            }
          });

          if (activeCard) {
            var areaTitle = activeCard.getAttribute('data-area-title') || '';
            var areaWa = activeCard.getAttribute('data-area-wa') || defaultFloatHref;
            whatsappFloat.setAttribute('href', areaWa);
            whatsappFloat.setAttribute(
              'aria-label',
              areaTitle ? 'Quero ajuda nessa área: ' + areaTitle : 'Quero ajuda nessa área'
            );
          } else {
            whatsappFloat.setAttribute('href', defaultFloatHref);
            whatsappFloat.setAttribute('aria-label', 'Quero ajuda nessa área pelo WhatsApp');
          }
        } else {
          if (whatsappFloatLabel.textContent !== defaultFloatLabel) {
            whatsappFloatLabel.textContent = defaultFloatLabel;
          }
          whatsappFloat.setAttribute('href', defaultFloatHref);
          whatsappFloat.setAttribute('aria-label', defaultFloatAria);
        }
      }

      if (siteFooter) {
        var baseBottom = window.innerWidth >= 768 ? 28 : 16;
        var footerRect = siteFooter.getBoundingClientRect();
        if (footerRect.top < viewportHeight) {
          var footerVisibleHeight = viewportHeight - footerRect.top;
          var dockedBottom = Math.max(baseBottom, footerVisibleHeight + 16);
          var maxSafeBottom = Math.max(baseBottom, viewportHeight - 140);
          if (dockedBottom > maxSafeBottom) {
            whatsappFloat.classList.remove('is-visible');
            whatsappFloat.style.bottom = '';
          } else {
            whatsappFloat.style.bottom = dockedBottom + 'px';
          }
        } else {
          whatsappFloat.style.bottom = '';
        }
      }
    };
    window.addEventListener('scroll', updateWhatsappPosition, { passive: true });
    window.addEventListener('resize', updateWhatsappPosition, { passive: true });
    updateWhatsappPosition();
  }

  // 6. Interactive Document Checklist (Strategic Articles)
  document.querySelectorAll('[data-doc-checklist]').forEach(function (box) {
    var checkboxes = box.querySelectorAll('.doc-checklist__checkbox');
    var statusEl = box.querySelector('[data-checklist-status]');
    var waLink = box.querySelector('[data-checklist-wa]');
    var title = box.getAttribute('data-checklist-title') || 'Atendimento Jurídico';

    if (!checkboxes.length || !waLink) return;

    var updateChecklist = function () {
      var checked = [];
      var unchecked = [];

      checkboxes.forEach(function (cb) {
        if (cb.checked) {
          checked.push(cb.value);
        } else {
          unchecked.push(cb.value);
        }
      });

      if (statusEl) {
        var total = checkboxes.length;
        statusEl.textContent =
          checked.length + ' de ' + total + (total === 1 ? ' item marcado' : ' itens marcados');
      }

      var lines = ['Olá, Dr. Lucas Cavalcante. Sobre: ' + title + '.'];
      if (checked.length > 0) {
        lines.push('\nJá tenho em mãos:');
        checked.forEach(function (item) {
          lines.push('✓ ' + item);
        });
      }
      if (unchecked.length > 0) {
        lines.push('\nAinda preciso levantar / tirar dúvida:');
        unchecked.forEach(function (item) {
          lines.push('○ ' + item);
        });
      }

      waLink.setAttribute(
        'href',
        'https://wa.me/' + WHATSAPP_NUMBER + '?text=' + encodeURIComponent(lines.join('\n'))
      );
    };

    checkboxes.forEach(function (cb) {
      cb.addEventListener('change', updateChecklist);
    });
    updateChecklist();
  });

  // 7. Article Share Copy-Link + Conversion Click Tracking
  document.querySelectorAll('[data-copy-link]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var canonical = document.querySelector('link[rel="canonical"]');
      var shareUrl = canonical ? canonical.getAttribute('href') : window.location.href;
      var labelSpan = btn.querySelector('span');

      var finishCopy = function () {
        if (labelSpan) {
          var original = labelSpan.textContent;
          labelSpan.textContent = 'Link copiado!';
          setTimeout(function () {
            labelSpan.textContent = original;
          }, 2200);
        }
        trackEvent('article_share', {
          method: 'copy_link',
          page_path: window.location.pathname,
        });
      };

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(finishCopy).catch(finishCopy);
      } else {
        var tempInput = document.createElement('input');
        tempInput.value = shareUrl;
        document.body.appendChild(tempInput);
        tempInput.select();
        try {
          document.execCommand('copy');
        } catch (_e) {}
        document.body.removeChild(tempInput);
        finishCopy();
      }
    });
  });

  document.querySelectorAll('a[href*="wa.me"]').forEach(function (link) {
    link.addEventListener('click', function () {
      var isShare = link.hasAttribute('data-share-whatsapp');
      var locationTag = 'cta';
      if (isShare) {
        locationTag = 'article_share';
      } else if (link.classList.contains('whatsapp-float')) {
        locationTag = 'floating_button';
      } else if (link.classList.contains('site-header__cta')) {
        locationTag = 'header';
      } else if (link.closest('.area-card')) {
        locationTag = 'area_card';
      } else if (link.closest('.article-cta-box')) {
        locationTag = 'article_cta';
      } else if (link.closest('.sidebar-box')) {
        locationTag = 'article_sidebar';
      }

      trackEvent(isShare ? 'article_share' : 'whatsapp_click', {
        cta_location: locationTag,
        cta_text: (link.textContent || '').trim().slice(0, 60),
        page_path: window.location.pathname,
      });
    });
  });

  // 8. Responsive Blog Tables (Label injection for horizontal-scroll-free mobile cards)
  document.querySelectorAll('.article-table').forEach(function (table) {
    var headers = [];
    table.querySelectorAll('thead th').forEach(function (th) {
      headers.push((th.textContent || '').replace(/\s+/g, ' ').trim());
    });
    if (!headers.length) return;

    table.querySelectorAll('tbody tr').forEach(function (row) {
      var cells = row.querySelectorAll('td');
      cells.forEach(function (cell, index) {
        if (headers[index] && !cell.hasAttribute('data-label')) {
          cell.setAttribute('data-label', headers[index]);
        }
      });
    });
  });
})();
