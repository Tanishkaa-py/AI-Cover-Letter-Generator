const express = require("express");
const cors = require("cors");
const multer = require("multer");
const { PDFParse } = require("pdf-parse"); // pdf-parse v2 exports a class, not a function

const MAX_RESUME_CHARS = 5000;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

// generateText(prompt) -> Promise<string>. Injected so tests can run without a Gemini key.
function geminiGenerateText() {
  const { GoogleGenerativeAI } = require("@google/generative-ai");
  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
  return async (prompt) => {
    const result = await model.generateContent(prompt);
    const response = await result.response;
    return response.text();
  };
}

// Returns the names of required fields that are missing or only whitespace.
function missingFields(body, required) {
  return required.filter((key) => typeof body?.[key] !== "string" || body[key].trim() === "");
}

function isPdf(buffer) {
  return buffer.length >= 5 && buffer.subarray(0, 5).toString("latin1") === "%PDF-";
}

async function extractPdfText(buffer) {
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    // pdf-parse adds "-- 1 of 2 --" page markers; drop them so an image-only PDF reads as empty.
    return result.text.replace(/^-- \d+ of \d+ --$/gm, "").trim();
  } finally {
    await parser.destroy();
  }
}

class BadRequest extends Error {}

function createApp({ generateText } = {}) {
  const generate = generateText || geminiGenerateText();
  const app = express();

  app.use(cors());
  app.use(express.json());

  const upload = multer({ limits: { fileSize: MAX_UPLOAD_BYTES } });

  function requireFields(body, required) {
    const missing = missingFields(body, required);
    if (missing.length) {
      throw new BadRequest(`Missing required field(s): ${missing.join(", ")}`);
    }
  }

  // Sends the prompt to the model; maps any model failure to a generic 502.
  async function letterFrom(prompt, res) {
    try {
      res.json({ letter: await generate(prompt) });
    } catch (error) {
      console.error("Model error:", error);
      res.status(502).json({ error: "The AI service could not generate a letter. Please try again." });
    }
  }

  // LEVEL 2 – NORMAL GENERATE ROUTE
  app.post("/generate", async (req, res) => {
    try {
      requireFields(req.body, ["name", "role", "company", "skills"]);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    const { name, role, company, skills } = req.body;

    const prompt = `
    Write a professional cover letter:

    Name: ${name.trim()}
    Job Role: ${role.trim()}
    Company: ${company.trim()}
    Skills: ${skills.trim()}

    Make it formal, well structured and professional.
    `;

    await letterFrom(prompt, res);
  });

  // LEVEL 3 – RESUME UPLOAD ROUTE
  app.post("/generate-with-resume", upload.single("resume"), async (req, res) => {
    let resumeText;
    try {
      if (!req.file) {
        throw new BadRequest("No file uploaded");
      }
      requireFields(req.body, ["name", "role", "company"]);
      if (!isPdf(req.file.buffer)) {
        throw new BadRequest("The resume must be a PDF file");
      }
      try {
        resumeText = (await extractPdfText(req.file.buffer)).substring(0, MAX_RESUME_CHARS);
      } catch (error) {
        console.error("PDF parse error:", error);
        throw new BadRequest("Could not read that PDF. Is it damaged or password-protected?");
      }
      if (!resumeText.trim()) {
        throw new BadRequest("No text found in that PDF. If it is a scan, upload a text-based PDF.");
      }
    } catch (error) {
      if (error instanceof BadRequest) {
        return res.status(400).json({ error: error.message });
      }
      console.error("Resume route error:", error);
      return res.status(500).json({ error: "Something went wrong reading the resume." });
    }
    const { name, role, company } = req.body;

    const prompt = `
    Create a highly personalized professional cover letter using this information:

    Name: ${name.trim()}
    Role: ${role.trim()}
    Company: ${company.trim()}

    Resume Content:
    ${resumeText}

    Format the letter properly with paragraphs and professional tone.
    `;

    await letterFrom(prompt, res);
  });

  // Upload errors from multer (e.g. file too large) become 400s.
  app.use((error, req, res, next) => {
    if (error instanceof multer.MulterError) {
      const message = error.code === "LIMIT_FILE_SIZE" ? "The resume must be 5 MB or smaller" : error.message;
      return res.status(400).json({ error: message });
    }
    next(error);
  });

  return app;
}

module.exports = { createApp, missingFields, isPdf };
