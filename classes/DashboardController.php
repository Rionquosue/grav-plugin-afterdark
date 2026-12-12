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
    /** Chart time frames the widget offers, in days. */
    private const RANGES = [7, 14, 30, 90];

    /**
     * GET /afterdark/dashboard?days=7|14|30|90: the DB-IP Lite database and the last check,
     * and per day the visitors who switched After Dark on and the site's page views
     * (30 days when none is given).
     */
    public function status(ServerRequestInterface $request): ResponseInterface
    {
        $this->requirePermission($request, 'api.system.read');

        $days = (int) ($request->getQueryParams()['days'] ?? 30);
        if (!in_array($days, self::RANGES, true)) {
            $days = 30;
        }

        return ApiResponse::create($this->payload($days));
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

    private function payload(int $days): array
    {
        $year = Activations::daily(365);

        // Page views per day from the API plugin's popularity store (the Page Views widget's data),
        // set beside the After Dark visitors for the combined chart.
        $views = (new \Grav\Plugin\Api\Popularity\PopularityStore())->getDaily(365);
        foreach ($year as $i => $row) {
            $year[$i]['views'] = (int) ($views[$row['date']] ?? 0);
        }
        $sum = static function (array $rows): int {
            return array_sum(array_column($rows, 'visitors'));
        };

        return [
            'geo' => $this->geo(),
            'activations' => [
                'days' => $days,
                'chart' => array_slice($year, -$days),
                'summary' => [
                    'today' => $year[364]['visitors'],
                    'week' => $sum(array_slice($year, -7)),
                    'month' => $sum(array_slice($year, -30)),
                    'year' => $sum($year),
                ],
            ],
        ];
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
