import { useCallback, useEffect, useRef, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  clearSheetsAccessToken,
  db,
  handleFirestoreError,
  testConnection,
} from '../lib/firebase';
import {
  AppConfig,
  AuditLogRecord,
  AuditLogType,
  ClientRecord,
  CloudBackupRecord,
  DEFAULT_CONFIG,
  ExpenseRecord,
  GisClientMarker,
  LIST_BULAN,
  OdpNode,
  PaymentProofMethod,
  PaymentProofRecord,
  PaymentProofStatus,
  SEED_CLIENTS,
  SEED_GIS_CLIENTS,
  SEED_ODPS,
  SEED_TICKETS,
  TicketRecord,
  TicketStatus,
} from '../types/billing';
import { authorizedFetch, getJatuhTempoStr } from '../lib/utils';

export type SyncState = 'saved' | 'saving' | 'synced-local' | 'error';

const LOCAL_MIRROR_KEY = 'gunz_workspace_local_v2';

function getSafePublicHttpsLogo(cfg: AppConfig): string {
  const candidate = String(cfg.publicLogoUrl || '').trim();
  if (candidate && candidate.startsWith('https://') && candidate.length <= 500) {
    return candidate;
  }
  const fallback = String(cfg.logoUrl || '').trim();
  if (fallback && fallback.startsWith('https://') && fallback.length <= 500) {
    return fallback;
  }
  return '';
}

export function useWorkspaceSync(
  sessionToken: string | null,
  notify: (type: 'success' | 'error' | 'info' | 'warning', text: string) => void
) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncState, setSyncState] = useState<SyncState>('saved');
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');

  const [config, setConfig] = useState<AppConfig>(() => {
    try {
      const saved = localStorage.getItem(`${LOCAL_MIRROR_KEY}_config`);
      if (saved) return { ...DEFAULT_CONFIG, ...JSON.parse(saved) };
    } catch {
      // ignore
    }
    return DEFAULT_CONFIG;
  });

  const [clients, setClients] = useState<ClientRecord[]>(() => {
    try {
      const saved = localStorage.getItem(`${LOCAL_MIRROR_KEY}_clients`);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });

  const [tickets, setTickets] = useState<TicketRecord[]>(() => {
    try {
      const saved = localStorage.getItem(`${LOCAL_MIRROR_KEY}_tickets`);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });

  const [expenses, setExpenses] = useState<ExpenseRecord[]>(() => {
    try {
      const saved = localStorage.getItem(`${LOCAL_MIRROR_KEY}_expenses`);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });

  const [odps, setOdps] = useState<OdpNode[]>(() => {
    try {
      const saved = localStorage.getItem(`${LOCAL_MIRROR_KEY}_odps`);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });

  const [gisClients, setGisClients] = useState<GisClientMarker[]>(() => {
    try {
      const saved = localStorage.getItem(`${LOCAL_MIRROR_KEY}_gisClients`);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return [];
  });

  const [backups, setBackups] = useState<CloudBackupRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [paymentProofs, setPaymentProofs] = useState<PaymentProofRecord[]>([]);

  const configDebounceRef = useRef<number | null>(null);
  const configRef = useRef<AppConfig>(config);
  const configRevRef = useRef<number>(0);
  const savingConfigRef = useRef<boolean>(false);
  const clientsRef = useRef<ClientRecord[]>(clients);
  const seededUidRef = useRef<string | null>(null);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    clientsRef.current = clients;
  }, [clients]);

  // Persist local mirror automatically for instant offline resilience
  useEffect(() => {
    try {
      localStorage.setItem(`${LOCAL_MIRROR_KEY}_config`, JSON.stringify(config));
      localStorage.setItem(`${LOCAL_MIRROR_KEY}_clients`, JSON.stringify(clients));
      localStorage.setItem(`${LOCAL_MIRROR_KEY}_tickets`, JSON.stringify(tickets));
      localStorage.setItem(`${LOCAL_MIRROR_KEY}_expenses`, JSON.stringify(expenses));
      localStorage.setItem(`${LOCAL_MIRROR_KEY}_odps`, JSON.stringify(odps));
      localStorage.setItem(`${LOCAL_MIRROR_KEY}_gisClients`, JSON.stringify(gisClients));
    } catch {
      // ignore quota
    }
  }, [config, clients, tickets, expenses, odps, gisClients]);

  // Boot testConnection & auth listener
  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (u) => {
      if (!u) clearSheetsAccessToken();
      setFirebaseUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const uid = firebaseUser?.uid || null;

  // Ensure initial workspace profile & config exist once per user login
  useEffect(() => {
    if (!authReady || !firebaseUser || seededUidRef.current === firebaseUser.uid) return;
    seededUidRef.current = firebaseUser.uid;
    const userUid = firebaseUser.uid;

    (async () => {
      try {
        const userRef = doc(db, 'users', userUid);
        const existingUser = await getDoc(userRef);
        await setDoc(
          userRef,
          {
            uid: userUid,
            email: firebaseUser.email || '',
            displayName: firebaseUser.displayName || 'Admin GUNZ',
            photoURL: firebaseUser.photoURL || '',
            biometricEnabled: existingUser.exists() ? Boolean(existingUser.data()?.biometricEnabled) : false,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        const cfgRef = doc(db, 'workspaces', userUid, 'config', 'main');
        const cfgSnap = await getDoc(cfgRef);
        if (!cfgSnap.exists()) {
          await setDoc(cfgRef, {
            ownerId: userUid,
            appName: config.appName,
            logoUrl: config.logoUrl,
            theme: config.theme,
            autoDarkMode: config.autoDarkMode,
            autoBackupInterval: config.autoBackupInterval,
            payment: config.payment,
            packages: config.packages,
            mikrotik: config.mikrotik,
            telegram: config.telegram,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        console.warn('Workspace bootstrap check:', err);
      }
    })();
  }, [authReady, firebaseUser]);

  // Real-time Firestore cross-device listeners
  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubs: Array<() => void> = [];

    // 1. Config
    unsubs.push(
      onSnapshot(
        doc(db, 'workspaces', uid, 'config', 'main'),
        (snap) => {
          if (snap.exists()) {
            // Skip overwriting local edits while a local config write is pending/in-flight
            if (configDebounceRef.current !== null || savingConfigRef.current) {
              return;
            }
            const d = snap.data();
            setConfig((prev) => ({
              ...prev,
              appName: d.appName || prev.appName,
              logoUrl: typeof d.logoUrl === 'string' ? d.logoUrl : prev.logoUrl,
              publicLogoUrl: typeof d.publicLogoUrl === 'string' ? d.publicLogoUrl : (prev.publicLogoUrl || ''),
              theme: d.theme || prev.theme,
              autoDarkMode: d.autoDarkMode ?? prev.autoDarkMode,
              autoBackupInterval: d.autoBackupInterval || prev.autoBackupInterval,
              payment: d.payment || prev.payment,
              packages: Array.isArray(d.packages) ? d.packages : prev.packages,
              mikrotik: d.mikrotik ? { ...prev.mikrotik, ...d.mikrotik } : prev.mikrotik,
              telegram: d.telegram ? { ...prev.telegram, ...d.telegram } : prev.telegram,
            }));
            setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
          }
        },
        (error) => handleFirestoreError(error, OperationType.GET, `workspaces/${uid}/config/main`)
      )
    );

    // 2. Clients
    unsubs.push(
      onSnapshot(
        query(collection(db, 'workspaces', uid, 'clients'), limit(250)),
        (snap) => {
          if (!snap.empty) {
            const items: ClientRecord[] = snap.docs.map((d) => {
              const x = d.data();
              const months: Record<string, 'Lunas' | 'Belum Lunas'> = {};
              LIST_BULAN.forEach((b) => {
                months[b] = x.months?.[b] === 'Lunas' ? 'Lunas' : 'Belum Lunas';
              });
              return {
                id: String(x.id || d.id),
                name: String(x.name || ''),
                ip: String(x.ip || ''),
                wa: String(x.wa || ''),
                tglPasang: String(x.tglPasang || ''),
                package: String(x.package || ''),
                price: Number(x.price) || 0,
                period: String(x.period || new Date().getFullYear()),
                tipeAkun: x.tipeAkun || 'Static',
                months,
                usedGb: Number(x.usedGb) || 0,
                maxUpload: String(x.maxUpload || '10M'),
                maxDownload: String(x.maxDownload || '20M'),
                isOnline: Boolean(x.isOnline),
                isIsolated: Boolean(x.isIsolated),
              };
            });
            setClients(items);
          } else {
            setClients([]);
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/clients`)
      )
    );

    // 3. Tickets
    unsubs.push(
      onSnapshot(
        query(collection(db, 'workspaces', uid, 'tickets'), limit(200)),
        (snap) => {
          if (!snap.empty) {
            setTickets(
              snap.docs.map((d) => {
                const x = d.data();
                return {
                  ticketId: String(x.ticketId || d.id),
                  clientId: String(x.clientId || ''),
                  clientName: String(x.clientName || ''),
                  jenisKeluhan: String(x.jenisKeluhan || ''),
                  tglLapor: String(x.tglLapor || ''),
                  status: (x.status as TicketStatus) || 'Menunggu',
                  keterangan: String(x.keterangan || ''),
                  solusi: String(x.solusi || ''),
                };
              })
            );
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/tickets`)
      )
    );

    // 4. Portal public trouble tickets submitted by clients
    unsubs.push(
      onSnapshot(
        query(collection(db, 'portal_tickets'), limit(50)),
        (snap) => {
          snap.docs.forEach((d) => {
            const pt = d.data();
            if (pt.ownerId === uid) {
              setTickets((prev) => {
                if (prev.some((t) => t.ticketId === pt.ticketId)) return prev;
                return [
                  {
                    ticketId: pt.ticketId,
                    clientId: pt.clientId,
                    clientName: pt.clientName,
                    jenisKeluhan: pt.jenisKeluhan,
                    tglLapor: new Date().toLocaleString('id-ID'),
                    status: 'Menunggu',
                    keterangan: pt.keterangan,
                    solusi: '',
                  },
                  ...prev,
                ];
              });
            }
          });
        },
        () => {
          // ignore if no portal tickets exist
        }
      )
    );

    // 5. Expenses
    unsubs.push(
      onSnapshot(
        query(collection(db, 'workspaces', uid, 'expenses'), limit(200)),
        (snap) => {
          setExpenses(
            snap.docs.map((d) => {
              const x = d.data();
              return {
                id: String(x.id || d.id),
                date: String(x.date || ''),
                desc: String(x.desc || ''),
                amount: Number(x.amount) || 0,
              };
            })
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/expenses`)
      )
    );

    // 6. ODPs
    unsubs.push(
      onSnapshot(
        query(collection(db, 'workspaces', uid, 'odps'), limit(100)),
        (snap) => {
          if (!snap.empty) {
            setOdps(
              snap.docs.map((d) => {
                const x = d.data();
                return {
                  id: String(x.id || d.id),
                  name: String(x.name || ''),
                  lat: Number(x.lat) || -7.9494694,
                  lng: Number(x.lng) || 112.6588612,
                  totalPort: Number(x.totalPort) || 8,
                  usedPort: Number(x.usedPort) || 0,
                };
              })
            );
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/odps`)
      )
    );

    // 7. GIS Clients
    unsubs.push(
      onSnapshot(
        query(collection(db, 'workspaces', uid, 'gisClients'), limit(200)),
        (snap) => {
          if (!snap.empty) {
            setGisClients(
              snap.docs.map((d) => {
                const x = d.data();
                return {
                  id: String(x.id || d.id),
                  name: String(x.name || ''),
                  ip: String(x.ip || ''),
                  lat: Number(x.lat) || -7.9494694,
                  lng: Number(x.lng) || 112.6588612,
                  status: x.status === 'OFFLINE' ? 'OFFLINE' : 'ONLINE',
                  odpId: String(x.odpId || ''),
                };
              })
            );
          }
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/gisClients`)
      )
    );

    // 8. Cloud Backups
    unsubs.push(
      onSnapshot(
        query(collection(db, 'workspaces', uid, 'backups'), orderBy('createdAt', 'desc'), limit(20)),
        (snap) => {
          setBackups(
            snap.docs.map((d) => {
              const x = d.data();
              const dt = x.createdAt?.toDate ? x.createdAt.toDate() : new Date();
              return {
                id: String(x.id || d.id),
                label: String(x.label || 'Cloud Snapshot'),
                backupType: x.backupType === 'auto' ? 'auto' : 'manual',
                clientCount: Number(x.clientCount) || 0,
                ticketCount: Number(x.ticketCount) || 0,
                createdAtLabel: dt.toLocaleString('id-ID'),
                payload: x.payload,
              };
            })
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/backups`)
      )
    );

    // 9. Cloud Audit Logs (latest 60 immutable entries)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'workspaces', uid, 'audit_logs'), orderBy('createdAt', 'desc'), limit(60)),
        (snap) => {
          setAuditLogs(
            snap.docs.map((d) => {
              const x = d.data();
              const dt = x.createdAt?.toDate ? x.createdAt.toDate() : new Date();
              return {
                id: String(x.id || d.id),
                ownerId: String(x.ownerId || uid),
                type: (x.type || 'config') as AuditLogType,
                title: String(x.title || ''),
                detail: String(x.detail || ''),
                actor: String(x.actor || 'Admin'),
                createdAtMs: dt.getTime(),
                createdAtLabel: dt.toLocaleString('id-ID'),
              };
            })
          );
        },
        (error) => handleFirestoreError(error, OperationType.LIST, `workspaces/${uid}/audit_logs`)
      )
    );

    // 10. Public Client Payment Proofs awaiting owner review
    unsubs.push(
      onSnapshot(
        query(collection(db, 'portal_payment_proofs'), where('ownerId', '==', uid), limit(50)),
        (snap) => {
          const items: Array<PaymentProofRecord & { _ts: number }> = snap.docs.map((d) => {
            const x = d.data();
            const createdDt = x.createdAt?.toDate ? x.createdAt.toDate() : new Date();
            const reviewedDt = x.reviewedAt?.toDate ? x.reviewedAt.toDate() : null;
            return {
              proofId: String(x.proofId || d.id),
              ownerId: String(x.ownerId || uid),
              clientId: String(x.clientId || ''),
              clientName: String(x.clientName || ''),
              months: Array.isArray(x.months) ? x.months.map(String) : [],
              amount: Number(x.amount) || 0,
              method: (x.method || 'Transfer Bank') as PaymentProofMethod,
              senderName: String(x.senderName || ''),
              note: String(x.note || ''),
              proofImage: String(x.proofImage || ''),
              status: (x.status || 'Menunggu') as PaymentProofStatus,
              adminNote: x.adminNote ? String(x.adminNote) : undefined,
              createdAtLabel: createdDt.toLocaleString('id-ID'),
              reviewedAtLabel: reviewedDt ? reviewedDt.toLocaleString('id-ID') : undefined,
              _ts: createdDt.getTime(),
            };
          });
          items.sort((a, b) => b._ts - a._ts);
          setPaymentProofs(items.map(({ _ts, ...rest }) => rest));
        },
        (error) => handleFirestoreError(error, OperationType.LIST, 'portal_payment_proofs')
      )
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, uid]);

  // --- AUTOSAVE CONFIG (Safe outside React state updater, prevents stale overwrite & base64 truncation) ---
  const updateConfig = useCallback(
    (updater: Partial<AppConfig> | ((prev: AppConfig) => AppConfig)) => {
      const prev = configRef.current;
      const candidate = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
      const rawLogo = typeof candidate.logoUrl === 'string' ? candidate.logoUrl.trim() : '';

      let safeLogoUrl = rawLogo;
      if (rawLogo.length > 195000) {
        notify('error', 'Ukuran logo melebihi batas cloud (maks. ~190 KB). Kompres atau pilih gambar lebih kecil.');
        safeLogoUrl = prev.logoUrl;
      }

      let safePublicLogo = String(candidate.publicLogoUrl || '').trim();
      if (safePublicLogo && (!safePublicLogo.startsWith('https://') || safePublicLogo.length > 500)) {
        notify('error', 'URL logo publik harus diawali https:// dan maksimal 500 karakter.');
        safePublicLogo = prev.publicLogoUrl || '';
      }

      const next: AppConfig = {
        ...candidate,
        logoUrl: safeLogoUrl,
        publicLogoUrl: safePublicLogo,
      };

      configRef.current = next;
      const rev = ++configRevRef.current;
      setConfig(next);
      setSyncState('saving');

      try {
        localStorage.setItem(`${LOCAL_MIRROR_KEY}_config`, JSON.stringify(next));
      } catch {
        // ignore quota
      }

      if (configDebounceRef.current !== null) {
        window.clearTimeout(configDebounceRef.current);
      }

      configDebounceRef.current = window.setTimeout(async () => {
        configDebounceRef.current = null;
        if (!uid) {
          setSyncState('synced-local');
          setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
          return;
        }
        const path = `workspaces/${uid}/config/main`;
        savingConfigRef.current = true;
        try {
          const publicLogo = getSafePublicHttpsLogo(next);
          await setDoc(doc(db, 'workspaces', uid, 'config', 'main'), {
            ownerId: uid,
            appName: next.appName.slice(0, 80),
            logoUrl: next.logoUrl || '',
            publicLogoUrl: next.publicLogoUrl || '',
            theme: next.theme,
            autoDarkMode: next.autoDarkMode,
            autoBackupInterval: next.autoBackupInterval,
            payment: next.payment,
            packages: next.packages.slice(0, 50),
            mikrotik: { ...next.mikrotik, password: '' }, // never persist router password in config doc
            telegram: next.telegram,
            updatedAt: serverTimestamp(),
          });

          if (rev === configRevRef.current) {
            setSyncState('saved');
            setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
          }

          // Keep public portal_invoices synced with latest appName, HTTPS logo, bank, wallet & QRIS
          if (clientsRef.current.length > 0) {
            const bankSummary = next.payment.bankName
              ? `${next.payment.bankName} - ${next.payment.bankAcc} (A/N ${next.payment.bankAn})`
              : 'Hubungi Admin';
            const walletSummary = next.payment.walletName
              ? `${next.payment.walletName} - ${next.payment.walletNum}`
              : 'Hubungi Admin';
            Promise.all(
              clientsRef.current.slice(0, 120).map((c) =>
                setDoc(doc(db, 'portal_invoices', c.id), {
                  clientId: c.id,
                  ownerId: uid,
                  name: c.name.slice(0, 120),
                  package: c.package.slice(0, 120),
                  price: Number(c.price) || 0,
                  period: String(c.period || new Date().getFullYear()),
                  dueDay: getJatuhTempoStr(c.tglPasang),
                  tipeAkun: c.tipeAkun,
                  months: c.months,
                  appName: next.appName.slice(0, 80),
                  logoUrl: publicLogo,
                  bankSummary: bankSummary.slice(0, 200),
                  walletSummary: walletSummary.slice(0, 200),
                  walletNum: String(next.payment.walletNum || '').slice(0, 40),
                  merchantName: String(next.payment.bankAn || next.appName || '').slice(0, 120),
                  merchantCity: String(next.payment.merchantCity || '').slice(0, 80),
                  staticQris: String(next.payment.staticQris || '').trim().slice(0, 1500),
                  updatedAt: serverTimestamp(),
                }).catch(() => {})
              )
            ).catch(() => {});
          }
        } catch (err) {
          setSyncState('error');
          handleFirestoreError(err, OperationType.WRITE, path);
        } finally {
          if (rev === configRevRef.current) {
            savingConfigRef.current = false;
          }
        }
      }, 350);
    },
    [uid, notify]
  );

  // Sync non-PII invoice to /portal_invoices/{clientId}
  const syncPortalInvoice = useCallback(
    async (c: ClientRecord, cfg: AppConfig) => {
      if (!uid) return;
      const bankSummary = cfg.payment.bankName
        ? `${cfg.payment.bankName} - ${cfg.payment.bankAcc} (A/N ${cfg.payment.bankAn})`
        : 'Hubungi Admin';
      const walletSummary = cfg.payment.walletName
        ? `${cfg.payment.walletName} - ${cfg.payment.walletNum}`
        : 'Hubungi Admin';
      const publicLogo = getSafePublicHttpsLogo(cfg);
      try {
        await setDoc(doc(db, 'portal_invoices', c.id), {
          clientId: c.id,
          ownerId: uid,
          name: c.name.slice(0, 120),
          package: c.package.slice(0, 120),
          price: Number(c.price) || 0,
          period: String(c.period || new Date().getFullYear()),
          dueDay: getJatuhTempoStr(c.tglPasang),
          tipeAkun: c.tipeAkun,
          months: c.months,
          appName: cfg.appName.slice(0, 80),
          logoUrl: publicLogo,
          bankSummary: bankSummary.slice(0, 200),
          walletSummary: walletSummary.slice(0, 200),
          walletNum: String(cfg.payment.walletNum || '').slice(0, 40),
          merchantName: String(cfg.payment.bankAn || cfg.appName || '').slice(0, 120),
          merchantCity: String(cfg.payment.merchantCity || '').slice(0, 80),
          staticQris: String(cfg.payment.staticQris || '').trim().slice(0, 1500),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Portal invoice sync warning:', err);
      }
    },
    [uid]
  );

  // --- CRUD HANDLERS (Autosave directly to Firestore + State) ---
  const saveClient = useCallback(
    async (client: ClientRecord) => {
      const sanitizedClient: ClientRecord = {
        ...client,
        id: String(client.id || '').trim().slice(0, 128),
        name: String(client.name || '').trim().slice(0, 120) || 'Pelanggan',
        ip: String(client.ip || '').trim().slice(0, 100) || '-',
        wa: String(client.wa || '').trim().slice(0, 32),
        tglPasang: String(client.tglPasang || '').trim().slice(0, 32),
        package: String(client.package || '').trim().slice(0, 120) || 'Home Lite 10 Mbps',
        price: Math.max(0, Number(client.price) || 0),
        period: String(client.period || new Date().getFullYear()).trim().slice(0, 16),
        usedGb: Math.max(0, Number(client.usedGb) || 0),
        maxUpload: String(client.maxUpload || '10M').trim().slice(0, 32),
        maxDownload: String(client.maxDownload || '20M').trim().slice(0, 32),
      };
      setSyncState('saving');
      setClients((prev) => {
        const exists = prev.some((c) => c.id === sanitizedClient.id);
        return exists
          ? prev.map((c) => (c.id === sanitizedClient.id ? sanitizedClient : c))
          : [...prev, sanitizedClient];
      });
      if (!uid) {
        setSyncState('synced-local');
        setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
        return;
      }
      const path = `workspaces/${uid}/clients/${sanitizedClient.id}`;
      try {
        await setDoc(doc(db, 'workspaces', uid, 'clients', sanitizedClient.id), {
          ...sanitizedClient,
          ownerId: uid,
          updatedAt: serverTimestamp(),
        });
        await syncPortalInvoice(sanitizedClient, config);
        setSyncState('saved');
        setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
      } catch (err) {
        setSyncState('error');
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [uid, config, syncPortalInvoice]
  );

  const deleteClient = useCallback(
    async (clientId: string) => {
      setSyncState('saving');
      setClients((prev) => prev.filter((c) => c.id !== clientId));
      if (!uid) {
        setSyncState('synced-local');
        return;
      }
      const path = `workspaces/${uid}/clients/${clientId}`;
      try {
        await deleteDoc(doc(db, 'workspaces', uid, 'clients', clientId));
        await deleteDoc(doc(db, 'portal_invoices', clientId)).catch(() => {});
        setSyncState('saved');
        setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
      } catch (err) {
        setSyncState('error');
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [uid]
  );

  const saveTicket = useCallback(
    async (ticket: TicketRecord) => {
      const sanitizedTicket: TicketRecord = {
        ...ticket,
        ticketId: String(ticket.ticketId || '').trim().slice(0, 128),
        clientId: String(ticket.clientId || '').trim().slice(0, 128) || '-',
        clientName: String(ticket.clientName || '').trim().slice(0, 120) || 'Pelanggan',
        jenisKeluhan: String(ticket.jenisKeluhan || '').trim().slice(0, 100) || 'Lainnya',
        tglLapor: String(ticket.tglLapor || '').trim().slice(0, 64),
        keterangan: String(ticket.keterangan || '').slice(0, 1000),
        solusi: String(ticket.solusi || '').slice(0, 1000),
      };
      setSyncState('saving');
      setTickets((prev) => {
        const exists = prev.some((t) => t.ticketId === sanitizedTicket.ticketId);
        return exists
          ? prev.map((t) => (t.ticketId === sanitizedTicket.ticketId ? sanitizedTicket : t))
          : [sanitizedTicket, ...prev];
      });
      if (!uid) {
        setSyncState('synced-local');
        return;
      }
      const path = `workspaces/${uid}/tickets/${sanitizedTicket.ticketId}`;
      try {
        await setDoc(doc(db, 'workspaces', uid, 'tickets', sanitizedTicket.ticketId), {
          ...sanitizedTicket,
          ownerId: uid,
          updatedAt: serverTimestamp(),
        });
        setSyncState('saved');
        setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
      } catch (err) {
        setSyncState('error');
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [uid]
  );

  const deleteTicket = useCallback(
    async (ticketId: string) => {
      setSyncState('saving');
      setTickets((prev) => prev.filter((t) => t.ticketId !== ticketId));
      if (!uid) {
        setSyncState('synced-local');
        return;
      }
      const path = `workspaces/${uid}/tickets/${ticketId}`;
      try {
        await deleteDoc(doc(db, 'workspaces', uid, 'tickets', ticketId));
        setSyncState('saved');
        setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
      } catch (err) {
        setSyncState('error');
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [uid]
  );

  const saveExpense = useCallback(
    async (expense: ExpenseRecord) => {
      const sanitizedExpense: ExpenseRecord = {
        ...expense,
        id: String(expense.id || '').trim().slice(0, 128),
        date: String(expense.date || '').trim().slice(0, 32),
        desc: String(expense.desc || '').trim().slice(0, 200) || 'Pengeluaran',
        amount: Math.max(0, Number(expense.amount) || 0),
      };
      setSyncState('saving');
      setExpenses((prev) => {
        const exists = prev.some((e) => e.id === sanitizedExpense.id);
        return exists
          ? prev.map((e) => (e.id === sanitizedExpense.id ? sanitizedExpense : e))
          : [...prev, sanitizedExpense];
      });
      if (!uid) {
        setSyncState('synced-local');
        return;
      }
      const path = `workspaces/${uid}/expenses/${sanitizedExpense.id}`;
      try {
        await setDoc(doc(db, 'workspaces', uid, 'expenses', sanitizedExpense.id), {
          ...sanitizedExpense,
          ownerId: uid,
          updatedAt: serverTimestamp(),
        });
        setSyncState('saved');
        setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
      } catch (err) {
        setSyncState('error');
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [uid]
  );

  const deleteExpense = useCallback(
    async (expenseId: string) => {
      setSyncState('saving');
      setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
      if (!uid) {
        setSyncState('synced-local');
        return;
      }
      const path = `workspaces/${uid}/expenses/${expenseId}`;
      try {
        await deleteDoc(doc(db, 'workspaces', uid, 'expenses', expenseId));
        setSyncState('saved');
      } catch (err) {
        setSyncState('error');
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [uid]
  );

  const saveOdp = useCallback(
    async (odp: OdpNode) => {
      const sanitizedOdp: OdpNode = {
        ...odp,
        id: String(odp.id || '').trim().slice(0, 128),
        name: String(odp.name || '').trim().slice(0, 120) || 'ODP',
        lat: Number.isFinite(Number(odp.lat)) ? Number(odp.lat) : -7.9494694,
        lng: Number.isFinite(Number(odp.lng)) ? Number(odp.lng) : 112.6588612,
        totalPort: Math.min(256, Math.max(1, Math.round(Number(odp.totalPort) || 8))),
        usedPort: Math.max(0, Math.round(Number(odp.usedPort) || 0)),
      };
      setSyncState('saving');
      setOdps((prev) => {
        const exists = prev.some((o) => o.id === sanitizedOdp.id);
        return exists
          ? prev.map((o) => (o.id === sanitizedOdp.id ? sanitizedOdp : o))
          : [...prev, sanitizedOdp];
      });
      if (!uid) {
        setSyncState('synced-local');
        return;
      }
      const path = `workspaces/${uid}/odps/${sanitizedOdp.id}`;
      try {
        await setDoc(doc(db, 'workspaces', uid, 'odps', sanitizedOdp.id), {
          ...sanitizedOdp,
          ownerId: uid,
          updatedAt: serverTimestamp(),
        });
        setSyncState('saved');
      } catch (err) {
        setSyncState('error');
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [uid]
  );

  const deleteOdp = useCallback(
    async (odpId: string) => {
      setSyncState('saving');
      setOdps((prev) => prev.filter((o) => o.id !== odpId));
      if (!uid) return;
      const path = `workspaces/${uid}/odps/${odpId}`;
      try {
        await deleteDoc(doc(db, 'workspaces', uid, 'odps', odpId));
        setSyncState('saved');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [uid]
  );

  const saveGisClient = useCallback(
    async (marker: GisClientMarker) => {
      setSyncState('saving');
      setGisClients((prev) => {
        const exists = prev.some((m) => m.id === marker.id);
        return exists ? prev.map((m) => (m.id === marker.id ? marker : m)) : [...prev, marker];
      });
      if (!uid) {
        setSyncState('synced-local');
        return;
      }
      const path = `workspaces/${uid}/gisClients/${marker.id}`;
      try {
        await setDoc(doc(db, 'workspaces', uid, 'gisClients', marker.id), {
          ...marker,
          ownerId: uid,
          updatedAt: serverTimestamp(),
        });
        setSyncState('saved');
      } catch (err) {
        setSyncState('error');
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    },
    [uid]
  );

  const deleteGisClient = useCallback(
    async (markerId: string) => {
      setSyncState('saving');
      setGisClients((prev) => prev.filter((m) => m.id !== markerId));
      if (!uid) return;
      const path = `workspaces/${uid}/gisClients/${markerId}`;
      try {
        await deleteDoc(doc(db, 'workspaces', uid, 'gisClients', markerId));
        setSyncState('saved');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [uid]
  );

  // --- CLOUD BACKUP CREATION & RESTORE ---
  const createCloudBackup = useCallback(
    async (backupType: 'auto' | 'manual', label?: string) => {
      const backupId = `BKP-${Date.now()}`;
      const record: CloudBackupRecord = {
        id: backupId,
        label: label || `${backupType === 'auto' ? 'Auto Backup' : 'Manual Snapshot'} ${new Date().toLocaleDateString('id-ID')}`,
        backupType,
        clientCount: clients.length,
        ticketCount: tickets.length,
        createdAtLabel: new Date().toLocaleString('id-ID'),
        payload: { config, clients, tickets, expenses, odps, gisClients },
      };

      localStorage.setItem('gunz_last_cloud_backup_ms', String(Date.now()));

      if (!uid) {
        setBackups((prev) => [record, ...prev.slice(0, 14)]);
        if (backupType === 'manual') notify('success', 'Snapshot backup lokal tersimpan.');
        return;
      }

      const path = `workspaces/${uid}/backups/${backupId}`;
      try {
        await setDoc(doc(db, 'workspaces', uid, 'backups', backupId), {
          id: backupId,
          ownerId: uid,
          label: record.label.slice(0, 120),
          backupType,
          clientCount: clients.length,
          ticketCount: tickets.length,
          payload: record.payload,
          createdAt: serverTimestamp(),
        });
        if (backupType === 'manual') notify('success', 'Backup Cloud Firestore berhasil disimpan!');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [uid, config, clients, tickets, expenses, odps, gisClients, notify]
  );

  const restoreCloudBackup = useCallback(
    async (backup: CloudBackupRecord) => {
      if (!backup?.payload) return;
      const p = backup.payload;
      if (p.config) updateConfig(p.config);
      if (Array.isArray(p.clients)) {
        for (const c of p.clients) await saveClient(c);
      }
      if (Array.isArray(p.tickets)) {
        for (const t of p.tickets) await saveTicket(t);
      }
      if (Array.isArray(p.expenses)) {
        for (const e of p.expenses) await saveExpense(e);
      }
      if (Array.isArray(p.odps)) {
        for (const o of p.odps) await saveOdp(o);
      }
      if (Array.isArray(p.gisClients)) {
        for (const g of p.gisClients) await saveGisClient(g);
      }
      notify('success', `Restore dari "${backup.label}" selesai dan tersinkronisasi!`);
    },
    [updateConfig, saveClient, saveTicket, saveExpense, saveOdp, saveGisClient, notify]
  );

  const deleteCloudBackup = useCallback(
    async (backupId: string) => {
      setBackups((prev) => prev.filter((b) => b.id !== backupId));
      if (!uid) return;
      try {
        await deleteDoc(doc(db, 'workspaces', uid, 'backups', backupId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `workspaces/${uid}/backups/${backupId}`);
      }
    },
    [uid]
  );

  // Periodic automatic cloud backup timer
  useEffect(() => {
    if (config.autoBackupInterval === 'off') return;
    const intervals: Record<string, number> = {
      hourly: 60 * 60 * 1000,
      daily: 24 * 60 * 60 * 1000,
      weekly: 7 * 24 * 60 * 60 * 1000,
    };
    const ms = intervals[config.autoBackupInterval] || 24 * 60 * 60 * 1000;

    const checkAndBackup = () => {
      const last = Number(localStorage.getItem('gunz_last_cloud_backup_ms') || 0);
      if (Date.now() - last >= ms) {
        createCloudBackup('auto');
      }
    };

    const timer = window.setInterval(checkAndBackup, 60_000);
    return () => window.clearInterval(timer);
  }, [config.autoBackupInterval, createCloudBackup]);

  const seedDemoDataToCloud = useCallback(async () => {
    for (const c of SEED_CLIENTS) await saveClient(c);
    for (const t of SEED_TICKETS) await saveTicket(t);
    for (const o of SEED_ODPS) await saveOdp(o);
    for (const g of SEED_GIS_CLIENTS) await saveGisClient(g);
    notify('success', 'Data awal berhasil disinkronkan ke Cloud Firestore!');
  }, [saveClient, saveTicket, saveOdp, saveGisClient, notify]);

  const logCloudAudit = useCallback(
    async (type: AuditLogType, title: string, detail = '') => {
      if (!uid) return;
      const id = `LOG-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`;
      const actor = (firebaseUser?.displayName || firebaseUser?.email || 'Admin').slice(0, 120);
      try {
        await setDoc(doc(db, 'workspaces', uid, 'audit_logs', id), {
          id,
          ownerId: uid,
          type,
          title: title.slice(0, 140),
          detail: detail.slice(0, 300),
          actor,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn('Cloud audit log warning:', err);
      }
    },
    [uid, firebaseUser]
  );

  const clearCloudAuditLogs = useCallback(async () => {
    if (!uid || auditLogs.length === 0) return;
    try {
      await Promise.all(
        auditLogs.slice(0, 60).map((entry) =>
          deleteDoc(doc(db, 'workspaces', uid, 'audit_logs', entry.id)).catch(() => {})
        )
      );
      notify('info', 'Riwayat audit cloud dibersihkan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `workspaces/${uid}/audit_logs`);
    }
  }, [uid, auditLogs, notify]);

  const reviewPaymentProof = useCallback(
    async (
      proofId: string,
      status: 'Disetujui' | 'Ditolak',
      adminNote = ''
    ) => {
      if (!uid) return;
      const path = `portal_payment_proofs/${proofId}`;
      try {
        const updateData: Record<string, unknown> = {
          status,
          reviewedAt: serverTimestamp(),
        };
        if (adminNote.trim()) {
          updateData.adminNote = adminNote.trim().slice(0, 300);
        }
        await updateDoc(doc(db, 'portal_payment_proofs', proofId), updateData);
        setSyncState('saved');
        setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
      } catch (err) {
        setSyncState('error');
        handleFirestoreError(err, OperationType.UPDATE, path);
        throw err;
      }
    },
    [uid]
  );

  const deletePaymentProof = useCallback(
    async (proofId: string) => {
      if (!uid) return;
      const path = `portal_payment_proofs/${proofId}`;
      try {
        await deleteDoc(doc(db, 'portal_payment_proofs', proofId));
        setPaymentProofs((prev) => prev.filter((p) => p.proofId !== proofId));
        notify('info', 'Bukti pembayaran dihapus dari cloud.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [uid, notify]
  );

  return {
    firebaseUser,
    authReady,
    syncState,
    lastSyncedAt,
    config,
    clients,
    tickets,
    expenses,
    odps,
    gisClients,
    backups,
    auditLogs,
    paymentProofs,
    updateConfig,
    saveClient,
    deleteClient,
    saveTicket,
    deleteTicket,
    saveExpense,
    deleteExpense,
    saveOdp,
    deleteOdp,
    saveGisClient,
    deleteGisClient,
    createCloudBackup,
    restoreCloudBackup,
    deleteCloudBackup,
    seedDemoDataToCloud,
    logCloudAudit,
    clearCloudAuditLogs,
    reviewPaymentProof,
    deletePaymentProof,
  };
}
