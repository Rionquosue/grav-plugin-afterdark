<?php
namespace Grav\Plugin;

use Composer\Autoload\ClassLoader;
use Grav\Common\Page\Interfaces\PageInterface;
use Grav\Common\Page\Pages;
use Grav\Common\Plugin;
use Grav\Common\Uri;
use Grav\Plugin\Afterdark\Activations;
use Grav\Plugin\Afterdark\DashboardController;
use Grav\Plugin\Afterdark\GeoIp;
use Grav\Framework\Psr7\Response;
use RocketTheme\Toolbox\Event\Event;

class AfterdarkPlugin extends Plugin
{
    /** @var bool Whether the current request carries a valid After Dark cookie. */
    protected $verified = false;

    /** @var bool Whether the visitor already confirmed their age in this browser session. */
    protected $confirmed = false;

    /** @var bool Whether the requested URL belongs to a page flagged `afterdark: true`. */
    protected $gatedRoute = false;

    /** @var bool|null Whether the visitor is in a blocked location; looked up only when needed. */
    protected $blocked = null;

    public static function getSubscribedEvents(): array
    {
        return [
            'onPluginsInitialized' => ['onPluginsInitialized', 0],
            'onTwigTemplatePaths'  => ['onTwigTemplatePaths', 0],
            'onSchedulerInitialized' => ['onSchedulerInitialized', 0],
            'onApiRegisterRoutes' => ['onApiRegisterRoutes', 0],
            'onApiDashboardWidgets' => ['onApiDashboardWidgets', 0],
        ];
    }

    public function autoload(): ClassLoader
    {
        return require __DIR__ . '/vendor/autoload.php';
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
        $this->confirmed = $this->verified || $this->isCookieValid($cookies[$cookie_name . '_confirmed'] ?? null);

        // A visitor who switched After Dark on and is now in a blocked location loses it.
        if ($this->verified && $this->isBlockedLocation()) {
            $this->verified = false;
        }

        $this->enable([
            // Runs before other listeners so gated pages are unpublished before anything resolves the current page.
            'onPagesInitialized'  => ['onPagesInitialized', 1000],
            'onTwigSiteVariables' => ['onTwigSiteVariables', 0],
        ]);
    }

    /**
     * Endpoint called by the toggle bar: a POST with `afterdark=show|hide` sets or clears the cookie,
     * and `afterdark=check` reports whether the visitor's location is blocked.
     *
     * Only the exact request the switch sends is accepted: a form body (multipart or URL-encoded) holding
     * the one field `afterdark` with one of those three values, no files, no query string, from the same
     * site. A request that names `afterdark` in any other way is refused (400); one that doesn't name it
     * at all is left to the rest of the site.
     */
    protected function handleToggleRequest()
    {
        $request = $this->grav['request'];
        if ($request->getMethod() !== 'POST') {
            return;
        }

        $body = $request->getParsedBody();
        if (!is_array($body) || !array_key_exists('afterdark', $body)) {
            return;
        }

        $value = $body['afterdark'];
        $type = strtolower(trim(explode(';', $request->getHeaderLine('Content-Type'))[0]));
        $site = $request->getHeaderLine('Sec-Fetch-Site');
        if (count($body) !== 1
            || !in_array($value, ['show', 'hide', 'check'], true)
            || !in_array($type, ['multipart/form-data', 'application/x-www-form-urlencoded'], true)
            || $request->getUploadedFiles()
            || $request->getUri()->getQuery() !== ''
            || ($site !== '' && $site !== 'same-origin')) {
            $this->sendJson(400, ['error' => 'invalid request']);
        }

        $blocked = $value !== 'hide' && $this->isBlockedLocation();
        if ($value === 'check') {
            $this->sendJson(200, ['blocked' => $blocked]);
        }
        if ($blocked) {
            $value = 'hide';
        }

        $cookie_name = $this->config->get('plugins.afterdark.cookie_name', 'afterdark_shown');
        $show        = $value === 'show';

        // Session cookies (no expiry) that hold the time they were set; see isCookieValid().
        $options = [
            'path'     => '/',
            'secure'   => $this->grav['uri']->scheme(true) === 'https',
            'httponly' => true,
            'samesite' => 'Strict',
        ];
        setcookie($cookie_name, $show ? (string) time() : '', ['expires' => $show ? 0 : time() - 3600] + $options);

        // Records the age confirmation for the rest of the browser session; switching off keeps it.
        // The first confirmation in a session counts the visitor for the dashboard widget.
        if ($show && !$this->isCookieValid($this->grav['request']->getCookieParams()[$cookie_name . '_confirmed'] ?? null)) {
            setcookie($cookie_name . '_confirmed', (string) time(), ['expires' => 0] + $options);
            try {
                Activations::record();
            } catch (\Throwable $e) {
                $this->grav['log']->error('afterdark: could not count the visitor: ' . $e->getMessage());
            }
        }

        $this->sendJson($blocked ? 403 : 200, ['verified' => $show, 'blocked' => $blocked]);
    }

    protected function sendJson(int $status, array $data)
    {
        $this->grav->close(new Response(
            $status,
            ['Content-Type' => 'application/json', 'Cache-Control' => 'no-store'],
            json_encode($data)
        ));
    }

    /**
     * Blocked locations from the settings: country ISO codes (`GB`) or `country/state or province` (`US/Texas`).
     *
     * @return string[]
     */
    protected function blockedLocations(): array
    {
        if (!$this->config->get('plugins.afterdark.geo_enabled', false)) {
            return [];
        }

        $list = $this->config->get('plugins.afterdark.geo_blocked', []);
        if (is_string($list)) {
            $list = explode(',', $list);
        }

        return array_values(array_filter(array_map('trim', (array) $list), 'strlen'));
    }

    /**
     * Looks the visitor up in the DB-IP Lite database, once per request.
     * Without a usable database no location is blocked, and After Dark works on the visitor's word alone.
     */
    protected function isBlockedLocation(): bool
    {
        if ($this->blocked === null) {
            $blocked = $this->blockedLocations();
            try {
                $this->blocked = $blocked && GeoIp::isBlocked(Uri::ip(), $blocked);
            } catch (\Throwable $e) {
                $this->grav['log']->error('afterdark: location lookup failed, no location is blocked: ' . $e->getMessage());
                $this->blocked = false;
            }
        }

        return $this->blocked;
    }

    /**
     * Keeps the DB-IP Lite database up to date while blocked locations are set.
     */
    public function onSchedulerInitialized(Event $event)
    {
        $at = trim((string) $this->config->get('plugins.afterdark.geo_update_schedule', ''));
        if ($at === '' || !$this->blockedLocations()) {
            return;
        }

        $job = $event['scheduler']->addFunction(GeoIp::class . '::update', [], 'afterdark-geoip');
        $job->at($at);
        $job->output('log://afterdark-geoip.out');
        $job->backlink('/plugins/afterdark');
    }

    /**
     * API routes behind the Admin2 dashboard widget (classes/DashboardController.php).
     */
    public function onApiRegisterRoutes(Event $event): void
    {
        $routes = $event['routes'];
        $routes->get('/afterdark/dashboard', [DashboardController::class, 'status']);
        $routes->post('/afterdark/geoip/check', [DashboardController::class, 'check']);
    }

    /**
     * Admin2 dashboard widgets, both drawn by admin-next/widgets/afterdark.js:
     * After Dark (the DB-IP Lite database, its last check and Check now, and the visitors who switched
     * After Dark on per day), and Page Views + After Dark (the Page Views chart with those visitors added).
     */
    public function onApiDashboardWidgets(Event $event): void
    {
        $widgets = $event['widgets'];
        $widgets[] = [
            'id' => 'afterdark.status',
            'plugin' => 'afterdark',
            'label' => 'After Dark',
            'icon' => 'Moon',
            'sizes' => ['sm', 'md', 'lg', 'xl'],
            'defaultSize' => 'md',
            'authorize' => 'api.system.read',
            'scriptUrl' => '/gpm/plugins/afterdark/widget-script',
            'priority' => 20,
        ];
        $widgets[] = [
            'id' => 'afterdark.views',
            'plugin' => 'afterdark',
            'label' => 'Page Views + After Dark',
            'icon' => 'TrendingUp',
            'sizes' => ['md', 'lg', 'xl'],
            'defaultSize' => 'lg',
            'authorize' => 'api.system.read',
            'scriptUrl' => '/gpm/plugins/afterdark/widget-script',
            'priority' => 19,
        ];
        $event['widgets'] = $widgets;
    }

    /**
     * The cookie lasts for the browser session, and is honoured for at most `max_lifetime`
     * seconds after it was set, so a restored or long-running session still ends.
     */
    protected function isCookieValid($value): bool
    {
        // A Unix time in seconds: digits only, and no longer than a real one.
        if (!is_string($value) || strlen($value) > 12 || !ctype_digit($value)) {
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

    /** The toggle's colours (Toggle Colours settings) and the CSS variable each sets. */
    private const COLORS = [
        'label' => ['--afterdark-label', '#FEE78A'],
        'label_on' => ['--afterdark-label-on', '#EAB308'],
        'track' => ['--afterdark-track', '#D9BF9738'],
        'track_on' => ['--afterdark-track-on', '#EAB308'],
        'knob' => ['--afterdark-knob', '#D9BF97'],
        'glow' => ['--afterdark-glow', '#EAB30873'],
        'focus' => ['--afterdark-focus', '#EAB308'],
    ];

    public function onTwigSiteVariables()
    {
        if ($this->config->get('plugins.afterdark.built_in_css')) {
            $this->grav['assets']
                ->add('plugin://afterdark/assets/afterdark.css');
        }
        $this->grav['assets']->addInlineCss($this->colorsCss());

        $this->grav['twig']->twig_vars['afterdark_shown'] = $this->verified;
        $this->grav['twig']->twig_vars['afterdark_confirmed'] = $this->confirmed;
        $this->grav['twig']->twig_vars['afterdark_gated'] = $this->gatedRoute;
        $this->grav['twig']->twig_vars['afterdark_geo'] = (bool) $this->blockedLocations();
    }

    /**
     * The Toggle Colours as CSS variables on :root. A colour left empty, or not a plain CSS colour
     * (hex, rgb()/hsl() and the like, or a name), uses its default.
     */
    private function colorsCss(): string
    {
        $colors = (array) $this->config->get('plugins.afterdark.colors', []);
        $declarations = [];
        foreach (self::COLORS as $key => [$variable, $default]) {
            $value = trim((string) ($colors[$key] ?? ''));
            if ($value === '' || !preg_match('/^[#a-zA-Z0-9(),.%\s\/-]+$/', $value)) {
                $value = $default;
            }
            $declarations[] = "{$variable}: {$value};";
        }

        return ':root { ' . implode(' ', $declarations) . ' }';
    }
}
