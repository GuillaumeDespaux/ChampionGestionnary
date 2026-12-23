import { useEffect } from 'react';
import { Alert } from 'react-native';

import { useBackendCtx, useContest } from '@/lib/BackendContext';
import { compareVersions } from '@/lib/compareVersions';
import { APP_VERSION } from '@/lib/version';

/** Prévient une fois par ouverture si un concours de cette tablette demande une app plus récente. */
export function VersionCheck() {
  const { memberships } = useBackendCtx();
  return [...new Set(memberships.map((m) => m.contestId))].map((id) => <Check key={id} contestId={id} />);
}

function Check({ contestId }: { contestId: string }) {
  const contest = useContest(contestId);
  const min = contest?.minVersion;
  const name = contest?.name;
  useEffect(() => {
    if (min && compareVersions(APP_VERSION, min) < 0)
      Alert.alert(
        'Application à mettre à jour',
        `Cette tablette a la version ${APP_VERSION}. « ${name} » demande la version ${min} ou plus récente. Préviens l'organisateur avant de continuer.`,
      );
    // Une seule alerte par version demandée, même si le concours change de nom.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [min]);
  return null;
}
