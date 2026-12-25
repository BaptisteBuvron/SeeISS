<?php

namespace App\Controller;

use App\Predict\PredictException;
use App\Service\GetLocationService;
use App\Service\SattelliteCalculation;
use App\TimezoneMapper;
use Mpdf\Mpdf;
use Mpdf\MpdfException;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\RequestStack;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Contracts\HttpClient\Exception\TransportExceptionInterface;

class HomeController extends AbstractController
{
    /**
     * @var SattelliteCalculation
     */
    private SattelliteCalculation $sattelliteCalculation;

    /**
     * @var GetLocationService
     */
    private GetLocationService $locationService;

    /**
     * HomeController constructor.
     */
    public function __construct(SattelliteCalculation $sattelliteCalculation, GetLocationService $locationService)
    {

        $this->sattelliteCalculation = $sattelliteCalculation;
        $this->locationService = $locationService;
    }


    #[Route('/', name: 'home')]
    public function index(RequestStack $requestStack): Response
    {


        $location = $this->locationService->getLatLonCity();
        $lat = $location->getLatitude();
        $lon = $location->getLongitude();
        $cityName = $location->getAddress();
        $totalPasses = [];
        $info = [
            'lat' => $lat,
            'lon' => $lon,
            'city' => $cityName
        ];
        if (!is_null($lat) && !is_null($lon)){
            $res = $this->sattelliteCalculation->getVisiblePasses($lat, $lon);
            $totalPasses = $res['totalPasses'];
        }

        // Until the visitor gives a place, the service answers with Paris as an example
        $request = $requestStack->getCurrentRequest();
        $located = $request->getSession()->has('location');

        return $this->render('home/index.html.twig', [
            'passes' => $totalPasses,
            'info' => $info,
            'located' => $located,
            'notFound' => !$located && $request->query->has('city')
        ]);
    }

    /** The visual shown around a pass, with a clock that can be moved. Development only. */
    #[Route('/test/passage', name: 'passage_test', env: 'dev')]
    public function passageTest(): Response
    {
        $location = $this->locationService->getLatLonCity();
        $res = $this->sattelliteCalculation->getVisiblePasses($location->getLatitude(), $location->getLongitude());

        return $this->render('home/passage_test.html.twig', [
            'passes' => $res['totalPasses'],
            'info' => ['lat' => $location->getLatitude(), 'lon' => $location->getLongitude(), 'city' => $location->getAddress()],
            'located' => true,
            'notFound' => false
        ]);
    }

    #[Route('/live', name: 'live')]
    public function live(): Response
    {
        $location = $this->locationService->getLatLonCity();
        $lat = $location->getLatitude();
        $lon = $location->getLongitude();

        // Only once per day
        $timeZone = TimezoneMapper::latLngToTimezoneString($lat, $lon);
        date_default_timezone_set($timeZone);


        $latLonArray = $this->sattelliteCalculation->realTime($lat, $lon);

/*
        $kph = $sat->velo * 60 * 60;


        $zone = new \DateTimezone($timeZone);
        $date = new \DateTime();
        $date->setTimezone($zone);
        $date->setTimestamp(PredictTime::daynum2unix(PredictTime::get_current_daynum()));
        $time = $date->format('m-d-Y g:i:s a T');

        echo "ISS Current Position: \n\n";
        echo "    Latitude:  " . $sat->ssplat . "\n";
        echo "    Longitude: " . $sat->ssplon . "\n";
        echo "    Altitude:  " . number_format($sat->alt * Predict::km2mi, 2) . ' miles up' . "\n";
        echo "    Velocity:  " . $kph. " kph\n";
        echo "    Date/Time: " . $time . "\n";*/


        return $this->render('home/live.html.twig',['latLon' => $latLonArray]);
    }

    #[Route('/privacy', name: 'privacy')]
    public function privacy(): Response
    {
        return $this->render('home/privacy.html.twig');
    }
}
