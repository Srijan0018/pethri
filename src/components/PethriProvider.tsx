"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { AlertCircle, Lock, X } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import {
  getDictionary,
  type LanguageCode,
  type TranslationDictionary,
} from "@/lib/i18n";
import {
  getSupabaseBrowserClient,
  getSupabaseConfigError,
  isSupabaseConfigured,
} from "@/lib/supabase/client";
import type {
  CommunityAnnouncement,
  LocalBusiness,
  Locality,
  NotificationItem,
  UserProfile,
  UserRole,
} from "@/types/pethri";

export type AuthMode = "visitor" | "supabase";

interface ToastMessage {
  id: string;
  title: string;
  tone: "success" | "info" | "error";
}

interface PethriContextValue {
  localities: Locality[];
  businesses: LocalBusiness[];
  announcements: CommunityAnnouncement[];
  directoryLoading: boolean;
  directoryError: string | null;
  refreshDirectory: () => Promise<void>;
  activeLocalityId: string;
  setActiveLocalityId: (id: string) => void;
  activeLocality: Locality | null;
  currentUser: UserProfile;
  staffPermissions: {
    publish: boolean;
    media: boolean;
    live: boolean;
    breaking: boolean;
    moderate_comments: boolean;
    events: boolean;
    tip_review: boolean;
  };
  isAuthenticated: boolean;
  authMode: AuthMode;
  authLoading: boolean;
  authEmail: string | null;
  supabaseConfigError: string | null;
  authConnectionError: string | null;
  signOut: () => Promise<void>;
  requireAuth: (actionLabel?: string) => boolean;
  notifications: NotificationItem[];
  unreadCount: number;
  markNotificationsRead: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  language: LanguageCode;
  setLanguage: (lang: LanguageCode) => void;
  dict: TranslationDictionary;
  privacyLocalityOnlyDefault: boolean;
  setPrivacyLocalityOnlyDefault: (v: boolean) => void;
  supabaseReady: boolean;
  nowMs: number | null;
  toast: ToastMessage | null;
  showToast: (title: string, tone?: ToastMessage["tone"]) => void;
}

const PethriContext = createContext<PethriContextValue | null>(null);

const LANGUAGE_STORAGE_KEY = "pethri-language";
const LANGUAGE_CHANGE_EVENT = "pethri-language-change";
const PRIVACY_PREFERENCE_KEY = "pethri-locality-only-default";
const PRIVACY_PREFERENCE_EVENT = "pethri-privacy-preference-change";

function subscribeToLanguage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(LANGUAGE_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(LANGUAGE_CHANGE_EVENT, onChange);
  };
}

function getLanguageSnapshot(): LanguageCode {
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === "kn"
      ? "kn"
      : "en";
  } catch {
    return "en";
  }
}

function getServerLanguageSnapshot(): LanguageCode {
  return "en";
}

function subscribeToPrivacyPreference(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(PRIVACY_PREFERENCE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(PRIVACY_PREFERENCE_EVENT, onChange);
  };
}

function getPrivacyPreferenceSnapshot() {
  try {
    return window.localStorage.getItem(PRIVACY_PREFERENCE_KEY) !== "false";
  } catch {
    return true;
  }
}

function getServerPrivacyPreferenceSnapshot() {
  return true;
}

const DEFAULT_VISITOR_PROFILE: UserProfile = {
  id: "visitor",
  username: "visitor",
  fullName: "Visitor",
  avatarUrl: "",
  bio: "",
  role: "citizen",
  homeLocalityId: "all",
  homeLocalityName: "All Karavali",
  isVerifiedReporter: false,
  joinedAt: "",
  contributionsCount: 0,
  followersCount: 0,
};

function mapSupabaseUserToProfile(
  user: User,
  fallback: UserProfile,
  role: UserRole = "citizen",
  isVerifiedReporter = false,
  isSuspended = false
): UserProfile {
  const emailName = user.email?.split("@")[0] ?? "member";
  const fullName =
    (user.user_metadata?.full_name as string | undefined)?.trim() || emailName;
  const username =
    (user.user_metadata?.username as string | undefined)?.trim() ||
    emailName.toLowerCase().replace(/[^a-z0-9_]/g, "_");

  return {
    ...fallback,
    id: user.id,
    username,
    fullName,
    role,
    isVerifiedReporter,
    isSuspended,
  };
}

export function PethriProvider({ children }: { children: React.ReactNode }) {
  const [localities, setLocalities] = useState<Locality[]>([]);
  const [businesses, setBusinesses] = useState<LocalBusiness[]>([]);
  const [announcements, setAnnouncements] = useState<CommunityAnnouncement[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState<boolean>(true);
  const [directoryError, setDirectoryError] = useState<string | null>(null);
  const [activeLocalityId, setActiveLocalityState] = useState<string>("all");
  const [preferredLocalityId, setPreferredLocalityId] = useState<string | null>(
    null
  );
  const directoryAbortRef = useRef<AbortController | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile>(
    DEFAULT_VISITOR_PROFILE
  );
  const [staffPermissions, setStaffPermissions] = useState({
    publish: false,
    media: false,
    live: false,
    breaking: false,
    moderate_comments: false,
    events: false,
    tip_review: false,
  });
  const [authMode, setAuthMode] = useState<AuthMode>("visitor");
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [authConnectionError, setAuthConnectionError] = useState<string | null>(
    null
  );
  const [authModalReason, setAuthModalReason] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const language = useSyncExternalStore(
    subscribeToLanguage,
    getLanguageSnapshot,
    getServerLanguageSnapshot
  );
  const privacyLocalityOnlyDefault = useSyncExternalStore(
    subscribeToPrivacyPreference,
    getPrivacyPreferenceSnapshot,
    getServerPrivacyPreferenceSnapshot
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const supabaseConfigError = getSupabaseConfigError();
  const supabaseReady = isSupabaseConfigured();
  const isAuthenticated = authMode !== "visitor";

  const dict = getDictionary(language);

  const showToast = (
    title: string,
    tone: ToastMessage["tone"] = "success"
  ) => {
    const id = String(Date.now());
    setToast({ id, title, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3800);
  };

  const savePreferences = async (
    nextLanguage: LanguageCode,
    localityId: string
  ) => {
    try {
      const response = await fetch("/api/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language: nextLanguage,
          localityId: localityId === "all" ? null : localityId,
        }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error ?? "Unable to save preferences.");
      }
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Unable to save preferences.",
        "error"
      );
    }
  };

  const setLanguage = (nextLanguage: LanguageCode) => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
        window.dispatchEvent(new Event(LANGUAGE_CHANGE_EVENT));
      } catch {
        // Ignore storage errors in restricted environments
      }
    }
    if (authMode === "supabase") {
      void savePreferences(nextLanguage, activeLocalityId);
    }
  };

  const setActiveLocalityId = (id: string) => {
    setActiveLocalityState(id);
    if (authMode === "supabase") {
      void savePreferences(language, id);
    }
  };

  const updatePrivacyLocalityOnlyDefault = (value: boolean) => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(PRIVACY_PREFERENCE_KEY, String(value));
        window.dispatchEvent(new Event(PRIVACY_PREFERENCE_EVENT));
      } catch {
        showToast(
          "Unable to save the privacy preference on this device.",
          "error"
        );
      }
    }
  };

  const fetchDirectory = useCallback(
    async (localityFilter: string, signal?: AbortSignal) => {
      setDirectoryLoading(true);
      setDirectoryError(null);
      try {
        const param =
          localityFilter && localityFilter !== "all"
            ? `?locality=${encodeURIComponent(localityFilter)}`
            : "";
        const response = await fetch(`/api/directory${param}`, {
          cache: "no-store",
          signal,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(
            (data as { error?: string }).error ??
              "Unable to load Karavali directory data."
          );
        }
        if (signal?.aborted) return;

        const nextLocalities: Locality[] = Array.isArray(data.localities)
          ? data.localities
          : [];
        const nextBusinesses: LocalBusiness[] = Array.isArray(data.businesses)
          ? data.businesses
          : [];
        const nextAnnouncements: CommunityAnnouncement[] = Array.isArray(
          data.announcements
        )
          ? data.announcements
          : [];

        setLocalities(nextLocalities);
        setBusinesses(nextBusinesses);
        setAnnouncements(nextAnnouncements);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        const message =
          error instanceof Error
            ? error.message
            : "Unable to load Karavali directory data.";
        setDirectoryError(message);
        setBusinesses([]);
        setAnnouncements([]);
      } finally {
        if (!signal?.aborted) {
          setDirectoryLoading(false);
        }
      }
    },
    []
  );

  const refreshDirectory = useCallback(async () => {
    directoryAbortRef.current?.abort();
    const controller = new AbortController();
    directoryAbortRef.current = controller;
    await fetchDirectory(activeLocalityId, controller.signal);
  }, [activeLocalityId, fetchDirectory]);

  const refreshNotifications = async () => {
    await refreshDirectory();

    if (authMode === "supabase") {
      try {
        const response = await fetch("/api/notifications");
        if (!response.ok) {
          const data = await response.json();
          throw new Error(data.error ?? "Unable to load notifications.");
        }
        const data = await response.json();
        if (Array.isArray(data.notifications)) {
          setNotifications(data.notifications);
        }
      } catch (error) {
        showToast(
          error instanceof Error
            ? error.message
            : "Unable to load notifications.",
          "error"
        );
      }
    }
  };

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    const hydrateAuth = async () => {
      setNowMs(Date.now());
      setAuthLoading(true);
      setAuthConnectionError(null);
      const applyVerifiedUser = async (user: User) => {
        let profile = mapSupabaseUserToProfile(user, DEFAULT_VISITOR_PROFILE);
        const emptyPermissions = {
          publish: false,
          media: false,
          live: false,
          breaking: false,
          moderate_comments: false,
          events: false,
          tip_review: false,
        };
        try {
          const response = await fetch("/api/me", { cache: "no-store" });
          const data = await response.json();
          if (!response.ok) {
            throw new Error(data.error ?? "Unable to load account permissions.");
          }
          const roleValue = data.profile?.role;
          const roles: UserRole[] = [
            "citizen",
            "correspondent",
            "journalist",
            "editor",
            "admin",
          ];
          const role = roles.includes(roleValue) ? roleValue : "citizen";
          profile = {
            ...profile,
            role,
            isVerifiedReporter: data.profile?.isVerifiedReporter === true,
            isSuspended: data.profile?.isSuspended === true,
            homeLocalityId:
              data.profile?.homeLocalityId ?? profile.homeLocalityId,
            homeLocalityName:
              data.profile?.homeLocalityName ?? profile.homeLocalityName,
          };
          const p = data.permissions ?? {};
          setStaffPermissions({
            publish: p.publish === true,
            media: p.media === true,
            live: p.live === true,
            breaking: p.breaking === true,
            moderate_comments: p.moderate_comments === true,
            events: p.events === true,
            tip_review: p.tip_review === true,
          });
        } catch (error) {
          setStaffPermissions(emptyPermissions);
          setAuthConnectionError(
            error instanceof Error
              ? error.message
              : "Unable to load account permissions."
          );
        }
        setCurrentUser(profile);
        setAuthEmail(user.email ?? null);
        setAuthMode("supabase");
        setAuthModalReason(null);
        // Real Supabase sessions are the only supported account state.
      };

      // 1. Check real Supabase session first if configured (avoid network round-trip when no local session)
      if (supabaseReady) {
        const client = getSupabaseBrowserClient();
        if (client) {
          try {
            const { data: sessionData } = await client.auth.getSession();
            if (sessionData?.session) {
              const { data, error } = await client.auth.getUser();
              if (error) {
                if (
                  error.name !== "AuthSessionMissingError" &&
                  !error.message.toLowerCase().includes("auth session missing")
                ) {
                  setAuthConnectionError(error.message);
                }
              } else if (data?.user) {
                await applyVerifiedUser(data.user);
                setAuthLoading(false);
              }
            }

            const { data: listener } = client.auth.onAuthStateChange(
              (event, session) => {
                if (session?.user) {
                  void applyVerifiedUser(session.user).then(() => {
                    setAuthConnectionError(null);
                    setAuthLoading(false);
                  });
                } else if (event === "SIGNED_OUT") {
                  setAuthMode("visitor");
                  setAuthEmail(null);
                  setCurrentUser(DEFAULT_VISITOR_PROFILE);
                  setStaffPermissions({
                    publish: false,
                    media: false,
                    live: false,
                    breaking: false,
                    moderate_comments: false,
                    events: false,
                    tip_review: false,
                  });
                  // Real Supabase sessions are the only supported account state.
                }
                setAuthLoading(false);
              }
            );
            unsubscribe = () => listener.subscription.unsubscribe();
          } catch (err) {
            setAuthConnectionError(
              err instanceof Error
                ? err.message
                : "Unable to connect to Supabase authentication service."
            );
          }
        }
      }

      setAuthLoading(false);
    };

    hydrateAuth();

    return () => {
      unsubscribe?.();
    };
  }, [supabaseReady]);

  useEffect(() => {
    let active = true;
    if (authMode !== "supabase") {
      Promise.resolve().then(() => {
        if (active) setNotifications([]);
      });
      return () => {
        active = false;
      };
    }
    const loadPersonalData = async () => {
      try {
        const [preferencesResponse, notificationsResponse] = await Promise.all([
          fetch("/api/preferences"),
          fetch("/api/notifications"),
        ]);
        if (!preferencesResponse.ok || !notificationsResponse.ok) {
          throw new Error("Unable to load your personal settings.");
        }
        const [preferences, notificationData] = await Promise.all([
          preferencesResponse.json(),
          notificationsResponse.json(),
        ]);
        if (!active) return;
        if (preferences.language === "en" || preferences.language === "kn") {
          window.localStorage.setItem(
            LANGUAGE_STORAGE_KEY,
            preferences.language
          );
          window.dispatchEvent(new Event(LANGUAGE_CHANGE_EVENT));
        }
        if (typeof preferences.localityId === "string") {
          setPreferredLocalityId(preferences.localityId);
        }
        if (Array.isArray(notificationData.notifications)) {
          setNotifications(notificationData.notifications);
        }
      } catch (error) {
        if (active) {
          showToast(
            error instanceof Error
              ? error.message
              : "Unable to load your personal settings.",
            "error"
          );
        }
      }
    };
    void loadPersonalData();
    return () => {
      active = false;
    };
  }, [authMode, currentUser.id]);

  if (
    preferredLocalityId &&
    localities.some((loc) => loc.id === preferredLocalityId)
  ) {
    setActiveLocalityState((prev) =>
      prev === "all" ? preferredLocalityId : prev
    );
    setPreferredLocalityId(null);
  }

  useEffect(() => {
    directoryAbortRef.current?.abort();
    const controller = new AbortController();
    directoryAbortRef.current = controller;
    queueMicrotask(() => {
      if (!controller.signal.aborted) {
        void fetchDirectory(activeLocalityId, controller.signal);
      }
    });
    return () => {
      controller.abort();
    };
  }, [activeLocalityId, fetchDirectory]);

  const signOut = async () => {
    if (authMode === "supabase" || supabaseReady) {
      const client = getSupabaseBrowserClient();
      if (client) {
        const { error } = await client.auth.signOut().catch((err) => ({
          error: err instanceof Error ? err : new Error("Sign out failed"),
        }));
        if (error) {
          showToast(error.message, "error");
          return;
        }
      }
    }
    setAuthMode("visitor");
    setAuthEmail(null);
    setCurrentUser(DEFAULT_VISITOR_PROFILE);
    showToast("Signed out — browsing in visitor mode", "info");
  };

  const requireAuth = (actionLabel = "interact with Pethri") => {
    if (isAuthenticated) return true;
    setAuthModalReason(actionLabel);
    return false;
  };

  const markNotificationsRead = async () => {
    try {
      const response = await fetch("/api/notifications", { method: "PATCH" });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error ?? "Unable to update notifications.");
      }
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch (error) {
      showToast(
        error instanceof Error
          ? error.message
          : "Unable to update notifications.",
        "error"
      );
    }
  };

  const activeLocality =
    localities.find((l) => l.id === activeLocalityId) ?? null;

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <MotionConfig reducedMotion="user">
      <PethriContext.Provider
        value={{
          localities,
          businesses,
          announcements,
          directoryLoading,
          directoryError,
          refreshDirectory,
          activeLocalityId,
          setActiveLocalityId,
          activeLocality,
          currentUser,
          staffPermissions,
          isAuthenticated,
          authMode,
          authLoading,
          authEmail,
          supabaseConfigError,
          authConnectionError,
          signOut,
          requireAuth,
          notifications,
          unreadCount,
          markNotificationsRead,
          refreshNotifications,
          language,
          setLanguage,
          dict,
          privacyLocalityOnlyDefault,
          setPrivacyLocalityOnlyDefault: updatePrivacyLocalityOnlyDefault,
          supabaseReady,
          nowMs,
          toast,
          showToast,
        }}
      >
        {children}

        {/* Login Required Gate Modal */}
        <AnimatePresence>
          {authModalReason && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Sign in required"
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#17243A]/45 p-4 backdrop-blur-xs"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 12 }}
                className="w-full max-w-md rounded-3xl border border-[#E8EDF5] bg-white p-6 shadow-2xl"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#F4F6FA] text-[#123B78]">
                    <Lock className="h-5 w-5" />
                  </div>
                  <button
                    type="button"
                    aria-label="Close sign in prompt"
                    onClick={() => setAuthModalReason(null)}
                    className="rounded-full p-1.5 bg-[#FFFFFF] border border-[#E8EDF5] text-[#17243A] hover:border-[#0E2F60] hover:text-[#0E2F60]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <h2 className="mt-4 font-display text-xl font-extrabold text-[#17243A]">
                  Sign in to {authModalReason}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#667085]">
                  Browsing Pethri news, events, and live broadcasts is always
                  open. Sign in with your Pethri account to comment, react,
                  bookmark stories, or submit private news tips.
                </p>

                {supabaseConfigError && (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#E3131B]/35 bg-[#E3131B]/10 p-2.5 text-[11px] text-[#E3131B]">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{supabaseConfigError}</span>
                  </div>
                )}

                <div className="mt-5 space-y-2.5">
                  <Link
                    href="/auth"
                    onClick={() => setAuthModalReason(null)}
                    className="flex w-full items-center justify-center rounded-full bg-[#123B78] py-3 text-xs font-extrabold text-white transition-all hover:bg-[#0E2F60]"
                  >
                    Sign In / Create Account
                  </Link>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {toast && (
          <div className="fixed bottom-20 right-4 z-50 max-w-sm md:bottom-6">
            <div
              className={`rounded-2xl border px-4 py-3 text-sm font-semibold shadow-2xl transition-all ${
                toast.tone === "error"
                  ? "border-[#E3131B] bg-[#E3131B] text-white"
                  : toast.tone === "info"
                    ? "border-[#0E2F60]/40 bg-[#123B78] text-white"
                    : "border-[#E8EDF5] bg-white text-[#17243A]"
              }`}
            >
              {toast.title}
            </div>
          </div>
        )}
      </PethriContext.Provider>
    </MotionConfig>
  );
}

export function usePethri() {
  const ctx = useContext(PethriContext);
  if (!ctx) {
    throw new Error("usePethri must be used inside PethriProvider");
  }
  return ctx;
}
