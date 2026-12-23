import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, Vibration } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useBackend, useContest, useMyAccess, useMyCall } from '@/lib/BackendContext';
import { CALL_MESSAGE_MAX, callerOf, callState, callTime, canCall, type CallState } from '@/lib/calls';
import { chronoNow } from '@/lib/clock';
import { getDeviceName } from '@/lib/device';
import { C, font, maxWidth, radius, space } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';
import { Button, Card, Field, H2, Muted, T, useLayout } from './ui';

const LOOK: Record<CallState, { icon: IconName; short: string; label: string; bg: string; fg: string }> = {
  none: { icon: 'hand', short: 'Appeler', label: "Appeler l'organisation", bg: C.primarySoft, fg: C.primary },
  waiting: { icon: 'clock', short: 'En attente', label: 'Appel en attente de réseau', bg: C.warningSoft, fg: C.warningText },
  sent: { icon: 'hand', short: 'Appel envoyé', label: 'Appel envoyé', bg: C.warningSoft, fg: C.warningText },
  taken: { icon: 'check', short: 'Pris en charge', label: 'Appel pris en charge', bg: C.successSoft, fg: C.success },
};

/** Appelle l'organisation, avec un message facultatif. Rien pour l'organisateur ni l'affichage public. */
export function CallButton({ contestId }: { contestId: string }) {
  const access = useMyAccess(contestId);
  return canCall(access?.role) ? <Caller contestId={contestId} /> : null;
}

function Caller({ contestId }: { contestId: string }) {
  const backend = useBackend();
  const contest = useContest(contestId);
  const access = useMyAccess(contestId);
  const { call, pending } = useMyCall(contestId);
  const { tablet } = useLayout();
  const { top, bottom } = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const state = callState(call, pending);
  const look = LOOK[state];

  // La réponse se sent sans regarder l'écran.
  const before = useRef(state);
  useEffect(() => {
    if (before.current === 'sent' && state === 'taken') Vibration.vibrate(300);
    before.current = state;
  }, [state]);

  if (!contest || !access) return null;
  const { who, place } = callerOf(contest, access);

  const send = async () => {
    setSending(true);
    try {
      const device = await getDeviceName();
      await backend.sendCall(contestId, { at: chronoNow(), role: access.role, who, place, device, message: message.trim(), takenAt: null, takenBy: '', closedAt: null });
      setMessage('');
    } finally {
      setSending(false);
    }
  };
  const cancel = () => {
    backend.cancelCall(contestId);
    setOpen(false);
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={look.label}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [st.btn, { backgroundColor: look.bg, opacity: pressed ? 0.7 : 1 }, tablet && { paddingHorizontal: 14 }]}>
        <Icon name={look.icon} size={20} color={look.fg} />
        {tablet && <Text maxFontSizeMultiplier={1.3} style={[st.btnText, { color: look.fg }]}>{look.short}</Text>}
      </Pressable>
      <Modal visible={open} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => setOpen(false)}>
        {/* En haut de l'écran : le clavier ne cache jamais le bouton « Envoyer ». */}
        <Pressable accessible={false} style={st.back} onPress={() => setOpen(false)}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: top + space.xl, paddingBottom: bottom + space.xl, paddingHorizontal: space.lg }}>
            <Pressable accessible={false} style={st.panel}>
              <Card>
                <H2>{state === 'none' ? "Appeler l'organisation" : look.label}</H2>
                <Muted>{[who, place].filter(Boolean).join(' · ')}</Muted>
                {state === 'none' || !call ? (
                  <>
                    <Field
                      label="Message (facultatif)"
                      placeholder="Ex. : il manque une fiche"
                      value={message}
                      onChangeText={setMessage}
                      maxLength={CALL_MESSAGE_MAX}
                      multiline
                      style={{ minHeight: 80, textAlignVertical: 'top' }}
                    />
                    <Button big icon="hand" title="Envoyer" loading={sending} onPress={send} />
                    <Button title="Fermer" variant="ghost" onPress={() => setOpen(false)} />
                  </>
                ) : (
                  <>
                    <T>
                      {state === 'waiting'
                        ? "En attente de réseau : l'appel partira tout seul dès que la connexion revient."
                        : state === 'sent'
                          ? `Envoyé à ${callTime(call.at)}. L'organisation n'a pas encore répondu.`
                          : `Pris en charge à ${callTime(call.takenAt!)}. Quelqu'un s'en occupe.`}
                    </T>
                    {!!call.message && <Muted>« {call.message} »</Muted>}
                    <Button big title="Fermer" onPress={() => setOpen(false)} />
                    <Button title="Annuler l'appel" variant="danger" onPress={cancel} />
                  </>
                )}
              </Card>
            </Pressable>
          </ScrollView>
        </Pressable>
      </Modal>
    </>
  );
}

const st = StyleSheet.create({
  btn: { minWidth: 48, height: 48, borderRadius: radius.md, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: font.sm, fontWeight: '700' },
  back: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.55)' },
  panel: { width: '100%', maxWidth: maxWidth.action, alignSelf: 'center' },
});
