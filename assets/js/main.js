/* Cavalcante Advocacia — Lightweight Progressive JavaScript */

(function () {
  'use strict';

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

  // 2. Blog Category Filter (/blog/index.html)
  var filterButtons = document.querySelectorAll('[data-filter-category]');
  var archiveItems = document.querySelectorAll('[data-article-category]');

  if (filterButtons.length > 0 && archiveItems.length > 0) {
    filterButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        var selected = button.getAttribute('data-filter-category');

        filterButtons.forEach(function (btn) {
          btn.classList.remove('is-active');
          btn.setAttribute('aria-pressed', 'false');
        });
        button.classList.add('is-active');
        button.setAttribute('aria-pressed', 'true');

        archiveItems.forEach(function (item) {
          var itemCat = item.getAttribute('data-article-category');
          if (selected === 'all' || itemCat === selected) {
            item.classList.remove('is-hidden');
          } else {
            item.classList.add('is-hidden');
          }
        });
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

  // 4. Institutional Contact Form Handler (/index.html)
  var contactForm = document.getElementById('institutional-contact-form');
  var contactFeedback = document.getElementById('contact-form-feedback');

  if (contactForm && contactFeedback) {
    contactForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      var submitBtn = contactForm.querySelector('button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Enviando Solicitação...';
      }

      var formData = new FormData(contactForm);
      var payload = {
        name: String(formData.get('name') || '').trim(),
        email: String(formData.get('email') || '').trim(),
        area: String(formData.get('area') || '').trim(),
        message: String(formData.get('message') || '').trim()
      };

      try {
        var res = await fetch('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        var data = await res.json();

        contactFeedback.classList.add('is-visible');
        if (res.ok) {
          contactFeedback.textContent = data.message || 'Solicitação registrada com sucesso. Nossa equipe retornará em até 1 dia útil.';
          contactForm.reset();
        } else {
          contactFeedback.textContent = data.error || 'Verifique os campos preenchidos e tente novamente.';
        }
      } catch (_err) {
        contactFeedback.classList.add('is-visible');
        contactFeedback.textContent = 'Não foi possível conectar ao servidor no momento. Entre em contato pelo e-mail adv.lucascavalcante@gmail.com.';
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Enviar Solicitação';
        }
      }
    });
  }
})();
