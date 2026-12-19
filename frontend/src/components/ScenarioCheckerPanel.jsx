import { useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ClipboardCheck,
  HelpCircle,
  SearchCheck,
  Sparkles,
} from "lucide-react";
import { checkScenario } from "../lib/api";

const EXAMPLE_SCENARIOS = [
  "I broke my ankle while traveling abroad — am I covered?",
  "My flight was delayed by 6 hours due to bad weather.",
  "I need treatment for a pre-existing health condition.",
];

const VERDICT_STYLES = {
  Covered: {
    badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
    icon: CheckCircle2,
    iconColor: "text-emerald-600",
  },
  Excluded: {
    badge: "bg-rose-100 text-rose-800 border-rose-200",
    icon: Ban,
    iconColor: "text-rose-600",
  },
  "Depends on Conditions": {
    badge: "bg-amber-100 text-amber-800 border-amber-200",
    icon: AlertTriangle,
    iconColor: "text-amber-600",
  },
  "Not Mentioned": {
    badge: "bg-slate-100 text-slate-700 border-slate-200",
    icon: HelpCircle,
    iconColor: "text-slate-500",
  },
};

export default function ScenarioCheckerPanel({ policyId, onSelectPage }) {
  const [scenario, setScenario] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);

  const handleCheck = async (textToCheck) => {
    const query = (textToCheck ?? scenario).trim();
    if (!query || loading) return;
    if (textToCheck) setScenario(textToCheck);

    setLoading(true);
    setError(null);
    try {
      const data = await checkScenario(policyId, query);
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const verdictStyle =
    VERDICT_STYLES[result?.verdict] || VERDICT_STYLES["Depends on Conditions"];
  const VerdictIcon = verdictStyle.icon;

  return (
    <div className="space-y-4">
      {/* Input Box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleCheck();
        }}
        className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
      >
        <label className="mb-1.5 block text-xs font-semibold text-slate-700">
          Describe your real-life situation
        </label>
        <textarea
          rows={3}
          value={scenario}
          onChange={(e) => setScenario(e.target.value)}
          placeholder="Example: My luggage was lost at the airport for 24 hours..."
          className="w-full resize-none rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-sky-400"
        />

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {EXAMPLE_SCENARIOS.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => handleCheck(ex)}
                className="cursor-pointer rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 transition hover:border-sky-300 hover:text-sky-700"
              >
                {ex}
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={scenario.trim().length < 4 || loading}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <SearchCheck className="h-3.5 w-3.5" />
            {loading ? "Checking..." : "Check Coverage"}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading && (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-100 bg-slate-50 p-4 text-xs font-medium text-sky-600">
          <Sparkles className="h-4 w-4 animate-pulse" />
          Checking policy rules and exclusions for your situation...
        </div>
      )}

      {result && !loading && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs"
        >
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${verdictStyle.badge}`}
            >
              <VerdictIcon className={`h-3.5 w-3.5 ${verdictStyle.iconColor}`} />
              {result.verdict}
            </span>
          </div>

          <p className="text-sm leading-relaxed text-slate-700">
            {result.plain_english_reason}
          </p>

          {result.key_clauses?.length > 0 && (
            <div className="border-t border-slate-100 pt-3">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                Matching Clauses
              </p>
              <ul className="space-y-1.5">
                {result.key_clauses.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start justify-between gap-2 text-xs text-slate-600"
                  >
                    <span>• {item.point}</span>
                    <button
                      type="button"
                      onClick={() => onSelectPage(item.page_number)}
                      className="shrink-0 cursor-pointer rounded-md bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700 hover:bg-sky-200"
                    >
                      p. {item.page_number}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.documents_needed?.length > 0 && (
            <div className="border-t border-slate-100 pt-3">
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                <ClipboardCheck className="h-3.5 w-3.5 text-sky-500" />
                Documents Needed
              </p>
              <ul className="space-y-1 text-xs text-slate-600">
                {result.documents_needed.map((doc, idx) => (
                  <li key={idx}>• {doc}</li>
                ))}
              </ul>
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
}
