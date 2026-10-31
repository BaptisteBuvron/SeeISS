<?php

namespace App\Command;

use App\Service\UpdateDatabaseService;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

class ImportAstronautCommand extends Command
{
    protected static $defaultName = 'db:astronaut:import';
    private UpdateDatabaseService $updateService;

    public function __construct(UpdateDatabaseService $updateService)
    {
        parent::__construct();
        $this->updateService = $updateService;
    }

    protected function configure(): void
    {
        $this
            ->setDescription('Import an astronaut by Launch Library API ID or import French astronauts')
            ->addArgument('id', InputArgument::OPTIONAL, 'Astronaut API ID (e.g. 919 for Arnaud Prost, 1 for Thomas Pesquet). If omitted, imports notable French astronauts.')
            ->addOption('history', null, InputOption::VALUE_NONE, 'Import past missions (launches) of French astronauts already in database')
            ->addOption('all-french', null, InputOption::VALUE_NONE, 'With --history: import every French astronaut known by Launch Library');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $id = $input->getArgument('id');

        if ($input->getOption('history') || $input->getOption('all-french')) {
            $output->writeln('Importing past missions of French astronauts...');
            $this->updateService->importFrenchAstronautsHistory((bool)$input->getOption('all-french'));
            $output->writeln('<info>Missions history imported!</info>');
            return Command::SUCCESS;
        }

        if ($id) {
            $output->writeln(sprintf('Importing astronaut ID %d from Launch Library API...', $id));
            $astronaut = $this->updateService->importAstronautById((int)$id);
            if ($astronaut) {
                $output->writeln(sprintf('<info>Successfully imported/updated: %s (API ID: %d)</info>', $astronaut->getName(), $astronaut->getIdApi()));
            } else {
                $output->writeln(sprintf('<error>Failed to import astronaut ID %d</error>', $id));
                return Command::FAILURE;
            }
        } else {
            $output->writeln('Importing French astronauts (Arnaud Prost, Thomas Pesquet, Sophie Adenot)...');
            $this->updateService->importFrenchAstronauts();
            $output->writeln('<info>Successfully checked and imported French astronauts!</info>');
        }

        return Command::SUCCESS;
    }
}
