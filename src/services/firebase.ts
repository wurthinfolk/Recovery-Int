/**
 * WÜRTH Lanka — Cheque Return Intelligence & Recovery Analytics Platform
 * Server-Backed Data Access & Legacy Local Storage Migration Bridge
 * Note: Google Login and hardcoded demo users have been permanently removed.
 */

import type {
  AdmMasterRecord,
  AnalyticalConfig,
  AuditLog,
  ChequeRecord,
  CrossTeamBenchmarkSummary,
  CustomerMasterRecord,
  DivisionHeadMaster,
  EmployeeStatus,
  ImportBatch,
  RecoveryAction,
  TeamMaster,
  UserProfile,
} from '../types';
import {
  apiBootstrapData,
  apiClearSampleRecords,
  apiGetAuditLogs,
  apiGetChequeCaseDetails,
  apiGetImportBatches,
  apiLogRecoveryAction,
  apiMapSingleCustomer,
  apiMigrateLocalBrowserData,
  apiPurgeDatabase,
  apiRecordAuditEvent,
  apiResetDataset,
  apiSaveAdmBatch,
  apiSaveBatchCheques,
  apiSaveChequeRecord,
  apiSaveCustomerBatch,
  apiSaveSingleAdm,
  apiSaveSingleDivisionHead,
  apiSaveSingleTeam,
  apiUpdateConfig,
} from './api';
import { canManageOrg, canManageSettings } from './permissions';

// Legacy browser cache keys (used ONLY for one-time Admin migration of pre-upgrade browser data)
const CACHE_CHEQUES_KEY = 'wurth_cheques_v1';
const CACHE_ACTIONS_KEY = 'wurth_actions_v1';
const CACHE_BATCHES_KEY = 'wurth_batches_v1';
const CACHE_DIVISION_HEADS_KEY = 'wurth_division_heads_v1';
const CACHE_TEAMS_KEY = 'wurth_teams_v1';
const CACHE_ADMS_KEY = 'wurth_adms_v1';
const CACHE_CUSTOMERS_KEY = 'wurth_customers_v1';
const CACHE_MIGRATED_FLAG = 'wurth_server_migrated_v1';

const IDB_NAME = 'wurth_recovery_store_v1';
const IDB_STORE = 'kv_lists';

function openPersistentDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGetList<T>(key: string): Promise<T[] | null> {
  const idb = await openPersistentDb();
  if (!idb) return null;
  return new Promise((resolve) => {
    try {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        resolve(Array.isArray(req.result) ? (req.result as T[]) : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLocalStorageSync<T>(key: string): T[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : null;
  } catch {
    return null;
  }
}

async function readLegacyList<T>(key: string): Promise<T[]> {
  const fromIdb = await idbGetList<T>(key);
  if (fromIdb && fromIdb.length > 0) return fromIdb;
  const fromLs = readLocalStorageSync<T>(key);
  return fromLs || [];
}

/**
 * If a System Administrator previously uploaded production data into local browser
 * storage before server-side persistence was enabled, migrate it once cleanly.
 */
export async function migrateLegacyLocalDataIfNeeded(currentUser: UserProfile): Promise<number> {
  if (!canManageSettings(currentUser.role)) return 0;
  try {
    if (localStorage.getItem(CACHE_MIGRATED_FLAG) === 'true') return 0;
    const [cheques, divisionHeads, teams, adms, customers, actions, batches] = await Promise.all([
      readLegacyList<ChequeRecord>(CACHE_CHEQUES_KEY),
      readLegacyList<DivisionHeadMaster>(CACHE_DIVISION_HEADS_KEY),
      readLegacyList<TeamMaster>(CACHE_TEAMS_KEY),
      readLegacyList<AdmMasterRecord>(CACHE_ADMS_KEY),
      readLegacyList<CustomerMasterRecord>(CACHE_CUSTOMERS_KEY),
      readLegacyList<RecoveryAction>(CACHE_ACTIONS_KEY),
      readLegacyList<ImportBatch>(CACHE_BATCHES_KEY),
    ]);

    const realCheques = cheques.filter((c) => !c.isSample);
    const hasLegacyData =
      realCheques.length > 0 ||
      divisionHeads.length > 0 ||
      teams.length > 0 ||
      adms.length > 0 ||
      customers.length > 0;

    if (!hasLegacyData) {
      localStorage.setItem(CACHE_MIGRATED_FLAG, 'true');
      return 0;
    }

    const migratedCount = await apiMigrateLocalBrowserData({
      cheques: realCheques,
      divisionHeads,
      teams,
      adms,
      customers,
      actions,
      batches,
    });
    localStorage.setItem(CACHE_MIGRATED_FLAG, 'true');
    return migratedCount;
  } catch {
    return 0;
  }
}

// ============================================================
// Audit & History Endpoints
// ============================================================

export async function recordAuditLog(
  log: Omit<AuditLog, 'id' | 'timestamp'>
): Promise<void> {
  await apiRecordAuditEvent({
    recordId: log.recordId,
    recordType: log.recordType,
    operation: log.operation,
    details: log.details,
  });
}

export async function getAuditLogs(username?: string): Promise<AuditLog[]> {
  return apiGetAuditLogs(username);
}

export async function getChequeCaseHistory(
  chequeId: string
): Promise<{ actions: RecoveryAction[]; auditTrail: AuditLog[] }> {
  return apiGetChequeCaseDetails(chequeId);
}

// ============================================================
// Cheque & Recovery Endpoints (Server-Enforced Scope & RBAC)
// ============================================================

export async function getChequeRecords(): Promise<ChequeRecord[]> {
  const payload = await apiBootstrapData();
  return payload.chequeRecords;
}

export async function saveChequeRecord(
  record: ChequeRecord,
  _currentUser: UserProfile,
  isEdit = false
): Promise<void> {
  await apiSaveChequeRecord(record, isEdit);
}

export async function saveBatchChequeRecords(
  records: ChequeRecord[],
  batch: ImportBatch,
  _currentUser: UserProfile
): Promise<void> {
  await apiSaveBatchCheques(records, batch);
}

export async function addRecoveryAction(
  action: Omit<RecoveryAction, 'id' | 'createdAt'>,
  updatedCheque: ChequeRecord,
  _currentUser: UserProfile
): Promise<{
  action: RecoveryAction;
  updatedCheque: ChequeRecord;
  chequeRecords: ChequeRecord[];
  recoveryActions?: RecoveryAction[];
}> {
  return apiLogRecoveryAction(action, updatedCheque);
}

export async function getRecoveryActions(chequeId?: string): Promise<RecoveryAction[]> {
  if (chequeId) {
    const res = await apiGetChequeCaseDetails(chequeId);
    return res.actions;
  }
  const payload = await apiBootstrapData();
  return payload.recoveryActions;
}

export async function getImportBatches(): Promise<ImportBatch[]> {
  return apiGetImportBatches();
}

export async function getAnalyticalConfig(): Promise<AnalyticalConfig> {
  const payload = await apiBootstrapData();
  return payload.config;
}

export async function saveAnalyticalConfig(
  config: AnalyticalConfig,
  _currentUser: UserProfile
): Promise<void> {
  await apiUpdateConfig(config);
}

export async function resetDataset(
  loadSample = false,
  _currentUser: UserProfile
): Promise<ChequeRecord[]> {
  return apiResetDataset(loadSample);
}

export async function clearSampleRecordsOnly(_currentUser: UserProfile): Promise<ChequeRecord[]> {
  return apiClearSampleRecords();
}

export interface ClearDatabaseOptions {
  clearCheques: boolean;
  clearActions: boolean;
  clearBatches: boolean;
  clearAuditLogs: boolean;
  clearOrgMaster?: boolean;
}

export interface ClearDatabaseResult {
  deletedCheques: number;
  deletedActions: number;
  deletedBatches: number;
  deletedAuditLogs: number;
  deletedOrgMaster?: number;
}

export async function clearEntireDatabase(
  currentUser: UserProfile,
  options: ClearDatabaseOptions
): Promise<ClearDatabaseResult> {
  if (!canManageSettings(currentUser.role)) {
    throw new Error('Unauthorized: Only System Administrators can purge the database.');
  }
  return apiPurgeDatabase(options);
}

// ============================================================
// Organization Master Persistence (Server-Backed)
// ============================================================

export async function getDivisionHeadMasterRecords(): Promise<DivisionHeadMaster[]> {
  const payload = await apiBootstrapData();
  return payload.divisionHeads;
}

export async function getTeamMasterRecords(): Promise<TeamMaster[]> {
  const payload = await apiBootstrapData();
  return payload.teams;
}

export async function getAdmMasterRecords(): Promise<AdmMasterRecord[]> {
  const payload = await apiBootstrapData();
  return payload.adms;
}

export async function getCustomerMasterRecords(): Promise<CustomerMasterRecord[]> {
  const payload = await apiBootstrapData();
  return payload.customers;
}

export async function saveAdmMasterBatch(
  admsToUpsert: AdmMasterRecord[],
  teamsToUpsert: TeamMaster[],
  divisionHeadsToUpsert: DivisionHeadMaster[],
  batch: ImportBatch,
  _currentUser: UserProfile
): Promise<void> {
  await apiSaveAdmBatch(admsToUpsert, teamsToUpsert, divisionHeadsToUpsert, batch);
}

export async function saveCustomerMasterBatch(
  customersToUpsert: CustomerMasterRecord[],
  batch: ImportBatch,
  _currentUser: UserProfile
): Promise<void> {
  await apiSaveCustomerBatch(customersToUpsert, batch);
}

function normOrgDisplay(val: string): string {
  return String(val || '').trim().replace(/\s+/g, ' ');
}

function normOrgKey(val: string): string {
  return normOrgDisplay(val).toLowerCase();
}

export async function mapCustomerToAdmMaster(
  customer: CustomerMasterRecord,
  adm: AdmMasterRecord,
  currentUser: UserProfile
): Promise<{
  customer: CustomerMasterRecord;
  benchmarks: CrossTeamBenchmarkSummary;
}> {
  if (!canManageOrg(currentUser.role)) {
    throw new Error('Unauthorized: Only System Administrators can modify customer-to-ADM mappings.');
  }
  return apiMapSingleCustomer({
    id: customer.id,
    customerId: customer.customerId,
    customerName: customer.customerName,
    admId: adm.id,
    customerPhone: customer.customerPhone,
    customerStatus: adm.employeeStatus === 'ACTIVE' ? 'ACTIVE' : 'NEEDS_REVIEW',
    assignmentEffectiveDate: new Date().toISOString().slice(0, 10),
    reason: 'Manual ADM mapping resolution',
  });
}

export interface SaveDivisionHeadInput {
  id?: string;
  name: string;
  divisions: string[];
  verificationStatus?: 'VERIFIED' | 'NEEDS_VERIFICATION';
  verificationReason?: string;
}

export async function saveDivisionHeadMaster(
  input: SaveDivisionHeadInput,
  currentUser: UserProfile
): Promise<{
  divisionHead: DivisionHeadMaster;
  divisionHeads: DivisionHeadMaster[];
  updatedTeams: TeamMaster[];
  updatedAdms: AdmMasterRecord[];
  updatedCustomers: CustomerMasterRecord[];
  benchmarks: CrossTeamBenchmarkSummary;
}> {
  if (!canManageOrg(currentUser.role)) {
    throw new Error('Unauthorized: Only System Administrators can modify Division Heads.');
  }

  const name = normOrgDisplay(input.name);
  if (!name) throw new Error('Division Head Name is required.');

  const cleanedDivisions = Array.from(
    new Map(
      (input.divisions || [])
        .map((d) => normOrgDisplay(d))
        .filter(Boolean)
        .map((d) => [normOrgKey(d), d])
    ).values()
  );
  if (cleanedDivisions.length === 0) {
    throw new Error('At least one Division is required.');
  }

  return apiSaveSingleDivisionHead({
    id: input.id,
    name,
    divisions: cleanedDivisions,
    verificationStatus: input.verificationStatus,
    verificationReason: input.verificationReason,
  });
}

export interface SaveTeamInput {
  id?: string;
  teamName: string;
  division: string;
  divisionHeadId: string;
}

export async function saveTeamMaster(
  input: SaveTeamInput,
  currentUser: UserProfile
): Promise<{
  team: TeamMaster;
  divisionHeads: DivisionHeadMaster[];
  updatedAdms: AdmMasterRecord[];
  updatedCustomers: CustomerMasterRecord[];
  benchmarks: CrossTeamBenchmarkSummary;
}> {
  if (!canManageOrg(currentUser.role)) {
    throw new Error('Unauthorized: Only System Administrators can modify Teams.');
  }

  const teamName = normOrgDisplay(input.teamName);
  const division = normOrgDisplay(input.division);
  if (!teamName) throw new Error('Team Name is required.');
  if (!division) throw new Error('Division Name is required.');
  if (!input.divisionHeadId) throw new Error('Division Head selection is required.');

  return apiSaveSingleTeam({
    id: input.id,
    teamName,
    division,
    divisionHeadId: input.divisionHeadId,
  });
}

export interface SaveAdmInput {
  id?: string;
  empId: string;
  admNumber: string;
  salesRepName: string;
  teamId: string;
  employeeStatus: EmployeeStatus;
  mobileNo: string;
  email: string;
  verificationStatus?: 'VERIFIED' | 'NEEDS_VERIFICATION';
  verificationReason?: string;
}

export async function saveAdmMaster(
  input: SaveAdmInput,
  currentUser: UserProfile
): Promise<{
  adm: AdmMasterRecord;
  updatedCustomers: CustomerMasterRecord[];
  benchmarks: CrossTeamBenchmarkSummary;
}> {
  if (!canManageOrg(currentUser.role)) {
    throw new Error('Unauthorized: Only System Administrators can modify ADM records.');
  }

  const empId = normOrgDisplay(input.empId);
  const admNumber = normOrgDisplay(input.admNumber);
  const salesRepName = normOrgDisplay(input.salesRepName);

  if (!empId) throw new Error('Emp ID is required.');
  if (!admNumber) throw new Error('ADM# is required.');
  if (!salesRepName) throw new Error('Sales Rep. Name is required.');
  if (!input.teamId) throw new Error('Assigned Team is required.');

  return apiSaveSingleAdm({
    id: input.id,
    empId,
    admNumber,
    salesRepName,
    teamId: input.teamId,
    employeeStatus: input.employeeStatus,
    mobileNo: normOrgDisplay(input.mobileNo),
    email: normOrgDisplay(input.email),
    verificationStatus: input.verificationStatus,
    verificationReason: input.verificationReason,
  });
}

export interface SaveCustomerInput {
  id?: string;
  customerId: string;
  customerName: string;
  admId?: string;
  customerPhone: string;
  customerStatus?: CustomerMasterRecord['customerStatus'];
  assignmentEffectiveDate?: string;
}

export async function saveCustomerMaster(
  input: SaveCustomerInput,
  currentUser: UserProfile
): Promise<{
  customer: CustomerMasterRecord;
  benchmarks: CrossTeamBenchmarkSummary;
}> {
  if (!canManageOrg(currentUser.role)) {
    throw new Error('Unauthorized: Only System Administrators can modify Customer Master records.');
  }

  const customerId = normOrgDisplay(input.customerId);
  const customerName = normOrgDisplay(input.customerName);

  if (!customerId) throw new Error('Customer ID is required.');
  if (!customerName) throw new Error('Customer Name is required.');

  return apiMapSingleCustomer({
    id: input.id,
    customerId,
    customerName,
    admId: input.admId,
    customerPhone: normOrgDisplay(input.customerPhone),
    customerStatus: input.customerStatus,
    assignmentEffectiveDate: input.assignmentEffectiveDate,
  });
}
