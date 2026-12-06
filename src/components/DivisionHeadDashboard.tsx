import React, { useState, useMemo } from 'react';
import {
  Search,
  AlertTriangle,
  ExternalLink,
  X,
  ChevronRight,
  Lock,
  BarChart3,
  Link2,
  CheckCircle,
  Filter,
  Clock,
  History,
  CheckCircle2,
  PieChart as PieChartIcon,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  PieChart,
  Pie,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  Cell,
} from 'recharts';
import type {
  AdmMasterRecord,
  AnalyticalConfig,
  ChequeRecord,
  CrossTeamBenchmarkSummary,
  CustomerMasterRecord,
  DateBasis,
  DivisionHeadMaster,
  DivisionHeadSummary,
  EmployeeStatus,
  TeamMaster,
  UserProfile,
} from '../types';
import type { SaveAdmInput, SaveCustomerInput } from '../services/firebase';
import {
  formatLKR,
  formatCompactLKR,
  calculateMonthlyTrends,
  deduplicateDivisions,
  isUnmappedDivisionLabel,
  buildOrgLookupMaps,
  resolveChequeOrgContext,
  aggregateCustomerIntelligence,
  aggregateAdmIntelligence,
  aggregateTeamIntelligence,
  aggregateDivisionHeadIntelligence,
  aggregateDivisionStatus,
  isOutstandingCheque,
  getChequeOutstandingAmount,
} from '../services/analytics';
import { canManageOrg } from '../services/permissions';

export type DivisionScopeMode = 'OUTSTANDING' | 'ALL';

const DIVISION_PIE_COLORS = [
  '#CC0000',
  '#0F172A',
  '#2563EB',
  '#059669',
  '#7C3AED',
  '#0891B2',
  '#475569',
];

interface DivisionHeadDashboardProps {
  currentUser: UserProfile;
  divisionHeadsMaster?: DivisionHeadMaster[];
  teamsMaster?: TeamMaster[];
  admsMaster: AdmMasterRecord[];
  customersMaster: CustomerMasterRecord[];
  allRecords: ChequeRecord[];
  config?: AnalyticalConfig;
  dateBasis: DateBasis;
  benchmarks: CrossTeamBenchmarkSummary | null;
  onFilterByDivisionHead: (divisionHeadId: string, onlyOutstanding?: boolean) => void;
  onFilterByDivision: (division: string, onlyOutstanding?: boolean) => void;
  onFilterByTeam: (teamId: string, onlyOutstanding?: boolean) => void;
  onFilterByAdm: (admCode: string, onlyOutstanding?: boolean) => void;
  onFilterByCustomer: (cxNumber: string, onlyOutstanding?: boolean) => void;
  onSelectCheque?: (record: ChequeRecord) => void;
  onMapCustomerToAdm?: (customer: CustomerMasterRecord, adm: AdmMasterRecord) => Promise<void>;
  onSaveAdm?: (input: SaveAdmInput) => Promise<void>;
  onSaveCustomer?: (input: SaveCustomerInput) => Promise<void>;
  onOpenOrgMapping?: (subTab: 'hierarchy' | 'heads' | 'teams' | 'adms' | 'customers' | 'historical') => void;
}

export const DivisionHeadDashboard: React.FC<DivisionHeadDashboardProps> = ({
  currentUser,
  divisionHeadsMaster = [],
  teamsMaster = [],
  admsMaster,
  customersMaster,
  allRecords,
  config,
  dateBasis,
  benchmarks,
  onFilterByDivisionHead,
  onFilterByDivision,
  onFilterByTeam,
  onFilterByAdm,
  onFilterByCustomer,
  onSelectCheque,
  onMapCustomerToAdm,
  onSaveAdm,
  onSaveCustomer,
  onOpenOrgMapping,
}) => {
  const [viewMode, setViewMode] = useState<DivisionScopeMode>('OUTSTANDING');
  const [search, setSearch] = useState('');
  const [selectedHeadId, setSelectedHeadId] = useState<string | null>(null);
  const [selectedDivisionScope, setSelectedDivisionScope] = useState<string | null>(null);
  const [mappingCheque, setMappingCheque] = useState<ChequeRecord | null>(null);
  const [mapMode, setMapMode] = useState<'LINK_CUSTOMER' | 'CREATE_ADM'>('LINK_CUSTOMER');
  const [admSearch, setAdmSearch] = useState('');
  const [chosenAdmId, setChosenAdmId] = useState('');
  const [newAdmEmpId, setNewAdmEmpId] = useState('');
  const [newAdmNumber, setNewAdmNumber] = useState('');
  const [newAdmName, setNewAdmName] = useState('');
  const [newAdmTeamId, setNewAdmTeamId] = useState('');
  const [newAdmStatus, setNewAdmStatus] = useState<EmployeeStatus>('ACTIVE');
  const [mapBusy, setMapBusy] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const isDivisionHeadRole = currentUser.role === 'DIVISION_HEAD';
  const canMapItems = canManageOrg(currentUser.role) && Boolean(onMapCustomerToAdm || onSaveCustomer || onSaveAdm);
  const todayStr = new Date().toISOString().slice(0, 10);

  const outstandingRecords = useMemo(
    () => allRecords.filter(isOutstandingCheque),
    [allRecords]
  );

  const activeRecords = viewMode === 'OUTSTANDING' ? outstandingRecords : allRecords;
  const valueMode = viewMode === 'OUTSTANDING' ? 'UNRECOVERED_AMOUNT' : 'TOTAL_AMOUNT';

  const allDivisionHeads = useMemo(
    () =>
      aggregateDivisionHeadIntelligence(
        allRecords,
        customersMaster,
        admsMaster,
        teamsMaster,
        divisionHeadsMaster,
        config,
        'TOTAL_AMOUNT'
      ),
    [allRecords, customersMaster, admsMaster, teamsMaster, divisionHeadsMaster, config]
  );

  const divisionHeads = useMemo(
    () =>
      aggregateDivisionHeadIntelligence(
        activeRecords,
        customersMaster,
        admsMaster,
        teamsMaster,
        divisionHeadsMaster,
        config,
        valueMode
      ),
    [activeRecords, customersMaster, admsMaster, teamsMaster, divisionHeadsMaster, config, valueMode]
  );

  const teams = useMemo(
    () =>
      aggregateTeamIntelligence(
        activeRecords,
        customersMaster,
        admsMaster,
        teamsMaster,
        config,
        valueMode
      ),
    [activeRecords, customersMaster, admsMaster, teamsMaster, config, valueMode]
  );

  const adms = useMemo(
    () =>
      aggregateAdmIntelligence(
        activeRecords,
        admsMaster,
        customersMaster,
        valueMode
      ),
    [activeRecords, admsMaster, customersMaster, valueMode]
  );

  const customers = useMemo(
    () =>
      aggregateCustomerIntelligence(
        activeRecords,
        config,
        customersMaster,
        admsMaster
      ),
    [activeRecords, config, customersMaster, admsMaster]
  );

  const allHeadLookup = useMemo(
    () => new Map(allDivisionHeads.map((h) => [h.divisionHeadId, h])),
    [allDivisionHeads]
  );

  const selectedHead = useMemo(
    () => (selectedHeadId ? divisionHeads.find((h) => h.divisionHeadId === selectedHeadId) || null : null),
    [divisionHeads, selectedHeadId]
  );

  const { custMap, admMap } = useMemo(
    () => buildOrgLookupMaps(customersMaster, admsMaster),
    [customersMaster, admsMaster]
  );

  const openDrilldown = (dh: DivisionHeadSummary, divisionScope: string | null = null) => {
    setSelectedHeadId(dh.divisionHeadId);
    setSelectedDivisionScope(divisionScope);
  };

  const closeDrilldown = () => {
    setSelectedHeadId(null);
    setSelectedDivisionScope(null);
  };

  const openMapModalForCheque = (rec: ChequeRecord) => {
    setMappingCheque(rec);
    setMapError(null);
    setAdmSearch('');
    const matchedAdm = admsMaster.find(
      (a) => a.admNumber.trim().toLowerCase() === (rec.admCode || '').trim().toLowerCase()
    );
    setChosenAdmId(matchedAdm?.id || admsMaster[0]?.id || '');
    setMapMode('LINK_CUSTOMER');
    setNewAdmEmpId(rec.admCode ? `EMP-${rec.admCode}` : '');
    setNewAdmNumber(rec.admCode || '');
    setNewAdmName(rec.admName || '');
    setNewAdmTeamId(teamsMaster[0]?.id || '');
    setNewAdmStatus('ACTIVE');
  };

  const filteredHeads = useMemo(() => {
    if (!search.trim()) return divisionHeads;
    const q = search.toLowerCase();
    return divisionHeads.filter(
      (dh) =>
        dh.divisionHeadName.toLowerCase().includes(q) ||
        dh.divisions.some((d) => d.toLowerCase().includes(q))
    );
  }, [divisionHeads, search]);

  const filteredAllHeads = useMemo(() => {
    if (!search.trim()) return allDivisionHeads;
    const q = search.toLowerCase();
    return allDivisionHeads.filter(
      (dh) =>
        dh.divisionHeadName.toLowerCase().includes(q) ||
        dh.divisions.some((d) => d.toLowerCase().includes(q))
    );
  }, [allDivisionHeads, search]);

  const scopedCheques = useMemo(() => {
    if (isDivisionHeadRole) return activeRecords;
    const ids = new Set(filteredHeads.flatMap((h) => h.chequeIds));
    return activeRecords.filter((r) => ids.has(r.id));
  }, [isDivisionHeadRole, activeRecords, filteredHeads]);

  const allScopedHistoricalCheques = useMemo(() => {
    if (isDivisionHeadRole) return allRecords;
    const ids = new Set(filteredAllHeads.flatMap((h) => h.chequeIds));
    return allRecords.filter((r) => ids.has(r.id));
  }, [isDivisionHeadRole, allRecords, filteredAllHeads]);

  const scopeSummaryStats = useMemo(() => {
    const allTotalValue = allRecords.reduce((s, r) => s + (r.amount || 0), 0);
    const outstandingTotalValue = outstandingRecords.reduce(
      (s, r) => s + getChequeOutstandingAmount(r),
      0
    );
    const clearedValue = allRecords.reduce(
      (s, r) =>
        s +
        (r.recoveredAmount ||
          (r.recoveryStatus === 'RECOVERED' ? r.amount || 0 : 0)),
      0
    );
    const clearedCount = Math.max(0, allRecords.length - outstandingRecords.length);
    const clearancePct = allTotalValue > 0 ? (clearedValue / allTotalValue) * 100 : 0;

    return {
      allCount: allRecords.length,
      allTotalValue,
      outstandingCount: outstandingRecords.length,
      outstandingTotalValue,
      clearedCount,
      clearedValue,
      clearancePct,
    };
  }, [allRecords, outstandingRecords]);

  const divisionStatusRows = useMemo(
    () =>
      aggregateDivisionStatus(
        allScopedHistoricalCheques,
        customersMaster,
        admsMaster,
        teamsMaster
      ),
    [allScopedHistoricalCheques, customersMaster, admsMaster, teamsMaster]
  );

  const divisionPieData = useMemo(() => {
    const rows = divisionStatusRows.map((row, idx) => {
      const value = viewMode === 'OUTSTANDING' ? row.outstandingValue : row.totalValue;
      const count = viewMode === 'OUTSTANDING' ? row.openCount : row.totalCount;
      const color = row.isUnmapped
        ? '#D97706'
        : DIVISION_PIE_COLORS[idx % DIVISION_PIE_COLORS.length];
      return {
        ...row,
        value,
        count,
        color,
      };
    });
    const totalActive = rows.reduce((s, r) => s + r.value, 0);
    return rows.map((r) => ({
      ...r,
      sharePct: totalActive > 0 ? (r.value / totalActive) * 100 : 0,
    }));
  }, [divisionStatusRows, viewMode]);

  const activePieSlices = useMemo(
    () => divisionPieData.filter((d) => d.value > 0),
    [divisionPieData]
  );

  const totals = useMemo(() => {
    const allDivs = deduplicateDivisions(filteredHeads.flatMap((d) => d.divisions));
    const totalTeams = isDivisionHeadRole
      ? teams.length
      : filteredHeads.reduce((s, d) => s + d.teamCount, 0);
    const totalAdms = isDivisionHeadRole
      ? admsMaster.length || adms.length
      : filteredHeads.reduce((s, d) => s + d.admCount, 0);
    const totalCustomers = isDivisionHeadRole
      ? customersMaster.length || customers.length
      : filteredHeads.reduce((s, d) => s + d.masterCustomerCount, 0);
    const returnedCount = scopedCheques.length;
    const returnedValue = scopedCheques.reduce(
      (s, r) => s + (viewMode === 'OUTSTANDING' ? getChequeOutstandingAmount(r) : r.amount || 0),
      0
    );

    const histValue = allScopedHistoricalCheques.reduce((s, r) => s + (r.amount || 0), 0);
    const verifiedRecovered = allScopedHistoricalCheques.reduce(
      (s, r) =>
        s +
        (r.recoveredAmount ||
          (r.recoveryStatus === 'RECOVERED' ? r.amount || 0 : 0)),
      0
    );
    const unrecoveredExposure = scopedCheques.reduce(
      (s, r) => s + getChequeOutstandingAmount(r),
      0
    );
    const recoveryRate = histValue > 0 ? (verifiedRecovered / histValue) * 100 : 0;
    const repeatCustomersCount = customers.filter((c) => c.isRepeatCustomer).length;
    const overdueCasesCount = scopedCheques.filter(
      (r) =>
        r.nextFollowUpDate &&
        r.nextFollowUpDate < todayStr &&
        r.recoveryStatus !== 'RECOVERED' &&
        r.recoveryStatus !== 'CLOSED_OTHER'
    ).length;

    return {
      totalHeads: filteredHeads.length,
      divisionsCount: allDivs.length,
      totalTeams,
      totalAdms,
      totalCustomers,
      returnedCount,
      returnedValue,
      repeatCustomersCount,
      unrecoveredExposure,
      verifiedRecovered,
      recoveryRate,
      overdueCasesCount,
    };
  }, [
    filteredHeads,
    isDivisionHeadRole,
    teams.length,
    admsMaster.length,
    adms.length,
    customersMaster.length,
    customers,
    scopedCheques,
    allScopedHistoricalCheques,
    viewMode,
    todayStr,
  ]);

  const monthlyTrends = useMemo(
    () =>
      calculateMonthlyTrends(scopedCheques, dateBasis).map((t) => ({
        ...t,
        recoveryRatePct: t.value > 0 ? Number(((t.recoveredValue / t.value) * 100).toFixed(1)) : 0,
      })),
    [scopedCheques, dateBasis]
  );

  const teamComparisonData = useMemo(() => {
    return [...teams]
      .sort((a, b) => b.totalValue - a.totalValue)
      .slice(0, 12);
  }, [teams]);

  const topCustomers = useMemo(() => {
    return [...customers]
      .filter((c) => c.totalReturns > 0)
      .sort((a, b) =>
        viewMode === 'OUTSTANDING'
          ? b.unrecoveredExposure - a.unrecoveredExposure
          : b.totalValue - a.totalValue
      )
      .slice(0, 12);
  }, [customers, viewMode]);

  const sortedAdms = useMemo(() => {
    return [...adms].sort((a, b) => b.totalValue - a.totalValue);
  }, [adms]);

  const benchmarkChartRows = useMemo(() => {
    if (!benchmarks) return [];
    return benchmarks.rows.map((r) => ({
      name: r.isOwnTeam ? `${r.teamLabel} (Your Team)` : r.teamLabel,
      teamLabel: r.teamLabel,
      totalValue: r.totalValue,
      recoveryRateByValue: r.recoveryRateByValue,
      isOwnTeam: r.isOwnTeam,
    }));
  }, [benchmarks]);

  const matchesSelectedDivision = (div: string | undefined | null): boolean => {
    if (!selectedDivisionScope) return true;
    if (isUnmappedDivisionLabel(selectedDivisionScope)) {
      return isUnmappedDivisionLabel(div);
    }
    return (div || '').trim().toLowerCase() === selectedDivisionScope.trim().toLowerCase();
  };

  const selectedHeadTeams = useMemo(() => {
    if (!selectedHead) return [];
    return teams.filter(
      (t) => t.divisionHeadId === selectedHead.divisionHeadId && matchesSelectedDivision(t.division)
    );
  }, [selectedHead, selectedDivisionScope, teams]);

  const selectedHeadAdms = useMemo(() => {
    if (!selectedHead) return [];
    return admsMaster.filter(
      (a) => a.divisionHeadId === selectedHead.divisionHeadId && matchesSelectedDivision(a.division)
    );
  }, [selectedHead, selectedDivisionScope, admsMaster]);

  const selectedHeadCheques = useMemo(() => {
    if (!selectedHead) return [];
    const ids = new Set(selectedHead.chequeIds);
    return activeRecords
      .filter((r) => {
        if (!ids.has(r.id)) return false;
        if (!selectedDivisionScope) return true;
        const ctx = resolveChequeOrgContext(r, custMap, admMap);
        return matchesSelectedDivision(ctx.division);
      })
      .sort((a, b) =>
        viewMode === 'OUTSTANDING'
          ? getChequeOutstandingAmount(b) - getChequeOutstandingAmount(a)
          : (b.amount || 0) - (a.amount || 0)
      );
  }, [selectedHead, selectedDivisionScope, activeRecords, custMap, admMap, viewMode]);

  const selectedScopeMetrics = useMemo(() => {
    if (!selectedHead) {
      return {
        totalReturns: 0,
        totalValue: 0,
        verifiedRecoveredValue: 0,
        unrecoveredExposure: 0,
        recoveryRateByValue: 0,
        repeatCustomersCount: 0,
        affectedCustomersCount: 0,
      };
    }
    const histHead = allHeadLookup.get(selectedHead.divisionHeadId);
    if (!selectedDivisionScope) {
      return {
        totalReturns: selectedHead.totalReturns,
        totalValue: selectedHead.totalValue,
        verifiedRecoveredValue: histHead?.verifiedRecoveredValue ?? selectedHead.verifiedRecoveredValue,
        unrecoveredExposure: selectedHead.unrecoveredExposure,
        recoveryRateByValue: histHead?.recoveryRateByValue ?? selectedHead.recoveryRateByValue,
        repeatCustomersCount: selectedHead.repeatCustomersCount,
        affectedCustomersCount: selectedHead.affectedCustomersCount,
      };
    }
    const totalReturns = selectedHeadCheques.length;
    const totalValue = selectedHeadCheques.reduce(
      (s, r) => s + (viewMode === 'OUTSTANDING' ? getChequeOutstandingAmount(r) : r.amount || 0),
      0
    );
    const histDivCheques = allRecords.filter((r) => {
      if (histHead && !histHead.chequeIds.includes(r.id)) return false;
      const ctx = resolveChequeOrgContext(r, custMap, admMap);
      return matchesSelectedDivision(ctx.division);
    });
    const histDivTotal = histDivCheques.reduce((s, r) => s + (r.amount || 0), 0);
    const verifiedRecoveredValue = histDivCheques.reduce((s, r) => s + (r.recoveredAmount || 0), 0);
    const unrecoveredExposure = selectedHeadCheques.reduce(
      (s, r) => s + getChequeOutstandingAmount(r),
      0
    );
    const recoveryRateByValue = histDivTotal > 0 ? (verifiedRecoveredValue / histDivTotal) * 100 : 0;
    const cxSummaries = aggregateCustomerIntelligence(selectedHeadCheques, config, customersMaster, admsMaster);
    return {
      totalReturns,
      totalValue,
      verifiedRecoveredValue,
      unrecoveredExposure,
      recoveryRateByValue,
      repeatCustomersCount: cxSummaries.filter((c) => c.isRepeatCustomer).length,
      affectedCustomersCount: cxSummaries.length,
    };
  }, [
    selectedHead,
    selectedDivisionScope,
    selectedHeadCheques,
    allHeadLookup,
    allRecords,
    custMap,
    admMap,
    viewMode,
    config,
    customersMaster,
    admsMaster,
  ]);

  const selectedHeadTrends = useMemo(
    () => calculateMonthlyTrends(selectedHeadCheques, dateBasis),
    [selectedHeadCheques, dateBasis]
  );

  const filteredModalAdms = useMemo(() => {
    const q = admSearch.trim().toLowerCase();
    const list = q
      ? admsMaster.filter(
          (a) =>
            a.admNumber.toLowerCase().includes(q) ||
            a.salesRepName.toLowerCase().includes(q) ||
            a.teamName.toLowerCase().includes(q) ||
            a.division.toLowerCase().includes(q)
        )
      : admsMaster;
    return list.slice(0, 120);
  }, [admsMaster, admSearch]);

  const handleConfirmMapping = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mappingCheque) return;
    setMapError(null);
    setMapBusy(true);
    try {
      const existingCustomer = custMap.get(mappingCheque.cxNumber.trim().replace(/\s+/g, ' ').toLowerCase());
      if (mapMode === 'LINK_CUSTOMER') {
        const chosenAdm = admsMaster.find((a) => a.id === chosenAdmId);
        if (!chosenAdm) {
          throw new Error('Please select an Authoritative ADM# to map this item.');
        }
        if (existingCustomer && onMapCustomerToAdm) {
          await onMapCustomerToAdm(existingCustomer, chosenAdm);
        } else if (onSaveCustomer) {
          await onSaveCustomer({
            id: existingCustomer?.id,
            customerId: mappingCheque.cxNumber,
            customerName: existingCustomer?.customerName || mappingCheque.cxName,
            admId: chosenAdm.id,
            customerPhone: existingCustomer?.customerPhone || '',
            customerStatus: chosenAdm.employeeStatus === 'ACTIVE' ? 'ACTIVE' : 'NEEDS_REVIEW',
            assignmentEffectiveDate: todayStr,
          });
        } else {
          throw new Error('Customer mapping handler is unavailable for your role.');
        }
      } else {
        if (!onSaveAdm) {
          throw new Error('ADM creation handler is unavailable for your role.');
        }
        if (!newAdmEmpId.trim() || !newAdmNumber.trim() || !newAdmName.trim() || !newAdmTeamId) {
          throw new Error('Emp ID, ADM#, Sales Rep. Name, and Team are all required.');
        }
        await onSaveAdm({
          empId: newAdmEmpId.trim(),
          admNumber: newAdmNumber.trim(),
          salesRepName: newAdmName.trim(),
          teamId: newAdmTeamId,
          employeeStatus: newAdmStatus,
          mobileNo: '',
          email: '',
          verificationStatus: 'VERIFIED',
        });
      }
      setMappingCheque(null);
    } catch (err: any) {
      setMapError(err?.message || 'Failed to save mapping.');
    } finally {
      setMapBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Division Head Isolation Scope Notice */}
      {isDivisionHeadRole && (
        <div className="p-3.5 bg-slate-900 text-white rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-xs">
            <Lock className="w-4 h-4 text-[#CC0000] shrink-0" />
            <span>
              <strong>Division Scope Enforced:</strong> Showing data exclusively for{' '}
              <strong>{currentUser.assignedDivision || currentUser.divisionHeadName || currentUser.displayName}</strong>
              {currentUser.assignedTeamName ? ` (${currentUser.assignedTeamName})` : ''}. Peer divisions remain confidential.
            </span>
          </div>
          <span className="text-[11px] font-mono text-slate-300 shrink-0">
            Read-Only Executive View
          </span>
        </div>
      )}

      {/* Scope Switcher & Reconciliation Strip */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900 tracking-tight">
                Division Portfolio Scope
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
                  : 'All Past Data (Historical)'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {viewMode === 'OUTSTANDING'
                ? 'Showing active unrecovered Division exposure after excluding recovered & cleared cheques.'
                : 'Showing all historical returned cheques across Divisions including cleared/recovered cases.'}
            </p>
          </div>

          <div
            className="inline-flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200 self-start lg:self-auto"
            role="group"
            aria-label="Division head dashboard scope toggle"
          >
            <button
              type="button"
              onClick={() => setViewMode('OUTSTANDING')}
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
                {scopeSummaryStats.outstandingCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('ALL')}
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
                {scopeSummaryStats.allCount}
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setViewMode('OUTSTANDING')}
            className={`text-left p-2.5 rounded-lg border transition-colors ${
              viewMode === 'OUTSTANDING'
                ? 'bg-red-50/50 border-red-300 ring-1 ring-red-200'
                : 'bg-slate-50/70 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span>Current Outstanding (Active)</span>
              <span className="font-mono text-red-700">{scopeSummaryStats.outstandingCount} cheques</span>
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-red-700 mt-0.5">
              {formatLKR(scopeSummaryStats.outstandingTotalValue)}
            </div>
          </button>

          <div className="p-2.5 rounded-lg border border-slate-200 bg-emerald-50/40">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Cleared / Recovered
              </span>
              <span className="font-mono text-emerald-700">
                {scopeSummaryStats.clearancePct.toFixed(1)}% cleared
              </span>
            </div>
            <div className="flex items-baseline justify-between mt-0.5">
              <span className="text-sm font-bold font-mono tabular-nums text-emerald-700">
                {formatLKR(scopeSummaryStats.clearedValue)}
              </span>
              <span className="text-[11px] text-slate-500 font-mono">
                {scopeSummaryStats.clearedCount} cheques
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setViewMode('ALL')}
            className={`text-left p-2.5 rounded-lg border transition-colors ${
              viewMode === 'ALL'
                ? 'bg-slate-900/5 border-slate-400 ring-1 ring-slate-300'
                : 'bg-slate-50/70 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600">
              <span>All Returns (Past + Current)</span>
              <span className="font-mono text-slate-700">{scopeSummaryStats.allCount} cheques</span>
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {formatLKR(scopeSummaryStats.allTotalValue)}
            </div>
          </button>
        </div>
      </div>

      {/* 9-Metric Consolidated KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-3">
        <KpiCard label="Total Teams" value={String(totals.totalTeams)} sub={`${totals.divisionsCount} Divisions`} />
        <KpiCard label="Total ADMs" value={String(totals.totalAdms)} sub="Assigned force" />
        <KpiCard label="Total Customers" value={String(totals.totalCustomers)} sub="Master accounts" />
        <KpiCard
          label={viewMode === 'OUTSTANDING' ? 'Open Cheques' : 'Returned Cheques'}
          value={String(totals.returnedCount)}
          sub={viewMode === 'OUTSTANDING' ? 'Active count' : 'Cheque count'}
        />
        <KpiCard
          label={viewMode === 'OUTSTANDING' ? 'Open Exposure' : 'Returned Value'}
          value={formatCompactLKR(totals.returnedValue)}
          sub={formatLKR(totals.returnedValue)}
        />
        <KpiCard
          label="Repeat Customers"
          value={String(totals.repeatCustomersCount)}
          sub="Repeat returns"
          tone="amber"
        />
        <KpiCard
          label="Unrecovered"
          value={formatCompactLKR(totals.unrecoveredExposure)}
          sub={formatLKR(totals.unrecoveredExposure)}
          tone="red"
        />
        <KpiCard
          label="Recovery Rate"
          value={`${totals.recoveryRate.toFixed(1)}%`}
          sub={formatCompactLKR(totals.verifiedRecovered)}
          tone="emerald"
        />
        <KpiCard
          label="Overdue Cases"
          value={String(totals.overdueCasesCount)}
          sub="Past follow-up"
          tone={totals.overdueCasesCount > 0 ? 'red' : 'neutral'}
        />
      </div>

      {/* Division Status Pie Chart & Division Breakdown */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="p-2 bg-slate-900 text-white rounded-md shrink-0">
              <PieChartIcon className="w-4 h-4 text-[#CC0000]" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Division Status &amp; Exposure Distribution
              </h3>
              <p className="text-xs text-slate-500">
                {viewMode === 'OUTSTANDING'
                  ? 'Share of active unrecovered exposure by Division alongside recovery clearance status; click any slice or division to open cheques.'
                  : 'Share of total historical returned value by Division alongside open vs recovered counts; click any slice or division to open cheques.'}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            {divisionStatusRows.length} division{divisionStatusRows.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* Pie / Donut Chart */}
          <div className="lg:col-span-5">
            {activePieSlices.length > 0 ? (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={activePieSlices}
                      dataKey="value"
                      nameKey="division"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={88}
                      paddingAngle={2}
                      onClick={(entry: any) => {
                        if (!entry) return;
                        if (entry.isUnmapped) {
                          onFilterByDivisionHead('UNMAPPED_HEAD', viewMode === 'OUTSTANDING');
                        } else if (entry.division) {
                          onFilterByDivision(entry.division, viewMode === 'OUTSTANDING');
                        }
                      }}
                      className="cursor-pointer outline-none"
                    >
                      {activePieSlices.map((entry) => (
                        <Cell key={entry.division} fill={entry.color} stroke="#ffffff" strokeWidth={2} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: any, _name: any, props: any) => {
                        const row = props?.payload;
                        const label = viewMode === 'OUTSTANDING' ? 'Outstanding' : 'Returned Value';
                        return [
                          `${formatLKR(Number(val))} (${row?.sharePct?.toFixed(1) || 0}% · ${row?.count || 0} cheques · ${row?.recoveryRatePct?.toFixed(1) || 0}% rec)`,
                          `${row?.division || ''} — ${label}`,
                        ];
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
                No {viewMode === 'OUTSTANDING' ? 'active outstanding' : 'returned'} cheques across divisions.
              </div>
            )}
          </div>

          {/* Division Status Breakdown Table */}
          <div className="lg:col-span-7 overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2 px-3">Division</th>
                  <th className="py-2 px-2 text-center">Open / Rec</th>
                  <th className="py-2 px-2 text-right">
                    {viewMode === 'OUTSTANDING' ? 'Outstanding (LKR)' : 'Returned (LKR)'}
                  </th>
                  <th className="py-2 px-2 text-right">Share</th>
                  <th className="py-2 px-3 text-right">Recovery Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {divisionPieData.map((row) => (
                  <tr
                    key={row.division}
                    onClick={() => {
                      if (row.isUnmapped) {
                        onFilterByDivisionHead('UNMAPPED_HEAD', viewMode === 'OUTSTANDING');
                      } else {
                        onFilterByDivision(row.division, viewMode === 'OUTSTANDING');
                      }
                    }}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: row.color }}
                        />
                        <span
                          className={`font-semibold ${
                            row.isUnmapped ? 'text-amber-800' : 'text-slate-900'
                          }`}
                        >
                          {row.division}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-2 text-center font-mono tabular-nums text-[11px]">
                      <span className={row.openCount > 0 ? 'text-red-600 font-bold' : 'text-slate-400'}>
                        {row.openCount}
                      </span>
                      <span className="text-slate-400"> / </span>
                      <span className="text-emerald-700 font-medium">{row.clearedCount}</span>
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {formatLKR(row.value)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-600">
                      {row.sharePct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-3 text-right">
                      {row.openCount === 0 && row.clearedCount > 0 ? (
                        <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[10px] font-bold">
                          100% Cleared
                        </span>
                      ) : (
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-mono text-[10px] font-semibold border ${
                            row.recoveryRatePct >= 50
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {row.recoveryRatePct.toFixed(1)}% Rec
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {divisionPieData.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      No division status records available.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Dual Trend Charts: Monthly Returned-Cheque Trends & Recovery Performance Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900">
              Monthly Returned-Cheque Trends
            </h3>
            <p className="text-xs text-slate-500">
              Monthly returned-cheque count and total LKR exposure within scope
            </p>
          </div>
          {monthlyTrends.length > 0 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={monthlyTrends} margin={{ top: 10, right: 16, bottom: 8, left: 6 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="displayMonth" tick={{ fontSize: 10 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 10 }} tickFormatter={(v) => formatCompactLKR(v)} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 10 }} allowDecimals={false} />
                  <Tooltip
                    formatter={(v: any, n: any) =>
                      String(n).includes('Count') ? [v, n] : [formatLKR(Number(v)), n]
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar yAxisId="left" dataKey="value" name="Returned Value (LKR)" fill="#CC0000" radius={[3, 3, 0, 0]} />
                  <Line yAxisId="right" type="monotone" dataKey="count" name="Cheque Count" stroke="#0F172A" strokeWidth={2} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-400">
              No monthly cheque return records available in scope.
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-900">
              Recovery Performance Trends
            </h3>
            <p className="text-xs text-slate-500">
              Verified recovered value vs unrecovered exposure and recovery rate (%)
            </p>
          </div>
          {monthlyTrends.length > 0 ? (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={monthlyTrends} margin={{ top: 10, right: 16, bottom: 8, left: 6 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="displayMonth" tick={{ fontSize: 10 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 10 }} tickFormatter={(v) => formatCompactLKR(v)} />
                  <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fontSize: 10 }} tickFormatter={(v) => `${v}%`} />
                  <Tooltip
                    formatter={(v: any, n: any) =>
                      String(n).includes('%') ? [`${v}%`, n] : [formatLKR(Number(v)), n]
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar yAxisId="left" dataKey="recoveredValue" name="Recovered Value (LKR)" fill="#16A34A" radius={[3, 3, 0, 0]} />
                  <Bar yAxisId="left" dataKey="unrecoveredExposure" name="Unrecovered Exposure" fill="#F59E0B" radius={[3, 3, 0, 0]} />
                  <Line yAxisId="right" type="monotone" dataKey="recoveryRatePct" name="Recovery Rate %" stroke="#0F172A" strokeWidth={2} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-slate-400">
              No recovery history available to plot monthly recovery performance.
            </div>
          )}
        </div>
      </div>

      {/* Team-Wise Comparison (Own Scope) & ADM-Wise Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Team-Wise Returned-Cheque Comparison
            </h3>
            <p className="text-xs text-slate-500">
              Authorized Teams compared by total returned value, exposure, and recovery %
            </p>
          </div>
          {teamComparisonData.length > 0 ? (
            <>
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={teamComparisonData} margin={{ top: 8, right: 12, bottom: 8, left: 6 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis dataKey="teamName" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => formatCompactLKR(v)} />
                    <Tooltip formatter={(v: any, n: any) => [formatLKR(Number(v)), n]} />
                    <Bar dataKey="totalValue" name="Returned Value" fill="#CC0000" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="unrecoveredExposure" name="Unrecovered Exposure" fill="#0F172A" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="py-2 px-2.5">Team</th>
                      <th className="py-2 px-2 text-center">ADMs</th>
                      <th className="py-2 px-2 text-center">Cheques</th>
                      <th className="py-2 px-2 text-right">Returned</th>
                      <th className="py-2 px-2 text-right">Unrecovered</th>
                      <th className="py-2 px-2.5 text-right">Rec %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {teamComparisonData.map((t) => (
                      <tr
                        key={t.teamId}
                        onClick={() => onFilterByTeam(t.teamId, viewMode === 'OUTSTANDING')}
                        className="hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="py-2 px-2.5 font-semibold text-slate-900">{t.teamName}</td>
                        <td className="py-2 px-2 text-center font-mono tabular-nums">{t.admCount}</td>
                        <td className="py-2 px-2 text-center font-mono tabular-nums">{t.totalReturns}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">{formatCompactLKR(t.totalValue)}</td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-red-600">{formatCompactLKR(t.unrecoveredExposure)}</td>
                        <td className="py-2 px-2.5 text-right font-mono tabular-nums font-semibold text-emerald-700">
                          {t.recoveryRateByValue.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="py-10 text-center text-xs text-slate-400">
              No Teams mapped inside this Division scope.
            </div>
          )}
        </div>

        {/* ADM-Wise Breakdown */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              ADM-Wise Breakdown
            </h3>
            <p className="text-xs text-slate-500">
              Sales representative exposure, return frequency, and affected customers
            </p>
          </div>
          <div className="overflow-x-auto border border-slate-200 rounded max-h-[340px]">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold sticky top-0">
                <tr>
                  <th className="py-2 px-2.5">ADM / Sales Rep</th>
                  <th className="py-2 px-2">Team</th>
                  <th className="py-2 px-2 text-center">Cheques</th>
                  <th className="py-2 px-2 text-center">Repeat Cx</th>
                  <th className="py-2 px-2 text-right">
                    {viewMode === 'OUTSTANDING' ? 'Exposure' : 'Returned'}
                  </th>
                  <th className="py-2 px-2.5 text-right">Unrecovered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sortedAdms.map((a) => (
                  <tr
                    key={a.admCode}
                    onClick={() => onFilterByAdm(a.admCode, viewMode === 'OUTSTANDING')}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="py-2 px-2.5">
                      <div className="font-semibold text-slate-900">{a.admName}</div>
                      <div className="text-[10px] font-mono text-slate-400">{a.admCode}</div>
                    </td>
                    <td className="py-2 px-2 text-slate-600">{a.teamName || '—'}</td>
                    <td className="py-2 px-2 text-center font-mono tabular-nums">{a.totalReturns}</td>
                    <td className="py-2 px-2 text-center font-mono tabular-nums">{a.repeatCustomersCount}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">{formatCompactLKR(a.totalValue)}</td>
                    <td className="py-2 px-2.5 text-right font-mono tabular-nums text-red-600 font-semibold">
                      {formatCompactLKR(a.unrecoveredExposure)}
                    </td>
                  </tr>
                ))}
                {sortedAdms.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      No ADM records found inside this Division scope.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Cross-Team Comparative Benchmarking (Anonymized Peer Divisions for Division Heads) */}
      {benchmarks && (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="p-2 bg-slate-900 text-white rounded-md shrink-0">
                <BarChart3 className="w-4 h-4 text-[#CC0000]" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Cross-Team Comparative Benchmarking
                </h3>
                <p className="text-xs text-slate-500">
                  {isDivisionHeadRole
                    ? 'Compare your Team performance against anonymized peer Teams & company averages. Peer division identities, customers, and cheque details remain strictly hidden.'
                    : 'Enterprise Team benchmarking ranked by returned-cheque value and recovery rate.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs border border-slate-200 bg-slate-50 rounded-md px-3.5 py-2">
              <div>
                <span className="text-[10px] text-slate-500 uppercase block">Company Avg Return</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {formatCompactLKR(benchmarks.companyAverageReturnValue)}
                </span>
              </div>
              <div className="h-6 w-px bg-slate-200" />
              <div>
                <span className="text-[10px] text-slate-500 uppercase block">Company Avg Recovery</span>
                <span className="font-mono font-bold text-emerald-700 tabular-nums">
                  {benchmarks.companyAverageRecoveryRate.toFixed(1)}%
                </span>
              </div>
              <div className="h-6 w-px bg-slate-200" />
              <div>
                <span className="text-[10px] text-slate-500 uppercase block">Company Avg Count</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {benchmarks.companyAverageReturnsCount}
                </span>
              </div>
            </div>
          </div>

          {benchmarkChartRows.length > 0 && (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={benchmarkChartRows} margin={{ top: 8, right: 16, bottom: 8, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis dataKey="teamLabel" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => formatCompactLKR(v)} />
                  <Tooltip formatter={(v: any) => [formatLKR(Number(v)), 'Returned Value']} />
                  <Bar dataKey="totalValue" name="Returned Value" radius={[4, 4, 0, 0]}>
                    {benchmarkChartRows.map((entry, idx) => (
                      <Cell
                        key={`cell-${idx}`}
                        fill={entry.isOwnTeam ? '#CC0000' : '#94A3B8'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          <div className="overflow-x-auto border border-slate-200 rounded">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100/80 border-b border-slate-200 text-slate-700 font-semibold">
                <tr>
                  <th className="py-2.5 px-3 text-center">Rank (Value)</th>
                  <th className="py-2.5 px-2.5 text-center">Rank (Rec %)</th>
                  <th className="py-2.5 px-3">Team / Benchmark Cohort</th>
                  <th className="py-2.5 px-2 text-center">Returns</th>
                  <th className="py-2.5 px-2 text-center">Repeat Cx</th>
                  <th className="py-2.5 px-2 text-right">Returned Value</th>
                  <th className="py-2.5 px-2 text-right">Unrecovered</th>
                  <th className="py-2.5 px-3 text-right">Recovery %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {benchmarks.rows.map((row) => (
                  <tr
                    key={row.teamId}
                    className={
                      row.isOwnTeam
                        ? 'bg-red-50/50 font-medium'
                        : 'hover:bg-slate-50/70'
                    }
                  >
                    <td className="py-2 px-3 text-center font-mono tabular-nums font-bold text-slate-900">
                      #{row.rankByValue}
                    </td>
                    <td className="py-2 px-2.5 text-center font-mono tabular-nums text-slate-700">
                      #{row.rankByRecoveryRate}
                    </td>
                    <td className="py-2 px-3">
                      <div className="flex items-center gap-2">
                        <span className={row.isOwnTeam ? 'font-bold text-[#CC0000]' : 'text-slate-700'}>
                          {row.teamLabel}
                        </span>
                        {row.isOwnTeam && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-red-100 text-red-800 border border-red-200">
                            YOUR TEAM
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-400">{row.divisionLabel}</div>
                    </td>
                    <td className="py-2 px-2 text-center font-mono tabular-nums">{row.totalReturns}</td>
                    <td className="py-2 px-2 text-center font-mono tabular-nums">{row.repeatCustomersCount}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold">
                      {formatLKR(row.totalValue)}
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-red-700">
                      {formatLKR(row.unrecoveredExposure)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-emerald-700">
                      {row.recoveryRateByValue.toFixed(1)}%
                    </td>
                  </tr>
                ))}
                {benchmarks.rows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      No team benchmark data available yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Top Customers with Returned Cheques (Scoped to Own Division) */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Top Customers with Returned Cheques (Division Scope)
          </h3>
          <p className="text-xs text-slate-500">
            Highest-exposure accounts inside your authorized Division ranked by returned-cheque value
          </p>
        </div>
        <div className="overflow-x-auto border border-slate-200 rounded">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-2 px-3">Customer</th>
                <th className="py-2 px-2">ADM / Team</th>
                <th className="py-2 px-2 text-center">Returns</th>
                <th className="py-2 px-2 text-center">Unresolved</th>
                <th className="py-2 px-2 text-right">Returned Value</th>
                <th className="py-2 px-3 text-right">Unrecovered</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {topCustomers.map((c) => (
                <tr
                  key={c.cxNumber}
                  onClick={() => onFilterByCustomer(c.cxNumber, viewMode === 'OUTSTANDING')}
                  className="hover:bg-slate-50 cursor-pointer"
                >
                  <td className="py-2 px-3">
                    <div className="font-semibold text-slate-900">{c.cxName}</div>
                    <div className="text-[10px] font-mono text-slate-400">{c.cxNumber}</div>
                  </td>
                  <td className="py-2 px-2 text-slate-600">
                    <div>{c.salesRepName || c.admNumber || '—'}</div>
                    <div className="text-[10px] text-slate-400">{c.teamName || '—'}</div>
                  </td>
                  <td className="py-2 px-2 text-center font-mono tabular-nums font-semibold">
                    {c.totalReturns}
                    {c.isRepeatCustomer && (
                      <span className="ml-1 text-[10px] text-red-600 font-bold">(Repeat)</span>
                    )}
                  </td>
                  <td className="py-2 px-2 text-center font-mono tabular-nums">{c.unresolvedCount}</td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold">
                    {formatLKR(c.totalValue)}
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-red-600">
                    {formatLKR(c.unrecoveredExposure)}
                  </td>
                </tr>
              ))}
              {topCustomers.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    No customer returned cheques recorded within this Division scope.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Search & Division Head Directory Table (for Admins/Management/Supervisors or Own Portfolio inspection) */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Division Portfolio Summary</h3>
            <p className="text-xs text-slate-500">
              Click any Division badge or Division Head row to drill down; click Unmapped items to filter and open those cheques or map them
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search Division Head or Division..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#CC0000]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-slate-100/70 border-b border-slate-200 text-slate-700 font-semibold">
                <th className="py-2.5 px-3">Division Head</th>
                <th className="py-2.5 px-2">Divisions</th>
                <th className="py-2.5 px-2 text-center">Teams</th>
                <th className="py-2.5 px-2 text-center">ADMs</th>
                <th className="py-2.5 px-2 text-center">Customers</th>
                <th className="py-2.5 px-2 text-center">Repeat Cx</th>
                <th className="py-2.5 px-2 text-right">Returned Value</th>
                <th className="py-2.5 px-2 text-right">Unrecovered</th>
                <th className="py-2.5 px-2 text-right">Recovery %</th>
                <th className="py-2.5 px-3 text-center">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredHeads.map((dh) => {
                const isUnmappedRow = dh.divisionHeadId === 'UNMAPPED_HEAD';
                const histHead = allHeadLookup.get(dh.divisionHeadId);
                const trueRecPct = histHead ? histHead.recoveryRateByValue : dh.recoveryRateByValue;
                return (
                  <tr
                    key={dh.divisionHeadId}
                    onClick={() => openDrilldown(dh, null)}
                    className={`cursor-pointer transition-colors group ${
                      isUnmappedRow ? 'bg-amber-50/40 hover:bg-amber-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-slate-900 group-hover:text-red-600 transition-colors">
                          {dh.divisionHeadName}
                        </span>
                        {isUnmappedRow && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
                            UNMAPPED ({dh.totalReturns})
                          </span>
                        )}
                        {dh.verificationStatus === 'NEEDS_VERIFICATION' && (
                          <span
                            className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300"
                            title={dh.verificationReason}
                          >
                            VERIFY
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400">{dh.divisionHeadId}</div>
                    </td>

                    <td className="py-2.5 px-2">
                      <div className="flex flex-wrap gap-1">
                        {dh.divisions.map((div) => {
                          const unmappedBadge = isUnmappedRow || isUnmappedDivisionLabel(div);
                          return (
                            <button
                              key={div}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (unmappedBadge) {
                                  onFilterByDivisionHead('UNMAPPED_HEAD', viewMode === 'OUTSTANDING');
                                } else {
                                  openDrilldown(dh, div);
                                }
                              }}
                              title={
                                unmappedBadge
                                  ? 'Filter and open unmapped cheques in Cheque Register'
                                  : `Drill down into ${div}`
                              }
                              className={`px-2 py-0.5 rounded border text-[10px] font-semibold transition-colors inline-flex items-center gap-1 ${
                                unmappedBadge
                                  ? 'bg-amber-100 text-amber-900 border-amber-300 hover:bg-amber-200'
                                  : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-red-50 hover:text-red-700 hover:border-red-200'
                              }`}
                            >
                              <span>{div}</span>
                              {unmappedBadge && <ExternalLink className="w-2.5 h-2.5" />}
                            </button>
                          );
                        })}
                      </div>
                    </td>

                    <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-800 tabular-nums">{dh.teamCount}</td>
                    <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-800 tabular-nums">{dh.admCount}</td>
                    <td className="py-2.5 px-2 text-center font-mono text-slate-700 tabular-nums">{dh.masterCustomerCount}</td>
                    <td className="py-2.5 px-2 text-center font-mono tabular-nums">{dh.repeatCustomersCount}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-slate-900">
                      {formatLKR(dh.totalValue)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-red-600">
                      {dh.unrecoveredExposure > 0 ? formatLKR(dh.unrecoveredExposure) : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-emerald-700">
                      {trueRecPct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <div className="inline-flex items-center gap-1">
                        {isUnmappedRow && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onFilterByDivisionHead('UNMAPPED_HEAD', viewMode === 'OUTSTANDING');
                            }}
                            title="Filter and open unmapped cheques in Cheque Register"
                            className="px-2 py-1 text-[11px] font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded inline-flex items-center gap-1"
                          >
                            <Filter className="w-3 h-3" />
                            <span>Open Cheques</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDrilldown(dh, null);
                          }}
                          className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-red-600 hover:bg-slate-100 rounded inline-flex items-center gap-1"
                        >
                          <span>{isUnmappedRow && canMapItems ? 'Map / Drill-down' : 'Drill-down'}</span>
                          <ChevronRight className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredHeads.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-slate-400 text-xs">
                    No Division Heads mapped inside your authorized scope yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Division Head / Division Drill-Down Modal */}
      {selectedHead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-start justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">{selectedHead.divisionHeadName}</h3>
                  {selectedDivisionScope ? (
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-red-100 text-red-800 border border-red-200">
                      Scope: {selectedDivisionScope}
                    </span>
                  ) : (
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                      {selectedHead.divisions.join(', ')}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {selectedHeadTeams.length} Teams · {selectedHeadAdms.length} ADMs · {selectedHeadCheques.length} Returned Cheques
                </div>
                {selectedHead.divisions.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 mt-2">
                    <button
                      type="button"
                      onClick={() => setSelectedDivisionScope(null)}
                      className={`px-2.5 py-0.5 rounded text-[11px] font-semibold border transition-colors ${
                        !selectedDivisionScope
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      All Divisions
                    </button>
                    {selectedHead.divisions.map((div) => {
                      const isActive =
                        selectedDivisionScope &&
                        div.trim().toLowerCase() === selectedDivisionScope.trim().toLowerCase();
                      return (
                        <button
                          key={div}
                          type="button"
                          onClick={() => setSelectedDivisionScope(div)}
                          className={`px-2.5 py-0.5 rounded text-[11px] font-semibold border transition-colors ${
                            isActive
                              ? 'bg-red-600 text-white border-red-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          }`}
                        >
                          {div}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={closeDrilldown}
                className="p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {selectedHead.divisionHeadId === 'UNMAPPED_HEAD' && (
              <div className="mx-6 mt-4 p-3 bg-amber-50 border border-amber-300 rounded text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Unmapped Items ({selectedHeadCheques.length} cheques):</strong> These cheques belong to customers or ADM codes without an active Division Head / Team mapping. Click <strong>Filter &amp; Open in Cheque Register</strong> to review all of them, click any row to inspect the cheque, or click <strong>Map</strong> to link them.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onFilterByDivisionHead('UNMAPPED_HEAD', viewMode === 'OUTSTANDING');
                    closeDrilldown();
                  }}
                  className="px-3 py-1.5 text-[11px] font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded shrink-0 inline-flex items-center gap-1"
                >
                  <Filter className="w-3.5 h-3.5" />
                  <span>Filter &amp; Open All ({selectedHeadCheques.length})</span>
                </button>
              </div>
            )}

            {selectedHead.verificationStatus === 'NEEDS_VERIFICATION' && selectedHead.verificationReason && (
              <div className="mx-6 mt-4 p-3 bg-amber-50 border border-amber-300 rounded text-xs text-amber-900 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{selectedHead.verificationReason}</span>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded">
                  <div className="text-[10px] text-slate-500 uppercase font-semibold">Returned Value</div>
                  <div className="text-base font-bold text-slate-900 font-mono mt-1 tabular-nums">
                    {formatLKR(selectedScopeMetrics.totalValue)}
                  </div>
                  <div className="text-[10px] text-slate-500">{selectedScopeMetrics.totalReturns} cheques</div>
                </div>
                <div className="p-3 bg-red-50 border border-red-200 rounded">
                  <div className="text-[10px] text-red-700 uppercase font-semibold">Unrecovered Exposure</div>
                  <div className="text-base font-bold text-red-700 font-mono mt-1 tabular-nums">
                    {formatLKR(selectedScopeMetrics.unrecoveredExposure)}
                  </div>
                </div>
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded">
                  <div className="text-[10px] text-emerald-700 uppercase font-semibold">Recovery Rate</div>
                  <div className="text-base font-bold text-emerald-700 font-mono mt-1 tabular-nums">
                    {selectedScopeMetrics.recoveryRateByValue.toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-emerald-600 font-mono">
                    {formatCompactLKR(selectedScopeMetrics.verifiedRecoveredValue)}
                  </div>
                </div>
                <div className="p-3 bg-amber-50 border border-amber-200 rounded">
                  <div className="text-[10px] text-amber-800 uppercase font-semibold">Repeat Customers</div>
                  <div className="text-base font-bold text-amber-800 font-mono mt-1 tabular-nums">
                    {selectedScopeMetrics.repeatCustomersCount}
                  </div>
                  <div className="text-[10px] text-amber-700">of {selectedScopeMetrics.affectedCustomersCount} affected</div>
                </div>
              </div>

              {selectedHeadTrends.length > 0 && (
                <div className="border border-slate-200 rounded-lg p-4">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-3">
                    {selectedDivisionScope ? `${selectedDivisionScope} Recovery Trend` : 'Division Head Recovery Trend'}
                  </h4>
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={selectedHeadTrends}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis dataKey="displayMonth" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} tickFormatter={(v) => formatCompactLKR(v)} />
                        <Tooltip formatter={(v: any, n: any) => [formatLKR(Number(v)), n]} />
                        <Bar dataKey="value" name="Returned Value" fill="#CC0000" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="recoveredValue" name="Recovered Value" fill="#16A34A" radius={[3, 3, 0, 0]} />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Returned Cheques Table in Scope */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
                    Returned Cheques in Scope ({selectedHeadCheques.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      const onlyOut = viewMode === 'OUTSTANDING';
                      if (selectedHead.divisionHeadId === 'UNMAPPED_HEAD') {
                        onFilterByDivisionHead('UNMAPPED_HEAD', onlyOut);
                      } else if (selectedDivisionScope) {
                        onFilterByDivision(selectedDivisionScope, onlyOut);
                      } else {
                        onFilterByDivisionHead(selectedHead.divisionHeadId, onlyOut);
                      }
                      closeDrilldown();
                    }}
                    className="text-[11px] font-semibold text-red-600 hover:text-red-700 inline-flex items-center gap-1"
                  >
                    <span>Open Filtered Register</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
                <div className="border border-slate-200 rounded overflow-hidden max-h-64 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold sticky top-0">
                      <tr>
                        <th className="py-2 px-2.5">Date</th>
                        <th className="py-2 px-2.5">Customer</th>
                        <th className="py-2 px-2">ADM</th>
                        <th className="py-2 px-2">Mapping Status</th>
                        <th className="py-2 px-2 text-right">Amount</th>
                        <th className="py-2 px-2 text-right">Unrecovered</th>
                        <th className="py-2 px-2.5 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedHeadCheques.slice(0, 100).map((rec) => {
                        const ctx = resolveChequeOrgContext(rec, custMap, admMap);
                        const unrec =
                          rec.recoveryStatus === 'RECOVERED' || rec.recoveryStatus === 'CLOSED_OTHER'
                            ? 0
                            : rec.remainingAmount !== undefined
                              ? rec.remainingAmount
                              : rec.amount;
                        const missingCust = !ctx.customerMaster;
                        const needsAdmMap = Boolean(ctx.customerMaster?.requiresAdmMapping);
                        const missingAdm = !ctx.admMaster;
                        const isItemUnmapped = !ctx.divisionHeadId || missingCust || needsAdmMap || missingAdm;

                        return (
                          <tr
                            key={rec.id}
                            onClick={() => onSelectCheque?.(rec)}
                            className={`hover:bg-slate-50 ${onSelectCheque ? 'cursor-pointer' : ''}`}
                          >
                            <td className="py-2 px-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                              {rec.datePosted}
                            </td>
                            <td className="py-2 px-2.5">
                              <div className="font-semibold text-slate-900">{rec.cxName}</div>
                              <div className="text-[10px] font-mono text-slate-400">{rec.cxNumber}</div>
                            </td>
                            <td className="py-2 px-2">
                              <div className="text-slate-700">{rec.admName || '—'}</div>
                              <div className="text-[10px] font-mono text-slate-400">{ctx.effectiveAdmNumber || rec.admCode || '—'}</div>
                            </td>
                            <td className="py-2 px-2">
                              {isItemUnmapped ? (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-semibold">
                                  {missingCust
                                    ? `Missing Cx & ADM ${rec.admCode || ''}`.trim()
                                    : needsAdmMap
                                      ? `Needs ADM Map (${rec.admCode || '?'})`
                                      : `Missing ADM ${rec.admCode || ''}`.trim()}
                                </span>
                              ) : (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                                  {ctx.division} · {rec.recoveryStatus}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 text-right font-mono font-semibold tabular-nums">
                              {formatLKR(rec.amount)}
                            </td>
                            <td className="py-2 px-2 text-right font-mono font-semibold text-red-600 tabular-nums">
                              {unrec > 0 ? formatLKR(unrec) : '—'}
                            </td>
                            <td className="py-2 px-2.5 text-center">
                              <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                                {onSelectCheque && (
                                  <button
                                    type="button"
                                    onClick={() => onSelectCheque(rec)}
                                    className="px-2 py-0.5 text-[10px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
                                  >
                                    Open
                                  </button>
                                )}
                                {isItemUnmapped && canMapItems && (
                                  <button
                                    type="button"
                                    onClick={() => openMapModalForCheque(rec)}
                                    className="px-2 py-0.5 text-[10px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded inline-flex items-center gap-1"
                                  >
                                    <Link2 className="w-2.5 h-2.5" />
                                    <span>Map</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {selectedHeadCheques.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-400">
                            No returned cheques inside this scope.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {selectedHeadTeams.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                    Teams Under {selectedHead.divisionHeadName} ({selectedHeadTeams.length})
                  </h4>
                  <div className="border border-slate-200 rounded overflow-hidden">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                        <tr>
                          <th className="py-2 px-2.5">Team</th>
                          <th className="py-2 px-2.5">Division</th>
                          <th className="py-2 px-2.5 text-center">ADMs</th>
                          <th className="py-2 px-2.5 text-center">Customers</th>
                          <th className="py-2 px-2.5 text-right">Returned Value</th>
                          <th className="py-2 px-2.5 text-right">Unrecovered</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedHeadTeams.map((t) => (
                          <tr
                            key={t.teamId}
                            onClick={() => {
                              onFilterByTeam(t.teamId, viewMode === 'OUTSTANDING');
                              closeDrilldown();
                            }}
                            className="hover:bg-slate-50 cursor-pointer"
                          >
                            <td className="py-2 px-2.5 font-semibold text-slate-900">{t.teamName}</td>
                            <td className="py-2 px-2.5 text-slate-600">{t.division}</td>
                            <td className="py-2 px-2.5 text-center font-mono tabular-nums">{t.admCount}</td>
                            <td className="py-2 px-2.5 text-center font-mono tabular-nums">{t.masterCustomerCount}</td>
                            <td className="py-2 px-2.5 text-right font-mono font-semibold tabular-nums">{formatLKR(t.totalValue)}</td>
                            <td className="py-2 px-2.5 text-right font-mono text-red-600 tabular-nums">
                              {formatLKR(t.unrecoveredExposure)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {selectedHeadAdms.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">
                    ADMs Reporting to Scope ({selectedHeadAdms.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedHeadAdms.map((a) => (
                      <div
                        key={a.id}
                        onClick={() => {
                          onFilterByAdm(a.admNumber, viewMode === 'OUTSTANDING');
                          closeDrilldown();
                        }}
                        className="p-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded text-xs flex items-center justify-between cursor-pointer"
                      >
                        <div>
                          <div className="font-semibold text-slate-900">{a.salesRepName}</div>
                          <div className="text-[10px] text-slate-500 font-mono">
                            {a.admNumber} · Emp {a.empId} · {a.teamName} ({a.division})
                          </div>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                            a.employeeStatus === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {a.employeeStatus}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-t border-slate-200 bg-slate-50">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const onlyOut = viewMode === 'OUTSTANDING';
                    if (selectedHead.divisionHeadId === 'UNMAPPED_HEAD') {
                      onFilterByDivisionHead('UNMAPPED_HEAD', onlyOut);
                    } else if (selectedDivisionScope) {
                      onFilterByDivision(selectedDivisionScope, onlyOut);
                    } else {
                      onFilterByDivisionHead(selectedHead.divisionHeadId, onlyOut);
                    }
                    closeDrilldown();
                  }}
                  className="text-xs font-semibold text-red-600 hover:text-red-700 flex items-center gap-1"
                >
                  <span>
                    {selectedHead.divisionHeadId === 'UNMAPPED_HEAD'
                      ? 'Filter & Open Unmapped Cheques'
                      : selectedDivisionScope
                        ? `Filter & Open ${selectedDivisionScope} Cheques`
                        : `Filter Platform by ${selectedHead.divisionHeadName}`}
                  </span>
                  <ExternalLink className="w-3 h-3" />
                </button>

                {selectedHead.divisionHeadId !== 'UNMAPPED_HEAD' &&
                  selectedHead.divisions.map((div) => (
                    <button
                      key={div}
                      type="button"
                      onClick={() => {
                        onFilterByDivision(div, viewMode === 'OUTSTANDING');
                        closeDrilldown();
                      }}
                      className="text-xs font-semibold text-slate-700 hover:text-slate-900 flex items-center gap-1"
                    >
                      <span>Open {div} Cheques</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  ))}

                {selectedHead.divisionHeadId === 'UNMAPPED_HEAD' && onOpenOrgMapping && (
                  <button
                    type="button"
                    onClick={() => {
                      closeDrilldown();
                      onOpenOrgMapping('historical');
                    }}
                    className="text-xs font-semibold text-slate-700 hover:text-slate-900 flex items-center gap-1"
                  >
                    <span>Open Full Historical Linkage Audit</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={closeDrilldown}
                className="px-4 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Inline Map Unmapped Customer / ADM Modal */}
      {mappingCheque && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-lg shadow-2xl max-w-lg w-full border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-bold">Map Unmapped Item</h3>
                <p className="text-[11px] text-slate-300 font-mono">
                  {mappingCheque.cxNumber} · {mappingCheque.cxName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMappingCheque(null)}
                className="text-slate-400 hover:text-white p-1 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmMapping} className="p-5 space-y-4 text-xs overflow-y-auto">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded space-y-1 text-[11px]">
                <div>
                  <span className="text-slate-500">Cheque:</span>{' '}
                  <strong className="font-mono">{mappingCheque.id}</strong> · {formatLKR(mappingCheque.amount)}
                </div>
                <div>
                  <span className="text-slate-500">Historical ADM on Cheque:</span>{' '}
                  <strong>{mappingCheque.admCode || '—'}</strong> ({mappingCheque.admName || 'Unknown'})
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMapMode('LINK_CUSTOMER')}
                  className={`py-2 px-3 rounded border text-xs font-semibold transition-colors ${
                    mapMode === 'LINK_CUSTOMER'
                      ? 'bg-red-50 text-red-700 border-red-300'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Map Customer to Existing ADM#
                </button>
                <button
                  type="button"
                  onClick={() => setMapMode('CREATE_ADM')}
                  className={`py-2 px-3 rounded border text-xs font-semibold transition-colors ${
                    mapMode === 'CREATE_ADM'
                      ? 'bg-red-50 text-red-700 border-red-300'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Register Missing ADM# ({mappingCheque.admCode || 'New'})
                </button>
              </div>

              {mapError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded text-red-800 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{mapError}</span>
                </div>
              )}

              {mapMode === 'LINK_CUSTOMER' ? (
                <div className="space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Filter ADM List</label>
                    <input
                      type="text"
                      value={admSearch}
                      onChange={(e) => {
                        const nextQ = e.target.value;
                        setAdmSearch(nextQ);
                        const qLower = nextQ.trim().toLowerCase();
                        const nextMatches = qLower
                          ? admsMaster.filter(
                              (a) =>
                                a.admNumber.toLowerCase().includes(qLower) ||
                                a.salesRepName.toLowerCase().includes(qLower) ||
                                a.teamName.toLowerCase().includes(qLower) ||
                                a.division.toLowerCase().includes(qLower)
                            )
                          : admsMaster;
                        if (nextMatches.length > 0 && !nextMatches.some((a) => a.id === chosenAdmId)) {
                          setChosenAdmId(nextMatches[0].id);
                        }
                      }}
                      placeholder="Search by ADM#, Rep Name, Team, or Division..."
                      className="w-full px-3 py-1.5 border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-red-600"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Authoritative ADM# <span className="text-red-600">*</span>
                    </label>
                    <select
                      value={chosenAdmId}
                      onChange={(e) => setChosenAdmId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-red-600"
                      required
                    >
                      <option value="">-- Select ADM# --</option>
                      {filteredModalAdms.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.admNumber} — {a.salesRepName} ({a.teamName} / {a.division}) [{a.employeeStatus}]
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        ADM# <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={newAdmNumber}
                        onChange={(e) => setNewAdmNumber(e.target.value)}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded font-mono focus:outline-none focus:ring-1 focus:ring-red-600"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Emp ID <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={newAdmEmpId}
                        onChange={(e) => setNewAdmEmpId(e.target.value)}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded font-mono focus:outline-none focus:ring-1 focus:ring-red-600"
                        required
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">
                        Sales Rep Name <span className="text-red-600">*</span>
                      </label>
                      <input
                        type="text"
                        value={newAdmName}
                        onChange={(e) => setNewAdmName(e.target.value)}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-red-600"
                        required
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Status</label>
                      <select
                        value={newAdmStatus}
                        onChange={(e) => setNewAdmStatus(e.target.value as EmployeeStatus)}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-red-600"
                      >
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="INACTIVE">INACTIVE</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Assign to Team &amp; Division <span className="text-red-600">*</span>
                    </label>
                    <select
                      value={newAdmTeamId}
                      onChange={(e) => setNewAdmTeamId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded focus:outline-none focus:ring-1 focus:ring-red-600"
                      required
                    >
                      <option value="">-- Select Team --</option>
                      {teamsMaster.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.teamName} — Division: {t.division} (Head: {t.divisionHeadName})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setMappingCheque(null)}
                  disabled={mapBusy}
                  className="px-3.5 py-1.5 font-medium text-slate-600 hover:bg-slate-100 rounded"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={mapBusy}
                  className="px-4 py-1.5 font-semibold text-white bg-red-600 hover:bg-red-700 disabled:bg-red-300 rounded inline-flex items-center gap-1.5"
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                  <span>{mapBusy ? 'Saving...' : 'Save Mapping'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

const KpiCard: React.FC<{
  label: string;
  value: string;
  sub: string;
  tone?: 'neutral' | 'red' | 'emerald' | 'amber';
}> = ({ label, value, sub, tone = 'neutral' }) => {
  const cls =
    tone === 'red'
      ? 'bg-red-50/50 border-red-200 text-red-700'
      : tone === 'emerald'
        ? 'bg-emerald-50/50 border-emerald-200 text-emerald-700'
        : tone === 'amber'
          ? 'bg-amber-50/50 border-amber-200 text-amber-800'
          : 'bg-white border-slate-200 text-slate-900';
  return (
    <div className={`p-3 border rounded-lg ${cls}`}>
      <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-tight block truncate">
        {label}
      </span>
      <div className="text-lg font-bold font-mono tabular-nums mt-1 truncate">{value}</div>
      <div className="text-[10px] text-slate-500 mt-0.5 truncate">{sub}</div>
    </div>
  );
};
