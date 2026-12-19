import { useEffect, useRef, useState } from "react";
import { ArrowLeftRight, MessageSquareText, Shield, UploadCloud } from "lucide-react";
import CloudDropzone from "./components/CloudDropzone";
import UploadQueuePanel from "./components/UploadQueuePanel";
import PolicyChatView from "./components/PolicyChatView";
import ComparePoliciesView from "./components/ComparePoliciesView";
import {
  deletePolicy,
  fetchPolicies,
  uploadPolicyWithProgress,
} from "./lib/api";

export default function App() {
  const [view, setView] = useState("upload"); // 'upload' | 'chat'
  const [policies, setPolicies] = useState([]);
  const [policiesLoading, setPoliciesLoading] = useState(true);
  const [selectedPolicy, setSelectedPolicy] = useState(null);
  const [newPolicyIds, setNewPolicyIds] = useState([]);
  const [localFileUrls, setLocalFileUrls] = useState({});
  const [queue, setQueue] = useState([]);
  const [uploadPhase, setUploadPhase] = useState("idle"); // 'idle' | 'uploading' | 'done'
  const [autoOpenChat, setAutoOpenChat] = useState(false);
  const controllersRef = useRef({});

  useEffect(() => {
    fetchPolicies()
      .then((data) => {
        setPolicies(data);
        if (data.length > 0 && !selectedPolicy) {
          setSelectedPolicy(data[0]);
        }
      })
      .catch((err) => {
        console.error("Could not load policies:", err);
      })
      .finally(() => {
        setPoliciesLoading(false);
      });
  }, []);

  const handleFilesSelected = async (files) => {
    const newItems = files.map((file, idx) => ({
      id: `${Date.now()}-${idx}-${file.name}`,
      file,
      progress: 0,
      status: "uploading",
      result: null,
      error: null,
    }));

    setQueue((prev) => [...newItems, ...prev]);
    setUploadPhase("uploading");

    let latestUploaded = null;

    for (const item of newItems) {
      const controller = new AbortController();
      controllersRef.current[item.id] = controller;

      try {
        const result = await uploadPolicyWithProgress(
          item.file,
          (progress, status) => {
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id ? { ...q, progress, status } : q
              )
            );
          },
          controller.signal
        );

        const objectUrl = URL.createObjectURL(item.file);
        const policyRecord = {
          id: result.policy_id,
          filename: result.filename,
          page_count: result.page_count,
          created_at: new Date().toISOString(),
        };

        latestUploaded = policyRecord;
        setLocalFileUrls((prev) => ({ ...prev, [result.policy_id]: objectUrl }));
        setPolicies((prev) => [policyRecord, ...prev]);
        setNewPolicyIds((prev) => [result.policy_id, ...prev]);
        setSelectedPolicy(policyRecord);

        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, progress: 100, status: "done", result }
              : q
          )
        );
      } catch (err) {
        if (err.name === "AbortError") {
          setQueue((prev) => prev.filter((q) => q.id !== item.id));
        } else {
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? { ...q, status: "error", error: err.message }
                : q
            )
          );
        }
      } finally {
        delete controllersRef.current[item.id];
      }
    }

    setUploadPhase(latestUploaded ? "done" : "idle");
    if (latestUploaded && autoOpenChat) {
      setTimeout(() => setView("chat"), 650);
    }
  };

  const handleCancelItem = (itemId) => {
    controllersRef.current[itemId]?.abort();
  };

  const handleDeletePolicy = async (policyId) => {
    try {
      await deletePolicy(policyId);
      setPolicies((prev) => prev.filter((p) => p.id !== policyId));
      if (selectedPolicy?.id === policyId) {
        setSelectedPolicy(null);
        setView("upload");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleSelectPolicy = (policy) => {
    setSelectedPolicy(policy);
    setView("chat");
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-sm shadow-sky-500/25">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-slate-900">
                PolicyLens
              </span>
              <span className="ml-2 hidden rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700 sm:inline-block">
                RAG · Gemini
              </span>
            </div>
          </div>

          {/* Pill Navigation */}
          <nav className="flex items-center gap-1 rounded-full bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setView("upload")}
              className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                view === "upload"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <UploadCloud className="h-3.5 w-3.5" />
              Upload
            </button>
            <button
              type="button"
              disabled={!selectedPolicy}
              onClick={() => setView("chat")}
              className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                view === "chat"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <MessageSquareText className="h-3.5 w-3.5" />
              Ask Policy
            </button>
            <button
              type="button"
              onClick={() => setView("compare")}
              className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                view === "compare"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Compare
            </button>
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {view === "upload" ? (
          <div>
            <div className="mb-5 flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Policy Documents
                </h1>
                <p className="mt-0.5 text-sm text-slate-500">
                  Upload any text-based policy PDF to index it and ask cited questions.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-8">
                <CloudDropzone
                  onFilesSelected={handleFilesSelected}
                  uploadPhase={uploadPhase}
                  policies={policies}
                  policiesLoading={policiesLoading}
                  selectedPolicyId={selectedPolicy?.id}
                  newPolicyIds={newPolicyIds}
                  onSelectPolicy={handleSelectPolicy}
                  onDeletePolicy={handleDeletePolicy}
                />
              </div>
              <div className="lg:col-span-4">
                <UploadQueuePanel
                  queue={queue}
                  onFilesSelected={handleFilesSelected}
                  onCancelItem={handleCancelItem}
                  autoOpenChat={autoOpenChat}
                  onToggleAutoOpen={() => setAutoOpenChat((v) => !v)}
                  onOpenLatestChat={() => setView("chat")}
                  hasSelectedPolicy={Boolean(selectedPolicy)}
                />
              </div>
            </div>
          </div>
        ) : view === "compare" ? (
          <ComparePoliciesView
            policies={policies}
            onGoUpload={() => setView("upload")}
          />
        ) : selectedPolicy ? (
          <PolicyChatView
            policy={selectedPolicy}
            localFileUrl={localFileUrls[selectedPolicy.id]}
            onBack={() => setView("upload")}
          />
        ) : null}
      </main>
    </div>
  );
}
