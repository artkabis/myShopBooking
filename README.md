# 1. Cloner le projet

git clone https://github.com/votre-repo/barber-booking-sdk.git
cd barber-booking-sdk

# 2. Configuration environnement

cp .env.example .env

# 3. Démarrage avec Docker

docker-compose up -d

# 4. Initialisation de la base de données

docker-compose exec barber-api npm run init-db

# 5. Accès aux services

# - API: http://localhost:3001

# - Admin: http://localhost:3002

# - SDK Demo: http://localhost:3003

# - Database: localhost:5432




### Installation manuelle :
# Backend
cd backend
npm install
npm run dev

# Admin (nouveau terminal)
cd admin
npm install
npm start

# SDK (serveur simple)
cd sdk
python -m http.server 3003