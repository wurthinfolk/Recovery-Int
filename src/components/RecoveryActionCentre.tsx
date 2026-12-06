import React, { useMemo, useState } from 'react';
import {
  ShieldAlert,
  Clock,
  CheckCircle2,
  DollarSign,
  Search,
  X,
  AlertCircle,
  MessageSquare,
} from 'lucide-react';
import {
  ChequeRecord,
  RecoveryAction,
  RecoveryStatus,
  UserProfile,
  ActionType,
} from '../types';
import { formatLKR } from '../services/analytics';
import { canManageRecovery } from '../services/permissions';

interface RecoveryActionCentreProps {
  records: ChequeRecord[];
  recoveryActions?: RecoveryAction[];
  onSelectRecord: (record: ChequeRecord) => void;
  onLogAction: (
    record: ChequeRecord,
    actionType: ActionType,
    notes: string,
    details: {
      promisedDate?: string;
      promisedAmount?: number;
      recoveredAmount?: number;
      replacementRef?: string;
      newStatus?: RecoveryStatus;
    }
  ) => Promise<RecoveryAction | void>;
  currentUser: UserProfile;
}

type QueueTab = 'PRIORITY' | 'OVERDUE' | 'PROMISED' | 'RECOVERED' | 'ACTIONS' | 'ALL';

export const RecoveryActionCentre: React.FC<RecoveryActionCentreProps> = ({
  records,
  recoveryActions = [],
  onSelectRecord,
  onLogAction,
  currentUser,
}) => {
  const [activeTab, setActiveTab] = useState<QueueTab>('PRIORITY');
  const [customerSearch, setCustomerSearch] = useState('');
  const [actionModalRecord, setActionModalRecord] = useState<ChequeRecord | null>(null);
  const [actionType, setActionType] = useState<ActionType>('CONTACT_ATTEMPT');
  const [actionNotes, setActionNotes] = useState('');
  const [promisedDate, setPromisedDate] = useState('');
  const [promisedAmount, setPromisedAmount] = useState('');
  const [recoveredAmount, setRecoveredAmount] = useState('');
  const [replacementRef, setReplacementRef] = useState('');
  const [newStatus, setNewStatus] = useState<RecoveryStatus>('UNDER_INVESTIGATION');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    savedStatus?: RecoveryStatus;
  } | null>(null);

  const canIntervene = canManageRecovery(currentUser.role);
  const todayStr = new Date().toISOString().slice(0, 10);
  const normalizedQuery = customerSearch.trim().toLowerCase();

  // Filter by Customer Code (cxNumber) or Customer Name (cxName)
  const searchedRecords = useMemo(() => {
    if (!normalizedQuery) return records;
    return records.filter(
      (r) =>
        (r.cxNumber || '').toLowerCase().includes(normalizedQuery) ||
        (r.cxName || '').toLowerCase().includes(normalizedQuery)
    );
  }, [records, normalizedQuery]);

  // Index saved recovery actions by cheque ID (newest first)
  const actionsByChequeId = useMemo(() => {
    const map = new Map<string, RecoveryAction[]>();
    const sorted = [...recoveryActions].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
    for (const act of sorted) {
      if (!act.chequeId) continue;
      const list = map.get(act.chequeId);
      if (list) list.push(act);
      else map.set(act.chequeId, [act]);
    }
    return map;
  }, [recoveryActions]);

  const chequeMap = useMemo(() => {
    const map = new Map<string, ChequeRecord>();
    for (const r of records) {
      map.set(r.id, r);
    }
    return map;
  }, [records]);

  // Queue buckets (computed on searchedRecords so counts always reflect active customer filter)
  const unresolvedRecords = useMemo(
    () =>
      searchedRecords.filter(
        (r) => r.recoveryStatus !== 'RECOVERED' && r.recoveryStatus !== 'CLOSED_OTHER'
      ),
    [searchedRecords]
  );

  const overdueRecords = useMemo(
    () =>
      searchedRecords.filter(
        (r) =>
          r.nextFollowUpDate &&
          r.nextFollowUpDate < todayStr &&
          r.recoveryStatus !== 'RECOVERED' &&
          r.recoveryStatus !== 'CLOSED_OTHER'
      ),
    [searchedRecords, todayStr]
  );

  const promisedRecords = useMemo(
    () => searchedRecords.filter((r) => r.recoveryStatus === 'PAYMENT_PROMISED'),
    [searchedRecords]
  );

  const recoveredRecords = useMemo(
    () =>
      searchedRecords.filter(
        (r) => r.recoveryStatus === 'RECOVERED' || r.recoveryStatus === 'PARTIALLY_RECOVERED'
      ),
    [searchedRecords]
  );

  const prioritySorted = useMemo(
    () => [...unresolvedRecords].sort((a, b) => (b.priorityScore || 0) - (a.priorityScore || 0)),
    [unresolvedRecords]
  );

  const allSorted = useMemo(
    () =>
      [...searchedRecords].sort(
        (a, b) =>
          (b.priorityScore || 0) - (a.priorityScore || 0) ||
          (b.datePosted || '').localeCompare(a.datePosted || '')
      ),
    [searchedRecords]
  );

  const displayedRecords =
    activeTab === 'PRIORITY'
      ? prioritySorted
      : activeTab === 'OVERDUE'
      ? overdueRecords
      : activeTab === 'PROMISED'
      ? promisedRecords
      : activeTab === 'RECOVERED'
      ? recoveredRecords
      : allSorted;

  const matchingActions = useMemo(() => {
    const sorted = [...recoveryActions].sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
    if (!normalizedQuery) return sorted;
    return sorted.filter((act) => {
      const linked = chequeMap.get(act.chequeId);
      return (
        (act.cxNumber || '').toLowerCase().includes(normalizedQuery) ||
        (linked?.cxName || '').toLowerCase().includes(normalizedQuery) ||
        (linked?.description || '').toLowerCase().includes(normalizedQuery) ||
        (act.notes || '').toLowerCase().includes(normalizedQuery)
      );
    });
  }, [recoveryActions, normalizedQuery, chequeMap]);

  const recentFilteredActions = useMemo(() => matchingActions.slice(0, 12), [matchingActions]);

  const handleOpenActionModal = (record: ChequeRecord) => {
    setActionModalRecord(record);
    setActionType('CONTACT_ATTEMPT');
    setActionNotes('');
    setPromisedDate('');
    setPromisedAmount('');
    setRecoveredAmount('');
    setReplacementRef('');
    setNewStatus(record.recoveryStatus === 'NEW' ? 'UNDER_INVESTIGATION' : record.recoveryStatus);
    setActionError(null);
  };

  const handleActionTypeChange = (val: ActionType) => {
    if (!actionModalRecord) return;
    setActionType(val);
    setActionError(null);
    if (val === 'PAYMENT_PROMISED') {
      setNewStatus('PAYMENT_PROMISED');
      setRecoveredAmount('');
      setReplacementRef('');
    } else if (val === 'FULL_RECOVERY') {
      setNewStatus('RECOVERED');
      const suggested =
        actionModalRecord.remainingAmount > 0
          ? actionModalRecord.remainingAmount
          : actionModalRecord.amount;
      setRecoveredAmount(String(suggested));
      setPromisedDate('');
      setPromisedAmount('');
      setReplacementRef('');
    } else if (val === 'PARTIAL_PAYMENT') {
      setNewStatus('PARTIALLY_RECOVERED');
      setRecoveredAmount('');
      setPromisedDate('');
      setPromisedAmount('');
      setReplacementRef('');
    } else if (val === 'ESCALATION') {
      setNewStatus('ESCALATED');
      setPromisedDate('');
      setPromisedAmount('');
      setRecoveredAmount('');
      setReplacementRef('');
    } else if (val === 'REPLACEMENT_CHEQUE') {
      setNewStatus('AWAITING_REPLACEMENT');
      setPromisedDate('');
      setPromisedAmount('');
      setRecoveredAmount('');
    } else if (val === 'CONTACT_ATTEMPT') {
      setNewStatus(
        actionModalRecord.recoveryStatus === 'NEW'
          ? 'UNDER_INVESTIGATION'
          : actionModalRecord.recoveryStatus
      );
      setPromisedDate('');
      setPromisedAmount('');
      setRecoveredAmount('');
      setReplacementRef('');
    } else {
      setNewStatus(actionModalRecord.recoveryStatus);
      setPromisedDate('');
      setPromisedAmount('');
      setRecoveredAmount('');
      setReplacementRef('');
    }
  };

  const handleExecuteAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModalRecord) return;

    setActionError(null);
    const trimmedNotes = actionNotes.trim();
    if (!trimmedNotes) {
      setActionError('Please enter intervention notes or receipt details.');
      return;
    }

    let parsedPromisedAmount: number | undefined;
    if (actionType === 'PAYMENT_PROMISED') {
      if (!promisedDate) {
        setActionError('Please select a promised settlement date.');
        return;
      }
      if (promisedAmount.trim()) {
        const val = Number(promisedAmount);
        if (!Number.isFinite(val) || val <= 0) {
          setActionError('Promised amount must be a positive LKR value.');
          return;
        }
        parsedPromisedAmount = val;
      }
    }

    let parsedRecoveredAmount: number | undefined;
    if (actionType === 'PARTIAL_PAYMENT' || actionType === 'FULL_RECOVERY') {
      const val = Number(recoveredAmount);
      if (!Number.isFinite(val) || val <= 0) {
        setActionError('Please enter a valid positive verified recovery amount (LKR).');
        return;
      }
      parsedRecoveredAmount = val;
    }

    if (actionType === 'REPLACEMENT_CHEQUE' && !replacementRef.trim()) {
      setActionError('Please enter the replacement cheque number and bank.');
      return;
    }

    setSubmitting(true);
    try {
      await onLogAction(actionModalRecord, actionType, trimmedNotes, {
        promisedDate: actionType === 'PAYMENT_PROMISED' ? promisedDate : undefined,
        promisedAmount: parsedPromisedAmount,
        recoveredAmount: parsedRecoveredAmount,
        replacementRef: actionType === 'REPLACEMENT_CHEQUE' ? replacementRef.trim() : undefined,
        newStatus,
      });

      setActionFeedback({
        type: 'success',
        message: `Saved [${actionType.replace(/_/g, ' ')}] for ${actionModalRecord.cxName} (${actionModalRecord.cxNumber}) · Case ${actionModalRecord.description} updated to ${newStatus.replace(/_/g, ' ')}.`,
        savedStatus: newStatus,
      });
      setActionModalRecord(null);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to save recovery action. Please verify your permissions and try again.';
      setActionError(msg);
      setActionFeedback({
        type: 'error',
        message: msg,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const modalExistingActions = actionModalRecord
    ? actionsByChequeId.get(actionModalRecord.id) || []
    : [];

  return (
    <div className="space-y-6">
      {/* Feedback Banner (Success / Error) */}
      {actionFeedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs flex items-center justify-between gap-3 ${
            actionFeedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {actionFeedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{actionFeedback.message}</span>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {actionFeedback.type === 'success' && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('ACTIONS')}
                  className="text-[11px] font-bold text-emerald-900 underline hover:opacity-80"
                >
                  View Logged Interventions ({matchingActions.length})
                </button>
                {(actionFeedback.savedStatus === 'RECOVERED' ||
                  actionFeedback.savedStatus === 'PARTIALLY_RECOVERED') && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('RECOVERED')}
                    className="text-[11px] font-bold text-emerald-900 underline hover:opacity-80"
                  >
                    View Settled
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={() => setActionFeedback(null)}
              className="text-[11px] font-semibold underline hover:opacity-80"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Top Action Queue Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div
          onClick={() => setActiveTab('PRIORITY')}
          className={`p-4 rounded-lg border cursor-pointer transition-all ${
            activeTab === 'PRIORITY'
              ? 'bg-red-50/70 border-red-300 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-tight">
            <span>Critical & High Work Queue</span>
            <ShieldAlert className="w-4 h-4 text-red-600" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2 font-mono tabular-nums">
            {
              unresolvedRecords.filter(
                (r) => r.priority === 'CRITICAL' || r.priority === 'HIGH'
              ).length
            }
          </div>
          <div className="text-[11px] text-red-600 font-medium mt-1">
            {formatLKR(
              unresolvedRecords
                .filter((r) => r.priority === 'CRITICAL' || r.priority === 'HIGH')
                .reduce((s, r) => s + r.remainingAmount, 0)
            )}{' '}
            exposure ({unresolvedRecords.length} unresolved)
          </div>
        </div>

        <div
          onClick={() => setActiveTab('OVERDUE')}
          className={`p-4 rounded-lg border cursor-pointer transition-all ${
            activeTab === 'OVERDUE'
              ? 'bg-amber-50/70 border-amber-300 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-tight">
            <span>Overdue Follow-ups</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-2 font-mono tabular-nums">
            {overdueRecords.length}
          </div>
          <div className="text-[11px] text-amber-600 font-medium mt-1">
            Missed commitment deadlines
          </div>
        </div>

        <div
          onClick={() => setActiveTab('PROMISED')}
          className={`p-4 rounded-lg border cursor-pointer transition-all ${
            activeTab === 'PROMISED'
              ? 'bg-purple-50/70 border-purple-300 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-tight">
            <span>Payment Promised</span>
            <DollarSign className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-2xl font-bold text-purple-800 mt-2 font-mono tabular-nums">
            {promisedRecords.length}
          </div>
          <div className="text-[11px] text-purple-600 font-medium mt-1">
            Awaiting confirmed bank credit
          </div>
        </div>

        <div
          onClick={() => setActiveTab('RECOVERED')}
          className={`p-4 rounded-lg border cursor-pointer transition-all ${
            activeTab === 'RECOVERED'
              ? 'bg-emerald-50/70 border-emerald-300 shadow-xs'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 uppercase tracking-tight">
            <span>Settled & Partial Recoveries</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-2 font-mono tabular-nums">
            {recoveredRecords.length}
          </div>
          <div className="text-[11px] text-emerald-600 font-medium mt-1 font-mono">
            {formatLKR(searchedRecords.reduce((s, r) => s + (r.recoveredAmount || 0), 0))} verified
          </div>
        </div>
      </div>

      {/* Action Table Section */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-2xs">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-sm text-slate-900 tracking-tight">
              {activeTab === 'PRIORITY' && 'Priority-Ranked Recovery Queue'}
              {activeTab === 'OVERDUE' && 'Overdue Follow-Up Commitments'}
              {activeTab === 'PROMISED' && 'Payment Promised Follow-Up Queue'}
              {activeTab === 'RECOVERED' && 'Verified Recoveries & Settlements'}
              {activeTab === 'ACTIONS' && 'Logged Recovery Interventions'}
              {activeTab === 'ALL' && 'All Cases (Matching Customer Search)'}
            </h3>
            <span className="text-xs text-slate-500 font-mono">
              ·{' '}
              {activeTab === 'ACTIONS'
                ? `${matchingActions.length} intervention${matchingActions.length === 1 ? '' : 's'}`
                : `${displayedRecords.length} case${displayedRecords.length === 1 ? '' : 's'}`}
              {normalizedQuery && activeTab !== 'ACTIONS'
                ? ` (${searchedRecords.length} total matching "${customerSearch.trim()}")`
                : ''}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Customer Search Bar by Customer Code or Customer Name */}
            <div className="relative w-full sm:w-80">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search by Customer Code or Name..."
                aria-label="Search customer by customer code or customer name"
                className="w-full pl-8 pr-8 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-red-500 focus:ring-1 focus:ring-red-500 text-slate-800 placeholder:text-slate-400"
              />
              {customerSearch && (
                <button
                  type="button"
                  onClick={() => setCustomerSearch('')}
                  title="Clear customer search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700 rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'ACTIONS' ? 'PRIORITY' : 'ACTIONS')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                activeTab === 'ACTIONS'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>
                {activeTab === 'ACTIONS'
                  ? 'Back to Priority Queue'
                  : `Logged Interventions (${matchingActions.length})`}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'ALL' ? 'PRIORITY' : 'ALL')}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap ${
                activeTab === 'ALL'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {activeTab === 'ALL' ? 'Priority Queue' : `All Statuses (${allSorted.length})`}
            </button>
          </div>
        </div>

        {activeTab === 'ACTIONS' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-100/70 border-b border-slate-200 text-slate-700 font-semibold">
                  <th className="py-2.5 px-3">Logged At</th>
                  <th className="py-2.5 px-3">Customer (CX)</th>
                  <th className="py-2.5 px-3">Cheque Reference</th>
                  <th className="py-2.5 px-3">Action Type</th>
                  <th className="py-2.5 px-3">Notes / Details</th>
                  <th className="py-2.5 px-3">Updated Status</th>
                  <th className="py-2.5 px-3">Officer</th>
                  <th className="py-2.5 px-3 text-center">Case</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matchingActions.map((act) => {
                  const linked = chequeMap.get(act.chequeId);
                  return (
                    <tr
                      key={act.id}
                      onClick={() => {
                        if (linked) onSelectRecord(linked);
                      }}
                      className={linked ? 'hover:bg-slate-50/80 cursor-pointer transition-colors' : ''}
                    >
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {new Date(act.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900">
                          {linked?.cxName || `CX ${act.cxNumber}`}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">{act.cxNumber}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700">
                        <div>{linked?.description || act.chequeId}</div>
                        {linked && (
                          <div className="text-[10px] text-slate-400">
                            Rem: {formatLKR(linked.remainingAmount)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-mono font-bold text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200 whitespace-nowrap">
                          {act.actionType.replace(/_/g, ' ')}
                        </span>
                        {act.recoveredAmount !== undefined && act.recoveredAmount > 0 && (
                          <div className="text-[10px] font-mono text-emerald-700 font-semibold mt-0.5">
                            +{formatLKR(act.recoveredAmount)}
                          </div>
                        )}
                        {act.promisedDate && (
                          <div className="text-[10px] font-mono text-purple-700 mt-0.5">
                            Due: {act.promisedDate}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 max-w-[280px]">
                        <p className="line-clamp-2">{act.notes}</p>
                        {act.replacementChequeRef && (
                          <div className="text-[10px] font-mono text-amber-700 mt-0.5">
                            Ref: {act.replacementChequeRef}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {act.newStatus && (
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                            {act.newStatus.replace(/_/g, ' ')}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 font-medium whitespace-nowrap">
                        {act.officerName}
                      </td>
                      <td className="py-2.5 px-3 text-center" onClick={(e) => e.stopPropagation()}>
                        {linked && (
                          <button
                            type="button"
                            onClick={() => onSelectRecord(linked)}
                            className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded whitespace-nowrap"
                          >
                            View Case
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {matchingActions.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-12 px-4 text-center text-slate-500 text-xs">
                      {normalizedQuery
                        ? `No logged interventions match "${customerSearch.trim()}".`
                        : 'No recovery interventions have been logged yet. Click "Log Action" on any cheque case to record one.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-100/70 border-b border-slate-200 text-slate-700 font-semibold">
                <th className="py-2.5 px-3">Priority</th>
                <th className="py-2.5 px-3">Customer (CX)</th>
                <th className="py-2.5 px-3">Cheque Reference</th>
                <th className="py-2.5 px-3 text-right">Unrecovered Exposure</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Assigned Officer</th>
                <th className="py-2.5 px-3">Next Action & Logged History</th>
                {canIntervene && <th className="py-2.5 px-3 text-center">Intervene</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {displayedRecords.map((rec) => {
                const isOverdue =
                  rec.nextFollowUpDate &&
                  rec.nextFollowUpDate < todayStr &&
                  rec.recoveryStatus !== 'RECOVERED';
                const caseActions = actionsByChequeId.get(rec.id) || [];
                const latestAction = caseActions[0];

                return (
                  <tr
                    key={rec.id}
                    onClick={() => onSelectRecord(rec)}
                    className="hover:bg-slate-50/80 cursor-pointer transition-colors group"
                  >
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`font-mono font-bold text-[10px] px-1.5 py-0.5 rounded ${
                            rec.priority === 'CRITICAL'
                              ? 'bg-red-100 text-red-700'
                              : rec.priority === 'HIGH'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {rec.priority}
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">
                          {rec.priorityScore}pts
                        </span>
                      </div>
                      <div
                        className="text-[10px] text-slate-400 mt-0.5 truncate max-w-[140px]"
                        title={rec.priorityExplanation}
                      >
                        {rec.priorityExplanation}
                      </div>
                    </td>

                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900 group-hover:text-red-600 transition-colors">
                        {rec.cxName}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {rec.cxNumber} · ADM: {rec.admName}
                      </div>
                    </td>

                    <td className="py-2.5 px-3 font-mono text-slate-700">
                      <div>{rec.description}</div>
                      <div className="text-[10px] text-slate-400">{rec.normalizedReason}</div>
                    </td>

                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-red-600">
                      {formatLKR(rec.remainingAmount)}
                      <div className="text-[10px] text-slate-400 font-normal">
                        Orig: {formatLKR(rec.amount)}
                      </div>
                    </td>

                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-medium border ${
                          rec.recoveryStatus === 'RECOVERED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : rec.recoveryStatus === 'ESCALATED'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : rec.recoveryStatus === 'PAYMENT_PROMISED'
                            ? 'bg-purple-50 text-purple-700 border-purple-200'
                            : 'bg-slate-100 text-slate-800 border-slate-200'
                        }`}
                      >
                        {rec.recoveryStatus.replace(/_/g, ' ')}
                      </span>
                    </td>

                    <td className="py-2.5 px-3 text-slate-700 font-medium">
                      {rec.assignedOfficer || 'Unassigned'}
                    </td>

                    <td className="py-2.5 px-3">
                      <div
                        className="text-slate-800 font-medium truncate max-w-[220px]"
                        title={rec.nextAction || 'Pending Plan'}
                      >
                        {rec.nextAction || 'Pending Plan'}
                      </div>
                      {latestAction && (
                        <div
                          className="text-[10px] text-emerald-700 font-medium flex items-center gap-1 mt-0.5 truncate max-w-[230px]"
                          title={`${latestAction.actionType}: ${latestAction.notes} (${latestAction.officerName})`}
                        >
                          <MessageSquare className="w-3 h-3 shrink-0" />
                          <span>
                            {caseActions.length} logged · {latestAction.actionType.replace(/_/g, ' ')}: {latestAction.notes}
                          </span>
                        </div>
                      )}
                      {rec.nextFollowUpDate && (
                        <div
                          className={`text-[10px] font-mono flex items-center gap-1 mt-0.5 ${
                            isOverdue ? 'text-red-600 font-bold' : 'text-slate-500'
                          }`}
                        >
                          <Clock className="w-3 h-3" />
                          <span>Due: {rec.nextFollowUpDate}</span>
                          {isOverdue && <span>(OVERDUE)</span>}
                        </div>
                      )}
                    </td>

                    {canIntervene && (
                      <td
                        className="py-2.5 px-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenActionModal(rec)}
                          className="px-2.5 py-1 text-xs font-semibold text-red-600 hover:text-white hover:bg-red-600 border border-red-300 rounded transition-colors whitespace-nowrap"
                        >
                          Log Action
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}

              {displayedRecords.length === 0 && (
                <tr>
                  <td
                    colSpan={canIntervene ? 8 : 7}
                    className="py-12 px-4 text-center text-slate-500 text-xs space-y-2"
                  >
                    <div>
                      {normalizedQuery
                        ? `No cases in "${activeTab === 'ALL' ? 'All Statuses' : activeTab}" match customer search "${customerSearch.trim()}".`
                        : activeTab === 'PRIORITY'
                        ? 'All recorded returned cheques have been verified recovered or resolved!'
                        : activeTab === 'OVERDUE'
                        ? 'No overdue follow-up commitments found.'
                        : activeTab === 'PROMISED'
                        ? 'No pending payment promises in this view.'
                        : 'No settled or partially recovered cases found.'}
                    </div>
                    {normalizedQuery && (
                      <div className="flex items-center justify-center gap-3 pt-1">
                        {activeTab !== 'ALL' && searchedRecords.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('ALL')}
                            className="px-3 py-1 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded"
                          >
                            View all {searchedRecords.length} matching case(s) across all statuses
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setCustomerSearch('')}
                          className="px-3 py-1 text-xs font-semibold text-red-600 border border-red-200 hover:bg-red-50 rounded"
                        >
                          Clear Customer Search
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        )}
      </div>

      {/* Recent Logged Recovery Actions Feed */}
      {activeTab !== 'ACTIONS' && recentFilteredActions.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden shadow-2xs">
          <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
            <h3 className="font-bold text-xs uppercase tracking-wider text-slate-800">
              Recent Logged Interventions ({recentFilteredActions.length})
            </h3>
            <span className="text-[11px] text-slate-500 font-mono">
              Click any row to inspect full cheque case timeline
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {recentFilteredActions.map((act) => {
              const linked = chequeMap.get(act.chequeId);
              return (
                <div
                  key={act.id}
                  onClick={() => {
                    if (linked) onSelectRecord(linked);
                  }}
                  className={`px-5 py-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    linked ? 'hover:bg-slate-50 cursor-pointer' : ''
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                        {act.actionType.replace(/_/g, ' ')}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {linked?.cxName || `CX ${act.cxNumber}`}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        ({act.cxNumber}
                        {linked ? ` · ${linked.description}` : ''})
                      </span>
                      {act.newStatus && (
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {act.newStatus.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-700">{act.notes}</p>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono shrink-0 sm:text-right">
                    <div>{new Date(act.createdAt).toLocaleString()}</div>
                    <div>Officer: {act.officerName}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Log Recovery Action Modal */}
      {actionModalRecord && canIntervene && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-lg w-full p-6 space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Log Recovery Intervention</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Case: {actionModalRecord.description} · {actionModalRecord.cxName} (
                  {actionModalRecord.cxNumber})
                </p>
                <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                  Remaining: {formatLKR(actionModalRecord.remainingAmount)} · Prior Actions:{' '}
                  {modalExistingActions.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActionModalRecord(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                ✕
              </button>
            </div>

            {actionError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{actionError}</span>
              </div>
            )}

            <form onSubmit={handleExecuteAction} className="space-y-4 text-xs">
              {/* Action Type */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Action / Intervention Type <span className="text-red-500">*</span>
                </label>
                <select
                  value={actionType}
                  onChange={(e) => handleActionTypeChange(e.target.value as ActionType)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white text-slate-800"
                >
                  <option value="CONTACT_ATTEMPT">Customer Contact Attempt (Phone / Site Visit)</option>
                  <option value="PAYMENT_PROMISED">Payment Promised by Customer</option>
                  <option value="REPLACEMENT_CHEQUE">Replacement Cheque Received / Deposited</option>
                  <option value="PARTIAL_PAYMENT">Verified Partial Payment Received</option>
                  <option value="FULL_RECOVERY">Verified Full Recovery (Cheque Cleared / Cash)</option>
                  <option value="ESCALATION">Escalate to Recovery Supervisor / Legal</option>
                  <option value="INTERNAL_NOTE">Internal Recovery Note</option>
                </select>
              </div>

              {/* Conditional: Promised Date & Amount */}
              {actionType === 'PAYMENT_PROMISED' && (
                <div className="grid grid-cols-2 gap-3 p-3 bg-purple-50/50 rounded border border-purple-200">
                  <div>
                    <label className="block font-semibold text-purple-900 mb-1">
                      Promised Settlement Date <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={promisedDate}
                      onChange={(e) => setPromisedDate(e.target.value)}
                      className="w-full px-2 py-1 border border-purple-300 rounded font-mono bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-purple-900 mb-1">
                      Promised Amount (LKR)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      placeholder={String(actionModalRecord.remainingAmount)}
                      value={promisedAmount}
                      onChange={(e) => setPromisedAmount(e.target.value)}
                      className="w-full px-2 py-1 border border-purple-300 rounded font-mono tabular-nums bg-white"
                    />
                  </div>
                </div>
              )}

              {/* Conditional: Partial / Full Recovery Amount */}
              {(actionType === 'PARTIAL_PAYMENT' || actionType === 'FULL_RECOVERY') && (
                <div className="p-3 bg-emerald-50/50 rounded border border-emerald-200 space-y-2">
                  <div>
                    <label className="block font-semibold text-emerald-900 mb-1">
                      Verified Amount Received (LKR) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      placeholder={
                        actionType === 'FULL_RECOVERY'
                          ? String(actionModalRecord.remainingAmount)
                          : '0.00'
                      }
                      value={recoveredAmount}
                      onChange={(e) => setRecoveredAmount(e.target.value)}
                      className="w-full px-2 py-1 border border-emerald-300 rounded font-mono tabular-nums bg-white"
                    />
                  </div>
                  <p className="text-[10px] text-emerald-700">
                    Enter the confirmed receipt or bank transaction amount received for this cheque.
                  </p>
                </div>
              )}

              {/* Conditional: Replacement Cheque Reference */}
              {actionType === 'REPLACEMENT_CHEQUE' && (
                <div className="p-3 bg-amber-50/50 rounded border border-amber-200">
                  <label className="block font-semibold text-amber-900 mb-1">
                    Replacement Cheque Number & Bank <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. CHQ-991204 / Sampath Bank"
                    value={replacementRef}
                    onChange={(e) => setReplacementRef(e.target.value)}
                    className="w-full px-2 py-1 border border-amber-300 rounded font-mono bg-white"
                  />
                </div>
              )}

              {/* Notes & Resolution Evidence */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Intervention Notes / Receipt Slip Details <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Record summary of customer conversation, receipts, or escalation rationale..."
                  value={actionNotes}
                  onChange={(e) => setActionNotes(e.target.value)}
                  className="w-full p-2 border border-slate-300 rounded"
                />
              </div>

              {/* New Recovery Status */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Update Case Status
                </label>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as RecoveryStatus)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded bg-white text-slate-800"
                >
                  <option value="NEW">New</option>
                  <option value="UNDER_INVESTIGATION">Under Investigation</option>
                  <option value="CONTACT_REQUIRED">Contact Required</option>
                  <option value="PAYMENT_PROMISED">Payment Promised</option>
                  <option value="AWAITING_REPLACEMENT">Awaiting Replacement Cheque</option>
                  <option value="PARTIALLY_RECOVERED">Partially Recovered</option>
                  <option value="RECOVERED">Recovered (Fully Settled)</option>
                  <option value="ESCALATED">Escalated</option>
                </select>
              </div>

              {/* Form Buttons */}
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setActionModalRecord(null)}
                  className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-1.5 text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 font-semibold rounded shadow-xs"
                >
                  {submitting ? 'Saving...' : 'Record Action & Update Case'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
