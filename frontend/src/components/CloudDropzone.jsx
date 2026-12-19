import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Check,
  FileText,
  Loader2,
  MessageSquareText,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";

function FlyingPdfCard({ index }) {
  const xOffset = (index % 3 - 1) * 42;
  return (
    <motion.div
      initial={{ opacity: 0, y: 74, x: xOffset, scale: 0.9, rotate: (index % 2 === 0 ? -6 : 6) }}
      animate={{
        opacity: [0, 1, 1, 0],
        y: [74, 34, 6, -12],
        x: [xOffset, xOffset * 0.45, 0, 0],
        scale: [0.92, 1, 0.72, 0.35],
        rotate: [index % 2 === 0 ? -6 : 6, 0, 0, 0],
      }}
      transition={{
        duration: 1.5,
        repeat: Infinity,
        delay: index * 0.42,
        ease: "easeInOut",
      }}
      className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
    >
      <div className="flex h-14 w-11 flex-col items-center justify-between rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg shadow-sky-500/15">
        <div className="w-full space-y-1">
          <div className="h-1 w-6 rounded-full bg-slate-200" />
          <div className="h-1 w-7 rounded-full bg-slate-200" />
          <div className="h-1 w-5 rounded-full bg-slate-200" />
        </div>
        <span className="rounded bg-rose-500 px-1 py-0.5 text-[7px] font-bold tracking-wide text-white">
          PDF
        </span>
      </div>
    </motion.div>
  );
}

export default function CloudDropzone({
  onFilesSelected,
  uploadPhase, // 'idle' | 'uploading' | 'done'
  policies,
  policiesLoading = false,
  sampleLoading = false,
  onLoadSample,
  selectedPolicyId,
  newPolicyIds,
  onSelectPolicy,
  onDeletePolicy,
}) {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files || []).filter((f) =>
      f.name.toLowerCase().endsWith(".pdf")
    );
    if (files.length > 0) onFilesSelected(files);
  };

  const isUploading = uploadPhase === "uploading";
  const isDone = uploadPhase === "done";

  return (
    <div className="flex flex-col gap-5">
      {/* Main Animated Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={`bg-soft-dots relative flex min-h-[340px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-3xl border-2 border-dashed transition-all duration-300 ${
          isDragging
            ? "border-sky-400 bg-sky-50/70 shadow-lg shadow-sky-500/10"
            : isDone
            ? "border-emerald-300 bg-emerald-50/30"
            : "border-slate-200/90 bg-white/80 hover:border-sky-300 hover:bg-sky-50/30"
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            if (files.length > 0) onFilesSelected(files);
            e.target.value = "";
          }}
        />

        {/* Top floating status pill */}
        <div className="absolute left-5 top-5 flex items-center gap-2 rounded-full border border-slate-200/80 bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-600 shadow-xs backdrop-blur">
          <span
            className={`h-2 w-2 rounded-full ${
              isUploading
                ? "animate-pulse bg-sky-500"
                : isDone
                ? "bg-emerald-500"
                : "bg-slate-300"
            }`}
          />
          {isUploading
            ? "Uploading & indexing into pgvector..."
            : isDone
            ? "Policy indexed & ready for Q&A"
            : "Uploading to PolicyLens"}
        </div>

        {/* Soft radial glow behind cloud */}
        <motion.div
          animate={{
            scale: isDragging || isUploading ? 1.2 : 1,
            opacity: isDone ? 0.45 : 0.65,
          }}
          transition={{ duration: 0.5 }}
          className={`pointer-events-none absolute h-52 w-52 rounded-full blur-3xl ${
            isDone ? "bg-emerald-300/50" : "bg-sky-300/45"
          }`}
        />

        {/* 3D-style Animated Cloud */}
        <div className="relative flex h-36 w-48 items-center justify-center">
          <AnimatePresence>
            {(isUploading || isDragging) && (
              <>
                <FlyingPdfCard key="card-0" index={0} />
                <FlyingPdfCard key="card-1" index={1} />
                <FlyingPdfCard key="card-2" index={2} />
              </>
            )}
          </AnimatePresence>

          <motion.div
            key={isDone ? "done-cloud" : "upload-cloud"}
            initial={{ scale: 0.85, opacity: 0.6 }}
            animate={{
              scale: isDragging ? 1.08 : 1,
              y: isUploading ? [0, -6, 0] : [0, -4, 0],
              opacity: 1,
            }}
            transition={{
              y: { duration: 2.6, repeat: Infinity, ease: "easeInOut" },
              scale: { type: "spring", stiffness: 260, damping: 18 },
            }}
            className="relative z-10 flex items-center justify-center"
          >
            <div
              className={`flex h-24 w-32 items-center justify-center rounded-[2.2rem] shadow-2xl transition-colors duration-500 ${
                isDone
                  ? "bg-gradient-to-b from-emerald-400 to-emerald-600 shadow-emerald-500/35"
                  : "bg-gradient-to-b from-sky-400 to-blue-600 shadow-sky-500/35"
              }`}
            >
              {isDone ? (
                <motion.div
                  initial={{ scale: 0, rotate: -20 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: "spring", stiffness: 320, damping: 16 }}
                >
                  <Check className="h-11 w-11 stroke-[3] text-white" />
                </motion.div>
              ) : (
                <UploadCloud className="h-11 w-11 text-white" />
              )}
            </div>
          </motion.div>
        </div>

        {/* Copy */}
        <div className="relative z-10 mt-2 text-center">
          <p className="text-base font-semibold text-slate-800">
            {isDone
              ? "Upload complete!"
              : isUploading
              ? "Reading pages & generating Gemini embeddings..."
              : "Drag & drop policy PDFs here"}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            or <span className="font-medium text-sky-600 underline decoration-sky-300 underline-offset-2">Browse from your device</span>
          </p>
        </div>

        <span className="absolute bottom-4 right-5 text-xs font-medium text-slate-400">
          Text-based PDFs · Max 20 MB
        </span>
      </div>

      {/* Recent Policies Strip */}
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-800">Recent Policies</h3>
            {policiesLoading ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                <Loader2 className="h-3 w-3 animate-spin" />
                Loading...
              </span>
            ) : (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                {policies.length}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-700">
              <Sparkles className="h-3 w-3 text-sky-500" />
              Select a policy to chat or summarize
            </span>
            {onLoadSample && (
              <button
                type="button"
                disabled={sampleLoading}
                onClick={onLoadSample}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-2xs transition hover:border-sky-300 hover:bg-sky-50 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {sampleLoading ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin text-sky-600" />
                    Loading demo...
                  </>
                ) : (
                  <>Try Sample Policy</>
                )}
              </button>
            )}
          </div>
        </div>

        {policiesLoading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="flex animate-pulse flex-col justify-between rounded-xl border border-slate-200/70 bg-slate-50/70 p-3.5"
              >
                <div className="h-9 w-9 rounded-lg bg-slate-200/80" />
                <div className="mt-3 space-y-2">
                  <div className="h-3.5 w-3/4 rounded bg-slate-200/80" />
                  <div className="h-2.5 w-1/3 rounded bg-slate-200/60" />
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-slate-200/60 pt-2.5">
                  <div className="h-3 w-14 rounded bg-sky-100" />
                  <div className="h-3 w-3 rounded-full bg-sky-100" />
                </div>
              </div>
            ))}
          </div>
        ) : policies.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">
            No policies uploaded yet. Drop a PDF above to get started.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            <AnimatePresence>
              {policies.map((policy) => {
                const isSelected = policy.id === selectedPolicyId;
                const isNew = newPolicyIds.includes(policy.id);
                return (
                  <motion.div
                    key={policy.id}
                    layout
                    initial={{ opacity: 0, y: -12, scale: 0.94 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => onSelectPolicy(policy)}
                    className={`group relative flex cursor-pointer flex-col justify-between rounded-xl border p-3.5 transition-all ${
                      isSelected
                        ? "border-sky-400 bg-sky-50/70 ring-2 ring-sky-200/70"
                        : "border-slate-200/80 bg-slate-50/60 hover:border-sky-300 hover:bg-white hover:shadow-md hover:shadow-sky-500/10"
                    }`}
                  >
                    {isNew && (
                      <span className="absolute -right-1.5 -top-1.5 rounded-full bg-sky-500 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-xs">
                        NEW
                      </span>
                    )}

                    <div className="flex items-start justify-between gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-500 transition-transform group-hover:scale-105">
                        <FileText className="h-5 w-5" />
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeletePolicy(policy.id);
                        }}
                        title="Delete policy"
                        className="rounded-md p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 sm:opacity-0 sm:group-hover:opacity-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="mt-3">
                      <p className="truncate text-xs font-semibold text-slate-800" title={policy.filename}>
                        {policy.filename}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {policy.page_count} {policy.page_count === 1 ? "page" : "pages"}
                      </p>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-200/60 pt-2.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-600 transition-colors group-hover:text-sky-700">
                        <MessageSquareText className="h-3.5 w-3.5" />
                        Ask AI
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-sky-500 transition-transform duration-200 group-hover:translate-x-1" />
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
}
