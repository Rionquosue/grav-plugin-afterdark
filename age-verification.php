<?php
namespace Grav\Plugin;

use Grav\Common\Page\Interfaces\PageInterface;
use Grav\Common\Page\Pages;
use Grav\Common\Plugin;
use Grav\Framework\Psr7\Response;
use RocketTheme\Toolbox\Event\Event;

class AgeVerificationPlugin extends Plugin
{
    /** @var bool Whether the current request carries the verification cookie. */
    protected $verified = false;

    /** @var bool Whether the requested URL belongs to a page flagged `age_verification: true`. */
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

        $cookie_name = $this->config->get('plugins.age-verification.cookie_name', 'age_verified');
        $cookies = $this->grav['request']->getCookieParams();
        $this->verified = isset($cookies[$cookie_name]) && $cookies[$cookie_name] === 'true';

        $this->enable([
            // Runs before other listeners so gated pages are unpublished before anything resolves the current page.
            'onPagesInitialized'  => ['onPagesInitialized', 1000],
            'onTwigSiteVariables' => ['onTwigSiteVariables', 0],
            'onOutputGenerated'   => ['onOutputGenerated', 0],
        ]);
    }

    /**
     * Endpoint called by the toggle bar: a POST with `age_verification=show|hide` sets or clears the cookie.
     */
    protected function handleToggleRequest()
    {
        $request = $this->grav['request'];
        if ($request->getMethod() !== 'POST') {
            return;
        }

        $body = $request->getParsedBody();
        $value = is_array($body) && isset($body['age_verification']) ? $body['age_verification'] : null;
        if ($value !== 'show' && $value !== 'hide') {
            return;
        }

        $cookie_name     = $this->config->get('plugins.age-verification.cookie_name', 'age_verified');
        $cookie_duration = (int) $this->config->get('plugins.age-verification.cookie_duration', 2592000);
        $show            = $value === 'show';

        setcookie($cookie_name, $show ? 'true' : '', [
            'expires'  => $show ? time() + $cookie_duration : time() - 3600,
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
     * Filesystem paths of every page whose frontmatter has `age_verification: true`,
     * cached for as long as Grav's own pages cache is valid.
     */
    protected function getGatedPaths(Pages $pages): array
    {
        $cache = $this->grav['cache'];
        $pages_cache_id = $pages->getPagesCacheId();
        $cache_id = $pages_cache_id ? 'age-verification-' . $pages_cache_id : null;

        if ($cache_id) {
            $cached = $cache->fetch($cache_id);
            if (is_array($cached)) {
                return $cached;
            }
        }

        $gated = [];
        foreach ($pages->instances() as $path => $page) {
            if ($page && $page->value('header.age_verification') === true) {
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
        if ($this->config->get('plugins.age-verification.built_in_css')) {
            $this->grav['assets']
                ->add('plugin://age-verification/assets/age-verification.css');
        }

        $this->grav['twig']->twig_vars['age_verified'] = $this->verified;
    }

    /**
     * Injects the toggle bar directly after the opening `<body>` tag of HTML pages.
     */
    public function onOutputGenerated(Event $event)
    {
        $page = $event['page'];
        if (!$page instanceof PageInterface || $page->templateFormat() !== 'html') {
            return;
        }

        $output = $this->grav->output;
        if (!is_string($output) || !preg_match('/<body\b[^>]*>/i', $output, $match, PREG_OFFSET_CAPTURE)) {
            return;
        }

        $bar = $this->grav['twig']->processTemplate('partials/age-verification-bar.html.twig', [
            'age_verified'           => $this->verified,
            'age_verification_gated' => $this->gatedRoute,
        ]);

        $insert_at = $match[0][1] + strlen($match[0][0]);
        $this->grav->output = substr($output, 0, $insert_at) . $bar . substr($output, $insert_at);
    }
}
