<?php
namespace Grav\Plugin;

use Grav\Common\Page\Interfaces\PageInterface;
use Grav\Common\Page\Pages;
use Grav\Common\Plugin;
use Grav\Framework\Psr7\Response;
use RocketTheme\Toolbox\Event\Event;

class AfterdarkPlugin extends Plugin
{
    /** @var bool Whether the current request carries a valid After Dark cookie. */
    protected $verified = false;

    /** @var bool Whether the requested URL belongs to a page flagged `afterdark: true`. */
    protected $gatedRoute = false;

    public static function getSubscribedEvents(): array
    {
        return [
            'onPluginsInitialized' => ['onPluginsInitialized', 0],
            'onTwigTemplatePaths'  => ['onTwigTemplatePaths', 0],
        ];
    }

    public function onPluginsInitialized()
    {
        if ($this->isAdmin()) {
            return;
        }

        $this->handleToggleRequest();

        $cookie_name = $this->config->get('plugins.afterdark.cookie_name', 'afterdark_shown');
        $cookies = $this->grav['request']->getCookieParams();
        $this->verified = $this->isCookieValid($cookies[$cookie_name] ?? null);

        $this->enable([
            // Runs before other listeners so gated pages are unpublished before anything resolves the current page.
            'onPagesInitialized'  => ['onPagesInitialized', 1000],
            'onTwigSiteVariables' => ['onTwigSiteVariables', 0],
        ]);
    }

    /**
     * Endpoint called by the toggle bar: a POST with `afterdark=show|hide` sets or clears the cookie.
     */
    protected function handleToggleRequest()
    {
        $request = $this->grav['request'];
        if ($request->getMethod() !== 'POST') {
            return;
        }

        $body = $request->getParsedBody();
        $value = is_array($body) && isset($body['afterdark']) ? $body['afterdark'] : null;
        if ($value !== 'show' && $value !== 'hide') {
            return;
        }

        $cookie_name = $this->config->get('plugins.afterdark.cookie_name', 'afterdark_shown');
        $show        = $value === 'show';

        // A session cookie (no expiry) that holds the time it was set; see isCookieValid().
        setcookie($cookie_name, $show ? (string) time() : '', [
            'expires'  => $show ? 0 : time() - 3600,
            'path'     => '/',
            'secure'   => $this->grav['uri']->scheme(true) === 'https',
            'httponly' => true,
            'samesite' => 'Strict',
        ]);

        $this->grav->close(new Response(
            200,
            ['Content-Type' => 'application/json', 'Cache-Control' => 'no-store'],
            json_encode(['verified' => $show])
        ));
    }

    /**
     * The cookie lasts for the browser session, and is honoured for at most `max_lifetime`
     * seconds after it was set, so a restored or long-running session still ends.
     */
    protected function isCookieValid($value): bool
    {
        if (!is_string($value) || !ctype_digit($value)) {
            return false;
        }

        $max_lifetime = (int) $this->config->get('plugins.afterdark.max_lifetime', 57600);
        $age = time() - (int) $value;

        return $age >= 0 && $age <= $max_lifetime;
    }

    public function onPagesInitialized(Event $event)
    {
        /** @var Pages $pages */
        $pages = $event['pages'];
        $gated = $this->getGatedPaths($pages);

        $current = $pages->dispatch($this->grav['uri']->path() ?: '/', true);
        $this->gatedRoute = $current instanceof PageInterface && in_array($current->path(), $gated, true);

        if ($this->verified) {
            return;
        }

        // Unpublished pages are left out of collections and menus, and their URLs return 404.
        foreach ($gated as $path) {
            $page = $pages->get($path);
            if ($page) {
                $page->published(false);
            }
        }
    }

    /**
     * Filesystem paths of every page whose frontmatter has `afterdark: true`,
     * cached for as long as Grav's own pages cache is valid.
     */
    protected function getGatedPaths(Pages $pages): array
    {
        $cache = $this->grav['cache'];
        $pages_cache_id = $pages->getPagesCacheId();
        $cache_id = $pages_cache_id ? 'afterdark-' . $pages_cache_id : null;

        if ($cache_id) {
            $cached = $cache->fetch($cache_id);
            if (is_array($cached)) {
                return $cached;
            }
        }

        $gated = [];
        foreach ($pages->instances() as $path => $page) {
            if ($page && $page->value('header.afterdark') === true) {
                $gated[] = (string) $path;
            }
        }

        if ($cache_id) {
            $cache->save($cache_id, $gated);
        }

        return $gated;
    }

    public function onTwigTemplatePaths()
    {
        // Add the plugin's templates directory to Twig's path
        $this->grav['twig']->twig_paths[] = __DIR__ . '/templates';
    }

    public function onTwigSiteVariables()
    {
        if ($this->config->get('plugins.afterdark.built_in_css')) {
            $this->grav['assets']
                ->add('plugin://afterdark/assets/afterdark.css');
        }

        $this->grav['twig']->twig_vars['afterdark_shown'] = $this->verified;
        $this->grav['twig']->twig_vars['afterdark_gated'] = $this->gatedRoute;
    }
}
