<?php

namespace App\Controller;

use App\Service\SattelliteCalculation;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Routing\Generator\UrlGeneratorInterface;
use Symfony\Contracts\Translation\TranslatorInterface;

/**
 * A pass as a calendar event that rings ten minutes before (iCalendar, RFC 5545)
 */
class ReminderController extends AbstractController
{
    #[Route('/pass.ics', name: 'pass_calendar', methods: ['GET'])]
    public function calendar(Request $request, SattelliteCalculation $calculation, TranslatorInterface $translator): Response
    {
        $query = $request->query->all();
        foreach (['lat', 'lon', 'start'] as $name) {
            if (!is_numeric($query[$name] ?? null)) {
                throw $this->createNotFoundException();
            }
        }
        $city = is_string($query['city'] ?? null) ? mb_substr($query['city'], 0, 80) : '';
        if ($city === '' || abs($query['lat']) > 90 || abs($query['lon']) > 180) {
            throw $this->createNotFoundException();
        }

        // Fresh orbital data may have moved the pass a little since the page was opened
        $passes = array_filter(
            $calculation->getVisiblePasses((float) $query['lat'], (float) $query['lon'])['totalPasses'],
            static fn(array $pass) => abs($pass['utcStart'] - $query['start']) <= 300
        );
        $pass = reset($passes);
        if (!$pass) {
            throw $this->createNotFoundException();
        }

        $url = $this->generateUrl('home', ['city' => $city, 'lat' => $query['lat'], 'lon' => $query['lon']], UrlGeneratorInterface::ABSOLUTE_URL);
        $direction = $translator->trans('dir.' . str_replace('O', 'W', $pass['azStartDirection']));
        $summary = $translator->trans('remind.event', ['%city%' => $city]);
        $lines = [
            'BEGIN:VCALENDAR',
            'VERSION:2.0',
            'PRODID:-//SeeISS//Passes//EN',
            'CALSCALE:GREGORIAN',
            'METHOD:PUBLISH',
            'BEGIN:VEVENT',
            'UID:iss-' . $pass['utcStart'] . '-' . substr(sha1($query['lat'] . ',' . $query['lon']), 0, 12) . '@seeiss.com',
            'DTSTAMP:' . gmdate('Ymd\THis\Z'),
            'DTSTART:' . gmdate('Ymd\THis\Z', $pass['utcStart']),
            'DTEND:' . gmdate('Ymd\THis\Z', $pass['utcStart'] + (int) $pass['duration']),
            'SUMMARY:' . $this->escape($summary),
            'DESCRIPTION:' . $this->escape($translator->trans('remind.details', ['%direction%' => $direction, '%height%' => $pass['maxEl']]) . "\n" . $url),
            'URL:' . $url,
            'BEGIN:VALARM',
            'ACTION:DISPLAY',
            'DESCRIPTION:' . $this->escape($summary),
            'TRIGGER:-PT10M',
            'END:VALARM',
            'END:VEVENT',
            'END:VCALENDAR',
        ];

        return new Response(implode("\r\n", array_map($this->fold(...), $lines)) . "\r\n", 200, [
            'Content-Type' => 'text/calendar; charset=utf-8',
            'Content-Disposition' => 'inline; filename="iss.ics"',
            'X-Robots-Tag' => 'noindex',
        ]);
    }

    private function escape(string $text): string
    {
        $text = preg_replace('/[^\P{C}\n]/u', '', str_replace("\r", '', $text));

        return str_replace(['\\', ';', ',', "\n"], ['\\\\', '\\;', '\\,', '\\n'], $text);
    }

    /** Lines are limited to 75 bytes; the rest continues after a space. */
    private function fold(string $line): string
    {
        $parts = [];
        while (strlen($line) > 73) {
            $part = mb_strcut($line, 0, 73);
            $parts[] = $part;
            $line = substr($line, strlen($part));
        }
        $parts[] = $line;

        return implode("\r\n ", $parts);
    }
}
