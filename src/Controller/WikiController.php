<?php


namespace App\Controller;


use App\Entity\Agency;
use App\Entity\Astronaut;
use App\Entity\Launch;
use App\Entity\SpaceStation;
use Cocur\Slugify\Slugify;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\RedirectResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;

class WikiController extends AbstractController
{
    #[Route('/explore', name: 'explore')]
    public function explore(): Response
    {
        return $this->render('wiki/explore.html.twig');
    }

    #[Route('/spacestation/{idApi}', name: 'spacestation')]
    public function spaceStation(SpaceStation $spaceStation): Response
    {
        return $this->render('wiki/spacestation.html.twig',[
            'spaceStation' => $spaceStation
        ]);
    }

    #[Route('/agency/{nameSlug}/{idApi}', name: 'agency')]
    public function agency(Agency $agency, $nameSlug): RedirectResponse|Response
    {

        $slugify = new Slugify();
        if ($slugify->slugify($agency->getName()) !== $nameSlug){
            return $this->redirectToRoute('agency', ['nameSlug' => $slugify->slugify($agency->getName()), 'idApi' => $agency->getIdApi()]);
        }
        return $this->render('wiki/agency.html.twig',[
            'agency' => $agency        ]);
    }


    #[Route('/launch/{slug}/{idApi}', name: 'launch')]
    public function launch(Launch $launch): Response
    {
        return $this->render('wiki/launch.html.twig', [
            'launch' => $launch
        ]);
    }

    #[Route('/astronaut/{nameAstro}/{idApi}', name: 'astronaut')]
    public function astronaut(Astronaut $astronaut, $nameAstro): RedirectResponse|Response
    {
        $slugify = new Slugify();
        if ($slugify->slugify($astronaut->getName()) !== $nameAstro){
            return $this->redirectToRoute('astronaut', ['nameAstro' => $slugify->slugify($astronaut->getName()), 'idApi' => $astronaut->getIdApi()]);
        }
        return $this->render('wiki/astronaut.html.twig', [
            'astronaut' => $astronaut
        ]);
    }
}