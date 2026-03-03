# PawAdopt - Pet Adoption Portal

A modern, full-stack pet adoption platform built with React, Express, and SQLite.

## Features

- **Browse Pets**: Search and filter pets by type, breed, and location.
- **Post Pets**: Users can list pets for adoption (requires admin approval).
- **Adoption Requests**: Interested users can submit applications for pets.
- **User Dashboard**: Manage your listings and track your applications.
- **Admin Panel**: Review and approve pet listings.
- **Secure Auth**: JWT-based authentication with password hashing.

## Setup Instructions

1. **Install Dependencies**:
   ```bash
   npm install
   ```

2. **Environment Variables**:
   Create a `.env` file based on `.env.example`.
   ```env
   JWT_SECRET=your_secret_key
   ```

3. **Run Development Server**:
   ```bash
   npm run dev
   ```

4. **Default Credentials**:
   - **Admin**: `admin@pawadopt.com` / `admin123`
   - **User**: `user@pawadopt.com` / `user123`

## Tech Stack

- **Frontend**: React, Tailwind CSS, Lucide React, Motion
- **Backend**: Node.js, Express, JWT, Bcrypt
- **Database**: SQLite (via better-sqlite3)
- **Build Tool**: Vite
