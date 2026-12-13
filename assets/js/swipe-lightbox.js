(() => {
    'use strict';

    const LIGHTBOX_STATE_KEY = 'whLightbox';
    let rootEl = null;
    let backdropEl = null;
    let stageEl = null;
    let imgEl = null;
    let counterEl = null;
    let captionEl = null;
    let prevBtnEl = null;
    let nextBtnEl = null;
    let closeBtnEl = null;

    let items = [];
    let currentIndex = 0;
    let isOpen = false;
    let isClosing = false;
    let pushedHistory = false;
    let backInFlight = false;
    let suppressBackdropClickUntil = 0;
    let lastFocusedEl = null;

    const preloadCache = new Set();

    function isZoomed() {
        return Boolean(window.visualViewport && window.visualViewport.scale > 1.05);
    }

    function preloadImage(src) {
        if (!src || preloadCache.has(src)) return;
        preloadCache.add(src);
        const preload = new Image();
        preload.decoding = 'async';
        preload.src = src;
    }

    function resetStageStyles(withTransition) {
        if (!stageEl || !backdropEl) return;
        if (withTransition) {
            stageEl.style.transition = 'transform 220ms cubic-bezier(0.2, 0.9, 0.3, 1), opacity 180ms ease';
            backdropEl.style.transition = 'opacity 220ms ease';
        } else {
            stageEl.style.transition = 'none';
            backdropEl.style.transition = 'none';
        }
        stageEl.style.transform = 'translate3d(0, 0, 0) scale(1)';
        stageEl.style.opacity = '1';
        backdropEl.style.opacity = '1';
    }

    function renderItem(directionHint = 0) {
        if (!imgEl || items.length === 0) return;
        const item = items[currentIndex];
        const multi = items.length > 1;

        if (directionHint !== 0) {
            stageEl.style.transition = 'none';
            stageEl.style.opacity = '0';
            stageEl.style.transform = `translate3d(${directionHint > 0 ? 28 : -28}px, 0, 0) scale(1)`;
            void stageEl.offsetWidth;
            stageEl.style.transition = 'transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 160ms ease';
        } else {
            stageEl.style.transition = 'none';
        }

        imgEl.src = item.src;
        imgEl.alt = item.alt || item.caption || '';

        if (directionHint !== 0) {
            stageEl.style.opacity = '1';
            stageEl.style.transform = 'translate3d(0, 0, 0) scale(1)';
        } else {
            resetStageStyles(false);
        }

        if (counterEl) {
            counterEl.textContent = multi ? `${currentIndex + 1} / ${items.length}` : '';
            counterEl.hidden = !multi;
        }
        if (captionEl) {
            const text = item.caption || '';
            captionEl.textContent = text;
            captionEl.hidden = !text;
        }
        if (prevBtnEl) prevBtnEl.hidden = !multi || currentIndex <= 0;
        if (nextBtnEl) nextBtnEl.hidden = !multi || currentIndex >= items.length - 1;

        if (items[currentIndex + 1]) preloadImage(items[currentIndex + 1].src);
        if (items[currentIndex - 1]) preloadImage(items[currentIndex - 1].src);
    }

    function step(delta) {
        if (!isOpen || isClosing || items.length <= 1) return;
        const nextIndex = currentIndex + delta;
        if (nextIndex < 0 || nextIndex >= items.length) return;
        currentIndex = nextIndex;
        renderItem(delta);
    }

    function finishClose(opts = {}) {
        isOpen = false;
        isClosing = false;
        if (rootEl) {
            rootEl.classList.remove('is-open');
            rootEl.setAttribute('aria-hidden', 'true');
        }
        document.documentElement.classList.remove('wh-lb-lock');
        if (stageEl) stageEl.style.transition = 'none';
        if (backdropEl) backdropEl.style.transition = 'none';
        if (imgEl) imgEl.removeAttribute('src');

        if (!opts.fromPopstate && pushedHistory) {
            pushedHistory = false;
            if (window.history && window.history.state && window.history.state[LIGHTBOX_STATE_KEY]) {
                backInFlight = true;
                try {
                    window.history.back();
                } catch (_) {
                    backInFlight = false;
                }
            }
        } else {
            pushedHistory = false;
        }

        if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
            try {
                lastFocusedEl.focus({ preventScroll: true });
            } catch (_) {
                lastFocusedEl.focus();
            }
        }
        lastFocusedEl = null;
    }

    function animateDismiss(dx, dy, horizontalExit = false) {
        if (!isOpen || isClosing) return;
        isClosing = true;
        stageEl.style.transition = 'transform 190ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 180ms ease';
        backdropEl.style.transition = 'opacity 190ms ease';

        if (horizontalExit) {
            const flyX = Math.max(window.innerWidth * 0.6, dx + 180);
            stageEl.style.transform = `translate3d(${flyX}px, ${dy * 0.2}px, 0) scale(0.92)`;
        } else {
            const dirY = dy >= 0 ? 1 : -1;
            const flyY = dirY * Math.max(window.innerHeight * 0.45, Math.abs(dy) + 160);
            stageEl.style.transform = `translate3d(${dx * 0.25}px, ${flyY}px, 0) scale(0.8)`;
        }
        stageEl.style.opacity = '0';
        backdropEl.style.opacity = '0';

        window.setTimeout(() => finishClose({ fromPopstate: false }), 195);
    }

    function ensureLightboxDom() {
        if (rootEl) return;

        rootEl = document.createElement('div');
        rootEl.id = 'whLightbox';
        rootEl.className = 'wh-lb';
        rootEl.setAttribute('role', 'dialog');
        rootEl.setAttribute('aria-modal', 'true');
        rootEl.setAttribute('aria-hidden', 'true');
        rootEl.innerHTML = [
            '<div class="wh-lb-backdrop"></div>',
            '<div class="wh-lb-topbar">',
            '  <span class="wh-lb-counter" hidden></span>',
            '  <div class="wh-lb-grabber" aria-hidden="true"></div>',
            '  <button type="button" class="wh-lb-close" aria-label="閉じる">&times;</button>',
            '</div>',
            '<div class="wh-lb-viewport">',
            '  <div class="wh-lb-stage"><img class="wh-lb-img" alt="" decoding="async"></div>',
            '</div>',
            '<button type="button" class="wh-lb-nav wh-lb-prev" aria-label="前の画像" hidden>',
            '  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15.41 7.41 14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></svg>',
            '</button>',
            '<button type="button" class="wh-lb-nav wh-lb-next" aria-label="次の画像" hidden>',
            '  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg>',
            '</button>',
            '<div class="wh-lb-caption" hidden></div>'
        ].join('');

        document.body.appendChild(rootEl);

        backdropEl = rootEl.querySelector('.wh-lb-backdrop');
        stageEl = rootEl.querySelector('.wh-lb-stage');
        imgEl = rootEl.querySelector('.wh-lb-img');
        counterEl = rootEl.querySelector('.wh-lb-counter');
        captionEl = rootEl.querySelector('.wh-lb-caption');
        prevBtnEl = rootEl.querySelector('.wh-lb-prev');
        nextBtnEl = rootEl.querySelector('.wh-lb-next');
        closeBtnEl = rootEl.querySelector('.wh-lb-close');
        const viewportEl = rootEl.querySelector('.wh-lb-viewport');

        if (document.documentElement.lang && document.documentElement.lang.toLowerCase().startsWith('en')) {
            closeBtnEl.setAttribute('aria-label', 'Close');
            prevBtnEl.setAttribute('aria-label', 'Previous image');
            nextBtnEl.setAttribute('aria-label', 'Next image');
        }

        closeBtnEl.addEventListener('click', (e) => {
            e.stopPropagation();
            finishClose();
        });
        prevBtnEl.addEventListener('click', (e) => {
            e.stopPropagation();
            step(-1);
        });
        nextBtnEl.addEventListener('click', (e) => {
            e.stopPropagation();
            step(1);
        });
        viewportEl.addEventListener('click', (e) => {
            if (Date.now() < suppressBackdropClickUntil) return;
            if (e.target === viewportEl || e.target === stageEl) {
                finishClose();
            }
        });
        backdropEl.addEventListener('click', () => {
            if (Date.now() < suppressBackdropClickUntil) return;
            finishClose();
        });

        let gesture = null;

        rootEl.addEventListener('touchstart', (e) => {
            if (!isOpen || isClosing) return;
            if (e.touches.length > 1 || isZoomed()) {
                if (gesture) {
                    gesture.aborted = true;
                    resetStageStyles(true);
                }
                return;
            }
            const t = e.touches[0];
            const now = Date.now();
            gesture = {
                startX: t.clientX,
                startY: t.clientY,
                dx: 0,
                dy: 0,
                axis: null,
                aborted: false,
                lastX: t.clientX,
                lastY: t.clientY,
                lastT: now,
                vx: 0,
                vy: 0
            };
        }, { passive: true });

        rootEl.addEventListener('touchmove', (e) => {
            if (!gesture || gesture.aborted || !isOpen || isClosing) return;
            if (e.touches.length > 1 || isZoomed()) {
                gesture.aborted = true;
                resetStageStyles(true);
                return;
            }
            const t = e.touches[0];
            const now = Date.now();
            const dx = t.clientX - gesture.startX;
            const dy = t.clientY - gesture.startY;
            const dt = now - gesture.lastT;

            if (dt > 0) {
                const instVx = (t.clientX - gesture.lastX) / dt;
                const instVy = (t.clientY - gesture.lastY) / dt;
                gesture.vx = gesture.vx * 0.4 + instVx * 0.6;
                gesture.vy = gesture.vy * 0.4 + instVy * 0.6;
                gesture.lastX = t.clientX;
                gesture.lastY = t.clientY;
                gesture.lastT = now;
            }
            gesture.dx = dx;
            gesture.dy = dy;

            if (!gesture.axis) {
                if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
                if (gesture.startX < 22 && dx > Math.abs(dy) && (items.length <= 1 || currentIndex === 0)) {
                    gesture.aborted = true;
                    return;
                }
                gesture.axis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y';
            }

            if (e.cancelable) e.preventDefault();
            stageEl.style.transition = 'none';
            backdropEl.style.transition = 'none';

            if (gesture.axis === 'y') {
                const progress = Math.min(1, Math.abs(dy) / 280);
                const scale = 1 - progress * 0.16;
                stageEl.style.transform = `translate3d(${dx * 0.2}px, ${dy}px, 0) scale(${scale})`;
                backdropEl.style.opacity = String(1 - progress * 0.78);
            } else {
                if (items.length <= 1) {
                    const effectiveDx = dx > 0 ? dx : dx * 0.25;
                    const progress = Math.min(1, Math.max(0, dx) / 260);
                    stageEl.style.transform = `translate3d(${effectiveDx}px, 0, 0) scale(${1 - progress * 0.08})`;
                    backdropEl.style.opacity = String(1 - progress * 0.65);
                } else {
                    const atEdge = (currentIndex === 0 && dx > 0) || (currentIndex === items.length - 1 && dx < 0);
                    const effectiveDx = atEdge ? dx * 0.3 : dx;
                    stageEl.style.transform = `translate3d(${effectiveDx}px, 0, 0) scale(1)`;
                }
            }
        }, { passive: false });

        const onTouchFinish = () => {
            if (!gesture) return;
            const g = gesture;
            gesture = null;
            if (g.aborted || !g.axis || !isOpen || isClosing) return;

            suppressBackdropClickUntil = Date.now() + 260;
            const stale = Date.now() - g.lastT > 110;
            const vx = stale ? 0 : g.vx;
            const vy = stale ? 0 : g.vy;

            if (g.axis === 'y') {
                if (Math.abs(g.dy) > 70 || (Math.abs(g.dy) > 24 && Math.abs(vy) > 0.42)) {
                    animateDismiss(g.dx, g.dy, false);
                } else {
                    resetStageStyles(true);
                }
            } else if (items.length <= 1) {
                if (g.dx > 70 || (g.dx > 24 && vx > 0.4)) {
                    animateDismiss(g.dx, g.dy, true);
                } else {
                    resetStageStyles(true);
                }
            } else {
                const goNext = g.dx < -46 || (g.dx < -18 && vx < -0.35);
                const goPrev = g.dx > 46 || (g.dx > 18 && vx > 0.35);
                if (goNext && currentIndex < items.length - 1) {
                    step(1);
                } else if (goPrev && currentIndex > 0) {
                    step(-1);
                } else {
                    resetStageStyles(true);
                }
            }
        };

        rootEl.addEventListener('touchend', onTouchFinish, { passive: true });
        rootEl.addEventListener('touchcancel', () => {
            gesture = null;
            if (isOpen && !isClosing) resetStageStyles(true);
        }, { passive: true });
    }

    function open(nextItems, startIndex = 0) {
        const list = (Array.isArray(nextItems) ? nextItems : []).filter((item) => item && item.src);
        if (list.length === 0) return;

        ensureLightboxDom();
        lastFocusedEl = document.activeElement;
        items = list;
        currentIndex = Math.max(0, Math.min(startIndex, list.length - 1));
        isClosing = false;
        isOpen = true;

        renderItem(0);
        document.documentElement.classList.add('wh-lb-lock');
        rootEl.classList.add('is-open');
        rootEl.setAttribute('aria-hidden', 'false');

        if (!pushedHistory && window.history && window.history.pushState) {
            if (!window.history.state || !window.history.state[LIGHTBOX_STATE_KEY]) {
                try {
                    window.history.pushState({ [LIGHTBOX_STATE_KEY]: true }, '');
                    pushedHistory = true;
                } catch (_) {}
            } else {
                pushedHistory = true;
            }
        }

        window.requestAnimationFrame(() => {
            if (closeBtnEl) closeBtnEl.focus({ preventScroll: true });
        });
    }

    function close(opts = {}) {
        if (!isOpen) return;
        finishClose(opts);
    }

    window.addEventListener('popstate', () => {
        if (backInFlight) {
            backInFlight = false;
            if (isOpen && !pushedHistory && window.history && window.history.pushState) {
                try {
                    window.history.pushState({ [LIGHTBOX_STATE_KEY]: true }, '');
                    pushedHistory = true;
                } catch (_) {}
            }
            return;
        }
        if (isOpen) {
            pushedHistory = false;
            finishClose({ fromPopstate: true });
        }
    });

    window.addEventListener('keydown', (e) => {
        if (!isOpen) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopImmediatePropagation();
            finishClose();
        } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            e.stopImmediatePropagation();
            step(1);
        } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            e.stopImmediatePropagation();
            step(-1);
        }
    }, true);

    function bindGalleries() {
        // 1. Rooms A-D
        const roomCards = Array.from(document.querySelectorAll('#rooms .room-card'));
        const roomItems = [];
        const roomTriggers = [];
        roomCards.forEach((card) => {
            const trigger = card.querySelector('.gallery-trigger');
            const img = trigger ? trigger.querySelector('img') : null;
            const title = card.querySelector('.room-card-title');
            if (!trigger || !img) return;
            const src = img.getAttribute('data-full') || img.currentSrc || img.getAttribute('src');
            if (!src) return;
            roomItems.push({
                src,
                alt: img.alt || '',
                caption: title ? title.textContent.trim() : ''
            });
            roomTriggers.push(trigger);
        });
        roomTriggers.forEach((trigger, idx) => {
            trigger.addEventListener('click', (e) => {
                e.preventDefault();
                open(roomItems, idx);
            });
        });

        // 2. Floor Guide
        const floorWrapper = document.querySelector('.floor-guide-wrapper');
        if (floorWrapper) {
            const fgImg = floorWrapper.querySelector('img');
            const fgTitle = document.querySelector('.floor-guide-title');
            const openFloor = () => {
                if (!fgImg) return;
                const src = fgImg.getAttribute('data-full') || fgImg.currentSrc || fgImg.getAttribute('src');
                open([{ src, alt: fgImg.alt || '', caption: fgTitle ? fgTitle.textContent.trim() : '' }], 0);
            };
            floorWrapper.addEventListener('click', (e) => {
                e.preventDefault();
                openFloor();
            });
            window.openFloorGuide = openFloor;
            window.closeFloorGuide = close;
        }

        // 3. Guest Notebook Reviews
        const reviewImgs = Array.from(document.querySelectorAll('#reviewsGallery .review-image-slide img'));
        if (reviewImgs.length > 0) {
            const reviewItems = reviewImgs.map((img) => ({
                src: img.getAttribute('data-full') || img.currentSrc || img.getAttribute('src'),
                alt: img.alt || '',
                caption: ''
            }));
            reviewImgs.forEach((img, idx) => {
                img.style.cursor = 'zoom-in';
                img.addEventListener('click', (e) => {
                    e.preventDefault();
                    open(reviewItems, idx);
                });
            });
            window.openReviewLightbox = (src) => {
                const idx = reviewItems.findIndex((item) => src && (item.src === src || src.endsWith(item.src)));
                open(reviewItems, idx !== -1 ? idx : 0);
            };
            window.closeReviewLightbox = close;
        }

        // 4. Travel Album
        const albumLinks = Array.from(document.querySelectorAll('#lightgallery .gallery-item'));
        if (albumLinks.length > 0) {
            const albumItems = albumLinks.map((link) => {
                const container = link.closest('.gallery-item-container');
                const titleEl = container ? container.querySelector('.caption-title') : null;
                const caption = titleEl ? titleEl.textContent.trim() : '';
                return {
                    src: link.getAttribute('href'),
                    alt: caption,
                    caption
                };
            });
            albumLinks.forEach((link, idx) => {
                link.addEventListener('click', (e) => {
                    e.preventDefault();
                    open(albumItems, idx);
                });
            });
        }

        // 5. Flower Shop images (LP & flower-shop.html)
        const flowerImgs = Array.from(document.querySelectorAll('#flower-shop .service-card img, .flower-gallery img, .flower-product-gallery img'));
        if (flowerImgs.length > 0) {
            const flowerItems = flowerImgs.map((img) => ({
                src: img.getAttribute('data-full') || img.currentSrc || img.getAttribute('src'),
                alt: img.alt || '',
                caption: img.alt || ''
            }));
            flowerImgs.forEach((img, idx) => {
                img.style.cursor = 'zoom-in';
                img.addEventListener('click', (e) => {
                    e.preventDefault();
                    open(flowerItems, idx);
                });
            });
        }
    }

    function initScrollReveal() {
        const nodes = Array.from(document.querySelectorAll('[data-aos]'));
        if (!nodes.length) return;
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) {
            return;
        }
        const vh = window.innerHeight || 800;
        const targets = nodes.filter((el) => el.getBoundingClientRect().top > vh * 0.94);
        if (!targets.length) return;

        const io = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('wh-reveal-in');
                    io.unobserve(entry.target);
                }
            });
        }, { rootMargin: '0px 0px -36px 0px', threshold: 0.04 });

        targets.forEach((el) => {
            el.classList.add('wh-reveal');
            io.observe(el);
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        bindGalleries();
        initScrollReveal();
    });

    window.WHLightbox = { open, close };
})();
