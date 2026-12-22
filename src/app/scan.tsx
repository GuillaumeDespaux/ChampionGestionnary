import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Empty, Loading, Screen, T } from '@/components/ui';
import { codeFromScan, useJoin } from '@/lib/useJoin';
import { radius, space } from '@/theme/tokens';

/** Scan du QR code d'accès affiché par l'organisateur (écran « Codes d'accès »). */
export default function Scan() {
  const [permission, requestPermission] = useCameraPermissions();
  const { join } = useJoin();
  const busy = useRef(false);

  if (!permission) return <Loading />;
  if (!permission.granted) {
    return (
      <Screen form>
        <Empty icon="camera" title="Autorise la caméra" text="Elle sert seulement à lire le QR code d'accès. Tu peux aussi taper le code sur l'accueil." />
        <Button big icon="check" title="Autoriser la caméra" onPress={requestPermission} />
      </Screen>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={async ({ data }) => {
          const code = codeFromScan(data);
          if (!code || busy.current) return;
          busy.current = true;
          const ok = await join(code, true);
          if (!ok) setTimeout(() => (busy.current = false), 1500);
        }}
      />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', gap: space.xl, padding: space.xl }]}>
        <View style={{ width: '70%', maxWidth: 320, aspectRatio: 1, borderRadius: radius.lg, borderWidth: 4, borderColor: '#FFFFFF' }} />
        <T style={{ color: '#FFFFFF', backgroundColor: 'rgba(0,0,0,0.75)', padding: 14, borderRadius: radius.md, textAlign: 'center' }}>
          Vise le QR code donné par l'organisateur
        </T>
      </View>
    </View>
  );
}
