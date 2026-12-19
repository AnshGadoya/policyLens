import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  FileText,
  MessageSquareText,
  SearchCheck,
  Send,
  Sparkles,
} from "lucide-react";
import { askPolicyStream, fetchPolicyBrief } from "../lib/api";
import PolicyBriefPanel from "./PolicyBriefPanel";
import ScenarioCheckerPanel from "./ScenarioCheckerPanel";

const STARTER_QUESTIONS = [
  "Summarize what this policy covers.",
  "What is excluded from coverage?",
  "What are the waiting periods or limits?",
  "How do I file a claim?",
];

/**
 * Render inline markdown (**bold**, *italic*, `code`) and clickable [p. X] citation badges.
 */
function renderInlineWithCitations(text, onSelectPage, keyPrefix = "inline") {
  const tokenRegex =
    /(\[p\.\s*\d+(?:,\s*p\.\s*\d+)*\]|\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/gi;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;
    const key = `${keyPrefix}-${idx}`;

    const citeMatch = part.match(/^\[p\.\s*(\d+)(?:,\s*p\.\s*\d+)*\]$/i);
    if (citeMatch) {
      const pageNum = parseInt(citeMatch[1], 10);
      return (
        <button
          key={key}
          type="button"
          onClick={() => onSelectPage(pageNum)}
          className="mx-0.5 inline-flex cursor-pointer items-center rounded-md bg-sky-100 px-1.5 py-0.5 text-xs font-semibold text-sky-700 transition hover:bg-sky-200"
          title={`Jump to page ${pageNum}`}
        >
          {part}
        </button>
      );
    }

    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={key} className="font-semibold text-slate-900">
          {renderInlineWithCitations(part.slice(2, -2), onSelectPage, key)}
        </strong>
      );
    }

    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={key} className="italic text-slate-800">
          {part.slice(1, -1)}
        </em>
      );
    }

    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={key}
          className="rounded bg-slate-100 px-1 py-0.5 text-xs font-medium text-slate-800"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return <span key={key}>{part}</span>;
  });
}

/**
 * Render answer text with formatted markdown (headings, lists, bold) and clickable [p. X] badges.
 */
function CitedAnswerText({ text, onSelectPage }) {
  const lines = text.split("\n");

  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-slate-700">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={idx} className="h-1" />;
        }

        const headingMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
        if (headingMatch) {
          return (
            <div key={idx} className="pt-1 font-semibold text-slate-900">
              {renderInlineWithCitations(headingMatch[2], onSelectPage, `h-${idx}`)}
            </div>
          );
        }

        const bulletMatch = line.match(/^(\s*)[*-]\s+(.*)$/);
        if (bulletMatch) {
          const isNested = bulletMatch[1].length >= 2;
          return (
            <div
              key={idx}
              className={`flex items-start gap-2 ${isNested ? "pl-5" : "pl-1"}`}
            >
              <span
                className={`mt-2 h-1.5 w-1.5 shrink-0 rounded-full ${
                  isNested ? "bg-slate-400" : "bg-sky-500"
                }`}
              />
              <div className="flex-1">
                {renderInlineWithCitations(bulletMatch[2], onSelectPage, `b-${idx}`)}
              </div>
            </div>
          );
        }

        const orderedMatch = line.match(/^(\s*)(\d+\.)\s+(.*)$/);
        if (orderedMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="shrink-0 font-semibold text-slate-900">
                {orderedMatch[2]}
              </span>
              <div className="flex-1">
                {renderInlineWithCitations(orderedMatch[3], onSelectPage, `o-${idx}`)}
              </div>
            </div>
          );
        }

        return (
          <p key={idx}>
            {renderInlineWithCitations(trimmed, onSelectPage, `p-${idx}`)}
          </p>
        );
      })}
    </div>
  );
}

function loadSavedMessages(policyId) {
  try {
    const raw = localStorage.getItem(`policylens_chat_${policyId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export default function PolicyChatView({ policy, localFileUrl, onBack }) {
  const [rightTab, setRightTab] = useState("chat"); // 'chat' | 'brief'
  const [messages, setMessages] = useState(() => loadSavedMessages(policy.id));
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [activePage, setActivePage] = useState(1);
  const [activeCitations, setActiveCitations] = useState([]);
  const [brief, setBrief] = useState(null);
  const [briefLoading, setBriefLoading] = useState(false);
  const [briefError, setBriefError] = useState(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(`policylens_chat_${policy.id}`, JSON.stringify(messages));
    } catch {
      // ignore storage quota errors
    }
  }, [policy.id, messages]);

  const handleClearChat = () => {
    setMessages([]);
    setActiveCitations([]);
    try {
      localStorage.removeItem(`policylens_chat_${policy.id}`);
    } catch {
      // ignore
    }
  };

  const handleGenerateBrief = async () => {
    if (briefLoading) return;
    setBriefLoading(true);
    setBriefError(null);
    try {
      const data = await fetchPolicyBrief(policy.id);
      setBrief(data);
    } catch (err) {
      setBriefError(err.message);
    } finally {
      setBriefLoading(false);
    }
  };

  const handleSwitchTab = (tab) => {
    setRightTab(tab);
    if (tab === "brief" && !brief && !briefLoading) {
      handleGenerateBrief();
    }
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendQuestion = async (questionText) => {
    const q = questionText.trim();
    if (!q || isStreaming) return;

    setInput("");
    setIsStreaming(true);

    const assistantId = `${Date.now()}-assistant`;
    setMessages((prev) => [
      ...prev,
      { id: `${Date.now()}-user`, role: "user", text: q },
      { id: assistantId, role: "assistant", text: "", citations: [] },
    ]);

    await askPolicyStream(policy.id, q, {
      onCitations: (citations) => {
        setActiveCitations(citations);
        if (citations[0]?.page_number) {
          setActivePage(citations[0].page_number);
        }
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, citations } : m))
        );
      },
      onToken: (token) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, text: m.text + token } : m
          )
        );
      },
      onDone: () => {
        setIsStreaming(false);
      },
      onError: (err) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  text: `Sorry, something went wrong: ${err.message}`,
                  isError: true,
                }
              : m
          )
        );
        setIsStreaming(false);
      },
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="grid grid-cols-1 gap-5 lg:grid-cols-12"
    >
      {/* Left Pane: PDF Preview + Retrieved Sources */}
      <div className="flex flex-col gap-4 lg:col-span-5">
        <div className="flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-slate-100 text-slate-600 transition hover:bg-slate-200"
              title="Back to upload"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">
                {policy.filename}
              </p>
              <p className="text-xs text-slate-400">
                {policy.page_count} pages · Viewing page {activePage}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
            <BookOpen className="h-3 w-3" />
            Indexed
          </span>
        </div>

        {/* Embedded PDF Viewer (when uploaded in current session) or Source Inspector */}
        {localFileUrl ? (
          <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
            <iframe
              key={activePage}
              src={`${localFileUrl}#page=${activePage}`}
              title={policy.filename}
              className="h-[380px] w-full"
            />
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white/80 p-5 text-center">
            <FileText className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-xs font-medium text-slate-600">
              PDF preview is shown for files uploaded in this session.
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Retrieved excerpts and page numbers still appear below.
            </p>
          </div>
        )}

        {/* Retrieved Sources */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
          <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Retrieved Excerpts
          </p>
          {activeCitations.length === 0 ? (
            <p className="text-xs text-slate-400">
              Ask a question to inspect the exact policy chunks used by Gemini.
            </p>
          ) : (
            <div className="max-h-[210px] space-y-2 overflow-y-auto pr-1">
              {activeCitations.map((c, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setActivePage(c.page_number)}
                  className={`w-full cursor-pointer rounded-xl border p-2.5 text-left transition ${
                    activePage === c.page_number
                      ? "border-sky-300 bg-sky-50/70"
                      : "border-slate-100 bg-slate-50/60 hover:border-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
                      Page {c.page_number}
                    </span>
                    <span className="text-[10px] font-medium text-slate-400">
                      {Math.round(c.similarity * 100)}% match
                    </span>
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs text-slate-600">
                    {c.snippet}...
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Pane: Streaming Q&A Chat or Policy Brief */}
      <div className="flex h-[680px] flex-col justify-between rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm lg:col-span-7">
        {/* Top Mode Switcher + Disclaimer */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-full bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => handleSwitchTab("chat")}
                className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  rightTab === "chat"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <MessageSquareText className="h-3.5 w-3.5" />
                Ask Policy
              </button>
              <button
                type="button"
                onClick={() => handleSwitchTab("brief")}
                className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  rightTab === "brief"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 text-sky-500" />
                Plain-English Summary
              </button>
              <button
                type="button"
                onClick={() => handleSwitchTab("scenario")}
                className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  rightTab === "scenario"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <SearchCheck className="h-3.5 w-3.5 text-emerald-500" />
                Am I Covered?
              </button>
            </div>
            {rightTab === "chat" && messages.length > 0 && !isStreaming && (
              <button
                type="button"
                onClick={handleClearChat}
                className="cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                Clear chat
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-amber-200/70 bg-amber-50/70 px-3.5 py-2 text-xs text-amber-800">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
            <span>
              AI-generated guide from your uploaded PDF only — not legal or insurance advice.
            </span>
          </div>
        </div>

        {rightTab === "brief" ? (
          <div className="my-4 flex-1 overflow-y-auto pr-1">
            <PolicyBriefPanel
              brief={brief}
              loading={briefLoading}
              error={briefError}
              onGenerate={handleGenerateBrief}
              onSelectPage={(page) => setActivePage(page)}
              filename={policy.filename}
            />
          </div>
        ) : rightTab === "scenario" ? (
          <div className="my-4 flex-1 overflow-y-auto pr-1">
            <ScenarioCheckerPanel
              policyId={policy.id}
              onSelectPage={(page) => setActivePage(page)}
            />
          </div>
        ) : (
          <>
            {/* Messages */}
            <div className="my-4 flex-1 space-y-4 overflow-y-auto pr-1">
              {messages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <h3 className="mt-3 text-base font-semibold text-slate-900">
                    Ask anything about {policy.filename}
                  </h3>
                  <p className="mt-1 max-w-sm text-xs text-slate-500">
                    Answers are grounded strictly in the document with clickable page citations.
                  </p>

                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    {STARTER_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => sendQuestion(q)}
                        className="cursor-pointer rounded-full border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${
                      msg.role === "user" ? "justify-end" : "justify-start"
                    }`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 ${
                        msg.role === "user"
                          ? "bg-slate-900 text-sm text-white"
                          : "border border-slate-100 bg-slate-50/80"
                      }`}
                    >
                      {msg.role === "user" ? (
                        <p>{msg.text}</p>
                      ) : msg.text ? (
                        <CitedAnswerText
                          text={msg.text}
                          onSelectPage={(page) => setActivePage(page)}
                        />
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                          <span className="h-2 w-2 animate-bounce rounded-full bg-sky-500" />
                          Searching policy & generating answer...
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
              <div ref={bottomRef} />
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendQuestion(input);
              }}
              className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-2 focus-within:border-sky-400 focus-within:bg-white"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask a question about exclusions, waiting periods, claims..."
                disabled={isStreaming}
                className="flex-1 bg-transparent px-2.5 text-sm text-slate-800 outline-none placeholder:text-slate-400"
              />
              <button
                type="submit"
                disabled={!input.trim() || isStreaming}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl bg-sky-500 text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </>
        )}
      </div>
    </motion.div>
  );
}
