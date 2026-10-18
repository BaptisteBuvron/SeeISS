# SeeISS
[![Build result](https://github.com/BaptisteBuvron/SeeISS/actions/workflows/build.yml/badge.svg)](https://github.com/BaptisteBuvron/SeeISS/actions/workflows/build.yml)
![Symfony](https://img.shields.io/badge/symfony-%23000000.svg?style=for-the-badge&logo=symfony&logoColor=white)
![PHP](https://img.shields.io/badge/php-%23777BB4.svg?style=for-the-badge&logo=php&logoColor=white)
![TailwindCSS](https://img.shields.io/badge/tailwindcss-%2338B2AC.svg?style=for-the-badge&logo=tailwind-css&logoColor=white)

Site internet de suivi et de prédiction des passages visibles de la Station Spatiale Internationale (ISS) à l'œil nu depuis n'importe quelle position géographique.

---

## 🚀 Fonctionnalités

- **Prédictions précises des passages visibles** : Horaires de début/fin, élévation maximale, azimut, magnitude lumineuse et compte à rebours en temps réel.
- **Suivi en direct (Live Tracker)** : Carte interactive temps réel avec tracé orbital passé (45 min) et futur (90 min), vidéo HD en direct depuis l'ISS et télémétrie orbitale (vitesse, altitude, coordonnées).
- **Export d'agenda** : Ajout en 1 clic à Google Agenda ou téléchargement de fichier `.ics` (Apple Calendar, Outlook, mobile).
- **Wiki Spatial** : Fiches détaillées des stations spatiales, agences, astronautes actifs/vétérans et lancements récents (alimenté par l'API Launch Library).
- **Mode Sombre / Clair** : Thème automatique selon les préférences système avec bascule manuelle persistante.

---

## 🛠️ Prérequis

Avant de commencer, assurez-vous d'avoir installé sur votre machine :

- **PHP 8.2 ou supérieur** (avec extensions : `pdo_mysql`, `intl`, `mbstring`, `curl`, `json`)
- **Composer** (v2+)
- **Node.js** (v18+) et **npm**
- **Docker** ou **Podman** (avec plugin compose) pour la base de données MySQL

---

## 💻 Développement local (Guide pas à pas)

### 1. Cloner le projet et installer les dépendances

```bash
git clone https://github.com/BaptisteBuvron/SeeISS.git
cd SeeISS

# Dépendances PHP
composer install

# Dépendances frontend (Webpack Encore & Tailwind v4)
npm install
```

### 2. Configuration des variables d'environnement

Copiez ou créez un fichier `.env.local` pour surcharger les variables locales si nécessaire :

```bash
# Exemple de configuration dans .env ou .env.local
APP_ENV=dev
APP_SECRET=changer_ce_secret_en_local
DATABASE_URL="mysql://db_user:db_password@127.0.0.1:3306/db_name?serverVersion=5.7"
```

### 3. Lancer la base de données (Docker ou Podman)

Le projet fournit un fichier `compose.yaml` prêt à l'emploi pour exécuter la base de données MySQL :

```bash
# Avec Docker :
docker compose up -d db

# Ou avec Podman (rootless) :
podman compose up -d db
```

> **Note Podman** : Si vous utilisez Podman en mode rootless, assurez-vous que le socket est actif :
> `systemctl --user start podman.socket`

### 4. Initialiser la base de données et exécuter les migrations

```bash
# Création de la base si inexistante
php bin/console doctrine:database:create --if-not-exists

# Exécution des migrations Doctrine
php bin/console doctrine:migrations:migrate --no-interaction
```

### 5. Alimenter les données (TLE & Données spatiales)

Pour que l'application puisse calculer les passages et afficher les stations et astronautes :

```bash
# 1. Télécharger les derniers TLE (Two-Line Elements) de l'ISS
php bin/console tle:iss:update

# 2. Importer les stations, agences et données depuis l'API
php bin/console db:update

# 3. Importer les astronautes français (Sophie Adenot, Arnaud Prost, Thomas Pesquet...)
php bin/console db:astronaut:import
```

### 6. Compiler les assets frontend

```bash
# Compilation de développement unique
npm run dev

# OU mode surveillance automatique (watch)
npm run watch
```

### 7. Lancer le serveur web local

```bash
# Option 1 : Serveur interne PHP
php -S localhost:8000 -t public/

# Option 2 : Symfony CLI (si installé)
symfony server:start
```

L'application est ensuite accessible sur : **[http://localhost:8000](http://localhost:8000)**

---

## 🐳 Lancement complet avec Conteneurs (FrankenPHP)

Le projet propose également une configuration de production et d'intégration complète avec FrankenPHP :

```bash
# Build et lancement complet (App + Base de données + Migrations + Crons)
docker compose -f compose.prod.yaml up -d --build
```

---

## 🧪 Tests

Exécuter la suite de tests unitaires et d'intégration :

```bash
bin/phpunit
```

---

## 👤 Auteur

* **Baptiste Buvron** - [GitHub](https://github.com/BaptisteBuvron)
