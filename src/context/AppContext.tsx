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
  apiDeleteImport,
  apiFinalizeImport,
  apiGetDatasetListPart,
  apiGetDatasetMetaPart,
  apiGetImports,
  apiGetRevision,
  apiLogout,
  apiMarkContractOpened,
  apiMe,
  apiStartImport,
  apiUpdateContract,
  apiUploadImportChunk,
  buildJsonChunks,
  setAuthToken,
  type ImportChunkKind,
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
  authNotice: string | null;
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
  const [authNotice, setAuthNotice] = useState<string | null>(null);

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

  const handleSessionExpired = useCallback(
    (message?: string) => {
      setAuthToken(null);
      setProfile(null);
      setImports([]);
      setActiveImportId('');
      setEditingContractNo(null);
      setSelectedContractNo(null);
      setDataError(null);
      clearDataset();
      setAuthNotice(message || 'Sesi berakhir atau tidak ditemukan. Silakan masuk kembali.');
    },
    [clearDataset]
  );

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
        const meta = await apiGetDatasetMetaPart(importId);

        const fetchAllPart = async <T, P = unknown>(kind: ImportChunkKind, limit = 400) => {
          const allItems: T[] = [];
          const allPii: Record<string, P> = {};
          if ((meta.counts[kind] || 0) === 0) {
            return { items: allItems, pii: allPii };
          }
          let offset: number | null = 0;
          while (offset !== null) {
            const page: { items: T[]; pii?: Record<string, P>; nextOffset: number | null; total: number } =
              await apiGetDatasetListPart<T, P>(importId, kind, offset, limit);
            if (page.items.length > 0) {
              allItems.push(...page.items);
            }
            if (page.pii) {
              Object.assign(allPii, page.pii);
            }
            offset = page.nextOffset;
          }
          return { items: allItems, pii: allPii };
        };

        // Load sequentially to avoid triggering parallel serverless cold starts on Vercel.
        const summaryPart = await fetchAllPart<SheetSummaryRow>('summaryRows', 450);
        const contractsPart = await fetchAllPart<ContractOperational, ContractPrivatePii>('contracts', 300);
        const prevPart = await fetchAllPart<ContractOperational>('previousContracts', 350);
        const visitsPart = await fetchAllPart<VisitOperational, VisitPrivateLocation>('visits', 300);
        const kpiPart = await fetchAllPart<KpiRecord>('kpiRecords', 450);
        const issuesPart = await fetchAllPart<QualityIssue>('qualityIssues', 450);

        setSheets(meta.sheets);
        setSummaryRows(summaryPart.items);
        setContracts(contractsPart.items);
        setContractsPiiCache(contractsPart.pii);
        setPreviousContracts(prevPart.items);
        setVisits(visitsPart.items);
        setVisitsPiiCache(visitsPart.pii);
        setKpiRecords(kpiPart.items);
        setQualityIssues(issuesPart.items);
        setDataRevision(meta.revision);
        revisionRef.current = meta.revision;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          handleSessionExpired(err.message);
          return;
        }
        if (!silent) {
          setDataError(err instanceof Error ? err.message : 'Gagal memuat data dari server.');
        }
      } finally {
        if (!silent) setIsLoadingData(false);
      }
    },
    [clearDataset, handleSessionExpired]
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
        if (err instanceof ApiError && err.status === 401) {
          handleSessionExpired(err.message);
          return;
        }
        if (!silent) {
          setDataError(err instanceof Error ? err.message : 'Gagal memuat daftar periode dari server.');
        }
      } finally {
        if (!silent) setIsLoadingData(false);
      }
    },
    [activeImportId, clearDataset, loadDatasetById, handleSessionExpired]
  );

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        const [drafts, recent] = await Promise.all([listOfflineDrafts(), listRecentOpenedLocal()]);
        if (active) {
          setOfflineDrafts(drafts);
          setRecentOpenedNos(recent.map((r) => r.contractNo));
        }
      } catch {
        // Ignore IndexedDB lookup failure on startup
      }

      try {
        const me = await apiMe();
        if (!active) return;
        setProfile(me.user);
        setActiveSection(me.user.role === 'viewer' ? 'dashboard' : 'update_abrn');
        setAuthNotice(null);
        setDataRevision(me.revision);
        revisionRef.current = me.revision;

        const { imports: list } = await apiGetImports();
        if (!active) return;
        setImports(list);
        if (list.length > 0) {
          const nextId = list[0].importId;
          setActiveImportId(nextId);
          setFilters((prev) => ({ ...prev, periodId: nextId }));
          await loadDatasetById(nextId, false);
        }
      } catch {
        // Not signed in or cookie expired; show login screen silently
      } finally {
        if (active) setReady(true);
      }
    };
    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  const completeAuth = useCallback(
    async (token: string, user: UserProfile) => {
      setAuthToken(token);
      setAuthNotice(null);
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
    setAuthNotice(null);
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
      const uploadPlan: Array<{
        kind: ImportChunkKind;
        items: unknown[];
        piiMap?: Record<string, unknown>;
      }> = [];

      const pushChunks = <T, P = unknown>(
        kind: ImportChunkKind,
        items: T[] | undefined,
        getPiiEntry?: (item: T) => { key: string; value: P } | null
      ) => {
        const built = buildJsonChunks(items || [], { maxBytes: 1_000_000, getPiiEntry });
        for (const c of built) {
          uploadPlan.push({
            kind,
            items: c.items,
            piiMap: c.piiMap as Record<string, unknown> | undefined,
          });
        }
      };

      pushChunks('summaryRows', bundle.summaryRows);
      pushChunks('contracts', bundle.contracts, (c) => {
        const pii = bundle.contractsPii?.[c.contractKey];
        return pii ? { key: c.contractKey, value: pii } : null;
      });
      pushChunks('previousContracts', bundle.previousContracts);
      pushChunks('visits', bundle.visits, (v) => {
        const pii = bundle.visitsPii?.[v.visitId];
        return pii ? { key: v.visitId, value: pii } : null;
      });
      pushChunks('kpiRecords', bundle.kpiRecords);
      pushChunks('qualityIssues', bundle.qualityIssues);

      onProgress?.('Menyiapkan sesi impor...');
      const { importId } = await apiStartImport({
        periodLabel: bundle.periodLabel,
        fileName: bundle.fileName,
        fileSizeBytes: bundle.fileSizeBytes,
        fileHash: bundle.fileHash,
        referenceDate: bundle.referenceDate,
        sheets: bundle.sheets || [],
      });

      try {
        const total = uploadPlan.length;
        for (let i = 0; i < total; i++) {
          const chunk = uploadPlan[i];
          const pct = Math.round(((i + 1) / total) * 100);
          onProgress?.(`Mengirim ${i + 1}/${total} (${pct}%)...`);
          await apiUploadImportChunk(importId, chunk);
        }

        onProgress?.('Menyelesaikan impor...');
        await apiFinalizeImport(importId);
      } catch (err) {
        // Best-effort cleanup of half-uploaded import session
        await apiDeleteImport(importId).catch(() => undefined);
        throw err;
      }

      onProgress?.('Memuat data dari server...');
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
    authNotice,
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
