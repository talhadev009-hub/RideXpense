import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { DeviceEventEmitter } from 'react-native';
import { useAuth } from './AuthContext';
import { syncProfileUpsert, syncSettingsUpsert } from '../services/cloudSync';
import { makeAvatarUri } from '../components/Avatar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker';

const ProfileContext = createContext({});
const DEFAULT_REPORT_PREFERENCES = {
  showProfilePhoto: true,
  showDriverType: true,
  showPlatform: true,
};

export function ProfileProvider({ children }) {
  const { uid } = useAuth();
  const [profile, setProfile]           = useState({ name: 'Driver', vehicle: 'car', rideApp: '', platforms: [] });
  const [profileImage, setProfileImage] = useState(null);
  const [reportPreferences, setReportPreferences] = useState(DEFAULT_REPORT_PREFERENCES);
  const profileRef = useRef(profile);
  const reportPreferencesRef = useRef(reportPreferences);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    reportPreferencesRef.current = reportPreferences;
  }, [reportPreferences]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const prof = await AsyncStorage.getItem('rt_profile');
        if (prof && mounted) {
          const parsed = JSON.parse(prof);
          // Backwards compatibility migration
          if (parsed.rideApp && (!parsed.platforms || !Array.isArray(parsed.platforms))) {
            parsed.platforms = [parsed.rideApp];
          } else if (!parsed.platforms) {
            parsed.platforms = [];
          }
          setProfile(prev => {
            const isDefault =
              prev?.name === 'Driver' &&
              prev?.vehicle === 'car' &&
              !prev?.rideApp && prev?.platforms?.length === 0;
            // Do not overwrite in-memory updates that happened before hydration completed.
            const next = isDefault ? { ...prev, ...parsed } : prev;
            profileRef.current = next;
            return next;
          });
        }
        const img = await AsyncStorage.getItem('rt_profile_image');
        if (img && mounted) setProfileImage(img);
        const prefs = await AsyncStorage.getItem('rt_report_preferences');
        if (prefs && mounted) {
          const nextPreferences = {
            ...DEFAULT_REPORT_PREFERENCES,
            ...JSON.parse(prefs),
          };
          reportPreferencesRef.current = nextPreferences;
          setReportPreferences(nextPreferences);
        }
      } catch (e) {}
    };
    load();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const syncSub = DeviceEventEmitter.addListener('CLOUD_DATA_SYNCED', ({ profile: syncedProfile }) => {
      if (syncedProfile) {
        profileRef.current = syncedProfile;
        setProfile(syncedProfile);
      }
    });
    return () => syncSub.remove();
  }, []);

  const updateName = async (name) => {
    const updated = { ...profileRef.current, name: name.trim() };
    profileRef.current = updated;
    setProfile(updated);
    await AsyncStorage.setItem('rt_profile', JSON.stringify(updated));
    if (uid) {
      syncProfileUpsert(uid, updated).catch(() => {});
    }
  };

  const updateGender = async (gender) => {
    const updated = { ...profileRef.current, gender };
    profileRef.current = updated;
    setProfile(updated);
    await AsyncStorage.setItem('rt_profile', JSON.stringify(updated));
    if (uid) {
      syncProfileUpsert(uid, updated).catch(() => {});
    }
  };

  const updateVehicle = async (vehicle) => {
    const nextVehicle = vehicle === 'bike' ? 'bike' : 'car';
    const updated = { ...profileRef.current, vehicle: nextVehicle };
    profileRef.current = updated;
    setProfile(updated);
    await AsyncStorage.setItem('rt_profile', JSON.stringify(updated));
    if (uid) {
      syncProfileUpsert(uid, updated).catch(() => {});
    }
  };

  const updatePlatforms = async (platforms) => {
    const cleanPlatforms = Array.isArray(platforms)
      ? platforms.map(p => String(p).trim()).filter(Boolean).slice(0, 10)
      : [];
    const updated = { ...profileRef.current, platforms: cleanPlatforms };
    profileRef.current = updated;
    setProfile(updated);
    await AsyncStorage.setItem('rt_profile', JSON.stringify(updated));
    if (uid) {
      syncProfileUpsert(uid, updated).catch(() => {});
    }
  };

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') { alert('Permission needed to pick image'); return false; }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
    });
    if (!result.canceled) {
      const uri = result.assets[0].uri;
      await AsyncStorage.setItem('rt_profile_image', uri);
      setProfileImage(uri);
      return true;
    }
    return false;
  };

  const selectAvatar = async (avatarId) => {
    const uri = makeAvatarUri(avatarId);
    await AsyncStorage.setItem('rt_profile_image', uri);
    setProfileImage(uri);
    return true;
  };

  const clearProfileImage = async () => {
    await AsyncStorage.removeItem('rt_profile_image');
    setProfileImage(null);
    return true;
  };

  const updateReportPreferences = async (updates) => {
    const next = {
      ...DEFAULT_REPORT_PREFERENCES,
      ...reportPreferencesRef.current,
      ...updates,
    };
    reportPreferencesRef.current = next;
    setReportPreferences(next);
    await AsyncStorage.setItem('rt_report_preferences', JSON.stringify(next));
    if (uid) {
      syncSettingsUpsert(uid, { reportPreferences: next }).catch(() => {});
    }
  };

  return (
    <ProfileContext.Provider value={{
      profile,
      setProfile,
      profileImage,
      setProfileImage,
      reportPreferences,
      updateName,
      updateGender,
      updateVehicle,
      updatePlatforms,
      pickImage,
      selectAvatar,
      clearProfileImage,
      updateReportPreferences,
    }}>
      {children}
    </ProfileContext.Provider>
  );
}

export function useProfile() {
  return useContext(ProfileContext);
}
