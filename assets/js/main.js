/* Lucas Cavalcante Advocacia — Lightweight Progressive JavaScript */

(function () {
  'use strict';

  var WHATSAPP_NUMBER = '5583981468626';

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

  // 2. Area-based Article Filter (Home #blog and /blog/index.html)
  var filterButtons = document.querySelectorAll('[data-filter-category]');
  var articleItems = document.querySelectorAll('[data-article-category]');

  function applyCategoryFilter(selected) {
    if (!filterButtons.length || !articleItems.length) return;

    filterButtons.forEach(function (btn) {
      var isMatch = btn.getAttribute('data-filter-category') === selected;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    });

    articleItems.forEach(function (item) {
      var itemCat = item.getAttribute('data-article-category');
      if (itemCat === selected) {
        item.classList.remove('is-hidden');
      } else {
        item.classList.add('is-hidden');
      }
    });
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

  // 3. Reading Progress Bar (Static Article Pages)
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

      // Navigate current top-level or anchor cleanly via click simulation on real <a> if user prefers direct launch
      var tempLink = document.createElement('a');
      tempLink.href = waUrl;
      tempLink.target = '_blank';
      tempLink.rel = 'noopener noreferrer';
      document.body.appendChild(tempLink);
      tempLink.click();
      document.body.removeChild(tempLink);
    });
  }

  // 5. Floating WhatsApp Button (Appear only after scrolling down a bit)
  var whatsappFloat = document.querySelector('.whatsapp-float');
  if (whatsappFloat) {
    var updateWhatsappVisibility = function () {
      var scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
      if (scrollTop > 180) {
        whatsappFloat.classList.add('is-visible');
      } else {
        whatsappFloat.classList.remove('is-visible');
      }
    };
    window.addEventListener('scroll', updateWhatsappVisibility, { passive: true });
    updateWhatsappVisibility();
  }
})();
