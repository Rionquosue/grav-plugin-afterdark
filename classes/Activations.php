<?php
namespace Grav\Plugin\Afterdark;

use Grav\Common\Filesystem\Folder;
use Grav\Common\Grav;

/**
 * Counts the visitors who switch After Dark on, per day.
 *
 * A visitor is counted the first time they confirm their age in a browser session (when the
 * `_confirmed` cookie is set), so switching off and on again doesn't count twice. Nothing about
 * the visitor is stored: the file holds one number per day, keyed by the site's local date.
 */
final class Activations
{
    private const FILE = 'afterdark/activations.json';

    /** Days kept in the file; older days are dropped when a new one is counted. */
    private const KEEP_DAYS = 400;

    /** Adds one visitor to today's count. */
    public static function record(): void
    {
        $path = self::path();
        Folder::create(dirname($path));

        $handle = fopen($path, 'c+');
        if ($handle === false) {
            return;
        }

        try {
            flock($handle, LOCK_EX);
            $days = json_decode((string) stream_get_contents($handle), true);
            $days = is_array($days) ? $days : [];

            $today = date('Y-m-d');
            $days[$today] = (int) ($days[$today] ?? 0) + 1;

            $oldest = date('Y-m-d', strtotime('-' . self::KEEP_DAYS . ' days'));
            $days = array_filter($days, static function ($key) use ($oldest) {
                return is_string($key) && strcmp($key, $oldest) >= 0;
            }, ARRAY_FILTER_USE_KEY);
            ksort($days);

            ftruncate($handle, 0);
            rewind($handle);
            fwrite($handle, (string) json_encode($days));
            fflush($handle);
        } finally {
            flock($handle, LOCK_UN);
            fclose($handle);
        }
    }

    /**
     * The last `$count` days, oldest first, each with its date and number of visitors.
     *
     * @return array<int, array{date: string, visitors: int}>
     */
    public static function daily(int $count): array
    {
        $path = self::path();
        $days = is_file($path) ? json_decode((string) file_get_contents($path), true) : [];
        $days = is_array($days) ? $days : [];

        $out = [];
        for ($i = $count - 1; $i >= 0; $i--) {
            $date = date('Y-m-d', strtotime("-{$i} days"));
            $out[] = ['date' => $date, 'visitors' => (int) ($days[$date] ?? 0)];
        }

        return $out;
    }

    private static function path(): string
    {
        return Grav::instance()['locator']->findResource('user-data://', true, true) . '/' . self::FILE;
    }
}
