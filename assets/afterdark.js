(function () {
    'use strict';

    if (window.afterdarkBound) {
        return;
    }
    window.afterdarkBound = true;

    var BAR = '[data-afterdark-toggle]';
    var REGION = 'data-afterdark-region';
    var pending = null;

    function restore(bar) {
        var value = bar.getAttribute('data-afterdark-shown') === 'true' ? 'show' : 'hide';
        var input = bar.querySelector('input[name="afterdark"][value="' + value + '"]');
        if (input) {
            input.checked = true;
        }
    }

    function swap(bar, doc) {
        // On a gated page's own URL the whole page switches between the page and a 404.
        if (bar.getAttribute('data-afterdark-gated') === 'true') {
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

    // Switching on asks for age confirmation first; nothing is requested until the visitor selects Yes.
    function confirmAge(bar, input) {
        var dialog = document.querySelector('[data-afterdark-confirm]');
        restore(bar);
        if (!dialog) {
            console.error('After Dark: the age confirmation frame is missing; update partials/afterdark-toggle.html.twig.');
            return;
        }
        dialog.returnValue = '';
        dialog.addEventListener('close', function () {
            if (dialog.returnValue === 'yes') {
                input.checked = true;
                apply(bar, input);
            }
        }, { once: true });
        dialog.showModal();
    }

    document.addEventListener('change', function (event) {
        var input = event.target;
        if (!(input instanceof HTMLInputElement) || input.name !== 'afterdark') {
            return;
        }
        var bar = input.closest(BAR);
        if (!bar) {
            return;
        }

        if (input.value === 'show' && bar.getAttribute('data-afterdark-shown') !== 'true') {
            confirmAge(bar, input);
            return;
        }
        apply(bar, input);
    });

    function apply(bar, input) {
        if (pending) {
            pending.abort();
        }
        var controller = new AbortController();
        pending = controller;
        bar.setAttribute('aria-busy', 'true');

        var body = new FormData();
        body.append('afterdark', input.value);

        fetch(window.location.href, {
            method: 'POST',
            body: body,
            credentials: 'same-origin',
            cache: 'no-store',
            signal: controller.signal
        }).then(function (response) {
            if (!response.ok) {
                throw new Error('After Dark request failed: ' + response.status);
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
            // Lets the theme re-initialise scripts on the swapped-in markup.
            document.dispatchEvent(new CustomEvent('afterdark:change', { detail: { shown: input.value === 'show' } }));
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
    }
})();
