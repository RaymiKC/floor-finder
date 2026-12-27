(function () {
  document.documentElement.classList.add('js');

  var lightbox = document.getElementById('lightbox');
  var lightboxImage = lightbox ? lightbox.querySelector('img') : null;
  var lightboxCaption = lightbox ? lightbox.querySelector('.lightbox__caption') : null;
  var closeButton = lightbox ? lightbox.querySelector('.lightbox__close') : null;
  var prevButton = lightbox ? lightbox.querySelector('.lightbox__nav--prev') : null;
  var nextButton = lightbox ? lightbox.querySelector('.lightbox__nav--next') : null;

  var currentItems = [];
  var currentIndex = 0;
  var lastTrigger = null;

  function isVisible(element) {
    return element.offsetParent !== null && !element.hidden;
  }

  function renderLightbox() {
    var item = currentItems[currentIndex];
    if (!item) {
      return;
    }
    var image = item.querySelector('img');
    lightboxImage.src = item.dataset.full || (image ? image.src : '');
    lightboxImage.alt = image ? image.alt : '';
    lightboxCaption.textContent = item.dataset.caption || (image ? image.alt : '');
    var hasMultiple = currentItems.length > 1;
    if (prevButton) {
      prevButton.hidden = !hasMultiple;
    }
    if (nextButton) {
      nextButton.hidden = !hasMultiple;
    }
  }

  function openLightbox(item) {
    lastTrigger = item;
    currentItems = Array.from(document.querySelectorAll('[data-lightbox]')).filter(isVisible);
    currentIndex = Math.max(0, currentItems.indexOf(item));
    renderLightbox();
    lightbox.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    if (closeButton) {
      closeButton.focus();
    }
  }

  function closeLightbox() {
    lightbox.classList.remove('is-open');
    document.body.style.overflow = '';
    if (lastTrigger && typeof lastTrigger.focus === 'function') {
      lastTrigger.focus();
    }
  }

  function stepLightbox(direction) {
    if (currentItems.length < 2) {
      return;
    }
    currentIndex = (currentIndex + direction + currentItems.length) % currentItems.length;
    renderLightbox();
  }

  if (lightbox && lightboxImage && lightboxCaption) {
    document.querySelectorAll('[data-lightbox]').forEach(function (item) {
      item.setAttribute('role', 'button');
      item.setAttribute('tabindex', '0');
      item.addEventListener('click', function (event) {
        if (event.target.closest('a')) {
          return;
        }
        openLightbox(item);
      });
      item.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openLightbox(item);
        }
      });
    });

    closeButton.addEventListener('click', closeLightbox);
    prevButton.addEventListener('click', function () {
      stepLightbox(-1);
    });
    nextButton.addEventListener('click', function () {
      stepLightbox(1);
    });
    lightbox.addEventListener('click', function (event) {
      if (event.target === lightbox) {
        closeLightbox();
      }
    });
    document.addEventListener('keydown', function (event) {
      if (!lightbox.classList.contains('is-open')) {
        return;
      }
      if (event.key === 'Escape') {
        closeLightbox();
      } else if (event.key === 'ArrowLeft') {
        stepLightbox(-1);
      } else if (event.key === 'ArrowRight') {
        stepLightbox(1);
      }
    });
  }

  var filterButtons = Array.from(document.querySelectorAll('[data-filter]'));
  var galleryShots = Array.from(document.querySelectorAll('.gallery-grid .shot'));
  var galleryCount = document.querySelector('[data-gallery-count]');

  function updateGalleryCount() {
    if (!galleryCount) {
      return;
    }
    var visibleCount = galleryShots.filter(function (shot) {
      return !shot.hidden;
    }).length;
    galleryCount.textContent = 'Showing ' + visibleCount + ' of ' + galleryShots.length + ' desktop screenshots';
  }

  if (filterButtons.length && galleryShots.length) {
    filterButtons.forEach(function (button) {
      button.addEventListener('click', function () {
        var filter = button.dataset.filter;
        filterButtons.forEach(function (other) {
          other.setAttribute('aria-pressed', other === button ? 'true' : 'false');
        });
        galleryShots.forEach(function (shot) {
          shot.hidden = filter !== 'all' && shot.dataset.category !== filter;
        });
        updateGalleryCount();
      });
    });
    updateGalleryCount();
  }

  var revealItems = Array.from(document.querySelectorAll('.reveal'));
  if (revealItems.length) {
    if ('IntersectionObserver' in window) {
      var observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              observer.unobserve(entry.target);
            }
          });
        },
        { rootMargin: '0px 0px -8% 0px', threshold: 0.08 }
      );
      revealItems.forEach(function (item) {
        observer.observe(item);
      });
    } else {
      revealItems.forEach(function (item) {
        item.classList.add('is-visible');
      });
    }
  }
})();
