(function () {
    'use strict';

    if (window.ageVerificationBound) {
        return;
    }
    window.ageVerificationBound = true;

    var BAR = '[data-age-verification-bar]';
    var REGION = 'data-age-verification-region';
    var pending = null;

    function restore(bar) {
        var value = bar.getAttribute('data-age-verified') === 'true' ? 'show' : 'hide';
        var input = bar.querySelector('input[name="age_verification"][value="' + value + '"]');
        if (input) {
            input.checked = true;
        }
    }

    function swap(bar, doc) {
        // On a gated page's own URL the whole page switches between the page and a 404.
        if (bar.getAttribute('data-age-verification-gated') === 'true') {
            document.title = doc.title;
            document.body.replaceWith(document.adoptNode(doc.body));
            return;
        }

        document.querySelectorAll('[' + REGION + ']').forEach(function (region) {
            var name = region.getAttribute(REGION);
            var next = doc.querySelector('[' + REGION + '="' + CSS.escape(name) + '"]');
            if (next) {
                region.replaceWith(document.adoptNode(next));
            } else {
                region.remove();
            }
        });

        var nextBar = doc.querySelector(BAR);
        if (nextBar) {
            bar.replaceWith(document.adoptNode(nextBar));
        }
    }

    document.addEventListener('change', function (event) {
        var input = event.target;
        if (!(input instanceof HTMLInputElement) || input.name !== 'age_verification') {
            return;
        }
        var bar = input.closest(BAR);
        if (!bar) {
            return;
        }

        if (pending) {
            pending.abort();
        }
        var controller = new AbortController();
        pending = controller;
        bar.setAttribute('aria-busy', 'true');

        var body = new FormData();
        body.append('age_verification', input.value);

        fetch(window.location.href, {
            method: 'POST',
            body: body,
            credentials: 'same-origin',
            cache: 'no-store',
            signal: controller.signal
        }).then(function (response) {
            if (!response.ok) {
                throw new Error('Age verification request failed: ' + response.status);
            }
            return fetch(window.location.href, {
                credentials: 'same-origin',
                cache: 'no-store',
                signal: controller.signal
            });
        }).then(function (response) {
            return response.text();
        }).then(function (html) {
            swap(bar, new DOMParser().parseFromString(html, 'text/html'));
        }).catch(function (error) {
            if (error.name === 'AbortError') {
                return;
            }
            restore(bar);
            console.error(error);
        }).finally(function () {
            if (pending === controller) {
                pending = null;
                bar.removeAttribute('aria-busy');
            }
        });
    });
})();
