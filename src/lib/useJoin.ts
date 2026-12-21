import { router } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

import { homeRoute } from './access';
import { useBackend, useBackendCtx } from './BackendContext';

/** Contenu d'un QR code d'accès : « championnat:ABC123 » (ou le code seul). */
export function qrPayload(code: string): string {
  return `championnat:${code}`;
}

export function codeFromScan(data: string): string | null {
  const m = data.trim().toUpperCase().match(/^(?:CHAMPIONNAT:)?([A-Z0-9]{6})$/);
  return m ? m[1] : null;
}

/** Rejoint un concours avec un code, mémorise l'accès et ouvre l'écran du rôle. */
export function useJoin() {
  const backend = useBackend();
  const { addMembership } = useBackendCtx();
  const [joining, setJoining] = useState(false);

  const join = async (code: string, replace = false): Promise<boolean> => {
    setJoining(true);
    try {
      const m = await backend.join(code.trim().toUpperCase());
      if (!m) {
        Alert.alert('Code inconnu', "Vérifie le code auprès de l'organisateur.");
        return false;
      }
      await addMembership(m);
      const route = homeRoute(m.contestId, m.role) as never;
      if (replace) router.replace(route);
      else router.push(route);
      return true;
    } catch (e) {
      Alert.alert('Connexion impossible', e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setJoining(false);
    }
  };
  return { join, joining };
}
