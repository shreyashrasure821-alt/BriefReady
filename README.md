# BriefReady

**Turn vague ideas into clear briefs.**

BriefReady is an AI-powered platform that transforms vague client requests into structured, evidence-backed project briefs.

## Features
- AI-powered project request analysis
- Confirmed and unclear requirements
- Missing information detection
- Evidence and source quote validation
- Semantic evidence auditing
- Deliverables checklist
- Interactive clarification workspace
- Refined project brief generation
- Saved briefs using browser local storage
- Project templates

## Technology Stack
- Frontend: React, Vite, Tailwind CSS
- Backend: Python, FastAPI, Pydantic
- AI: Groq API

## Project Structure
- backend/app: API, schemas, configuration and services
- backend/tests: Backend validation tests
- frontend/src: React application

## Local Setup

### Backend
1. Enter the backend directory: `cd backend`
2. Install dependencies: `python -m pip install -r requirements.txt`
3. Create `backend/.env` with `GROQ_API_KEY` and `GROQ_MODEL`.
4. Start: `uvicorn app.main:app --reload --port 8000`

### Frontend
1. Enter the frontend directory: `cd frontend`
2. Install: `npm install`
3. Start: `npm run dev`

## API Endpoints
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/` | API status |
| GET | `/health` | Health check |
| POST | `/api/v1/analyze` | Analyze project request |

## Tests
Run backend tests with `python -m pytest -v` from the backend directory.

## Team
**ClariForge**
