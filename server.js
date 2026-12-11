import express from "express";
import cors from "cors";
import multer from "multer";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { QdrantClient } from "@qdrant/js-client-rest";
import dotenv from "dotenv";
dotenv.config();

const require = createRequire(import.meta.url);
const pdfParse = require("pdf-parse");

const app = express();
const allowedOrigins = [
  process.env.FRONTEND_ORIGIN,
  "https://rag-application-bice.vercel.app",
]
  .filter(Boolean)
  .map((origin) => origin.replace(/\/+$/, ""));

const upload = multer({ storage: multer.memoryStorage() });
app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, !origin || allowedOrigins.includes(origin));
    },
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type"],
  }),
);
app.use(express.json());

const ai = new GoogleGenAI({
  apiKey: process.env.GOOGLE_API_KEY,
});


const Qdrant = new QdrantClient({
    url: process.env.QDRENT_URL,
    apiKey: process.env.QDRENT_API_KEY,
});

const PDF_COLLECTION = "pdf-docs";

async function ensurePdfCollection() {
  const { exists } = await Qdrant.collectionExists(PDF_COLLECTION);
  if (!exists) {
    await Qdrant.createCollection(PDF_COLLECTION, {
      vectors: {
        size: 3072,
        distance: "Cosine",
      },
    });
  }

  const collection = await Qdrant.getCollection(PDF_COLLECTION);
  if (!collection.payload_schema?.documentId) {
    await Qdrant.createPayloadIndex(PDF_COLLECTION, {
      field_name: "documentId",
      field_schema: "keyword",
      wait: true,
    });
  }
}

function splitIntoChunks(text, chunkSize = 500, overlap = 100) {
    const normalizedText = text.replace(/\s+/g, " ").trim();
    const chunks = [];
    let start = 0;

    while (start < normalizedText.length) {
        let end = Math.min(start + chunkSize, normalizedText.length);

        if (end < normalizedText.length) {
            const boundary = normalizedText.slice(start, end).search(/\s+\S*$/);
            if (boundary >= chunkSize / 2) {
                end = start + boundary;
            }
        }

        const chunk = normalizedText.slice(start, end).trim();
        if (chunk) {
            chunks.push(chunk);
        }

        if (end === normalizedText.length) {
            break;
        }

        start = end - overlap;
    }

    return chunks;
}

async function CreateEmbedding(text) {

    const response = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: text,
    });

    const embedding = response.embeddings?.[0]?.values;
    if (!embedding) {
        throw new Error("Embedding API returned no vector");
    }

    return embedding;
}



app.get("/", (req, res) => {
  res.send("Hello, World!");
});

app.get("/createcollection", async (req, res) => {
    try {
        await ensurePdfCollection();
        res.send(`Collection is ready: ${PDF_COLLECTION}`);
    } catch (error) {
        console.error("Error creating collection:", error);
        res.status(500).send("Error creating collection");
    }
});

app.post("/upload", upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "No PDF file uploaded" });
    return;
  }

  try {
    const data = await pdfParse(req.file.buffer);
    const text = data.text; // Extract text from the PDF

    const chunks = splitIntoChunks(text);
    if (chunks.length === 0) {
      res.status(400).json({ error: "No text could be extracted from the PDF" });
      return;
    }

    const documentId = randomUUID();
    const points = [];
    for (const chunk of chunks) {
      points.push({
        id: randomUUID(),
        vector: await CreateEmbedding(chunk),
        payload: { text: chunk, documentId },
      });
    }

    await ensurePdfCollection();
    await Qdrant.upsert(PDF_COLLECTION, { points, wait: true });
    res.status(201).json({ documentId, chunks: points.length });
  } catch (error) {
    console.error("Error indexing PDF:", error);
    res.status(500).json({ error: "Error indexing PDF" });
  }
});

app.post("/ask", async (req, res) => {
  const { documentId, question } = req.body ?? {};
  if (typeof documentId !== "string" || typeof question !== "string" || !question.trim()) {
    res.status(400).json({ error: "A document and question are required" });
    return;
  }

  try {
    await ensurePdfCollection();
    const questionEmbedding = await CreateEmbedding(question.trim());
    const searchResults = await Qdrant.query(PDF_COLLECTION, {
      query: questionEmbedding,
      filter: {
        must: [{ key: "documentId", match: { value: documentId } }],
      },
      limit: 3,
      with_payload: true,
    });

    const bestMatch = searchResults.points
      .map((point) => point.payload?.text)
      .filter((text) => typeof text === "string")
      .join("\n\n");

    if (!bestMatch) {
      res.status(404).json({ error: "No indexed content found for this PDF" });
      return;
    }

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: `Answer the following question using the provided PDF context. If the context does not contain the answer, say so.

Context:
${bestMatch}

Question:
${question.trim()}`,
      config: { maxOutputTokens: 200 },
    });

    if (!response.text) {
      throw new Error("The answer model returned an empty response");
    }

    res.json({ answer: response.text });
  } catch (error) {
    console.error("Error answering question:", error);
    res.status(500).json({ error: "Error answering question" });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`Server is running on port ${port}`);
});