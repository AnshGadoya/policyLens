import { useState } from "react";
import { motion } from "framer-motion";
import {
  Ban,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  RefreshCw,
  Sparkles,
} from "lucide-react";

const SECTIONS = [
  {
    key: "covered",
    title: "What's Covered",
    icon: CheckCircle2,
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200/70",
    iconClass: "text-emerald-600",
  },
  {
    key: "exclusions",
    title: "Key Exclusions",
    icon: Ban,
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200/70",
    iconClass: "text-rose-600",
  },
  {
    key: "limits_and_waiting",
    title: "Limits & Waiting Periods",
    icon: Clock,
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200/70",
    iconClass: "text-amber-600",
  },
  {
    key: "claim_process",
    title: "How to Claim",
    icon: ClipboardList,
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200/70",
    iconClass: "text-sky-600",
  },
];

export default function PolicyBriefPanel({
  brief,
  loading,
  error,
  onGenerate,
  onSelectPage,
  filename,
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!brief) return;
    const lines = [`# Policy Brief: ${filename}`, "", brief.summary, ""];
    for (const section of SECTIONS) {
      const items = brief[section.key] || [];
      if (items.length === 0) continue;
      lines.push(`## ${section.title}`);
      for (const item of items) {
        lines.push(`- ${item.point} [p. ${item.page_number}]`);
      }
      lines.push("");
    }
    await navigator.clipboard.writeText(lines.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (loading) {
    return (
      <div className="space-y-3 py-2">
        <div className="flex items-center gap-2 text-xs font-medium text-sky-600">
          <Sparkles className="h-4 w-4 animate-pulse" />
          Extracting coverage, exclusions, limits, and claim steps...
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-36 animate-pulse rounded-2xl border border-slate-100 bg-slate-50 p-4"
            >
              <div className="h-4 w-28 rounded bg-slate-200" />
              <div className="mt-3 space-y-2">
                <div className="h-3 w-full rounded bg-slate-200/80" />
                <div className="h-3 w-4/5 rounded bg-slate-200/80" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50/50 p-6 text-center">
        <p className="text-sm font-medium text-rose-700">{error}</p>
        <button
          type="button"
          onClick={onGenerate}
          className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Try Again
        </button>
      </div>
    );
  }

  if (!brief) {
    return (
      <div className="flex h-full flex-col items-center justify-center text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
          <Sparkles className="h-6 w-6" />
        </div>
        <h3 className="mt-3 text-base font-semibold text-slate-900">
          Plain-English Summary
        </h3>
        <p className="mt-1 max-w-sm text-xs text-slate-500">
          Explains coverage, exclusions, limits, and claim steps in simple, everyday language.
        </p>
        <button
          type="button"
          onClick={onGenerate}
          className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-2xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
        >
          <Sparkles className="h-4 w-4" />
          Explain This Policy
        </button>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4"
    >
      {/* Overview + Copy */}
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4 sm:flex-row sm:items-start">
        <p className="text-xs leading-relaxed text-slate-700">{brief.summary}</p>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copy Summary
            </>
          )}
        </button>
      </div>

      {/* 4 Structured Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {SECTIONS.map((section) => {
          const Icon = section.icon;
          const items = brief[section.key] || [];
          return (
            <div
              key={section.key}
              className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs"
            >
              <div className="mb-2.5 flex items-center gap-2">
                <Icon className={`h-4 w-4 ${section.iconClass}`} />
                <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  {section.title}
                </h4>
              </div>

              {items.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Not mentioned in sampled sections.
                </p>
              ) : (
                <ul className="space-y-2">
                  {items.map((item, idx) => (
                    <li
                      key={idx}
                      className="flex items-start justify-between gap-2 text-xs leading-relaxed text-slate-600"
                    >
                      <span>• {item.point}</span>
                      <button
                        type="button"
                        onClick={() => onSelectPage(item.page_number)}
                        className={`shrink-0 cursor-pointer rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition hover:brightness-95 ${section.badgeClass}`}
                        title={`Jump to page ${item.page_number}`}
                      >
                        p. {item.page_number}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </motion.div>
  );
}
