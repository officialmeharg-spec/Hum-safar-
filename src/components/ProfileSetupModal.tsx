import React, { useRef, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Camera, LogOut, Trash2 } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { COUNTRIES, INTEREST_OPTIONS } from '../lib/i18n';
import type { CurrencyCode, GenderOption, LanguageCode } from '../lib/types';

function calculateAge(dob: string): number {
  const date = new Date(dob);
  if (Number.isNaN(date.getTime())) return 0;
  const today = new Date();
  let age = today.getFullYear() - date.getFullYear();
  const m = today.getMonth() - date.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < date.getDate())) age--;
  return age;
}

export function ProfileSetupModal({
  onClose,
  isOnboarding = false,
}: {
  onClose: () => void;
  isOnboarding?: boolean;
}) {
  const { firebaseUser, userDoc, profileDoc, refreshUserDocs, logout, deleteMyAccount, showToast, t } = useApp();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [fullName, setFullName] = useState(profileDoc?.fullName || '');
  const [username, setUsername] = useState(profileDoc?.username || '');
  const [photoURL, setPhotoURL] = useState(
    profileDoc?.photoURL || firebaseUser?.photoURL || ''
  );
  const [dob, setDob] = useState(userDoc?.dateOfBirth || '');
  const [gender, setGender] = useState<GenderOption>(profileDoc?.gender || 'prefer_not_to_say');
  const [country, setCountry] = useState(profileDoc?.country || 'Pakistan');
  const [city, setCity] = useState(profileDoc?.city || '');
  const [bio, setBio] = useState(profileDoc?.bio || '');
  const [interests, setInterests] = useState<string[]>(profileDoc?.interests || []);
  const [language, setLanguage] = useState<LanguageCode>(userDoc?.language || 'en');
  const [currency, setCurrency] = useState<CurrencyCode>(userDoc?.currency || 'USD');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePhotoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !firebaseUser) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please select an image file (JPG, PNG, WebP, or GIF).', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Image must be smaller than 5 MB.', 'error');
      return;
    }
    setUploadingPhoto(true);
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
      const uploaded = String(data.imageUrl || data.url || '');
      if (!res.ok || !uploaded) {
        showToast(data.error || 'Could not upload profile photo.', 'error');
        return;
      }
      setPhotoURL(uploaded);
      showToast('Profile photo uploaded! Click Save Profile to apply.', 'success');
    } catch {
      showToast('Upload failed. Please try again.', 'error');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const toggleInterest = (tag: string) => {
    setInterests((prev) =>
      prev.includes(tag) ? prev.filter((x) => x !== tag) : prev.length < 10 ? [...prev, tag] : prev
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!dob) {
      showToast('Please enter your date of birth.', 'error');
      return;
    }
    const age = calculateAge(dob);
    if (age < 18) {
      showToast('HUMSAFAR requires members to be 18 years or older.', 'error');
      return;
    }
    const cleanUsername = username.toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 40);
    if (cleanUsername.length < 2) {
      showToast('Username must be at least 2 characters.', 'error');
      return;
    }
    const trimmedPhoto = photoURL.trim();
    const safePhoto =
      trimmedPhoto &&
      (trimmedPhoto.startsWith('https://') ||
        trimmedPhoto.startsWith('http://') ||
        trimmedPhoto.startsWith('/api/media/image/'))
        ? trimmedPhoto.slice(0, 600)
        : '';

    setSaving(true);
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        dateOfBirth: dob,
        ageVerified: true,
        language,
        currency,
        profileCompleted: true,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'profiles', firebaseUser.uid), {
        fullName: fullName.trim().slice(0, 80),
        username: cleanUsername,
        photoURL: safePhoto,
        gender,
        country: country.slice(0, 60),
        city: city.trim().slice(0, 60),
        bio: bio.trim().slice(0, 400),
        interests: interests.slice(0, 12),
        language,
        isOnline: true,
        updatedAt: serverTimestamp(),
      });
      await refreshUserDocs();
      showToast('Profile saved.', 'success');
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `profiles/${firebaseUser.uid}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#160e2a] text-white rounded-3xl max-w-2xl w-full p-6 sm:p-8 shadow-2xl border border-white/15 my-8 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-white">
              {isOnboarding ? t.completeProfile : 'Profile & Settings'}
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              {t.ageRestrictionNotice}
            </p>
          </div>
          {!isOnboarding && (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-sm text-slate-300 hover:text-white cursor-pointer"
            >
              Close
            </button>
          )}
        </div>

        <form onSubmit={handleSave} className="mt-6 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-200 mb-1">Full Name</label>
              <input
                required
                maxLength={80}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#221540] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-pink-500/40"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-200 mb-1">Username</label>
              <input
                required
                maxLength={40}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="your_handle"
                className="w-full h-11 px-3.5 rounded-xl bg-[#221540] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-pink-500/40"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-200 mb-1">
                Date of Birth (18+ required)
              </label>
              <input
                type="date"
                required
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#221540] border border-white/15 text-sm text-white focus:outline-none focus:ring-2 focus:ring-pink-500/40 [color-scheme:dark]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-200 mb-1">Gender</label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value as GenderOption)}
                className="w-full h-11 px-3.5 rounded-xl border border-white/15 bg-[#221540] text-sm text-white focus:outline-none focus:ring-2 focus:ring-pink-500/40"
              >
                <option value="female" className="bg-[#160e2a]">Female</option>
                <option value="male" className="bg-[#160e2a]">Male</option>
                <option value="other" className="bg-[#160e2a]">Other</option>
                <option value="prefer_not_to_say" className="bg-[#160e2a]">Prefer not to say</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-200 mb-1">Country</label>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl border border-white/15 bg-[#221540] text-sm text-white focus:outline-none focus:ring-2 focus:ring-pink-500/40"
              >
                {COUNTRIES.map((c) => (
                  <option key={c} value={c} className="bg-[#160e2a]">
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-200 mb-1">City</label>
              <input
                maxLength={60}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Lahore, Dubai, London..."
                className="w-full h-11 px-3.5 rounded-xl bg-[#221540] border border-white/15 text-sm text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-pink-500/40"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-200 mb-1">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                className="w-full h-11 px-3.5 rounded-xl border border-white/15 bg-[#221540] text-sm text-white focus:outline-none focus:ring-2 focus:ring-pink-500/40"
              >
                <option value="en" className="bg-[#160e2a]">English</option>
                <option value="ur" className="bg-[#160e2a]">اردو (Urdu)</option>
                <option value="ur-Latn" className="bg-[#160e2a]">Roman Urdu</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-200 mb-1">
                Display Currency
              </label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full h-11 px-3.5 rounded-xl border border-white/15 bg-[#221540] text-sm text-white focus:outline-none focus:ring-2 focus:ring-pink-500/40"
              >
                <option value="USD" className="bg-[#160e2a]">USD ($)</option>
                <option value="PKR" className="bg-[#160e2a]">PKR (Pakistan)</option>
                <option value="AED" className="bg-[#160e2a]">AED (UAE)</option>
                <option value="GBP" className="bg-[#160e2a]">GBP (UK)</option>
                <option value="EUR" className="bg-[#160e2a]">EUR (Europe)</option>
                <option value="INR" className="bg-[#160e2a]">INR (India)</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-200">
              Profile Photo (DP)
            </label>
            <div className="flex items-center gap-3">
              <div className="w-14 h-14 rounded-full overflow-hidden bg-[#221540] border border-white/15 shrink-0 flex items-center justify-center">
                {photoURL ? (
                  <img
                    src={photoURL}
                    alt="Profile preview"
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Camera className="w-5 h-5 text-slate-400" />
                )}
              </div>
              <div className="flex-1 space-y-1.5 min-w-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:opacity-95 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {uploadingPhoto ? 'Uploading DP...' : 'Upload DP from Gallery'}
                </button>
                <input
                  type="text"
                  maxLength={600}
                  value={photoURL}
                  onChange={(e) => setPhotoURL(e.target.value)}
                  placeholder="Or paste https://... photo URL"
                  className="w-full h-9 px-3 rounded-lg bg-[#221540] border border-white/15 text-xs text-white placeholder-slate-400"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-200 mb-1">Bio</label>
            <textarea
              rows={3}
              maxLength={400}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Tell others a bit about yourself..."
              className="w-full p-3.5 rounded-xl bg-[#221540] border border-white/15 text-sm text-white placeholder-slate-400 resize-none focus:outline-none focus:ring-2 focus:ring-pink-500/40"
            />
          </div>

          <div>
            <p className="text-xs font-medium text-slate-200 mb-2">
              Interests (pick up to 10)
            </p>
            <div className="flex flex-wrap gap-2">
              {INTEREST_OPTIONS.map((tag) => {
                const active = interests.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleInterest(tag)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-purple-600 to-pink-600 text-white'
                        : 'bg-white/10 text-slate-200 hover:bg-white/15'
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            {!isOnboarding && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-purple-600 to-pink-600 text-white text-sm font-semibold hover:opacity-95 disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>

        {!isOnboarding && (
          <div className="mt-6 pt-5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                onClose();
                void logout();
              }}
              className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-rose-400 hover:bg-rose-500/15 flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Delete Account
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-2 text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={deleteMyAccount}
                  className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Confirm Delete
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
