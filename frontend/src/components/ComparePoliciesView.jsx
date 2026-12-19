import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { AlertCircle, ArrowLeftRight, FileText, Sparkles } from "lucide-react";
import { comparePolicies } from "../lib/api";

export default function ComparePoliciesView({ policies, onGoUpload }) {
  const [policyAId, setPolicyAId] = useState(policies[0]?.id || "");
  const [policyBId, setPolicyBId] = useState(policies[1]?.id || "");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!policyAId && policies[0]) setPolicyAId(policies[0].id);
    if (!policyBId && policies[1]) setPolicyBId(policies[1].id);
  }, [policies, policyAId, policyBId]);

  const handleCompare = async () => {
    if (!policyAId || !policyBId || loading) return;
    setLoading(true);
    setError(null);
    try {
      const data = await comparePolicies(policyAId, policyBId);
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  if (policies.length < 2) {
    return (
      <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-200/80 bg-white p-12 text-center shadow-sm">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-600">
          <ArrowLeftRight className="h-6 w-6" />
        </div>
        <h2 className="mt-3 text-lg font-bold text-slate-900">
          Upload at least 2 policies to compare
        </h2>
        <p className="mt-1 max-w-md text-sm text-slate-500">
          You currently have {policies.length} {policies.length === 1 ? "policy" : "policies"}. Upload a second PDF to compare coverage, exclusions, and limits side-by-side.
        </p>
        <button
          type="button"
          onClick={onGoUpload}
          className="mt-5 cursor-pointer rounded-2xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
        >
          Go to Upload
        </button>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5"
    >
      {/* Selector Bar */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Policy A
              </label>
              <select
                value={policyAId}
                onChange={(e) => setPolicyAId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
              >
                {policies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.filename} ({p.page_count}p)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Policy B
              </label>
              <select
                value={policyBId}
                onChange={(e) => setPolicyBId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
              >
                {policies.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.filename} ({p.page_count}p)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCompare}
            disabled={loading || policyAId === policyBId}
            className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-slate-900 px-6 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowLeftRight className="h-4 w-4" />
            {loading ? "Comparing..." : "Compare Side-by-Side"}
          </button>
        </div>

        {policyAId === policyBId && (
          <p className="mt-2.5 text-xs text-amber-600">
            Select two different policies to compare.
          </p>
        )}

        {error && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        )}
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-3 rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-600">
            <Sparkles className="h-4 w-4 animate-pulse" />
            Comparing both policies in plain English...
          </div>
          <div className="h-16 animate-pulse rounded-2xl bg-slate-100" />
          <div className="h-48 animate-pulse rounded-2xl bg-slate-100" />
        </div>
      )}

      {/* Results Table */}
      {result && !loading && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-sky-200/70 bg-sky-50/70 p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-sky-800">
              Plain-English Takeaway
            </p>
            <p className="mt-1 text-sm leading-relaxed text-slate-700">
              {result.overall_takeaway}
            </p>
          </div>

          <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/80">
                    <th className="w-44 px-5 py-3.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                      Aspect
                    </th>
                    <th className="px-5 py-3.5 text-xs font-bold text-slate-800">
                      <span className="inline-flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 text-sky-500" />
                        {result.policy_a_name}
                      </span>
                    </th>
                    <th className="px-5 py-3.5 text-xs font-bold text-slate-800">
                      <span className="inline-flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 text-emerald-500" />
                        {result.policy_b_name}
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.rows.map((row, idx) => (
                    <tr key={idx} className="align-top hover:bg-slate-50/40">
                      <td className="px-5 py-4 text-xs font-bold text-slate-800">
                        {row.aspect}
                      </td>
                      <td className="px-5 py-4 text-xs leading-relaxed text-slate-600">
                        <p>{row.policy_a_summary}</p>
                        {row.policy_a_pages?.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {row.policy_a_pages.map((p) => (
                              <span
                                key={p}
                                className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700"
                              >
                                p. {p}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-4 text-xs leading-relaxed text-slate-600">
                        <p>{row.policy_b_summary}</p>
                        {row.policy_b_pages?.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {row.policy_b_pages.map((p) => (
                              <span
                                key={p}
                                className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700"
                              >
                                p. {p}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
