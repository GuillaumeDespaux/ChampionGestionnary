import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Muted, Screen, T } from '@/components/ui';
import { codeFromScan, useJoin } from '@/lib/useJoin';

/** Scan du QR code d'accès affiché par l'organisateur (écran « Codes d'accès »). */
export default function Scan() {
  const [permission, requestPermission] = useCameraPermissions();
  const { join } = useJoin();
  const busy = useRef(false);

  if (!permission) return <Screen><Muted>Chargement…</Muted></Screen>;
  if (!permission.granted) {
    return (
      <Screen>
        <T>La caméra est nécessaire pour scanner le QR code d'accès.</T>
        <Button title="Autoriser la caméra" onPress={requestPermission} />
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
      <View style={{ position: 'absolute', bottom: 40, left: 0, right: 0, alignItems: 'center' }}>
        <T style={{ backgroundColor: 'rgba(0,0,0,0.6)', padding: 10, borderRadius: 8 }}>
          Vise le QR code donné par l'organisateur
        </T>
      </View>
    </View>
  );
}
