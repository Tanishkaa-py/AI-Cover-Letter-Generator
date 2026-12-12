const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const request = require("supertest");
const { createApp } = require("../app");

const FIXTURES = path.join(__dirname, "fixtures");

// A stand-in for Gemini: records every prompt and returns a fixed letter.
function fakeModel(reply = "Dear Hiring Manager, ...") {
  const prompts = [];
  const generateText = async (prompt) => {
    prompts.push(prompt);
    return reply;
  };
  return { prompts, generateText };
}

describe("POST /generate", () => {
  test("returns a letter built from all four fields", async () => {
    const model = fakeModel();
    const res = await request(createApp(model))
      .post("/generate")
      .send({ name: "Jane Doe", role: "Integrations Engineer", company: "Acme", skills: "Python, SQL" });

    assert.equal(res.status, 200);
    assert.equal(res.body.letter, "Dear Hiring Manager, ...");
    assert.match(model.prompts[0], /Jane Doe/);
    assert.match(model.prompts[0], /Integrations Engineer/);
    assert.match(model.prompts[0], /Acme/);
  });

  test("rejects a request with a missing required field instead of sending 'undefined' to the model", async () => {
    const model = fakeModel();
    const res = await request(createApp(model))
      .post("/generate")
      .send({ name: "Jane Doe", role: "Integrations Engineer", skills: "Python" }); // no company

    assert.equal(res.status, 400);
    assert.match(res.body.error, /company/);
    assert.equal(model.prompts.length, 0, "the model should not be called");
  });

  test("rejects fields that are only whitespace", async () => {
    const model = fakeModel();
    const res = await request(createApp(model))
      .post("/generate")
      .send({ name: "  ", role: "Engineer", company: "Acme", skills: "Python" });

    assert.equal(res.status, 400);
    assert.match(res.body.error, /name/);
  });

  test("returns a generic 502 without internal details when the model call fails", async () => {
    const failing = async () => {
      throw new Error("API key not valid. Please pass a valid API key. [internal detail]");
    };
    const res = await request(createApp({ generateText: failing }))
      .post("/generate")
      .send({ name: "Jane", role: "Engineer", company: "Acme", skills: "Python" });

    assert.equal(res.status, 502);
    assert.doesNotMatch(res.body.error, /API key|internal detail/);
  });
});

describe("POST /generate-with-resume", () => {
  const fields = { name: "Jane Doe", role: "Integrations Engineer", company: "Acme" };

  test("reads the uploaded PDF and includes its text in the prompt", async () => {
    const model = fakeModel();
    const res = await request(createApp(model))
      .post("/generate-with-resume")
      .field(fields)
      .attach("resume", path.join(FIXTURES, "resume.pdf"));

    assert.equal(res.status, 200, `expected 200, got ${res.status}: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.letter, "Dear Hiring Manager, ...");
    assert.match(model.prompts[0], /inventory import service/);
    assert.match(model.prompts[0], /Acme/);
  });

  test("returns 400 when no file is uploaded", async () => {
    const model = fakeModel();
    const res = await request(createApp(model)).post("/generate-with-resume").field(fields);

    assert.equal(res.status, 400);
    assert.equal(model.prompts.length, 0);
  });

  test("returns 400, not 500, when the file is not a PDF", async () => {
    const model = fakeModel();
    const res = await request(createApp(model))
      .post("/generate-with-resume")
      .field(fields)
      .attach("resume", path.join(FIXTURES, "not-a-pdf.txt"));

    assert.equal(res.status, 400);
    assert.match(res.body.error, /PDF/);
    assert.equal(model.prompts.length, 0);
  });

  test("rejects a resume upload with a missing required field", async () => {
    const model = fakeModel();
    const res = await request(createApp(model))
      .post("/generate-with-resume")
      .field({ name: "Jane Doe", company: "Acme" }) // no role
      .attach("resume", path.join(FIXTURES, "resume.pdf"));

    assert.equal(res.status, 400);
    assert.match(res.body.error, /role/);
  });
});
