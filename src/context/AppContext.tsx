import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { applyContractFilters, getFilterOptions } from '../lib/analytics';
import {
  ApiError,
  apiCommitImport,
  apiDeleteImport,
  apiGetDataset,
  apiGetImports,
  apiGetRevision,
  apiLogout,
  apiMarkContractOpened,
  apiUpdateContract,
  setAuthToken,
} from '../lib/apiClient';
import {
  listOfflineDrafts,
  listRecentOpenedLocal,
  recordRecentOpenedLocal,
  removeOfflineDraft,
  saveOfflineDraft,
} from '../lib/offlineQueue';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import type {
  ContractEditablePayload,
  ContractOperational,
  ContractPrivatePii,
  GlobalFilters,
  KpiRecord,
  NavSectionId,
  OfflineDraft,
  ParsedWorkbookBundle,
  QualityIssue,
  SheetMetadata,
  SheetSummaryRow,
  UserProfile,
  VisitOperational,
  VisitPrivateLocation,
  WorkbookImport,
} from '../types/collection';

const EMPTY_FILTERS: GlobalFilters = {
  periodId: '',
  date: '',
  collector: '',
  fac1: '',
  fac2: '',
  faCor: '',
  sc: '',
  product: '',
  bucket: '',
  contractStatus: '',
  paymentStatus: '',
};

export interface SaveContractOutcome {
  status: 'saved' | 'noop' | 'queued_offline' | 'conflict';
  changedCount?: number;
  message: string;
  draft?: OfflineDraft;
}

interface AppContextValue {
  ready: boolean;
  isOnline: boolean;
  profile: UserProfile | null;
  completeAuth: (token: string, user: UserProfile) => Promise<void>;
  signOut: () => Promise<void>;

  activeSection: NavSectionId;
  setActiveSection: (id: NavSectionId) => void;

  viewMode: 'mobile' | 'desktop';
  setViewMode: (mode: 'mobile' | 'desktop') => void;
  toggleViewMode: () => void;

  imports: WorkbookImport[];
  activeImportId: string;
  activeImport: WorkbookImport | null;
  selectImport: (importId: string) => Promise<void>;
  refreshImports: (silent?: boolean) => Promise<void>;
  deleteImport: (importId: string) => Promise<void>;

  isLoadingData: boolean;
  dataError: string | null;
  dataRevision: number;

  sheets: SheetMetadata[];
  summaryRows: SheetSummaryRow[];
  contracts: ContractOperational[];
  filteredContracts: ContractOperational[];
  previousContracts: ContractOperational[];
  contractsPiiCache: Record<string, ContractPrivatePii>;
  visits: VisitOperational[];
  visitsPiiCache: Record<string, VisitPrivateLocation>;
  kpiRecords: KpiRecord[];
  qualityIssues: QualityIssue[];

  filters: GlobalFilters;
  setFilter: <K extends keyof GlobalFilters>(key: K, value: GlobalFilters[K]) => void;
  resetFilters: () => void;
  filterOptions: ReturnType<typeof getFilterOptions>;

  commitParsedWorkbook: (
    bundle: ParsedWorkbookBundle,
    rawBuffer: ArrayBuffer | null,
    onProgress?: (msg: string) => void
  ) => Promise<string>;

  saveContractEdit: (params: {
    contractNo: string;
    baseVersion: number;
    customerLabel: string;
    updates: ContractEditablePayload;
    changeNote: string;
  }) => Promise<SaveContractOutcome>;

  markContractOpened: (contractNo: string) => Promise<void>;
  recentOpenedNos: string[];

  offlineDrafts: OfflineDraft[];
  isSyncingDrafts: boolean;
  syncOfflineDrafts: () => Promise<void>;
  resolveConflictUseServer: (draftId: string) => Promise<void>;
  resolveConflictOverwrite: (draft: OfflineDraft) => Promise<void>;
  discardOfflineDraft: (draftId: string) => Promise<void>;

  selectedContractNo: string | null;
  setSelectedContractNo: (contractNo: string | null) => void;
  editingContractNo: string | null;
  setEditingContractNo: (contractNo: string | null) => void;
  openContractForEdit: (contractNo: string) => void;
  openBucketDrilldown: (bucket: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const isOnline = useOnlineStatus();
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const [activeSection, setActiveSection] = useState<NavSectionId>('update_abrn');
  const [viewMode, setViewModeState] = useState<'mobile' | 'desktop'>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('gresik_view_mode');
      if (saved === 'mobile' || saved === 'desktop') return saved;
      return window.innerWidth >= 1024 ? 'desktop' : 'mobile';
    }
    return 'mobile';
  });
  const setViewMode = useCallback((mode: 'mobile' | 'desktop') => {
    setViewModeState(mode);
    try {
      window.localStorage.setItem('gresik_view_mode', mode);
    } catch {
      // Ignore storage errors
    }
  }, []);
  const toggleViewMode = useCallback(() => {
    setViewModeState((prev) => {
      const next = prev === 'mobile' ? 'desktop' : 'mobile';
      try {
        window.localStorage.setItem('gresik_view_mode', next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);
  const [imports, setImports] = useState<WorkbookImport[]>([]);
  const [activeImportId, setActiveImportId] = useState<string>('');
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [dataRevision, setDataRevision] = useState(0);
  const revisionRef = useRef(0);

  const [sheets, setSheets] = useState<SheetMetadata[]>([]);
  const [summaryRows, setSummaryRows] = useState<SheetSummaryRow[]>([]);
  const [contracts, setContracts] = useState<ContractOperational[]>([]);
  const [previousContracts, setPreviousContracts] = useState<ContractOperational[]>([]);
  const [contractsPiiCache, setContractsPiiCache] = useState<Record<string, ContractPrivatePii>>({});
  const [visits, setVisits] = useState<VisitOperational[]>([]);
  const [visitsPiiCache, setVisitsPiiCache] = useState<Record<string, VisitPrivateLocation>>({});
  const [kpiRecords, setKpiRecords] = useState<KpiRecord[]>([]);
  const [qualityIssues, setQualityIssues] = useState<QualityIssue[]>([]);

  const [filters, setFilters] = useState<GlobalFilters>(EMPTY_FILTERS);
  const [selectedContractNo, setSelectedContractNo] = useState<string | null>(null);
  const [editingContractNo, setEditingContractNo] = useState<string | null>(null);

  const [offlineDrafts, setOfflineDrafts] = useState<OfflineDraft[]>([]);
  const [isSyncingDrafts, setIsSyncingDrafts] = useState(false);
  const [recentOpenedNos, setRecentOpenedNos] = useState<string[]>([]);

  const clearDataset = useCallback(() => {
    setSheets([]);
    setSummaryRows([]);
    setContracts([]);
    setPreviousContracts([]);
    setContractsPiiCache({});
    setVisits([]);
    setVisitsPiiCache({});
    setKpiRecords([]);
    setQualityIssues([]);
  }, []);

  const loadDatasetById = useCallback(
    async (importId: string, silent = false) => {
      if (!importId) {
        clearDataset();
        return;
      }
      if (!silent) {
        setIsLoadingData(true);
        setDataError(null);
      }
      try {
        const data = await apiGetDataset(importId);
        setSheets(data.sheets);
        setSummaryRows(data.summaryRows);
        setContracts(data.contracts);
        setContractsPiiCache(data.contractsPii);
        setPreviousContracts(data.previousContracts || []);
        setVisits(data.visits);
        setVisitsPiiCache(data.visitsPii);
        setKpiRecords(data.kpiRecords);
        setQualityIssues(data.qualityIssues);
        setDataRevision(data.revision);
        revisionRef.current = data.revision;
      } catch (err) {
        if (!silent) {
          setDataError(err instanceof Error ? err.message : 'Gagal memuat data dari server.');
        }
      } finally {
        if (!silent) setIsLoadingData(false);
      }
    },
    [clearDataset]
  );

  const refreshImports = useCallback(
    async (silent = false) => {
      if (!silent) {
        setIsLoadingData(true);
        setDataError(null);
      }
      try {
        const { imports: list, revision } = await apiGetImports();
        setImports(list);
        setDataRevision(revision);
        revisionRef.current = revision;
        if (list.length > 0) {
          const nextId =
            activeImportId && list.some((i) => i.importId === activeImportId)
              ? activeImportId
              : list[0].importId;
          setActiveImportId(nextId);
          setFilters((prev) => ({ ...prev, periodId: nextId }));
          await loadDatasetById(nextId, silent);
        } else {
          setActiveImportId('');
          clearDataset();
        }
      } catch (err) {
        if (!silent) {
          setDataError(err instanceof Error ? err.message : 'Gagal memuat daftar periode dari server.');
        }
      } finally {
        if (!silent) setIsLoadingData(false);
      }
    },
    [activeImportId, clearDataset, loadDatasetById]
  );

  useEffect(() => {
    Promise.all([listOfflineDrafts(), listRecentOpenedLocal()])
      .then(([drafts, recent]) => {
        setOfflineDrafts(drafts);
        setRecentOpenedNos(recent.map((r) => r.contractNo));
      })
      .finally(() => setReady(true));
  }, []);

  const completeAuth = useCallback(
    async (token: string, user: UserProfile) => {
      setAuthToken(token);
      setProfile(user);
      setActiveSection(user.role === 'viewer' ? 'dashboard' : 'update_abrn');
      await refreshImports(false);
    },
    [refreshImports]
  );

  const signOut = useCallback(async () => {
    try {
      await apiLogout();
    } catch {
      // Ignore network errors during logout
    }
    setAuthToken(null);
    setProfile(null);
    setImports([]);
    setActiveImportId('');
    setEditingContractNo(null);
    setSelectedContractNo(null);
    clearDataset();
  }, [clearDataset]);

  // Live cross-device refresh polling (every 5s while authenticated and online)
  useEffect(() => {
    if (!profile || !isOnline) return;
    const timer = window.setInterval(async () => {
      try {
        const { revision, latestImportId } = await apiGetRevision();
        if (revision !== revisionRef.current) {
          const targetId = activeImportId || latestImportId;
          if (targetId) {
            await loadDatasetById(targetId, true);
            const { imports: list } = await apiGetImports();
            setImports(list);
            if (!activeImportId && list.length > 0) {
              setActiveImportId(list[0].importId);
            }
          }
        }
      } catch {
        // Silent retry on next tick
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [profile, isOnline, activeImportId, loadDatasetById]);

  const selectImport = useCallback(
    async (importId: string) => {
      setActiveImportId(importId);
      setEditingContractNo(null);
      setFilters({ ...EMPTY_FILTERS, periodId: importId });
      await loadDatasetById(importId, false);
    },
    [loadDatasetById]
  );

  const deleteImport = useCallback(
    async (importId: string) => {
      await apiDeleteImport(importId);
      const { imports: list } = await apiGetImports();
      setImports(list);
      if (list.length > 0) {
        const nextId = list[0].importId;
        setActiveImportId(nextId);
        await loadDatasetById(nextId, false);
      } else {
        setActiveImportId('');
        clearDataset();
      }
    },
    [loadDatasetById, clearDataset]
  );

  const commitParsedWorkbook = useCallback(
    async (
      bundle: ParsedWorkbookBundle,
      _rawBuffer: ArrayBuffer | null,
      onProgress?: (msg: string) => void
    ): Promise<string> => {
      onProgress?.('Mengirim seluruh 26 worksheet ke database pusat...');
      const { importId } = await apiCommitImport(bundle);
      onProgress?.('Memuat ulang master ABR N dari server...');
      const { imports: list } = await apiGetImports();
      setImports(list);
      setActiveImportId(importId);
      setFilters({ ...EMPTY_FILTERS, periodId: importId });
      await loadDatasetById(importId, false);
      return importId;
    },
    [loadDatasetById]
  );

  const markContractOpened = useCallback(
    async (contractNo: string) => {
      await recordRecentOpenedLocal(contractNo);
      setRecentOpenedNos((prev) => [contractNo, ...prev.filter((n) => n !== contractNo)].slice(0, 30));
      if (activeImportId && isOnline) {
        apiMarkContractOpened(activeImportId, contractNo).catch(() => {
          // Non-fatal
        });
      }
    },
    [activeImportId, isOnline]
  );

  const applyServerContractUpdate = useCallback(
    (contract: ContractOperational, pii: ContractPrivatePii | null, revision: number) => {
      setContracts((prev) =>
        prev.map((c) => (c.contractNo === contract.contractNo ? contract : c))
      );
      if (pii) {
        setContractsPiiCache((prev) => ({
          ...prev,
          [pii.contractKey]: pii,
        }));
      }
      setDataRevision(revision);
      revisionRef.current = revision;
    },
    []
  );

  const saveContractEdit = useCallback(
    async (params: {
      contractNo: string;
      baseVersion: number;
      customerLabel: string;
      updates: ContractEditablePayload;
      changeNote: string;
    }): Promise<SaveContractOutcome> => {
      if (!activeImportId) {
        throw new Error('Belum ada data periode aktif.');
      }

      const enqueueDraft = async (
        status: OfflineDraft['status'],
        errorMessage?: string,
        serverSnapshot?: OfflineDraft['serverSnapshot']
      ): Promise<OfflineDraft> => {
        const draft: OfflineDraft = {
          draftId: `draft_${activeImportId}_${params.contractNo}`,
          importId: activeImportId,
          contractNo: params.contractNo,
          customerLabel: params.customerLabel,
          baseVersion: params.baseVersion,
          updates: params.updates,
          changeNote: params.changeNote,
          createdAt: new Date().toISOString(),
          status,
          errorMessage,
          serverSnapshot,
        };
        await saveOfflineDraft(draft);
        const list = await listOfflineDrafts();
        setOfflineDrafts(list);
        return draft;
      };

      if (!isOnline) {
        const draft = await enqueueDraft('pending', 'Menunggu koneksi internet untuk disinkronkan.');
        return {
          status: 'queued_offline',
          message: 'Koneksi sedang terputus. Perubahan disimpan sebagai draft lokal dan akan dikirim saat online.',
          draft,
        };
      }

      try {
        const res = await apiUpdateContract({
          importId: activeImportId,
          contractNo: params.contractNo,
          expectedVersion: params.baseVersion,
          updates: params.updates,
          changeNote: params.changeNote,
          source: 'web_update',
        });

        applyServerContractUpdate(res.contract, res.pii, res.revision);
        await removeOfflineDraft(`draft_${activeImportId}_${params.contractNo}`).catch(() => undefined);
        setOfflineDrafts(await listOfflineDrafts());

        if (res.kind === 'noop') {
          return { status: 'noop', changedCount: 0, message: 'Tidak ada perubahan nilai yang terdeteksi.' };
        }
        return {
          status: 'saved',
          changedCount: res.changedCount || 0,
          message: `Berhasil menyimpan ${res.changedCount || 0} perubahan ke database pusat.`,
        };
      } catch (err) {
        if (err instanceof ApiError && err.status === 0) {
          const draft = await enqueueDraft('pending', err.message);
          return {
            status: 'queued_offline',
            message: 'Koneksi ke server terputus. Perubahan diamankan ke draft lokal.',
            draft,
          };
        }
        if (err instanceof ApiError && err.status === 409) {
          const data = err.data as { serverSnapshot?: OfflineDraft['serverSnapshot'] } | undefined;
          const draft = await enqueueDraft('conflict', err.message, data?.serverSnapshot);
          return {
            status: 'conflict',
            message: err.message,
            draft,
          };
        }
        throw err;
      }
    },
    [activeImportId, isOnline, applyServerContractUpdate]
  );

  const syncOfflineDrafts = useCallback(async () => {
    if (!profile || !isOnline || isSyncingDrafts) return;
    const current = await listOfflineDrafts();
    const pending = current.filter((d) => d.status === 'pending' || d.status === 'error');
    if (pending.length === 0) return;

    setIsSyncingDrafts(true);
    try {
      for (const draft of pending) {
        try {
          const res = await apiUpdateContract({
            importId: draft.importId,
            contractNo: draft.contractNo,
            expectedVersion: draft.baseVersion,
            updates: draft.updates,
            changeNote: draft.changeNote,
            source: 'offline_sync',
          });
          await removeOfflineDraft(draft.draftId);
          if (draft.importId === activeImportId) {
            applyServerContractUpdate(res.contract, res.pii, res.revision);
          }
        } catch (err) {
          if (err instanceof ApiError && err.status === 409) {
            const data = err.data as { serverSnapshot?: OfflineDraft['serverSnapshot'] } | undefined;
            await saveOfflineDraft({
              ...draft,
              status: 'conflict',
              errorMessage: err.message,
              serverSnapshot: data?.serverSnapshot,
            });
          } else if (err instanceof ApiError && err.status === 0) {
            break;
          } else {
            await saveOfflineDraft({
              ...draft,
              status: 'error',
              errorMessage: err instanceof Error ? err.message : 'Gagal sinkronisasi.',
            });
          }
        }
      }
      setOfflineDrafts(await listOfflineDrafts());
    } finally {
      setIsSyncingDrafts(false);
    }
  }, [profile, isOnline, isSyncingDrafts, activeImportId, applyServerContractUpdate]);

  useEffect(() => {
    if (profile && isOnline && offlineDrafts.some((d) => d.status === 'pending')) {
      void syncOfflineDrafts();
    }
  }, [isOnline, profile]);

  const resolveConflictUseServer = useCallback(
    async (draftId: string) => {
      await removeOfflineDraft(draftId);
      setOfflineDrafts(await listOfflineDrafts());
      if (activeImportId) await loadDatasetById(activeImportId, true);
    },
    [activeImportId, loadDatasetById]
  );

  const resolveConflictOverwrite = useCallback(
    async (draft: OfflineDraft) => {
      const res = await apiUpdateContract({
        importId: draft.importId,
        contractNo: draft.contractNo,
        expectedVersion: draft.serverSnapshot?.version ?? draft.baseVersion,
        updates: draft.updates,
        changeNote: draft.changeNote
          ? `${draft.changeNote} (resolusi konflik)`
          : 'Menimpa perubahan setelah tinjau konflik',
        source: 'offline_sync',
        forceOverwrite: true,
      });
      await removeOfflineDraft(draft.draftId);
      setOfflineDrafts(await listOfflineDrafts());
      if (draft.importId === activeImportId) {
        applyServerContractUpdate(res.contract, res.pii, res.revision);
      }
    },
    [activeImportId, applyServerContractUpdate]
  );

  const discardOfflineDraft = useCallback(async (draftId: string) => {
    await removeOfflineDraft(draftId);
    setOfflineDrafts(await listOfflineDrafts());
  }, []);

  const setFilter = useCallback(<K extends keyof GlobalFilters>(key: K, value: GlobalFilters[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters({ ...EMPTY_FILTERS, periodId: activeImportId });
  }, [activeImportId]);

  const openBucketDrilldown = useCallback((bucket: string) => {
    setFilters((prev) => ({ ...prev, bucket }));
    setActiveSection('portfolio');
  }, []);

  const openContractForEdit = useCallback((contractNo: string) => {
    setSelectedContractNo(null);
    setEditingContractNo(contractNo);
    setActiveSection('update_abrn');
  }, []);

  const filteredContracts = useMemo(() => applyContractFilters(contracts, filters), [contracts, filters]);
  const filterOptions = useMemo(() => getFilterOptions(contracts), [contracts]);
  const activeImport = useMemo(
    () => imports.find((i) => i.importId === activeImportId) || null,
    [imports, activeImportId]
  );

  const value: AppContextValue = {
    ready,
    isOnline,
    profile,
    completeAuth,
    signOut,
    activeSection,
    setActiveSection,
    viewMode,
    setViewMode,
    toggleViewMode,
    imports,
    activeImportId,
    activeImport,
    selectImport,
    refreshImports,
    deleteImport,
    isLoadingData,
    dataError,
    dataRevision,
    sheets,
    summaryRows,
    contracts,
    filteredContracts,
    previousContracts,
    contractsPiiCache,
    visits,
    visitsPiiCache,
    kpiRecords,
    qualityIssues,
    filters,
    setFilter,
    resetFilters,
    filterOptions,
    commitParsedWorkbook,
    saveContractEdit,
    markContractOpened,
    recentOpenedNos,
    offlineDrafts,
    isSyncingDrafts,
    syncOfflineDrafts,
    resolveConflictUseServer,
    resolveConflictOverwrite,
    discardOfflineDraft,
    selectedContractNo,
    setSelectedContractNo,
    editingContractNo,
    setEditingContractNo,
    openContractForEdit,
    openBucketDrilldown,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp harus digunakan di dalam AppProvider.');
  }
  return ctx;
}
