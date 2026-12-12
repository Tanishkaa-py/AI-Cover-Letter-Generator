# AI Cover Letter Generator

An AI-powered web application that generates professional cover letters using Google Gemini API. The application supports both simple input-based generation and advanced resume-based personalization.

## Features

- Generate cover letters using AI
- Input fields: Name, Role, Company, Skills
- Upload PDF resume for personalized letters
- Copy to clipboard functionality
- Loading animation
- Clean and responsive UI
- Secure API key handling with .env
- Backend built with Node.js and Express
- Input validation with clear error messages (missing fields, non-PDF, unreadable or oversized files)
- Automated test suite (14 tests) that runs without an API key

## Tech Stack

### Frontend
- HTML
- CSS
- JavaScript

### Backend
- Node.js
- Express.js
- Google Gemini API
- Multer (file upload)
- PDF Parser
- dotenv

### Testing
- Node.js built-in test runner (`node:test`)
- Supertest

## How to Run Locally

### 1. Clone the Repository

git clone <your-repo-url>

### 2. Install Dependencies

cd backend  
npm install

### 3. Create .env file

Copy `backend/.env.example` to `backend/.env` and add your key:

GEMINI_API_KEY=your_api_key_here  
PORT=5000

Never commit `.env`. It is listed in `.gitignore`.

### 4. Start Server

npm start

### 5. Open Frontend

Open frontend/index.html in browser

## Running the Tests

```bash
cd backend
npm ci
npm test
```

The tests swap Gemini for a fake model that records the prompt it receives, so no API key or network access is needed. They cover both routes: valid requests, missing or blank fields, non-PDF, corrupt, image-only and oversized uploads, the 5,000-character resume limit, and model failures.

## Project Structure

```
backend/
  app.js          Express routes; createApp({ generateText }) for testing
  server.js       Loads .env and starts the server
  test/           node:test suite and PDF fixtures
frontend/         HTML, CSS and JS client
docs/
  HANDOVER.md     How the resume-upload bug was reproduced, traced and fixed
```

## Bug Fix Log

- **Resume upload always failed** (`pdfParse is not a function`): pdf-parse v2 changed its API. See [docs/HANDOVER.md](docs/HANDOVER.md) for the reproduction steps, root cause, before-and-after test results and follow-ups.

## Deployment

- Frontend deployed on Vercel  
- Backend deployed on Render  

## Future Improvements

- Read the backend URL from config instead of `localhost:5000`
- Support for DOCX resumes  
- Multiple AI models  
- Download letter as PDF  
- User authentication  

## Author

Tanishka Jain
