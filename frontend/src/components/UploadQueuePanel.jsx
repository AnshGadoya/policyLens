import { useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, FileText, FolderOpen, ShieldCheck, Sparkles, X } from "lucide-react";

function formatBytes(bytes) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function UploadQueuePanel({
  queue,
  onFilesSelected,
  onCancelItem,
  autoOpenChat,
  onToggleAutoOpen,
  onOpenLatestChat,
  hasSelectedPolicy,
}) {
  const inputRef = useRef(null);

  const totalCount = queue.length;
  const doneCount = queue.filter((item) => item.status === "done").length;
  const uploadingCount = queue.filter(
    (item) => item.status === "uploading" || item.status === "processing"
  ).length;
  const errorCount = queue.filter((item) => item.status === "error").length;

  const overallProgress =
    totalCount === 0
      ? 0
      : Math.round(queue.reduce((sum, item) => sum + item.progress, 0) / totalCount);

  const isUploading = uploadingCount > 0;
  const allDone = totalCount > 0 && doneCount === totalCount && errorCount === 0;

  return (
    <div className="flex h-full flex-col justify-between rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <div>
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isUploading
                ? "Uploading policies"
                : allDone
                ? "All policies indexed"
                : "Upload policies"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              PDF documents · Page-level RAG
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            Encrypted
          </span>
        </div>

        {/* Queue or Empty State */}
        <div className="mt-4">
          {queue.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-100 bg-slate-50/70 px-4 py-8 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-500">
                <FileText className="h-6 w-6" />
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-800">
                Policy documents
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Health, travel, auto, or any text PDF
              </p>
            </div>
          ) : (
            <div className="max-h-[260px] space-y-2.5 overflow-y-auto pr-1">
              <AnimatePresence>
                {queue.map((item) => (
                  <motion.div
                    key={item.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: 16 }}
                    className="group rounded-2xl border border-slate-100 bg-slate-50/70 p-3"
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-500">
                          <FileText className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-800">
                            {item.file.name}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {formatBytes(item.file.size)}
                            {item.result
                              ? ` · ${item.result.page_count} pages · ${item.result.chunk_count} chunks`
                              : item.status === "processing"
                              ? " · Embedding with Gemini..."
                              : item.status === "error"
                              ? ` · ${item.error}`
                              : ""}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0">
                        {item.status === "done" ? (
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white">
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          </span>
                        ) : item.status === "error" ? (
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-600">
                            Failed
                          </span>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-600">
                              {item.progress}%
                            </span>
                            <button
                              type="button"
                              onClick={() => onCancelItem(item.id)}
                              className="hidden rounded-full bg-rose-50 p-1 text-rose-500 hover:bg-rose-100 group-hover:inline-flex"
                              title="Cancel"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${item.progress}%` }}
                        transition={{ ease: "easeOut", duration: 0.25 }}
                        className={`h-full rounded-full ${
                          item.status === "error"
                            ? "bg-rose-500"
                            : item.status === "done"
                            ? "bg-emerald-500"
                            : "bg-sky-500"
                        }`}
                      />
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          )}

          {/* Auto-open Q&A toggle */}
          <div className="mt-4 flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50/60 px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  Auto-open Q&A
                </p>
                <p className="text-[11px] text-slate-400">
                  Jump to chat when ready
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onToggleAutoOpen}
              className={`relative h-6 w-11 rounded-full transition-colors ${
                autoOpenChat ? "bg-sky-500" : "bg-slate-200"
              }`}
            >
              <span
                className={`block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                  autoOpenChat ? "translate-x-5" : "translate-x-0.5"
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Animated Liquid-Fill Primary CTA Button */}
      <div className="mt-5">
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

        {isUploading ? (
          <div className="relative flex h-12 w-full items-center justify-between overflow-hidden rounded-2xl bg-sky-100 px-4 text-sm font-semibold text-sky-950">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${overallProgress}%` }}
              transition={{ ease: "easeOut", duration: 0.25 }}
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-sky-500 to-blue-600"
            />
            <span className="relative z-10 text-white drop-shadow-xs">
              {overallProgress >= 75
                ? "Indexing chunks..."
                : `Uploading ${doneCount + 1} of ${totalCount}`}
            </span>
            <span className="relative z-10 text-white drop-shadow-xs">
              {overallProgress}%
            </span>
          </div>
        ) : allDone && hasSelectedPolicy ? (
          <button
            type="button"
            onClick={onOpenLatestChat}
            className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 text-sm font-semibold text-white shadow-md shadow-sky-500/25 transition hover:brightness-105"
          >
            <Check className="h-4 w-4 stroke-[2.5]" />
            Done · Ask Policy Questions
          </button>
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-slate-900 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99]"
          >
            <FolderOpen className="h-4 w-4" />
            Browse Files
          </button>
        )}
      </div>
    </div>
  );
}
