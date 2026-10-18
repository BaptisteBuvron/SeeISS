<?php

namespace App\Twig;

use App\Entity\Agency;
use App\Entity\Astronaut;
use App\Entity\Launch;
use App\Entity\SpaceStation;
use Doctrine\ORM\EntityManagerInterface;
use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

class WikiExtension extends AbstractExtension
{
    private EntityManagerInterface $entityManager;

    public function __construct(EntityManagerInterface $entityManager)
    {
        $this->entityManager = $entityManager;
    }

    public function getFunctions(): array
    {
        return [
            new TwigFunction('get_wiki_spacestations', [$this, 'getSpaceStations']),
            new TwigFunction('get_wiki_agencies', [$this, 'getAgencies']),
            new TwigFunction('get_wiki_astronauts', [$this, 'getAstronauts']),
            new TwigFunction('get_wiki_launches', [$this, 'getLaunches']),
            new TwigFunction('get_french_astronauts', [$this, 'getFrenchAstronauts']),
        ];
    }

    public function getSpaceStations(): array
    {
        return $this->entityManager->getRepository(SpaceStation::class)->findBy([], ['name' => 'ASC']);
    }

    public function getAgencies(): array
    {
        return $this->entityManager->getRepository(Agency::class)->findBy([], ['name' => 'ASC']);
    }

    public function getAstronauts(): array
    {
        return $this->entityManager->getRepository(Astronaut::class)->findBy([], ['name' => 'ASC']);
    }

    public function getLaunches(): array
    {
        return $this->entityManager->getRepository(Launch::class)->findBy([], ['windowStart' => 'DESC']);
    }

    public function getFrenchAstronauts(): array
    {
        $allFrench = $this->entityManager->getRepository(Astronaut::class)
            ->createQueryBuilder('a')
            ->leftJoin('a.spaceStation', 's')
            ->addSelect('s')
            ->where('LOWER(a.nationality) LIKE :nat')
            ->setParameter('nat', '%french%')
            ->orderBy('a.id', 'ASC')
            ->getQuery()
            ->getResult();

        $inIss = [];
        $returned = [];
        $planned = [];
        $veterans = [];

        foreach ($allFrench as $astro) {
            // Is currently assigned to / aboard the ISS
            if ($astro->getSpaceStation() !== null && $astro->getSpaceStation()->getIdApi() == 4) {
                $inIss[] = $astro;
            } elseif ($astro->getIdApi() == 747) {
                // Sophie Adenot – recently returned from the ISS
                $returned[] = $astro;
            } elseif ($astro->getStatus() === 'In-Training' || $astro->getIdApi() == 919) {
                // Planned / In-training (e.g. Arnaud Prost)
                $planned[] = $astro;
            } else {
                // Veterans / other active astronauts (e.g. Thomas Pesquet)
                $veterans[] = $astro;
            }
        }

        return [
            'in_iss' => $inIss,
            'returned' => $returned,
            'planned' => $planned,
            'veterans' => $veterans,
            'all' => $allFrench,
        ];
    }
}
