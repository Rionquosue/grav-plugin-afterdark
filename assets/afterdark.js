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

    // Opens a dialog. The page stops scrolling behind it (see afterdark.css); if the page has a
    // scrollbar, its space is kept so the page doesn't shift sideways, and given back on close.
    function openDialog(dialog) {
        var root = document.documentElement;
        if (window.innerWidth - root.clientWidth > 0 && !root.style.scrollbarGutter) {
            root.style.scrollbarGutter = 'stable';
            dialog.addEventListener('close', function () {
                root.style.scrollbarGutter = '';
            }, { once: true });
        }
        dialog.showModal();
    }

    function showBlocked(bar) {
        var dialog = document.querySelector('[data-afterdark-blocked]');
        restore(bar);
        if (dialog) {
            openDialog(dialog);
        }
    }

    function post(value, signal) {
        var body = new FormData();
        body.append('afterdark', value);
        // The page's own address without its query string: the endpoint takes no other input.
        return fetch(window.location.pathname, {
            method: 'POST',
            body: body,
            credentials: 'same-origin',
            cache: 'no-store',
            signal: signal
        });
    }

    // With blocked locations set, asks the server first; a blocked visitor gets only the blocked frame.
    function checkLocation(bar, input) {
        restore(bar);
        bar.setAttribute('aria-busy', 'true');
        post('check').then(function (response) {
            if (!response.ok) {
                throw new Error('After Dark location check failed: ' + response.status);
            }
            return response.json();
        }).then(function (result) {
            if (result.blocked) {
                showBlocked(bar);
            } else {
                confirmAge(bar, input);
            }
        }).catch(function (error) {
            console.error(error);
        }).finally(function () {
            bar.removeAttribute('aria-busy');
        });
    }

    // Switching on asks for age confirmation first; nothing is requested until the visitor selects Yes.
    // A visitor who confirmed earlier in this browser session is not asked again.
    function confirmAge(bar, input) {
        if (bar.getAttribute('data-afterdark-confirmed') === 'true') {
            input.checked = true;
            apply(bar, input);
            return;
        }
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
        openDialog(dialog);
    }

    // A click anywhere on the track switches to the other state. Without this, the half of the
    // track that is already selected (where the knob sits) ignores the click.
    document.addEventListener('click', function (event) {
        var track = event.target instanceof Element ? event.target.closest('.afterdark-toggle__track') : null;
        var bar = track ? track.closest(BAR) : null;
        if (!bar) {
            return;
        }
        event.preventDefault();
        var shown = bar.querySelector('input[name="afterdark"]:checked');
        var next = bar.querySelector('input[name="afterdark"][value="' + (shown && shown.value === 'show' ? 'hide' : 'show') + '"]');
        if (!next) {
            return;
        }
        next.checked = true;
        next.focus({ preventScroll: true });
        next.dispatchEvent(new Event('change', { bubbles: true }));
    });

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
            if (bar.getAttribute('data-afterdark-geo') === 'true') {
                checkLocation(bar, input);
            } else {
                confirmAge(bar, input);
            }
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

        post(input.value, controller.signal).then(function (response) {
            if (response.status === 403) {
                var blocked = new Error('After Dark is not available in this location');
                blocked.name = 'AfterdarkBlocked';
                throw blocked;
            }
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
            if (error.name === 'AfterdarkBlocked') {
                showBlocked(bar);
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
