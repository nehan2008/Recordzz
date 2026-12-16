import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Bookmark,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  FileText,
  Heart,
  Image as ImageIcon,
  ImagePlus,
  IndianRupee,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  Paperclip,
  PenLine,
  Plus,
  Search,
  Send,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  consumeAuthRedirectError,
  isGoogleOAuthEnabled,
  signInWithGoogle,
  signOut,
  supabase,
  supabaseEnabled,
} from './supabase';
import {
  bookingStatusFromDb,
  bookingStatusToDb,
  canAcceptOffer,
  computeListedTotal,
  DEFAULT_SERVICE_CATEGORIES,
  evaluateBookingConfirmation,
  formatLocalDateInputValue,
  formatMarketplaceError,
  getAllowedStatusTransitions,
  paiseToRupees,
  rupeesToPaise,
  simulateAcceptOffer,
  simulateAcceptScope,
  simulateUpdateRequirements,
  type BookingStatusLabel,
  type NegotiationSnapshot,
  type OfferSnapshot,
  type PricingModel,
} from './domain';
import {
  acceptBookingOfferRpc,
  acceptBookingScopeRpc,
  blankWriter,
  createBookingAttachmentSignedUrl,
  createBookingInquiryRpc,
  createBookingOfferRpc,
  createBookingReviewRpc,
  fallbackServiceCategories,
  fetchBasicUserProfile,
  fetchOwnWriterStudio,
  fetchPublicWriterReviews,
  fetchPublicWriters,
  fetchServiceCategories,
  fetchUserBookingsBundle,
  fetchUserFavorites,
  fetchUserNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  removeWriterPortfolioSample,
  saveWriterStudio,
  sendBookingTextMessage,
  setWriterFavorite,
  transitionBookingStatusRpc,
  updateBasicUserProfile,
  updateBookingRequirementsRpc,
  uploadBookingAttachmentFile,
  uploadWriterPortfolioSamples,
  type Booking,
  type BookingOfferItem,
  type NotificationItem,
  type PublicReviewItem,
  type Sample,
  type ServiceCategory,
  type Writer,
} from './marketplaceApi';

const devSandboxAllowed = import.meta.env.DEV && !supabaseEnabled;

function toNegotiationSnapshot(b: Booking): NegotiationSnapshot {
  return {
    status: b.statusDb,
    customerId: b.customerUid,
    writerId: b.writerUid,
    listedPriceSnapshotPaise: b.listedPricePaise,
    agreedPricePaise: b.agreedPricePaise,
    requirementsVersion: b.requirementsVersion,
    customerAcceptedScopeVersion: b.customerAcceptedScopeVersion,
    writerAcceptedScopeVersion: b.writerAcceptedScopeVersion,
  };
}

function toOfferSnapshot(o: BookingOfferItem): OfferSnapshot {
  return {
    id: o.id,
    proposedBy: o.proposedBy,
    amountPaise: o.amountPaise,
    requirementsVersion: o.requirementsVersion,
    status: o.status,
    acceptedBy: o.acceptedBy,
  };
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [devRole, setDevRole] = useState<'customer' | 'writer' | null>(null);
  const [basicProfile, setBasicProfile] = useState<{
    fullName: string;
    avatarUrl: string;
  }>({ fullName: '', avatarUrl: '' });
  const [accountNameDraft, setAccountNameDraft] = useState('');
  const [accountAvatarDraft, setAccountAvatarDraft] = useState('');

  const [serviceCategories, setServiceCategories] = useState<ServiceCategory[]>(() =>
    fallbackServiceCategories(),
  );
  const [hasWriterProfile, setHasWriterProfile] = useState(false);
  const [profile, setProfile] = useState<Writer>(() => blankWriter('', 'Your name'));
  const [profileDraft, setProfileDraft] = useState<Writer>(() => blankWriter('', 'Your name'));
  const [writers, setWriters] = useState<Writer[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [favs, setFavs] = useState<string[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const [tab, setTab] = useState('Discover');
  const [writerDetail, setWriterDetail] = useState<Writer | null>(null);
  const [writerReviews, setWriterReviews] = useState<PublicReviewItem[]>([]);
  const [activeBookingId, setActiveBookingId] = useState<string | null>(null);
  const [modal, setModal] = useState('');
  const [galleryOrigin, setGalleryOrigin] = useState<'writer' | 'studio'>('writer');
  const [toast, setToast] = useState('');
  const [authError, setAuthError] = useState('');
  const [googleConfigured, setGoogleConfigured] = useState<boolean | null>(null);

  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('All services');
  const [filterCollege, setFilterCollege] = useState('All colleges');
  const [sort, setSort] = useState('Featured');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [gallery, setGallery] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [directoryLoading, setDirectoryLoading] = useState(supabaseEnabled);
  const [directoryError, setDirectoryError] = useState('');
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [chatBusy, setChatBusy] = useState(false);
  const [showFaq, setShowFaq] = useState(-1);

  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [inquiryQuantity, setInquiryQuantity] = useState('1');

  const submitLockRef = useRef(false);
  const chatBusyRef = useRef(false);
  const bootstrappedUserIdRef = useRef<string | null>(null);

  const uid =
    user?.id ||
    (devSandboxAllowed && devRole
      ? devRole === 'writer'
        ? 'dev-writer'
        : 'dev-customer'
      : '');

  const userDisplayName =
    basicProfile.fullName ||
    (user?.user_metadata?.full_name as string | undefined) ||
    (user?.user_metadata?.name as string | undefined) ||
    profile.name ||
    'Student';

  const userAvatarUrl =
    basicProfile.avatarUrl ||
    (user?.user_metadata?.avatar_url as string | undefined) ||
    (user?.user_metadata?.picture as string | undefined) ||
    '';

  const categoryNames = useMemo(
    () =>
      serviceCategories.length
        ? serviceCategories.map((c) => c.name)
        : [...DEFAULT_SERVICE_CATEGORIES],
    [serviceCategories],
  );

  const activeBooking = useMemo(
    () => (activeBookingId ? bookings.find((b) => b.id === activeBookingId) ?? null : null),
    [activeBookingId, bookings],
  );

  const loadPublicData = useCallback(async () => {
    if (supabaseEnabled) {
      setDirectoryLoading(true);
    }
    setDirectoryError('');
    try {
      const cats = await fetchServiceCategories();
      setServiceCategories(cats);
      if (supabaseEnabled) {
        const publicWriters = await fetchPublicWriters(cats);
        setWriters(publicWriters);
      }
      return cats;
    } catch (err) {
      const msg = formatMarketplaceError(err);
      setDirectoryError(msg);
      setToast(`Could not load writer directory: ${msg}`);
      return fallbackServiceCategories();
    } finally {
      setDirectoryLoading(false);
    }
  }, []);

  const reloadBookings = useCallback(async (targetUserId?: string) => {
    const effectiveUid = targetUserId ?? user?.id;
    if (!supabaseEnabled || !effectiveUid) return;
    try {
      const list = await fetchUserBookingsBundle(effectiveUid);
      setBookings(list);
    } catch (err) {
      console.error('Could not load bookings:', err);
    }
  }, [user?.id]);

  const reloadNotifications = useCallback(async (targetUserId?: string) => {
    const effectiveUid = targetUserId ?? user?.id;
    if (!supabaseEnabled || !effectiveUid) return;
    try {
      const list = await fetchUserNotifications(effectiveUid);
      setNotifications(list);
    } catch (err) {
      console.error('Could not load notifications:', err);
    }
  }, [user?.id]);

  const bootstrapUserWorkspace = useCallback(
    async (authUser: User, cats: ServiceCategory[]) => {
      setWorkspaceLoading(true);
      try {
        const metaName =
          (authUser.user_metadata?.full_name as string | undefined) ||
          (authUser.user_metadata?.name as string | undefined) ||
          authUser.email?.split('@')[0] ||
          'Student';
        const metaPhoto =
          (authUser.user_metadata?.avatar_url as string | undefined) ||
          (authUser.user_metadata?.picture as string | undefined) ||
          '';

        const [basic, ownStudio, userFavs, userBookings, userNotifs] = await Promise.all([
          fetchBasicUserProfile(authUser.id),
          fetchOwnWriterStudio(authUser.id, metaName, metaPhoto, cats),
          fetchUserFavorites(authUser.id),
          fetchUserBookingsBundle(authUser.id),
          fetchUserNotifications(authUser.id).catch(() => [] as NotificationItem[]),
        ]);

        const resolvedName = basic?.fullName || metaName;
        const resolvedAvatar = basic?.avatarUrl || metaPhoto;

        setBasicProfile({ fullName: resolvedName, avatarUrl: resolvedAvatar });
        setAccountNameDraft(resolvedName);
        setAccountAvatarDraft(resolvedAvatar);

        const studioWriter = ownStudio.exists
          ? ownStudio.writer
          : blankWriter(authUser.id, resolvedName, resolvedAvatar);

        setHasWriterProfile(ownStudio.exists);
        setProfile(studioWriter);
        setProfileDraft(studioWriter);
        setFavs(userFavs);
        setBookings(userBookings);
        setNotifications(userNotifs);
        setActiveBookingId((prev) =>
          prev && userBookings.some((b) => b.id === prev) ? prev : null,
        );
        bootstrappedUserIdRef.current = authUser.id;
      } catch (err) {
        setToast(`Could not load your account workspace: ${formatMarketplaceError(err)}`);
      } finally {
        setWorkspaceLoading(false);
      }
    },
    [],
  );

  const clearSignedOutState = useCallback(() => {
    bootstrappedUserIdRef.current = null;
    setHasWriterProfile(false);
    setBasicProfile({ fullName: '', avatarUrl: '' });
    setAccountNameDraft('');
    setAccountAvatarDraft('');
    setProfile(blankWriter('', 'Your name'));
    setProfileDraft(blankWriter('', 'Your name'));
    setFavs([]);
    setBookings([]);
    setNotifications([]);
    setActiveBookingId(null);
    setModal((prev) =>
      prev === 'studio' || prev === 'book' || prev === 'account' || prev === 'notifications'
        ? ''
        : prev,
    );
    setWriterDetail((prev) => {
      if (prev && !prev.isPublished) {
        setModal((m) => (m === 'writer' || m === 'gallery' ? '' : m));
        return null;
      }
      return prev;
    });
  }, []);

  useEffect(() => {
    const redirectErr = consumeAuthRedirectError();
    if (redirectErr) {
      setAuthError(redirectErr);
      setModal('auth');
      setToast(redirectErr);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const cats = await loadPublicData();
      if (!supabase) return;

      const enabled = await isGoogleOAuthEnabled();
      if (active) setGoogleConfigured(enabled);

      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!active) return;

      const sessionUser = session?.user ?? null;
      setUser(sessionUser);
      if (sessionUser && bootstrappedUserIdRef.current !== sessionUser.id) {
        await bootstrapUserWorkspace(sessionUser, cats);
      }
    })();

    if (!supabase) return () => {
      active = false;
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') return;
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      if (nextUser) {
        setDevRole(null);
        setAuthError('');
        if (bootstrappedUserIdRef.current !== nextUser.id) {
          void fetchServiceCategories().then((cats) => bootstrapUserWorkspace(nextUser, cats));
        }
      } else {
        clearSignedOutState();
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [bootstrapUserWorkspace, clearSignedOutState, loadPublicData]);

  useEffect(() => {
    if (!supabase || !user) return;
    const channel = supabase
      .channel(`recordzz-live-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, () => {
        void reloadBookings(user.id);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'booking_offers' }, () => {
        void reloadBookings(user.id);
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'booking_messages' }, () => {
        void reloadBookings(user.id);
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `recipient_id=eq.${user.id}`,
        },
        () => {
          void reloadNotifications(user.id);
        },
      )
      .subscribe();

    return () => {
      void supabase!.removeChannel(channel);
    };
  }, [reloadBookings, reloadNotifications, user]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3800);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (modal !== 'gallery') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModal(galleryOrigin === 'studio' ? '' : 'writer');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [galleryOrigin, modal]);

  const allWriters = useMemo(() => {
    const filtered = writers.filter(
      (x) =>
        x.isPublished &&
        (!search ||
          `${x.name} ${x.headline} ${x.college} ${x.department} ${x.location} ${x.subjects.join(' ')} ${x.categories.join(' ')}`
            .toLowerCase()
            .includes(search.toLowerCase())) &&
        (filterCat === 'All services' || x.categories.includes(filterCat)) &&
        (filterCollege === 'All colleges' || x.college === filterCollege) &&
        (!minPrice || (x.services.length > 0 && x.price >= Number(minPrice))) &&
        (!maxPrice || (x.services.length > 0 && x.price <= Number(maxPrice))),
    );
    return [...filtered].sort((a, b) =>
      sort === 'Price: low to high'
        ? (a.price || Number.MAX_SAFE_INTEGER) - (b.price || Number.MAX_SAFE_INTEGER)
        : sort === 'Top rated'
          ? b.rating - a.rating
          : sort === 'Available now'
            ? Number(b.available) - Number(a.available)
            : 0,
    );
  }, [writers, search, filterCat, filterCollege, minPrice, maxPrice, sort]);

  const colleges = useMemo(
    () => [...new Set(writers.map((w) => w.college).filter(Boolean))],
    [writers],
  );

  function enterDevSandbox(role: 'customer' | 'writer') {
    if (!devSandboxAllowed) return;
    const sandboxUid = role === 'writer' ? 'dev-writer' : 'dev-customer';
    const sandboxName = role === 'writer' ? 'Dev sandbox writer' : 'Dev sandbox customer';
    setDevRole(role);
    const existingWriter = writers.find((w) => w.uid === 'dev-writer');
    const nextProfile =
      role === 'writer' && existingWriter
        ? existingWriter
        : blankWriter(sandboxUid, sandboxName);
    setProfile(nextProfile);
    setProfileDraft(nextProfile);
    setTab(role === 'writer' ? 'My studio' : 'Discover');
    setModal('');
    setToast('Development-only in-memory sandbox active (not persisted or authenticated).');
  }

  async function handleGoogleSignIn() {
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setAuthError('');
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = formatMarketplaceError(err);
      setAuthError(msg);
      setToast(msg);
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  }

  async function handleSaveAccountProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!user || submitLockRef.current) return;
    submitLockRef.current = true;
    setLoading(true);
    try {
      await updateBasicUserProfile(user.id, {
        fullName: accountNameDraft,
        avatarUrl: accountAvatarDraft,
      });
      setBasicProfile({
        fullName: accountNameDraft.trim(),
        avatarUrl: accountAvatarDraft.trim(),
      });
      setModal('');
      setToast('Account profile updated.');
    } catch (err) {
      setToast(formatMarketplaceError(err));
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  }

  async function handleSignOut() {
    try {
      if (supabaseEnabled) {
        await signOut();
      }
      setDevRole(null);
      clearSignedOutState();
      setModal('');
      setTab('Discover');
      setToast('Signed out.');
    } catch (err) {
      setToast(formatMarketplaceError(err));
    }
  }

  async function handleMarkNotificationRead(notif: NotificationItem) {
    if (!user || notif.readAt) return;
    const optimisticReadAt = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((n) => (n.id === notif.id ? { ...n, readAt: optimisticReadAt } : n)),
    );
    try {
      const readAt = await markNotificationRead(user.id, notif.id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, readAt } : n)),
      );
    } catch (err) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, readAt: null } : n)),
      );
      setToast(formatMarketplaceError(err));
    }
  }

  async function handleMarkAllNotificationsRead() {
    if (!user) return;
    const previous = notifications;
    const optimisticReadAt = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => ({ ...n, readAt: n.readAt || optimisticReadAt })));
    try {
      await markAllNotificationsRead(user.id);
    } catch (err) {
      setNotifications(previous);
      setToast(formatMarketplaceError(err));
    }
  }

  async function handleToggleFavorite(writerUid: string) {
    if (!uid) {
      setModal('auth');
      return;
    }
    if (writerUid === uid) {
      setToast('You cannot save your own writer profile.');
      return;
    }
    const currentlySaved = favs.includes(writerUid);
    const nextFavs = currentlySaved
      ? favs.filter((id) => id !== writerUid)
      : [...favs, writerUid];
    setFavs(nextFavs);

    if (supabaseEnabled && user) {
      try {
        await setWriterFavorite(user.id, writerUid, !currentlySaved);
      } catch (err) {
        setFavs(favs);
        setToast(formatMarketplaceError(err));
      }
    }
  }

  async function saveWriter(e: React.FormEvent) {
    e.preventDefault();
    if (!uid) {
      setModal('auth');
      return;
    }
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setLoading(true);
    try {
      if (supabaseEnabled && user) {
        const saved = await saveWriterStudio(
          user.id,
          { ...profileDraft, uid: user.id, photo: profileDraft.photo || userAvatarUrl },
          serviceCategories,
        );
        setHasWriterProfile(true);
        setProfile(saved);
        setProfileDraft(saved);
        const refreshedPublic = await fetchPublicWriters(serviceCategories);
        setWriters(refreshedPublic);
        setWriterDetail((prev) => (prev && prev.uid === user.id ? saved : prev));
      } else if (devSandboxAllowed) {
        const cleanCats = profileDraft.categories.filter((c) => c.toLowerCase() !== 'assignments');
        const paise = cleanCats.length ? rupeesToPaise(Number(profileDraft.price)) : 0;
        const devServices = cleanCats.map((cat, idx) => ({
          id: `dev-svc-${idx + 1}`,
          categoryId: null,
          categoryName: cat,
          title: cat,
          description: profileDraft.serviceDescription,
          pricingModel: 'per_page' as const,
          pricingLabel: profileDraft.pricing,
          listedPricePaise: paise,
          priceRupees: paiseToRupees(paise),
          isActive: true,
        }));
        const updated: Writer = {
          ...profileDraft,
          uid,
          categories: cleanCats,
          services: devServices,
        };
        setHasWriterProfile(true);
        setProfile(updated);
        setProfileDraft(updated);
        setWriters((prev) => [
          ...prev.filter((w) => w.uid !== uid),
          ...(updated.isPublished ? [updated] : []),
        ]);
      }
      setModal('');
      setToast(
        profileDraft.isPublished
          ? 'Your writer studio is saved and published.'
          : 'Your writer draft is saved privately.',
      );
    } catch (err) {
      setToast(formatMarketplaceError(err));
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  }

  async function uploadSamples(files: FileList | null) {
    if (!files || !files.length) return;
    if (!uid) {
      setModal('auth');
      return;
    }
    if (submitLockRef.current) return;
    submitLockRef.current = true;
    setLoading(true);
    try {
      const fileList = Array.from(files);
      let added: Sample[] = [];
      if (supabaseEnabled && user) {
        added = await uploadWriterPortfolioSamples(
          user.id,
          profile.name || userDisplayName,
          profile.photo || userAvatarUrl,
          profile.samples.length,
          fileList,
        );
        const { writer: refreshed, exists } = await fetchOwnWriterStudio(
          user.id,
          profile.name || userDisplayName,
          profile.photo || userAvatarUrl,
          serviceCategories,
        );
        setHasWriterProfile(exists);
        setProfile(refreshed);
        setProfileDraft(refreshed);
        setWriterDetail((prev) => (prev && prev.uid === user.id ? refreshed : prev));
        if (refreshed.isPublished) {
          setWriters(await fetchPublicWriters(serviceCategories));
        }
      } else if (devSandboxAllowed) {
        for (const f of fileList) {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => reject(new Error('Could not read image'));
            reader.readAsDataURL(f);
          });
          added.push({ id: `dev-sample-${Date.now()}`, url: dataUrl, caption: f.name });
        }
        const next = { ...profile, samples: [...profile.samples, ...added] };
        setProfile(next);
        setProfileDraft(next);
        setWriters((prev) => prev.map((w) => (w.uid === uid ? next : w)));
      }
      setToast(`${added.length} handwriting sample${added.length === 1 ? '' : 's'} uploaded.`);
    } catch (err) {
      setToast(formatMarketplaceError(err));
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  }

  async function removeSample(index: number) {
    const sample = profile.samples[index];
    if (!sample || submitLockRef.current) return;
    submitLockRef.current = true;
    setLoading(true);
    try {
      if (supabaseEnabled && user) {
        await removeWriterPortfolioSample(user.id, sample);
        const { writer: refreshed, exists } = await fetchOwnWriterStudio(
          user.id,
          profile.name || userDisplayName,
          profile.photo || userAvatarUrl,
          serviceCategories,
        );
        setHasWriterProfile(exists);
        setProfile(refreshed);
        setProfileDraft(refreshed);
        setGallery((prev) => Math.min(prev, Math.max(0, refreshed.samples.length - 1)));
        setWriterDetail((prev) => (prev && prev.uid === user.id ? refreshed : prev));
        if (refreshed.isPublished) {
          setWriters(await fetchPublicWriters(serviceCategories));
        }
      } else if (devSandboxAllowed) {
        const nextSamples = profile.samples.filter((_, j) => j !== index);
        const next = { ...profile, samples: nextSamples };
        setProfile(next);
        setProfileDraft(next);
        setGallery((prev) => Math.min(prev, Math.max(0, nextSamples.length - 1)));
        setWriters((prev) => prev.map((w) => (w.uid === uid ? next : w)));
      }
      setToast('Handwriting sample removed.');
    } catch (err) {
      setToast(formatMarketplaceError(err));
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  }

  function beginBooking(w: Writer) {
    if (!uid) {
      setModal('auth');
      return;
    }
    if (w.uid === uid) {
      setToast('That is your own writer profile.');
      return;
    }
    if (!w.available || !w.isPublished) {
      setToast('This writer is currently unavailable for new inquiries.');
      return;
    }
    if (!w.services.length) {
      setToast('This writer has not listed an active transcription service yet.');
      return;
    }
    setWriterDetail(w);
    setSelectedServiceId(w.services[0].id);
    setInquiryQuantity('1');
    setModal('book');
  }

  async function createBooking(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!writerDetail || !uid || submitLockRef.current) return;
    const form = new FormData(e.currentTarget);
    const serviceId = String(form.get('serviceId') || selectedServiceId);
    const selectedService =
      writerDetail.services.find((s) => s.id === serviceId) || writerDetail.services[0];
    if (!selectedService) {
      setToast('Choose an active transcription service.');
      return;
    }

    const quantity = Number(form.get('quantity') || 1);
    const subject = String(form.get('subject') || '').trim();
    const deadline = String(form.get('deadline') || '').trim();
    const requirementsText = String(form.get('requirementsText') || '').trim();
    const instructions = String(form.get('instructions') || '').trim();

    submitLockRef.current = true;
    setLoading(true);
    try {
      if (supabaseEnabled && user) {
        const created = await createBookingInquiryRpc({
          writerId: writerDetail.uid,
          serviceId: selectedService.id,
          subject,
          quantity,
          deadline,
          instructions,
          requirementsText,
        });
        const list = await fetchUserBookingsBundle(user.id);
        setBookings(list);
        setActiveBookingId(created.id);
      } else if (devSandboxAllowed) {
        const listedRupees = computeListedTotal(
          selectedService.priceRupees,
          quantity,
          selectedService.pricingLabel,
        );
        const listedPaise = rupeesToPaise(listedRupees);
        const newId = `dev-booking-${Date.now()}`;
        const nowIso = new Date().toISOString();
        const devBooking: Booking = {
          id: newId,
          customerUid: uid,
          writerUid: writerDetail.uid,
          writerName: writerDetail.name,
          customerName: userDisplayName,
          serviceId: selectedService.id,
          serviceTitle: selectedService.title,
          category: selectedService.categoryName,
          subject,
          quantity,
          deadline,
          instructions,
          requirementsText,
          requirementsVersion: 1,
          customerAcceptedScopeVersion: null,
          writerAcceptedScopeVersion: null,
          listedPricePaise: listedPaise,
          listedPriceRupees: listedRupees,
          agreedPricePaise: null,
          agreedPriceRupees: null,
          statusDb: 'negotiating',
          status: 'Negotiating',
          confirmedAt: null,
          createdAt: nowIso,
          updatedAt: nowIso,
          offers: [],
          attachments: [],
          existingReview: null,
          messages: [
            {
              id: `msg-${Date.now()}`,
              by: uid,
              senderName: userDisplayName,
              text: 'Booking inquiry started. Agree on the final price and requirements before confirmation.',
              time: 'Just now',
              createdAt: nowIso,
              type: 'system',
            },
          ],
        };
        setBookings((prev) => [devBooking, ...prev]);
        setActiveBookingId(newId);
      }
      setModal('');
      setTab('Messages');
      setToast(
        'Booking inquiry sent. It stays Negotiating until a price offer and current requirements are accepted by both parties.',
      );
    } catch (err) {
      setToast(formatMarketplaceError(err));
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  }

  async function runChatAction(action: () => Promise<void>): Promise<boolean> {
    if (chatBusyRef.current) return false;
    chatBusyRef.current = true;
    setChatBusy(true);
    try {
      await action();
      return true;
    } catch (err) {
      setToast(formatMarketplaceError(err));
      if (supabaseEnabled && user) {
        void reloadBookings(user.id);
      }
      return false;
    } finally {
      chatBusyRef.current = false;
      setChatBusy(false);
    }
  }

  async function handleSendMessage(e: React.FormEvent<HTMLFormElement>, b: Booking) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const text = String(form.get('text') || '').trim();
    if (!text || !uid || b.statusDb === 'cancelled') return;

    await runChatAction(async () => {
      if (supabaseEnabled && user) {
        await sendBookingTextMessage(b.id, user.id, text);
        formEl.reset();
        await reloadBookings(user.id);
      } else if (devSandboxAllowed) {
        const nowIso = new Date().toISOString();
        setBookings((prev) =>
          prev.map((x) =>
            x.id === b.id
              ? {
                  ...x,
                  messages: [
                    ...x.messages,
                    {
                      id: `msg-${Date.now()}`,
                      by: uid,
                      senderName: userDisplayName,
                      text,
                      time: 'Just now',
                      createdAt: nowIso,
                      type: 'text',
                    },
                  ],
                }
              : x,
          ),
        );
        formEl.reset();
      }
    });
  }

  async function handleSendAttachment(file: File, b: Booking) {
    if (!uid || b.statusDb === 'cancelled') return;
    await runChatAction(async () => {
      if (supabaseEnabled && user) {
        await uploadBookingAttachmentFile(b.id, user.id, file);
        await reloadBookings(user.id);
      } else if (devSandboxAllowed) {
        const nowIso = new Date().toISOString();
        const devPath = `${b.id}/${uid}/${Date.now()}-${file.name}`;
        setBookings((prev) =>
          prev.map((x) =>
            x.id === b.id
              ? {
                  ...x,
                  attachments: [
                    ...x.attachments,
                    {
                      id: `att-${Date.now()}`,
                      bookingId: b.id,
                      uploaderId: uid,
                      storagePath: devPath,
                      fileName: file.name,
                      mimeType: file.type,
                      fileSizeBytes: file.size,
                      createdAt: nowIso,
                    },
                  ],
                  messages: [
                    ...x.messages,
                    {
                      id: `msg-${Date.now()}`,
                      by: uid,
                      senderName: userDisplayName,
                      text: `Shared a file: ${file.name}`,
                      time: 'Just now',
                      createdAt: nowIso,
                      type: 'text',
                      attachmentPath: devPath,
                      attachmentName: file.name,
                    },
                  ],
                }
              : x,
          ),
        );
      }
      setToast('Private file uploaded to this booking.');
    });
  }

  async function handleDownloadAttachment(storagePath: string) {
    try {
      const signedUrl = await createBookingAttachmentSignedUrl(storagePath);
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setToast(formatMarketplaceError(err));
    }
  }

  async function handleProposePrice(amountRupees: number, b: Booking): Promise<boolean> {
    if (!uid) return false;
    return runChatAction(async () => {
      if (supabaseEnabled && user) {
        await createBookingOfferRpc(b.id, amountRupees);
        await reloadBookings(user.id);
      } else if (devSandboxAllowed) {
        const paise = rupeesToPaise(Number(amountRupees));
        const offerId = `dev-offer-${Date.now()}`;
        const nowIso = new Date().toISOString();
        setBookings((prev) =>
          prev.map((x) => {
            if (x.id !== b.id) return x;
            const superseded = x.offers.map((o) =>
              o.status === 'pending' ? { ...o, status: 'superseded' as const } : o,
            );
            const newOffer: BookingOfferItem = {
              id: offerId,
              bookingId: b.id,
              proposedBy: uid,
              amountPaise: paise,
              amountRupees: paiseToRupees(paise),
              requirementsVersion: x.requirementsVersion,
              status: 'pending',
              acceptedBy: null,
              acceptedAt: null,
              createdAt: nowIso,
            };
            return {
              ...x,
              offers: [...superseded, newOffer],
              messages: [
                ...x.messages,
                {
                  id: `msg-${Date.now()}`,
                  by: uid,
                  senderName: userDisplayName,
                  text: 'Price proposal sent',
                  time: 'Just now',
                  createdAt: nowIso,
                  type: 'offer',
                  offerId,
                  amountPaise: paise,
                  amountRupees: paiseToRupees(paise),
                },
              ],
            };
          }),
        );
      }
      setToast('Price proposal sent.');
    });
  }

  async function handleAcceptOffer(b: Booking, offerId: string) {
    if (!uid) return;
    await runChatAction(async () => {
      if (supabaseEnabled && user) {
        const updatedRow = await acceptBookingOfferRpc(offerId);
        await reloadBookings(user.id);
        const rupees = updatedRow.agreed_price_paise
          ? paiseToRupees(updatedRow.agreed_price_paise)
          : 0;
        if (updatedRow.status === 'confirmed') {
          setToast(
            `Price agreed at ₹${rupees} and requirements v${updatedRow.requirements_version} accepted by both parties. Booking confirmed.`,
          );
        } else {
          setToast(
            `Price agreed at ₹${rupees}. Booking remains Negotiating until both participants accept requirements v${updatedRow.requirements_version}.`,
          );
        }
      } else if (devSandboxAllowed) {
        setBookings((prev) =>
          prev.map((x) => {
            if (x.id !== b.id) return x;
            const sim = simulateAcceptOffer(
              toNegotiationSnapshot(x),
              x.offers.map(toOfferSnapshot),
              offerId,
              uid,
            );
            const nextOffers = x.offers.map((o) => {
              const s = sim.offers.find((so) => so.id === o.id)!;
              return { ...o, status: s.status, acceptedBy: s.acceptedBy };
            });
            return {
              ...x,
              agreedPricePaise: sim.booking.agreedPricePaise,
              agreedPriceRupees: sim.booking.agreedPricePaise
                ? paiseToRupees(sim.booking.agreedPricePaise)
                : null,
              statusDb: sim.booking.status,
              status: bookingStatusFromDb(sim.booking.status),
              offers: nextOffers,
            };
          }),
        );
        setToast('Price proposal accepted.');
      }
    });
  }

  async function handleAcceptScope(b: Booking) {
    if (!uid) return;
    await runChatAction(async () => {
      if (supabaseEnabled && user) {
        const updatedRow = await acceptBookingScopeRpc(b.id);
        await reloadBookings(user.id);
        if (updatedRow.status === 'confirmed') {
          setToast(
            `Requirements v${updatedRow.requirements_version} accepted — price and scope are agreed by both parties. Booking confirmed!`,
          );
        } else {
          setToast(
            `You accepted requirements v${updatedRow.requirements_version}. Waiting for remaining counterparty/price agreement before confirmation.`,
          );
        }
      } else if (devSandboxAllowed) {
        setBookings((prev) =>
          prev.map((x) => {
            if (x.id !== b.id) return x;
            const sim = simulateAcceptScope(toNegotiationSnapshot(x), uid);
            return {
              ...x,
              customerAcceptedScopeVersion: sim.customerAcceptedScopeVersion,
              writerAcceptedScopeVersion: sim.writerAcceptedScopeVersion,
              statusDb: sim.status,
              status: bookingStatusFromDb(sim.status),
            };
          }),
        );
        setToast(`Accepted requirements v${b.requirementsVersion}.`);
      }
    });
  }

  async function handleUpdateRequirements(
    b: Booking,
    requirementsText: string,
    instructions: string,
    deadline: string,
  ): Promise<boolean> {
    if (!uid) return false;
    return runChatAction(async () => {
      if (supabaseEnabled && user) {
        const updatedRow = await updateBookingRequirementsRpc({
          bookingId: b.id,
          requirementsText,
          instructions,
          deadline,
        });
        await reloadBookings(user.id);
        setToast(
          `Requirements updated to v${updatedRow.requirements_version}. Prior scope approvals, agreed price and pending offers were cleared.`,
        );
      } else if (devSandboxAllowed) {
        setBookings((prev) =>
          prev.map((x) => {
            if (x.id !== b.id) return x;
            const sim = simulateUpdateRequirements(
              toNegotiationSnapshot(x),
              x.offers.map(toOfferSnapshot),
              uid,
            );
            return {
              ...x,
              requirementsText,
              instructions,
              deadline,
              requirementsVersion: sim.booking.requirementsVersion,
              customerAcceptedScopeVersion: null,
              writerAcceptedScopeVersion: null,
              agreedPricePaise: null,
              agreedPriceRupees: null,
              statusDb: 'negotiating',
              status: 'Negotiating',
              offers: x.offers.map((o) =>
                o.status === 'pending' ? { ...o, status: 'superseded' } : o,
              ),
            };
          }),
        );
        setToast(`Requirements updated to v${b.requirementsVersion + 1}.`);
      }
    });
  }

  async function handleTransitionStatus(b: Booking, nextStatus: BookingStatusLabel) {
    if (!uid) return;
    await runChatAction(async () => {
      if (supabaseEnabled && user) {
        await transitionBookingStatusRpc(b.id, nextStatus);
        await reloadBookings(user.id);
        if (nextStatus === 'Completed') {
          setWriters(await fetchPublicWriters(serviceCategories));
        }
      } else if (devSandboxAllowed) {
        const nextDb = bookingStatusToDb(nextStatus);
        setBookings((prev) =>
          prev.map((x) => (x.id === b.id ? { ...x, statusDb: nextDb, status: nextStatus } : x)),
        );
      }
      setToast(`Booking marked ${nextStatus.toLowerCase()}.`);
    });
  }

  async function handleReviewSubmit(e: React.FormEvent<HTMLFormElement>, b: Booking) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const rating = Number(form.get('rating'));
    const body = String(form.get('review') || '').trim();
    if (!rating || !body) return;

    await runChatAction(async () => {
      if (supabaseEnabled && user) {
        await createBookingReviewRpc(b.id, rating, body);
        await reloadBookings(user.id);
        setWriters(await fetchPublicWriters(serviceCategories));
      } else if (devSandboxAllowed) {
        setBookings((prev) =>
          prev.map((x) => (x.id === b.id ? { ...x, existingReview: { rating, body } } : x)),
        );
      }
      formEl.reset();
      setToast('Thank you for reviewing your writer.');
    });
  }

  async function openWriter(w: Writer) {
    setWriterDetail(w);
    setGallery(0);
    setGalleryOrigin('writer');
    setWriterReviews([]);
    setModal('writer');
    try {
      if (supabaseEnabled) {
        const list = await fetchPublicWriterReviews(w.uid);
        setWriterReviews(list);
      }
    } catch (err) {
      console.error('Could not load reviews:', err);
    }
  }

  function openStudioModal() {
    if (!uid) {
      setModal('auth');
      return;
    }
    setProfileDraft({
      ...profile,
      uid,
      name: profile.name && profile.name !== 'Your name' ? profile.name : userDisplayName,
      photo: profile.photo || userAvatarUrl,
      isPublished: hasWriterProfile ? profile.isPublished : true,
    });
    setModal('studio');
  }

  const selectedBookService = useMemo(() => {
    if (!writerDetail?.services.length) return null;
    return (
      writerDetail.services.find((s) => s.id === selectedServiceId) || writerDetail.services[0]
    );
  }, [selectedServiceId, writerDetail]);

  const inquiryPreviewRupees = useMemo(() => {
    if (!selectedBookService) return null;
    try {
      const parsedQty = Number(inquiryQuantity);
      const safeQty = Number.isFinite(parsedQty) && parsedQty >= 1 ? Math.round(parsedQty) : 1;
      return computeListedTotal(
        selectedBookService.priceRupees,
        safeQty,
        selectedBookService.pricingLabel,
      );
    } catch {
      return selectedBookService.priceRupees;
    }
  }, [inquiryQuantity, selectedBookService]);

  const nav = [
    ['Discover', Search],
    ['My bookings', CalendarDays],
    ['Messages', MessageCircle],
    ['Saved', Bookmark],
    ['My studio', PenLine],
  ] as const;

  const myBookings = bookings.filter((b) => b.customerUid === uid || b.writerUid === uid);
  const unreadNotificationsCount = notifications.filter((n) => !n.readAt).length;
  const existingOpenBookingForWriter = useMemo(
    () =>
      writerDetail && uid
        ? myBookings.find(
            (b) =>
              b.customerUid === uid &&
              b.writerUid === writerDetail.uid &&
              !['completed', 'cancelled'].includes(b.statusDb),
          ) ?? null
        : null,
    [myBookings, uid, writerDetail],
  );

  return (
    <div className="app">
      {devSandboxAllowed && devRole && (
        <div className="dev-banner">
          DEVELOPMENT-ONLY IN-MEMORY SANDBOX ({devRole.toUpperCase()}) — Not connected to Supabase
          or real authentication.
        </div>
      )}

      <header className="top">
        <button
          className="mobile-menu"
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen(!mobileOpen)}
        >
          <Menu />
        </button>
        <button
          className="wordmark"
          onClick={() => {
            setTab('Discover');
            setMobileOpen(false);
            window.scrollTo(0, 0);
          }}
        >
          <span className="brand-icon">
            <PenLine size={18} />
          </span>
          <span>
            wordkind<span className="brand-dot">.</span>
            <small>THE HANDWRITING MARKETPLACE</small>
          </span>
        </button>
        <nav className={`topnav ${mobileOpen ? 'mobile-show' : ''}`}>
          {nav.map(([n, Icon]) => (
            <button
              className={tab === n ? 'nav-on' : ''}
              onClick={() => {
                setTab(n);
                setMobileOpen(false);
              }}
              key={n}
            >
              <Icon size={16} />
              {n}
            </button>
          ))}
        </nav>
        <div className="top-right">
          {user ? (
            <>
              <button
                className="notif-button"
                aria-label="Notifications"
                title="Notifications"
                onClick={() => {
                  setMobileOpen(false);
                  setModal('notifications');
                }}
              >
                <Bell size={15} />
                {unreadNotificationsCount > 0 && (
                  <span className="notif-badge">{unreadNotificationsCount}</span>
                )}
              </button>
              <button
                className="avatar-button"
                aria-label="Account settings"
                onClick={() => {
                  setMobileOpen(false);
                  setAccountNameDraft(basicProfile.fullName || userDisplayName);
                  setAccountAvatarDraft(basicProfile.avatarUrl || userAvatarUrl);
                  setModal('account');
                }}
                title={userDisplayName}
              >
                {userAvatarUrl ? (
                  <img src={userAvatarUrl} alt={userDisplayName} />
                ) : (
                  userDisplayName[0]
                )}
              </button>
            </>
          ) : (
            <button
              className="signin"
              onClick={() => {
                setMobileOpen(false);
                setModal('auth');
              }}
            >
              {devSandboxAllowed && devRole ? `Dev: ${devRole}` : 'Sign in'}
              <ArrowUpRight size={14} />
            </button>
          )}
        </div>
      </header>

      {tab === 'Discover' && (
        <>
          <section className="hero">
            <div className="hero-wave" />
            <div className="hero-inner">
              <div className="eyebrow">
                <span className="tiny-square" /> YOUR NEXT PAGE, IN GOOD HANDS
              </div>
              <h1>
                Find the <em className="rotate-word">handwriting</em>
                <br />
                you've been looking for.
              </h1>
              <p className="hero-sub">
                Meet independent student writers, browse their real handwriting and book physical
                transcription of your supplied notes and records.
              </p>
              <div className="hero-buttons">
                <button
                  className="blue-button"
                  onClick={() =>
                    document.getElementById('writers')?.scrollIntoView({ behavior: 'smooth' })
                  }
                >
                  Explore writers <ArrowRight size={16} />
                </button>
                <button className="paper-button" onClick={openStudioModal}>
                  Become a writer <PenLine size={15} />
                </button>
              </div>
              <div className="hero-foot">
                <span>
                  <ShieldCheck size={15} /> Real handwriting portfolios
                </span>
                <span>
                  <MessageCircle size={15} /> Agree on price &amp; scope in private chat
                </span>
              </div>
            </div>
            <div className="hero-annotation">
              A thoughtful match
              <br />
              starts with a sample <span>↘</span>
            </div>
            <div className="handle h1" />
            <div className="handle h2" />
            <div className="handle h3" />
            <div className="handle h4" />
          </section>

          <div className="dock-wrap">
            <div className="dark-dock">
              <span className="dock-mark">
                <PenLine size={15} />
              </span>
              <span className="dock-label">THE WRITER'S DESK</span>
              <i />
              <button
                onClick={() =>
                  document.getElementById('how')?.scrollIntoView({ behavior: 'smooth' })
                }
              >
                How it works
              </button>
              <button
                onClick={() =>
                  document.getElementById('services')?.scrollIntoView({ behavior: 'smooth' })
                }
              >
                Services
              </button>
              <button
                onClick={() => {
                  setShowFaq(0);
                  document.getElementById('faq')?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                FAQ
              </button>
              <button className="dock-join" onClick={openStudioModal}>
                Open your writer studio <ArrowUpRight size={13} />
              </button>
            </div>
          </div>

          <main className="page">
            <section className="intro-frame">
              <div className="frame-left">
                <div className="eyebrow">A LITTLE MORE PERSONAL</div>
                <h2>
                  Some things just feel
                  <br />
                  better <em>handwritten.</em>
                </h2>
              </div>
              <div className="frame-right">
                <p>
                  You supply the complete source material; independent writers physically transcribe
                  every line with care. Browse real portfolios, talk through the details, and
                  confirm only when both price and scope are agreed.
                </p>
                <button
                  className="inline-link"
                  onClick={() =>
                    document.getElementById('writers')?.scrollIntoView({ behavior: 'smooth' })
                  }
                >
                  Meet the writers <ArrowRight size={15} />
                </button>
              </div>
              <span className="frame-note">Considered, page by page.</span>
            </section>

            <section className="discover-section" id="writers">
              <div className="section-top">
                <div>
                  <div className="eyebrow">THE WRITER DIRECTORY</div>
                  <h2>
                    Find your kind of <em>hand.</em>
                  </h2>
                  <p>Every sample is uploaded by the writer. Take a closer look.</p>
                </div>
                <button className="outline-button" onClick={openStudioModal}>
                  <Plus size={15} /> List your writing
                </button>
              </div>

              <div className="search-row">
                <label className="search-input">
                  <Search size={18} />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search writers, subjects or colleges"
                  />
                </label>
                <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)}>
                  <option>All services</option>
                  {categoryNames.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                <select value={filterCollege} onChange={(e) => setFilterCollege(e.target.value)}>
                  <option>All colleges</option>
                  {colleges.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                <select value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option>Featured</option>
                  <option>Price: low to high</option>
                  <option>Top rated</option>
                  <option>Available now</option>
                </select>
                <button
                  className="filter-toggle"
                  onClick={() => document.getElementById('price-filters')?.classList.toggle('show')}
                >
                  <SlidersHorizontal size={16} />
                  <span>Price</span>
                </button>
              </div>

              <div className="price-filters" id="price-filters">
                <label>
                  Min ₹
                  <input
                    type="number"
                    value={minPrice}
                    onChange={(e) => setMinPrice(e.target.value)}
                    placeholder="0"
                  />
                </label>
                <label>
                  Max ₹
                  <input
                    type="number"
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                    placeholder="Any"
                  />
                </label>
                <button
                  onClick={() => {
                    setMinPrice('');
                    setMaxPrice('');
                  }}
                >
                  Clear price
                </button>
              </div>

              <div className="writer-grid">
                {directoryLoading && !writers.length ? (
                  <div className="empty-writers" role="status">
                    <div className="eyebrow">OPENING THE DIRECTORY</div>
                    <h3>Loading published writer portfolios…</h3>
                    <p>Fetching genuine handwriting portfolios and active transcription services.</p>
                  </div>
                ) : directoryError && !writers.length ? (
                  <div className="empty-writers" role="alert">
                    <AlertCircle size={26} />
                    <div className="eyebrow">COULD NOT REACH THE DIRECTORY</div>
                    <h3>Writer portfolios couldn’t be loaded right now.</h3>
                    <p>{directoryError}</p>
                    <button className="blue-button" onClick={() => void loadPublicData()}>
                      Try again <ArrowRight size={15} />
                    </button>
                  </div>
                ) : allWriters.length ? (
                  allWriters.map((w, i) => (
                    <WriterCard
                      key={w.uid}
                      w={w}
                      i={i}
                      favs={favs}
                      onToggleFav={handleToggleFavorite}
                      openWriter={openWriter}
                    />
                  ))
                ) : (
                  <div className="empty-writers">
                    <div className="empty-illustration">
                      <BookOpen size={26} />
                      <span>□</span>
                    </div>
                    <div className="eyebrow">A FRESH, BLANK PAGE</div>
                    <h3>{writers.length ? 'No matches just yet' : 'Be the first writer on the page.'}</h3>
                    <p>
                      {writers.length
                        ? 'Try a different search or loosen your filters.'
                        : 'No writer portfolios have been published yet. Writers can sign in, create a profile and upload genuine handwriting photographs to get started.'}
                    </p>
                    {writers.length ? (
                      <button
                        className="inline-link"
                        onClick={() => {
                          setSearch('');
                          setFilterCat('All services');
                          setFilterCollege('All colleges');
                          setMinPrice('');
                          setMaxPrice('');
                        }}
                      >
                        Clear filters <X size={14} />
                      </button>
                    ) : (
                      <button className="blue-button" onClick={openStudioModal}>
                        Create a writer profile <ArrowRight size={15} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </section>

            <section className="how-section" id="how">
              <div className="eyebrow">SIMPLE AS TURNING A PAGE</div>
              <h2>
                Good work starts with <em>a conversation.</em>
              </h2>
              <div className="steps">
                <div>
                  <span>01</span>
                  <BookOpen />
                  <h3>Browse the handwriting</h3>
                  <p>Look through real writer portfolios. Find a style and subject you like.</p>
                </div>
                <div>
                  <span>02</span>
                  <MessageCircle />
                  <h3>Share your source material</h3>
                  <p>
                    Message privately, share the text or diagrams you need transcribed and propose a
                    price.
                  </p>
                </div>
                <div>
                  <span>03</span>
                  <CheckCircle2 />
                  <h3>Agree on price &amp; scope</h3>
                  <p>
                    A booking confirms only after an offer is accepted and both sides accept the
                    same current requirements version.
                  </p>
                </div>
              </div>
            </section>

            <section className="services-section" id="services">
              <div className="eyebrow">PHYSICAL TRANSCRIPTION CATEGORIES</div>
              <h2>What needs transcribing?</h2>
              <div className="service-grid">
                {categoryNames.map((c, i) => (
                  <button
                    key={c}
                    onClick={() => {
                      setFilterCat(c);
                      document.getElementById('writers')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                  >
                    <span>{String(i + 1).padStart(2, '0')}</span>
                    <b>{c}</b>
                    <ArrowUpRight size={15} />
                  </button>
                ))}
              </div>
            </section>

            <section className="faq-section" id="faq">
              <div className="faq-title">
                <div className="eyebrow">A FEW GOOD QUESTIONS</div>
                <h2>
                  Before you <em>begin.</em>
                </h2>
              </div>
              <div className="faq-list">
                {[
                  [
                    'How do I choose a writer?',
                    'Browse each writer’s published profile, genuine uploaded handwriting photographs, listed transcription services, turnaround time and availability. Open a private inquiry to discuss details before confirming.',
                  ],
                  [
                    'How does price negotiation and confirmation work?',
                    'Every inquiry starts as Negotiating with the writer’s listed price snapshot preserved separately. Confirmation requires BOTH an accepted price offer AND explicit acceptance of the current requirements version by both customer and writer. Updating requirements increments the version and resets prior approvals.',
                  ],
                  [
                    'Are the handwriting samples real?',
                    'Yes. Portfolio images are real photographs uploaded directly by each writer. AI-generated handwriting and synthetic portfolio samples are strictly prohibited.',
                  ],
                  [
                    'When do I pay?',
                    'Payments are not enabled in this release. Platform commission is 10% on completed bookings (not GST), and live checkout will remain disabled until marketplace payment and payout flows are activated.',
                  ],
                  [
                    'What kinds of work are allowed?',
                    'Physical transcription only: the customer supplies the complete source material and the writer physically transcribes it. Completing assignments or assessed coursework, fabricating practical/lab results, and misrepresenting authorship are strictly prohibited.',
                  ],
                ].map(([q, a], i) => (
                  <div className="faq-item" key={q}>
                    <button onClick={() => setShowFaq(showFaq === i ? -1 : i)}>
                      <span>{q}</span>
                      <b>{showFaq === i ? '−' : '+'}</b>
                    </button>
                    {showFaq === i && <p>{a}</p>}
                  </div>
                ))}
              </div>
            </section>
          </main>

          <Footer
            onStudio={openStudioModal}
            onBookings={() => setTab('My bookings')}
            onMessages={() => setTab('Messages')}
            onSaved={() => setTab('Saved')}
          />
        </>
      )}

      {tab === 'My studio' && (
        <main className="page app-page">
          <div className="app-heading">
            <div className="eyebrow">YOUR WRITER STUDIO</div>
            <h1>
              A profile worth <em>a closer look.</em>
            </h1>
            <p>Show students your real handwriting, your transcription services and the way you work.</p>
            <button className="blue-button" onClick={openStudioModal}>
              <Settings size={15} /> Edit profile
            </button>
          </div>
          <div className="studio-layout">
            <div className="studio-main">
              <section className="paper-panel">
                <div className="panel-title">
                  <h2>Handwriting portfolio</h2>
                  <span>{profile.samples?.length || 0} samples</span>
                </div>
                <p>
                  Upload clear photos of your own real handwriting. No AI-generated or synthetic
                  samples are permitted.
                </p>
                <div className="sample-grid">
                  {(profile.samples || []).map((s, i) => (
                    <div className="sample-tile" key={s.id || s.url}>
                      <img
                        src={s.url}
                        alt={s.caption}
                        onClick={() => {
                          setWriterDetail(profile);
                          setGallery(i);
                          setGalleryOrigin('studio');
                          setModal('gallery');
                        }}
                      />
                      <button
                        onClick={() => removeSample(i)}
                        aria-label="Remove sample"
                        disabled={loading}
                      >
                        <Trash2 size={14} />
                      </button>
                      <small>{s.caption}</small>
                    </div>
                  ))}
                  <label className="upload-tile">
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      onChange={(e) => {
                        void uploadSamples(e.target.files);
                        e.currentTarget.value = '';
                      }}
                    />
                    <Upload size={22} />
                    <b>{loading ? 'Uploading…' : 'Add handwriting photos'}</b>
                    <small>JPG, PNG, WebP · up to 10 MB each</small>
                  </label>
                </div>
              </section>

              <section className="paper-panel">
                <div className="panel-title">
                  <h2>Your transcription services</h2>
                  <button className="text-button" onClick={openStudioModal}>
                    <Plus size={14} /> Manage
                  </button>
                </div>
                {profile.categories?.length ? (
                  <div className="service-list">
                    {profile.categories.map((c) => (
                      <span key={c}>{c}</span>
                    ))}
                  </div>
                ) : (
                  <div className="empty-inline">
                    Choose your transcription categories and starting rate when you set up your
                    profile.
                  </div>
                )}
              </section>

              <section className="paper-panel">
                <div className="panel-title">
                  <h2>Bookings &amp; requests</h2>
                  <span>{bookings.filter((b) => b.writerUid === uid).length} conversations</span>
                </div>
                {bookings.filter((b) => b.writerUid === uid).length ? (
                  bookings
                    .filter((b) => b.writerUid === uid)
                    .map((b) => (
                      <BookingRow
                        key={b.id}
                        b={b}
                        onClick={() => {
                          setActiveBookingId(b.id);
                          setTab('Messages');
                        }}
                      />
                    ))
                ) : (
                  <div className="empty-inline">
                    New booking inquiries will appear here once a customer reaches out from your
                    published profile.
                  </div>
                )}
              </section>
            </div>

            <aside className="studio-aside">
              <div className="paper-panel preview-panel">
                <div className="eyebrow">PROFILE PREVIEW</div>
                <div className="preview-photo">
                  {profile.samples?.[0] ? (
                    <img src={profile.samples[0].url} alt="Primary handwriting sample" />
                  ) : (
                    <ImagePlus size={25} />
                  )}
                </div>
                <span className={`publish-badge ${profile.isPublished ? '' : 'draft'}`}>
                  {profile.isPublished ? 'Published in directory' : 'Draft · hidden from directory'}
                </span>
                <div className="preview-name">{profile.name || userDisplayName}</div>
                <p>
                  {profile.department || 'Your department'}
                  {profile.college ? ` · ${profile.college}` : ''}
                </p>
                <div className="preview-price">
                  From <b>₹{profile.price || '—'}</b> /{' '}
                  {profile.pricing?.replace('Per ', '').toLowerCase() || 'page'}
                </div>
                <span className={`availability ${profile.available ? '' : 'away'}`}>
                  <i /> {profile.available ? 'Available for work' : 'Taking a break'}
                </span>
                <button className="outline-button full" onClick={() => openWriter(profile)}>
                  Preview public profile <ArrowUpRight size={14} />
                </button>
              </div>
              <div className="note-card">
                <PenLine />
                <p>
                  Your handwriting is your signature. Use clear, well-lit photos that show your
                  natural work.
                </p>
                <span>— A little studio note</span>
              </div>
            </aside>
          </div>
        </main>
      )}

      {tab === 'My bookings' && (
        <main className="page app-page">
          <div className="app-heading">
            <div className="eyebrow">YOUR DESK</div>
            <h1>
              Bookings, <em>page by page.</em>
            </h1>
            <p>Requests, conversations and confirmed transcription work all in one place.</p>
          </div>
          <div className="booking-tabs">
            <span>
              All bookings <b>{myBookings.length}</b>
            </span>
            <span>
              Confirmed / active{' '}
              <b>
                {
                  myBookings.filter((b) =>
                    ['Confirmed', 'In progress', 'Submitted', 'Revision requested'].includes(
                      b.status,
                    ),
                  ).length
                }
              </b>
            </span>
          </div>
          {uid ? (
            workspaceLoading && !myBookings.length ? (
              <div className="empty-writers compact" role="status">
                <CalendarDays />
                <h3>Loading your bookings…</h3>
                <p>Syncing your active requests and transcription conversations.</p>
              </div>
            ) : myBookings.length ? (
              myBookings.map((b) => (
                <BookingRow
                  key={b.id}
                  b={b}
                  onClick={() => {
                    setActiveBookingId(b.id);
                    setTab('Messages');
                  }}
                />
              ))
            ) : (
              <div className="empty-writers compact">
                <CalendarDays />
                <h3>Nothing on the calendar yet.</h3>
                <p>
                  Explore the writer directory to start an inquiry, or publish your studio profile
                  to receive bookings.
                </p>
                <button className="blue-button" onClick={() => setTab('Discover')}>
                  Explore writers <ArrowRight size={15} />
                </button>
              </div>
            )
          ) : (
            <div className="empty-writers compact">
              <h3>Sign in to view your bookings.</h3>
              <button className="blue-button" onClick={() => setModal('auth')}>
                Continue with Google
              </button>
            </div>
          )}
        </main>
      )}

      {tab === 'Saved' && (
        <main className="page app-page">
          <div className="app-heading">
            <div className="eyebrow">YOUR SHORTLIST</div>
            <h1>
              Saved for <em>later.</em>
            </h1>
            <p>Writers you’ve bookmarked while browsing.</p>
          </div>
          <div className="writer-grid">
            {writers
              .filter((w) => favs.includes(w.uid))
              .map((w, i) => (
                <WriterCard
                  key={w.uid}
                  w={w}
                  i={i}
                  favs={favs}
                  onToggleFav={handleToggleFavorite}
                  openWriter={openWriter}
                />
              ))}
          </div>
          {!writers.some((w) => favs.includes(w.uid)) && (
            <div className="empty-writers compact">
              <Bookmark />
              <h3>Your saved list is waiting.</h3>
              <p>Tap the heart on a writer card to keep it close.</p>
              <button className="blue-button" onClick={() => setTab('Discover')}>
                Explore writers
              </button>
            </div>
          )}
        </main>
      )}

      {tab === 'Messages' && (
        <main className="page app-page">
          <div className="app-heading">
            <div className="eyebrow">PRIVATE CONVERSATIONS</div>
            <h1>
              Talk it <em>through.</em>
            </h1>
            <p>
              Every booking starts with a conversation. Agree on both price and current requirements
              before confirmation.
            </p>
          </div>
          {activeBooking && (
            <>
              <button className="chat-close" onClick={() => setActiveBookingId(null)}>
                <X size={15} /> Close conversation
              </button>
              <Chat
                booking={activeBooking}
                uid={uid}
                busy={chatBusy}
                sendMessage={handleSendMessage}
                proposePrice={handleProposePrice}
                acceptOffer={handleAcceptOffer}
                acceptScope={handleAcceptScope}
                updateRequirements={handleUpdateRequirements}
                transitionStatus={handleTransitionStatus}
                reviewSubmit={handleReviewSubmit}
                sendAttachment={handleSendAttachment}
                downloadAttachment={handleDownloadAttachment}
              />
            </>
          )}
          {myBookings.map((b) => (
            <div
              key={b.id}
              className="conversation-row"
              onClick={() => setActiveBookingId(b.id)}
            >
              <span className="writer-avatar">
                {(b.writerUid === uid ? b.customerName : b.writerName)?.[0] || 'W'}
              </span>
              <div>
                <b>{b.writerUid === uid ? b.customerName : b.writerName}</b>
                <small>
                  {b.category} · {b.status} · v{b.requirementsVersion}
                </small>
              </div>
              <span>
                ₹{b.agreedPriceRupees !== null ? b.agreedPriceRupees : b.listedPriceRupees}
              </span>
              <ArrowRight size={15} />
            </div>
          ))}
          {!activeBooking && !myBookings.length && (
            <div className="empty-writers compact" role={workspaceLoading ? 'status' : undefined}>
              <MessageCircle />
              <h3>
                {workspaceLoading ? 'Loading your conversations…' : 'Your conversations start here.'}
              </h3>
              <p>
                {workspaceLoading
                  ? 'Fetching private messages, offers and shared files.'
                  : 'Choose a writer from the directory to open a private booking inquiry.'}
              </p>
              {!workspaceLoading && (
                <button className="blue-button" onClick={() => setTab('Discover')}>
                  Find a writer
                </button>
              )}
            </div>
          )}
        </main>
      )}

      {!uid && tab !== 'Discover' && tab !== 'My bookings' && (
        <div className="auth-nudge">
          <span>Browsing is open. Sign in with Google to manage bookings, saved writers and your studio.</span>
          <button onClick={() => setModal('auth')}>Sign in</button>
        </div>
      )}

      {tab !== 'Discover' && (
        <Footer
          onStudio={openStudioModal}
          onBookings={() => setTab('My bookings')}
          onMessages={() => setTab('Messages')}
          onSaved={() => setTab('Saved')}
        />
      )}

      {modal === 'auth' && (
        <Modal close={() => setModal('')}>
          <div className="eyebrow">WELCOME TO WORDKIND</div>
          <h2>Find the hand that feels right.</h2>
          <p>
            Sign in with your Google account. One account works seamlessly as both customer and
            writer.
          </p>

          {authError && (
            <div className="auth-error" role="alert">
              <AlertCircle size={17} />
              <span>{authError}</span>
            </div>
          )}

          {supabaseEnabled ? (
            <>
              <button
                className="blue-button full"
                disabled={loading}
                onClick={handleGoogleSignIn}
              >
                <span className="google-g">G</span>{' '}
                {loading ? 'Checking Google sign-in…' : 'Continue with Google'}
              </button>
              {googleConfigured === false && !authError && (
                <div className="auth-error" role="status">
                  <AlertCircle size={17} />
                  <span>
                    Google OAuth is not enabled in the Supabase dashboard yet. Enable{' '}
                    <b>Authentication → Providers → Google</b> and add{' '}
                    <code>{window.location.origin}</code> to Redirect URLs.
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="setup-warning">
              <ShieldCheck size={17} />
              <span>
                Supabase environment variables (<code>VITE_SUPABASE_URL</code> and{' '}
                <code>VITE_SUPABASE_ANON_KEY</code>) are not configured in <code>.env.local</code>.
              </span>
            </div>
          )}

          {devSandboxAllowed && (
            <div className="demo-options">
              <b>Development-only UI sandbox (in-memory only)</b>
              <button onClick={() => enterDevSandbox('customer')}>
                Preview as customer (dev only) <ArrowRight size={14} />
              </button>
              <button onClick={() => enterDevSandbox('writer')}>
                Preview writer studio (dev only) <PenLine size={14} />
              </button>
            </div>
          )}

          <small className="modal-legal">
            Physical transcription of customer-supplied material only. Payments are not active in
            this release (10% platform commission on completed bookings, not GST).
          </small>
        </Modal>
      )}

      {modal === 'studio' && (
        <Modal close={() => setModal('')} wide>
          <div className="eyebrow">BUILD YOUR WRITER PROFILE</div>
          <h2>Put your work on the page.</h2>
          <p>
            Share your physical transcription services, rates and availability. Each selected
            category is published as a normalized writer service.
          </p>
          <form className="editor-form" onSubmit={saveWriter}>
            <div className="editor-grid">
              <label>
                Your name
                <input
                  required
                  maxLength={80}
                  value={profileDraft.name}
                  onChange={(e) => setProfileDraft({ ...profileDraft, name: e.target.value })}
                />
              </label>
              <label>
                College
                <input
                  value={profileDraft.college}
                  onChange={(e) => setProfileDraft({ ...profileDraft, college: e.target.value })}
                  placeholder="College or university"
                />
              </label>
              <label>
                Department
                <input
                  value={profileDraft.department}
                  onChange={(e) => setProfileDraft({ ...profileDraft, department: e.target.value })}
                  placeholder="e.g. Applied Physics"
                />
              </label>
              <label>
                Subjects you support
                <input
                  value={profileDraft.subjects.join(', ')}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      subjects: e.target.value
                        .split(',')
                        .map((x) => x.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="Physics, Chemistry, ..."
                />
              </label>
              <label className="span-2">
                A short introduction
                <textarea
                  value={profileDraft.bio}
                  maxLength={2000}
                  onChange={(e) => setProfileDraft({ ...profileDraft, bio: e.target.value })}
                  placeholder="Tell students about your handwriting style and how you transcribe supplied material."
                />
              </label>
              <div className="span-2">
                <div className="field-label">Transcription services you offer</div>
                <div className="check-grid">
                  {categoryNames.map((c) => (
                    <label key={c}>
                      <input
                        type="checkbox"
                        checked={profileDraft.categories.includes(c)}
                        onChange={(e) =>
                          setProfileDraft({
                            ...profileDraft,
                            categories: e.target.checked
                              ? [...profileDraft.categories, c]
                              : profileDraft.categories.filter((x) => x !== c),
                          })
                        }
                      />
                      {c}
                    </label>
                  ))}
                </div>
              </div>
              <label>
                Starting price (₹)
                <input
                  required={profileDraft.categories.length > 0 || profileDraft.isPublished}
                  type="number"
                  min="1"
                  max="1000000"
                  step="1"
                  value={profileDraft.price || ''}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, price: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                Pricing model
                <select
                  value={profileDraft.pricing}
                  onChange={(e) =>
                    setProfileDraft({
                      ...profileDraft,
                      pricing: e.target.value as PricingModel,
                    })
                  }
                >
                  {(['Per page', 'Per experiment', 'Per record', 'Custom quotation'] as const).map(
                    (c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ),
                  )}
                </select>
              </label>
              <label className="span-2">
                Service description (optional)
                <input
                  value={profileDraft.serviceDescription}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, serviceDescription: e.target.value })
                  }
                  placeholder="e.g. Clean ruled/unruled transcription from your PDF or draft notes"
                />
              </label>
              <label>
                Typical completion time
                <input
                  value={profileDraft.turnaround}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, turnaround: e.target.value })
                  }
                  placeholder="e.g. 3–5 days"
                />
              </label>
              <label>
                Location / delivery note
                <input
                  maxLength={120}
                  value={profileDraft.location}
                  onChange={(e) => setProfileDraft({ ...profileDraft, location: e.target.value })}
                  placeholder="Optional · e.g. Chennai, campus handoff"
                />
              </label>
              <label className="available-check">
                <input
                  type="checkbox"
                  checked={profileDraft.available}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, available: e.target.checked })
                  }
                />{' '}
                Available for new inquiries
              </label>
              <label className="available-check">
                <input
                  type="checkbox"
                  checked={profileDraft.isPublished}
                  onChange={(e) =>
                    setProfileDraft({ ...profileDraft, isPublished: e.target.checked })
                  }
                />{' '}
                Publish profile in public directory
              </label>
            </div>
            <div className="setup-warning">
              <ImagePlus size={17} />
              <span>
                Upload genuine photographs of your own handwriting in <b>My studio</b>. Physical
                transcription of customer-supplied material only — no completing assessed work or
                fabricating lab results.
              </span>
            </div>
            <div className="modal-actions">
              <button type="button" className="paper-button" onClick={() => setModal('')}>
                Cancel
              </button>
              <button className="blue-button" disabled={loading}>
                {loading ? 'Saving…' : 'Save writer profile'} <Check size={15} />
              </button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'writer' && writerDetail && (
        <Modal close={() => setModal('')} wide>
          <div className="profile-modal">
            <div className="profile-topline">
              <span className="eyebrow">WRITER PORTFOLIO</span>
              {writerDetail.uid !== uid && (
                <button
                  className="save-button"
                  onClick={() => handleToggleFavorite(writerDetail.uid)}
                >
                  <Heart
                    size={16}
                    fill={favs.includes(writerDetail.uid) ? 'currentColor' : 'none'}
                  />
                  {favs.includes(writerDetail.uid) ? 'Saved' : 'Save writer'}
                </button>
              )}
            </div>
            <div className="profile-modal-layout">
              <section>
                <div className="gallery-main">
                  {writerDetail.samples?.length ? (
                    <>
                      <img
                        src={
                          writerDetail.samples[
                            Math.min(gallery, writerDetail.samples.length - 1)
                          ]?.url
                        }
                        alt={`Handwriting sample ${
                          Math.min(gallery, writerDetail.samples.length - 1) + 1
                        } by ${writerDetail.name}`}
                        onClick={() => {
                          setGalleryOrigin('writer');
                          setModal('gallery');
                        }}
                      />
                      {writerDetail.samples.length > 1 && (
                        <>
                          <button
                            className="gallery-prev"
                            aria-label="Previous handwriting sample"
                            onClick={() =>
                              setGallery(
                                (gallery + writerDetail.samples.length - 1) %
                                  writerDetail.samples.length,
                              )
                            }
                          >
                            <ChevronLeft />
                          </button>
                          <button
                            className="gallery-next"
                            aria-label="Next handwriting sample"
                            onClick={() => setGallery((gallery + 1) % writerDetail.samples.length)}
                          >
                            <ChevronRight />
                          </button>
                          <span className="gallery-position">
                            {Math.min(gallery, writerDetail.samples.length - 1) + 1} /{' '}
                            {writerDetail.samples.length}
                          </span>
                        </>
                      )}
                    </>
                  ) : (
                    <div className="no-sample profile-empty">
                      <ImageIcon />
                      <b>No handwriting samples shared yet</b>
                      <span>Ask the writer to upload a portfolio photograph before booking.</span>
                    </div>
                  )}
                </div>
                {writerDetail.samples?.length > 1 && (
                  <div className="gallery-thumbs">
                    {writerDetail.samples.map((s, i) => (
                      <button
                        className={gallery === i ? 'thumb-active' : ''}
                        onClick={() => setGallery(i)}
                        key={s.id || s.url}
                      >
                        <img src={s.url} alt={s.caption} />
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <section className="profile-detail">
                <div className="profile-ident">
                  <span className="writer-avatar large">
                    {writerDetail.photo ? (
                      <img src={writerDetail.photo} alt={writerDetail.name} />
                    ) : (
                      writerDetail.name?.[0]
                    )}
                  </span>
                  <div>
                    <h2>{writerDetail.name}</h2>
                    <p>
                      {writerDetail.department || 'Student writer'}
                      {writerDetail.college ? ` · ${writerDetail.college}` : ''}
                    </p>
                  </div>
                </div>
                <div className="profile-rating">
                  {writerDetail.reviews > 0 ? (
                    <>
                      ★ {writerDetail.rating.toFixed(1)}{' '}
                      <span>
                        ({writerDetail.reviews} review{writerDetail.reviews === 1 ? '' : 's'} ·{' '}
                        {writerDetail.completed} completed)
                      </span>
                    </>
                  ) : (
                    <span>
                      New writer · no reviews yet
                      {writerDetail.completed > 0 ? ` · ${writerDetail.completed} completed` : ''}
                    </span>
                  )}
                </div>
                <p className="profile-bio">
                  {writerDetail.bio || 'This writer has not added an introduction yet.'}
                </p>
                <div className="profile-facts">
                  <span>
                    <Clock size={14} /> Usually {writerDetail.turnaround || '3–5 days'}
                  </span>
                  <span>
                    <MapPin size={14} />
                    {writerDetail.location || 'Remote / discuss delivery'}
                  </span>
                  <span className={`availability ${writerDetail.available ? '' : 'away'}`}>
                    <i />
                    {writerDetail.available ? 'Available' : 'Taking a break'}
                  </span>
                </div>
                <div className="profile-services">
                  <b>Transcription services &amp; subjects</b>
                  <div>
                    {(writerDetail.categories || []).map((c) => (
                      <span key={c}>{c}</span>
                    ))}
                    {(writerDetail.subjects || []).map((c) => (
                      <span key={c}>{c}</span>
                    ))}
                  </div>
                </div>
                <div className="profile-price">
                  <span>Listed starting price</span>
                  <b>
                    ₹{writerDetail.price || '—'}{' '}
                    <small>/ {writerDetail.pricing?.replace('Per ', '').toLowerCase()}</small>
                  </b>
                  <em>Final price and scope must both be agreed privately before confirmation.</em>
                </div>
                {writerDetail.uid === uid ? (
                  <button className="outline-button full" onClick={openStudioModal}>
                    Edit your writer studio <PenLine size={15} />
                  </button>
                ) : (
                  <button
                    className="blue-button full"
                    disabled={!writerDetail.available || !writerDetail.services.length}
                    onClick={() => beginBooking(writerDetail)}
                  >
                    Book / start a conversation <MessageCircle size={16} />
                  </button>
                )}
                <small className="fine-print">
                  Physical transcription of customer-supplied material only. Booking stays
                  Negotiating until both parties accept price and current requirements.
                </small>

                {writerReviews.length > 0 && (
                  <div className="public-reviews">
                    <b>Notes from past customers</b>
                    {writerReviews.map((r) => (
                      <article key={r.id}>
                        <span>★ {r.rating} / 5</span>
                        <p>{r.body}</p>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </Modal>
      )}

      {modal === 'book' && writerDetail && (
        <Modal close={() => setModal('')}>
          <div className="eyebrow">START A CONVERSATION</div>
          <h2>Tell {writerDetail.name.split(' ')[0]} what you need transcribed.</h2>
          <p>
            Listed snapshot:{' '}
            <b>
              ₹{inquiryPreviewRupees ?? writerDetail.price} (₹
              {selectedBookService?.priceRupees ?? writerDetail.price} /{' '}
              {(selectedBookService?.pricingLabel ?? writerDetail.pricing)
                .replace('Per ', '')
                .toLowerCase()}
              )
            </b>
            . Kept separate from any negotiated price.
          </p>
          {existingOpenBookingForWriter && (
            <div className="setup-warning">
              <MessageCircle size={17} />
              <span>
                You already have an active <b>{existingOpenBookingForWriter.status}</b> booking with{' '}
                {writerDetail.name} ({existingOpenBookingForWriter.subject || existingOpenBookingForWriter.category}).{' '}
                <button
                  type="button"
                  className="inline-link"
                  onClick={() => {
                    setActiveBookingId(existingOpenBookingForWriter.id);
                    setModal('');
                    setTab('Messages');
                  }}
                >
                  Open existing conversation <ArrowRight size={12} />
                </button>
              </span>
            </div>
          )}
          <form className="editor-form" onSubmit={createBooking}>
            <label>
              Transcription service
              <select
                name="serviceId"
                required
                value={selectedBookService?.id || ''}
                onChange={(e) => setSelectedServiceId(e.target.value)}
              >
                {writerDetail.services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.categoryName} — ₹{s.priceRupees} ({s.pricingLabel.toLowerCase()})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Subject / course
              <input
                name="subject"
                required
                maxLength={200}
                placeholder="e.g. Organic Chemistry practical record"
              />
            </label>
            <div className="editor-grid">
              <label>
                Pages / experiments
                <input
                  name="quantity"
                  type="number"
                  min="1"
                  max="10000"
                  step="1"
                  value={inquiryQuantity}
                  onChange={(e) => setInquiryQuantity(e.target.value)}
                  required
                />
              </label>
              <label>
                Deadline
                <input
                  name="deadline"
                  type="date"
                  min={formatLocalDateInputValue()}
                  required
                />
              </label>
            </div>
            <label>
              Source material &amp; transcription requirements
              <textarea
                name="requirementsText"
                required
                minLength={10}
                maxLength={8000}
                placeholder="Describe the customer-supplied source material, page count, paper/notebook format and diagrams to transcribe."
              />
            </label>
            <label>
              Additional instructions / handoff notes (optional)
              <input
                name="instructions"
                maxLength={4000}
                placeholder="e.g. Black gel pen headings, campus handoff location"
              />
            </label>
            <div className="setup-warning">
              <IndianRupee size={17} />
              <span>
                Physical transcription only: you supply the complete source material. This inquiry
                opens as <b>Negotiating</b> and confirms only after an offer is accepted AND both
                parties accept the same requirements version.
              </span>
            </div>
            <button className="blue-button full" disabled={loading}>
              {loading ? 'Sending inquiry…' : 'Send booking inquiry'} <ArrowRight size={15} />
            </button>
          </form>
        </Modal>
      )}

      {modal === 'gallery' && writerDetail && (
        <div
          className="lightbox"
          onClick={() => setModal(galleryOrigin === 'studio' ? '' : 'writer')}
        >
          <button
            className="lightbox-close"
            aria-label="Close handwriting preview"
            onClick={(e) => {
              e.stopPropagation();
              setModal(galleryOrigin === 'studio' ? '' : 'writer');
            }}
          >
            <X />
          </button>
          {writerDetail.samples?.length > 0 && (
            <img
              src={
                writerDetail.samples[Math.min(gallery, writerDetail.samples.length - 1)]?.url
              }
              alt={
                writerDetail.samples[Math.min(gallery, writerDetail.samples.length - 1)]?.caption ||
                'Handwriting sample'
              }
              onClick={(e) => e.stopPropagation()}
            />
          )}
          {writerDetail.samples?.length > 1 && (
            <>
              <button
                className="lightbox-prev"
                aria-label="Previous sample"
                onClick={(e) => {
                  e.stopPropagation();
                  setGallery(
                    (gallery + writerDetail.samples.length - 1) % writerDetail.samples.length,
                  );
                }}
              >
                <ChevronLeft />
              </button>
              <button
                className="lightbox-next"
                aria-label="Next sample"
                onClick={(e) => {
                  e.stopPropagation();
                  setGallery((gallery + 1) % writerDetail.samples.length);
                }}
              >
                <ChevronRight />
              </button>
            </>
          )}
        </div>
      )}

      {modal === 'notifications' && user && (
        <Modal close={() => setModal('')}>
          <div className="eyebrow">ACTIVITY &amp; ALERTS</div>
          <h2>Notifications</h2>
          <p>Updates on your transcription inquiries, offers and account activity.</p>
          {notifications.length > 0 ? (
            <>
              {unreadNotificationsCount > 0 && (
                <div className="notif-toolbar">
                  <span>{unreadNotificationsCount} unread</span>
                  <button
                    type="button"
                    className="inline-link"
                    onClick={() => void handleMarkAllNotificationsRead()}
                  >
                    Mark all read <Check size={13} />
                  </button>
                </div>
              )}
              <div className="notif-list">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`notif-item ${n.readAt ? 'read' : 'unread'}`}
                  >
                    <div>
                      <b>{n.title}</b>
                      {n.body && <p>{n.body}</p>}
                      <small>{n.timeLabel}</small>
                    </div>
                    <div className="notif-item-actions">
                      {n.bookingId && bookings.some((b) => b.id === n.bookingId) && (
                        <button
                          type="button"
                          className="inline-link"
                          onClick={() => {
                            void handleMarkNotificationRead(n);
                            setActiveBookingId(n.bookingId!);
                            setModal('');
                            setTab('Messages');
                          }}
                        >
                          Open <ArrowRight size={12} />
                        </button>
                      )}
                      {!n.readAt && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => void handleMarkNotificationRead(n)}
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="empty-inline">
              You’re all caught up. Updates to your bookings and studio will appear here.
            </div>
          )}
        </Modal>
      )}

      {modal === 'account' && user && (
        <Modal close={() => setModal('')}>
          <div className="eyebrow">YOUR ACCOUNT</div>
          <h2>{userDisplayName}</h2>
          <p>
            {user.email} · One account can book writers and run a writer studio.
          </p>
          <form className="editor-form" onSubmit={handleSaveAccountProfile}>
            <label>
              Display name
              <input
                required
                maxLength={120}
                value={accountNameDraft}
                onChange={(e) => setAccountNameDraft(e.target.value)}
              />
            </label>
            <label>
              Avatar image URL (optional)
              <input
                value={accountAvatarDraft}
                onChange={(e) => setAccountAvatarDraft(e.target.value)}
                placeholder="https://..."
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="paper-button"
                onClick={handleSignOut}
              >
                <LogOut size={15} /> Sign out
              </button>
              <button className="blue-button" disabled={loading}>
                {loading ? 'Saving…' : 'Save profile'} <Check size={15} />
              </button>
            </div>
          </form>
        </Modal>
      )}

      {toast && (
        <div className="toast">
          <CheckCircle2 size={17} />
          {toast}
          <button onClick={() => setToast('')}>
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

function WriterCard({
  w,
  i,
  favs,
  onToggleFav,
  openWriter,
}: {
  w: Writer;
  i: number;
  favs: string[];
  onToggleFav: (writerUid: string) => void;
  openWriter: (w: Writer) => void;
}) {
  return (
    <article className={`writer-card card-${i % 3}`}>
      <div className="sample-frame" onClick={() => openWriter(w)}>
        {w.samples?.length ? (
          <>
            <img src={w.samples[0].url} alt={`${w.name}'s handwriting sample`} />
            <span className="sample-count">
              <ImageIcon size={13} />
              {w.samples.length} sample{w.samples.length === 1 ? '' : 's'}
            </span>
            <button className="zoom-corner" aria-label="View handwriting">
              <ZoomIn size={15} />
            </button>
          </>
        ) : (
          <div className="no-sample">
            <div className="empty-paper">
              <ImagePlus size={24} />
              <span>
                Portfolio awaiting
                <br />
                first sample
              </span>
            </div>
            <span>Writer hasn't uploaded handwriting yet</span>
          </div>
        )}
      </div>
      <button className="favorite" onClick={() => onToggleFav(w.uid)} aria-label="Save writer">
        <Heart size={17} fill={favs.includes(w.uid) ? 'currentColor' : 'none'} />
      </button>
      <div className="writer-copy">
        <div className="writer-heading">
          <span className="writer-avatar">
            {w.photo ? <img src={w.photo} alt={w.name} /> : w.name?.[0]}
          </span>
          <div>
            <h3>{w.name}</h3>
            <p>
              {w.department || 'Student writer'}
              {w.college ? ` · ${w.college}` : ''}
            </p>
          </div>
          <span className={`availability ${w.available ? '' : 'away'}`}>
            <i />
            {w.available ? 'Available' : 'Away'}
          </span>
        </div>
        <div className="writer-tags">
          {(w.categories || []).slice(0, 2).map((c) => (
            <span key={c}>{c}</span>
          ))}
        </div>
        <div className="writer-bottom">
          <div className="price-start">
            <small>STARTS AT</small>
            <b>
              ₹{w.price || '—'}
              <span> / {w.pricing?.replace('Per ', '').toLowerCase() || 'page'}</span>
            </b>
          </div>
          {w.reviews > 0 && (
            <span className="rating">
              <Star size={13} fill="currentColor" />
              {w.rating.toFixed(1)} <small>({w.reviews})</small>
            </span>
          )}
          <button className="view-profile" onClick={() => openWriter(w)}>
            View profile <ArrowUpRight size={14} />
          </button>
        </div>
      </div>
    </article>
  );
}

function BookingRow({ b, onClick }: { b: Booking; onClick: () => void }) {
  return (
    <button className="booking-row" onClick={onClick}>
      <span className="booking-icon">
        <BookOpen size={17} />
      </span>
      <span className="booking-main">
        <b>{b.category}</b>
        <small>
          {b.subject} · {b.writerName} · {b.quantity} units
        </small>
      </span>
      <span className={`booking-status ${b.status.toLowerCase().replace(/ /g, '-')}`}>
        {b.status}
      </span>
      <span className="booking-price">
        ₹{b.agreedPriceRupees !== null ? b.agreedPriceRupees : b.listedPriceRupees}
      </span>
      <ArrowRight size={15} />
    </button>
  );
}

function Chat({
  booking: b,
  uid,
  busy,
  sendMessage,
  proposePrice,
  acceptOffer,
  acceptScope,
  updateRequirements,
  transitionStatus,
  reviewSubmit,
  sendAttachment,
  downloadAttachment,
}: {
  booking: Booking;
  uid: string;
  busy: boolean;
  sendMessage: (e: React.FormEvent<HTMLFormElement>, b: Booking) => void;
  proposePrice: (amountRupees: number, b: Booking) => Promise<boolean>;
  acceptOffer: (b: Booking, offerId: string) => Promise<void>;
  acceptScope: (b: Booking) => Promise<void>;
  updateRequirements: (
    b: Booking,
    requirementsText: string,
    instructions: string,
    deadline: string,
  ) => Promise<boolean>;
  transitionStatus: (b: Booking, nextStatus: BookingStatusLabel) => Promise<void>;
  reviewSubmit: (e: React.FormEvent<HTMLFormElement>, b: Booking) => void;
  sendAttachment: (file: File, b: Booking) => void;
  downloadAttachment: (storagePath: string) => void;
}) {
  const isCustomer = b.customerUid === uid;
  const isWriter = b.writerUid === uid;
  const other = isCustomer ? b.writerName : b.customerName;

  const [showOfferForm, setShowOfferForm] = useState(false);
  const [editingScope, setEditingScope] = useState(false);
  const [reqDraft, setReqDraft] = useState(b.requirementsText);
  const [instDraft, setInstDraft] = useState(b.instructions);
  const [deadlineDraft, setDeadlineDraft] = useState(b.deadline);

  useEffect(() => {
    setReqDraft(b.requirementsText);
    setInstDraft(b.instructions);
    setDeadlineDraft(b.deadline);
  }, [b.id, b.requirementsVersion, b.requirementsText, b.instructions, b.deadline]);

  const negotiationSnap = toNegotiationSnapshot(b);
  const confirmationEval = evaluateBookingConfirmation(negotiationSnap);

  const viewerAcceptedCurrentScope = isCustomer
    ? confirmationEval.customerAcceptedCurrentScope
    : isWriter
      ? confirmationEval.writerAcceptedCurrentScope
      : false;

  const offerById = useMemo(
    () => new Map(b.offers.map((o) => [o.id, o])),
    [b.offers],
  );

  const activePendingOffer = useMemo(
    () =>
      [...b.offers]
        .reverse()
        .find(
          (o) => o.status === 'pending' && o.requirementsVersion === b.requirementsVersion,
        ) ?? null,
    [b.offers, b.requirementsVersion],
  );

  const allowedTransitions = getAllowedStatusTransitions(b.statusDb, isCustomer, isWriter);

  return (
    <section className="chat-panel">
      <header>
        <div className="writer-avatar">{other?.[0] || 'W'}</div>
        <div>
          <b>{other}</b>
          <small>
            {b.category} · {b.subject} · {b.status}
          </small>
        </div>
        <div className="price-pair">
          <span className="chat-amount">
            {b.agreedPriceRupees !== null
              ? `Agreed ₹${b.agreedPriceRupees}`
              : `Listed ₹${b.listedPriceRupees}`}
          </span>
          <small>
            Original listed snapshot: ₹{b.listedPriceRupees}
            {b.agreedPriceRupees !== null ? ' · Price agreed' : ' · Price negotiating'}
          </small>
        </div>
      </header>

      <div className="booking-summary">
        <span>{b.quantity} pages / experiments</span>
        <span>Due {b.deadline || 'To discuss'}</span>
        <span className={`booking-status ${b.status.toLowerCase().replace(/ /g, '-')}`}>
          {b.status}
        </span>
      </div>

      <div className="scope-panel">
        <div className="scope-head">
          <b>Transcription scope &amp; confirmation</b>
          <span className="scope-version">Requirements v{b.requirementsVersion}</span>
        </div>

        <div className="scope-body">
          {b.requirementsText || 'No detailed requirements entered yet.'}
          {b.instructions && <small>Instructions: {b.instructions}</small>}
        </div>

        <div className="scope-checks">
          <div className={`scope-check ${confirmationEval.hasAgreedPrice ? 'done' : ''}`}>
            {confirmationEval.hasAgreedPrice ? <Check size={13} /> : <IndianRupee size={13} />}
            <span>
              {confirmationEval.hasAgreedPrice
                ? `Agreed price: ₹${b.agreedPriceRupees}`
                : activePendingOffer
                  ? `Pending offer: ₹${activePendingOffer.amountRupees}`
                  : 'Price proposal not yet accepted'}
            </span>
          </div>
          <div
            className={`scope-check ${confirmationEval.customerAcceptedCurrentScope ? 'done' : ''}`}
          >
            <Check size={13} />
            <span>
              {confirmationEval.customerAcceptedCurrentScope
                ? `Customer accepted v${b.requirementsVersion}`
                : `Customer approval pending (v${b.requirementsVersion})`}
            </span>
          </div>
          <div
            className={`scope-check ${confirmationEval.writerAcceptedCurrentScope ? 'done' : ''}`}
          >
            <Check size={13} />
            <span>
              {confirmationEval.writerAcceptedCurrentScope
                ? `Writer accepted v${b.requirementsVersion}`
                : `Writer approval pending (v${b.requirementsVersion})`}
            </span>
          </div>
        </div>

        {b.statusDb === 'negotiating' && (
          <div className="scope-actions">
            {!viewerAcceptedCurrentScope && (
              <button
                type="button"
                className="blue-button small-btn"
                disabled={busy}
                onClick={() => void acceptScope(b)}
              >
                <Check size={13} /> Accept requirements (v{b.requirementsVersion})
              </button>
            )}
            {activePendingOffer &&
              canAcceptOffer(toOfferSnapshot(activePendingOffer), negotiationSnap, uid) && (
                <button
                  type="button"
                  className="outline-button small-btn"
                  disabled={busy}
                  onClick={() => void acceptOffer(b, activePendingOffer.id)}
                >
                  <IndianRupee size={13} /> Accept offer ₹{activePendingOffer.amountRupees}
                </button>
              )}
            <button
              type="button"
              className="paper-button small-btn"
              disabled={busy}
              onClick={() => setEditingScope(!editingScope)}
            >
              <Edit3 size={13} /> {editingScope ? 'Cancel scope edit' : 'Update requirements'}
            </button>
          </div>
        )}

        {b.statusDb === 'negotiating' && editingScope && (
          <form
            className="scope-edit-form"
            onSubmit={(e) => {
              e.preventDefault();
              void updateRequirements(b, reqDraft, instDraft, deadlineDraft).then((ok) => {
                if (ok) setEditingScope(false);
              });
            }}
          >
            <label>
              Updated transcription requirements (creates v{b.requirementsVersion + 1})
              <textarea
                required
                minLength={5}
                maxLength={8000}
                value={reqDraft}
                onChange={(e) => setReqDraft(e.target.value)}
              />
            </label>
            <div className="editor-grid">
              <label>
                Instructions
                <input
                  maxLength={4000}
                  value={instDraft}
                  onChange={(e) => setInstDraft(e.target.value)}
                />
              </label>
              <label>
                Deadline
                <input
                  type="date"
                  min={
                    b.deadline && b.deadline < formatLocalDateInputValue()
                      ? b.deadline
                      : formatLocalDateInputValue()
                  }
                  value={deadlineDraft}
                  onChange={(e) => setDeadlineDraft(e.target.value)}
                />
              </label>
            </div>
            <small className="modal-legal">
              Updating requirements increments the version, clears both scope approvals, clears any
              previously agreed price, and supersedes pending offers.
            </small>
            <div className="scope-actions">
              <button className="blue-button small-btn" disabled={busy}>
                Save requirements v{b.requirementsVersion + 1} <ArrowRight size={13} />
              </button>
            </div>
          </form>
        )}
      </div>

      {b.attachments.length > 0 && (
        <div className="attachments-bar">
          <b>Shared files:</b>
          {b.attachments.map((att) => (
            <button
              key={att.id}
              type="button"
              className="shared-file-btn"
              onClick={() => downloadAttachment(att.storagePath)}
            >
              <FileText size={12} /> {att.fileName} <ArrowUpRight size={11} />
            </button>
          ))}
        </div>
      )}

      <div className="chat-log">
        {(b.messages || []).map((m) => {
          if (m.type === 'system') {
            return (
              <div className="system-message" key={m.id}>
                {m.text}
                {m.amountRupees !== undefined ? ` (₹${m.amountRupees})` : ''}
              </div>
            );
          }

          const linkedOffer = m.offerId ? offerById.get(m.offerId) : undefined;
          const canViewerAcceptThisOffer =
            linkedOffer &&
            canAcceptOffer(toOfferSnapshot(linkedOffer), negotiationSnap, uid);

          return (
            <div className={`chat-message ${m.by === uid ? 'own' : ''}`} key={m.id}>
              <small>
                {m.senderName || 'Participant'} · {m.time}
              </small>
              {m.type === 'offer' ? (
                <div className="proposal-card">
                  <div className="proposal-label">
                    <IndianRupee size={14} /> PRICE PROPOSAL
                    {linkedOffer && (
                      <span className={`offer-status-pill ${linkedOffer.status}`}>
                        {linkedOffer.status}
                      </span>
                    )}
                  </div>
                  <b>₹{linkedOffer?.amountRupees ?? m.amountRupees ?? '—'}</b>
                  <span>
                    {m.by === uid ? 'Your offer' : 'Counterparty offer'}
                    {linkedOffer ? ` · Scope v${linkedOffer.requirementsVersion}` : ''}
                  </span>
                  {canViewerAcceptThisOffer && linkedOffer && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void acceptOffer(b, linkedOffer.id)}
                    >
                      Accept this price <Check size={13} />
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <p>{m.text}</p>
                  {m.attachmentPath && (
                    <button
                      type="button"
                      className="shared-file-btn"
                      onClick={() => downloadAttachment(m.attachmentPath!)}
                    >
                      <FileText size={13} />
                      {m.attachmentName || 'Download private file'} <ArrowUpRight size={12} />
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}

        {b.statusDb === 'negotiating' && (
          <div className="system-message">
            Booking stays Negotiating until a price offer is accepted AND both customer and writer
            accept requirements v{b.requirementsVersion}.
          </div>
        )}
      </div>

      <div className="chat-commands">
        {b.statusDb === 'negotiating' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setShowOfferForm(!showOfferForm)}
          >
            <IndianRupee size={14} /> {showOfferForm ? 'Cancel price proposal' : 'Propose a price'}
          </button>
        )}
        {b.statusDb !== 'cancelled' && (
          <label className={busy ? 'disabled-control' : ''}>
            <Paperclip size={14} /> Attach source file
            <input
              type="file"
              disabled={busy}
              accept="image/jpeg,image/png,image/webp,application/pdf,.docx,.pptx,.txt"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                if (file) {
                  sendAttachment(file, b);
                  e.currentTarget.value = '';
                }
              }}
            />
          </label>
        )}

        {allowedTransitions.includes('In progress') && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void transitionStatus(b, 'In progress')}
          >
            {b.statusDb === 'revision_requested' ? 'Resume revision' : 'Start work'}{' '}
            <ArrowRight size={13} />
          </button>
        )}
        {allowedTransitions.includes('Submitted') && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void transitionStatus(b, 'Submitted')}
          >
            Mark submitted <Check size={13} />
          </button>
        )}
        {allowedTransitions.includes('Completed') && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void transitionStatus(b, 'Completed')}
          >
            Mark completed <Check size={13} />
          </button>
        )}
        {allowedTransitions.includes('Revision requested') && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void transitionStatus(b, 'Revision requested')}
          >
            Request revision
          </button>
        )}
        {allowedTransitions.includes('Cancelled') && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void transitionStatus(b, 'Cancelled')}
          >
            Cancel booking
          </button>
        )}
      </div>

      {b.statusDb === 'negotiating' && showOfferForm && (
        <form
          className="proposal-form"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const amount = Number(fd.get('amount'));
            if (amount >= 1) {
              void proposePrice(amount, b).then((ok) => {
                if (ok) setShowOfferForm(false);
              });
            }
          }}
        >
          <span>Suggest a whole-rupee price (₹)</span>
          <input
            name="amount"
            type="number"
            required
            min="1"
            max="1000000"
            step="1"
            defaultValue={b.agreedPriceRupees ?? b.listedPriceRupees}
          />
          <button className="blue-button" disabled={busy}>
            Send proposal <ArrowRight size={14} />
          </button>
        </form>
      )}

      <form className="chat-compose" onSubmit={(e) => sendMessage(e, b)}>
        <input
          name="text"
          maxLength={4000}
          disabled={b.statusDb === 'cancelled' || busy}
          placeholder={
            b.statusDb === 'cancelled'
              ? 'This booking has been cancelled.'
              : 'Talk through the transcription details...'
          }
        />
        <button aria-label="Send message" disabled={b.statusDb === 'cancelled' || busy}>
          <Send size={16} />
        </button>
      </form>

      {b.statusDb === 'completed' && b.existingReview && (
        <div className="review-form">
          <b>{isCustomer ? 'Your submitted review' : 'Customer review'}</b>
          <p style={{ margin: 0, fontSize: '10px', color: '#53645e' }}>
            ★ {b.existingReview.rating} / 5 — {b.existingReview.body}
          </p>
        </div>
      )}

      {b.statusDb === 'completed' && isCustomer && !b.existingReview && (
        <form className="review-form" onSubmit={(e) => reviewSubmit(e, b)}>
          <b>Leave a note for this writer</b>
          <div>
            <select name="rating" defaultValue="5" disabled={busy}>
              <option value="5">★★★★★ · Loved working together</option>
              <option value="4">★★★★ · Great experience</option>
              <option value="3">★★★ · Good experience</option>
              <option value="2">★★ · Could be better</option>
              <option value="1">★ · Not a good fit</option>
            </select>
            <input
              name="review"
              required
              maxLength={1000}
              disabled={busy}
              placeholder="Share a helpful, honest review"
            />
            <button className="blue-button" disabled={busy}>
              Post review
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

function Modal({
  children,
  close,
  wide = false,
}: {
  children: React.ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [close]);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={close}>
      <section
        className={`modal-card ${wide ? 'wide' : ''}`}
        onClick={(e) => e.stopPropagation()}
      >
        <button className="modal-x" aria-label="Close modal" onClick={close}>
          <X size={18} />
        </button>
        {children}
      </section>
    </div>
  );
}

function Footer({
  onStudio,
  onBookings,
  onMessages,
  onSaved,
}: {
  onStudio: () => void;
  onBookings: () => void;
  onMessages: () => void;
  onSaved: () => void;
}) {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div>
          <button className="wordmark footer-brand">
            <span className="brand-icon">
              <PenLine size={17} />
            </span>
            <span>
              wordkind<span className="brand-dot">.</span>
              <small>THE HANDWRITING MARKETPLACE</small>
            </span>
          </button>
          <p>Physical transcription of customer-supplied material, page by page.</p>
        </div>
        <div>
          <b>Explore</b>
          <a href="#writers">Find a writer</a>
          <a href="#services">Services</a>
          <a href="#how">How it works</a>
        </div>
        <div>
          <b>Your studio</b>
          <button onClick={onStudio}>Become a writer</button>
          <button onClick={onBookings}>Bookings</button>
          <button onClick={onMessages}>Messages</button>
          <button onClick={onSaved}>Saved writers</button>
        </div>
        <div>
          <b>Good to know</b>
          <a href="#faq">Questions</a>
          <a href="#faq">Trust &amp; safety</a>
          <a href="#faq">Academic integrity</a>
        </div>
      </div>
      <div className="footer-end">
        <span>© 2026 Wordkind · Physical handwriting transcription marketplace.</span>
        <span>10% platform commission on completed bookings · Not GST · Payments disabled</span>
      </div>
    </footer>
  );
}

export default App;
