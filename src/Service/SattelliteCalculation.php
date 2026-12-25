<?php


namespace App\Service;


use App\Entity\PasseDetails;
use App\Entity\PasseDisplay;
use App\Entity\TwoLineElement;
use App\Predict\Predict;
use App\Predict\PredictException;
use App\Predict\PredictQTH;
use App\Predict\PredictSat;
use App\Predict\PredictTime;
use App\Predict\PredictTLE;
use App\Repository\TwoLineElementRepository;
use App\TimezoneMapper;
use DateInterval;
use DateTime;
use JetBrains\PhpStorm\ArrayShape;
use Symfony\Component\DependencyInjection\ParameterBag\ParameterBagInterface;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\RequestStack;

/**
 * Class SattelliteCalculation
 * Calculate data of a sattelite
 * @package App\Service
 */
class SattelliteCalculation
{

    private Request|null $request;
    private ParameterBagInterface $params;
    private TwoLineElementRepository $tleRepository;
    private UpdateTLEService $updateTLEService;

    public function __construct(RequestStack $requestStack, ParameterBagInterface $params, TwoLineElementRepository $tleRepository, UpdateTLEService $updateTLEService)
    {

        $this->request = $requestStack->getCurrentRequest();
        $this->params = $params;
        $this->tleRepository = $tleRepository;
        $this->updateTLEService = $updateTLEService;

    }


    /**
     * Function that return an array, one with all the passes, and one with all the passes sort by date
     * @param float $lat
     * @param float $lon
     * @param int $maxdt
     * @param array|null $tleFile
     * @return array[]
     * @throws PredictException
     */
    #[ArrayShape(['totalPasses' => "array", 'passes' => "array"])] public function getVisiblePasses(float $lat, float $lon, int $maxdt = 15, TwoLineElement $tleFile = null): array
    {

        if (is_null($tleFile)) {
            $tleFile = $this->getIssTle();
        }

        $timeZone = TimezoneMapper::latLngToTimezoneString($lat, $lon);
        date_default_timezone_set($timeZone);
        $predict = new Predict();
        $qth = new PredictQTH();
        $qth->alt = 0;
        $qth->lat = $lat;
        $qth->lon = $lon;


        $tle = new PredictTLE($tleFile->getTitle(), $tleFile->getLine1(), $tleFile->getLine2());

        $sat = new PredictSat($tle);
        $now = PredictTime::get_current_daynum();
        // A point every five seconds: the page counts down to the moment the station appears
        $predict->timeRes = 5;
        $predict->numEntries = 1000;
        // Start a little early, so that a pass already under way is found whole
        $results = $predict->get_passes($sat, $qth, $now - 15 / 1440, $maxdt);
        $filtered = $predict->filterVisiblePasses($results);

        $format = 'H:i:s';
        $fomatExact = 'm/d/y H:i:s';
        if ($this->request->getLocale() === "fr") {
            $formatDate = 'fr';
        } else {
            $formatDate = 'l j F Y';
        }

        $passes = array();
        $totalPasses = array();
        $index = 0;
        foreach ($filtered as $pass) {
            // Over for more than a minute and a half: the home page has finished showing it
            if ($pass->visible_los < $now - 90 / 86400) {
                continue;
            }


            $date = PredictTime::daynum2readable($pass->visible_aos, $timeZone, $formatDate);

            $dateStart = PredictTime::daynum2readable($pass->visible_aos, $timeZone, $format);

            $dateStartExact = PredictTime::daynum2readable($pass->visible_aos, $timeZone, $fomatExact);

            $dateMax = PredictTime::daynum2readable($pass->visible_tca, $timeZone, $format);
            $dateEnd = PredictTime::daynum2readable($pass->visible_los, $timeZone, $format);


            if ($this->request->getLocale() === "fr") {
                $azStartDirection = str_replace('W', 'O', $predict->azDegreesToDirection($pass->visible_aos_az));
                $azMaxDirection = str_replace('W', 'O', $predict->azDegreesToDirection($pass->visible_max_el_az));
                $azEndDirection = str_replace('W', 'O', $predict->azDegreesToDirection($pass->visible_los_az));
            } else {
                $azStartDirection = $predict->azDegreesToDirection($pass->visible_aos_az);
                $azMaxDirection = $predict->azDegreesToDirection($pass->visible_max_el_az);
                $azEndDirection = $predict->azDegreesToDirection($pass->visible_los_az);
            }

            //TODO ADD ELEVATION IN API

            $startEl = $pass->visible_aos_el;
            $maxEl = $pass->max_el;
            $endEl = $pass->visible_los_el;


            $azStartDegres = floor($pass->visible_aos_az);
            $azMaxDegres = floor($pass->visible_max_el_az);
            $azEndDegres = floor($pass->visible_los_az);


            $duration = floor(($pass->visible_los - $pass->visible_aos) * 86400);

            $mag = number_format($pass->max_apparent_magnitude, 1);

            $detailsPasse = $pass->details;
            $coord = array();
            // The line on the map needs fewer points
            foreach ($detailsPasse as $i => $detail) {
                if ($i % 6 === 0 || $i === count($detailsPasse) - 1) {
                    $coord[] = new PasseDetails($detail->lat, $detail->lon);
                }
            }

            // Path across the observer's sky: [azimuth, elevation, visible to the naked eye, unix time]
            $track = array_map(static fn($detail) => [
                round($detail->az, 2),
                round($detail->el, 2),
                $detail->time >= $pass->visible_aos && $detail->time <= $pass->visible_los ? 1 : 0,
                (int) round(PredictTime::daynum2unix($detail->time)),
            ], $detailsPasse);


            $passeDisplay = new PasseDisplay($index, PredictTime::daynum2unix($pass->visible_aos), PredictTime::daynum2unix($pass->visible_tca), PredictTime::daynum2unix($pass->visible_los), $azStartDegres, $azMaxDegres, $azEndDegres, $azStartDirection, $azMaxDirection, $azEndDirection, $startEl, $maxEl, $endEl, $mag, $duration, $detailsPasse, $date, $dateStart, $dateMax, $dateEnd, $timeZone, $dateStartExact);

            if ($duration > 0) {
                $totalPasses[] = [
                    'index' => $index,
                    'day' => $this->relativeDay(PredictTime::daynum2unix($pass->visible_aos), $timeZone),
                    'zone' => $timeZone,
                    'time' => substr($dateStart, 0, 5),
                    'utcStart' => (int) PredictTime::daynum2unix($pass->visible_aos),
                    'utcMax' => (int) PredictTime::daynum2unix($pass->visible_tca),
                    'maxEl' => (int) round($pass->visible_max_el),
                    'track' => $track,
                    'date' => $date,
                    'dateStart' => $dateStart,
                    'dateMax' => $dateMax,
                    'dateEnd' => $dateEnd,
                    'azStartDirection' => $azStartDirection,
                    'azMaxDirection' => $azMaxDirection,
                    'azEndDirection' => $azEndDirection,
                    'azStartDegres' => $azStartDegres,
                    'azMaxDegres' => $azMaxDegres,
                    'azEndDegres' => $azEndDegres,
                    'duration' => $duration,
                    'magnitude' => $mag,
                    'coord' => $coord
                ];

                $passes[$date][] = $passeDisplay;
                $index++;
            }
        }


        return [
            'totalPasses' => $totalPasses,
            'passes' => $passes
        ];
    }


    /**
     * Name the moment of a pass relative to the observer's own calendar day.
     * Returns null when it is further away than tomorrow.
     */
    private function relativeDay(float $timestamp, string $timeZone): ?string
    {
        $zone = new \DateTimeZone($timeZone);
        $date = (new DateTime('@' . (int) $timestamp))->setTimezone($zone);
        $today = new DateTime('today', $zone);
        $evening = (int) $date->format('G') >= 16;

        return match ((int) $today->diff((clone $date)->setTime(0, 0))->format('%r%a')) {
            0 => $evening ? 'tonight' : 'today',
            1 => $evening ? 'tomorrowEvening' : 'tomorrow',
            default => null,
        };
    }

    /**
     * @param float $lat
     * @param float $lon
     * @param TwoLineElement $tleFile
     * @return array
     * @throws PredictException
     */
    public
    function realTime(float $lat, float $lon, TwoLineElement $tleFile = null): array
    {
        if (is_null($tleFile)) {
            $tleFile = $this->getIssTle();
        }

        $latLon = array();
        $qth = new PredictQTH();
        $qth->lat = $lat;
        $qth->lon = $lon;

        $tle = new PredictTLE($tleFile->getTitle(), $tleFile->getLine1(), $tleFile->getLine2()); // Instantiate it
        $sat = new PredictSat($tle); // Load up the satellite data
        $date = new DateTime();
        $interval = new DateInterval('PT10S');
        $intervalHourAndHalf = new DateInterval('PT45M');
        $date->sub($intervalHourAndHalf);
        $predict = new Predict();

        for ($i = 0; $i < 810; $i++) {
            $now = PredictTime::getCurrentDaynumFromUnix($date->format('U')); // get the current time as Julian Date (daynum)
            $predict->predict_calc($sat, $qth, $now);
            $latLon[$i] = [
                'lat' => $sat->ssplat,
                'lon' => $sat->ssplon,
                'alt' => $sat->alt,
                'velo' => $sat->velo
            ];
            $date->add($interval);
        }


        return $latLon;


    }

    /**
     * Get the ISS Tle File
     * @return bool|array
     */
    private function getIssTle(): TwoLineElement
    {
        $tle = $this->tleRepository->findOneBy(['title' => 'ISS (ZARYA)']);
        if (!$tle) {
            $tle = $this->updateTLEService->updateIssTleFile();
        }
        return $tle;
    }


}