import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  calculateAgencyCommissionRate,
  formatMinutesToHours,
  getPeriodLabel,
  getTodayDateKey,
  getWeekRemainingLabel,
  HOST_DAILY_LIVE_TARGET_MINUTES,
  isWeekExpired,
  maskCnic,
  WEEK_DURATION_MS,
} from '../lib/agency';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import type {
  AgencyApplicationDoc,
  AgencyCommissionReportDoc,
  AgencyDoc,
  AgencyMemberDoc,
  ProfileDoc,
} from '../lib/types';
import { Avatar } from './Avatar';

type AgencySubTab = 'owner' | 'join';

export function AgencyCenterView({
  forcedMode,
}: {
  forcedMode?: 'owner' | 'join';
}) {
  const { firebaseUser, profileDoc, onlineUids, showToast } = useApp();
  const [subTab, setSubTab] = useState<AgencySubTab>(forcedMode || 'join');
  const [loading, setLoading] = useState(true);

  const [agencies, setAgencies] = useState<AgencyDoc[]>([]);
  const [myOwnedAgency, setMyOwnedAgency] = useState<AgencyDoc | null>(null);
  const [myMemberships, setMyMemberships] = useState<AgencyMemberDoc[]>([]);
  const [agencyMembers, setAgencyMembers] = useState<AgencyMemberDoc[]>([]);
  const [agencyApps, setAgencyApps] = useState<AgencyApplicationDoc[]>([]);
  const [myApps, setMyApps] = useState<AgencyApplicationDoc[]>([]);
  const [commissionReports, setCommissionReports] = useState<AgencyCommissionReportDoc[]>([]);

  // Apply for Agency Form
  const [newAgencyName, setNewAgencyName] = useState('');
  const [newAgencyCountry, setNewAgencyCountry] = useState('Pakistan');
  const [newAgencyDesc, setNewAgencyDesc] = useState('');
  const [newAgencyWeeklyGoal, setNewAgencyWeeklyGoal] = useState(15000000);
  const [newAgencyHostPlan, setNewAgencyHostPlan] = useState(10);
  const [newAgencyCnic, setNewAgencyCnic] = useState('');
  const [newAgencyCnicPhoto, setNewAgencyCnicPhoto] = useState('');
  const [newAgencyOwnerPhoto, setNewAgencyOwnerPhoto] = useState('');
  const [newAgencyExperience, setNewAgencyExperience] = useState('');
  const [uploadingOwnerImg, setUploadingOwnerImg] = useState<'cnic' | 'selfie' | null>(null);
  const [creatingAgency, setCreatingAgency] = useState(false);

  // Add Host by ID (Agency Owner)
  const [addHostIdInput, setAddHostIdInput] = useState('');
  const [addHostAgeInput, setAddHostAgeInput] = useState(21);
  const [addingHost, setAddingHost] = useState(false);

  // Join Agency Application Form
  const [selectedAgencyId, setSelectedAgencyId] = useState('');
  const [applyAge, setApplyAge] = useState(20);
  const [applyCnic, setApplyCnic] = useState('');
  const [applyNote, setApplyNote] = useState('');
  const [applyCnicDocUrl, setApplyCnicDocUrl] = useState('');
  const [uploadingCnicDoc, setUploadingCnicDoc] = useState(false);
  const [submittingApp, setSubmittingApp] = useState(false);

  const loadAgencyData = async () => {
    if (!firebaseUser) return;
    setLoading(true);
    try {
      const [agSnap, myMemSnap, myAppsSnap] = await Promise.all([
        getDocs(query(collection(db, 'agencies'), limit(50))),
        getDocs(
          query(
            collection(db, 'agency_members'),
            where('uid', '==', firebaseUser.uid),
            limit(20)
          )
        ),
        getDocs(
          query(
            collection(db, 'agency_applications'),
            where('applicantUid', '==', firebaseUser.uid),
            limit(20)
          )
        ),
      ]);

      const agList = agSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<AgencyDoc, 'id'>),
      }));
      setAgencies(agList);

      const owned = agList.find((a) => a.ownerId === firebaseUser.uid) || null;
      setMyOwnedAgency(owned);

      const memList = myMemSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AgencyMemberDoc, 'id'>) }))
        .filter((m) => m.status === 'approved');
      setMyMemberships(memList);

      if (forcedMode) {
        setSubTab(forcedMode);
      } else if (owned) {
        // Strict rule: Owners manage/view ONLY their own agency application/dashboard
        setSubTab('owner');
      }

      setMyApps(
        myAppsSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AgencyApplicationDoc, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
      );

      if (owned && owned.status === 'active') {
        const [ownedMemSnap, ownedAppsSnap, commSnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'agency_members'),
              where('agencyId', '==', owned.id),
              limit(100)
            )
          ),
          getDocs(
            query(
              collection(db, 'agency_applications'),
              where('agencyId', '==', owned.id),
              limit(100)
            )
          ),
          getDocs(
            query(
              collection(db, 'agency_commissions'),
              where('ownerId', '==', firebaseUser.uid),
              limit(50)
            )
          ),
        ]);
        const members = ownedMemSnap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<AgencyMemberDoc, 'id'>) }))
          .filter((m) => m.status === 'approved');
        setAgencyMembers(members);
        setAgencyApps(
          ownedAppsSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AgencyApplicationDoc, 'id'>) }))
            .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
        );
        setCommissionReports(
          commSnap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<AgencyCommissionReportDoc, 'id'>) }))
            .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
        );

        if (isWeekExpired(owned.weekStartedAtMs)) {
          const now = Date.now();
          await updateDoc(doc(db, 'agencies', owned.id), {
            weeklyLiveMinutes: 0,
            weeklyGiftCoins: 0,
            weekStartedAtMs: now,
            weekEndsAtMs: now + WEEK_DURATION_MS,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      } else {
        setAgencyMembers([]);
        setAgencyApps([]);
        setCommissionReports([]);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'agencies');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAgencyData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser]);

  const ownerStats = useMemo(() => {
    const todayKey = getTodayDateKey();
    const total = agencyMembers.length;
    const online = agencyMembers.filter((m) => onlineUids.has(m.uid) || m.isOnline).length;
    const offline = Math.max(0, total - online);
    const ratePct = calculateAgencyCommissionRate(total);
    const todayTargetMet = agencyMembers.filter(
      (m) => m.todayDateKey === todayKey && m.todayLiveMinutes >= HOST_DAILY_LIVE_TARGET_MINUTES
    ).length;
    const weeklyGiftCoins = agencyMembers.reduce((sum, m) => sum + (m.weeklyGiftCoins || 0), 0);
    const weeklyLiveMinutes = agencyMembers.reduce((sum, m) => sum + (m.weeklyLiveMinutes || 0), 0);
    const pendingApps = agencyApps.filter((a) => a.status === 'pending').length;
    return {
      total,
      online,
      offline,
      ratePct,
      todayTargetMet,
      weeklyGiftCoins,
      weeklyLiveMinutes,
      pendingApps,
    };
  }, [agencyMembers, agencyApps, onlineUids]);

  const syncAgencyCounts = async (agencyId: string) => {
    const memSnap = await getDocs(
      query(
        collection(db, 'agency_members'),
        where('agencyId', '==', agencyId),
        where('status', '==', 'approved'),
        limit(200)
      )
    );
    const approvedCount = memSnap.size;
    const ratePct = calculateAgencyCommissionRate(approvedCount);
    await updateDoc(doc(db, 'agencies', agencyId), {
      approvedHostCount: approvedCount,
      commissionRatePct: ratePct,
      updatedAt: serverTimestamp(),
    });
  };

  const handleUploadAgencyImage = async (file: File, kind: 'cnic' | 'selfie') => {
    if (!firebaseUser) return;
    if (file.size > 4.5 * 1024 * 1024) {
      showToast('Image must be smaller than 4.5 MB.', 'error');
      return;
    }
    setUploadingOwnerImg(kind);
    try {
      const token = await firebaseUser.getIdToken();
      const res = await fetch('/api/media/upload-image', {
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'image/jpeg',
          Authorization: `Bearer ${token}`,
        },
        body: file,
      });
      const data = (await res.json().catch(() => ({}))) as { imageUrl?: string; error?: string };
      if (!res.ok || !data.imageUrl) {
        showToast(data.error || 'Could not upload photo.', 'error');
        return;
      }
      if (kind === 'cnic') setNewAgencyCnicPhoto(data.imageUrl);
      else setNewAgencyOwnerPhoto(data.imageUrl);
      showToast(kind === 'cnic' ? 'CNIC photo uploaded!' : 'Your photo uploaded!', 'success');
    } catch {
      showToast('Upload failed. Please try again.', 'error');
    } finally {
      setUploadingOwnerImg(null);
    }
  };

  const checkUserAlreadyBound = async (uid: string): Promise<string | null> => {
    const [existingMem, existingOwn] = await Promise.all([
      getDocs(
        query(
          collection(db, 'agency_members'),
          where('uid', '==', uid),
          where('status', '==', 'approved'),
          limit(2)
        )
      ),
      getDocs(query(collection(db, 'agencies'), where('ownerId', '==', uid), limit(2))),
    ]);
    if (!existingOwn.empty) return 'This user already owns an agency.';
    if (!existingMem.empty) return 'This user is already an approved host in another agency.';
    return null;
  };

  const handleCreateAgency = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profileDoc || !newAgencyName.trim()) return;
    if (myOwnedAgency) {
      showToast('You can only own one agency per account.', 'error');
      return;
    }
    if (myMemberships.length > 0) {
      showToast('You are already a host in an agency and cannot create another.', 'error');
      return;
    }
    if (newAgencyHostPlan < 10) {
      showToast('An agency application requires at least 10 hosts.', 'error');
      return;
    }
    const cnicCheck = maskCnic(newAgencyCnic);
    if (!cnicCheck.valid) {
      showToast('Enter a valid 13-digit CNIC number (XXXXX-XXXXXXX-X).', 'error');
      return;
    }
    if (!newAgencyCnicPhoto) {
      showToast('Please upload your CNIC photo.', 'error');
      return;
    }
    if (!newAgencyOwnerPhoto) {
      showToast('Please upload your own photo.', 'error');
      return;
    }
    if (newAgencyExperience.trim().length < 10) {
      showToast('Please describe your agency experience (at least 10 characters).', 'error');
      return;
    }
    setCreatingAgency(true);
    try {
      const boundError = await checkUserAlreadyBound(firebaseUser.uid);
      if (boundError) {
        showToast(boundError, 'error');
        return;
      }
      const id = makeSafeId('agn');
      const token = await firebaseUser.getIdToken();
      const cnicRes = await fetch('/api/agency/cnic/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ agencyId: id, cnic: newAgencyCnic }),
      });
      const cnicData = await cnicRes.json().catch(() => ({}));
      if (!cnicRes.ok || !cnicData.ok) {
        showToast(cnicData.error || 'Could not register CNIC securely.', 'error');
        return;
      }
      const now = Date.now();
      await setDoc(doc(db, 'agencies', id), {
        name: newAgencyName.trim().slice(0, 80),
        ownerId: firebaseUser.uid,
        ownerName: profileDoc.fullName,
        ownerUniqueId: profileDoc.uniqueId,
        description: newAgencyDesc.trim().slice(0, 240),
        country: newAgencyCountry.trim().slice(0, 60) || 'Pakistan',
        status: 'pending',
        approvedHostCount: 0,
        commissionRatePct: 0,
        dailyTargetMinutes: HOST_DAILY_LIVE_TARGET_MINUTES,
        weeklyTargetCoins: Math.max(100000, Number(newAgencyWeeklyGoal) || 15000000),
        weeklyLiveMinutes: 0,
        weeklyGiftCoins: 0,
        weekStartedAtMs: now,
        weekEndsAtMs: now + WEEK_DURATION_MS,
        totalCoinsEarnedAllTime: 0,
        totalCommissionPaidCoins: 0,
        hostCountPlan: Math.max(10, Math.floor(newAgencyHostPlan)),
        cnicPhotoUrl: newAgencyCnicPhoto.slice(0, 600),
        ownerPhotoUrl: newAgencyOwnerPhoto.slice(0, 600),
        cnicMasked: cnicData.cnicMasked,
        cnicLast4: cnicData.cnicLast4,
        experienceText: newAgencyExperience.trim().slice(0, 500),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewAgencyName('');
      setNewAgencyDesc('');
      setNewAgencyCnic('');
      setNewAgencyCnicPhoto('');
      setNewAgencyOwnerPhoto('');
      setNewAgencyExperience('');
      showToast('Agency application sent to Admin Panel for approval!', 'success');
      await loadAgencyData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'agencies');
    } finally {
      setCreatingAgency(false);
    }
  };

  const handleReviewApplication = async (app: AgencyApplicationDoc, approve: boolean) => {
    if (!firebaseUser || !myOwnedAgency) return;
    try {
      if (approve) {
        const boundError = await checkUserAlreadyBound(app.applicantUid);
        if (boundError) {
          showToast(`Cannot approve: ${boundError}`, 'error');
          return;
        }
      }
      await updateDoc(doc(db, 'agency_applications', app.id), {
        status: approve ? 'approved' : 'rejected',
        reviewedBy: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      if (approve) {
        const memberId = `${myOwnedAgency.id}_${app.applicantUid}`;
        await setDoc(doc(db, 'agency_members', memberId), {
          agencyId: myOwnedAgency.id,
          agencyName: myOwnedAgency.name,
          uid: app.applicantUid,
          uniqueId: app.applicantUniqueId,
          fullName: app.applicantName,
          photoURL: app.applicantPhoto || '',
          age: app.age,
          status: 'approved',
          cnicMasked: app.cnicMasked,
          cnicLast4: app.cnicLast4,
          cnicStatus: app.cnicStatus || 'pending',
          todayLiveMinutes: 0,
          todayDateKey: getTodayDateKey(),
          weeklyLiveMinutes: 0,
          weeklyGiftCoins: 0,
          totalEarnedCoinsAllTime: 0,
          weekStartedAtMs: myOwnedAgency.weekStartedAtMs || Date.now(),
          isOnline: onlineUids.has(app.applicantUid),
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await syncAgencyCounts(myOwnedAgency.id);
      }
      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        userId: app.applicantUid,
        type: 'official',
        title: approve ? 'Agency Application Approved' : 'Agency Application Update',
        body: approve
          ? `Welcome to ${myOwnedAgency.name}! Daily live target: 3 hours (180 min).`
          : `Your application to join ${myOwnedAgency.name} was not approved.`,
        isRead: false,
        createdAt: serverTimestamp(),
      }).catch(() => {});
      showToast(approve ? `${app.applicantName} added to agency!` : 'Application rejected.', 'success');
      await loadAgencyData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `agency_applications/${app.id}`);
    }
  };

  const handleAddHostById = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !myOwnedAgency || !addHostIdInput.trim()) return;
    if (addHostAgeInput < 18) {
      showToast('Hosts must be 18 years or older.', 'error');
      return;
    }
    setAddingHost(true);
    try {
      const targetKey = addHostIdInput.trim();
      const [byUidSnap, byUniqueSnap] = await Promise.all([
        /^[a-zA-Z0-9_-]{1,128}$/.test(targetKey)
          ? getDoc(doc(db, 'profiles', targetKey)).catch(() => null)
          : Promise.resolve(null),
        getDocs(
          query(
            collection(db, 'profiles'),
            where('showInDiscovery', '==', true),
            where('uniqueId', '==', targetKey.toUpperCase()),
            limit(1)
          )
        ).catch(() => null),
      ]);
      const foundProfile =
        (byUniqueSnap?.docs?.[0]?.data() as ProfileDoc | undefined) ||
        (byUidSnap?.exists() ? (byUidSnap.data() as ProfileDoc) : undefined);
      if (!foundProfile) {
        showToast('No discoverable member found with that User ID.', 'error');
        return;
      }
      const boundError = await checkUserAlreadyBound(foundProfile.uid);
      if (boundError) {
        showToast(boundError, 'error');
        return;
      }
      const memberId = `${myOwnedAgency.id}_${foundProfile.uid}`;
      await setDoc(doc(db, 'agency_members', memberId), {
        agencyId: myOwnedAgency.id,
        agencyName: myOwnedAgency.name,
        uid: foundProfile.uid,
        uniqueId: foundProfile.uniqueId,
        fullName: foundProfile.fullName,
        photoURL: foundProfile.photoURL || '',
        age: Math.max(18, Math.min(99, Math.floor(addHostAgeInput))),
        status: 'approved',
        cnicMasked: 'Pending Submission',
        cnicLast4: '----',
        cnicStatus: 'pending',
        todayLiveMinutes: 0,
        todayDateKey: getTodayDateKey(),
        weeklyLiveMinutes: 0,
        weeklyGiftCoins: 0,
        totalEarnedCoinsAllTime: 0,
        weekStartedAtMs: myOwnedAgency.weekStartedAtMs || Date.now(),
        isOnline: onlineUids.has(foundProfile.uid) || foundProfile.isOnline,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await syncAgencyCounts(myOwnedAgency.id);
      setAddHostIdInput('');
      showToast(`${foundProfile.fullName} added to your agency!`, 'success');
      await loadAgencyData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'agency_members');
    } finally {
      setAddingHost(false);
    }
  };

  const handleRemoveHost = async (member: AgencyMemberDoc) => {
    if (!myOwnedAgency) return;
    try {
      await updateDoc(doc(db, 'agency_members', member.id), {
        status: 'removed',
        updatedAt: serverTimestamp(),
      });
      await syncAgencyCounts(myOwnedAgency.id);
      showToast(`${member.fullName} removed. Earned coins remain untouched.`, 'success');
      await loadAgencyData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `agency_members/${member.id}`);
    }
  };

  const handleManualWeeklyReset = async () => {
    if (!myOwnedAgency) return;
    try {
      const now = Date.now();
      await updateDoc(doc(db, 'agencies', myOwnedAgency.id), {
        weeklyLiveMinutes: 0,
        weeklyGiftCoins: 0,
        weekStartedAtMs: now,
        weekEndsAtMs: now + WEEK_DURATION_MS,
        updatedAt: serverTimestamp(),
      });
      for (const m of agencyMembers) {
        await updateDoc(doc(db, 'agency_members', m.id), {
          weeklyLiveMinutes: 0,
          weeklyGiftCoins: 0,
          weekStartedAtMs: now,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      showToast('Weekly target reset! Earned coins were NOT removed.', 'success');
      await loadAgencyData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `agencies/${myOwnedAgency.id}`);
    }
  };

  const handleGenerateCommissionReport = async () => {
    if (!myOwnedAgency) return;
    const approvedCount = ownerStats.total;
    const ratePct = calculateAgencyCommissionRate(approvedCount);
    const basisCoins = ownerStats.weeklyGiftCoins;
    const commissionCoins = Math.floor((basisCoins * ratePct) / 100);
    const reportId = makeSafeId('acm');
    try {
      await setDoc(doc(db, 'agency_commissions', reportId), {
        agencyId: myOwnedAgency.id,
        agencyName: myOwnedAgency.name,
        ownerId: myOwnedAgency.ownerId,
        periodLabel: getPeriodLabel(
          myOwnedAgency.weekStartedAtMs || Date.now() - WEEK_DURATION_MS,
          myOwnedAgency.weekEndsAtMs || Date.now()
        ),
        approvedHostsCount: approvedCount,
        commissionRatePct: ratePct,
        hostGiftCoinsBasis: basisCoins,
        commissionCoins,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(
        `Commission report created (${ratePct}% = ${commissionCoins.toLocaleString()} coins).`,
        'success'
      );
      await loadAgencyData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'agency_commissions');
    }
  };

  const handleSubmitJoinApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profileDoc) return;
    if (myOwnedAgency) {
      showToast('Agency Owners cannot join another agency.', 'error');
      return;
    }
    if (myMemberships.length > 0) {
      showToast('You can only belong to one agency at a time.', 'error');
      return;
    }
    const targetAgency = agencies.find((a) => a.id === selectedAgencyId);
    if (!targetAgency) {
      showToast('Please select an agency.', 'error');
      return;
    }
    if (applyAge < 18) {
      showToast('Hosts must be 18 years or older to apply.', 'error');
      return;
    }
    const check = maskCnic(applyCnic);
    if (!check.valid) {
      showToast('Enter a valid 13-digit CNIC number (XXXXX-XXXXXXX-X).', 'error');
      return;
    }
    setSubmittingApp(true);
    try {
      const boundError = await checkUserAlreadyBound(firebaseUser.uid);
      if (boundError) {
        showToast(boundError, 'error');
        return;
      }
      const token = await firebaseUser.getIdToken();
      const cnicRes = await fetch('/api/agency/cnic/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ agencyId: targetAgency.id, cnic: applyCnic }),
      });
      const cnicData = await cnicRes.json().catch(() => ({}));
      if (!cnicRes.ok || !cnicData.ok) {
        showToast(cnicData.error || 'Could not securely register CNIC.', 'error');
        return;
      }
      const appId = makeSafeId('agp');
      await setDoc(doc(db, 'agency_applications', appId), {
        agencyId: targetAgency.id,
        agencyName: targetAgency.name,
        applicantUid: firebaseUser.uid,
        applicantUniqueId: profileDoc.uniqueId,
        applicantName: profileDoc.fullName,
        applicantPhoto: profileDoc.photoURL || '',
        age: Math.floor(applyAge),
        cnicMasked: cnicData.cnicMasked,
        cnicLast4: cnicData.cnicLast4,
        cnicStatus: 'pending',
        ...(applyCnicDocUrl ? { cnicDocUrl: applyCnicDocUrl.slice(0, 600) } : {}),
        note: applyNote.trim().slice(0, 300),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setApplyCnic('');
      setApplyNote('');
      setApplyCnicDocUrl('');
      showToast('Application submitted for owner review!', 'success');
      await loadAgencyData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'agency_applications');
    } finally {
      setSubmittingApp(false);
    }
  };

  // Hide Join tab if user already owns an agency; hide Owner tab if user is already a host
  const showTabSwitcher = !forcedMode && !myOwnedAgency && myMemberships.length === 0;
  const activeMode: AgencySubTab =
    forcedMode || (myOwnedAgency ? 'owner' : myMemberships.length > 0 ? 'join' : subTab);

  return (
    <div className="space-y-5 pb-6">
      {/* Clean Header */}
      <div className="rounded-3xl bg-gradient-to-br from-[#2a1550] via-[#1c1038] to-[#120b24] border border-purple-400/25 p-5 shadow-xl flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-bold text-white flex items-center gap-2">
            <Building2 className="w-5 h-5 text-amber-300 shrink-0" />
            {myOwnedAgency?.status === 'active' ? 'Agency Owner Dashboard' : 'Agency Center'}
          </h1>
          <p className="text-xs text-purple-200/85 mt-1">
            15 approved hosts = <strong className="text-amber-300">5%</strong> · 25+ hosts ={' '}
            <strong className="text-amber-300">7%</strong> · 1 agency per owner &amp; host
          </p>
        </div>

        {showTabSwitcher && (
          <div className="flex gap-1.5 bg-black/35 p-1 rounded-2xl shrink-0">
            <button
              type="button"
              onClick={() => setSubTab('join')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                activeMode === 'join'
                  ? 'bg-gradient-to-r from-pink-600 to-purple-600 text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Join Agency
            </button>
            <button
              type="button"
              onClick={() => setSubTab('owner')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer transition-all ${
                activeMode === 'owner'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Apply for Agency
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="rounded-3xl bg-[#160e2a] p-10 text-center text-sm text-slate-400">
          Loading Agency Center...
        </div>
      ) : activeMode === 'owner' ? (
        !myOwnedAgency ? (
          myMemberships.length > 0 ? (
            <div className="rounded-3xl bg-[#160e2a] p-6 text-center space-y-2">
              <Lock className="w-6 h-6 text-amber-300 mx-auto" />
              <p className="text-sm font-bold text-white">One Agency Per User</p>
              <p className="text-xs text-slate-300">
                You are already a host in an agency. A user cannot own or join a second agency.
              </p>
            </div>
          ) : (
            <form
              onSubmit={handleCreateAgency}
              className="rounded-3xl bg-[#160e2a] p-5 sm:p-6 space-y-4 max-w-2xl shadow-xl"
            >
              <div>
                <h2 className="font-display text-base font-bold text-white">
                  Apply for Agency Ownership
                </h2>
                <p className="text-xs text-slate-300 mt-1">
                  Requires <strong>10+ hosts plan</strong>, <strong>CNIC photo</strong>,{' '}
                  <strong>your photo</strong>, and <strong>agency experience</strong>. Unlocks after Admin approval.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">Agency Name</label>
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    value={newAgencyName}
                    onChange={(e) => setNewAgencyName(e.target.value)}
                    placeholder="e.g. Royal Star Agency"
                    className="w-full h-10 px-3 rounded-xl bg-white/5 text-white placeholder-slate-500 text-xs focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">Country</label>
                  <input
                    required
                    maxLength={60}
                    value={newAgencyCountry}
                    onChange={(e) => setNewAgencyCountry(e.target.value)}
                    placeholder="Pakistan"
                    className="w-full h-10 px-3 rounded-xl bg-white/5 text-white placeholder-slate-500 text-xs focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Planned Hosts (Min 10)
                  </label>
                  <input
                    type="number"
                    required
                    min={10}
                    max={500}
                    value={newAgencyHostPlan}
                    onChange={(e) => setNewAgencyHostPlan(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-xl bg-white/5 text-white text-xs font-mono focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    CNIC Number (13 digits)
                  </label>
                  <input
                    required
                    value={newAgencyCnic}
                    onChange={(e) => setNewAgencyCnic(e.target.value)}
                    placeholder="35202-1234567-1"
                    className="w-full h-10 px-3 rounded-xl bg-white/5 text-white placeholder-slate-500 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-purple-500/10 hover:bg-purple-500/15 p-3.5 text-center cursor-pointer transition-colors">
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadAgencyImage(f, 'cnic');
                      e.target.value = '';
                    }}
                  />
                  {newAgencyCnicPhoto ? (
                    <img
                      src={newAgencyCnicPhoto}
                      alt="CNIC preview"
                      className="h-20 w-full object-cover rounded-xl"
                    />
                  ) : (
                    <Upload className="w-5 h-5 text-purple-300" />
                  )}
                  <span className="text-[11px] font-bold text-purple-200">
                    {uploadingOwnerImg === 'cnic'
                      ? 'Uploading CNIC...'
                      : newAgencyCnicPhoto
                      ? 'CNIC Photo Ready'
                      : 'Upload CNIC Photo *'}
                  </span>
                </label>

                <label className="flex flex-col items-center justify-center gap-1.5 rounded-2xl bg-sky-500/10 hover:bg-sky-500/15 p-3.5 text-center cursor-pointer transition-colors">
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadAgencyImage(f, 'selfie');
                      e.target.value = '';
                    }}
                  />
                  {newAgencyOwnerPhoto ? (
                    <img
                      src={newAgencyOwnerPhoto}
                      alt="Owner preview"
                      className="h-20 w-full object-cover rounded-xl"
                    />
                  ) : (
                    <Upload className="w-5 h-5 text-sky-300" />
                  )}
                  <span className="text-[11px] font-bold text-sky-200">
                    {uploadingOwnerImg === 'selfie'
                      ? 'Uploading Photo...'
                      : newAgencyOwnerPhoto
                      ? 'Your Photo Ready'
                      : 'Upload Your Photo *'}
                  </span>
                </label>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Agency Experience *
                </label>
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  maxLength={500}
                  value={newAgencyExperience}
                  onChange={(e) => setNewAgencyExperience(e.target.value)}
                  placeholder="Share your experience managing hosts or voice rooms..."
                  className="w-full p-3 rounded-xl bg-white/5 text-white placeholder-slate-500 text-xs resize-none focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                />
              </div>

              <button
                type="submit"
                disabled={creatingAgency || uploadingOwnerImg !== null}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-amber-500 via-pink-600 to-purple-600 text-white text-xs font-extrabold disabled:opacity-60 cursor-pointer shadow-lg"
              >
                {creatingAgency ? 'Submitting...' : 'Submit Agency Application to Admin'}
              </button>
            </form>
          )
        ) : myOwnedAgency.status !== 'active' ? (
          <div className="rounded-3xl bg-[#160e2a] border border-amber-400/30 p-6 max-w-lg space-y-3 shadow-xl">
            <div className="flex items-center gap-2 text-amber-300 font-bold text-base">
              <Clock className="w-5 h-5" />
              {myOwnedAgency.status === 'pending'
                ? 'Application Under Admin Review'
                : 'Agency Currently Suspended'}
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Your agency <strong className="text-white">{myOwnedAgency.name}</strong> (
              {myOwnedAgency.hostCountPlan || 10} hosts plan, CNIC{' '}
              {myOwnedAgency.cnicMasked || 'submitted'}) is currently{' '}
              <strong className="text-amber-300 uppercase">{myOwnedAgency.status}</strong>. Once
              approved by Admin, your Agency Dashboard will unlock here automatically.
            </p>
            <div className="flex gap-2.5 pt-1">
              {myOwnedAgency.cnicPhotoUrl && (
                <img
                  src={myOwnedAgency.cnicPhotoUrl}
                  alt="CNIC"
                  className="w-24 h-16 rounded-xl object-cover"
                />
              )}
              {myOwnedAgency.ownerPhotoUrl && (
                <img
                  src={myOwnedAgency.ownerPhotoUrl}
                  alt="Owner"
                  className="w-16 h-16 rounded-xl object-cover"
                />
              )}
            </div>
            <p className="text-[11px] text-slate-400">
              One agency per owner. Owners cannot join other agencies.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Agency Summary Strip */}
            <div className="rounded-3xl bg-[#160e2a] p-5 shadow-lg flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-display text-lg font-bold text-white">{myOwnedAgency.name}</h2>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase">
                    {myOwnedAgency.status}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold">
                    {ownerStats.ratePct}% Tier
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Owner: {myOwnedAgency.ownerName} ({myOwnedAgency.ownerUniqueId}) · {myOwnedAgency.country}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-3 py-1.5 rounded-xl bg-black/35 text-xs font-mono text-slate-200 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-300" />
                  {getWeekRemainingLabel(myOwnedAgency.weekEndsAtMs)}
                </span>
                <button
                  type="button"
                  onClick={handleManualWeeklyReset}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Reset Week
                </button>
                <button
                  type="button"
                  onClick={handleGenerateCommissionReport}
                  className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" /> Report
                </button>
              </div>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="rounded-2xl bg-[#160e2a] p-4 shadow-lg">
                <p className="text-[11px] text-slate-400">Approved Hosts</p>
                <p className="mt-1 font-mono text-2xl font-bold text-white">{ownerStats.total}</p>
                <p className="text-[10px] text-purple-300 font-medium">
                  {ownerStats.total >= 25
                    ? '7% tier unlocked'
                    : ownerStats.total >= 15
                    ? `${25 - ownerStats.total} more for 7%`
                    : `${15 - ownerStats.total} more for 5%`}
                </p>
              </div>
              <div className="rounded-2xl bg-[#160e2a] p-4 shadow-lg">
                <p className="text-[11px] text-slate-400">Online / Offline</p>
                <p className="mt-1 font-mono text-2xl font-bold text-emerald-400">
                  {ownerStats.online} <span className="text-slate-500 text-base">/ {ownerStats.offline}</span>
                </p>
                <p className="text-[10px] text-slate-400">Live status</p>
              </div>
              <div className="rounded-2xl bg-[#160e2a] p-4 shadow-lg">
                <p className="text-[11px] text-slate-400">Commission</p>
                <p className="mt-1 font-mono text-2xl font-bold text-amber-300">{ownerStats.ratePct}%</p>
                <p className="text-[10px] text-slate-400">15→5% · 25+→7%</p>
              </div>
              <div className="rounded-2xl bg-[#160e2a] p-4 shadow-lg">
                <p className="text-[11px] text-slate-400">Weekly Coins</p>
                <p className="mt-1 font-mono text-lg font-bold text-sky-300 tabular-nums truncate">
                  {ownerStats.weeklyGiftCoins.toLocaleString()}
                </p>
                <p className="text-[10px] text-slate-400">
                  3h met: {ownerStats.todayTargetMet}/{ownerStats.total}
                </p>
              </div>
              <div className="rounded-2xl bg-[#160e2a] p-4 shadow-lg col-span-2 lg:col-span-1">
                <p className="text-[11px] text-slate-400">All-Time Earned</p>
                <p className="mt-1 font-mono text-lg font-bold text-emerald-300 tabular-nums truncate">
                  {(myOwnedAgency.totalCoinsEarnedAllTime || 0).toLocaleString()}
                </p>
                <p className="text-[10px] text-slate-400">Never removed</p>
              </div>
            </div>

            {/* Add Host Directly by ID */}
            <form
              onSubmit={handleAddHostById}
              className="rounded-3xl bg-[#160e2a] p-4 flex flex-wrap items-end gap-3 shadow-lg"
            >
              <div className="flex-1 min-w-[180px]">
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Add Host Directly by User ID
                </label>
                <input
                  required
                  value={addHostIdInput}
                  onChange={(e) => setAddHostIdInput(e.target.value)}
                  placeholder="HMS-XXXXXX or 4-digit ID"
                  className="w-full h-10 px-3 rounded-xl bg-white/5 text-white placeholder-slate-500 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-purple-500/50"
                />
              </div>
              <div className="w-24">
                <label className="block text-[11px] font-medium text-slate-300 mb-1">Age (18+)</label>
                <input
                  type="number"
                  min={18}
                  max={99}
                  value={addHostAgeInput}
                  onChange={(e) => setAddHostAgeInput(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-xl bg-white/5 text-white text-xs font-mono focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={addingHost}
                className="h-10 px-4 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:brightness-110 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                {addingHost ? 'Adding...' : 'Add Host'}
              </button>
            </form>

            {/* Agency Host Members (Clean Cards — Zero Leaky Table Lines) */}
            <div className="rounded-3xl bg-[#160e2a] p-5 shadow-lg space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                  <Users className="w-4 h-4 text-purple-300" />
                  Agency Hosts ({agencyMembers.length})
                </h3>
                <span className="text-[11px] text-slate-400">Daily target: 3h</span>
              </div>
              {agencyMembers.length === 0 ? (
                <div className="rounded-2xl bg-black/25 p-6 text-center text-xs text-slate-400">
                  No approved hosts yet. Add hosts by ID or approve requests below.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {agencyMembers.map((m) => {
                    const isLiveOnline = onlineUids.has(m.uid) || m.isOnline;
                    const todayKey = getTodayDateKey();
                    const todayMins = m.todayDateKey === todayKey ? m.todayLiveMinutes : 0;
                    const pct = Math.min(100, Math.round((todayMins / HOST_DAILY_LIVE_TARGET_MINUTES) * 100));
                    return (
                      <div
                        key={m.id}
                        className="rounded-2xl bg-black/30 p-3.5 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar src={m.photoURL} name={m.fullName} size="sm" online={isLiveOnline} />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">{m.fullName}</p>
                              <p className="text-[10px] font-mono text-slate-400">
                                ID: {m.uniqueId} · {m.age} yrs · CNIC: {m.cnicMasked}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                isLiveOnline
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-white/10 text-slate-300'
                              }`}
                            >
                              {isLiveOnline ? 'Online' : 'Offline'}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveHost(m)}
                              className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" /> Remove
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] font-mono">
                            <span className="text-slate-300">
                              Today: {formatMinutesToHours(todayMins)} / 3h ({pct}%)
                            </span>
                            <span className="text-amber-300 font-bold">
                              {(m.weeklyGiftCoins || 0).toLocaleString()} coins
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                pct >= 100 ? 'bg-emerald-400' : 'bg-purple-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Joining Applications */}
            <div className="rounded-3xl bg-[#160e2a] p-5 shadow-lg space-y-3">
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-sky-300" />
                Joining Applications ({ownerStats.pendingApps} pending)
              </h3>
              {agencyApps.length === 0 ? (
                <div className="rounded-2xl bg-black/25 p-5 text-center text-xs text-slate-400">
                  No joining applications yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {agencyApps.map((app) => (
                    <div
                      key={app.id}
                      className="rounded-2xl bg-black/30 p-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar src={app.applicantPhoto} name={app.applicantName} size="md" />
                        <div className="min-w-0 text-xs">
                          <p className="font-bold text-white truncate">
                            {app.applicantName}{' '}
                            <span className="font-mono font-normal text-slate-400">
                              · Age {app.age} · ID: {app.applicantUniqueId}
                            </span>
                          </p>
                          <p className="text-slate-300 font-mono text-[10px] flex items-center gap-1 mt-0.5">
                            <ShieldCheck className="w-3 h-3 text-emerald-400" />
                            CNIC: {app.cnicMasked} ({app.cnicStatus})
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {app.status === 'pending' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleReviewApplication(app, true)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => handleReviewApplication(app, false)}
                              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </button>
                          </>
                        ) : (
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-bold capitalize ${
                              app.status === 'approved'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {app.status}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Commission Reports */}
            <div className="rounded-3xl bg-[#160e2a] p-5 shadow-lg space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-white">Commission Reports</h3>
                <button
                  type="button"
                  onClick={handleGenerateCommissionReport}
                  className="text-xs font-bold text-amber-300 hover:underline cursor-pointer"
                >
                  + Generate Report
                </button>
              </div>
              {commissionReports.length === 0 ? (
                <div className="rounded-2xl bg-black/25 p-5 text-center text-xs text-slate-400">
                  No commission reports generated yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {commissionReports.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-2xl bg-black/30 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-white">{r.periodLabel}</p>
                        <p className="text-[10px] text-slate-400 font-mono">
                          {r.approvedHostsCount} hosts · {r.commissionRatePct}% · Basis:{' '}
                          {r.hostGiftCoinsBasis.toLocaleString()}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-mono font-bold text-emerald-300">
                          {r.commissionCoins.toLocaleString()} coins
                        </p>
                        <p className="text-[10px] capitalize text-amber-300 font-semibold">{r.status}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )
      ) : (
        /* Join Agency View */
        myOwnedAgency ? (
          <div className="rounded-3xl bg-[#160e2a] p-6 text-center space-y-2">
            <Lock className="w-6 h-6 text-amber-300 mx-auto" />
            <p className="text-sm font-bold text-white">One Agency Per Owner</p>
            <p className="text-xs text-slate-300">
              Agency Owners cannot join another agency.
            </p>
          </div>
        ) : myMemberships.length > 0 ? (
          <div className="rounded-3xl bg-[#160e2a] p-6 text-center space-y-2">
            <Lock className="w-6 h-6 text-amber-300 mx-auto" />
            <p className="text-sm font-bold text-white">Already in an Agency</p>
            <p className="text-xs text-slate-300">
              You are already an approved host in <strong>{myMemberships[0].agencyName}</strong>. A user can only belong to one agency.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-6 space-y-3">
              <h2 className="font-display text-sm font-bold text-white px-1">
                Active Agencies ({agencies.filter((a) => a.status === 'active').length})
              </h2>
              {agencies.filter((a) => a.status === 'active').length === 0 ? (
                <div className="rounded-3xl bg-[#160e2a] p-6 text-xs text-slate-400">
                  No active agencies yet. Tap &quot;Apply for Agency&quot; to start one!
                </div>
              ) : (
                agencies
                  .filter((a) => a.status === 'active')
                  .map((ag) => (
                    <button
                      key={ag.id}
                      type="button"
                      onClick={() => setSelectedAgencyId(ag.id)}
                      className={`w-full text-left rounded-2xl p-4 transition-all cursor-pointer ${
                        selectedAgencyId === ag.id
                          ? 'bg-purple-600/30 ring-2 ring-pink-400'
                          : 'bg-[#160e2a] hover:bg-[#1e1438]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-display text-sm font-bold text-white">{ag.name}</p>
                        <span className="px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 text-[10px] font-bold">
                          {ag.commissionRatePct}% Tier
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">
                        Owner: {ag.ownerName} · {ag.country} · {ag.approvedHostCount} hosts
                      </p>
                      {ag.description && (
                        <p className="text-xs text-slate-300 mt-1.5">{ag.description}</p>
                      )}
                    </button>
                  ))
              )}
            </div>

            <form
              onSubmit={handleSubmitJoinApplication}
              className="lg:col-span-6 rounded-3xl bg-[#160e2a] p-5 space-y-3.5 h-fit shadow-xl"
            >
              <h2 className="font-display text-base font-bold text-white">Apply to Join Agency</h2>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Select Agency
                </label>
                <select
                  required
                  value={selectedAgencyId}
                  onChange={(e) => setSelectedAgencyId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#221540] text-white text-xs focus:outline-none focus:ring-2 focus:ring-pink-500/40"
                >
                  <option value="">Choose an agency...</option>
                  {agencies
                    .filter((a) => a.status === 'active')
                    .map((ag) => (
                      <option key={ag.id} value={ag.id}>
                        {ag.name} ({ag.approvedHostCount} hosts)
                      </option>
                    ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    Age (18+)
                  </label>
                  <input
                    type="number"
                    required
                    min={18}
                    max={99}
                    value={applyAge}
                    onChange={(e) => setApplyAge(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-xl bg-white/5 text-white text-xs font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-300 mb-1">
                    CNIC Number (13 digits)
                  </label>
                  <input
                    required
                    value={applyCnic}
                    onChange={(e) => setApplyCnic(e.target.value)}
                    placeholder="XXXXX-XXXXXXX-X"
                    className="w-full h-10 px-3 rounded-xl bg-white/5 text-white placeholder-slate-500 text-xs font-mono focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  CNIC Proof (optional, private)
                </label>
                <div className="flex items-center gap-2">
                  <label className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingCnicDoc ? 'Uploading...' : 'Upload CNIC Image'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file || !firebaseUser) return;
                        if (file.size > 5 * 1024 * 1024) {
                          showToast('Image must be under 5 MB.', 'error');
                          return;
                        }
                        setUploadingCnicDoc(true);
                        try {
                          const token = await firebaseUser.getIdToken();
                          const buf = await file.arrayBuffer();
                          const res = await fetch('/api/media/upload-image', {
                            method: 'POST',
                            headers: {
                              Authorization: `Bearer ${token}`,
                              'Content-Type': file.type || 'image/jpeg',
                            },
                            body: buf,
                          });
                          const data = await res.json().catch(() => ({}));
                          if (res.ok && data.imageUrl) {
                            setApplyCnicDocUrl(String(data.imageUrl));
                            showToast('CNIC document uploaded.', 'success');
                          } else {
                            showToast(data.error || 'Upload failed.', 'error');
                          }
                        } catch {
                          showToast('Upload error.', 'error');
                        } finally {
                          setUploadingCnicDoc(false);
                        }
                      }}
                    />
                  </label>
                  {applyCnicDocUrl && (
                    <span className="text-[11px] text-emerald-400 font-semibold">Attached</span>
                  )}
                </div>
              </div>
              <textarea
                rows={2}
                maxLength={300}
                value={applyNote}
                onChange={(e) => setApplyNote(e.target.value)}
                placeholder="Short note about your live schedule..."
                className="w-full p-3 rounded-xl bg-white/5 text-white placeholder-slate-500 text-xs resize-none focus:outline-none"
              />
              <p className="text-[10px] text-slate-400 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                One agency per user. Only the Agency Owner can remove a host once approved.
              </p>
              <button
                type="submit"
                disabled={submittingApp}
                className="w-full h-11 rounded-xl bg-gradient-to-r from-pink-600 via-purple-600 to-blue-600 hover:brightness-110 text-white text-xs font-extrabold disabled:opacity-60 cursor-pointer shadow-lg"
              >
                {submittingApp ? 'Submitting...' : 'Submit Agency Application'}
              </button>

              {myApps.length > 0 && (
                <div className="pt-2 space-y-2">
                  <p className="text-[11px] font-bold text-slate-300">My Applications</p>
                  {myApps.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between text-xs bg-black/30 rounded-xl px-3.5 py-2.5"
                    >
                      <span className="font-medium text-white">{a.agencyName}</span>
                      <span className="capitalize font-bold text-amber-300">{a.status}</span>
                    </div>
                  ))}
                </div>
              )}
            </form>
          </div>
        )
      )}
    </div>
  );
}
