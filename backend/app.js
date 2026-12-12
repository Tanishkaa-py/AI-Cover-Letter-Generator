const express = require("express");
const cors = require("cors");
const multer = require("multer");
const pdfParse = require("pdf-parse");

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

function createApp({ generateText } = {}) {
  const generate = generateText || geminiGenerateText();
  const app = express();

  app.use(cors());
  app.use(express.json());

  const upload = multer();

  // LEVEL 2 – NORMAL GENERATE ROUTE
  app.post("/generate", async (req, res) => {
    try {
      const { name, role, company, skills } = req.body;

      const prompt = `
    Write a professional cover letter:

    Name: ${name}
    Job Role: ${role}
    Company: ${company}
    Skills: ${skills}

    Make it formal, well structured and professional.
    `;

      res.json({ letter: await generate(prompt) });
    } catch (error) {
      console.log("Generate Route Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // LEVEL 3 – RESUME UPLOAD ROUTE
  app.post("/generate-with-resume", upload.single("resume"), async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: "No file uploaded" });
      }

      const { name, role, company } = req.body;
      const pdfData = await pdfParse(req.file.buffer);
      const resumeText = pdfData.text.substring(0, 5000);

      const prompt = `
    Create a highly personalized professional cover letter using this information:

    Name: ${name}
    Role: ${role}
    Company: ${company}

    Resume Content:
    ${resumeText}

    Format the letter properly with paragraphs and professional tone.
    `;

      res.json({ letter: await generate(prompt) });
    } catch (error) {
      console.log("Resume Route Error:", error);
      res.status(500).json({ error: error.message });
    }
  });

  return app;
}

module.exports = { createApp };
