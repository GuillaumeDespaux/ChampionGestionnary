import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

const KEY = 'championnat.device.v1';

/** Numéro ou nom de la tablette, donné une fois. L'organisateur le voit dans « Appareils ». */
export async function getDeviceName(): Promise<string> {
  return (await AsyncStorage.getItem(KEY).catch(() => null)) ?? '';
}

export async function saveDeviceName(name: string): Promise<void> {
  await AsyncStorage.setItem(KEY, name.trim());
}

/** undefined pendant la lecture. */
export function useDeviceName(): [string | undefined, (name: string) => Promise<void>] {
  const [name, setName] = useState<string>();
  useEffect(() => {
    getDeviceName().then(setName);
  }, []);
  const save = async (v: string) => {
    await saveDeviceName(v);
    setName(v.trim());
  };
  return [name, save];
}
