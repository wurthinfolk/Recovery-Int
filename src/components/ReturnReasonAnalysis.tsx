import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  ExternalLink,
  CheckCircle2,
  Clock,
  History,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import { ReasonSummary, ChequeRecord } from '../types';
import {
  formatLKR,
  formatCompactLKR,
  calculatePareto,
  aggregateReasonIntelligence,
  isOutstandingCheque,
  getChequeOutstandingAmount,
  normalizeReason,
} from '../services/analytics';

export type ReasonAnalysisMode = 'OUTSTANDING' | 'ALL';

interface ReturnReasonAnalysisProps {
  records: ChequeRecord[];
  onSelectCheque: (record: ChequeRecord) => void;
  onFilterByReason: (reason: string, onlyOutstanding?: boolean) => void;
}

export const ReturnReasonAnalysis: React.FC<ReturnReasonAnalysisProps> = ({
  records,
  onSelectCheque,
  onFilterByReason,
}) => {
  const [viewMode, setViewMode] = useState<ReasonAnalysisMode>('OUTSTANDING');
  const [selectedReason, setSelectedReason] = useState<ReasonSummary | null>(null);

  const outstandingRecords = useMemo(
    () => records.filter(isOutstandingCheque),
    [records]
  );

  const allReasons = useMemo(
    () => aggregateReasonIntelligence(records, 'TOTAL_AMOUNT'),
    [records]
  );

  const outstandingReasons = useMemo(
    () => aggregateReasonIntelligence(outstandingRecords, 'UNRECOVERED_AMOUNT'),
    [outstandingRecords]
  );

  const activeReasons = viewMode === 'OUTSTANDING' ? outstandingReasons : allReasons;
  const activeRecords = viewMode === 'OUTSTANDING' ? outstandingRecords : records;

  const paretoReasons = useMemo(
    () => calculatePareto(activeReasons, (r) => r.totalValue),
    [activeReasons]
  );

  const summaryStats = useMemo(() => {
    const allTotalValue = records.reduce((s, r) => s + (r.amount || 0), 0);
    const outstandingTotalValue = outstandingRecords.reduce(
      (s, r) => s + getChequeOutstandingAmount(r),
      0
    );
    const clearedValue = records.reduce(
      (s, r) =>
        s +
        (r.recoveredAmount ||
          (r.recoveryStatus === 'RECOVERED' ? r.amount || 0 : 0)),
      0
    );
    const clearedCount = Math.max(0, records.length - outstandingRecords.length);
    const clearancePct = allTotalValue > 0 ? (clearedValue / allTotalValue) * 100 : 0;

    return {
      allCount: records.length,
      allTotalValue,
      outstandingCount: outstandingRecords.length,
      outstandingTotalValue,
      clearedCount,
      clearedValue,
      clearancePct,
    };
  }, [records, outstandingRecords]);

  const selectedCheques = useMemo(() => {
    if (!selectedReason) return [];
    return activeRecords
      .filter(
        (r) =>
          (r.normalizedReason || normalizeReason(r.returnReason)) ===
          selectedReason.normalizedReason
      )
      .sort((a, b) =>
        viewMode === 'OUTSTANDING'
          ? getChequeOutstandingAmount(b) - getChequeOutstandingAmount(a)
          : (b.amount || 0) - (a.amount || 0)
      );
  }, [selectedReason, activeRecords, viewMode]);

  const handleModeChange = (mode: ReasonAnalysisMode) => {
    setViewMode(mode);
    setSelectedReason(null);
  };

  const COLORS = ['#CC0000', '#1E293B', '#475569', '#64748B', '#94A3B8', '#CBD5E1', '#E2E8F0'];

  return (
    <div className="space-y-5">
      {/* Scope Header & Outstanding / Historical Toggle */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900 tracking-tight">
                Return Reason Scope
              </h2>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${
                  viewMode === 'OUTSTANDING'
                    ? 'bg-red-50 text-red-700 border border-red-200'
                    : 'bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                {viewMode === 'OUTSTANDING'
                  ? 'Up-to-Date Outstanding Only'
                  : 'All Historical Data'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {viewMode === 'OUTSTANDING'
                ? 'Showing active unrecovered exposure after clearing recovered & settled cheques.'
                : 'Showing all past and current returned cheques combined for full historical root-cause reference.'}
            </p>
          </div>

          {/* Toggle Switch */}
          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200 self-start lg:self-auto"
            role="group"
            aria-label="Return reason analysis scope toggle"
          >
            <button
              type="button"
              onClick={() => handleModeChange('OUTSTANDING')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
                viewMode === 'OUTSTANDING'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Current Outstanding (Up-to-Date)</span>
              <span
                className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                  viewMode === 'OUTSTANDING'
                    ? 'bg-red-600 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {summaryStats.outstandingCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleModeChange('ALL')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
                viewMode === 'ALL'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>All Past Data (Historical)</span>
              <span
                className={`font-mono text-[10px] px-1.5 py-0.5 rounded ${
                  viewMode === 'ALL'
                    ? 'bg-slate-700 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                {summaryStats.allCount}
              </span>
            </button>
          </div>
        </div>

        {/* Reconciliation Strip: All Past vs Cleared vs Current Outstanding */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1 border-t border-slate-100">
          <button
            type="button"
            onClick={() => handleModeChange('OUTSTANDING')}
            className={`text-left p-3 rounded-lg border transition-colors ${
              viewMode === 'OUTSTANDING'
                ? 'bg-red-50/50 border-red-300 ring-1 ring-red-200'
                : 'bg-slate-50/70 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span>Current Outstanding (Active)</span>
              <span className="font-mono text-red-700">{outstandingReasons.length} reasons</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-sm font-bold font-mono tabular-nums text-red-700">
                {formatLKR(summaryStats.outstandingTotalValue)}
              </span>
              <span className="text-[11px] text-slate-500 font-mono">
                {summaryStats.outstandingCount} cheques
              </span>
            </div>
          </button>

          <div className="p-3 rounded-lg border border-slate-200 bg-emerald-50/40">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Cleared / Recovered
              </span>
              <span className="font-mono text-emerald-700">
                {summaryStats.clearancePct.toFixed(1)}% cleared
              </span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-sm font-bold font-mono tabular-nums text-emerald-700">
                {formatLKR(summaryStats.clearedValue)}
              </span>
              <span className="text-[11px] text-slate-500 font-mono">
                {summaryStats.clearedCount} cheques
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleModeChange('ALL')}
            className={`text-left p-3 rounded-lg border transition-colors ${
              viewMode === 'ALL'
                ? 'bg-slate-900/5 border-slate-400 ring-1 ring-slate-300'
                : 'bg-slate-50/70 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span>All Returns (Past + Current)</span>
              <span className="font-mono text-slate-700">{allReasons.length} reasons</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                {formatLKR(summaryStats.allTotalValue)}
              </span>
              <span className="text-[11px] text-slate-500 font-mono">
                {summaryStats.allCount} cheques
              </span>
            </div>
          </button>
        </div>
      </div>

      {/* Empty State when Current Outstanding is 0 */}
      {paretoReasons.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-lg p-8 text-center space-y-3 shadow-2xs">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-900">
              {viewMode === 'OUTSTANDING'
                ? 'No Outstanding Cheques Remaining in Current Scope'
                : 'No Returned Cheques Match Current Filters'}
            </h3>
            <p className="text-xs text-slate-500">
              {viewMode === 'OUTSTANDING' && records.length > 0
                ? 'All returned cheques in the current filter scope have been cleared or recovered.'
                : 'Adjust your Top Bar date or organization filters to inspect return reasons.'}
            </p>
          </div>
          {viewMode === 'OUTSTANDING' && records.length > 0 && (
            <button
              type="button"
              onClick={() => handleModeChange('ALL')}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md transition-colors"
            >
              Switch to All Past Data ({records.length})
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Top Reason Chart & Overview */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
              <div className="mb-4">
                <h3 className="text-sm font-bold text-slate-900 tracking-tight">
                  {viewMode === 'OUTSTANDING'
                    ? 'Current Unrecovered Exposure by Normalized Reason'
                    : 'Historical Return Value Distribution by Normalized Reason'}
                </h3>
                <p className="text-xs text-slate-500">
                  {viewMode === 'OUTSTANDING'
                    ? 'Bar represents active remaining exposure in LKR after excluding recovered cheques; click bar to inspect.'
                    : 'Bar represents total historical returned value in LKR; click bar to inspect underlying records.'}
                </p>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={paretoReasons}
                    margin={{ top: 10, right: 20, left: 20, bottom: 40 }}
                    onClick={(e: any) => {
                      if (e && e.activePayload && e.activePayload[0]) {
                        const r = e.activePayload[0].payload as ReasonSummary;
                        setSelectedReason(r);
                      }
                    }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis
                      dataKey="normalizedReason"
                      tick={{ fontSize: 10 }}
                      interval={0}
                      angle={-20}
                      textAnchor="end"
                    />
                    <YAxis
                      tick={{ fontSize: 10 }}
                      tickFormatter={(val) => formatCompactLKR(val)}
                    />
                    <Tooltip
                      formatter={(val: any) => [
                        formatLKR(Number(val)),
                        viewMode === 'OUTSTANDING' ? 'Outstanding Exposure' : 'Returned Value',
                      ]}
                      labelStyle={{ fontWeight: 'bold', fontSize: 12 }}
                    />
                    <Bar dataKey="totalValue" radius={[4, 4, 0, 0]}>
                      {paretoReasons.map((_, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Root Cause Key Takeaway */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-red-600 bg-red-100/60 px-2 py-0.5 rounded">
                  {viewMode === 'OUTSTANDING'
                    ? 'Up-to-Date Active Exposure'
                    : 'Historical Root Cause Intelligence'}
                </span>
                <h4 className="text-base font-bold text-slate-900 mt-2">
                  {viewMode === 'OUTSTANDING'
                    ? 'Dominant Current Unrecovered Reasons'
                    : 'Dominant Return Failure Modes'}
                </h4>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  {viewMode === 'OUTSTANDING'
                    ? 'Reflects only open unrecovered cheques right now after clearing settled recoveries, showing where collection risk remains.'
                    : 'Standardized grouping normalizes variations like "RD", "Refer to Drawer", and "Insufficient funds" across all historical returns.'}
                </p>

                {activeReasons.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Top Cause:</span>
                      <strong className="text-slate-900 text-right">
                        {activeReasons[0].normalizedReason}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">
                        {viewMode === 'OUTSTANDING'
                          ? 'Primary Unrecovered Value:'
                          : 'Primary Cause Value:'}
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        {formatLKR(activeReasons[0].totalValue)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">
                        {viewMode === 'OUTSTANDING'
                          ? 'Share of Open Exposure:'
                          : 'Share of Total Returns:'}
                      </span>
                      <span className="font-semibold text-red-600">
                        {activeReasons[0].shareOfTotalValue.toFixed(1)}% of{' '}
                        {viewMode === 'OUTSTANDING' ? 'open balance' : 'all value'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Affected Customers:</span>
                      <span className="font-semibold text-slate-800">
                        {activeReasons[0].customerCount}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (activeReasons[0]) {
                    onFilterByReason(
                      activeReasons[0].normalizedReason,
                      viewMode === 'OUTSTANDING'
                    );
                  }
                }}
                className="mt-4 w-full py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-md transition-colors text-center"
              >
                {viewMode === 'OUTSTANDING'
                  ? 'Filter Register by Top Outstanding Reason'
                  : 'Filter Register by Primary Reason'}
              </button>
            </div>
          </div>

          {/* Detailed Reason Table */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-2xs">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-bold text-xs text-slate-800 uppercase tracking-wider">
                {viewMode === 'OUTSTANDING'
                  ? 'Current Outstanding Return Reason Matrix & Pareto Analysis'
                  : 'Historical Return Reason Matrix & Pareto Analysis'}
              </h4>
              <span className="text-xs text-slate-500 font-mono">
                {activeReasons.length} categories · {activeRecords.length}{' '}
                {viewMode === 'OUTSTANDING' ? 'open cheques' : 'total cheques'}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="bg-slate-100/60 border-b border-slate-200 text-slate-700 font-semibold">
                    <th className="py-2.5 px-3">Normalized Reason</th>
                    <th className="py-2.5 px-2 text-right">
                      {viewMode === 'OUTSTANDING' ? 'Open Count' : 'Total Count'}
                    </th>
                    <th className="py-2.5 px-2 text-right">
                      {viewMode === 'OUTSTANDING' ? 'Outstanding (LKR)' : 'Total Value (LKR)'}
                    </th>
                    <th className="py-2.5 px-2 text-right">
                      {viewMode === 'OUTSTANDING' ? 'Average (LKR)' : 'Unrecovered (LKR)'}
                    </th>
                    <th className="py-2.5 px-2 text-right">
                      {viewMode === 'OUTSTANDING' ? 'Share of Exposure' : 'Share of Value'}
                    </th>
                    <th className="py-2.5 px-2 text-right">Pareto %</th>
                    <th className="py-2.5 px-2 text-center">Customers</th>
                    <th className="py-2.5 px-2 text-center">Repeat Occurrence</th>
                    <th className="py-2.5 px-3 text-center">Drill-down</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paretoReasons.map((res) => (
                    <tr
                      key={res.normalizedReason}
                      onClick={() => setSelectedReason(res)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors group"
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900 group-hover:text-red-600 transition-colors">
                          {res.normalizedReason}
                        </div>
                        {res.originalVariations.length > 1 && (
                          <div className="text-[10px] text-slate-400 truncate max-w-[240px]">
                            Variants: {res.originalVariations.join(', ')}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                        {res.count}
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatLKR(res.totalValue)}
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600">
                        {viewMode === 'OUTSTANDING' ? (
                          formatLKR(res.averageAmount)
                        ) : (res.unrecoveredValue || 0) > 0 ? (
                          <span className="text-red-600 font-semibold">
                            {formatLKR(res.unrecoveredValue || 0)}
                          </span>
                        ) : (
                          <span className="text-emerald-600 font-medium">Cleared</span>
                        )}
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-800">
                        {res.shareOfTotalValue.toFixed(1)}%
                      </td>

                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-500">
                        {res.cumulativePct}%
                      </td>

                      <td className="py-2.5 px-2 text-center font-mono tabular-nums text-slate-700">
                        {res.customerCount}
                      </td>

                      <td className="py-2.5 px-2 text-center font-mono tabular-nums">
                        {res.repeatCustomerOccurrenceCount > 0 ? (
                          <span className="text-red-600 font-semibold bg-red-50 px-1.5 py-0.5 rounded border border-red-200 text-[10px]">
                            {res.repeatCustomerOccurrenceCount} CX
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[10px]">0</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedReason(res);
                          }}
                          className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-red-600 hover:bg-slate-100 rounded inline-flex items-center gap-1"
                        >
                          <span>Drill-down</span>
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Drill-Down Cheques for Reason */}
      {selectedReason && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {selectedReason.normalizedReason}
                </h3>
                <div className="text-xs text-slate-500 mt-0.5">
                  {selectedReason.count}{' '}
                  {viewMode === 'OUTSTANDING' ? 'outstanding' : 'historical'} cheque records totaling{' '}
                  {formatLKR(selectedReason.totalValue)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReason(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4">
              <div className="border border-slate-200 rounded overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-2 px-2.5">Date</th>
                      <th className="py-2 px-2.5">Customer</th>
                      <th className="py-2 px-2.5">Cheque Ref</th>
                      <th className="py-2 px-2.5 text-right">Amount (LKR)</th>
                      <th className="py-2 px-2.5">Status</th>
                      <th className="py-2 px-2.5 text-right">Unrecovered</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedCheques.map((chq) => {
                      const unrec = getChequeOutstandingAmount(chq);
                      return (
                        <tr
                          key={chq.id}
                          onClick={() => {
                            setSelectedReason(null);
                            onSelectCheque(chq);
                          }}
                          className="hover:bg-slate-50 cursor-pointer transition-colors"
                        >
                          <td className="py-2 px-2.5 font-mono text-[11px] text-slate-600">
                            {chq.datePosted}
                          </td>
                          <td className="py-2 px-2.5 font-semibold text-slate-900">
                            {chq.cxName} ({chq.cxNumber})
                          </td>
                          <td className="py-2 px-2.5 font-mono text-slate-700">
                            {chq.description}
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                            {formatLKR(chq.amount)}
                          </td>
                          <td className="py-2 px-2.5 text-[10px]">
                            <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800">
                              {chq.recoveryStatus.replace(/_/g, ' ')}
                            </span>
                          </td>
                          <td className="py-2 px-2.5 text-right font-mono tabular-nums text-red-600">
                            {unrec > 0 ? formatLKR(unrec) : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex items-center justify-between px-6 py-3 border-t border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => {
                  onFilterByReason(
                    selectedReason.normalizedReason,
                    viewMode === 'OUTSTANDING'
                  );
                  setSelectedReason(null);
                }}
                className="text-xs font-semibold text-red-600 hover:text-red-700 flex items-center gap-1"
              >
                <span>
                  Filter Register by {selectedReason.normalizedReason}
                  {viewMode === 'OUTSTANDING' ? ' (Outstanding)' : ''}
                </span>
                <ExternalLink className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedReason(null)}
                className="px-4 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
