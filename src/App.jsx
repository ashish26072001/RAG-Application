import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");
const MAX_FILE_SIZE = 10 * 1024 * 1024;

const suggestions = [
  "Summarize the key ideas",
  "What are the main findings?",
  "Explain this in simple terms",
];

function Icon({ name, size = 20 }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };

  if (name === "spark") {
    return (
      <svg {...common}>
        <path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z" />
        <path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" />
      </svg>
    );
  }
  if (name === "file") {
    return (
      <svg {...common}>
        <path d="M13 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10Z" />
        <path d="M13 3v7h7M8 14h8M8 17h6" />
      </svg>
    );
  }
  if (name === "upload") {
    return (
      <svg {...common}>
        <path d="M12 16V4m0 0L7 9m5-5 5 5" />
        <path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
      </svg>
    );
  }
  if (name === "arrow") {
    return (
      <svg {...common}>
        <path d="M5 12h14m-6-6 6 6-6 6" />
      </svg>
    );
  }
  if (name === "check") {
    return (
      <svg {...common}>
        <path d="m5 12 4 4L19 6" />
      </svg>
    );
  }
  if (name === "close") {
    return (
      <svg {...common}>
        <path d="m6 6 12 12M18 6 6 18" />
      </svg>
    );
  }
  return null;
}

function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function App() {
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [documentId, setDocumentId] = useState("");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingPhase, setLoadingPhase] = useState("");
  const [dragging, setDragging] = useState(false);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!toast) return undefined;
    const timeoutId = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timeoutId);
  }, [toast]);

  function chooseFile(nextFile) {
    if (!nextFile) return;
    if (nextFile.size >= MAX_FILE_SIZE) {
      setError("");
      setToast({
        message: "Please upload a PDF less than 10 MB.",
        id: Date.now(),
      });
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    if (
      nextFile.type !== "application/pdf" &&
      !nextFile.name.toLowerCase().endsWith(".pdf")
    ) {
      setError("");
      setToast({ message: "Please choose a PDF file.", id: Date.now() });
      if (inputRef.current) inputRef.current.value = "";
      return;
    }

    setFile(nextFile);
    setDocumentId("");
    setAnswer("");
    setError("");
    setToast(null);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!file || !question.trim() || loading) return;

    setLoading(true);
    setLoadingPhase("");
    setError("");
    setAnswer("");

    try {
      let activeDocumentId = documentId;
      if (!activeDocumentId) {
        setLoadingPhase("indexing");
        const formData = new FormData();
        formData.append("file", file);
        const uploadResponse = await fetch(`${API_BASE_URL}/upload`, {
          method: "POST",
          body: formData,
        });
        const uploadResult = await uploadResponse.json();

        if (!uploadResponse.ok) {
          throw new Error(uploadResult.error || "The PDF could not be indexed.");
        }

        activeDocumentId = uploadResult.documentId;
        if (!activeDocumentId) {
          throw new Error("The server did not return a document ID.");
        }
        setDocumentId(activeDocumentId);
      }

      setLoadingPhase("asking");
      const response = await fetch(`${API_BASE_URL}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId: activeDocumentId,
          question: question.trim(),
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "The question could not be answered.");
      }

      setAnswer(result.answer);
    } catch (requestError) {
      setError(
        requestError.message ||
          "Could not reach the server. Check that the backend is running.",
      );
    } finally {
      setLoading(false);
      setLoadingPhase("");
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Papertrail home">
          <span className="brand-mark">
            <Icon name="spark" size={21} />
          </span>
          <span className="brand-name">papertrail</span>
          <span className="brand-divider" />
          <span className="brand-product">PDF assistant</span>
        </a>
        <div className="topbar-note">
          <span className="status-dot" />
          Your documents, understood
        </div>
      </header>

      {toast && (
        <div className="toast" key={toast.id} role="alert">
          <span className="toast-indicator" aria-hidden="true">
            !
          </span>
          <span>{toast.message}</span>
          <button
            className="toast-dismiss"
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow">
            <span className="eyebrow-line" />
            YOUR PERSONAL RESEARCH DESK
          </div>
          <h1>
            Ask your PDF.
            <br />
            <span>Get answers from it.</span>
          </h1>
          <p>
            RAG finds relevant passages in your PDF, then uses them as context
            to generate an answer to your question.
          </p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-page page-back">
            <i />
            <i />
            <i />
          </div>
          <div className="art-page page-front">
            <span className="art-file-icon">
              <Icon name="file" size={25} />
            </span>
            <b />
            <i />
            <i />
            <i />
          </div>
          <span className="art-sparkle sparkle-one">✦</span>
          <span className="art-sparkle sparkle-two">✧</span>
        </div>
      </section>

      <form className="workspace" onSubmit={handleSubmit}>
        <section className="panel document-panel">
          <div className="panel-heading">
            <span className="step-number">01</span>
            <div>
              <h2>Your document</h2>
              <p>Start with a PDF you want to explore.</p>
            </div>
          </div>

          {!file ? (
            <button
              className={`dropzone${dragging ? " is-dragging" : ""}`}
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                chooseFile(event.dataTransfer.files[0]);
              }}
            >
              <span className="upload-icon-wrap">
                <Icon name="upload" size={23} />
              </span>
              <strong>Drop your PDF here</strong>
              <span className="dropzone-caption">
                or <span className="browse-link">browse files</span>
              </span>
              <span className="file-format">PDF DOCUMENT</span>
            </button>
          ) : (
            <div className="selected-file">
              <span className="selected-file-icon">
                <Icon name="file" size={22} />
              </span>
              <span className="selected-file-info">
                <strong title={file.name}>{file.name}</strong>
                <span>{formatFileSize(file.size)} · PDF document</span>
              </span>
              <span className="file-ready">
                <Icon name="check" size={15} />
              </span>
              <button
                className="remove-file"
                type="button"
                aria-label="Remove selected PDF"
                onClick={() => {
                  setFile(null);
                  setDocumentId("");
                  setAnswer("");
                  if (inputRef.current) inputRef.current.value = "";
                }}
              >
                <Icon name="close" size={17} />
              </button>
            </div>
          )}
          <input
            ref={inputRef}
            className="file-input"
            type="file"
            accept="application/pdf,.pdf"
            onChange={(event) => chooseFile(event.target.files[0])}
          />

          <div className="document-footnote">
            <span className="footnote-icon">
              <Icon name="spark" size={16} />
            </span>
            <span>
              {documentId
                ? "PDF indexed — follow-up questions won’t re-upload it."
                : "Your PDF will be organized into searchable sections."}
            </span>
          </div>
        </section>

        <section className="panel question-panel">
          <div className="panel-heading">
            <span className="step-number">02</span>
            <div>
              <h2>Ask a question</h2>
              <p>
                {documentId
                  ? "Your PDF is ready for another question."
                  : "Your first question will index the PDF."}
              </p>
            </div>
          </div>

          <label className="question-label" htmlFor="question">
            YOUR QUESTION
          </label>
          <textarea
            id="question"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask anything about your document..."
            rows={4}
            maxLength={1000}
          />
          <div className="question-meta">
            <span>Be specific for a more helpful answer</span>
            <span>{question.length}/1000</span>
          </div>

          <div className="suggestions">
            <span className="suggestions-label">TRY ASKING</span>
            <div className="suggestion-list">
              {suggestions.map((suggestion) => (
                <button
                  className="suggestion-chip"
                  key={suggestion}
                  type="button"
                  onClick={() => setQuestion(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>

          <button
            className="submit-button"
            type="submit"
            disabled={!file || !question.trim() || loading}
          >
            {loading ? (
              <>
                <span className="spinner" />
                {loadingPhase === "indexing"
                  ? "Indexing your PDF..."
                  : "Finding an answer..."}
              </>
            ) : (
              <>
                {documentId ? "Ask another question" : "Upload PDF & ask"}
                <Icon name="arrow" size={18} />
              </>
            )}
          </button>
          <p className="submit-note">
            <span className="lock-dot" />
            Answers are generated from your uploaded document
          </p>
        </section>

        {(answer || error || loading) && (
          <section
            className={`answer-panel${error ? " answer-error" : ""}`}
            aria-live="polite"
          >
            <div className="answer-heading">
              <span className="answer-icon">
                <Icon name={error ? "close" : "spark"} size={19} />
              </span>
              <div>
                <span className="answer-kicker">
                  {error ? "SOMETHING WENT WRONG" : "YOUR ANSWER"}
                </span>
                <h2>{error ? "We couldn't complete that" : "A little clarity"}</h2>
              </div>
            </div>
            {loading ? (
              <p className="answer-loading">
                We’re reading your PDF and finding the most relevant sections.
              </p>
            ) : error ? (
              <p className="answer-text">{error}</p>
            ) : (
              <div className="answer-text">
                <ReactMarkdown>{answer}</ReactMarkdown>
              </div>
            )}
          </section>
        )}
      </form>

      <footer className="footer">
        <span>Made for curious minds.</span>
        <span className="footer-mark">
          <Icon name="spark" size={14} />
          PAPERTRAIL AI
        </span>
      </footer>
    </main>
  );
}
