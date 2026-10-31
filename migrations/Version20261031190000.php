<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261031190000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Add mission name and description (payload) to launch';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE launch ADD mission_name VARCHAR(255) DEFAULT NULL, ADD mission_description LONGTEXT DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE launch DROP mission_name, DROP mission_description');
    }
}
