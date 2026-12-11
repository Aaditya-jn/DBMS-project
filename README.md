# CivicFix — Civic Issue Management System (Node.js + Express + PostgreSQL + React)

Full-stack role-based civic issue reporting, government organization task dispatch, and resolution tracking web application.

---

## Architecture
- **Frontend (`src/`)**: React + TypeScript + Vite + Framer Motion + Lucide Icons
- **Backend (`backend/`)**: Node.js + Express + PostgreSQL (`pg`) + JWT + BCrypt + Multer image uploads
- **Database (`database/schema.sql`)**: PostgreSQL schema compatible with **pgAdmin 4**

---

## Role-Based Features & CRUD Operations

1. **Secure Account Provisioning (No Default Users)**
   - **Citizen Sign Up (`/signup`)**: Public sign-up strictly creates `citizen` accounts.
   - **Initial Authority Setup**: When zero Authority accounts exist in PostgreSQL, the login page reveals **Setup Authority**, requiring the server key (`AUTHORITY_SETUP_KEY` in `backend/.env`, default `CIVIC-AUTHORITY-2026`). Once created, public Authority setup locks permanently.
   - **Additional Authority Officers**: Existing Authority officers can provision or remove additional Authority accounts from the **Authority Officers** tab in `/admin`.

2. **Full CRUD & Tracking**
   - **Civic Issues**: Create (with device image upload), Read (filters, search, My Reports, detail timeline), Update (owner while `Pending`, or Authority), Upvote, and Delete (owner or Authority).
   - **Uploaded Images**: Stored in PostgreSQL (`uploaded_images` `BYTEA`) and directly inspectable via clickable thumbnails in `/admin` and full-size lightbox in `/issues/:id`.
   - **Government Organizations**: Full CRUD in `/admin` -> **Govt Organizations** (5 baseline organizations seeded automatically when empty).
   - **Task Assignments**: Authorities assign civic issues to responsible Government Organizations and update task status (`Assigned`, `Accepted`, `In Progress`, `Completed`, `Blocked`), progress %, and resolution notes. Completing a task automatically marks the linked issue `Resolved`.

---

## Setup & Run Locally

### 1. Create Database in PostgreSQL / pgAdmin
```sql
CREATE DATABASE civic_issue_db;
```
Update `backend/.env` if your PostgreSQL username/password differs from `postgres` / `postgres`. (The backend also auto-creates all tables from `database/schema.sql` on startup.)

### 2. Start Node.js Backend (`http://localhost:8000`)
```powershell
cd "c:\New folder\DBMS-project\backend"
npm install
npm start
```

### 3. Start React Frontend (`http://localhost:5173`)
```powershell
cd "c:\New folder\DBMS-project"
npm install
npm run dev
```
