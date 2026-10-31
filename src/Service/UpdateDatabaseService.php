<?php

namespace App\Service;

use App\Entity\Agency;
use App\Entity\Astronaut;
use App\Entity\Docking;
use App\Entity\Launch;
use App\Entity\Launcher;
use App\Entity\SpaceCraft;
use App\Entity\SpaceCraftConfig;
use App\Entity\SpaceStation;
use App\Entity\Video;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Contracts\HttpClient\Exception\ClientExceptionInterface;
use Symfony\Contracts\HttpClient\Exception\DecodingExceptionInterface;
use Symfony\Contracts\HttpClient\Exception\RedirectionExceptionInterface;
use Symfony\Contracts\HttpClient\Exception\ServerExceptionInterface;
use Symfony\Contracts\HttpClient\Exception\TransportExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;

class UpdateDatabaseService
{

    /**
     * @var HttpClientInterface
     */
    private $client;
    /**
     * @var EntityManager
     */
    private $manager;

    /**
     * @var SpaceStation
     */
    private $spaceStation;

    public function __construct(HttpClientInterface $client, EntityManagerInterface $manager)
    {
        $this->client = $client;
        $this->manager = $manager;
    }

    public function updateDatabaseISS()
    {
        $this->log("Starting ISS Database Update...");
        $data = $this->requestTo('https://ll.thespacedevs.com/2.2.0/spacestation/4/?format=json');

        $this->log("Processing main SpaceStation data...");
        $this->setSpaceStation($data);

        //Astronauts
        if (isset($data["active_expeditions"]) && count($data["active_expeditions"]) > 0) {
            foreach ($data["active_expeditions"] as $expedition) {
                $this->log(sprintf("Processing crew for expedition: %s", $expedition["name"] ?? 'Active Expedition'));
                $this->setAstronauts($expedition["crew"]);
            }
        }
        $this->importFrenchAstronauts();
        $this->log("ISS Database Update Completed.");
    }

    public function setAstronauts(array $astronauts)
    {
        foreach ($astronauts as $astronaut) {
            $this->setAstronaut($astronaut["astronaut"]);
        }
    }

    public function setAstronaut($astronautData,string $role = null): Astronaut
    {


        $astronautRepository = $this->manager->getRepository(Astronaut::class);
        $astronaut = $astronautRepository->findOneBy(array('idApi' => $astronautData["id"]));
        $agency = $this->setAgency($astronautData["agency"]);
        if (is_null($astronaut)) {
            $this->log(sprintf("Adding new Astronaut to database: %s (API ID: %d)", $astronautData["name"], $astronautData["id"]));
            if (!isset($astronautData["bio"])) {
                $astronautData = $this->requestTo($astronautData["url"]);
            }
            $astronaut = new Astronaut();
            $astronaut->setIdApi($astronautData["id"])
                ->setUrl($astronautData["url"])
                ->setName($astronautData["name"])
                ->setStatus($astronautData["status"]["name"] ?? 'Active');
            if (empty($astronautData["date_of_death"])) {
                $astronaut->setDateOfDeath(null);
            } else {
                $astronaut->setDateOfDeath(new \DateTime($astronautData["date_of_death"]));
            }
            $birthDate = !empty($astronautData["date_of_birth"]) ? new \DateTime($astronautData["date_of_birth"]) : new \DateTime('1970-01-01');
            $astronaut->setDateOfBirth($birthDate)
                ->setNationality($astronautData["nationality"] ?? 'French')
                ->setTwitter($astronautData["twitter"] ?? null)
                ->setInstagram($astronautData["instagram"] ?? null)
                ->setBio($astronautData["bio"] ?? '')
                ->setProfileImg($astronautData["profile_image"] ?? null)
                ->setProfileImageThumbnail($astronautData["profile_image_thumbnail"] ?? null)
                ->setWiki($astronautData["wiki"] ?? null);
        } else {
            $this->log(sprintf("Astronaut already exists in database: %s (API ID: %d)", $astronaut->getName(), $astronaut->getIdApi()));
        }
		if (!is_null($role)){
			$astronaut->setRole($role);
		}
        $astronaut->setAgency($agency);
        $this->manager->persist($astronaut);
        $this->manager->flush();
        return $astronaut;
    }

    public function importAstronautById(int $apiId, ?string $role = null): ?Astronaut
    {
        $this->log(sprintf("Importing Astronaut API ID %d...", $apiId));
        $url = sprintf("https://ll.thespacedevs.com/2.2.0/astronaut/%d/?format=json", $apiId);
        $data = $this->requestTo($url);
        if ($data && isset($data["id"])) {
            $astronaut = $this->setAstronaut($data, $role);
            $this->importAstronautFlights($astronaut, $data);
            return $astronaut;
        }
        $this->log(sprintf("Failed to retrieve data for astronaut ID %d", $apiId));
        return null;
    }

    public function importFrenchAstronauts(): void
    {
        $this->log("Checking/Importing French astronauts from API...");
        // Arnaud Prost (919) - Réserve ESA 2022 / Haven-1 Crew-1 (2027)
        $this->importAstronautById(919, "Astronaute de réserve ESA • Haven-1 (2027)");
        // Thomas Pesquet (1) - Vétéran ISS (Exp. 50/51 & 65/66)
        $this->importAstronautById(1, "Commandant ISS • Vétéran ESA");
        // Sophie Adenot (747) - Mission Epsilon 2026
        $this->importAstronautById(747, "Mission Epsilon (2026)");
    }

    /**
     * Import every past mission (flights) of an astronaut and link him to the launch crew.
     * Flights come from the "flights" list of the Launch Library astronaut detail.
     *
     * @return int number of launches linked to the astronaut
     */
    public function importAstronautFlights(Astronaut $astronaut, array $astronautData): int
    {
        $linked = 0;
        foreach ($astronautData["flights"] ?? [] as $flight) {
            try {
                $launch = $this->setLaunch($flight);
                if (!$launch->getLaunchCrew()->contains($astronaut)) {
                    $launch->addLaunchCrew($astronaut);
                    $this->manager->persist($launch);
                    $this->manager->flush();
                }
                $linked++;
            } catch (\Throwable $e) {
                $this->log(sprintf("Could not import flight %s for %s: %s", $flight["name"] ?? $flight["id"] ?? '?', $astronaut->getName(), $e->getMessage()));
            }
        }
        $this->log(sprintf("%s: %d mission(s) linked.", $astronaut->getName(), $linked));
        return $linked;
    }

    /**
     * Import (or refresh) past missions of French astronauts.
     * By default only the French astronauts already in database are refreshed.
     * With $allFrench, every French astronaut known by Launch Library is imported.
     */
    public function importFrenchAstronautsHistory(bool $allFrench = false): void
    {
        $ids = [];
        if ($allFrench) {
            $url = "https://ll.thespacedevs.com/2.2.0/astronaut/?nationality=French&limit=100&format=json";
            while ($url) {
                $page = $this->requestTo($url);
                foreach ($page["results"] ?? [] as $result) {
                    $ids[] = (int)$result["id"];
                }
                $url = $page["next"] ?? null;
            }
        } else {
            $astronauts = $this->manager->getRepository(Astronaut::class)
                ->createQueryBuilder('a')
                ->where('LOWER(a.nationality) LIKE :nat')
                ->setParameter('nat', '%french%')
                ->getQuery()
                ->getResult();
            foreach ($astronauts as $astronaut) {
                $ids[] = $astronaut->getIdApi();
            }
        }
        foreach (array_unique($ids) as $id) {
            $this->importAstronautById($id);
        }
    }

    public function setSpaceStation(array $spaceStationData)
    {
        $spaceStationRepo = $this->manager->getRepository(SpaceStation::class);
        $spaceStation = $spaceStationRepo->findOneBy(array('idApi' => $spaceStationData["id"]));
        if (is_null($spaceStation)) {
            $this->log(sprintf("Adding new SpaceStation to database: %s (API ID: %d)", $spaceStationData["name"], $spaceStationData["id"]));
            $spaceStation = new SpaceStation();
            $spaceStation->setIdApi($spaceStationData["id"])
                ->setName($spaceStationData["name"])
                ->setUrl($spaceStationData["url"])
                ->setStatus($spaceStationData["status"]["name"])
                ->setType($spaceStationData["type"]["name"])
                ->setFounded(new \DateTime($spaceStationData["founded"]))
                ->setHeight($spaceStationData["height"])
                ->setWidth($spaceStationData["width"])
                ->setMass($spaceStationData["mass"])
                ->setVolume($spaceStationData["volume"])
                ->setDescription($spaceStationData["description"])
                ->setOrbit($spaceStationData["orbit"])
                ->setOnboardCrew($spaceStationData["onboard_crew"])
                ->setImageUrl($spaceStationData["image_url"]);
        } else {
            $this->log(sprintf("SpaceStation already exists in database: %s (API ID: %d)", $spaceStation->getName(), $spaceStation->getIdApi()));
        }
		$this->spaceStation = $spaceStation;
		

        foreach ($spaceStationData["owners"] as $agency) {
            $this->log(sprintf("Linking owner agency ID %d to SpaceStation", $agency["id"]));
            $spaceStation->addOwner($this->setAgency($agency));
        }
		
		$this->manager->persist($spaceStation);
        $this->manager->flush();


        /*$dockInISS = array();
        foreach ($spaceStationData["docking_location"] as $dock){
            $this->setDock($dock);
            if (!is_null($dock["docked"])){
                $dockInISS[] = $dock["docked"]["id"];
            }
        }

        foreach ($spaceStation->getDockingLocation() as $docking){
            if (!in_array($docking->getIdApi(), $dockInISS)){
                $spaceStation->removeDockingLocation($docking);
            }
        }*/

        //TODO CHange this method

        //Delete all the docking location :
        $this->log("Resetting docking locations on SpaceStation for fresh sync...");
        foreach ($spaceStation->getDockingLocation() as $docking){
                $spaceStation->removeDockingLocation($docking);
        }
        $this->manager->persist($spaceStation);
        $this->manager->flush();

        //Set all the docking location
        foreach ($spaceStationData["docking_location"] as $dock){
            $this->log(sprintf("Processing docking port: %s", $dock["name"]));
            $this->setDock($dock);
        }

        $astronautInISS = array();
        foreach ($spaceStationData["active_expeditions"] as $expedition){
            foreach ($expedition["crew"] as $crew){
                $this->log(sprintf("Syncing crew member: %s (Role: %s)", $crew["astronaut"]["name"], $crew["role"]["role"]));
                $spaceStation->addCrew($this->setAstronaut($crew["astronaut"], $crew["role"]["role"]));
                $astronautInISS[] = $crew["astronaut"]['id'];
            }
        }

        //Remove Astronaut not in the ISS.
        foreach ($spaceStation->getCrew() as $astronaut){
            if (!in_array($astronaut->getIdApi(), $astronautInISS, true)){
                $this->log(sprintf("Removing inactive crew member from SpaceStation: %s (API ID: %d)", $astronaut->getName(), $astronaut->getIdApi()));
                $spaceStation->removeCrew($astronaut);
            }
        }

        $this->manager->persist($spaceStation);
        $this->manager->flush();

    }

    public function setAgency(array $agencyData): Agency
    {
        $agencyRepo = $this->manager->getRepository(Agency::class);
        $agency = $agencyRepo->findOneBy(array('idApi' => $agencyData["id"]));
        if (is_null($agency)) {
            $this->log(sprintf("Adding new Agency to database: %s (API ID: %d)", $agencyData["name"] ?? 'Unknown Agency', $agencyData["id"]));
            $agencyData = $this->requestTo($agencyData["url"]);
            $agency = new Agency();
            $agency->setUrl($agencyData["url"])
                ->setIdApi($agencyData["id"])
                ->setName($agencyData["name"])
                ->setType($agencyData["type"])
                ->setCountryCode($agencyData["country_code"])
                ->setAbbrev($agencyData["abbrev"])
                ->setDescription($agencyData["description"])
                ->setAdministrator($agencyData["administrator"])
                ->setFoundingYear($agencyData["founding_year"])
                ->setInfoUrl($agencyData["info_url"])
                ->setWikiUrl($agencyData["wiki_url"])
                ->setLogoUrl($agencyData["logo_url"])
                ->setImageUrl($agencyData["image_url"]);
            $this->manager->persist($agency);
            $this->manager->flush();
        }
        return $agency;


    }

    /**
     * @throws \Exception
     */
    public function setDock(array $dock): void
    {
        if (!is_null($dock["docked"])) {
            $dockingObject = $this->manager->getRepository(Docking::class)->findOneBy(array('idApi' => $dock["docked"]["id"]));
            if (is_null($dockingObject)) {
                $this->log(sprintf("Adding new Docking to database: %s (API ID: %d)", $dock["name"], $dock["docked"]["id"]));
                $dockingObject = new Docking();
            }
            $dockingObject->setIdApi($dock["docked"]["id"])
                ->setName($dock["name"]);
            $dock = $dock["docked"];
            $dockingObject->setDocking(new \DateTime($dock["docking"]))
                            ->setUrl($dock["url"]);
            $dockingObject->setSpaceCraft($this->setSpaceCraft($dock["flight_vehicle"]))
                ->setSpaceStation($this->spaceStation);
            $this->manager->persist($dockingObject);
            $this->manager->flush();
        }

    }

    public function setSpaceCraft(array $flightVehicule)
    {
        $spaceCraftData = $flightVehicule["spacecraft"];
        $spaceCraftRepo = $this->manager->getRepository(SpaceCraft::class);
        $spaceCraft = $spaceCraftRepo->findOneBy(array('idApi' => $spaceCraftData['id']));
        if (is_null($spaceCraft)) {
            $this->log(sprintf("Adding new SpaceCraft to database: %s (API ID: %d)", $spaceCraftData["name"], $spaceCraftData["id"]));
            $spaceCraft = new SpaceCraft();
            $spaceCraft->setIdApi($spaceCraftData['id'])
                ->setUrl($spaceCraftData["url"])
                ->setName($spaceCraftData["name"])
                ->setStatus($spaceCraftData["status"]["name"])
                ->setDescription($spaceCraftData["description"])
                ->setSpaceCraftConfig($this->setSpaceCraftConfig($spaceCraftData["spacecraft_config"]))
                ->setLaunch($this->setLaunch($flightVehicule["launch"]));
        }
        return $spaceCraft;
    }

    /**
     * @throws \Exception
     */
    public function setLaunch(array $launchData): Launch
    {
        $launchRepo = $this->manager->getRepository(Launch::class);
        $launch = $launchRepo->findOneBy(array('idApi' => $launchData['id']));
        if (!is_null($launch) && is_null($launch->getMissionName()) && is_null($launch->getMissionDescription())) {
            // Launch imported before mission/payload support: backfill once
            $this->fillLaunchPayload($launch, $this->requestTo($launchData["url"]));
            $this->manager->persist($launch);
            $this->manager->flush();
        }
        if (is_null($launch)){
            $this->log(sprintf("Adding new Launch to database: %s (API ID: %s)", $launchData["name"] ?? 'Unknown Launch', $launchData["id"]));
            $launchData = $this->requestTo($launchData["url"]);
            $launch = new Launch();
            $launch->setIdApi($launchData["id"])
                ->setName($launchData["name"])
                ->setUrl($launchData["url"])
                ->setSlug($launchData["slug"])
                ->setStatus($launchData["status"]["name"])
                ->setWindowStart(new \DateTime($launchData["window_start"] ?? $launchData["net"]))
                ->setWindowEnd(new \DateTime($launchData["window_end"] ?? $launchData["net"]))
                ->setLaunchServiceProvider($this->setAgency($launchData["launch_service_provider"]))
                ->setLauncher($this->setLauncher($launchData["rocket"]["configuration"]))
                ->setImage($launchData["image"] ?? null)
                ->setInfographic($launchData["infographic"] ?? null);
            if (count($launchData["vidURLs"] ?? []) > 0){
                $launch->setVideo($this->setVideo($launchData["vidURLs"][0]));
            }
            foreach ($launchData["rocket"]["spacecraft_stage"]["launch_crew"] ?? [] as $crew){
                $launch->addLaunchCrew($this->setAstronaut($crew["astronaut"]));
            }
            $this->fillLaunchPayload($launch, $launchData);
            $this->manager->persist($launch);
            $this->manager->flush();
        }
        return $launch;
    }

    /**
     * Fill the payload of a launch: mission (name/description) and, when the API
     * knows it, the spacecraft carried by the launch.
     */
    private function fillLaunchPayload(Launch $launch, array $launchData): void
    {
        $mission = $launchData["mission"] ?? null;
        $launch->setMissionName($mission["name"] ?? '')
            ->setMissionDescription($mission["description"] ?? '');

        $spaceCraftData = $launchData["rocket"]["spacecraft_stage"]["spacecraft"] ?? null;
        if (empty($spaceCraftData["id"]) || !is_null($launch->getSpaceCraft())) {
            return;
        }
        try {
            $spaceCraft = $this->manager->getRepository(SpaceCraft::class)->findOneBy(array('idApi' => $spaceCraftData['id']));
            if (is_null($spaceCraft)) {
                $this->log(sprintf("Adding new SpaceCraft to database: %s (API ID: %d)", $spaceCraftData["name"], $spaceCraftData["id"]));
                $spaceCraft = new SpaceCraft();
                $spaceCraft->setIdApi($spaceCraftData['id'])
                    ->setUrl($spaceCraftData["url"])
                    ->setName($spaceCraftData["name"])
                    ->setStatus($spaceCraftData["status"]["name"] ?? 'Unknown')
                    ->setDescription($spaceCraftData["description"] ?? '')
                    ->setSpaceCraftConfig($this->setSpaceCraftConfig($spaceCraftData["spacecraft_config"]));
            } elseif (!is_null($spaceCraft->getLaunch()) && $spaceCraft->getLaunch() !== $launch) {
                // A spacecraft can only be bound to one launch (one-to-one): reused vehicles keep their first launch
                return;
            }
            $launch->setSpaceCraft($spaceCraft);
        } catch (\Throwable $e) {
            $this->log(sprintf("Could not import spacecraft for launch %s: %s", $launch->getName(), $e->getMessage()));
        }
    }

    public function setVideo(array $videoData):Video
    {
        $videoRepo = $this->manager->getRepository(Video::class);
        $video = $videoRepo->findOneBy(array('url' => $videoData['url']));
        if (is_null($video)){
            $this->log(sprintf("Adding new Video to database: %s", $videoData["title"] ?? 'Untitled Video'));
            $video = new Video();
            $video->setUrl($videoData["url"])
                ->setFeatureImage($videoData["feature_image"])
                ->setDescription($videoData["description"])
                ->setTitle($videoData["title"]);
            $this->manager->persist($video);
            $this->manager->flush();
        }
        return $video;
    }

    public function setLauncher(array $launcherData):Launcher
    {
        $launcherRepo = $this->manager->getRepository(Launcher::class);
        $launcher = $launcherRepo->findOneBy(array('idApi' => $launcherData['id']));
        if (is_null($launcher)){
            $this->log(sprintf("Adding new Launcher configuration to database: %s (API ID: %d)", $launcherData["name"], $launcherData["id"]));
            //$launcherData = $this->requestTo($launcherData["url"]);
            $launcher = new Launcher();
            $launcher->setIdApi($launcherData["id"])
                    ->setUrl($launcherData["url"])
                    ->setName($launcherData["name"])
                    ->setDescription($launcherData["description"])
                    ->setFamily($launcherData["family"])
                    ->setFullName($launcherData["full_name"])
                    ->setManufacturer($this->setAgency($launcherData["manufacturer"]))
                    ->setMinStage($launcherData["min_stage"])
                    ->setMaxStage($launcherData["max_stage"])
                    ->setLength($launcherData["length"])
                    ->setDiameter($launcherData["diameter"])
                    ->setImageUrl($launcherData["image_url"])
                    ->setInfoUrl($launcherData["info_url"])
                    ->setWikiUrl($launcherData["wiki_url"])
                    ->setTotalLaunchCount($launcherData["total_launch_count"])
                    ->setConsecutiveSuccessfulLaunches($launcherData["consecutive_successful_launches"])
                    ->setFailedLaunch($launcherData["failed_launches"])
                    ->setSuccessfulLaunches($launcherData["successful_launches"]);
            $this->manager->persist($launcher);
            $this->manager->flush();
        }
        return $launcher;
    }

    public function setSpaceCraftConfig(array $spaceCraftConfigData): SpaceCraftConfig
    {
        $spaceCraftConfigRepo = $this->manager->getRepository(SpaceCraftConfig::class);
        $spaceCraftConfig = $spaceCraftConfigRepo->findOneBy(array('idApi' => $spaceCraftConfigData['id']));
        if (is_null($spaceCraftConfig)) {
            $this->log(sprintf("Adding new SpaceCraftConfig to database: %s (API ID: %d)", $spaceCraftConfigData["name"], $spaceCraftConfigData["id"]));
            $spaceCraftConfig = new SpaceCraftConfig();
            $spaceCraftConfig->setIdApi($spaceCraftConfigData["id"])
                ->setUrl($spaceCraftConfigData["url"])
                ->setName($spaceCraftConfigData["name"])
                ->setAgency($this->setAgency($spaceCraftConfigData["agency"]))
                ->setCapability($spaceCraftConfigData["capability"])
                ->setHistory($spaceCraftConfigData["history"])
                ->setDetails($spaceCraftConfigData["details"])
                ->setHeight($spaceCraftConfigData["height"])
                ->setDiameter($spaceCraftConfigData["diameter"])
                ->setCrewCapacity($spaceCraftConfigData["crew_capacity"])
                ->setPalLoadCapacity($spaceCraftConfigData["payload_capacity"])
                ->setImageUrl($spaceCraftConfigData["image_url"])
                ->setWikiLink($spaceCraftConfigData["wiki_link"])
                ->setInfoLink($spaceCraftConfigData["info_link"]);
            $this->manager->persist($spaceCraftConfig);
            $this->manager->flush();
        }
        return $spaceCraftConfig;

    }

    /**
     * @throws TransportExceptionInterface
     * @throws ServerExceptionInterface
     * @throws RedirectionExceptionInterface
     * @throws DecodingExceptionInterface
     * @throws ClientExceptionInterface
     */
    public function requestTo(string $url): array
    {
        $this->log(sprintf("Fetching API Endpoint: %s", $url));
        $request = $this->client->request('GET', $url);
        if ($request->getStatusCode() === 429) {
            $this->log(sprintf("Rate limit reached (429) on %s. Pausing database update execution for 900 seconds (15 minutes)...", $url));
            ini_set('max_execution_time', 920);
            sleep(900);
            $this->log(sprintf("Pause finished. Retrying request to %s...", $url));
            return $this->requestTo($url);
        }
        return $request->toArray();
    }

    private function log(string $message): void
    {
        echo sprintf("[%s] %s\n", (new \DateTime())->format('Y-m-d H:i:s'), $message);
    }
}