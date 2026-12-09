import express from "express";
import multer from "multer";
import pdfParse from "pdf-parse";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
dotenv.config();

const app = express();
const upload = multer({ dest: "uploads/" });

 const ai = new GoogleGenAI({
googleApiKey: process.env.GOOGLE_API_KEY,        
    });


async function CreateEmbedding(text) {

    const response = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: text,
    });

    console.log(response.embeddings);
}



app.get("/", (req, res) => {
  res.send("Hello, World!");
});

app.post("/upload", upload.single("file"), async (req, res) => {
  try {
    const data = await pdfParse(req.file.buffer);
    const text = data.text; // Extract text from the PDF
    // let chunks=[];

    // for (let i = 0; i < text.length; i += 1000) {
    //   chunks.push(text.slice(i, i + 1000));
    // }

    const chunks=text.split('\n\n').filter(chunk => chunk.trim() !== ''); // Split text into chunks based on double newlines and filter out empty chunks

   const embeddings = await CreateEmbedding(chunks);
   console.log("Embeddings created successfully:", embeddings);

    res.send(`File uploaded and parsed successfully! Extracted text: ${text}`);
  } catch (error) {
    console.error("Error parsing PDF:", error);
    res.status(500).send("Error parsing PDF");
  }
});

app.listen(3000,()=>{
    console.log("Server is running on port 3000");
});