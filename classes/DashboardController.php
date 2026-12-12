<?php

declare(strict_types=1);

namespace Grav\Plugin\Afterdark;

use Grav\Plugin\Api\Controllers\AbstractApiController;
use Grav\Plugin\Api\Response\ApiResponse;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

/**
 * API routes behind the Admin2 After Dark dashboard widget. Loaded only through the API
 * plugin's onApiRegisterRoutes event, so the site runs without the API plugin.
 */
final class DashboardController extends AbstractApiController
{
    /**
     * GET /afterdark/dashboard: the DB-IP Lite database and its last check, and, for the charts,
     * the visitors who switched After Dark on and the site's page views (the Page Views widget's
     * data) for each of the last 365 days and 24 months. The widgets pick their time frame from these.
     */
    public function status(ServerRequestInterface $request): ResponseInterface
    {
        $this->requirePermission($request, 'api.system.read');

        return ApiResponse::create(['geo' => $this->geo()] + $this->series());
    }

    /**
     * POST /afterdark/geoip/check: checks DB-IP for a newer database now, the same check the
     * scheduler job runs, and downloads it if one is out.
     */
    public function check(ServerRequestInterface $request): ResponseInterface
    {
        $this->requirePermission($request, 'api.system.write');

        try {
            $message = GeoIp::update();
        } catch (\Throwable $e) {
            $this->grav['log']->error('afterdark: DB-IP Lite check failed: ' . $e->getMessage());
            $message = null;
        }

        return ApiResponse::create(['message' => $message, 'geo' => $this->geo()]);
    }

    /**
     * Rows shaped like the Page Views chart's (`key`, `date` label as PopularityRange makes it, `views`),
     * plus `visitors`, oldest first: 365 days and 24 months, so the widgets can compare a time frame
     * with the one before it as the Page Views widget does.
     */
    private function series(): array
    {
        $store = new \Grav\Plugin\Api\Popularity\PopularityStore();
        $views = $store->getDaily(365);
        $monthlyViews = $store->getMonthly(24);

        $daily = [];
        $months = [];
        foreach (Activations::daily(730) as $i => $row) {
            $month = substr($row['date'], 0, 7);
            $months[$month] = ($months[$month] ?? 0) + $row['visitors'];
            if ($i >= 365) {
                $daily[] = [
                    'key' => $row['date'],
                    'date' => date('M j', (int) strtotime($row['date'])),
                    'views' => (int) ($views[$row['date']] ?? 0),
                    'visitors' => $row['visitors'],
                ];
            }
        }

        $monthly = [];
        for ($i = 23; $i >= 0; $i--) {
            $at = (int) strtotime(date('Y-m-01') . " -{$i} months");
            $month = date('Y-m', $at);
            $monthly[] = [
                'key' => $month,
                'date' => date('M Y', $at),
                'views' => (int) ($monthlyViews[$month] ?? 0),
                'visitors' => (int) ($months[$month] ?? 0),
            ];
        }

        return ['daily' => $daily, 'monthly' => $monthly];
    }

    private function geo(): array
    {
        $config = $this->grav['config'];
        $blocked = $config->get('plugins.afterdark.geo_blocked', []);
        if (is_string($blocked)) {
            $blocked = explode(',', $blocked);
        }

        return GeoIp::status() + [
            'enabled' => (bool) $config->get('plugins.afterdark.geo_enabled', false),
            'locations' => count(array_filter(array_map('trim', (array) $blocked), 'strlen')),
            'schedule' => trim((string) $config->get('plugins.afterdark.geo_update_schedule', '')),
        ];
    }
}
