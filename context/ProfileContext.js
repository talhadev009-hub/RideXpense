import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { DeviceEventEmitter } from 'react-native';
import { useAuth } from './AuthContext';
import {
  safeParseJson,
  syncEntriesBatchUpsert,
  syncProfileUpsert,
  syncSettingsUpsert,
} from '../services/cloudSync';
import { mutateEntriesCached } from '../services/entriesStore';
import { syncAnalyticsProfileProperties } from '../services/analytics';
import { makeAvatarUri, isPresetAvatar, normalizeAvatarUri } from '../components/Avatar';
import { perfMark, perfMeasure } from '../utils/perfDiagnostics';
import * as ImageManipulator from 'expo-image-manipulator';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';

const ProfileContext = createContext({});
const DEFAULT_PROFILE = { name: 'Driver', vehicle: 'car', rideApp: '', platforms: [] };
const DEFAULT_REPORT_PREFERENCES = {
  showProfilePhoto: true,
  showDriverType: true,
  showPlatform: true,
};

export function ProfileProvider({ children }) {
  const { uid } = useAuth();
  const [profile, setProfileState] = useState(DEFAULT_PROFILE);
  const [profileImage, setProfileImage] = useState(null);
  const [reportPreferences, setReportPreferences] = useState(DEFAULT_REPORT_PREFERENCES);
  const [hasChangedVehicle, setHasChangedVehicle] = useState(false);

  const uidRef = useRef(uid);
  const profileRef = useRef(profile);
  const profileImageRef = useRef(profileImage);
  const reportPreferencesRef = useRef(reportPreferences);

  uidRef.current = uid;

  useEffect(() => {
    profileImageRef.current = profileImage;
  }, [profileImage]);

  const setProfile = useCallback((updater) => {
    setProfileState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      profileRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    reportPreferencesRef.current = reportPreferences;
  }, [reportPreferences]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      const startMs = perfMark();
      try {
        const pairs = await AsyncStorage.multiGet([
          'rt_profile',
          'rt_profile_image',
          'rt_report_preferences',
          'rt_vehicle_changed',
        ]);
        if (!mounted) return;

        const kv = Object.fromEntries(pairs);
        const prof = kv.rt_profile;
        const parsed = safeParseJson(prof, null);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          // Backwards compatibility migration
          if (parsed.rideApp && (!parsed.platforms || !Array.isArray(parsed.platforms))) {
            parsed.platforms = [parsed.rideApp];
          } else if (!Array.isArray(parsed.platforms)) {
            parsed.platforms = [];
          }
          setProfile((prev) => {
            const isDefault =
              prev?.name === 'Driver' &&
              prev?.vehicle === 'car' &&
              !prev?.rideApp &&
              prev?.platforms?.length === 0;
            // Do not overwrite in-memory updates that happened before hydration completed.
            const next = isDefault ? { ...prev, ...parsed } : prev;
            profileRef.current = next;
            syncAnalyticsProfileProperties(next).catch(() => {});
            return next;
          });
        }

        const img = kv.rt_profile_image;
        if (img) {
          const normalized = normalizeAvatarUri(img);
          profileImageRef.current = normalized;
          setProfileImage(normalized);
          if (normalized !== img) {
            AsyncStorage.setItem('rt_profile_image', normalized).catch(() => {});
          }
        }

        const prefsRaw = kv.rt_report_preferences;
        const parsedPrefs = safeParseJson(prefsRaw, null);
        if (parsedPrefs && typeof parsedPrefs === 'object' && !Array.isArray(parsedPrefs)) {
          const nextPreferences = {
            showProfilePhoto:
              typeof parsedPrefs.showProfilePhoto === 'boolean'
                ? parsedPrefs.showProfilePhoto
                : DEFAULT_REPORT_PREFERENCES.showProfilePhoto,
            showDriverType:
              typeof parsedPrefs.showDriverType === 'boolean'
                ? parsedPrefs.showDriverType
                : DEFAULT_REPORT_PREFERENCES.showDriverType,
            showPlatform:
              typeof parsedPrefs.showPlatform === 'boolean'
                ? parsedPrefs.showPlatform
                : DEFAULT_REPORT_PREFERENCES.showPlatform,
          };
          reportPreferencesRef.current = nextPreferences;
          setReportPreferences(nextPreferences);
        }

        if (kv.rt_vehicle_changed === 'true') {
          setHasChangedVehicle(true);
        }
        perfMeasure('profile.hydrate.multiGet', startMs);
      } catch {}
    };
    load();
    return () => {
      mounted = false;
    };
  }, [setProfile]);

  useEffect(() => {
    const syncSub = DeviceEventEmitter.addListener(
      'CLOUD_DATA_SYNCED',
      ({
        profile: syncedProfile,
        profileImage: syncedImage,
        reportPreferences: syncedReportPreferences,
        hasChangedVehicle: syncedVehicleChanged,
      }) => {
        if (syncedProfile) {
          profileRef.current = syncedProfile;
          setProfileState(syncedProfile);
          syncAnalyticsProfileProperties(syncedProfile).catch(() => {});
        }
        if (syncedImage !== undefined) {
          profileImageRef.current = syncedImage;
          setProfileImage(syncedImage);
        }
        if (syncedReportPreferences && typeof syncedReportPreferences === 'object') {
          const nextPrefs = {
            ...DEFAULT_REPORT_PREFERENCES,
            ...syncedReportPreferences,
          };
          reportPreferencesRef.current = nextPrefs;
          setReportPreferences(nextPrefs);
        }
        if (syncedVehicleChanged) {
          setHasChangedVehicle(true);
        }
      }
    );
    return () => syncSub.remove();
  }, []);

  const stampProfileTimestamp = useCallback(async (baseProfile) => {
    const updated = { ...baseProfile, updatedAt: new Date().toISOString() };
    profileRef.current = updated;
    setProfile(updated);
    await AsyncStorage.setItem('rt_profile', JSON.stringify(updated));
    return updated;
  }, [setProfile]);

  const updateName = useCallback(async (name) => {
    const updated = await stampProfileTimestamp({
      ...profileRef.current,
      name: name.trim(),
    });
    const activeUid = uidRef.current;
    if (activeUid) {
      const imgArg = isPresetAvatar(profileImageRef.current) ? profileImageRef.current : undefined;
      syncProfileUpsert(activeUid, updated, imgArg).catch(() => {});
    }
  }, [stampProfileTimestamp]);

  const updateGender = useCallback(async (gender) => {
    const prevGender = profileRef.current?.gender;
    const updated = await stampProfileTimestamp({
      ...profileRef.current,
      gender,
    });

    // If gender changed and user was using a preset avatar, reset to default so they can reselect.
    // Keep custom uploaded gallery photos untouched.
    let imgArg = undefined;
    if (gender !== prevGender && isPresetAvatar(profileImageRef.current)) {
      await AsyncStorage.removeItem('rt_profile_image').catch(() => {});
      profileImageRef.current = null;
      setProfileImage(null);
      imgArg = null;
    }

    syncAnalyticsProfileProperties(updated).catch(() => {});
    const activeUid = uidRef.current;
    if (activeUid) {
      syncProfileUpsert(activeUid, updated, imgArg).catch(() => {});
    }
  }, [stampProfileTimestamp]);

  const updateVehicle = useCallback(async (vehicle) => {
    const nextVehicle = vehicle === 'bike' ? 'bike' : 'car';
    const prevVehicle = profileRef.current?.vehicle === 'bike' ? 'bike' : 'car';
    const updated = await stampProfileTimestamp({
      ...profileRef.current,
      vehicle: nextVehicle,
    });

    if (nextVehicle !== prevVehicle) {
      // Attribute any previously untagged entries to the vehicle used before switching
      const newlyTaggedForCloud = [];
      let taggingSucceeded = false;
      try {
        await mutateEntriesCached((parsed) => {
          if (!parsed.length) return null;
          let mutated = false;
          const nowIso = new Date().toISOString();
          const candidates = [];
          const tagged = parsed.map((item) => {
            if (item && !item.vehicle) {
              mutated = true;
              const withVehicle = { ...item, vehicle: prevVehicle, updatedAt: nowIso };
              candidates.push(withVehicle);
              return withVehicle;
            }
            return item;
          });
          if (mutated) {
            newlyTaggedForCloud.length = 0;
            newlyTaggedForCloud.push(...candidates);
          }
          return mutated ? tagged : null;
        });
        taggingSucceeded = true;
      } catch {
        // Local persistence failed — do NOT upload uncommitted tags to cloud (N04)
        newlyTaggedForCloud.length = 0;
      }
      setHasChangedVehicle(true);
      await AsyncStorage.setItem('rt_vehicle_changed', 'true');

      const activeUid = uidRef.current;
      if (taggingSucceeded && activeUid && newlyTaggedForCloud.length > 0) {
        syncEntriesBatchUpsert(activeUid, newlyTaggedForCloud).catch(() => {});
      }
    }

    syncAnalyticsProfileProperties(updated).catch(() => {});
    const activeUid = uidRef.current;
    if (activeUid) {
      syncProfileUpsert(activeUid, updated).catch(() => {});
    }
  }, [stampProfileTimestamp]);

  const updatePlatforms = useCallback(async (platforms) => {
    const cleanPlatforms = Array.isArray(platforms)
      ? platforms
          .map((p) => String(p).trim().slice(0, 30))
          .filter(Boolean)
          .slice(0, 10)
      : [];
    const updated = await stampProfileTimestamp({
      ...profileRef.current,
      platforms: cleanPlatforms,
    });
    syncAnalyticsProfileProperties(updated).catch(() => {});
    const activeUid = uidRef.current;
    if (activeUid) {
      syncProfileUpsert(activeUid, updated).catch(() => {});
    }
  }, [stampProfileTimestamp]);

  const pickImage = useCallback(async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      alert('Permission needed to pick image');
      return false;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
    });
    if (!result.canceled) {
      let finalUri = result.assets[0].uri;
      try {
        const manipulated = await ImageManipulator.manipulateAsync(
          finalUri,
          [{ resize: { width: 200, height: 200 } }],
          { compress: 0.65, format: ImageManipulator.SaveFormat.JPEG, base64: true }
        );
        if (manipulated?.base64) {
          const dataUri = `data:image/jpeg;base64,${manipulated.base64}`;
          if (dataUri.length <= 200000) {
            finalUri = dataUri;
          }
        }
      } catch {
        // Fallback to original local URI if manipulator fails
      }
      await AsyncStorage.setItem('rt_profile_image', finalUri);
      profileImageRef.current = finalUri;
      setProfileImage(finalUri);
      const updated = await stampProfileTimestamp(profileRef.current);
      const activeUid = uidRef.current;
      if (activeUid) {
        syncProfileUpsert(activeUid, updated, finalUri).catch(() => {});
      }
      return true;
    }
    return false;
  }, [stampProfileTimestamp]);

  const selectAvatar = useCallback(async (avatarId) => {
    const uri = makeAvatarUri(avatarId);
    await AsyncStorage.setItem('rt_profile_image', uri);
    profileImageRef.current = uri;
    setProfileImage(uri);
    const updated = await stampProfileTimestamp(profileRef.current);
    const activeUid = uidRef.current;
    if (activeUid) {
      syncProfileUpsert(activeUid, updated, uri).catch(() => {});
    }
    return true;
  }, [stampProfileTimestamp]);

  const clearProfileImage = useCallback(async () => {
    await AsyncStorage.removeItem('rt_profile_image');
    profileImageRef.current = null;
    setProfileImage(null);
    const updated = await stampProfileTimestamp(profileRef.current);
    const activeUid = uidRef.current;
    if (activeUid) {
      syncProfileUpsert(activeUid, updated, null).catch(() => {});
    }
    return true;
  }, [stampProfileTimestamp]);

  const updateReportPreferences = useCallback(async (updates) => {
    const merged = {
      ...DEFAULT_REPORT_PREFERENCES,
      ...reportPreferencesRef.current,
      ...updates,
    };
    const next = {
      showProfilePhoto: Boolean(merged.showProfilePhoto),
      showDriverType: Boolean(merged.showDriverType),
      showPlatform: Boolean(merged.showPlatform),
    };
    reportPreferencesRef.current = next;
    setReportPreferences(next);
    await AsyncStorage.setItem('rt_report_preferences', JSON.stringify(next));
    const activeUid = uidRef.current;
    if (activeUid) {
      syncSettingsUpsert(activeUid, { reportPreferences: next }).catch(() => {});
    }
  }, []);

  const resetProfileState = useCallback(() => {
    profileRef.current = DEFAULT_PROFILE;
    profileImageRef.current = null;
    reportPreferencesRef.current = DEFAULT_REPORT_PREFERENCES;
    setProfileState(DEFAULT_PROFILE);
    setProfileImage(null);
    setHasChangedVehicle(false);
    setReportPreferences(DEFAULT_REPORT_PREFERENCES);
  }, []);

  const contextValue = useMemo(
    () => ({
      profile,
      setProfile,
      profileImage,
      setProfileImage,
      reportPreferences,
      hasChangedVehicle,
      setHasChangedVehicle,
      updateName,
      updateGender,
      updateVehicle,
      updatePlatforms,
      pickImage,
      selectAvatar,
      clearProfileImage,
      updateReportPreferences,
      resetProfileState,
    }),
    [
      profile,
      setProfile,
      profileImage,
      reportPreferences,
      hasChangedVehicle,
      updateName,
      updateGender,
      updateVehicle,
      updatePlatforms,
      pickImage,
      selectAvatar,
      clearProfileImage,
      updateReportPreferences,
      resetProfileState,
    ],
  );

  return (
    <ProfileContext.Provider value={contextValue}>
      {children}
    </ProfileContext.Provider>
  );
}

export function useProfile() {
  return useContext(ProfileContext);
}
